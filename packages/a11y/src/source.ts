import ts from "typescript";
import {analyzeModule} from "@rivunex/compiler/analysis";
import {report,type Finding,type AuditReport} from "./index.js";
/** Source-only checks complement DOM audits; dynamic expressions are not evaluated. */
export function auditSource(source:string,fileName="component.tsx"):AuditReport{
  const analysis=analyzeModule(source,{fileName});
  const findings:Finding[]=[];
  for(const diagnostic of analysis.diagnostics){
    if(diagnostic.code==="RIV-A11Y-001")findings.push({rule:"image-alt",severity:"error",wcag:"1.1.1",message:"Image lacks an alt attribute.",remediation:"Supply meaningful alt text or empty alt for a decorative image.",location:fileName+":"+diagnostic.start});
    if(diagnostic.code==="RIV-A11Y-002")findings.push({rule:"button-type",severity:"review",wcag:"3.2.2",message:"Button type is implicit.",remediation:"Specify button, submit or reset as appropriate.",location:fileName+":"+diagnostic.start});
  }
  const file=ts.createSourceFile(fileName,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  function visit(node:ts.Node):void{
    if(ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node)){
      const opening=ts.isJsxElement(node)?node.openingElement:node,tag=opening.tagName.getText(file);
      const attrs=new Map<string,ts.JsxAttribute>();
      for(const attr of opening.attributes.properties)if(ts.isJsxAttribute(attr))attrs.set(attr.name.getText(file),attr);
      const literal=(name:string)=>{const init=attrs.get(name)?.initializer;return init&&ts.isStringLiteral(init)?init.text:undefined;};
      const pos=file.getLineAndCharacterOfPosition(node.getStart(file)),location=fileName+":"+(pos.line+1)+":"+(pos.character+1);
      const add=(rule:string,wcag:string,message:string,remediation:string)=>findings.push({rule,severity:"review",wcag,message,remediation,location});
      if(tag==="input"&&literal("type")!=="hidden"&&!attrs.has("id")&&!attrs.has("aria-label")&&!attrs.has("aria-labelledby")&&!attrs.has("title")&&!["submit","reset","button","image"].includes(literal("type")??""))add("input-label","4.1.2","Input has no explicit label reference.","Verify an enclosing label or provide an ID and associated label.");
      if(attrs.has("onClick")&&!["button","a","input","select","textarea","summary"].includes(tag)&&/^[a-z]/.test(tag)&&!attrs.has("onKeyDown")&&!attrs.has("onKeyUp"))add("pointer-only","2.1.1","Click handler on a non-native control needs keyboard review.","Prefer a native button or implement equivalent keyboard interaction.");
      const tabindex=literal("tabIndex")??literal("tabindex");if(tabindex!==undefined&&Number(tabindex)>0)add("positive-tabindex","2.4.3","Positive tabindex changes focus order.","Prefer natural document order.");
    }
    ts.forEachChild(node,visit);
  }
  visit(file);return report(findings);
}
