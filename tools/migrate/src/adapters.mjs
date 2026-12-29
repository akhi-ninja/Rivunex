import ts from "typescript";
import {inspectReact,MAX_SOURCE} from "./react.mjs";

const fail=message=>{throw Error(message)};
const requireThat=(condition,message)=>{if(!condition)fail(message)};
const identifier=n=>ts.isIdentifier(n)?n.text:null;
const parse=source=>{
  const sf=ts.createSourceFile("component.ts",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  requireThat(!sf.parseDiagnostics.length,"Component script has invalid TypeScript syntax.");
  return sf;
};
function namedImport(n,module,name){
  const c=n?.importClause,b=c?.namedBindings;
  return !!n&&ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)&&n.moduleSpecifier.text===module&&!n.attributes&&c&&!c.isTypeOnly&&!c.name&&b&&ts.isNamedImports(b)&&b.elements.length===1&&!b.elements[0].isTypeOnly&&!b.elements[0].propertyName&&b.elements[0].name.text===name;
}
function primitive(n,sf){
  requireThat(n&&(ts.isStringLiteral(n)||ts.isNumericLiteral(n)||n.kind===ts.SyntaxKind.TrueKeyword||n.kind===ts.SyntaxKind.FalseKeyword||ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(n.operand)),"State must start with a primitive string, number or boolean literal.");
  return n.getText(sf);
}
function vue(source){
  const parts=source.trim().match(/^<script setup(?: lang="ts")?>([\s\S]*?)<\/script>\s*<template>([\s\S]*?)<\/template>$/)||source.trim().match(/^<template>([\s\S]*?)<\/template>\s*<script setup(?: lang="ts")?>([\s\S]*?)<\/script>$/);
  requireThat(parts,"Expected one <script setup> and one <template>; styles, extra blocks and external templates need review.");
  const script=parts[0].startsWith("<script")?parts[1]:parts[2],template=parts[0].startsWith("<script")?parts[2]:parts[1];
  const sf=parse(script),[imp,...rest]=sf.statements;
  requireThat(namedImport(imp,"vue","ref"),"Only import { ref } from 'vue' is supported.");
  const states=rest.map(stmt=>{
    requireThat(ts.isVariableStatement(stmt)&&!stmt.modifiers?.length&&stmt.declarationList.flags&ts.NodeFlags.Const&&stmt.declarationList.declarations.length===1,"Only const state = ref(literal) declarations are supported; effects and computed state need review.");
    const d=stmt.declarationList.declarations[0],call=d.initializer;
    requireThat(identifier(d.name)&&d.name.text!=="ref"&&!d.type&&call&&ts.isCallExpression(call)&&identifier(call.expression)==="ref"&&!call.questionDotToken&&!call.typeArguments&&call.arguments.length===1,"Expected a primitive ref declaration.");
    return [d.name.text,primitive(call.arguments[0],sf)];
  });
  return {states,template};
}
function angular(source){
  const sf=parse(source),[imp,cls,...rest]=sf.statements;
  requireThat(namedImport(imp,"@angular/core","Component")&&cls&&ts.isClassDeclaration(cls)&&!rest.length,"Expected one Angular standalone component importing only Component.");
  requireThat(["App","AppComponent"].includes(cls.name?.text)&&!cls.heritageClauses&&!cls.typeParameters&&ts.getModifiers(cls)?.length===1&&ts.getModifiers(cls)[0].kind===ts.SyntaxKind.ExportKeyword,"Expected exported App or AppComponent without inheritance.");
  const decorators=ts.getDecorators(cls),call=decorators?.[0]?.expression;
  requireThat(decorators?.length===1&&ts.isCallExpression(call)&&identifier(call.expression)==="Component"&&call.arguments.length===1&&ts.isObjectLiteralExpression(call.arguments[0]),"Expected one @Component decorator.");
  const props=new Map();
  for(const prop of call.arguments[0].properties){
    requireThat(ts.isPropertyAssignment(prop)&&identifier(prop.name)&&!props.has(prop.name.text),"Unsupported Angular metadata.");
    props.set(prop.name.text,prop.initializer);
  }
  requireThat(props.size===3&&props.get("standalone")?.kind===ts.SyntaxKind.TrueKeyword&&props.get("selector")&&ts.isStringLiteral(props.get("selector"))&&/^app-[a-z0-9-]+$/.test(props.get("selector").text)&&props.get("template")&&ts.isNoSubstitutionTemplateLiteral(props.get("template")),"Only selector, standalone: true and an inline literal template are supported; services, styles and imports need review.");
  const states=cls.members.map(n=>{
    requireThat(ts.isPropertyDeclaration(n)&&identifier(n.name)&&n.name.text!=="constructor"&&!n.name.text.startsWith("ngOn")&&!n.modifiers?.length&&!n.questionToken&&!n.exclamationToken&&!n.type,"Only primitive instance fields are supported; methods and injections need review.");
    return [n.name.text,primitive(n.initializer,sf)];
  });
  return {states,template:props.get("template").text};
}
// Strict bounded HTML subset. Every token is consumed; unsupported directives,
// arbitrary expressions, components and ambiguous markup fail closed.
function templateJSX(template,framework,states){
  const names=new Map(states.map(([name],i)=>[name,"__migrate_set_"+i]));
  requireThat(names.size===states.length&&!states.some(([name])=>name.startsWith("__migrate_set_")),"Duplicate or reserved state name.");
  let input=template.trim(),out="",stack=[],roots=0;
  const voidTags=new Set(["br","hr"]);
  const expr=raw=>{
    requireThat(raw.trim()&&!/[{};]|=>/.test(raw),"Unsupported template expression.");
    return raw.trim();
  };
  while(input){
    if(input.startsWith("{{")){
      const end=input.indexOf("}}",2);requireThat(end>=0&&stack.length,"Unclosed or top-level interpolation.");
      out+="{"+expr(input.slice(2,end))+"}";input=input.slice(end+2);continue;
    }
    if(input.startsWith("</")){
      const m=input.match(/^<\/([a-z][a-z0-9]*)\s*>/);
      requireThat(m&&stack.pop()===m[1],"Unbalanced or unsupported template element.");
      out+="</"+m[1]+">";input=input.slice(m[0].length);continue;
    }
    if(input.startsWith("<")){
      const m=input.match(/^<([a-z][a-z0-9]*)(?=\s|\/?>)/);
      requireThat(m,"Unsupported template element or comment.");
      const tag=m[1];if(!stack.length)roots++;
      out+="<"+tag;input=input.slice(m[0].length);
      const seen=new Set();
      for(;;){
        input=input.trimStart();
        if(input.startsWith(">")||input.startsWith("/>")){
          const self=input.startsWith("/>");requireThat(!self||voidTags.has(tag),"Only void elements may self-close.");
          input=input.slice(self?2:1);
          if(voidTags.has(tag))out+="/>";else{stack.push(tag);out+=">";}
          break;
        }
        const a=input.match(/^([^\s=<>\/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/);
        requireThat(a,"Attributes must be quoted; unsupported template syntax.");
        input=input.slice(a[0].length);
        const key=a[1],value=a[2]??a[3];
        let attr=key==="class"?"className":key==="for"?"htmlFor":key;
        const click=framework==="Vue"?["@click","v-on:click"].includes(key):key==="(click)";
        const binding=framework==="Vue"?key.match(/^(?::|v-bind:)(disabled|hidden)$/):key.match(/^\[(disabled|hidden)\]$/);
        if(click){
          const match=value.match(/^\s*([A-Za-z_$][\w$]*)\s*=(?!=)\s*(.+)$/s);
          requireThat(tag==="button"&&match&&names.has(match[1]),"Click must assign one declared scalar state value.");
          attr="onClick";out+=" onClick={()=>"+names.get(match[1])+"("+expr(match[2])+")}";
        }else if(binding){attr=binding[1];out+=" "+attr+"={"+expr(value)+"}";}
        else{
          requireThat(/^(?:class|for|id|title|role|type|lang|dir|aria-[a-z-]+|data-[a-z0-9-]+)$/.test(key)&&!/[<>{}&"']/.test(value),"Unsupported attribute or directive: "+key);
          out+=" "+attr+'="'+value+'"';
        }
        requireThat(!seen.has(attr),"Duplicate template attribute.");seen.add(attr);
      }continue;
    }
    const end=input.search(/<|\{\{/),part=end<0?input:input.slice(0,end);
    requireThat(part.length&&!/[{}&]/.test(part)&&(!part.trim()||stack.length),"Unsupported template text, directive or top-level content.");
    out+=part;input=input.slice(part.length);
  }
  requireThat(!stack.length&&roots===1,"Expected one balanced root element.");
  return out.trim();
}
export function inspectSource(framework,source){
  if(framework==="React")return {...inspectReact(source),comparisonSource:source};
  if(!["Vue","Angular"].includes(framework))throw Error("Unsupported source framework");
  if(typeof source!=="string"||!source.trim()||source.length>MAX_SOURCE)throw Error("Invalid or oversized source");
  try{
    const {states,template}=framework==="Vue"?vue(source):angular(source);
    const jsx=templateJSX(template,framework,states);
    const comparisonSource=['import { useState } from "react";',"export default function App() {",...states.map(([name,value],i)=>"const ["+name+", __migrate_set_"+i+"] = useState("+value+");"),"return ("+jsx+");","}"].join("\n");
    const info=inspectReact(comparisonSource);
    if(!info.supported)fail(info.issues[0]?.message??"Unsupported normalized template.");
    return {...info,comparisonSource};
  }catch(error){
    return {supported:false,issues:[{code:framework.toUpperCase()+"_UNSUPPORTED",message:error.message,line:1,severity:"blocker"}],states:[],css:[],signature:[],code:null,comparisonSource:""};
  }
}
