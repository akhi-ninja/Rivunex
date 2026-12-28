import {test} from "node:test";
import assert from "node:assert/strict";
import {createHostedUXHandler} from "../../website/ux-live.server.mjs";
import {POST} from "../../api/ux-generate.js";
import {parseUXDocument} from "@rivunex/ux";
const origin="https://www.rivunex.org",key="fixture-test-key-1234567890";
const doc=parseUXDocument({version:1,title:"Live fixture",subtitle:"Sample",theme:{background:"#ffffff",surface:"#ffffff",text:"#111111",muted:"#444444",accent:"#333333",onAccent:"#ffffff",radius:"medium",density:"comfortable"},sections:[{kind:"text",heading:"Fixture",body:"Illustrative"}]});
const frames=(...events)=>events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join("");
const payload={provider:"openai",model:"fixture-model",prompt:"Build a customer dashboard"};
const request=(data=payload,headers={},url=origin+"/api/ux-generate/")=>new Request(url,{method:"POST",headers:{origin,"content-type":"application/json",authorization:"Bearer "+key,"sec-fetch-site":"same-origin",...headers},body:JSON.stringify(data)});
const encoded=JSON.stringify(doc);
const sse={openai:frames({choices:[{delta:{content:encoded},finish_reason:null}]},{choices:[{delta:{},finish_reason:"stop"}]})+"data: [DONE]\n\n",anthropic:frames({type:"message_start",message:{}},{type:"content_block_delta",delta:{type:"text_delta",text:encoded}},{type:"message_delta",delta:{stop_reason:"end_turn"}},{type:"message_stop"}),gemini:frames({candidates:[{content:{parts:[{text:encoded}]},finishReason:"STOP"}]})};
test("hosted handler rejects missing credentials, origins, unsafe model names, custom endpoints, oversized inputs and malformed previous designs before inference",async()=>{
  let calls=0;const handle=createHostedUXHandler({env:{},fetch:async()=>{calls++;throw Error("Must not call");}});
  for(const [req,status] of [
    [request(payload,{origin:"https://evil.example"}),403],
    [request(payload,{"sec-fetch-site":"cross-site"}),403],
    [request(payload,{authorization:""}),400],
    [request(payload,{},"https://evil.example/api/ux-generate/"),403],
    [request({...payload,provider:"local"}),400],
    [request({...payload,model:"../evil"}),400],
    [request({...payload,endpoint:"https://evil.example"}),400],
    [request({...payload,previous:{version:1}}),400],
    [request({...payload,prompt:key}),400],
    [request({...payload,prompt:"x".repeat(4001)}),400],
    [request({...payload,prompt:"x".repeat(300000)}),413]
  ])assert.equal((await handle(req)).status,status);
  assert.equal((await POST(request(payload,{authorization:""}))).status,400);assert.equal(calls,0);
});
test("real provider adapters use only the selected official URL, send the key only as a header and return validated design",async()=>{
  const hosts={openai:"api.openai.com",anthropic:"api.anthropic.com",gemini:"generativelanguage.googleapis.com"};
  for(const provider of Object.keys(hosts)){
    let calls=0;
    const handle=createHostedUXHandler({env:{},fetch:async(url,init)=>{
      calls++;const upstream=new Request(url,init);
      assert.equal(new URL(url).hostname,hosts[provider]);assert.equal(init.redirect,"error");
      assert.equal(upstream.headers.get(provider==="openai"?"authorization":provider==="anthropic"?"x-api-key":"x-goog-api-key"),provider==="openai"?"Bearer "+key:key);
      const body=await upstream.text();assert.ok(!body.includes(key));assert.ok(body.includes("Build a customer dashboard"));assert.ok(body.includes("previous"));assert.ok(body.includes("4096"));
      return new Response(sse[provider],{headers:{"content-type":"text/event-stream"}});
    }});
    const res=await handle(request({...payload,provider,previous:doc}));
    assert.equal(res.status,200);assert.equal(res.headers.get("cache-control"),"no-store, private");
    const body=await res.text();assert.ok(!body.includes(key));assert.deepEqual(JSON.parse(body),{document:doc});assert.equal(calls,1);
  }
});
test("generation errors are redacted and shared-key fallback is impossible",async()=>{
  const handle=createHostedUXHandler({env:{OPENAI_API_KEY:"shared-secret"},fetch:async()=>{throw Error("provider error "+key);}});
  const res=await handle(request());assert.equal(res.status,502);assert.doesNotMatch(await res.text(),/fixture-test-key|shared-secret|provider error/);
  const bad=createHostedUXHandler({env:{},fetch:async()=>new Response(frames({choices:[{delta:{content:JSON.stringify({...doc,title:key})},finish_reason:null}]},{choices:[{delta:{},finish_reason:"stop"}]})+"data: [DONE]\n\n",{headers:{"content-type":"text/event-stream"}})});
  const reflected=await bad(request());assert.equal(reflected.status,502);assert.ok(!(await reflected.text()).includes(key));
});
test("instance concurrency and timeout bounds do not claim distributed quota",async()=>{
  let start;const started=new Promise(r=>start=r);
  const handle=createHostedUXHandler({env:{},timeoutMs:50,maxConcurrent:1,fetch:async(_url,{signal})=>{
    start();await new Promise((_,reject)=>{signal.addEventListener("abort",()=>reject(signal.reason),{once:true});});
  }});
  const pending=handle(request());await started;
  assert.equal((await handle(request())).status,429);
  // AbortSignal.timeout is unref'd; keep the test process alive until the operation completes.
  const timer=setTimeout(()=>{},100);
  try{assert.equal((await pending).status,504);}finally{clearTimeout(timer);}
});
