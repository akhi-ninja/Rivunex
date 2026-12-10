export interface Finding {
  readonly rule:string;readonly severity:"error"|"review";readonly wcag:string;
  readonly message:string;readonly remediation:string;readonly location:string;
}
export interface AuditReport {readonly version:1;readonly findings:readonly Finding[];readonly errors:number;readonly reviews:number;}
export function report(findings:readonly Finding[]):AuditReport{
  const copy=Object.freeze(findings.map(f=>Object.freeze({...f})));
  return Object.freeze({version:1,findings:copy,errors:copy.filter(f=>f.severity==="error").length,reviews:copy.filter(f=>f.severity==="review").length});
}
export function assertAccessibility(result:AuditReport,options:{failOnReview?:boolean}={}):void{
  if(result.errors||options.failOnReview&&result.reviews)throw Error("Accessibility audit: "+result.errors+" errors, "+result.reviews+" review findings");
}
function luminance(color:string):number{
  if(!/^#[0-9a-f]{6}$/i.test(color))throw Error("Expected opaque six-digit RGB hex color");
  const channels=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;
}
export function contrast(foreground:string,background:string){
  const a=luminance(foreground),b=luminance(background);
  const ratio=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  return Object.freeze({ratio,aaNormal:ratio>=4.5,aaLarge:ratio>=3,aaaNormal:ratio>=7,aaaLarge:ratio>=4.5});
}
const controls="button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=link]";
const boolAria=["aria-hidden","aria-expanded","aria-selected","aria-disabled","aria-required","aria-modal","aria-busy"];
/** Limited accessible-name heuristic, deliberately not the full AccName algorithm. */
function hasName(node:Element,doc:Document):boolean{
  const ids=node.getAttribute("aria-labelledby")?.trim();
  if(ids&&ids.split(/\s+/).some(id=>doc.getElementById(id)?.textContent?.trim()))return true;
  if(node.getAttribute("aria-label")?.trim())return true;
  if(node.tagName==="INPUT"||node.tagName==="SELECT"||node.tagName==="TEXTAREA"){
    const labeled=node as HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement;
    if(Array.from(labeled.labels??[]).some(label=>label.textContent?.trim()))return true;
    if(node.tagName==="INPUT"){
      const input=node as HTMLInputElement;
      if(input.type==="image")return !!input.alt.trim();
      if(input.type==="submit"||input.type==="reset")return true;
      if(input.type==="button")return !!input.value.trim();
    }
  }else if(node.textContent?.trim()||Array.from(node.querySelectorAll("img[alt]")).some(img=>img.getAttribute("alt")?.trim()))return true;
  return !!node.getAttribute("title")?.trim();
}
export function auditDOM(root:Document|Element):AuditReport{
  const doc=root.nodeType===9?root as Document:(root as Element).ownerDocument;
  const nodes=Array.from(root.querySelectorAll("*"));if(root.nodeType===1)nodes.unshift(root as Element);
  const findings:Finding[]=[],ids=new Set<string>();let previousHeading=0;
  const add=(node:Element,index:number,rule:string,severity:Finding["severity"],wcag:string,message:string,remediation:string)=>findings.push({rule,severity,wcag,message,remediation,location:node.tagName.toLowerCase()+"["+index+"]"});
  for(const [index,node] of nodes.entries()){
    const id=node.getAttribute("id");if(id){if(ids.has(id))add(node,index,"duplicate-id","review","4.1.2","Duplicate ID may make references ambiguous.","Use unique IDs and verify label and ARIA references.");ids.add(id);}
    if(node.closest("[hidden],[aria-hidden=true]"))continue;
    if(node.tagName==="IMG"&&!node.hasAttribute("alt"))add(node,index,"image-alt","error","1.1.1","Image lacks an alt attribute.","Provide meaningful alt text or an empty alt for decorative images.");
    if(node.matches(controls)&&!hasName(node,doc))add(node,index,"control-name","review","4.1.2","No accessible name found by the heuristic.","Provide visible text, an associated label or a valid ARIA name; verify with assistive technology.");
    for(const attr of ["aria-labelledby","aria-describedby","aria-controls"]){
      const value=node.getAttribute(attr);if(value?.trim()&&value.trim().split(/\s+/).some(ref=>!doc.getElementById(ref)))add(node,index,"broken-aria-reference","error","4.1.2","ARIA reference points to a missing ID.","Reference existing unique element IDs.");
    }
    for(const attr of boolAria){const v=node.getAttribute(attr);if(v!==null&&v!=="true"&&v!=="false"&&!(v==="undefined"&&["aria-expanded","aria-selected"].includes(attr)))add(node,index,"aria-boolean","error","4.1.2","Invalid value for "+attr+".","Use a supported ARIA value.");}
    if(/^H[1-6]$/.test(node.tagName)){
      const level=Number(node.tagName[1]);if(previousHeading&&level>previousHeading+1)add(node,index,"heading-order","review","1.3.1","Heading level skips a level.","Review the document outline and use appropriate heading levels.");previousHeading=level;
    }
    if(node.hasAttribute("tabindex")&&Number(node.getAttribute("tabindex"))>0)add(node,index,"positive-tabindex","review","2.4.3","Positive tabindex changes natural focus order.","Prefer native focus order and verify keyboard navigation.");
    if(node.matches("[role=button],[role=link]")&&!node.matches("button,a[href],input")&&(!node.hasAttribute("tabindex")||Number(node.getAttribute("tabindex"))<0))add(node,index,"custom-control-focus","review","2.1.1","Custom interactive role may not be keyboard reachable.","Prefer a native control or implement focus and keyboard behavior.");
  }
  return report(findings);
}
