import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {createServer as http, get} from "node:http";
import {createServer,json,readJSON,type ServerApp} from "@rivunex/server";
import {createNodeHandler} from "@rivunex/server/node";

async function serve(app:ServerApp,check:(base:string)=>Promise<void>){
  const handler=createNodeHandler(app,{origin:"https://shop.example"});
  const server=http((req,res)=>{
    res.setHeader("x-host","fixture");
    void handler(req,res);
  }).listen(0,"127.0.0.1");
  await once(server,"listening");
  try{
    const address=server.address();
    assert.ok(address && typeof address!=="string");
    await check("http://127.0.0.1:"+address.port);
  }finally{
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
}

test("a host-owned listener preserves the trusted URL, query, JSON and separate cookies",async()=>{
  const app=createServer({routes:[{method:"POST",path:"/orders/:id",handler:async c=>{
    const headers=new Headers();
    headers.append("set-cookie","a=1; Path=/");
    headers.append("set-cookie","b=2; Path=/");
    return json({url:c.request.url,id:c.params.id,data:await readJSON(c.request)},{status:201,headers});
  }}]});
  await serve(app,async base=>{
    const response=await fetch(base+"/orders/42?view=summary",{method:"POST",
      headers:{"content-type":"application/json","x-forwarded-host":"ignored.example"},
      body:JSON.stringify({quantity:2})});
    assert.equal(response.status,201);
    assert.deepEqual(await response.json(),{url:"https://shop.example/orders/42?view=summary",id:"42",data:{quantity:2}});
    assert.deepEqual(response.headers.getSetCookie(),["a=1; Path=/","b=2; Path=/"]);
    assert.equal(response.headers.get("x-host"),"fixture");
  });
});

test("invalid request targets are rejected before dispatch",async()=>{
  let calls=0;
  await serve({fetch:async()=>{calls++;return json({});}},async base=>{
    const response=await fetch(base+"//other.example/path");
    assert.equal(response.status,400);
    assert.equal(response.headers.get("x-host"),"fixture");
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.equal(await response.text(),"Bad request");
    assert.equal(calls,0);
  });
});

test("hosted app failures return generic errors without losing host headers",async()=>{
  await serve({fetch:async()=>{throw Error("private detail");}},async base=>{
    const response=await fetch(base);
    assert.equal(response.status,500);
    assert.equal(response.headers.get("x-host"),"fixture");
    assert.equal(await response.text(),"Internal server error");
  });
});

test("a disconnect aborts the request and cancels a late response body",{timeout:5000},async()=>{
  let started!:()=>void, cancelled!:()=>void;
  const ready=new Promise<void>(resolve=>{started=resolve;});
  const released=new Promise<void>(resolve=>{cancelled=resolve;});
  await serve({fetch:async request=>{
    const aborted=once(request.signal,"abort");
    started();
    await aborted;
    return new Response(new ReadableStream({cancel(){cancelled();}}));
  }},async base=>{
    const client=get(base);
    client.on("error",()=>{});
    await ready;
    client.destroy();
    await released;
  });
});

test("invalid origins fail when creating a hosted handler",()=>{
  const app=createServer({routes:[]});
  for(const origin of ["file:///","https://user@example.test","https://example.test/path"]){
    assert.throws(()=>createNodeHandler(app,{origin}),/HTTP/);
  }
});

test("one streaming request can stay open while another finishes",{timeout:10000},async()=>{
  const encoder=new TextEncoder();
  let finish!:()=>void;
  const app=createServer({routes:[
    {method:"GET",path:"/stream",handler:()=>new Response(new ReadableStream<Uint8Array>({
      start(controller){
        controller.enqueue(encoder.encode("first"));
        finish=()=>{controller.enqueue(encoder.encode("last"));controller.close();};
      }
    }))},
    {method:"GET",path:"/health",handler:()=>json({ok:true})}
  ]});
  await serve(app,async base=>{
    const stream=await fetch(base+"/stream",{signal:AbortSignal.timeout(5000)});
    const reader=stream.body!.getReader();
    const decoder=new TextDecoder();
    let result="";
    while(result.length<5){
      const chunk=await reader.read();
      assert.equal(chunk.done,false);
      result+=decoder.decode(chunk.value);
    }
    assert.equal(result,"first");
    const health=await fetch(base+"/health",{signal:AbortSignal.timeout(5000)});
    assert.deepEqual(await health.json(),{ok:true});
    finish();
    for(;;){
      const chunk=await reader.read();
      if(chunk.done)break;
      result+=decoder.decode(chunk.value);
    }
    assert.equal(result,"firstlast");
  });
});
