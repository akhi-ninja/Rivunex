import { instantiate, type Component, type ComponentOwner } from "@rivunex/core";

/** Rendering instructions evaluated once per request, without DOM globals. */
export type ServerMount = (owner: ComponentOwner) => string;
export interface ElementOptions {
  attrs?: Readonly<Record<string,unknown>>;
  bindings?: Readonly<Record<string,()=>unknown>>;
  events?: Readonly<Record<string,unknown>>;
  namespace?: "svg";
}
const blockedTags = new Set(["script","iframe","object","embed","base","link","meta","style","plaintext","xmp","noscript"]);
const voidTags = new Set(["area","br","col","hr","img","input","param","source","track","wbr"]);
const urlNames = new Set(["href","src","action","formaction","poster","cite","background","xlink:href"]);
const blockedNames = new Set(["innerhtml","outerhtml","srcdoc","innertext","textcontent","srcset","imagesrcset","ping","autofocus","style","xmlns","is","indeterminate"]);
const booleanNames = new Set(["checked","selected","disabled","multiple","readonly","required","hidden","autoplay","controls","loop","muted","open","novalidate","formnovalidate","reversed","allowfullscreen","inert"]);

export function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]!));
}
function safeURL(value:string):string {
  const normalized=value.replace(/[\u0000-\u0020\u007f]/g,"");
  const parsed=new URL(normalized,"https://rivunex.invalid/");
  if(!["http:","https:","mailto:","tel:"].includes(parsed.protocol))throw new Error("Unsafe HTML URL");
  return value;
}
function attribute(name:string,value:unknown):string {
  const lower=name.toLowerCase();
  if(!/^[a-zA-Z_][a-zA-Z0-9_.:-]*$/.test(name)||lower.startsWith("on")||blockedNames.has(lower))throw new Error("Unsupported HTML attribute: "+name);
  if(value!=null&&typeof value!=="string"&&typeof value!=="number"&&typeof value!=="boolean")throw new TypeError("HTML attributes require primitive values");
  const attr=name==="className"?"class":name==="htmlFor"?"for":name==="readOnly"?"readonly":name;
  if(value==null)return "";
  if(booleanNames.has(attr.toLowerCase()))return value===false?"":" "+attr;
  if(value===false&&!lower.startsWith("aria-")&&!lower.startsWith("data-"))return "";
  const string=String(value);
  if(urlNames.has(lower))safeURL(string);
  return " "+attr+'="'+escapeHTML(value===true&&!lower.startsWith("aria-")&&!lower.startsWith("data-")?"":string)+'"';
}
const hydrationOwners = new WeakSet<ComponentOwner>();
export function text(value:string|number|(()=>string|number|null|undefined)):ServerMount {
  return owner=>{ const content=escapeHTML(String((typeof value==="function"?value():value)??"")); return hydrationOwners.has(owner)?"<!--rv:t-->"+content+"<!--/rv:t-->":content; };
}
/** Render a component's children without converting mount instructions to text. */
export function slot(value: ServerMount | string | number | null | undefined): ServerMount {
  if (typeof value === "function") return value;
  return value == null ? fragment([]) : text(value);
}

