import {AIError,type ModelRequest,type TextEvent,type Usage} from "./client.js";
import {eventData,failed,invalid,jsonRecord,positive,streamingProvider} from "./events.js";

interface StreamOptions {
  readonly fetch?:typeof fetch;
  readonly maxResponseBytes?:number;
}
export interface CloudProviderOptions extends StreamOptions {readonly apiKey:string;}
export interface LocalProviderOptions extends StreamOptions {readonly endpoint?:string;}

function credential(value:string){
  if(!value||typeof value!=="string"||/[\r\n]/.test(value))throw new Error("Missing or invalid provider key");
  return value;
}

function transport(options:StreamOptions){
  const send=options.fetch??globalThis.fetch;
  const limit=positive(options.maxResponseBytes??2*1024*1024);
  return async function* post(request:ModelRequest,url:string,headers:Record<string,string>,payload:unknown){
    const response=await send(url,{
      method:"POST",body:JSON.stringify(payload),redirect:"error",signal:request.signal,
      headers:{"content-type":"application/json",accept:"text/event-stream",...headers}
    });
    for await(const data of eventData(response,limit,request.signal)){
      if(request.signal?.aborted)throw new AIError("aborted","AI request cancelled");
      yield data;
    }
  };
}

function record(value:unknown){
  if(!value||typeof value!=="object"||Array.isArray(value))throw invalid();
  return value as Record<string,unknown>;
}
function count(value:unknown){
  if(value==null)return;
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw invalid();
  return value;
}
function finish(reason:unknown,usage?:Usage):TextEvent{
  if(typeof reason!=="string"||!reason||reason.length>100)throw invalid();
  return {type:"finish",finishReason:reason,usage};
}
function delta(text:unknown):TextEvent{
  if(typeof text!=="string")throw invalid();
  return {type:"delta",text};
}

// Anthropic and Gemini accept system instructions separately. Never promote a later turn.
function conversation(req:ModelRequest){
  const leading=req.messages[0]?.role==="system";
  const messages=req.messages.slice(leading?1:0);
  if(!messages.length||messages.some(m=>m.role==="system")){
    throw new AIError("invalid-request","Only one initial system message is supported");
  }
  return {system:leading?req.messages[0].content:undefined,messages};
}

function completions(options:StreamOptions,url:string,headers:Record<string,string>,local:boolean){
  const post=transport(options);
  return streamingProvider(async function* (req){
    const body={
      model:req.model,messages:req.messages,stream:true,stream_options:{include_usage:true},
      [local?"max_tokens":"max_completion_tokens"]:req.maxOutputTokens
    };
    let usage:Usage|undefined,reason:unknown;
    for await(const data of post(req,url,headers,body)){
      if(data==="[DONE]"){yield finish(reason,usage);return;}
      const event=jsonRecord(data);
      if(event.error)throw failed();
      if(event.usage!=null){
        const tokens=record(event.usage);
        usage={inputTokens:count(tokens.prompt_tokens),outputTokens:count(tokens.completion_tokens)};
      }
      if(!Array.isArray(event.choices)||event.choices.length>1)throw invalid();
      if(!event.choices.length)continue;
      if(reason!=null)throw invalid();
      const choice=record(event.choices[0]);
      const chunk=record(choice.delta);
      if(chunk.tool_calls||chunk.function_call||chunk.refusal)throw failed();
      if(chunk.content!=null)yield delta(chunk.content);
      if(choice.finish_reason==="tool_calls"||choice.finish_reason==="content_filter")throw failed();
      reason=choice.finish_reason;
    }
    throw invalid();
  });
}

export function openAIProvider(options:CloudProviderOptions){
  return completions(options,"https://api.openai.com/v1/chat/completions",
    {authorization:"Bearer "+credential(options.apiKey)},false);
}

/** Explicit loopback-only mode. Never forwards a cloud credential. */
export function localProvider(options:LocalProviderOptions={}){
  const url=new URL(options.endpoint??"http://127.0.0.1:11434/v1/chat/completions");
  if(!["127.0.0.1","[::1]","localhost"].includes(url.hostname)||!["http:","https:"].includes(url.protocol)
    ||url.username||url.password||url.search||url.hash)throw new Error("Expected a local chat completions URL");
  return completions(options,url.href,{},true);
}

export function anthropicProvider(options:CloudProviderOptions){
  const post=transport(options);
  const headers={"x-api-key":credential(options.apiKey),"anthropic-version":"2023-06-01"};
  return streamingProvider(async function* (req){
    const {system,messages}=conversation(req);
    const body={model:req.model,messages,system,max_tokens:req.maxOutputTokens??1024,stream:true};
    let inputTokens:number|undefined,outputTokens:number|undefined,reason:unknown,started=false;
    for await(const data of post(req,"https://api.anthropic.com/v1/messages",headers,body)){
      const event=jsonRecord(data);
      if(event.type==="error")throw failed();
      if(event.type==="ping")continue;
      if(event.type==="message_start"){
        if(started)throw invalid();
        started=true;
        const message=record(event.message);
        if(message.usage)inputTokens=count(record(message.usage).input_tokens);
        continue;
      }
      if(!started)throw invalid();
      if(event.type==="content_block_delta"){
        const chunk=record(event.delta);
        if(chunk.type==="text_delta")yield delta(chunk.text);
      }else if(event.type==="message_delta"){
        const value=record(event.delta).stop_reason;
        if(value!=null)reason=value;
        if(event.usage)outputTokens=count(record(event.usage).output_tokens)??outputTokens;
      }else if(event.type==="message_stop"){
        if(reason==="tool_use"||reason==="refusal")throw failed();
        yield finish(reason,{inputTokens,outputTokens});
        return;
      }
    }
    throw invalid();
  });
}

export function geminiProvider(options:CloudProviderOptions){
  const post=transport(options);
  const headers={"x-goog-api-key":credential(options.apiKey)};
  return streamingProvider(async function* (req){
    if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(req.model))throw new AIError("invalid-request","Invalid Gemini model ID");
    const url="https://generativelanguage.googleapis.com/v1beta/models/"+req.model+":streamGenerateContent?alt=sse";
    const {system,messages}=conversation(req);
    const body={
      contents:messages.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})),
      systemInstruction:system===undefined?undefined:{parts:[{text:system}]},
      generationConfig:{maxOutputTokens:req.maxOutputTokens}
    };
    let usage:Usage|undefined,reason:unknown;
    for await(const data of post(req,url,headers,body)){
      const event=jsonRecord(data);
      if(event.error||event.promptFeedback&&record(event.promptFeedback).blockReason)throw failed();
      if(event.usageMetadata){
        const tokens=record(event.usageMetadata);
        usage={inputTokens:count(tokens.promptTokenCount),outputTokens:count(tokens.candidatesTokenCount)};
      }
      if(!event.candidates&&event.usageMetadata)continue;
      if(!Array.isArray(event.candidates)||event.candidates.length!==1||reason!=null)throw invalid();
      const candidate=record(event.candidates[0]);
      if(candidate.content){
        const parts=record(candidate.content).parts;
        if(!Array.isArray(parts))throw invalid();
        for(const value of parts){
          const part=record(value);
          if(part.functionCall)throw failed();
          if(!part.thought&&part.text!=null)yield delta(part.text);
        }
      }
      reason=candidate.finishReason;
      if(reason!=null&&reason!=="STOP"&&reason!=="MAX_TOKENS")throw failed();
    }
    yield finish(reason,usage);
  });
}
