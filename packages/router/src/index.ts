import { signal, type Signal } from "@rivunex/core";

export interface RouteRecord {
  readonly path: string;
  readonly name: string;
  readonly children?: readonly RouteRecord[];
  readonly load?: (context: NavigationContext) => unknown | Promise<unknown>;
  readonly guard?: Guard;
  readonly beforeLeave?: Guard;
  /** Optional, read-only cache warming. Never implicitly invoke load during prefetch. */
  readonly prefetch?: (context: NavigationContext) => void | Promise<void>;
  readonly onLoadError?: (error:unknown, context:NavigationContext)=>void;
  readonly redirect?: string | ((match:RouteMatch)=>string);
  readonly meta?: Readonly<Record<string,unknown>>;
}
export interface RouteMatch {
  readonly url: string;
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
  readonly params: Readonly<Record<string,string>>;
  readonly matched: readonly RouteRecord[];
  readonly name: string | null;
}
export interface NavigationContext { readonly to: RouteMatch; readonly from: RouteMatch; readonly signal: AbortSignal; }
export type Guard = (context: NavigationContext) => boolean | void | Promise<boolean | void>;
export interface RouterHistory {
  read(): string;
  push(url:string):void;
  replace(url:string):void;
  listen(listener:()=>void):()=>void;
}
const base="https://rivunex.invalid";
function localURL(input:string):URL {
  if(typeof input!=="string"||!input.startsWith("/")||input.startsWith("//")||/[\\\u0000-\u001f\u007f]/.test(input))throw new TypeError("Expected a local absolute path");
  const url=new URL(input,base);
  if(url.origin!==base||url.pathname.startsWith("//"))throw new TypeError("External or ambiguous local navigation is not allowed");
  return url;
}
function pathOf(url:URL):string {return url.pathname+url.search+url.hash;}
type Segment={kind:"static"|"param"|"wild";value:string};
interface Entry {segments:Segment[];chain:RouteRecord[];order:number;}
function segments(path:string):Segment[]{
  if(!path.startsWith("/")||path.startsWith("//")||/[?#\\]/.test(path))throw new TypeError("Invalid route path: "+path);
  return path.split("/").filter(Boolean).map(part=>{
    if(part.startsWith(":")||part.startsWith("*")){
      const value=part.slice(1);
      if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)||["__proto__","constructor","prototype"].includes(value))throw new TypeError("Invalid parameter name");
      return {kind:part[0]===":"?"param":"wild",value};
    }
    if(part.includes("*")||part.includes(":")||part==="."||part==="..")throw new TypeError("Invalid static segment");
    const decoded=decodeURIComponent(part);
    if(decoded==="."||decoded===".."||/[\/\\\u0000-\u001f\u007f]/.test(decoded))throw new TypeError("Invalid static segment");
    return {kind:"static",value:decoded};
  });
}
function rank(a:Entry,b:Entry):number {
  const weight=(s:Segment|undefined)=>s?.kind==="static"?3:s?.kind==="param"?2:s?.kind==="wild"?0:1;
  for(let i=0;i<Math.max(a.segments.length,b.segments.length);i++){
    const d=weight(b.segments[i])-weight(a.segments[i]);if(d)return d;
  }
  return b.chain.length-a.chain.length||a.order-b.order;
}
export function createMatcher(routes:readonly RouteRecord[]){
  const entries:Entry[]=[];const names=new Set<string>();
  const walk=(list:readonly RouteRecord[],prefix:Segment[],chain:RouteRecord[])=>{
    for(const route of list){
      if(!route.name||names.has(route.name))throw new TypeError("Duplicate or empty route name: "+route.name);
      names.add(route.name);
      if(chain.length&&route.path.startsWith("/"))throw new TypeError("Nested routes must be relative");
      const parts=[...prefix,...segments(route.path.startsWith("/")?route.path:"/"+route.path)];
      const params=new Set<string>();
      parts.forEach((p,i)=>{if(p.kind==="wild"&&i!==parts.length-1)throw new TypeError("Wildcard must be final");if(p.kind!=="static"){if(params.has(p.value))throw new TypeError("Duplicate parameter");params.add(p.value);}});
      const next=[...chain,route];
      entries.push({segments:parts,chain:next,order:entries.length});
      if(route.children)walk(route.children,parts,next);
    }
  };
  walk(routes,[],[]);entries.sort(rank);
  return {
    match(input:string):RouteMatch {
      const url=localURL(input);
      const raw=url.pathname.split("/").filter(Boolean);
      let decoded:string[];
      try{decoded=raw.map(decodeURIComponent);}catch{decoded=[];}
      if(decoded.length===raw.length){
        for(const entry of entries){
          const params:Record<string,string>=Object.create(null);
          let i=0,ok=true;
          for(const part of entry.segments){
            if(part.kind==="wild"){params[part.value]=decoded.slice(i).join("/");i=decoded.length;break;}
            if(i>=decoded.length||(part.kind==="static"&&part.value!==decoded[i])){ok=false;break;}
            if(part.kind==="param")params[part.value]=decoded[i];
            i++;
          }
          if(ok&&i===decoded.length)return Object.freeze({url:pathOf(url),pathname:url.pathname,search:url.search,hash:url.hash,params:Object.freeze(params),matched:Object.freeze([...entry.chain]),name:entry.chain.at(-1)!.name});
        }
      }
      return Object.freeze({url:pathOf(url),pathname:url.pathname,search:url.search,hash:url.hash,params:Object.freeze(Object.create(null) as Record<string,string>),matched:Object.freeze([]),name:null});
    },
    href(name:string,params:Readonly<Record<string,string>>={},query?:URLSearchParams):string {
      const entry=entries.find(e=>e.chain.at(-1)!.name===name);
      if(!entry)throw new Error("Unknown route: "+name);
      const parts=entry.segments.flatMap(p=>{
        if(p.kind==="static")return [encodeURIComponent(p.value)];
        if(!Object.hasOwn(params,p.value))throw new Error("Missing route parameter: "+p.value);
        const value=params[p.value];
        if(typeof value!=="string"||/[\\\u0000-\u001f\u007f]/.test(value)||(p.kind==="param"&&!value)||value==="."||value===".."||p.kind==="wild"&&value!==""&&value.split("/").some(v=>!v||v==="."||v===".."))throw new TypeError("Invalid route parameter");
        return p.kind==="wild"?(value===""?[]:value.split("/").map(encodeURIComponent)):[encodeURIComponent(value)];
      });
      const search=query?.toString();
      return pathOf(localURL("/"+parts.join("/")+(search?"?"+search:"")));
    }
  };
}
export function createMemoryHistory(initial="/"):RouterHistory & {back():void;forward():void} {
  const stack=[pathOf(localURL(initial))];let index=0;const listeners=new Set<()=>void>();
  const notify=()=>{for(const listener of [...listeners])listener();};
  return {read:()=>stack[index],push(url){stack.splice(index+1);stack.push(pathOf(localURL(url)));index++;},replace(url){stack[index]=pathOf(localURL(url));},listen(listener){listeners.add(listener);return()=>{listeners.delete(listener);};},back(){if(index>0){index--;notify();}},forward(){if(index<stack.length-1){index++;notify();}}};
}
export function createBrowserHistory(win:Window):RouterHistory {
  return {read:()=>win.location.pathname+win.location.search+win.location.hash,push(url){win.history.pushState(null,"",pathOf(localURL(url)));},replace(url){win.history.replaceState(null,"",pathOf(localURL(url)));},listen(listener){win.addEventListener("popstate",listener);return()=>win.removeEventListener("popstate",listener);}};
}
export interface NavigationResult {readonly status:"committed"|"blocked"|"superseded";readonly match:RouteMatch;}
export interface RouteState {readonly navigation?:"push"|"replace"|"pop"|"initial";readonly match:RouteMatch;readonly data:Readonly<Record<string,unknown>>;}
export interface RouterOptions {routes:readonly RouteRecord[];history?:RouterHistory;guards?:readonly Guard[];onError?:(error:unknown)=>void;}
export function createRouter(options:RouterOptions){
  const matcher=createMatcher(options.routes),history=options.history??createMemoryHistory();
  const state:Signal<RouteState>=signal({match:matcher.match(history.read()),data:Object.freeze(Object.create(null) as Record<string,unknown>)});
  const pending=signal(false);let controller:AbortController|undefined;let disposed=false;
  const warming=new Map<string,{controller:AbortController;task:Promise<boolean>}>();
  function resolve(input:string):RouteMatch {
    let to=matcher.match(input);
    const visited=new Set<string>();
    while(true){
      const redirect=to.matched.at(-1)?.redirect;
      if(redirect===undefined)break;
      if(visited.has(to.url)||visited.size>=16)throw new Error("Route redirect loop");
      visited.add(to.url);
      to=matcher.match(typeof redirect==="function"?redirect(to):redirect);
    }
    return to;
  }
  function guards(to:RouteMatch):Guard[]{
    return [...(options.guards??[]),...to.matched.flatMap(r=>r.guard?[r.guard]:[])];
  }
  function cancelPrefetch(){
    const tasks=[...warming.values()];
    warming.clear();
    for(const task of tasks)task.controller.abort();
  }
  async function prefetch(input:string):Promise<boolean>{
    if(disposed)throw new Error("Router disposed");
    const to=resolve(input);
    if(!to.matched.some(route=>route.prefetch))return false;
    const existing=warming.get(to.url);
    if(existing)return existing.task;
    const request=new AbortController();
    const context={to,from:state().match,signal:request.signal};
    const task=Promise.resolve().then(async()=>{
      try{
        for(const guard of guards(to)){
          if(request.signal.aborted || await guard(context)===false)return false;
        }
        for(const route of to.matched){
          if(request.signal.aborted)return false;
          if(route.prefetch)await route.prefetch(context);
        }
        return !request.signal.aborted;
      }catch(error){
        if(request.signal.aborted)return false;
        throw error;
      }finally{
        if(warming.get(to.url)?.controller===request)warming.delete(to.url);
      }
    });
    warming.set(to.url,{controller:request,task});
    return task;
  }
  async function navigate(input:string,mode:"push"|"replace"|"pop"|"initial"="push"):Promise<NavigationResult>{
    if(disposed)throw new Error("Router disposed");
    const from=state().match;
    const to=resolve(input);
    cancelPrefetch();
    controller?.abort();const current=new AbortController();controller=current;pending.set(true);
    const context:NavigationContext={to,from,signal:current.signal};
    const stale=()=>disposed||current.signal.aborted||controller!==current;
    try{
      const leaving=from.matched.filter(route=>!to.matched.includes(route)).reverse();
      const exits=leaving.flatMap(route=>route.beforeLeave?[route.beforeLeave]:[]);
      for(const guard of [...exits,...guards(to)]){
        const allowed=await guard(context);
        if(stale())return {status:"superseded",match:to};
        if(allowed===false){if(mode==="pop")history.replace(from.url);return {status:"blocked",match:from};}
      }
      const data:Record<string,unknown>=Object.create(null);
      for(const route of to.matched){
        if(route.load){
          try{data[route.name]=await route.load(context);}
          catch(error){
            if(!stale()){
              const handlers=to.matched.slice(0,to.matched.indexOf(route)+1).reverse();
              handlers.find(r=>r.onLoadError)?.onLoadError?.(error,context);
            }
            throw error;
          }
        }
        if(stale())return {status:"superseded",match:to};
      }
      if(stale())return {status:"superseded",match:to};
      if(mode==="push")history.push(to.url);else if(mode==="replace"||to.url!==matcher.match(input).url)history.replace(to.url);
      state.set(Object.freeze({match:to,navigation:mode,data:Object.freeze(data)}));
      return {status:"committed",match:to};
    }catch(error){
      if(stale())return {status:"superseded",match:to};
      if(mode==="pop")history.replace(from.url);
      throw error;
    }finally{if(controller===current){controller=undefined;pending.set(false);}}
  }
  const stop=history.listen(()=>{void navigate(history.read(),"pop").catch(error=>options.onError?.(error));});
  return {
    match:matcher.match,href:matcher.href,resolve,prefetch,
    state:()=>state(),pending:()=>pending(),
    query:()=>new URLSearchParams(state().match.search),
    navigate:(input:string)=>navigate(input),
    replace:(input:string)=>navigate(input,"replace"),
    start:()=>navigate(history.read(),"initial"),
    dispose(){if(disposed)return;disposed=true;cancelPrefetch();controller?.abort();controller=undefined;stop();pending.set(false);}
  };
}

export type BuiltInRouter = ReturnType<typeof createRouter>;
/** Custom routers from alpha.1 may omit redirect resolution and data prefetch. */
export type Router = Omit<BuiltInRouter, "resolve" | "prefetch"> &
  Partial<Pick<BuiltInRouter, "resolve" | "prefetch">>;
export function routeMeta(match:RouteMatch):Readonly<Record<string,unknown>> {
  const meta:Record<string,unknown>=Object.create(null);
  for(const route of match.matched)Object.assign(meta,route.meta??{});
  return Object.freeze(meta);
}

export {fileRoutes,createFileRouteRecords,type FileRoute} from "./files.js";
