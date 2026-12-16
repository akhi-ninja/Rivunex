import {test} from "node:test";
import assert from "node:assert/strict";
import {createAI,createChat,type AIProvider,type ModelRequest} from "@rivunex/ai";
import {createChatHandler,openAIProvider} from "@rivunex/ai/server";
import {effect} from "@rivunex/core";

const endpoint="/api/chat";
const url="https://app.example.test"+endpoint;
const post=(value:unknown)=>new Request(url,{
  method:"POST",body:JSON.stringify(value),headers:{"content-type":"application/json"}
});
const message={role:"user",content:"hello"};
const ask=()=>post({messages:[message]});
const client=(provider:AIProvider)=>createAI({model:"test",provider});
const buffered:AIProvider={async generate(){return {text:"hello"};}};

test("end-to-end fetch chat streams reactive text, forwards usage and bounds conversation history",async()=>{
  const requests:ModelRequest[]=[];
  const ai=client({...buffered,async *stream(req){
    requests.push(req);
    yield {type:"delta",text:"Hi "};
    yield {type:"delta",text:"🌊"};
    yield {type:"finish",usage:{inputTokens:2,outputTokens:3}};
  }});
  const handle=createChatHandler({ai,authorize:req=>req.url===url,system:"Stay helpful",maxOutputTokens:40});
  const chat=createChat({endpoint,maxTurns:2,fetch:async (path,init)=>{
    assert.equal(path,endpoint);
    assert.equal(init?.redirect,"error");
    assert.equal(init?.credentials,"same-origin");
    assert.ok(!String(init?.body).includes("Stay helpful"));
    const response=await handle(new Request(url,init));
    assert.match(response.headers.get("cache-control")!,/no-store/);
    return response;
  }});
  const seen:string[]=[];
  const stop=effect(()=>{seen.push(chat.response());});
  await chat.send("one");
  assert.ok(seen.includes("Hi "));
  assert.equal(chat.response(),"Hi 🌊");
  assert.equal(chat.status(),"complete");
  assert.equal(chat.usage()?.outputTokens,3);
  await chat.send("two");
  await chat.send("three");
  assert.deepEqual(requests[2].messages.map(m=>m.content),["Stay helpful","two","Hi 🌊","three"]);
  assert.equal(requests[0].maxOutputTokens,40);
  assert.deepEqual(chat.messages().map(m=>m.content),["two","Hi 🌊","three","Hi 🌊"]);
  assert.ok(Object.isFrozen(chat.messages())&&chat.messages().every(Object.isFrozen));
  chat.clear();
  assert.equal(chat.response(),"");
  assert.equal(chat.status(),"idle");
  assert.equal(chat.usage(),undefined);
  assert.deepEqual(chat.messages(),[]);
  stop();
  chat.dispose();
  await assert.rejects(chat.send("late"),/disposed/);
});

test("new messages, cancellation and clear discard stale work without committing partial answers",async()=>{
  const calls:ModelRequest[]=[];
  let resume!:()=>void,started!:()=>void;
  const ready=new Promise<void>(r=>started=r);
  const hold=new Promise<void>(r=>resume=r);
  const ai=client({...buffered,async *stream(req){
    calls.push(req);
    if(req.messages[0].content==="old"){
      yield {type:"delta",text:"partial"};
      started();await hold;
    }
    yield {type:"delta",text:"reply"};
    yield {type:"finish"};
  }});
  const chat=createChat({client:ai,maxTurns:1});
  const old=chat.send("old");
  await ready;
  assert.equal(chat.response(),"partial");
  await chat.send("new");
  resume();await old;
  assert.ok(calls[0].signal?.aborted);
  assert.deepEqual(chat.messages().map(m=>m.content),["new","reply"]);
  const cancel=chat.send("stop");chat.cancel();await cancel;
  assert.equal(chat.status(),"cancelled");
  assert.ok(calls[2].signal?.aborted);
  await chat.send("next");
  assert.deepEqual(calls[3].messages.map(m=>m.content),["next"]);
  const ongoing=chat.send("clear");chat.clear();await ongoing;
  assert.equal(chat.status(),"idle");
  assert.deepEqual(chat.messages(),[]);
  await assert.rejects(chat.send("  "),/message/);
});

