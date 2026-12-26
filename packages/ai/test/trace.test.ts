import {test} from "node:test";
import assert from "node:assert/strict";
import {effect} from "@rivunex/core";
import {createAI,createAITraceStore,createChat,type AITraceContext,type AITraceMetrics} from "@rivunex/ai";
import {createModelRouter,AIUnavailableError} from "@rivunex/ai/server";

const input={messages:[{role:"user" as const,content:"private-prompt"}]};
const usage={inputTokens:3,outputTokens:2};
const fixture=()=>createAI({model:"private-model",provider:{async generate(){return {text:"private-output",usage};}}});

test("trace store exposes immutable reactive metadata, bounded retention and clear isolation",()=>{
  const store=createAITraceStore({capacity:2}),counts:number[]=[];
  const stop=effect(()=>{counts.push(store.summary().retained);});
  const root=store.start("agent","root"),child=root.start("tool","tool");
  const metrics={inputTokens:3,outputTokens:-1,reportedTokens:5,prompt:"secret"} as AITraceMetrics;
  child.finish("complete",metrics);child.finish("error");
  assert.deepEqual(store.entries()[1].metrics,{inputTokens:3,reportedTokens:5});
  assert.equal(store.entries()[1].parentId,store.entries()[0].id);
  assert.ok(Object.isFrozen(store.entries())&&Object.isFrozen(store.entries()[1])&&Object.isFrozen(store.entries()[1].metrics));
  const leaf=root.start("step","plan");root.finish("complete");
  assert.equal(store.summary().dropped,1);assert.deepEqual(store.entries().map(e=>e.name),["tool","plan"]);
  store.clear();leaf.finish("error");leaf.start("model","old").finish("complete");
  assert.equal(store.entries().length,0);assert.equal(store.summary().dropped,0);
  store.start("agent","invalid name").finish("complete");assert.equal(store.entries().length,0);
  assert.ok(counts.includes(1)&&counts.includes(2));stop();
  assert.throws(()=>createAITraceStore({capacity:2049}),/capacity/);
});

test("opt-in generate/structured calls record a single logical span and never capture payloads",async()=>{
  const store=createAITraceStore(),ai=fixture();
  const result=await ai.generate({...input,trace:store});
  assert.equal(result.text,"private-output");
  await assert.rejects(ai.structured({...input,trace:store},v=>v),/Invalid structured output/);
  const entries=store.entries();
  assert.deepEqual(entries.map(e=>[e.kind,e.name,e.status]),[["model","generate","complete"],["model","structured","error"]]);
  assert.ok(entries.every(e=>e.durationMs!==undefined&&e.durationMs>=0));
  assert.equal(store.summary().modelCalls,2);assert.equal(store.summary().reportedInputTokens,6);
  assert.equal(store.summary().modelCallsWithUsage,2);
  assert.doesNotMatch(JSON.stringify(entries),/private-prompt|private-output|private-model/);
  await ai.generate(input);assert.equal(store.entries().length,2);
});

test("routing attempts are correlated without duplicating model token counts",async()=>{
  const store=createAITraceStore();
  const ai=createModelRouter({trace:store,fallbackOnUnavailable:true,routes:[
    {name:"fast",model:"hidden-model",provider:{async generate(){throw new AIUnavailableError();}}},
    {name:"backup",model:"hidden-model-2",provider:{async generate(){return {text:"secret",usage};}}}
  ]});
  assert.equal((await ai.generate(input)).text,"secret");
  const [model,first,next]=store.entries();
  assert.deepEqual([model.kind,model.status,first.name,first.status,next.name,next.status],["model","complete","fast","unavailable","backup","complete"]);
  assert.equal(first.parentId,model.id);assert.equal(next.parentId,model.id);
  assert.equal(store.summary().routeAttempts,2);assert.equal(store.summary().unavailableAttempts,1);
  assert.equal(store.summary().modelCalls,1);assert.equal(store.summary().reportedOutputTokens,2);
  assert.doesNotMatch(JSON.stringify(store.entries()),/hidden-model|secret/);
});

test("stream completion, consumer close, pre-abort, malformed response and buffered fallback",async()=>{
  const store=createAITraceStore(),ai=createAI({model:"fixture",provider:{
    async generate(){return {text:"secret",usage};},
    async *stream(){yield {type:"delta",text:"secret"};yield {type:"finish",usage};}
  }});
  for await(const _ of ai.stream({...input,trace:store})){}
  for await(const _ of ai.stream({...input,trace:store})){break;}
  for await(const _ of fixture().stream({...input,trace:store})){}
  const abort=new AbortController();abort.abort();
  await assert.rejects(ai.generate({...input,trace:store,signal:abort.signal}),/cancelled/);
  const broken=createAI({model:"fixture",provider:{async generate(){throw Error("private-error");},async *stream(){yield {type:"delta",text:"secret"};}}});
  await assert.rejects(async()=>{for await(const _ of broken.stream({...input,trace:store})){}},/without finish/);
  assert.deepEqual(store.entries().map(e=>e.status),["complete","cancelled","complete","cancelled","error"]);
  assert.equal(store.summary().reportedInputTokens,6);
  assert.doesNotMatch(JSON.stringify(store.entries()),/private-error|secret/);
});

test("router streaming early close records both layers as cancelled",async()=>{
  const store=createAITraceStore(),ai=createModelRouter({trace:store,routes:[{name:"fast",model:"fixture",provider:{
    async generate(){return {text:"unused"};},
    async *stream(){yield {type:"delta",text:"a"};yield {type:"finish",usage};}
  }}]});
  for await(const _ of ai.stream(input)){break;}
  assert.deepEqual(store.entries().map(e=>[e.kind,e.status]),[["model","cancelled"],["route","cancelled"]]);
});

test("concurrent requests stay separate, and observers cannot change execution",async()=>{
  const store=createAITraceStore();
  const [a,b]=await Promise.all([fixture().generate({...input,trace:store}),fixture().generate({...input,trace:store})]);
  assert.equal(a.text,b.text);assert.equal(new Set(store.entries().map(e=>e.id)).size,2);
  const broken:AITraceContext={start(){throw Error("observer");}};
  assert.equal((await fixture().generate({...input,trace:broken})).text,"private-output");
  const brokenFinish:AITraceContext={start(){return {start:broken.start,async finish(){throw Error("observer");}};}};
  assert.equal((await fixture().generate({...input,trace:brokenFinish})).text,"private-output");
});

test("chat exposes a local trace but does not serialize trace context into request JSON",async()=>{
  const store=createAITraceStore();
  const chat=createChat({endpoint:"/api/chat",trace:store,fetch:async(_,req)=>{
    assert.deepEqual(Object.keys(JSON.parse(String(req?.body))),["messages"]);
    return new Response('data: {"type":"delta","text":"hello"}\n\ndata: {"type":"finish","usage":{"outputTokens":1}}\n\n',{headers:{"content-type":"text/event-stream"}});
  }});
  assert.equal(await chat.send("private-prompt"),"complete");
  assert.equal(store.entries()[0].kind,"model");assert.equal(store.summary().reportedOutputTokens,1);
  assert.doesNotMatch(JSON.stringify(store.entries()),/hello|private-prompt/);chat.dispose();
});
