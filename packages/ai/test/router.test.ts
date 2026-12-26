import {test} from "node:test";
import assert from "node:assert/strict";
import {AIError,type AIProvider,type TextEvent} from "@rivunex/ai";
import {AIUnavailableError,createModelRouter,createChatHandler,openAIProvider,chatCompletionsProvider,type ModelAttempt} from "@rivunex/ai/server";

const input={messages:[{role:"user" as const,content:"private-prompt"}]};
const reply=(text:string):AIProvider=>({async generate(){return {text,usage:{inputTokens:4,outputTokens:2}};}});
const unavailable:AIProvider={async generate(){throw new AIUnavailableError();}};
const route=(name:string,provider:AIProvider)=>({name,model:name+"-model",provider});
async function collect(iter:AsyncIterable<TextEvent>){
  const events:TextEvent[]=[];
  for await(const event of iter)events.push(event);
  return events;
}

test("routing selects by request metadata; traces are scoped and contain no prompts or body",async()=>{
  const attempts:ModelAttempt[]=[];
  const ai=createModelRouter({
    routes:[route("fast",reply("fast")),route("deep",{async generate(req){
      assert.equal(req.model,"deep-model");assert.equal(req.maxOutputTokens,20);
      return {text:"private-response",usage:{inputTokens:10,outputTokens:2}};
    }})],
    select:context=>{
      assert.equal(context.messageCount,1);assert.equal(context.inputChars,14);
      assert.deepEqual(Object.keys(context).sort(),["inputChars","maxOutputTokens","messageCount"]);
      assert.ok(Object.isFrozen(context));
      return "deep";
    },
    onAttempt:event=>{attempts.push(event);throw new Error("observer failure");}
  });
  const responses=await Promise.all([ai.generate({...input,maxOutputTokens:20}),ai.generate({...input,maxOutputTokens:20})]);
  assert.equal(responses[0].text,"private-response");
  assert.equal(attempts.length,2);assert.notEqual(attempts[0].requestId,attempts[1].requestId);
  for(const event of attempts){
    assert.ok(Object.isFrozen(event));assert.equal(event.route,"deep");assert.equal(event.attempt,1);
    assert.equal(event.outcome,"complete");assert.equal(event.mode,"generate");
    assert.equal(event.usage?.inputTokens,10);assert.ok(event.durationMs>=0);
    assert.doesNotMatch(JSON.stringify(event),/private-prompt|private-response|observer failure/);
  }
});

test("failover is opt-in, ordered, and occurs at most once per route",async()=>{
  const events:ModelAttempt[]=[];
  const routes=[route("first",unavailable),route("second",unavailable),route("third",reply("ok"))];
  const direct=createModelRouter({routes});
  await assert.rejects(direct.generate(input),AIUnavailableError);
  const ai=createModelRouter({routes,fallbackOnUnavailable:true,select:()=>"second",onAttempt:e=>events.push(e)});
  assert.equal((await ai.generate(input)).text,"ok");
  assert.deepEqual(events.map(e=>[e.route,e.attempt,e.outcome]),[["second",1,"unavailable"],["first",2,"unavailable"],["third",3,"complete"]]);
  assert.equal(new Set(events.map(e=>e.requestId)).size,1);
  await assert.rejects(createModelRouter({routes:routes.slice(0,2),fallbackOnUnavailable:true}).generate(input),AIUnavailableError);
});

test("invalid routing, limits and cancellation fail closed",async()=>{
  assert.throws(()=>createModelRouter({routes:[]}),AIError);
  assert.throws(()=>createModelRouter({routes:[route("same",unavailable),route("same",reply("ok"))]}),AIError);
  let calls=0;
  const primary=route("primary",{async generate(){calls++;return {text:"too long"};}});
  const backup=route("backup",{async generate(){calls++;return {text:"ok"};}});
  await assert.rejects(createModelRouter({routes:[primary],select:()=>"unknown"}).generate(input),e=>e instanceof AIError&&e.code==="invalid-request");
  const ai=createModelRouter({routes:[primary,backup],fallbackOnUnavailable:true,maxOutputChars:2,maxInputChars:20});
  await assert.rejects(ai.generate({...input,signal:AbortSignal.abort()}),e=>e instanceof AIError&&e.code==="aborted");
  await assert.rejects(ai.generate({messages:[{role:"user",content:"x".repeat(21)}]}),e=>e instanceof AIError&&e.code==="limit");
  assert.equal(calls,0);
  await assert.rejects(ai.generate(input),e=>e instanceof AIError&&e.code==="limit");
  assert.equal(calls,1);
});

test("ambiguous provider errors, policy refusals and invalid structured results never fail over",async()=>{
  let calls=0;
  const backup=route("backup",{async generate(){calls++;return {text:'{"ok":true}'};}});
  for(const cause of [new Error("secret"),new AIError("provider-error","policy refusal"),new AIError("invalid-response","bad data")]){
    const ai=createModelRouter({routes:[route("primary",{async generate(){throw cause;}}),backup],fallbackOnUnavailable:true});
    await assert.rejects(ai.generate(input),e=>e instanceof AIError&&!/secret|policy refusal|bad data/.test(e.message));
  }
  const ai=createModelRouter({routes:[route("primary",reply("not JSON")),backup],fallbackOnUnavailable:true});
  await assert.rejects(ai.structured(input,v=>v),e=>e instanceof AIError&&e.code==="invalid-response");
  assert.equal(calls,0);
});

