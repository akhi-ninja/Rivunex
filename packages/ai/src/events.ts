import {AIError,type AIProvider,type ModelRequest,type TextEvent} from "./client.js";

export const chatBodyBytes=128*1024;
export const invalid=()=>new AIError("invalid-response","Invalid AI stream");
export const failed=()=>new AIError("provider-error","AI request failed");
export const aborted=()=>new AIError("aborted","AI request cancelled");

/** Only explicitly classified availability failures can trigger model failover. */
export class AIUnavailableError extends AIError {
  constructor(){super("provider-error","AI provider temporarily unavailable");this.name="AIUnavailableError";}
}
export function httpFailure(status:number){
  return [408,429,500,502,503,504].includes(status)?new AIUnavailableError():failed();
}

export function positive(value:number){
  if(!Number.isSafeInteger(value)||value<1)throw new AIError("invalid-request","Expected a positive limit");
  return value;
}

/** Limit bytes before decoding. Also stop readers backed by transports that ignore AbortSignal. */
export async function* decodeBody(body:ReadableStream<Uint8Array>|null,limit:number,signal?:AbortSignal){
  if(!body)throw invalid();
  const reader=body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  const stop=()=>{void reader.cancel().catch(()=>{});};
  let done=false;
  signal?.addEventListener("abort",stop,{once:true});
  try{
    while(true){
      if(signal?.aborted)throw aborted();
      const part=await reader.read();
      if(signal?.aborted)throw aborted();
      if(part.done){done=true;break;}
      limit-=part.value.byteLength;
      if(limit<0)throw new AIError("limit","AI message exceeds byte limit");
      yield decoder.decode(part.value,{stream:true});
    }
    const tail=decoder.decode();
    if(tail)yield tail;
  }finally{
    signal?.removeEventListener("abort",stop);
    if(!done)stop();
    reader.releaseLock();
  }
}

// SSE records can cross byte, UTF-8, line and CRLF boundaries. Ignore comments and non-data fields.
export async function* eventData(response:Response,limit:number,signal?:AbortSignal){
  if(!response.ok||response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="text/event-stream"){
    void response.body?.cancel().catch(()=>{});
    throw response.ok?invalid():httpFailure(response.status);
  }
  let line="",afterCR=false;
  const fields:string[]=[];
  for await(const part of decodeBody(response.body,limit,signal)){
    for(let i=0;i<part.length;i++){
      const ch=part[i];
      if(afterCR){afterCR=false;if(ch==="\n")continue;}
      if(ch!=="\n"&&ch!=="\r"){line+=ch;continue;}
      afterCR=ch==="\r";
      if(!line){
        if(fields.length){const data=fields.join("\n");fields.length=0;yield data;}
      }else if(line==="data"||line.startsWith("data:")){
        fields.push(line.slice(line[5]===" "?6:5));
      }
      line="";
    }
  }
  if(line||fields.length)throw invalid();
}

export function jsonRecord(data:string):Record<string,unknown>{
  try{
    const value:unknown=JSON.parse(data);
    if(value&&typeof value==="object"&&!Array.isArray(value))return value as Record<string,unknown>;
  }catch{/* Never include upstream response text in errors. */}
  throw invalid();
}

export function streamingProvider(read:(request:ModelRequest)=>AsyncIterable<TextEvent>):AIProvider{
  async function* stream(request:ModelRequest):AsyncGenerator<TextEvent>{
    try{
      if(request.signal?.aborted)throw aborted();
      yield* read(request);
    }catch(error){
      if(request.signal?.aborted)throw aborted();
      if(error instanceof AIError)throw error;
      throw failed();
    }
  }
  return {
    stream,
    async generate(request){
      let text="";
      for await(const event of stream(request)){
        if(event.type==="delta")text+=event.text;
        else return {text,usage:event.usage,finishReason:event.finishReason};
      }
      throw invalid();
    }
  };
}
