/** The first UX contract is intentionally finite: model output is data, not code. */
export type UXTheme = Readonly<{
  background:string; surface:string; text:string; muted:string;
  accent:string; onAccent:string; radius:"small"|"medium"|"large"; density:"compact"|"comfortable";
}>;
export type UXField = Readonly<{label:string; type:"text"|"email"|"number"|"textarea"; placeholder:string}>;
export type UXSection =
  | Readonly<{kind:"hero"; heading:string; body:string; action:string}>
  | Readonly<{kind:"metrics"; heading:string; items:readonly Readonly<{label:string;value:string;detail:string}>[]}>
  | Readonly<{kind:"cards"; heading:string; items:readonly Readonly<{title:string;body:string;action:string}>[]}>
  | Readonly<{kind:"table"; heading:string; columns:readonly string[]; rows:readonly (readonly string[])[]}>
  | Readonly<{kind:"form"; heading:string; fields:readonly UXField[]; action:string}>
  | Readonly<{kind:"text"; heading:string; body:string}>;
export interface UXDocument {
  readonly version:1;
  readonly title:string;
  readonly subtitle:string;
  readonly theme:UXTheme;
  readonly sections:readonly UXSection[];
}
export class UXError extends Error {
  constructor(readonly code:"invalid-document"|"invalid-request"|"limit"|"generation"|"aborted",message:string){
    super(message);this.name="UXError";
  }
}
export const UX_MAX_DOCUMENT_CHARS=48_000;
const invalid=()=>new UXError("invalid-document","Invalid UX document");
const limit=()=>new UXError("limit","UX document limit exceeded");

function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
  if(value===null||typeof value!=="object"||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw invalid();
  const result:Record<string,unknown>=Object.create(null);
  const actual=Reflect.ownKeys(value);
  if(actual.length!==keys.length)throw invalid();
  for(const key of keys){
    const entry=Object.getOwnPropertyDescriptor(value,key);
    if(!entry?.enumerable||!("value" in entry))throw invalid();
    result[key]=entry.value;
  }
  return result;
}
function array<T>(value:unknown,max:number,parse:(item:unknown)=>T):readonly T[]{
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||!value.length||value.length>max||Reflect.ownKeys(value).length!==value.length+1)throw invalid();
  const out:T[]=[];
  for(let i=0;i<value.length;i++){
    const entry=Object.getOwnPropertyDescriptor(value,String(i));
    if(!entry?.enumerable||!("value" in entry))throw invalid();
    out.push(parse(entry.value));
  }
  return Object.freeze(out);
}
function str(value:unknown,max=120,empty=false):string{
  if(typeof value!=="string"||value.length>max||!empty&&!value.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))throw invalid();
  return value;
}
function one<T extends string>(value:unknown,allowed:readonly T[]):T{
  if(typeof value!=="string"||!allowed.includes(value as T))throw invalid();
  return value as T;
}
function hex(value:unknown):string{
  if(typeof value!=="string"||!/^#[0-9a-f]{6}$/i.test(value))throw invalid();
  return value.toLowerCase();
}
function luminance(color:string):number{
  const [r,g,b]=[1,3,5].map(i=>{
    const c=parseInt(color.slice(i,i+2),16)/255;
    return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b;
}
function contrast(a:string,b:string):number{
  const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
export function parseUXTheme(value:unknown):UXTheme{
  const r=record(value,["background","surface","text","muted","accent","onAccent","radius","density"]);
  const theme=Object.freeze({
    background:hex(r.background),surface:hex(r.surface),text:hex(r.text),muted:hex(r.muted),
    accent:hex(r.accent),onAccent:hex(r.onAccent),radius:one(r.radius,["small","medium","large"] as const),
    density:one(r.density,["compact","comfortable"] as const)
  });
  for(const [a,b] of [[theme.text,theme.background],[theme.text,theme.surface],[theme.muted,theme.background],[theme.muted,theme.surface],[theme.onAccent,theme.accent]]){
    if(contrast(a,b)<4.5)throw new UXError("invalid-document","Design text colors require at least 4.5:1 contrast");
  }
  return theme;
}
const sectionKeys={
  hero:["kind","heading","body","action"], metrics:["kind","heading","items"], cards:["kind","heading","items"],
  table:["kind","heading","columns","rows"],form:["kind","heading","fields","action"],text:["kind","heading","body"]
} as const;
function section(value:unknown):UXSection{
  if(!value||typeof value!=="object")throw invalid();
  const descriptor=Object.getOwnPropertyDescriptor(value,"kind");
  if(!descriptor||!("value" in descriptor)||typeof descriptor.value!=="string"||!Object.hasOwn(sectionKeys,descriptor.value))throw invalid();
  const kind=descriptor.value as keyof typeof sectionKeys;
  const r=record(value,sectionKeys[kind]),heading=str(r.heading);
  switch(kind){
    case "hero":return Object.freeze({kind,heading,body:str(r.body,600),action:str(r.action,60,true)});
    case "text":return Object.freeze({kind,heading,body:str(r.body,1200)});
    case "metrics":return Object.freeze({kind,heading,items:array(r.items,6,value=>{
      const i=record(value,["label","value","detail"]);
      return Object.freeze({label:str(i.label),value:str(i.value,45),detail:str(i.detail,160,true)});
    })});
    case "cards":return Object.freeze({kind,heading,items:array(r.items,6,value=>{
      const i=record(value,["title","body","action"]);
      return Object.freeze({title:str(i.title),body:str(i.body,400),action:str(i.action,60,true)});
    })});
    case "table":{
      const columns=array(r.columns,6,value=>str(value,80));
      const rows=array(r.rows,10,value=>{
        const row=array(value,6,cell=>str(cell,140,true));
        if(row.length!==columns.length)throw invalid();
        return row;
      });
      return Object.freeze({kind,heading,columns,rows});
    }
    case "form":return Object.freeze({kind,heading,action:str(r.action,60),fields:array(r.fields,8,value=>{
      const field=record(value,["label","type","placeholder"]);
      return Object.freeze({label:str(field.label,100),type:one(field.type,["text","email","number","textarea"] as const),placeholder:str(field.placeholder,120,true)});
    })});
  }
}

/** Accept plain JSON data only; copy it without reading accessor properties. */
export function parseUXDocument(value:unknown):UXDocument{
  try{
    const r=record(value,["version","title","subtitle","theme","sections"]);
    if(r.version!==1)throw invalid();
    const result=Object.freeze({version:1 as const,title:str(r.title),subtitle:str(r.subtitle,360,true),
      theme:parseUXTheme(r.theme),sections:array(r.sections,8,section)});
    if(JSON.stringify(result).length>UX_MAX_DOCUMENT_CHARS)throw limit();
    return result;
  }catch(error){if(error instanceof UXError)throw error;throw invalid();}
}
export function parseUXJSON(value:string):UXDocument{
  if(typeof value!=="string")throw invalid();
  if(value.length>UX_MAX_DOCUMENT_CHARS)throw limit();
  try{return parseUXDocument(JSON.parse(value));}
  catch(error){if(error instanceof UXError)throw error;throw invalid();}
}