export function fragment(children:readonly ServerMount[]):ServerMount {
  return owner=>children.map(render=>render(owner)).join("");
}
export function element(tag:string,options:ElementOptions={},children:readonly ServerMount[]=[]):ServerMount {
  return owner=>{
    if(!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(tag)||blockedTags.has(tag.toLowerCase()))throw new Error("Unsupported HTML element: "+tag);
    if(hydrationOwners.has(owner)&&/^(textarea|title|select|option|template)$/i.test(tag))throw new Error("Unsupported hydration element: "+tag);
    const attributes=new Map<string,unknown>(Object.entries(options.attrs??{}));
    for(const [key,read] of Object.entries(options.bindings??{}))attributes.set(key,read());
    let output="<"+tag;
    for(const [key,value] of attributes)output+=attribute(key,value);
    output+=">";
    if(voidTags.has(tag.toLowerCase())){
      if(children.length)throw new Error("Void element cannot have children: "+tag);
      return output;
    }
    const content=children.map(render=>render(owner)).join("");
    // The HTML parser drops the first LF in these elements.
    const prefix=/^(pre|textarea|listing)$/i.test(tag)&&content.startsWith("\n")?"\n":"";
    return output+prefix+content+"</"+tag+">";
  };
}
export function child<P>(setup:Component<P,ServerMount>,props:Readonly<P>):ServerMount {
  return owner=>{
    const instance=instantiate(setup,props,owner);
    if(hydrationOwners.has(owner)) hydrationOwners.add(instance.owner);
    return instance.owner.run(()=>instance.output(instance.owner));
  };
}
function keyLabel(key:unknown):string {
  if(typeof key!=="string"&&(typeof key!=="number"||!Number.isFinite(key)))throw new TypeError("Hydration list keys must be strings or finite numbers");
  const raw=typeof key+":"+String(key);
  return Array.from({length:raw.length},(_,i)=>raw.charCodeAt(i).toString(16).padStart(4,"0")).join("");
}
export function when(condition:()=>boolean,yes:ServerMount,no?:ServerMount):ServerMount {
  return owner=>{
    const active=Boolean(condition());
    const body=(active?yes:no)?.(owner)??"";
    const label="rv:when:"+(active?"1":"0");
    return hydrationOwners.has(owner)?"<!--"+label+"-->"+body+"<!--/"+label+"-->":body;
  };
}
export function each<T,K>(read:()=>readonly T[],key:(item:T)=>K,render:(item:()=>T,index:()=>number)=>ServerMount):ServerMount {
  return owner=>{
    const marked=hydrationOwners.has(owner);
    const seen=new Set<K>();
    const body=read().map((item,index)=>{
      const id=key(item);
      if(seen.has(id))throw new Error("Duplicate list key");
      seen.add(id);
      const label=marked?"rv:item:"+keyLabel(id):"";
      const body=render(()=>item,()=>index)(owner);
      return marked?"<!--"+label+"-->"+body+"<!--/"+label+"-->":body;
    }).join("");
    return marked?"<!--rv:each-->"+body+"<!--/rv:each-->":body;
  };
}
/** Setup and rendering are synchronous; every invocation owns a fresh root. */
export function renderToString<P>(setup:Component<P,ServerMount>,props:Readonly<P>):string {
  const instance=instantiate(setup,props);
  try{return instance.owner.run(()=>instance.output(instance.owner));}
  finally{instance.dispose();}
}
/** Async data loading occurs outside the synchronous component context. */
export async function renderWithData<P>(load:()=>Promise<P>,setup:Component<P,ServerMount>):Promise<string> {
  return renderToString(setup,await load());
}
/** A buffered HTML response as Web Streams, not incremental component streaming. */
export function renderToStream<P>(setup:Component<P,ServerMount>,props:Readonly<P>):ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller){
      try{controller.enqueue(new TextEncoder().encode(renderToString(setup,props)));controller.close();}
      catch(error){controller.error(error);}
    }
  });
}
/** JSON for a non-executable script data block. Never serialize secrets. */
export function serializeState(value:unknown):string {
  const json=JSON.stringify(value);
  if(json===undefined)throw new TypeError("State must be JSON serializable");
  return json.replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
}

/** Opt-in versioned HTML markers for the initial hydration subset. */
export function renderHydratable<P>(setup:Component<P,ServerMount>,props:Readonly<P>):string {
  const instance=instantiate(setup,props);
  hydrationOwners.add(instance.owner);
  try{return "<!--rv:root:1-->"+instance.owner.run(()=>instance.output(instance.owner))+"<!--/rv:root:1-->";}
  finally{instance.dispose();}
}

/** Independent island container; identifiers are caller-owned and unique per page. */
export function renderIsland<P>(id:string,setup:Component<P,ServerMount>,props:Readonly<P>):string {
  if(!/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(id))throw new TypeError("Invalid island identifier");
  return '<div data-rivunex-island="'+escapeHTML(id)+'">'+renderHydratable(setup,props)+'</div>';
}
