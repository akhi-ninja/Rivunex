import {test} from "node:test";
import assert from "node:assert/strict";
import {createAI,AIError,type AIProvider} from "@rivunex/ai";
import {chatCompletionsProvider} from "@rivunex/ai/server";
import {createAIState} from "@rivunex/ai/reactive";
import {boundaryViolation} from "@rivunex/vite";
const input={messages:[{role:"user" as const,content:"hello"}]};
test("provider-neutral generation and usage",async()=>{
 const ai=createAI({model:"test",provider:{async generate(req){assert.equal(req.model,"test");assert.equal(req.messages[0].content,"hello");return {text:"hi",usage:{inputTokens:2,outputTokens:1}};}}});
 assert.equal((await ai.generate(input)).text,"hi");
});
test("structured output uses explicit validation",async()=>{
 const ai=createAI({model:"test",provider:{async generate(){return {text:'{"name":"Rivunex"}'};}}});
 const result=await ai.structured(input,v=>{if(!v||typeof v!=="object"||!("name" in v)||typeof v.name!=="string")throw Error();return v.name;});
 assert.equal(result.data,"Rivunex");await assert.rejects(ai.structured(input,()=>{throw Error("private");}),/Invalid structured output/);
});
test("streaming and buffered fallback",async()=>{
 const provider:AIProvider={async generate(){return {text:"ab"};},async *stream(){yield {type:"delta",text:"a"};yield {type:"delta",text:"b"};yield {type:"finish",usage:{outputTokens:2}};}};
 const ai=createAI({model:"test",provider});const events=[];for await(const e of ai.stream(input))events.push(e);
 assert.deepEqual(events.map(e=>e.type),["delta","delta","finish"]);
 const fallback=createAI({model:"test",provider:{generate:provider.generate}});const buffered=[];for await(const e of fallback.stream(input))buffered.push(e.type);assert.deepEqual(buffered,["delta","finish"]);
});
test("limits, cancellation and sanitized provider errors",async()=>{
 const provider:AIProvider={async generate(){throw Error("secret token");}};
 const ai=createAI({model:"test",provider,maxInputChars:10});
 await assert.rejects(ai.generate(input),e=>e instanceof AIError&&e.code==="provider-error"&&!e.message.includes("secret"));
 await assert.rejects(ai.generate({messages:[{role:"user",content:"12345678901"}]}),/Input limit/);
 const abort=new AbortController();abort.abort();await assert.rejects(ai.generate({...input,signal:abort.signal}),/cancelled/);
 const large=createAI({model:"test",provider:{async generate(){return {text:"long"};}},maxOutputChars:2});await assert.rejects(large.generate(input),/Output limit/);
});
test("stream must finish",async()=>{
 const ai=createAI({model:"test",provider:{async generate(){return {text:""};},async *stream(){yield {type:"delta",text:"a"};}}});
 await assert.rejects(async()=>{for await(const _ of ai.stream(input)){}},/without finish/);
});
test("server adapter sends credentials only to configured endpoint",async()=>{
 const provider=chatCompletionsProvider({endpoint:"https://model.example.test/v1/chat/completions",apiKey:"test",fetch:async(url,init)=>{
   assert.equal(String(url),"https://model.example.test/v1/chat/completions");assert.equal(init?.redirect,"error");assert.equal(new Headers(init?.headers).get("authorization"),"Bearer test");
   return new Response(JSON.stringify({choices:[{message:{content:"ok"},finish_reason:"stop"}],usage:{prompt_tokens:3,completion_tokens:1}}));
 }});
 const result=await createAI({model:"test",provider}).generate(input);assert.equal(result.text,"ok");assert.equal(result.usage?.inputTokens,3);
 assert.throws(()=>chatCompletionsProvider({endpoint:"http://model.example.test",apiKey:"test"}));
});
test("reactive stream state and disposal",async()=>{
 const ai=createAI({model:"test",provider:{async generate(){return {text:"done"};}}});const state=createAIState(ai);
 assert.equal(state.status(),"idle");await state.run(input);assert.equal(state.status(),"complete");assert.equal(state.text(),"done");state.dispose();await assert.rejects(state.run(input),/disposed/);
});
test("cancelled stream cannot overwrite newer state",async()=>{
 let release!:()=>void;let started!:()=>void;const ready=new Promise<void>(r=>started=r);
 const ai=createAI({model:"test",provider:{async generate(){return {text:""};},async *stream(req){if(req.messages[0].content==="hello"){started();await new Promise<void>(r=>release=r);yield {type:"delta",text:"old"};}else yield {type:"delta",text:"new"};yield {type:"finish"};}}});
 const state=createAIState(ai);const old=state.run(input);await ready;state.cancel();assert.equal(state.status(),"cancelled");await state.run({messages:[{role:"user",content:"new"}]});release();await old;assert.equal(state.text(),"new");assert.equal(state.status(),"complete");
});
test("server adapter is excluded from client boundary graphs",()=>{
 assert.ok(boundaryViolation("@rivunex/ai/server",false));assert.ok(boundaryViolation("/repo/packages/ai/dist/server.js",false));assert.equal(boundaryViolation("@rivunex/ai/reactive",false),undefined);
});
