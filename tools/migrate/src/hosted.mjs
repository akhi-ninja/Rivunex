import {createHash} from "node:crypto";
import {migrate} from "./workflow.mjs";
import {PROJECT_SAMPLE,migrateProjectDemo} from "./project-demo.mjs";
import {examples} from "./examples.mjs";
const productionOrigins=["https://www.rivunex.org","https://rivunex.org","https://rivunex.vercel.app","https://rivunex-akhininjas-projects.vercel.app"];
const response=(status,body)=>Response.json(body,{status,headers:{"cache-control":"no-store, private","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
async function readJSON(req){
  const length=req.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>200))throw Error("Request limit");
  if(!req.body)throw Error("Missing body");
  const reader=req.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>200){await reader.cancel();throw Error("Request limit");}chunks.push(value);}}
  finally{reader.releaseLock();}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}
export function createMigrationDemoHandler({env=process.env,maxConcurrent=4}={}){
  const origins=new Set(productionOrigins);
  for(const key of ["VERCEL_URL","VERCEL_BRANCH_URL"])if(/^[a-z0-9-]+\.vercel\.app$/.test(env[key]??""))origins.add("https://"+env[key]);
  let active=0;
  return async req=>{
    if(req.method!=="POST")return response(405,{error:"POST required"});
    const origin=req.headers.get("origin");
    if(!origins.has(origin)||origin!==new URL(req.url).origin||req.headers.get("sec-fetch-site")&&req.headers.get("sec-fetch-site")!=="same-origin"||req.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return response(403,{error:"Same-origin HTTPS JSON required"});
    if(active>=maxConcurrent)return response(429,{error:"Demo busy; retry shortly."});
    active++;
    try{
      let data;try{data=await readJSON(req);}catch{return response(400,{error:"Invalid sample selection"});}
      if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).length!==1||typeof data.sample!=="string"||(data.sample!==PROJECT_SAMPLE&&!Object.hasOwn(examples,data.sample)))return response(400,{error:"Select one of the built-in examples. No arbitrary source or model requests are accepted."});
      if(data.sample===PROJECT_SAMPLE)return response(200,await migrateProjectDemo({signal:AbortSignal.any([req.signal,AbortSignal.timeout(10_000)])}));
      const sample=examples[data.sample];
      const result=await migrate({framework:sample.framework,source:sample.source,signal:AbortSignal.any([req.signal,AbortSignal.timeout(10_000)])});
      return response(200,{sample:data.sample,source:sample.source,result,previewDigest:result.code?createHash("sha256").update(result.code).digest("hex"):null});
    }catch{return response(500,{error:"Migration demo failed. Try again."});}
    finally{active--;}
  };
}

