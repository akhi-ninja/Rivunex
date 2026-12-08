import {HTTPError,type Middleware,type RequestContext} from "./index.js";
export interface Principal {readonly id:string;readonly roles?:readonly string[];}
const principalKey=Symbol("rivunex.principal");
export function principal(context:RequestContext):Principal|undefined{return context.state.get(principalKey) as Principal|undefined;}
/** Resolver must validate credentials using the application's trusted identity provider. */
export function authenticate(resolve:(context:RequestContext)=>Principal|null|Promise<Principal|null>,options:{required?:boolean}={}):Middleware{
  return async(context,next)=>{
    const identity=await resolve(context);
    context.state.delete(principalKey);
    if(!identity){if(options.required)throw new HTTPError(401,"Authentication required");}
    else{
      if(typeof identity.id!=="string"||!identity.id||identity.roles?.some(r=>typeof r!=="string"))throw new Error("Invalid principal");
      context.state.set(principalKey,Object.freeze({id:identity.id,roles:Object.freeze([...(identity.roles??[])])}));
    }
    return next();
  };
}
export function requireRoles(...roles:string[]):Middleware{
  if(!roles.length||roles.some(r=>!r))throw new Error("Expected roles");
  return async(context,next)=>{
    const user=principal(context);
    if(!user)throw new HTTPError(401,"Authentication required");
    if(!roles.every(role=>user.roles?.includes(role)))throw new HTTPError(403,"Forbidden");
    return next();
  };
}
export function authorize(check:(context:RequestContext)=>boolean|Promise<boolean>):Middleware{
  return async(context,next)=>{if(!await check(context))throw new HTTPError(403,"Forbidden");return next();};
}
function originOf(input:string):string{
  const url=new URL(input);
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("Expected HTTP(S) origin");
  return url.origin;
}
/** Strict browser-origin policy for unsafe HTTP methods. Missing Origin is rejected. */
export function sameOrigin(origin:string):Middleware{
  const expected=originOf(origin);
  return async(context,next)=>{
    if(!["GET","HEAD","OPTIONS"].includes(context.request.method)){
      const headers=context.request.headers,site=headers.get("sec-fetch-site");
      if(headers.get("origin")!==expected||site!==null&&site!=="same-origin")throw new HTTPError(403,"Origin not allowed");
    }
    return next();
  };
}
function vary(headers:Headers,value:string){
  const current=(headers.get("vary")??"").split(",").map(s=>s.trim()).filter(Boolean);
  if(!current.includes("*")&&!current.some(s=>s.toLowerCase()===value.toLowerCase()))headers.set("vary",[...current,value].join(", "));
}
function copy(response:Response,headers:Headers):Response{return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}
export interface CORSOptions {origins:readonly string[];methods?:readonly string[];headers?:readonly string[];credentials?:boolean;maxAge?:number;}
const token=/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
export function cors(options:CORSOptions):Middleware{
  const origins=new Set(options.origins.map(originOf));
  const methods=new Set((options.methods??["GET","HEAD","POST"]).map(m=>m.toUpperCase()));
  const allowedHeaders=new Set((options.headers??["content-type"]).map(h=>h.toLowerCase()));
  if([...methods,...allowedHeaders].some(v=>!token.test(v)))throw new Error("Invalid CORS token");
  if(options.maxAge!==undefined&&(!Number.isInteger(options.maxAge)||options.maxAge<0||options.maxAge>86400))throw new Error("Invalid CORS maxAge");
  return async(context,next)=>{
    const request=context.request,origin=request.headers.get("origin"),requested=request.headers.get("access-control-request-method");
    const preflight=request.method==="OPTIONS"&&requested!==null;
    const accepted=origin!==null&&origins.has(origin);
    const add=(headers:Headers)=>{
      vary(headers,"Origin");
      headers.delete("access-control-allow-origin");headers.delete("access-control-allow-credentials");
      if(accepted){headers.set("access-control-allow-origin",origin!);if(options.credentials)headers.set("access-control-allow-credentials","true");}
    };
    if(preflight){
      const headers=new Headers();add(headers);vary(headers,"Access-Control-Request-Method");vary(headers,"Access-Control-Request-Headers");
      const requestedHeaders=(request.headers.get("access-control-request-headers")??"").split(",").map(h=>h.trim().toLowerCase()).filter(Boolean);
      if(!accepted||!methods.has(requested!)||requestedHeaders.some(h=>!allowedHeaders.has(h)))return new Response(null,{status:403,headers});
      headers.set("access-control-allow-methods",[...methods].join(", "));
      if(requestedHeaders.length)headers.set("access-control-allow-headers",requestedHeaders.join(", "));
      if(options.maxAge!==undefined)headers.set("access-control-max-age",String(options.maxAge));
      return new Response(null,{status:204,headers});
    }
    const response=await next(),headers=new Headers(response.headers);add(headers);
    return copy(response,headers);
  };
}
export interface CookieOptions {path?:string;maxAge?:number;httpOnly?:boolean;secure?:boolean;sameSite?:"Strict"|"Lax"|"None";}
export function serializeCookie(name:string,value:string,options:CookieOptions={}):string{
  if(!token.test(name)||!name)throw new Error("Invalid cookie name");
  const path=options.path??"/",secure=options.secure??true,httpOnly=options.httpOnly??true,sameSite=options.sameSite??"Lax";
  if(!path.startsWith("/")||/[;\u0000-\u0020\u007f]/.test(path))throw new Error("Invalid cookie path");
  if(!["Strict","Lax","None"].includes(sameSite)||sameSite==="None"&&!secure)throw new Error("Invalid SameSite policy");
  if(name.startsWith("__Secure-")&&!secure||name.startsWith("__Host-")&&(!secure||path!=="/"))throw new Error("Invalid cookie prefix policy");
  const parts=[name+"="+encodeURIComponent(value),"Path="+path,"SameSite="+sameSite];
  if(options.maxAge!==undefined){if(!Number.isSafeInteger(options.maxAge)||options.maxAge<0)throw new Error("Invalid cookie age");parts.push("Max-Age="+options.maxAge);}
  if(httpOnly)parts.push("HttpOnly");if(secure)parts.push("Secure");
  return parts.join("; ");
}
export function securityHeaders(options:{csp?:string;hsts?:boolean}={}):Middleware{
  if(options.csp!==undefined)new Headers({"content-security-policy":options.csp});
  return async(_context,next)=>{
    const response=await next(),headers=new Headers(response.headers);
    headers.set("x-content-type-options","nosniff");headers.set("x-frame-options","DENY");headers.set("referrer-policy","strict-origin-when-cross-origin");
    if(options.csp!==undefined)headers.set("content-security-policy",options.csp);
    if(options.hsts)headers.set("strict-transport-security","max-age=31536000");
    return copy(response,headers);
  };
}
export interface RateDecision {allowed:boolean;retryAfter:number;}
export interface RateStore {consume(key:string,limit:number,windowMs:number,now:number):Promise<RateDecision>;}
/** Bounded fixed-window store. At capacity, new keys fail closed until a slot expires. */
export function createMemoryRateStore(capacity=10000):RateStore{
  if(!Number.isSafeInteger(capacity)||capacity<1)throw new Error("Invalid rate store capacity");
  const entries=new Map<string,{count:number;until:number}>();
  return {async consume(key,limit,windowMs,now){
    let entry=entries.get(key);
    if(entry&&entry.until<=now){entries.delete(key);entry=undefined;}
    if(!entry){
      if(entries.size>=capacity)for(const [k,v] of entries)if(v.until<=now)entries.delete(k);
      if(entries.size>=capacity)return {allowed:false,retryAfter:Math.ceil(windowMs/1000)};
      entry={count:0,until:now+windowMs};entries.set(key,entry);
    }
    const retryAfter=Math.max(1,Math.ceil((entry.until-now)/1000));
    if(entry.count>=limit)return {allowed:false,retryAfter};
    entry.count++;return {allowed:true,retryAfter};
  }};
}
export function rateLimit(options:{limit:number;windowMs:number;key:(context:RequestContext)=>string|Promise<string>;store?:RateStore;now?:()=>number}):Middleware{
  if(!Number.isSafeInteger(options.limit)||options.limit<1||!Number.isSafeInteger(options.windowMs)||options.windowMs<1000)throw new Error("Invalid rate policy");
  const store=options.store??createMemoryRateStore(),now=options.now??Date.now;
  return async(context,next)=>{
    const key=await options.key(context);
    if(typeof key!=="string"||!key||key.length>256)throw new Error("Invalid rate key");
    const result=await store.consume(key,options.limit,options.windowMs,now());
    if(!result.allowed)return new Response(JSON.stringify({error:"Too many requests"}),{status:429,headers:{"content-type":"application/json; charset=utf-8","retry-after":String(result.retryAfter),"cache-control":"no-store"}});
    return next();
  };
}
