import {createMatcher} from "@rivunex/router";
export interface RequestContext {
  readonly request:Request;
  readonly url:URL;
  readonly params:Readonly<Record<string,string>>;
  readonly state:Map<unknown,unknown>;
}
export type Handler=(context:RequestContext)=>Response|Promise<Response>;
export type Middleware=(context:RequestContext,next:()=>Promise<Response>)=>Response|Promise<Response>;
export interface HTTPRoute {readonly method:string;readonly path:string;readonly handler:Handler;}
export interface ServerOptions {readonly routes:readonly HTTPRoute[];readonly middleware?:readonly Middleware[];readonly onError?:(error:unknown,context:RequestContext)=>void;}
export class HTTPError extends Error {
  constructor(readonly status:number, message:string){super(message);if(!Number.isInteger(status)||status<400||status>599)throw new RangeError("Invalid HTTP error status");}
}
export function json(value:unknown,init:ResponseInit={}):Response{
  const body=JSON.stringify(value);if(body===undefined)throw new TypeError("Expected JSON value");
  const headers=new Headers(init.headers);headers.set("content-type","application/json; charset=utf-8");return new Response(body,{...init,headers});
}
export function html(body:string,init:ResponseInit={}):Response{
  const headers=new Headers(init.headers);headers.set("content-type","text/html; charset=utf-8");return new Response(body,{...init,headers});
}
function problem(status:number,message:string,headers?:HeadersInit):Response{return json({error:message},{status,headers});}
const methodPattern=/^[!#$%&'*+.^_`|~0-9A-Z-]+$/;
/** Compose a Fetch-compatible application. Configuration is trusted; requests are not. */
export function createServer(options:ServerOptions){
  const groups=new Map<string,HTTPRoute[]>();
  for(const route of options.routes){
    const method=route.method.toUpperCase();
    if(!methodPattern.test(method)||["CONNECT","TRACE","TRACK"].includes(method))throw new Error("Invalid route method");
    if(!route.path.startsWith("/")||route.path.startsWith("//"))throw new Error("Expected absolute route path");
    const list=groups.get(method)??[];
    const signature=(p:string)=>p.split("/").filter(Boolean).map(s=>s.startsWith(":")?":":s.startsWith("*")?"*":decodeURIComponent(s)).join("/");
    if(list.some(r=>signature(r.path)===signature(route.path)))throw new Error("Duplicate HTTP route: "+route.path);
    list.push({...route,method});groups.set(method,list);
  }
  const matchers=new Map([...groups].map(([method,list])=>[method,{list,matcher:createMatcher(list.map((r,i)=>({path:r.path,name:String(i)})))}]));
  const middleware=[...(options.middleware??[])];
  async function fetch(request:Request):Promise<Response>{
    const url=new URL(request.url);
    const path=url.pathname;
    const method=request.method.toUpperCase();
    const matches=new Map<string,{handler:Handler;params:Readonly<Record<string,string>>}>();
    if(path.startsWith("//"))return problem(400,"Invalid path");
    try{for(const part of path.split("/")){const decoded=decodeURIComponent(part);if(/[\/\\\u0000-\u001f\u007f]/.test(decoded))return problem(400,"Invalid path");}}
    catch{return problem(400,"Invalid path");}
    for(const [name,{list,matcher}] of matchers){
      const result=matcher.match(path);
      if(result.name!==null)matches.set(name,{handler:list[Number(result.name)].handler,params:result.params});
    }
    const selected=matches.get(method)??(method==="HEAD"?matches.get("GET"):undefined);
    const allowed=new Set(matches.keys());if(allowed.has("GET"))allowed.add("HEAD");if(allowed.size)allowed.add("OPTIONS");
    const allow=[...allowed].sort().join(", ");
    const context:RequestContext={request,url,params:selected?.params??Object.freeze(Object.create(null) as Record<string,string>),state:new Map()};
    const terminal=async():Promise<Response>=>{
      if(selected)return selected.handler(context);
      if(method==="OPTIONS"&&allowed.size)return new Response(null,{status:204,headers:{allow}});
      return allowed.size?problem(405,"Method not allowed",{allow}):problem(404,"Not found");
    };
    let response:Response;
    try{
      let last=-1;
      const dispatch=async(index:number):Promise<Response>=>{
        if(index<=last)throw new Error("next() called more than once");last=index;
        const result=await (index===middleware.length?terminal():middleware[index](context,()=>dispatch(index+1)));
        if(!(result instanceof Response)||result.status<200||result.status>599||result.bodyUsed||result.body?.locked)throw new TypeError("Handler must return a usable HTTP Response");
        return result;
      };
      response=await dispatch(0);
    }catch(error){
      try{options.onError?.(error,context);}catch{}
      response=error instanceof HTTPError?problem(error.status,error.message):problem(500,"Internal server error");
    }
    const headers=new Headers(response.headers);
    if(!headers.has("x-content-type-options"))headers.set("x-content-type-options","nosniff");
    if(!headers.has("referrer-policy"))headers.set("referrer-policy","strict-origin-when-cross-origin");
    if(!headers.has("cache-control"))headers.set("cache-control","no-store");
    if(method==="HEAD"){if(response.body)void response.body.cancel().catch(()=>{});return new Response(null,{status:response.status,statusText:response.statusText,headers});}
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
  return Object.freeze({fetch});
}
export type ServerApp=ReturnType<typeof createServer>;
/** Read JSON with a hard byte limit, independent of Content-Length. */
export async function readJSON(request:Request,maxBytes=1048576):Promise<unknown>{
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw new RangeError("Invalid body limit");
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")throw new HTTPError(415,"Expected application/json");
  const declared=request.headers.get("content-length");
  if(declared!==null&&Number(declared)>maxBytes)throw new HTTPError(413,"Request body too large");
  if(!request.body)throw new HTTPError(400,"Missing JSON body");
  const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,body="";
  try{
    while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel().catch(()=>{});throw new HTTPError(413,"Request body too large");}body+=decoder.decode(value,{stream:true});}
    body+=decoder.decode();return JSON.parse(body);
  }catch(error){if(error instanceof HTTPError)throw error;throw new HTTPError(400,"Invalid JSON body");}
  finally{reader.releaseLock();}
}
export function readCookies(request:Request):Readonly<Record<string,string>>{
  const result:Record<string,string>=Object.create(null);
  for(const item of (request.headers.get("cookie")??"").split(";")){
    const i=item.indexOf("=");if(i<1)continue;
    const name=item.slice(0,i).trim();if(!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)||Object.hasOwn(result,name))continue;
    result[name]=item.slice(i+1).trim();
  }
  return Object.freeze(result);
}

export {pageHandler,publicPageHandler,type RenderPage} from "./pages.js";
