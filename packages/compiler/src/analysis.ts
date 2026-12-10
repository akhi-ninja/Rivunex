import ts from "typescript";
import {compile,type CompilerDiagnostic,type CompileOptions} from "./index.js";
export interface Location {readonly start:number;readonly end:number;readonly line:number;readonly column:number;}
export interface ImportFact extends Location {readonly specifier:string;readonly kind:"import"|"export"|"dynamic";readonly typeOnly:boolean;}
export interface ElementFact extends Location {readonly tag:string;readonly intrinsic:boolean;readonly parent:number|null;readonly component:string|null;readonly attributes:readonly string[];readonly dynamicAttributes:readonly string[];readonly events:readonly string[];}
export interface ComponentFact extends Location {readonly name:string;readonly elements:number;readonly componentReferences:readonly string[];readonly branches:number;}
export interface ReactiveFact extends Location {readonly api:string;readonly component:string|null;}
export interface ModuleAnalysis {
  readonly version:1;
  readonly fileName:string;
  readonly target:"dom"|"server"|"hydration";
  readonly imports:readonly ImportFact[];
  readonly components:readonly ComponentFact[];
  readonly elements:readonly ElementFact[];
  readonly reactiveCalls:readonly ReactiveFact[];
  readonly diagnostics:readonly CompilerDiagnostic[];
  readonly metrics:{readonly elementCount:number;readonly componentCount:number;readonly maxJSXDepth:number;readonly dynamicAttributeCount:number;readonly eventCount:number};
}
const reactive=new Set(["signal","computed","effect","watch","batch","createStore","defineStore"]);
const intrinsic=(tag:string)=>/^[a-z][a-zA-Z0-9-]*$/.test(tag);
const runtimeSource=(source:string)=>["@rivunex/core","@rivunex/reactivity","@rivunex/store"].includes(source);
/** Static syntactic inventory only. No execution, type resolution, or prompt/model call. */
export function analyzeModule(source:string,options:CompileOptions={}):ModuleAnalysis{
  const fileName=options.fileName??"component.tsx",target=options.target??"dom";
  const file=ts.createSourceFile(fileName,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const imports:ImportFact[]=[],elements:ElementFact[]=[],components:ComponentFact[]=[],reactiveCalls:ReactiveFact[]=[];
  const aliases=new Map<string,string>(),namespaces=new Set<string>();
  const loc=(node:ts.Node):Location=>{const start=node.getStart(file),position=file.getLineAndCharacterOfPosition(start);return {start,end:node.getEnd(),line:position.line+1,column:position.character+1};};
  for(const statement of file.statements){
    if(!ts.isImportDeclaration(statement)||!ts.isStringLiteral(statement.moduleSpecifier)||!runtimeSource(statement.moduleSpecifier.text)||statement.importClause?.isTypeOnly)continue;
    const binding=statement.importClause?.namedBindings;
    if(binding&&ts.isNamespaceImport(binding))namespaces.add(binding.name.text);
    else if(binding&&ts.isNamedImports(binding))for(const item of binding.elements)if(!item.isTypeOnly&&reactive.has((item.propertyName??item.name).text))aliases.set(item.name.text,(item.propertyName??item.name).text);
  }
  type MutableComponent={name:string;node:ts.Node;elements:number;references:Set<string>;branches:number};
  const componentStack:MutableComponent[]=[];
  let maxDepth=0;
  function componentName(node:ts.Node):string|undefined{
    if(ts.isFunctionDeclaration(node)&&node.name&&/^[A-Z]/.test(node.name.text))return node.name.text;
    if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&/^[A-Z]/.test(node.name.text)&&node.initializer&&(ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer)))return node.name.text;
  }
  function walk(node:ts.Node,parent:number|null,depth:number):void{
    const name=componentName(node);
    if(name)componentStack.push({name,node,elements:0,references:new Set(),branches:0});
    const current=componentStack.at(-1);
    if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)){
      const clause=node.importClause,binding=clause?.namedBindings;
      const typeOnly=!!clause?.isTypeOnly||!!(clause&&!clause.name&&binding&&ts.isNamedImports(binding)&&binding.elements.length&&binding.elements.every(e=>e.isTypeOnly));
      imports.push({...loc(node),specifier:node.moduleSpecifier.text,kind:"import",typeOnly});
    }else if(ts.isExportDeclaration(node)&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier)){
      imports.push({...loc(node),specifier:node.moduleSpecifier.text,kind:"export",typeOnly:node.isTypeOnly});
    }else if(ts.isCallExpression(node)){
      if(node.expression.kind===ts.SyntaxKind.ImportKeyword&&node.arguments.length===1&&ts.isStringLiteralLike(node.arguments[0]))imports.push({...loc(node),specifier:node.arguments[0].text,kind:"dynamic",typeOnly:false});
      let api:string|undefined;
      if(ts.isIdentifier(node.expression))api=aliases.get(node.expression.text);
      else if(ts.isPropertyAccessExpression(node.expression)&&ts.isIdentifier(node.expression.expression)&&namespaces.has(node.expression.expression.text)&&reactive.has(node.expression.name.text))api=node.expression.name.text;
      if(api)reactiveCalls.push({...loc(node),api,component:current?.name??null});
    }
    if(current&&(ts.isConditionalExpression(node)||ts.isIfStatement(node)||ts.isBinaryExpression(node)&&[ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)))current.branches++;
    if(ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node)){
      const opening=ts.isJsxElement(node)?node.openingElement:node,tag=opening.tagName.getText(file),isIntrinsic=intrinsic(tag);
      const attributes:string[]=[],dynamicAttributes:string[]=[],events:string[]=[];
      for(const attr of opening.attributes.properties){
        if(ts.isJsxSpreadAttribute(attr))continue;
        const key=attr.name.getText(file);attributes.push(key);
        if(isIntrinsic&&/^on[A-Z]/.test(key))events.push(key.slice(2).toLowerCase());
        else if(isIntrinsic&&attr.initializer&&ts.isJsxExpression(attr.initializer))dynamicAttributes.push(key);
      }
      const index=elements.length;
      elements.push({...loc(node),tag,intrinsic:isIntrinsic,parent,component:current?.name??null,attributes,dynamicAttributes,events});
      if(current){current.elements++;if(!isIntrinsic)current.references.add(tag);}
      maxDepth=Math.max(maxDepth,depth+1);
      ts.forEachChild(node,child=>walk(child,index,depth+1));
    }else ts.forEachChild(node,child=>walk(child,parent,depth));
    if(name){const item=componentStack.pop()!;components.push({...loc(item.node),name:item.name,elements:item.elements,componentReferences:[...item.references].sort(),branches:item.branches});}
  }
  walk(file,null,0);
  const diagnostics=compile(source,{...options,fileName,target,sourceMap:false}).diagnostics;
  components.sort((a,b)=>a.start-b.start);
  return {version:1,fileName,target,imports,components,elements,reactiveCalls,diagnostics,metrics:{elementCount:elements.length,componentCount:components.length,maxJSXDepth:maxDepth,dynamicAttributeCount:elements.reduce((n,e)=>n+e.dynamicAttributes.length,0),eventCount:elements.reduce((n,e)=>n+e.events.length,0)}};
}
export interface AnalysisInput {readonly fileName:string;readonly source:string;readonly target?:CompileOptions["target"];}
export interface ModuleEdge {readonly from:string;readonly to:string;readonly kind:ImportFact["kind"];}
export interface ApplicationManifest {
  readonly version:1;
  readonly modules:readonly ModuleAnalysis[];
  readonly edges:readonly ModuleEdge[];
  readonly unresolved:readonly {from:string;specifier:string;kind:ImportFact["kind"]}[];
}
function localName(name:string):string{
  if(!name||name.startsWith("/")||name.includes("\\")||name.split("/").some(part=>!part||part==="."||part==="..")||!/^[-A-Za-z0-9_./]+$/.test(name))throw Error("Expected portable project-relative file name");
  return name;
}
function resolveLocal(from:string,specifier:string,known:Set<string>):string|undefined{
  if(!specifier.startsWith("./")&&!specifier.startsWith("../"))return;
  const parts=from.split("/").slice(0,-1);
  for(const part of specifier.split("/")){
    if(part==="."||!part)continue;
    if(part===".."){if(!parts.length)return;parts.pop();}else parts.push(part);
  }
  const base=parts.join("/");
  for(const candidate of [base,base.replace(/\.js$/,".ts"),base.replace(/\.js$/,".tsx"),base+".ts",base+".tsx",base+".js",base+".jsx",base+"/index.ts",base+"/index.tsx",base+"/index.js"])if(known.has(candidate))return candidate;
}
/** Explicit source list: no filesystem access, module loading, or dependency installation. */
export function analyzeApplication(inputs:readonly AnalysisInput[]):ApplicationManifest{
  const known=new Set<string>();let chars=0;
  if(inputs.length>1000)throw Error("Too many analysis modules");
  for(const input of inputs){
    const name=localName(input.fileName);
    if(known.has(name))throw Error("Duplicate analysis module: "+name);
    known.add(name);chars+=input.source.length;if(chars>5000000)throw Error("Analysis source limit exceeded");
  }
  const modules=[...inputs].sort((a,b)=>a.fileName<b.fileName?-1:a.fileName>b.fileName?1:0).map(input=>analyzeModule(input.source,{fileName:input.fileName,target:input.target}));
  const edges:ModuleEdge[]=[],unresolved:ApplicationManifest["unresolved"][number][]=[];
  for(const module of modules)for(const item of module.imports){
    if(item.typeOnly)continue;
    const to=resolveLocal(module.fileName,item.specifier,known);
    if(to)edges.push({from:module.fileName,to,kind:item.kind});
    else unresolved.push({from:module.fileName,specifier:item.specifier,kind:item.kind});
  }
  return {version:1,modules,edges,unresolved};
}
