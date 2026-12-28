import {parseUXDocument,type UXDocument,type UXTheme,type UXSection} from "./document.js";

// Every tag and attribute is authored here. No model-supplied tag, CSS, URL or expression.
type Tag="main"|"header"|"section"|"article"|"div"|"h1"|"h2"|"h3"|"p"|"span"|"strong"|"button"|"table"|"thead"|"tbody"|"tr"|"th"|"td"|"label"|"input"|"textarea";
type Attribute=string|boolean|number;
type View=string|{tag:Tag;attrs:Readonly<Record<string,Attribute>>;children:readonly View[]};
const node=(tag:Tag,attrs:Record<string,Attribute>={},children:readonly View[]=[]):View=>({tag,attrs,children});
const cls=(tag:Tag,className:string,children:readonly View[])=>node(tag,{class:className},children);
const heading=(title:string)=>node("h2",{},[title]);
const body=(message:string)=>cls("p","rvux-muted",[message]);
const button=(label:string)=>node("button",{type:"button",class:"rvux-action",disabled:true},[label]);
function actions(label:string):View[]{return label?[button(label)]:[];}
function viewSection(s:UXSection):View{
  switch(s.kind){
    case "hero":return cls("section","rvux-hero",[heading(s.heading),body(s.body),...actions(s.action)]);
    case "text":return cls("section","rvux-panel",[heading(s.heading),body(s.body)]);
    case "metrics":return cls("section","rvux-section",[heading(s.heading),cls("div","rvux-grid",s.items.map(item=>
      cls("article","rvux-panel rvux-metric",[cls("p","rvux-muted",[item.label]),node("strong",{},[item.value]),body(item.detail)])))]);
    case "cards":return cls("section","rvux-section",[heading(s.heading),cls("div","rvux-grid",s.items.map(item=>
      cls("article","rvux-panel rvux-card",[node("h3",{},[item.title]),body(item.body),...actions(item.action)])))]);
    case "table":return cls("section","rvux-panel",[
      heading(s.heading),
      node("div",{class:"rvux-table",tabindex:0,role:"region","aria-label":s.heading},[
        node("table",{"aria-label":s.heading},[
          node("thead",{},[node("tr",{},s.columns.map(c=>node("th",{scope:"col"},[c])))]),
          node("tbody",{},s.rows.map(row=>node("tr",{},row.map(cell=>node("td",{},[cell])))))
        ])
      ])
    ]);
    case "form":return cls("section","rvux-panel rvux-form",[heading(s.heading),...s.fields.map(f=>
      node("label",{},[node("span",{},[f.label]),f.type==="textarea"?node("textarea",{placeholder:f.placeholder,rows:3,readOnly:true}):node("input",{type:f.type,placeholder:f.placeholder,readOnly:true})])
    ),button(s.action)]);
  }
}
function view(doc:UXDocument):View{
  return cls("main","rvux",[cls("header","rvux-header",[node("h1",{},[doc.title]),...(doc.subtitle?[body(doc.subtitle)]:[])]),
    ...doc.sections.map(viewSection)]);
}
function escape(value:string):string{
  return value.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]!));
}
function html(v:View):string{
  if(typeof v==="string")return escape(v);
  const attrs=Object.entries(v.attrs).map(([k,val])=>typeof val==="boolean"?(val?" "+k:""):" "+k+'="'+escape(String(val))+'"').join("");
  return "<"+v.tag+attrs+">"+(v.tag==="input"?"":v.children.map(html).join("")+"</"+v.tag+">");
}
function jsx(v:View,depth:number):string{
  const pad="  ".repeat(depth);
  if(typeof v==="string")return pad+"{"+JSON.stringify(v)+"}";
  const attrs=Object.entries(v.attrs).map(([k,val])=>" "+(k==="tabindex"?"tabIndex":k)+"={"+JSON.stringify(val)+"}").join("");
  if(!v.children.length)return pad+"<"+v.tag+attrs+" />";
  return pad+"<"+v.tag+attrs+">\n"+v.children.map(child=>jsx(child,depth+1)).join("\n")+"\n"+pad+"</"+v.tag+">";
}
function css(t:UXTheme):string{
  const radius={small:6,medium:14,large:24}[t.radius],gap=t.density==="compact"?14:24;
  return `.rvux{--rvux-bg:${t.background};--rvux-surface:${t.surface};--rvux-text:${t.text};--rvux-muted:${t.muted};--rvux-accent:${t.accent};--rvux-on-accent:${t.onAccent};--rvux-radius:${radius}px;--rvux-gap:${gap}px;box-sizing:border-box;background:var(--rvux-bg);color:var(--rvux-text);min-height:100vh;padding:clamp(16px,4vw,48px);display:grid;align-content:start;gap:var(--rvux-gap);font:16px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
.rvux *{box-sizing:border-box}.rvux h1,.rvux h2,.rvux h3,.rvux p{margin:0}.rvux h1{font-size:clamp(2rem,5vw,3.25rem);line-height:1.1;letter-spacing:-.04em}.rvux h2{font-size:clamp(1.2rem,3vw,1.65rem);line-height:1.25;letter-spacing:-.02em}.rvux h3{font-size:1.1rem;line-height:1.35}.rvux-header,.rvux-section,.rvux-card,.rvux-panel,.rvux-hero{min-width:0;display:grid;align-content:start;gap:12px}
.rvux-muted{color:var(--rvux-muted)}.rvux-panel,.rvux-hero{background:var(--rvux-surface);border-radius:var(--rvux-radius);padding:var(--rvux-gap);border:1px solid color-mix(in srgb,var(--rvux-muted) 30%,transparent)}.rvux-hero{padding:clamp(24px,5vw,56px);border-top:4px solid var(--rvux-accent)}.rvux-hero h2{font-size:clamp(1.6rem,4vw,2.6rem);max-width:28ch}.rvux-hero p{max-width:65ch}.rvux-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:var(--rvux-gap)}.rvux-metric strong{font-size:clamp(1.6rem,4vw,2.3rem);line-height:1.2;letter-spacing:-.04em}.rvux-action{justify-self:start;border:0;padding:11px 18px;border-radius:var(--rvux-radius);background:var(--rvux-accent);color:var(--rvux-on-accent);font:inherit;font-weight:650;cursor:default}.rvux-action:disabled{opacity:1}
.rvux-table{overflow:auto;max-width:100%;min-width:0}.rvux-table:focus-visible{outline:2px solid var(--rvux-text);outline-offset:3px}.rvux table{width:100%;border-collapse:collapse;text-align:left}.rvux th,.rvux td{padding:12px;min-width:100px;border-bottom:1px solid color-mix(in srgb,var(--rvux-muted) 35%,transparent);vertical-align:top}.rvux th{font-size:.88rem;color:var(--rvux-muted)}.rvux-form label{display:grid;gap:6px;min-width:0;font-weight:600}.rvux-form input,.rvux-form textarea{width:100%;min-width:0;border:1px solid var(--rvux-muted);background:var(--rvux-bg);color:var(--rvux-text);border-radius:var(--rvux-radius);padding:10px 12px;font:inherit}.rvux-form input::placeholder,.rvux-form textarea::placeholder{color:var(--rvux-muted);opacity:1}.rvux-form input:focus-visible,.rvux-form textarea:focus-visible{outline:2px solid var(--rvux-text);outline-offset:2px}.rvux-form textarea{resize:vertical}.rvux-form label{max-width:46rem}
@media(max-width:480px){.rvux{padding:16px}.rvux-panel,.rvux-hero{padding:16px}.rvux th,.rvux td{padding:8px}}
`;
}
export interface UXSource {readonly tsx:string;readonly css:string;}

/** Only assign to an iframe with an empty sandbox attribute; do not grant script or origin access. */
export function renderUXPreview(value:unknown):string{
  const doc=parseUXDocument(value);
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+escape(doc.title)+'</title><style>body{margin:0}'+css(doc.theme)+'</style></head><body>'+html(view(doc))+'</body></html>';
}

/** Fixed templates serialize validated design data as literal TSX expressions. No model code is executed. */
export function exportUXSource(value:unknown):UXSource{
  const doc=parseUXDocument(value);
  return Object.freeze({tsx:'import "./experience.css";\n\n// Prototype: replace disabled actions and illustrative data with approved application logic.\nexport function Experience() {\n  return (\n'+jsx(view(doc),2)+'\n  );\n}\n',
    css:css(doc.theme)});
}
