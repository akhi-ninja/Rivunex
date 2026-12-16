import {createServer} from "node:http";
import {Readable} from "node:stream";
import {pipeline} from "node:stream/promises";
import {once} from "node:events";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createAI} from "@rivunex/ai";
import {anthropicProvider,createChatHandler,geminiProvider,localProvider,openAIProvider} from "@rivunex/ai/server";
import {buildChat} from "./build.mjs";
import {demoProvider} from "./demo.ts";

function providerFor(name,env){
  switch(name){
    case "demo":return demoProvider;
    case "openai":return openAIProvider({apiKey:env.OPENAI_API_KEY});
    case "anthropic":return anthropicProvider({apiKey:env.ANTHROPIC_API_KEY});
    case "gemini":return geminiProvider({apiKey:env.GEMINI_API_KEY});
    case "local":return localProvider({endpoint:env.RIVUNEX_LOCAL_URL});
    default:throw new Error("Unknown RIVUNEX_AI_PROVIDER");
  }
}

export async function startExample({port=4317,env=process.env}={}){
  const name=env.RIVUNEX_AI_PROVIDER??"demo";
  const model=name==="demo"?"demo":env.RIVUNEX_MODEL;
  if(!model)throw new Error("Set RIVUNEX_MODEL to a model ID for your selected provider");
  const ai=createAI({provider:providerFor(name,env),model,maxInputChars:32_768,maxOutputChars:16_384});
  const {script,style}=await buildChat();
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>Rivunex chat</title><link rel="stylesheet" href="/chat.css"></head>'+
    '<body><main><h1>Rivunex AI</h1><div id="rivunex-chat" data-provider="'+name+'"></div></main>'+
    '<script type="module" src="/chat.js"></script></body></html>';
  const files=new Map([
    ["/",["text/html",html]],
    ["/chat.js",["text/javascript",script]],
    ["/chat.css",["text/css","body{margin:0;background:#080d19;color:#f1f5ff;font-family:system-ui}main{max-width:740px;margin:8vh auto;padding:1rem}"+style]]
  ]);
  // This sample accepts local, same-origin browsers only. Deployed apps need user authentication and quotas.
  const host=()=>"127.0.0.1:"+server.address().port;
  const handler=createChatHandler({
    ai,system:"Explain Rivunex concepts in short, clear answers.",maxOutputTokens:512,
    authorize:request=>request.headers.get("origin")==="http://"+host()
  });
  const server=createServer(async(req,res)=>{
    try{
      res.setHeader("Content-Security-Policy","default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      res.setHeader("X-Content-Type-Options","nosniff");
      if(req.headers.host!==host()){res.writeHead(403).end();return;}
      const asset=files.get(req.url);
      if(req.method==="GET"&&asset){
        res.writeHead(200,{"content-type":asset[0]+"; charset=utf-8","cache-control":"no-store"}).end(asset[1]);
        return;
      }
      if(req.url!=="/api/chat"||req.method!=="POST"){res.writeHead(404).end();return;}
      const abort=new AbortController();
      res.on("close",()=>abort.abort());
      const request=new Request("http://"+host()+"/api/chat",{
        method:"POST",headers:req.headers,body:Readable.toWeb(req),duplex:"half",signal:abort.signal
      });
      const response=await handler(request);
      res.writeHead(response.status,Object.fromEntries(response.headers));
      if(response.body)await pipeline(Readable.fromWeb(response.body),res);
      else res.end();
    }catch{
      if(res.headersSent)res.destroy();
      else res.writeHead(500).end();
    }
  });
  server.listen(port,"127.0.0.1");
  await once(server,"listening");
  return {server,origin:"http://"+host()};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const {origin}=await startExample();
  console.log("Open "+origin+" to try Rivunex chat.");
}