test("server rejects untrusted roles, options, overlong input and unauthorized requests before invoking the model",async()=>{
  let count=0;
  const ai=client({async generate(){count++;return {text:"reply"};}});
  const handler=createChatHandler({ai,authorize:()=>true});
  for(const authorize of [()=>false,async()=>{throw new Error("private");}]){
    assert.equal((await createChatHandler({ai,authorize})(ask())).status,403);
  }
  assert.equal((await handler(new Request(url))).status,405);
  assert.equal((await handler(new Request(url,{method:"POST",body:"{}"}))).status,415);
  for(const value of [
    {messages:[]},{messages:[{...message,role:"system"}]},{messages:[message,message,message]},
    {messages:[message,{...message,role:"assistant"}]},{messages:[{...message,model:"other"}]},
    {messages:[message],endpoint:"https://other.example"},{messages:[{...message,content:" "}]},
    {messages:Array.from({length:101},(_,i)=>({...message,role:i%2?"assistant":"user"}))}
  ])assert.equal((await handler(post(value))).status,400);
  assert.equal((await handler(post({messages:[{role:"user",content:"🔥".repeat(35_000)}]}))).status,413);
  assert.equal(count,0);
});

test("malformed, interrupted and failed streams never become history or reveal provider errors",async()=>{
  let calls=0;
  const ai=client({...buffered,async *stream(req){
    calls++;
    yield {type:"delta",text:"partial"};
    if(calls===1)throw Error("sensitive information");
    assert.equal(req.messages.length,1);
    yield {type:"finish"};
  }});
  const handle=createChatHandler({ai,authorize:()=>true});
  const chat=createChat({endpoint,fetch:async(_,init)=>handle(new Request(url,init))});
  await chat.send("first");
  assert.equal(chat.status(),"error");
  assert.equal(chat.error(),"AI request failed");
  await chat.send("second");
  assert.equal(chat.status(),"complete");
  assert.equal(chat.error(),undefined);
  const headers={"content-type":"text/event-stream"};
  for(const data of ['{"type":"delta","text":"incomplete"}','{"type":"finish","usage":{"outputTokens":-1}}','{"type":"unknown"}','malformed']){
    const bad=createChat({endpoint,fetch:async()=>new Response("data: "+data+"\n\n",{headers})});
    await bad.send("hello");
    assert.equal(bad.status(),"error");
  }
  for(const path of ["https://outside.test","//example.org","/\\outside","/api\n/chat"])assert.throws(()=>createChat({endpoint:path}));
  assert.throws(()=>createChat({endpoint,maxTurns:0}));
});

test("cancelling the browser response aborts the request and releases the upstream stream",async()=>{
  let stopped=false,signal:AbortSignal|undefined;
  const ai=client(openAIProvider({apiKey:"test",fetch:async(_,init)=>{
    signal=init?.signal??undefined;
    return new Response(new ReadableStream({
      start(sink){sink.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n'));},
      cancel(){stopped=true;}
    }),{headers:{"content-type":"text/event-stream"}});
  }}));
  const handle=createChatHandler({ai,authorize:()=>true});
  const reader=(await handle(ask())).body!.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value),/Hi/);
  await reader.cancel();
  assert.ok(stopped&&signal?.aborted);
});

test("timeout releases a stalled provider response even when its reader has no pending bytes",async()=>{
  let stopped=false;
  const ai=client(openAIProvider({apiKey:"test",fetch:async()=>new Response(new ReadableStream({
    cancel(){stopped=true;}
  }),{headers:{"content-type":"text/event-stream"}})}));
  const handle=createChatHandler({ai,authorize:()=>true,timeoutMs:75});
  // AbortSignal.timeout uses an unreferenced timer in Node.
  const guard=setTimeout(()=>{},3000);
  try{
    const result=await handle(ask());
    assert.equal(await result.text(),'data: {"type":"error"}\n\n');
    assert.ok(stopped);
  }finally{clearTimeout(guard);}
});
