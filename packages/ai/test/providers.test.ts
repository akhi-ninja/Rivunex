import {test} from "node:test";
import assert from "node:assert/strict";
import {createAI,AIError,type AIProvider} from "@rivunex/ai";
import {openAIProvider,anthropicProvider,geminiProvider,localProvider} from "@rivunex/ai/server";
import {boundaryViolation} from "@rivunex/vite";

const apiKey="provider-fixture";
const messages=[
  {role:"system",content:"Help"}, {role:"user",content:"Hi"},
  {role:"assistant",content:"Hello"}, {role:"user",content:"More"}
] as const;
const input={messages,maxOutputTokens:88};
const client=(provider:AIProvider)=>createAI({provider,model:"sample-model"});
const frames=(...events:unknown[])=>events.map(event=>"data: "+JSON.stringify(event)+"\r\n\r\n").join("");
const headers={"content-type":"text/event-stream; charset=utf-8"};

function fixture(data:string){
  let request:Request;
  const fetch:typeof globalThis.fetch=async (url,init)=>{
    request=new Request(url,init);
    const bytes=new TextEncoder().encode(data);
    let n=0;
    return new Response(new ReadableStream({
      pull(controller){
        if(n<bytes.length)controller.enqueue(bytes.slice(n,++n));
        else controller.close();
      }
    }),{headers});
  };
  return {options:{apiKey,fetch},request:()=>request};
}
const completion=frames(
  {choices:[{delta:{role:"assistant"},finish_reason:null}]},
  {choices:[{delta:{content:"Hi 🌍"},finish_reason:null}]},
  {choices:[{delta:{},finish_reason:"stop"}]},
  {choices:[],usage:{prompt_tokens:3,completion_tokens:5}}
)+"data: [DONE]\n\n";

test("OpenAI streams across UTF-8, line and record boundaries, including the final usage chunk",async()=>{
  const stub=fixture(": heartbeat\r\n\r\n"+completion);
  const events=[];
  for await(const event of client(openAIProvider(stub.options)).stream(input))events.push(event);
  assert.deepEqual(events,[{type:"delta",text:"Hi 🌍"},{type:"finish",finishReason:"stop",usage:{inputTokens:3,outputTokens:5}}]);
  const req=stub.request();
  assert.equal(req.url,"https://api.openai.com/v1/chat/completions");
  assert.equal(req.headers.get("authorization"),"Bearer "+apiKey);
  assert.equal(req.redirect,"error");
  assert.deepEqual(await req.json(),{model:"sample-model",messages,max_completion_tokens:88,stream:true,stream_options:{include_usage:true}});
});

test("a delta arrives before the upstream finishes and stopping early cancels the reader",async()=>{
  let stopped=false;
  const provider=openAIProvider({apiKey,fetch:async()=>new Response(new ReadableStream({
    start(sink){sink.enqueue(new TextEncoder().encode(frames({choices:[{delta:{content:"partial"}}]})));},
    cancel(){stopped=true;}
  }),{headers})});
  for await(const event of client(provider).stream(input)){
    assert.deepEqual(event,{type:"delta",text:"partial"});
    break;
  }
  assert.ok(stopped);
});

test("Anthropic separates system text, ignores thinking and collects usage",async()=>{
  const stub=fixture("event: message_start\n"+frames(
    {type:"message_start",message:{usage:{input_tokens:10}}},
    {type:"ping"},
    {type:"content_block_delta",delta:{type:"thinking_delta",thinking:"private"}},
    {type:"content_block_delta",delta:{type:"text_delta",text:"ok"}},
    {type:"message_delta",delta:{stop_reason:"end_turn"},usage:{output_tokens:2}},
    {type:"message_stop"}
  ));
  assert.deepEqual(await client(anthropicProvider(stub.options)).generate(input),
    {text:"ok",finishReason:"end_turn",usage:{inputTokens:10,outputTokens:2}});
  const req=stub.request();
  assert.equal(req.url,"https://api.anthropic.com/v1/messages");
  assert.equal(req.headers.get("x-api-key"),apiKey);
  assert.ok(req.headers.get("anthropic-version"));
  assert.deepEqual(await req.json(),{model:"sample-model",system:"Help",messages:messages.slice(1),max_tokens:88,stream:true});
});

