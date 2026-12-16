export interface Message {readonly role:"system"|"user"|"assistant";readonly content:string;}
export interface Usage {readonly inputTokens?:number;readonly outputTokens?:number;}
export interface ModelRequest {readonly model:string;readonly messages:readonly Message[];readonly maxOutputTokens?:number;readonly signal?:AbortSignal;}
export interface TextResult {readonly text:string;readonly usage?:Usage;readonly finishReason?:string;}
export type TextEvent={readonly type:"delta";readonly text:string}|{readonly type:"finish";readonly usage?:Usage;readonly finishReason?:string};
export interface AIProvider {
  generate(request:ModelRequest):Promise<TextResult>;
  stream?(request:ModelRequest):AsyncIterable<TextEvent>;
}
export class AIError extends Error {
  constructor(readonly code:"invalid-request"|"provider-error"|"invalid-response"|"limit"|"aborted",message:string){super(message);this.name="AIError";}
}
export interface AIOptions {readonly provider:AIProvider;readonly model:string;readonly maxInputChars?:number;readonly maxOutputChars?:number;}
export interface GenerateOptions {readonly messages:readonly Message[];readonly maxOutputTokens?:number;readonly signal?:AbortSignal;}
function checkAbort(signal?:AbortSignal){if(signal?.aborted)throw new AIError("aborted","AI request cancelled");}
function positive(value:number,label:string){if(!Number.isSafeInteger(value)||value<1)throw new AIError("invalid-request","Invalid "+label);return value;}
function usage(value:Usage|undefined):Usage|undefined{
  if(value===undefined)return;
  if(!value||typeof value!=="object")throw new AIError("invalid-response","Invalid token usage");
  for(const n of [value.inputTokens,value.outputTokens])if(n!==undefined&&(!Number.isSafeInteger(n)||n<0))throw new AIError("invalid-response","Invalid token usage");
  return Object.freeze({inputTokens:value.inputTokens,outputTokens:value.outputTokens});
}
export function createAI(options:AIOptions){
  if(typeof options.model!=="string"||!options.model.trim()||options.model.length>256)throw new AIError("invalid-request","Invalid model");
  const model=options.model,provider=options.provider;
  const inputLimit=positive(options.maxInputChars??100000,"input limit"),outputLimit=positive(options.maxOutputChars??100000,"output limit");
  function request(input:GenerateOptions):ModelRequest{
    checkAbort(input.signal);
    let size=0;
    if(!Array.isArray(input.messages)||!input.messages.length||input.messages.length>1000)throw new AIError("invalid-request","Invalid messages");
    const messages=input.messages.map(m=>{
      if(!m||!["system","user","assistant"].includes(m.role)||typeof m.content!=="string")throw new AIError("invalid-request","Invalid message");
      size+=m.content.length;if(size>inputLimit)throw new AIError("limit","Input limit exceeded");
      return Object.freeze({role:m.role,content:m.content});
    });
    if(input.maxOutputTokens!==undefined)positive(input.maxOutputTokens,"output token limit");
    return Object.freeze({model,messages:Object.freeze(messages),maxOutputTokens:input.maxOutputTokens,signal:input.signal});
  }
  function validate(value:TextResult):TextResult{
    if(!value||typeof value.text!=="string"||value.finishReason!==undefined&&typeof value.finishReason!=="string")throw new AIError("invalid-response","Invalid provider response");
    if(value.text.length>outputLimit)throw new AIError("limit","Output limit exceeded");
    return Object.freeze({text:value.text,usage:usage(value.usage),finishReason:value.finishReason});
  }
  function failure(error:unknown,signal?:AbortSignal):never{
    checkAbort(signal);
    if(error instanceof AIError)throw error;
    throw new AIError("provider-error","AI provider request failed");
  }
  async function generate(input:GenerateOptions):Promise<TextResult>{
    const req=request(input);
    try{const value=await provider.generate(req);checkAbort(req.signal);return validate(value);}
    catch(error){return failure(error,req.signal);}
  }
  async function* stream(input:GenerateOptions):AsyncGenerator<TextEvent>{
    const req=request(input);
    if(!provider.stream){const result=await generate(input);yield {type:"delta",text:result.text};yield {type:"finish",usage:result.usage,finishReason:result.finishReason};return;}
    let size=0,finished=false;
    try{
      for await(const event of provider.stream(req)){
        checkAbort(req.signal);
        if(finished||!event)throw new AIError("invalid-response","Invalid stream event order");
        if(event.type==="delta"&&typeof event.text==="string"){
          size+=event.text.length;if(size>outputLimit)throw new AIError("limit","Output limit exceeded");
          yield {type:"delta",text:event.text};
        }else if(event.type==="finish"&&(event.finishReason===undefined||typeof event.finishReason==="string")){
          finished=true;yield {type:"finish",usage:usage(event.usage),finishReason:event.finishReason};
        }else throw new AIError("invalid-response","Invalid stream event");
      }
      checkAbort(req.signal);
      if(!finished)throw new AIError("invalid-response","Stream ended without finish");
    }catch(error){failure(error,req.signal);}
  }
  async function structured<T>(input:GenerateOptions,parse:(value:unknown)=>T):Promise<{data:T;usage?:Usage}>{
    const result=await generate(input);
    try{return {data:parse(JSON.parse(result.text)),usage:result.usage};}
    catch{throw new AIError("invalid-response","Invalid structured output");}
  }
  return Object.freeze({generate,stream,structured});
}
export type AIClient=ReturnType<typeof createAI>;
