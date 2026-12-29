import ts from "typescript";

export const MAX_SOURCE=24000;
const tags=new Set("main section header footer div h1 h2 h3 h4 p span button label strong small article nav ul li ol aside em b br hr".split(" "));
const attrs=new Set(["className","htmlFor","id","title","role","type","disabled","hidden","tabIndex","lang","dir"]);
const reserved=new Set(["signal","App","undefined","NaN","Infinity","arguments"]);
const safeName=s=>/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s)&&!reserved.has(s);
const parse=s=>ts.createSourceFile("App.tsx",s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const mods=n=>n.modifiers?.map(x=>x.kind)??[];
const unwrap=n=>ts.isParenthesizedExpression(n)?unwrap(n.expression):n;
const issue=(code,message,line=1)=>({code,message,line,severity:"blocker"});
const kindOfLiteral=n=>{
  n=unwrap(n);
  if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))return "string";
  if(ts.isNumericLiteral(n)||ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(n.operand))return "number";
  if(n.kind===ts.SyntaxKind.TrueKeyword||n.kind===ts.SyntaxKind.FalseKeyword)return "boolean";
};
export function inspectReact(source){
  if(typeof source!=="string"||!source.trim()||source.length>MAX_SOURCE)throw Error("Source must be non-empty and at most "+MAX_SOURCE+" characters");
  const sf=parse(source),issues=[],states=[],css=[],seenNames=new Set(),stateTypes=new Map(),setters=new Map();
  let component,exported=false,hook=false,returnNode,jsxText="",signature=[];
  const report=(n,code,msg)=>{if(issues.length<80)issues.push(issue(code,msg,sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1));};
  const fail=(n,code,msg)=>{report(n,code,msg);return null;};
  for(const d of sf.parseDiagnostics)issues.push(issue("REACT-SYNTAX",ts.flattenDiagnosticMessageText(d.messageText," "),sf.getLineAndCharacterOfPosition(d.start??0).line+1));
  const imports=[];
  for(const stmt of sf.statements){
    if(ts.isImportDeclaration(stmt)&&ts.isStringLiteral(stmt.moduleSpecifier)){
      const spec=stmt.moduleSpecifier.text,clause=stmt.importClause;
      if(spec==="react"&&clause&&!clause.isTypeOnly&&!clause.name&&clause.namedBindings&&ts.isNamedImports(clause.namedBindings)&&clause.namedBindings.elements.length===1){
        const el=clause.namedBindings.elements[0];
        if(!hook&&!el.propertyName&&!el.isTypeOnly&&el.name.text==="useState"){hook=true;continue;}
      }
      if(!clause&&/^\.\/[A-Za-z0-9_-]+\.css$/.test(spec)&&!css.includes(spec)){css.push(spec);continue;}
      report(stmt,"UNSUPPORTED_IMPORT","Only named useState and local side-effect CSS imports are supported; preserve other integrations manually.");
    }else if(ts.isFunctionDeclaration(stmt)&&stmt.name?.text==="App"&&!component&&stmt.body&&stmt.parameters.length===0&&!stmt.typeParameters&&!stmt.type&&!stmt.asteriskToken&&mods(stmt).every(m=>m===ts.SyntaxKind.ExportKeyword||m===ts.SyntaxKind.DefaultKeyword)){
      component=stmt;exported=mods(stmt).includes(ts.SyntaxKind.DefaultKeyword);
    }else if(ts.isExportAssignment(stmt)&&!stmt.isExportEquals&&ts.isIdentifier(stmt.expression)&&stmt.expression.text==="App"&&!exported){exported=true;}
    else report(stmt,"UNSUPPORTED_TOP_LEVEL","Expected a single default-exported function App() and supported imports. Extra modules, effects, providers and custom components require review.");
  }
  if(!component||!exported)issues.push(issue("APP_ENTRY","Expected a default-exported function App() with no props."));
  if(component){
    for(const stmt of component.body.statements){
      if(ts.isVariableStatement(stmt)&&!returnNode&&stmt.declarationList.flags&ts.NodeFlags.Const&&stmt.declarationList.declarations.length===1){
        const d=stmt.declarationList.declarations[0],call=d.initializer;
        const items=ts.isArrayBindingPattern(d.name)?d.name.elements:[];
        const valid=items.length===2&&items.every(x=>ts.isBindingElement(x)&&!x.dotDotDotToken&&!x.initializer&&!x.propertyName&&ts.isIdentifier(x.name)&&safeName(x.name.text));
        if(valid&&!d.type&&call&&ts.isCallExpression(call)&&ts.isIdentifier(call.expression)&&call.expression.text==="useState"&&hook&&!call.questionDotToken&&!call.typeArguments&&call.arguments.length===1){
          const [name,setter]=items.map(x=>x.name.text),type=kindOfLiteral(call.arguments[0]);
          if(type&&name!==setter&&name!=="useState"&&setter!=="useState"&&!seenNames.has(name)&&!seenNames.has(setter)){
            seenNames.add(name);seenNames.add(setter);stateTypes.set(name,type);setters.set(setter,name);
            states.push({name,setter,type,initial:call.arguments[0].getText(sf)});continue;
          }
        }
        report(stmt,"UNSUPPORTED_STATE","Use const [value, setValue] = useState(primitiveLiteral). Derived setup values, object state and custom hooks need review.");
      }else if(ts.isReturnStatement(stmt)&&!returnNode&&stmt.expression){returnNode=stmt.expression;}
      else report(stmt,"UNSUPPORTED_BODY","Only state declarations followed by one unconditional JSX return are supported; effects and additional statements need review.");
    }
  }
  if(!returnNode)issues.push(issue("NO_RENDER","No single JSX return was found."));
  const edits=[];
  function expr(n,local=new Map(),allowState=true,depth=0){
    if(depth>40)return fail(n,"DEPTH","Expression is too deeply nested.");
    n=unwrap(n);
    const literal=kindOfLiteral(n);if(literal)return literal;
    if(ts.isIdentifier(n)){
      if(local.has(n.text))return local.get(n.text);
      if(allowState&&stateTypes.has(n.text)){edits.push([n.getStart(sf),n.end,n.text+"()"]);return stateTypes.get(n.text);}
      return fail(n,"UNSUPPORTED_REFERENCE","Only primitive literals and declared state reads are supported in expressions.");
    }
    if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.ExclamationToken){
      return expr(n.operand,local,allowState,depth+1)==="boolean"?"boolean":fail(n,"EXPRESSION_TYPE","Negation requires boolean state.");
    }
    if(ts.isBinaryExpression(n)){
      const a=expr(n.left,local,allowState,depth+1),b=expr(n.right,local,allowState,depth+1),op=n.operatorToken.kind;
      if(!a||!b)return null;
      if([ts.SyntaxKind.EqualsEqualsEqualsToken,ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(op)&&a===b)return "boolean";
      if([ts.SyntaxKind.GreaterThanToken,ts.SyntaxKind.GreaterThanEqualsToken,ts.SyntaxKind.LessThanToken,ts.SyntaxKind.LessThanEqualsToken].includes(op)&&a===b&&a==="number")return "boolean";
      if([ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken].includes(op)&&a==="boolean"&&b==="boolean")return "boolean";
      if(op===ts.SyntaxKind.PlusToken&&a===b&&["number","string"].includes(a))return a;
      if([ts.SyntaxKind.MinusToken,ts.SyntaxKind.AsteriskToken,ts.SyntaxKind.SlashToken,ts.SyntaxKind.PercentToken].includes(op)&&a==="number"&&b==="number")return "number";
      return fail(n,"EXPRESSION_TYPE","Unsupported operator or operand types; rewrite explicitly before migrating.");
    }
    if(ts.isConditionalExpression(n)){
      const condition=expr(n.condition,local,allowState,depth+1),a=expr(n.whenTrue,local,allowState,depth+1),b=expr(n.whenFalse,local,allowState,depth+1);
      return condition==="boolean"&&a&&a===b?a:fail(n,"EXPRESSION_TYPE","Conditional must select scalar values of the same type.");
    }
    return fail(n,"UNSUPPORTED_EXPRESSION","Calls, property access, object/array expressions, template substitutions and JSX-valued expressions need review.");
  }
  function handler(n){
    if(!ts.isArrowFunction(n)||n.parameters.length||n.typeParameters||n.type||mods(n).length||ts.isBlock(n.body))return fail(n,"UNSUPPORTED_HANDLER","Use an inline zero-argument arrow calling exactly one state setter.");
    const call=unwrap(n.body);
    if(!ts.isCallExpression(call)||!ts.isIdentifier(call.expression)||!setters.has(call.expression.text)||call.arguments.length!==1||call.typeArguments||call.questionDotToken)return fail(n,"UNSUPPORTED_HANDLER","Only one supported state setter call is allowed per event.");
    const state=setters.get(call.expression.text),type=stateTypes.get(state),arg=unwrap(call.arguments[0]);
    if(ts.isArrowFunction(arg)){
      const param=arg.parameters[0];
      if(arg.parameters.length!==1||!ts.isIdentifier(param.name)||param.initializer||param.dotDotDotToken||param.type||arg.type||arg.typeParameters||mods(arg).length||ts.isBlock(arg.body)||!safeName(param.name.text))return fail(arg,"UNSUPPORTED_UPDATER","Use a single scalar updater parameter and expression.");
      if(expr(arg.body,new Map([[param.name.text,type]]),false)!==type)return fail(arg,"UPDATER_TYPE","Updater must return the same primitive type.");
      edits.push([call.expression.getStart(sf),call.expression.end,state+".update"]);
    }else{
      if(expr(arg)!==type)return fail(arg,"SETTER_TYPE","Setter must receive the same primitive type.");
      edits.push([call.expression.getStart(sf),call.expression.end,state+".set"]);
    }
    return "handler";
  }
  function jsx(n,depth=0){
    n=unwrap(n);
    if(depth>30)return fail(n,"DEPTH","JSX nesting is too deep.");
    if(ts.isJsxFragment(n)){signature.push({tag:"fragment",attrs:[]});for(const c of n.children)child(c,depth+1);signature.push({end:"fragment"});return;}
    if(!ts.isJsxElement(n)&&!ts.isJsxSelfClosingElement(n))return fail(n,"UNSUPPORTED_JSX","Return native HTML JSX, not custom components or conditional JSX.");
    const open=ts.isJsxElement(n)?n.openingElement:n,tag=open.tagName.getText(sf);
    if(!tags.has(tag))return fail(n,"UNSUPPORTED_TAG","Unsupported element "+tag+"; custom components, forms, links and external assets need review.");
    const keys=[],seen=new Set();
    for(const a of open.attributes.properties){
      if(!ts.isJsxAttribute(a)){report(a,"JSX_SPREAD","JSX spread props require manual migration.");continue;}
      const key=a.name.getText(sf);
      if(seen.has(key)){report(a,"DUPLICATE_ATTRIBUTE","Duplicate JSX attribute.");continue;}seen.add(key);
      const val=a.initializer;
      if(key==="onClick"&&tag==="button"&&val&&ts.isJsxExpression(val)&&val.expression){handler(val.expression);keys.push(["onClick","handler"]);continue;}
      if(!attrs.has(key)&&!/^aria-[a-z-]+$/.test(key)&&!/^data-[a-z0-9-]+$/.test(key)){report(a,"UNSUPPORTED_ATTRIBUTE","Unsupported attribute "+key+".");continue;}
      if(key==="htmlFor"&&tag!=="label"||key==="type"&&(tag!=="button"||!val||!ts.isStringLiteral(val)||val.text!=="button")||key==="disabled"&&tag!=="button"){report(a,"UNSUPPORTED_ATTRIBUTE","Unsupported attribute on "+tag+".");continue;}
      const expected=["disabled","hidden"].includes(key)?"boolean":key==="tabIndex"?"number":"string";
      if(!val){if(expected!=="boolean")report(a,"ATTRIBUTE_TYPE","Attribute requires a value.");keys.push([key,true]);}
      else if(ts.isStringLiteral(val)){if(expected!=="string")report(a,"ATTRIBUTE_TYPE","Attribute requires "+expected+".");if(/&[A-Za-z#]/.test(val.text))report(a,"HTML_ENTITY","Encoded HTML entities require review.");keys.push([key,val.text]);}
      else if(ts.isJsxExpression(val)&&val.expression){const actual=expr(val.expression);if(actual!==expected)report(a,"ATTRIBUTE_TYPE","Attribute requires "+expected+".");keys.push([key,"expression"]);}
      else report(a,"ATTRIBUTE_TYPE","Invalid JSX attribute.");
    }
    signature.push({tag,attrs:keys});
    if(ts.isJsxElement(n))for(const c of n.children)child(c,depth+1);
    signature.push({end:tag});
  }
  function child(c,depth){
    if(ts.isJsxText(c)){if(/&[A-Za-z#]/.test(c.getText(sf)))report(c,"HTML_ENTITY","Encoded JSX entities require review.");signature.push({text:c.getText(sf)});}
    else if(ts.isJsxExpression(c)){if(c.expression){const type=expr(c.expression);if(type!=="string"&&type!=="number")report(c,"CHILD_TYPE","JSX expression must produce string or number; boolean child rendering differs.");signature.push({expression:true});}}
    else jsx(c,depth);
  }
  if(returnNode){jsx(returnNode);const start=returnNode.getStart(sf);jsxText=source.slice(start,returnNode.end);for(const [a,b,value] of edits.sort((x,y)=>y[0]-x[0]))jsxText=jsxText.slice(0,a-start)+value+jsxText.slice(b-start);}
  if(issues.length)return {supported:false,issues,states,css,signature,code:null};
  const code=[...(states.length?['import { signal } from "@rivunex/core";']:[]),...css.map(c=>'import '+JSON.stringify(c)+';'),"", "export default function App() {",...states.map(s=>"  const "+s.name+" = signal("+s.initial+");"),"  return "+jsxText+";","}",""].join("\n");
  return {supported:true,issues,states,css,signature,code};
}

// Compare structure without executing either application. Source is parsed by TypeScript.
export function structure(source){
  const sf=parse(source),items=[];
  const walk=n=>{
    if(ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n)){
      const open=ts.isJsxElement(n)?n.openingElement:n;
      items.push({tag:open.tagName.getText(sf),attrs:open.attributes.properties.map(a=>{
        if(!ts.isJsxAttribute(a))return ["spread"];
        const key=a.name.getText(sf),name=key==="className"?"class":key==="htmlFor"?"for":key;
        return [name,!a.initializer?true:ts.isStringLiteral(a.initializer)?a.initializer.text:"expression"];
      })});
      if(ts.isJsxElement(n))for(const c of n.children){if(ts.isJsxText(c))items.push({text:c.getText(sf)});else if(ts.isJsxExpression(c)){if(c.expression)items.push({expression:true});}else walk(c);}
      items.push({end:open.tagName.getText(sf)});return;
    }
    if(ts.isJsxFragment(n)){items.push({tag:"fragment"});for(const c of n.children){if(ts.isJsxText(c))items.push({text:c.getText(sf)});else if(ts.isJsxExpression(c)){if(c.expression)items.push({expression:true});}else walk(c);}items.push({end:"fragment"});return;}
    ts.forEachChild(n,walk);
  };walk(sf);return items;
}
export function normalizeAttributes(code){
  const sf=parse(code),edits=[];
  function walk(n){if(ts.isJsxAttribute(n)){
    const name=n.name.getText(sf);
    if(name==="className"||name==="htmlFor")edits.push([n.name.getStart(sf),n.name.end,name==="className"?"class":"for"]);
  }ts.forEachChild(n,walk);}walk(sf);
  const repaired=edits.length;
  for(const [a,b,value] of edits.sort((x,y)=>y[0]-x[0]))code=code.slice(0,a)+value+code.slice(b);
  return {code,repaired};
}
