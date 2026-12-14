import {createServer as createHTTPServer,type IncomingMessage,type ServerResponse} from "node:http";
import {Readable} from "node:stream";
import {pipeline} from "node:stream/promises";
import type {ServerApp} from "./index.js";
export interface NodeOptions {origin:string;}
/** Explicit trusted origin avoids trusting client Host or forwarded headers. */
export function createNodeHandler(app:ServerApp,options:NodeOptions){
  const origin=new URL(options.origin);
  if(!["http:","https:"].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash)throw new Error("Expected HTTP(S) origin");
  return async function handle(incoming:IncomingMessage,outgoing:ServerResponse){
    const abort=new AbortController();
    let dispatching=false;
    const hostHeaders=outgoing.getHeaders();
    const disconnected=()=>{if(!outgoing.writableFinished)abort.abort();};
    outgoing.once("close",disconnected);incoming.once("aborted",disconnected);
    try{
      const target=incoming.url??"/";
      if(target.includes("#")||!target.startsWith("/")||target.startsWith("//")||/[\\\u0000-\u0020\u007f]/.test(target))throw new Error("Invalid request target");
      const url=new URL(target,origin);if(url.origin!==origin.origin)throw new Error("Invalid request target");
      const headers=new Headers();
      for(let i=0;i<incoming.rawHeaders.length;i+=2)headers.append(incoming.rawHeaders[i],incoming.rawHeaders[i+1]);
      const method=incoming.method??"GET";
      const init:RequestInit&{duplex?:"half"}={method,headers,signal:abort.signal};
      if(method!=="GET"&&method!=="HEAD"){init.body=Readable.toWeb(incoming) as ReadableStream<Uint8Array>;init.duplex="half";}
      const request=new Request(url,init);
      dispatching=true;
      const response=await app.fetch(request);
      if(abort.signal.aborted || outgoing.destroyed){
        await response.body?.cancel().catch(()=>{});
        return;
      }
      outgoing.statusCode=response.status;
      response.headers.forEach((value,name)=>{if(name!=="set-cookie"&&!["connection","transfer-encoding","keep-alive","upgrade","proxy-authenticate","proxy-authorization","te","trailer"].includes(name))outgoing.setHeader(name,value);});
      const cookies=response.headers.getSetCookie();if(cookies.length)outgoing.setHeader("set-cookie",cookies);
      if(response.body)await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),outgoing);
      else outgoing.end();
    }catch{
      if(outgoing.destroyed)return;
      if(outgoing.headersSent){outgoing.destroy();return;}
      // Remove partially applied response metadata before sending a generic failure.
      for(const name of outgoing.getHeaderNames())outgoing.removeHeader(name);
      for(const [name,value] of Object.entries(hostHeaders)){
        if(value!==undefined && !["content-length","transfer-encoding","content-encoding"].includes(name))outgoing.setHeader(name,value);
      }
      outgoing.statusCode=dispatching?500:400;
      outgoing.setHeader("content-type","text/plain; charset=utf-8");outgoing.setHeader("cache-control","no-store");outgoing.end(dispatching?"Internal server error":"Bad request");
    }finally{outgoing.removeListener("close",disconnected);incoming.removeListener("aborted",disconnected);}
  };
}

/** Standalone HTTP server using the same adapter as host-managed listeners. */
export function createNodeServer(app:ServerApp,options:NodeOptions){
  return createHTTPServer(createNodeHandler(app,options));
}
