import ts from "typescript";

export interface SourceSpan { start: number; end: number; }
export interface CompilerDiagnostic extends SourceSpan { code: string; severity: "error" | "warning"; message: string; }
export interface ElementMetadata extends SourceSpan {
  tag: string; attributes: string[]; reactiveAttributes: string[]; events: string[];
}
export interface CompileResult {
  code: string | null; map: string | undefined; diagnostics: CompilerDiagnostic[];
  metadata: { version: 1; fileName: string; target: "dom" | "server" | "hydration"; elements: ElementMetadata[] };
}
export interface CompileOptions { fileName?: string; sourceMap?: boolean; target?: "dom" | "server" | "hydration"; }

/** Compile a deliberately restricted TSX subset into direct mount instructions.
 * No expression evaluation or application code execution occurs at compile time.
 */
export function compile(source: string, options: CompileOptions = {}): CompileResult {
  const fileName = options.fileName ?? "component.tsx";
  const target = options.target ?? "dom";
  const diagnostics: CompilerDiagnostic[] = [];
  const elements: ElementMetadata[] = [];
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const span = (node: ts.Node) => ({start:node.getStart(file),end:node.getEnd()});
  const report = (node:ts.Node,code:string,message:string,severity:"error"|"warning"="error") => diagnostics.push({...span(node),code,message,severity});
  // Choose a namespace alias that cannot shadow any existing identifier.
  const identifiers = new Set<string>();
  const scan = (node:ts.Node):void => { if(ts.isIdentifier(node)) identifiers.add(node.text); ts.forEachChild(node,scan); };
  scan(file);
  let alias = "__rivunex";
  while(identifiers.has(alias)) alias += "_";
  const result = ts.transpileModule(source, {
    fileName,
    reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.Preserve,sourceMap:options.sourceMap??true,inlineSources:options.sourceMap??true},
    transformers:{before:[context=>{
      const f=context.factory;
      const runtime=(name:string,args:ts.Expression[])=>f.createCallExpression(f.createPropertyAccessExpression(f.createIdentifier(alias),name),undefined,args);
      const arrow=(expr:ts.Expression)=>f.createArrowFunction(undefined,undefined,[],undefined,f.createToken(ts.SyntaxKind.EqualsGreaterThanToken),f.createParenthesizedExpression(expr));
      const prop=(name:string,value:ts.Expression)=>f.createPropertyAssignment(f.createComputedPropertyName(f.createStringLiteral(name)),value);
      const obj=(props:ts.ObjectLiteralElementLike[])=>f.createObjectLiteralExpression(props,false);
      const array=(values:ts.Expression[])=>f.createArrayLiteralExpression(values,false);
      const visitExpr=(expr:ts.Expression)=>ts.visitNode(expr,visit) as ts.Expression;
      const empty=()=>runtime("fragment",[array([])]);
      const hasJSX=(node:ts.Node):boolean=>ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node)||ts.isJsxFragment(node)||!!ts.forEachChild(node,n=>hasJSX(n)||undefined);
      const unwrap=(expr:ts.Expression):ts.Expression=>ts.isParenthesizedExpression(expr)?unwrap(expr.expression):expr;
      const asMount=(expr:ts.Expression):ts.Expression=>{
        expr=unwrap(expr);
        if(ts.isJsxElement(expr)||ts.isJsxSelfClosingElement(expr)||ts.isJsxFragment(expr))return visitExpr(expr);
        if(expr.kind===ts.SyntaxKind.NullKeyword||expr.kind===ts.SyntaxKind.FalseKeyword)return empty();
        if(ts.isConditionalExpression(expr))return runtime("when",[arrow(visitExpr(expr.condition)),asMount(expr.whenTrue),asMount(expr.whenFalse)]);
        if(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken&&hasJSX(expr.right))return runtime("when",[arrow(visitExpr(expr.left)),asMount(expr.right)]);
        if(hasJSX(expr)){
          report(expr,"RIV-COMP-004","Unsupported JSX expression; use a conditional or explicit each() mount.");
          return empty();
        }
        if ((ts.isIdentifier(expr) && expr.text==="children") ||
            (ts.isPropertyAccessExpression(expr) && expr.name.text==="children")) {
          return runtime("slot",[visitExpr(expr)]);
        }
        return runtime("text",[arrow(visitExpr(expr))]);
      };
      const children=(nodes:readonly ts.JsxChild[]):ts.Expression[]=>{
        const output:ts.Expression[]=[];
        for(const node of nodes){
          if(ts.isJsxText(node)){
            // JSX-style line normalization, preserving deliberate same-line spaces.
            const lines=node.text.replace(/\r\n?/g,"\n").split("\n");
            const normalized=lines.map((line,i)=>{
              let s=line.replace(/\t/g," ");
              if(i>0)s=s.replace(/^ +/,"");
              if(i<lines.length-1)s=s.replace(/ +$/,"");
              return s;
            }).filter(s=>s.length>0).join(" ");
            if(normalized) output.push(runtime("text",[f.createStringLiteral(normalized)]));
          }else if(ts.isJsxExpression(node)){
            if(node.dotDotDotToken) report(node,"RIV-COMP-002","JSX spread children are not supported.");
            else if(node.expression) output.push(asMount(node.expression));
          }else output.push(visitExpr(node));
        }
        return output;
      };
      function lower(node:ts.JsxElement|ts.JsxSelfClosingElement):ts.Expression{
        const opening=ts.isJsxElement(node)?node.openingElement:node;
        const tag=opening.tagName.getText(file);
        const intrinsic=/^[a-z][a-zA-Z0-9-]*$/.test(tag);
        const attrs:ts.ObjectLiteralElementLike[]=[],bindings:ts.ObjectLiteralElementLike[]=[],events:ts.ObjectLiteralElementLike[]=[],props:ts.ObjectLiteralElementLike[]=[];
        const refs:ts.ObjectLiteralElementLike[]=[];
        const meta:ElementMetadata={...span(node),tag,attributes:[],reactiveAttributes:[],events:[]};
        elements.push(meta);
        const names=new Set<string>();
        for(const attr of opening.attributes.properties){
          if(ts.isJsxSpreadAttribute(attr)){report(attr,"RIV-COMP-001","JSX spread attributes are not supported.");continue;}
          const name=attr.name.getText(file);
          if(names.has(name)){report(attr,"RIV-COMP-003","Duplicate attribute: "+name);continue;}
          names.add(name);meta.attributes.push(name);
          const init=attr.initializer;
          let expression:ts.Expression;
          const dynamic=!!init&&ts.isJsxExpression(init);
          if(!init)expression=f.createTrue();
          else if(ts.isStringLiteral(init))expression=f.createStringLiteral(init.text);
          else if(ts.isJsxExpression(init)&&init.expression)expression=visitExpr(init.expression);
          else {report(attr,"RIV-COMP-005","Unsupported attribute initializer.");continue;}
          if(!intrinsic){props.push(prop(name,expression));continue;}
          if(name==="ref"){
            if(!dynamic)report(attr,"RIV-COMP-009","Element refs require an expression.");
            else if(target!=="server")refs.push(prop("ref",expression));
          }else if(/^on[A-Z]/.test(name)){
            if(!dynamic){report(attr,"RIV-COMP-006","Event handlers require an expression.");continue;}
            const event=name.slice(2).toLowerCase();
            // Explicit callable wrapper resolves the handler at event time.
            const e=f.createUniqueName("__event");
            events.push(prop(event,f.createArrowFunction(undefined,undefined,[f.createParameterDeclaration(undefined,undefined,e)],undefined,f.createToken(ts.SyntaxKind.EqualsGreaterThanToken),f.createCallExpression(f.createParenthesizedExpression(expression),undefined,[e]))));
            meta.events.push(event);
          }else if(name.toLowerCase().startsWith("on")||name==="style"||name==="key"){
            report(attr,"RIV-COMP-007","Unsupported intrinsic attribute: "+name);
          }else if(dynamic){bindings.push(prop(name,arrow(expression)));meta.reactiveAttributes.push(name);}
          else attrs.push(prop(name,expression));
        }
        const childNodes=ts.isJsxElement(node)?children(node.children):[];
        if(intrinsic){
          if(tag==="img"&&!names.has("alt"))report(node,"RIV-A11Y-001","Image is missing alternative text.","warning");
          if(tag==="button"&&!names.has("type"))report(node,"RIV-A11Y-002","Consider an explicit button type.","warning");
          const options:ts.ObjectLiteralElementLike[]=[];
          if(attrs.length)options.push(prop("attrs",obj(attrs)));
          if(bindings.length)options.push(prop("bindings",obj(bindings)));
          if(events.length && target!=="server")options.push(prop("events",obj(events)));
          options.push(...refs);
          const args:ts.Expression[]=[f.createStringLiteral(tag)];
          if(options.length || childNodes.length)args.push(obj(options));
          if(childNodes.length)args.push(array(childNodes));
          return runtime("element",args);
        }
        if(!ts.isIdentifier(opening.tagName)&&!ts.isPropertyAccessExpression(opening.tagName)){
          report(node,"RIV-COMP-008","Unsupported component tag.");return empty();
        }
        if(childNodes.length) {
          if(names.has("children"))report(node,"RIV-COMP-003","Duplicate children property.");
          props.push(prop("children",runtime("fragment",[array(childNodes)])));
        }
        return runtime("child",[opening.tagName,obj(props)]);
      }
      const visit:ts.Visitor=node=>{
        if(ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node))return lower(node);
        if(ts.isJsxFragment(node))return runtime("fragment",[array(children(node.children))]);
        return ts.visitEachChild(node,visit,context);
      };
      return sf=>{
        const transformed=ts.visitNode(sf,visit) as ts.SourceFile;
        if(!elements.length&&!hasJSX(sf))return transformed;
        const imp=f.createImportDeclaration(undefined,f.createImportClause(false,undefined,f.createNamespaceImport(f.createIdentifier(alias))),f.createStringLiteral(target === "server" ? "@rivunex/runtime-server" : target === "hydration" ? "@rivunex/hydration" : "@rivunex/runtime-dom"));
        // Keep directive prologue intact.
        const statements=[...transformed.statements];let i=0;
        while(i<statements.length&&ts.isExpressionStatement(statements[i])&&ts.isStringLiteral((statements[i] as ts.ExpressionStatement).expression))i++;
        statements.splice(i,0,imp);
        return f.updateSourceFile(transformed,statements);
      };
    }]}
  });
  for(const d of result.diagnostics??[]){
    diagnostics.push({code:"TS"+d.code,severity:d.category===ts.DiagnosticCategory.Error?"error":"warning",message:ts.flattenDiagnosticMessageText(d.messageText,"\n"),start:d.start??0,end:(d.start??0)+(d.length??0)});
  }
  return {code:diagnostics.some(d=>d.severity==="error")?null:result.outputText,map:result.sourceMapText,diagnostics,metadata:{version:1,fileName,target,elements}};
}
