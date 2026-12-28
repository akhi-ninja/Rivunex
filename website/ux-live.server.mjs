import {createUXEngine} from "@rivunex/ux/server";
import {parseUXDocument,UXError} from "@rivunex/ux";

const BODY_LIMIT=256_000;
const HOSTS=new Set(["https://www.rivunex.org","https://rivunex.org","https://rivunex.vercel.app","https://rivunex-akhininjas-projects.vercel.app"]);
const providers=new Set(["openai","anthropic","gemini"]);
const response=(status,body)=>Response.json(body,{status,headers:{"cache-control":"no-store, private","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
function origins(env){
  const allowed=new Set(HOSTS);
  for(const name of ["VERCEL_URL","VERCEL_BRANCH_URL"]){
    if(typeof env[name]==="string"&&/^[a-z0-9-]+\.vercel\.app$/.test(env[name]))allowed.add("https://"+env[name]);
  }
  return allowed;
}
async function readJSON(req){
  const length=req.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>BODY_LIMIT))throw new UXError("limit","Request too large");
  if(!req.body)throw new SyntaxError("Missing body");
  const reader=req.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>BODY_LIMIT){await reader.cancel();throw new UXError("limit","Request too large");}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}

// Each request supplies its own provider credential in Authorization. No cookies, key persistence,
// request logging, arbitrary endpoints or retries. Instance throttles are best-effort, not global.
export function createHostedUXHandler({env=process.env,fetch:send=globalThis.fetch,timeoutMs=45_000,maxConcurrent=4}={}){
  const allowed=origins(env);
  let active=0;
  return async function handle(req){
    if(req.method!=="POST")return response(405,{error:"POST required"});
    const origin=req.headers.get("origin"),target=new URL(req.url);
    if(!allowed.has(origin)||origin!==target.origin||
      req.headers.get("sec-fetch-site")&&req.headers.get("sec-fetch-site")!=="same-origin"||
      req.headers.get("content-type")?.split(";")[0].trim()!=="application/json")
      return response(403,{error:"Same-origin HTTPS JSON required"});
    // Credential in a standard sensitive header, never placed in URL, JSON, model system prompt or diagnostics.
    const authorization=req.headers.get("authorization")??"";
    const match=/^Bearer ([A-Za-z0-9_.-]{16,512})$/.exec(authorization);
    if(!match)return response(400,{error:"Enter a temporary provider API key"});
    const apiKey=match[1];
    if(active>=maxConcurrent)return response(429,{error:"Studio busy. Try again shortly."});
    active++;
    const signal=AbortSignal.any([req.signal,AbortSignal.timeout(timeoutMs)]);
    try{
      const data=await readJSON(req);
      if(!data||typeof data!=="object"||Array.isArray(data)||
        Object.keys(data).some(key=>!["provider","model","prompt","previous"].includes(key))||
        !providers.has(data.provider)||typeof data.model!=="string"||!(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/).test(data.model)||
        typeof data.prompt!=="string"||!data.prompt.trim()||data.prompt.length>4000)
        return response(400,{error:"Select a provider, valid model ID and design brief"});
      let previous;
      try{previous=data.previous===undefined?undefined:parseUXDocument(data.previous);}catch{return response(400,{error:"Invalid previous design"});}
      if(JSON.stringify({model:data.model,prompt:data.prompt,previous}).includes(apiKey))return response(400,{error:"Remove credentials from the design brief"});
      if(signal.aborted)return response(504,{error:"Generation cancelled or timed out"});
      // Only Rivunex's fixed official provider URLs are permitted. No endpoint field or shared key fallback.
      const engine=createUXEngine({provider:data.provider,model:data.model,apiKey,fetch:send,maxOutputTokens:4096});
      const result=await engine.generate({prompt:data.prompt,previous,signal});
      const document=parseUXDocument(result.document);
      if(JSON.stringify(document).includes(apiKey))return response(502,{error:"Provider returned an unsafe design"});
      return response(200,{document});
    }catch(error){
      if(signal.aborted)return response(504,{error:"Generation cancelled or timed out"});
      if(error instanceof UXError&&error.code==="limit")return response(413,{error:"Request exceeds the studio limit"});
      if(error instanceof SyntaxError||error instanceof TypeError||error instanceof UXError&&error.code==="invalid-request")return response(400,{error:"Invalid design request"});
      return response(502,{error:"Model generation failed. Check your key, model access and brief."});
    }finally{active--;}
  };
}
