import {createServer} from "node:http";
import {once} from "node:events";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createUXEngine} from "@rivunex/ux/server";
import {UXError,parseUXDocument} from "@rivunex/ux";
import {buildStudio} from "./build.mjs";

function configured(env){
  const engines=new Map();
  const config=[
    ["openai",env.RIVUNEX_UX_OPENAI_MODEL,env.OPENAI_API_KEY],
    ["anthropic",env.RIVUNEX_UX_ANTHROPIC_MODEL,env.ANTHROPIC_API_KEY],
    ["gemini",env.RIVUNEX_UX_GEMINI_MODEL,env.GEMINI_API_KEY],
    ["compatible",env.RIVUNEX_UX_COMPATIBLE_MODEL,env.RIVUNEX_UX_COMPATIBLE_KEY,env.RIVUNEX_UX_COMPATIBLE_URL]
  ];
  for(const [provider,model,apiKey,endpoint] of config){
    if(model&&apiKey&&(provider!=="compatible"||endpoint))engines.set(provider,createUXEngine({provider,model,apiKey,endpoint}));
  }
  if(env.RIVUNEX_UX_LOCAL_MODEL)engines.set("local",createUXEngine({provider:"local",model:env.RIVUNEX_UX_LOCAL_MODEL,endpoint:env.RIVUNEX_UX_LOCAL_URL}));
  return engines;
}
function json(res,status,value){
  res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}).end(JSON.stringify(value));
}
const MAX_BODY_BYTES=256_000;
async function readBody(req){
  if(typeof req.headers["content-length"]==="string"&&Number(req.headers["content-length"])>MAX_BODY_BYTES)throw new UXError("limit","Request is too large");
  const chunks=[];let bytes=0;
  // Read at most the configured limit; do not keep consuming an oversized stream.
  for await(const chunk of req){bytes+=chunk.length;if(bytes>MAX_BODY_BYTES)throw new UXError("limit","Request is too large");chunks.push(chunk);}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}
/** Loopback-only example. Never deploy this API as a public service. */
export async function startStudio({port=4321,env=process.env,engines=configured(env)}={}){
  const {script,style}=await buildStudio();
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rivunex UX Studio</title><link rel="stylesheet" href="/ux.css"></head><body><main><h1>Rivunex UX</h1><p>Design an experience with your own configured model. Offline sample available without a key.</p><div id="rivunex-ux" data-mode="local"></div></main><script type="module" src="/ux.js"></script></body></html>';
  const files=new Map([["/",["text/html",html]],["/ux.js",["text/javascript",script]],["/ux.css",["text/css","body{margin:0;background:#080d19;color:#e9eefb;font:16px/1.5 system-ui}main{max-width:1120px;margin:auto;padding:24px}h1{letter-spacing:-.04em}"+style]]]);
  let busy=false;
  const server=createServer(async(req,res)=>{
    const host="127.0.0.1:"+server.address().port,origin="http://"+host;
    res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    if(req.headers.host!==host){json(res,403,{error:"Local host required"});return;}
    const asset=files.get(req.url);
    if(req.method==="GET"&&asset){res.writeHead(200,{"content-type":asset[0]+"; charset=utf-8","cache-control":"no-store"}).end(asset[1]);return;}
    if(req.method==="GET"&&req.url==="/api/providers"){json(res,200,[...engines.keys()]);return;}
    if(req.method!=="POST"||req.url!=="/api/generate"){json(res,404,{error:"Not found"});return;}
    if(req.headers.origin!==origin||req.headers["content-type"]?.split(";")[0].trim()!=="application/json"){json(res,403,{error:"Same-origin JSON required"});return;}
    if(busy){json(res,409,{error:"Generation already running"});return;}
    busy=true;
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),90_000);
    res.once("close",()=>abort.abort());
    try{
      const data=await readBody(req);
      if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).some(key=>!["provider","prompt","previous"].includes(key))||
        typeof data.provider!=="string"||typeof data.prompt!=="string"||!data.prompt.trim()||data.prompt.length>4000){json(res,400,{error:"Invalid design request"});return;}
      const engine=engines.get(data.provider);
      if(!engine){json(res,400,{error:"Model is not configured"});return;}
      const previous=data.previous===undefined?undefined:parseUXDocument(data.previous);
      const result=await engine.generate({prompt:data.prompt,previous,signal:abort.signal});
      if(!abort.signal.aborted&&!res.destroyed)json(res,200,{document:parseUXDocument(result.document)});
    }catch(error){
      if(!res.destroyed&&!res.headersSent)json(res,error instanceof UXError&&error.code==="limit"?413:error instanceof SyntaxError||error instanceof UXError&&error.code==="invalid-document"?400:502,{error:"Request or generation failed"});
    }finally{
      if(!res.destroyed&&!res.writableEnded)json(res,504,{error:"Generation cancelled or timed out"});
      clearTimeout(timer);busy=false;
    }
  });
  server.requestTimeout=30_000;
  server.headersTimeout=10_000;
  server.listen(port,"127.0.0.1");await once(server,"listening");
  return {server,origin:"http://127.0.0.1:"+server.address().port};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const {origin}=await startStudio();console.log("Open "+origin+" for Rivunex UX Studio.");
}