test("Gemini maps user and assistant turns, skips thoughts and supports validated JSON",async()=>{
  const stub=fixture(frames(
    {candidates:[{content:{parts:[{thought:true,text:"private"},{text:'{"ok":'}]}}]},
    {candidates:[{content:{parts:[{text:"true}"}]},finishReason:"STOP"}],usageMetadata:{promptTokenCount:4,candidatesTokenCount:7}}
  ));
  const ai=client(geminiProvider(stub.options));
  const result=await ai.structured(input,value=>{assert.deepEqual(value,{ok:true});return true;});
  assert.deepEqual(result,{data:true,usage:{inputTokens:4,outputTokens:7}});
  const req=stub.request();
  assert.equal(req.url,"https://generativelanguage.googleapis.com/v1beta/models/sample-model:streamGenerateContent?alt=sse");
  assert.equal(req.headers.get("x-goog-api-key"),apiKey);
  const body=await req.json();
  assert.deepEqual(body.systemInstruction,{parts:[{text:"Help"}]});
  assert.deepEqual(body.contents.map((m:{role:string})=>m.role),["user","model","user"]);
  assert.equal(body.generationConfig.maxOutputTokens,88);
  await assert.rejects(createAI({provider:geminiProvider(stub.options),model:"../bad?key=value"}).generate(input),/model ID/);
  await assert.rejects(ai.generate({messages:[messages[1],messages[0]]}),/initial system/);
});

test("local mode is restricted to loopback and sends no cloud credential",async()=>{
  const stub=fixture(completion);
  const result=await client(localProvider({fetch:stub.options.fetch})).generate(input);
  assert.equal(result.text,"Hi 🌍");
  assert.equal(stub.request().url,"http://127.0.0.1:11434/v1/chat/completions");
  assert.equal(stub.request().headers.get("authorization"),null);
  assert.equal((await stub.request().json()).max_tokens,88);
  for(const endpoint of ["https://example.org","http://localhost@not-local.example","file:///tmp/test","http://localhost/?token=test"]){
    assert.throws(()=>localProvider({endpoint}));
  }
  assert.throws(()=>openAIProvider({apiKey:""}));
  assert.throws(()=>anthropicProvider({apiKey:"\r\ninvalid"}));
  assert.ok(boundaryViolation("/repo/packages/ai/dist/providers.server.js",false));
  assert.ok(boundaryViolation("/repo/packages/ai/src/handler.server.ts",false));
});

test("truncation, upstream errors, invalid metadata and byte limits fail without disclosing response data",async()=>{
  const bad=[
    openAIProvider(fixture(completion.split("data: [DONE]")[0]).options),
    openAIProvider(fixture("data: [DONE]\n\n").options),
    openAIProvider(fixture("data: broken-private\n\n").options),
    openAIProvider(fixture(completion.replace('"prompt_tokens":3','"prompt_tokens":-3')).options),
    openAIProvider({...fixture(completion).options,maxResponseBytes:20}),
    openAIProvider({apiKey,fetch:async()=>new Response("private",{status:401})}),
    openAIProvider({apiKey,fetch:async()=>new Response("private")}),
    anthropicProvider(fixture(frames({type:"error",error:{message:"private"}})).options),
    anthropicProvider(fixture(frames({type:"message_start",message:{}})).options),
    geminiProvider(fixture(frames({candidates:[{finishReason:"SAFETY"}]})).options),
    geminiProvider(fixture(frames({candidates:[{content:{parts:[{text:"unfinished"}]}}]})).options)
  ];
  for(const provider of bad)await assert.rejects(client(provider).generate(input),
    e=>e instanceof AIError&&!/private|provider-fixture/.test(e.message));
});