test("stream failover before a delta; never switch after a delta or invalid finish",async()=>{
  const attempts:ModelAttempt[]=[];
  let calls=0;
  const backup=route("backup",{async generate(){calls++;return {text:"backup",usage:{outputTokens:3}};}});
  const first=route("primary",{generate:unavailable.generate,async *stream(){throw new AIUnavailableError();}});
  const ai=createModelRouter({routes:[first,backup],fallbackOnUnavailable:true,onAttempt:e=>attempts.push(e)});
  assert.deepEqual((await collect(ai.stream(input))).map(e=>e.type),["delta","finish"]);
  assert.deepEqual(attempts.map(e=>[e.mode,e.outcome]),[["stream","unavailable"],["stream","complete"]]);
  assert.equal(calls,1);
  const partial=route("partial",{generate:unavailable.generate,async *stream(){yield {type:"delta",text:"first"};throw new AIUnavailableError();}});
  const stream=createModelRouter({routes:[partial,backup],fallbackOnUnavailable:true}).stream(input);
  assert.deepEqual((await stream.next()).value,{type:"delta",text:"first"});
  await assert.rejects(stream.next(),AIUnavailableError);
  const malformed=route("malformed",{generate:unavailable.generate,async *stream(){yield {type:"finish"};yield {type:"delta",text:"bad"};}});
  await assert.rejects(collect(createModelRouter({routes:[malformed,backup],fallbackOnUnavailable:true}).stream(input)),e=>e instanceof AIError&&e.code==="invalid-response");
  assert.equal(calls,1);
});

test("early stream close and abort report cancellation without calling a backup",async()=>{
  let backupCalls=0,closed=false;
  const attempts:ModelAttempt[]=[];
  const primary=route("primary",{generate:unavailable.generate,async *stream(){
    try{yield {type:"delta",text:"first"};yield {type:"delta",text:"second"};yield {type:"finish"};}
    finally{closed=true;}
  }});
  const backup=route("backup",{async generate(){backupCalls++;return {text:"backup"};}});
  const ai=createModelRouter({routes:[primary,backup],fallbackOnUnavailable:true,onAttempt:e=>attempts.push(e)});
  for await(const _ of ai.stream(input)){break;}
  assert.ok(closed);assert.equal(attempts[0].outcome,"cancelled");
  const controller=new AbortController();
  const stream=ai.stream({...input,signal:controller.signal});
  await stream.next();controller.abort();
  await assert.rejects(stream.next(),e=>e instanceof AIError&&e.code==="aborted");
  assert.equal(attempts[1].outcome,"cancelled");assert.equal(backupCalls,0);
});

test("HTTP availability status can fail over; credentials, policy and malformed data cannot",async()=>{
  let backups=0;
  const backup=route("backup",{async generate(){backups++;return {text:"backup"};}});
  for(const status of [408,429,500,502,503,504,400,401,403]){
    for(const adapter of [
      openAIProvider({apiKey:"private-key",fetch:async()=>new Response("private-body",{status})}),
      chatCompletionsProvider({apiKey:"private-key",endpoint:"https://example.test/v1/chat/completions",fetch:async()=>new Response("private-body",{status})})
    ]){
      const ai=createModelRouter({routes:[route("remote",adapter),backup],fallbackOnUnavailable:true});
      if(status===408||status===429||status>=500)assert.equal((await ai.generate(input)).text,"backup");
      else await assert.rejects(ai.generate(input),e=>e instanceof AIError&&!(e instanceof AIUnavailableError)&&!e.message.includes("private"));
    }
  }
  assert.equal(backups,12);
});

test("router works with existing structured API and streaming handler",async()=>{
  const ai=createModelRouter({routes:[route("json",reply('{"answer":42}'))]});
  const result=await ai.structured(input,v=>{
    if(!v||typeof v!=="object"||!("answer" in v)||typeof v.answer!=="number")throw Error();
    return v.answer;
  });
  assert.equal(result.data,42);
  assert.equal((await collect(ai.stream(input))).at(-1)?.type,"finish");
  const handler=createChatHandler({ai,authorize:()=>true});
  const response=await handler(new Request("https://app.test/api/chat",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(input)
  }));
  assert.equal(response.status,200);
  assert.match(await response.text(),/"type":"finish"/);
});


test("abort during an unavailable attempt prevents fallback",async()=>{
  const controller=new AbortController();
  let calls=0;
  const events:ModelAttempt[]=[];
  const ai=createModelRouter({
    routes:[route("primary",{async generate(){controller.abort();throw new AIUnavailableError();}}),
      route("backup",{async generate(){calls++;return {text:"backup"};}})],
    fallbackOnUnavailable:true,onAttempt:event=>events.push(event)
  });
  await assert.rejects(ai.generate({...input,signal:controller.signal}),e=>e instanceof AIError&&e.code==="aborted");
  assert.equal(calls,0);assert.equal(events[0].outcome,"cancelled");
});
