import {HTTPError,json,readJSON,type RequestContext,type HTTPRoute,type Handler} from "./index.js";
import type {Contract} from "./contracts.js";
export interface ActionOptions<I,O>{
  readonly name:string;
  readonly contract:Contract<I,O>;
  /** Explicit authorization required, even for public actions. */
  readonly authorize:(context:RequestContext)=>boolean|Promise<boolean>;
  readonly run:(input:I,context:RequestContext)=>O|Promise<O>;
  readonly maxBytes?:number;
}
export interface ActionRoute {readonly name:string;readonly handler:Handler;}
const validName=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
function trustedOrigin(input:string):string{
  const url=new URL(input);
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("Expected trusted HTTP(S) origin");
  return url.origin;
}
/** Mutating actions accept only same-origin JSON POSTs. No GET side effects. */
export function defineAction<I,O>(options:ActionOptions<I,O>,origin:string):ActionRoute{
  const expected=trustedOrigin(origin);
  if(!validName.test(options.name))throw new Error("Invalid action name");
  if(typeof options.authorize!=="function")throw new Error("Action requires authorization policy");
  const limit=options.maxBytes??1048576;
  if(!Number.isSafeInteger(limit)||limit<1)throw new Error("Invalid action body limit");
  return Object.freeze({name:options.name,handler:async(context:RequestContext)=>{
    const request=context.request;
    if(request.method!=="POST")throw new HTTPError(405,"Method not allowed");
    if(request.headers.get("origin")!==expected)throw new HTTPError(403,"Origin not allowed");
    const site=request.headers.get("sec-fetch-site");
    if(site!==null&&site!=="same-origin")throw new HTTPError(403,"Cross-origin action denied");
    if(!await options.authorize(context))throw new HTTPError(403,"Forbidden");
    const raw=await readJSON(request,limit);
    let input:I;
    try{input=options.contract.input(raw);}catch{throw new HTTPError(400,"Invalid action input");}
    const result=await options.run(input,context);
    // Validation failures in output indicate server bugs, not public input errors.
    let output:O;
    try{output=options.contract.output(result);}catch{throw new Error("Action output validation failed");}
    return json({data:output},{headers:{"cache-control":"no-store"}});
  }});
}
export function actionRoutes(actions:readonly ActionRoute[]):readonly HTTPRoute[]{
  const seen=new Set<string>();
  return Object.freeze(actions.map(action=>{
    if(!validName.test(action.name)||seen.has(action.name))throw new Error("Invalid or duplicate action name: "+action.name);
    seen.add(action.name);
    return Object.freeze({method:"POST",path:"/_rivunex/actions/"+action.name,handler:action.handler});
  }));
}
/** General API validation wrapper; authentication is the handler/middleware's responsibility. */
export function validatedJSON<I,O>(contract:Contract<I,O>,handler:(input:I,context:RequestContext)=>O|Promise<O>,maxBytes=1048576):Handler{
  return async context=>{
    const raw=await readJSON(context.request,maxBytes);
    let input:I;
    try{input=contract.input(raw);}catch{throw new HTTPError(400,"Invalid request input");}
    const result=await handler(input,context);
    let output:O;
    try{output=contract.output(result);}catch{throw new Error("Response validation failed");}
    return json(output);
  };
}
