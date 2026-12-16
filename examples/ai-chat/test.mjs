import assert from "node:assert/strict";
import {test} from "node:test";
import {once} from "node:events";
import {createServer} from "node:http";
import {createChat} from "@rivunex/ai";
import {startExample} from "./server.mjs";

const close=server=>new Promise(resolve=>{
  server.close(resolve);
  server.closeAllConnections();
});

test("the demo works offline and rejects requests from other origins",async t=>{
  const {origin,server}=await startExample({port:0,env:{}});
  t.after(()=>close(server));
  const html=await (await fetch(origin)).text();
  assert.match(html,/data-provider="demo"/);
  assert.equal((await fetch(origin+"/server.mjs")).status,404);
  for(const from of [undefined,"https://other.example"]){
    const response=await fetch(origin+"/api/chat",{
      method:"POST",headers:{"content-type":"application/json",...(from?{origin:from}:{})},
      body:JSON.stringify({messages:[{role:"user",content:"signals"}]})
    });
    assert.equal(response.status,403);
  }
  const chat=connect(origin);
  await chat.send("What is a signal?");
  assert.match(chat.response(),/stores a value/);
  await chat.send("Example?");
  assert.match(chat.response(),/count.update/);
  assert.equal(chat.messages().length,4);
});

function connect(origin){
  return createChat({endpoint:"/api/chat",fetch:(path,init)=>
    fetch(origin+path,{...init,headers:{...init.headers,origin}})
  });
}

test("real HTTP round trip through a loopback model fixture keeps configuration on the server",async t=>{
  let request;
  const upstream=createServer(async(req,res)=>{
    let body="";
    for await(const chunk of req)body+=chunk;
    request=JSON.parse(body);
    res.writeHead(200,{"content-type":"text/event-stream"});
    res.write('data: {"choices":[{"delta":{"content":"hello "}}]}\n\n');
    res.end('data: {"choices":[{"delta":{"content":"world"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  });
  upstream.listen(0,"127.0.0.1");
  await once(upstream,"listening");
  t.after(()=>close(upstream));
  const {origin,server}=await startExample({port:0,env:{
    RIVUNEX_AI_PROVIDER:"local",RIVUNEX_MODEL:"server-only-test-model",
    RIVUNEX_LOCAL_URL:"http://127.0.0.1:"+upstream.address().port+"/v1/chat/completions"
  }});
  t.after(()=>close(server));
  const source=await (await fetch(origin+"/chat.js")).text();
  for(const marker of ["server-only-test-model","api.openai.com","api.anthropic.com","generativelanguage.googleapis.com","OPENAI_API_KEY"]){
    assert.ok(!source.includes(marker),"Server configuration in client code");
  }
  const chat=connect(origin);
  await chat.send("Hi");
  assert.equal(chat.response(),"hello world");
  assert.equal(chat.status(),"complete");
  assert.equal(request.model,"server-only-test-model");
  assert.equal(request.messages[0].role,"system");
  assert.equal(request.messages[1].content,"Hi");
  assert.equal(request.stream,true);
});
