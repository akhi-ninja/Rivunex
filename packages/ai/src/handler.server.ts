import {AIError,type AIClient,type Message,type TextEvent} from "./client.js";
import {decodeBody,jsonRecord,positive} from "./events.js";

export interface ChatHandlerOptions {
  readonly ai:AIClient;
  /** Authenticate the session, check origin and enforce the application's quota. */
  readonly authorize:(request:Request)=>boolean|Promise<boolean>;
  readonly system?:string;
  readonly maxOutputTokens?:number;
  readonly timeoutMs?:number;
}

const maxBytes=128*1024;
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const reject=(status:number)=>new Response(null,{
  status,headers:status===405?{...headers,allow:"POST"}:headers
});

async function readMessages(request:Request,signal:AbortSignal):Promise<Message[]>{
  let body="";
  for await(const part of decodeBody(request.body,maxBytes,signal))body+=part;
  const input=jsonRecord(body);
  const values=input.messages;
  if(Object.keys(input).length!==1||!Array.isArray(values)||values.length%2!==1||values.length>99){
    throw new Error("Invalid chat history");
  }
  return values.map((value:unknown,index)=>{
    const role=index%2===0?"user":"assistant";
    if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==2
      ||!("role" in value)||value.role!==role||!("content" in value)
      ||typeof value.content!=="string"||!value.content.trim())throw new Error("Invalid chat message");
    return {role,content:value.content};
  });
}

/** Fetch-compatible endpoint. The application owns authentication, credentials and model selection. */
export function createChatHandler(options:ChatHandlerOptions){
  if(typeof options.authorize!=="function")throw new Error("Chat authorization is required");
  const tokens=positive(options.maxOutputTokens??1024);
  const timeout=positive(options.timeoutMs??60_000);
  if(timeout>2_147_483_647)throw new Error("Invalid chat timeout");
  return async function handle(request:Request):Promise<Response>{
    if(request.method!=="POST")return reject(405);
    if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reject(415);
    if(Number(request.headers.get("content-length"))>maxBytes)return reject(413);
    try{if(await options.authorize(request)!==true)return reject(403);}
    catch{return reject(403);}
    const controller=new AbortController();
    const signal=AbortSignal.any([request.signal,controller.signal,AbortSignal.timeout(timeout)]);
    let messages:Message[];
    try{messages=await readMessages(request,signal);}
    catch(error){return reject(signal.aborted?408:error instanceof AIError&&error.code==="limit"?413:400);}
    if(options.system)messages.unshift({role:"system",content:options.system});
    const iterator=options.ai.stream({messages,signal,maxOutputTokens:tokens});
    const encoder=new TextEncoder();
    const frame=(data:TextEvent|{type:"error"})=>encoder.encode("data: "+JSON.stringify(data)+"\n\n");
    let cancelled=false,hasText=false;
    const body=new ReadableStream<Uint8Array>({
      async pull(sink){
        try{
          const part=await iterator.next();
          if(cancelled)return;
          if(part.done||signal.aborted)throw new Error("Incomplete chat");
          const event=part.value;
          if(event.type==="delta"){
            if(event.text.trim())hasText=true;
            sink.enqueue(frame(event));
            return;
          }
          // Verify the stream ended cleanly before the browser commits a turn.
          if(!hasText||!(await iterator.next()).done||signal.aborted)throw new Error("Incomplete chat");
          if(cancelled)return;
          sink.enqueue(frame(event));
          sink.close();
        }catch{
          if(cancelled)return;
          controller.abort();
          void iterator.return(undefined).catch(()=>{});
          sink.enqueue(frame({type:"error"}));
          sink.close();
        }
      },
      cancel(){
        cancelled=true;
        controller.abort();
        void iterator.return(undefined).catch(()=>{});
      }
    });
    return new Response(body,{headers:{...headers,"content-type":"text/event-stream; charset=utf-8"}});
  };
}
