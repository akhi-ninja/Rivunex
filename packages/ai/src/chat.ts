import {batch,signal,untrack} from "@rivunex/core";
import {AIError,createAI,type AIClient,type Message,type TextEvent} from "./client.js";
import {eventData,failed,invalid,jsonRecord,positive,streamingProvider} from "./events.js";
import {createAIState} from "./reactive.js";

export type ChatOptions=(
  | {readonly endpoint:string;readonly fetch?:typeof fetch;readonly client?:never}
  | {readonly client:AIClient;readonly endpoint?:never;readonly fetch?:never}
)&{readonly maxTurns?:number};

function remoteClient(endpoint:string,transport:typeof fetch){
  // Resolve only relative paths on the current origin. Do not follow authentication redirects.
  if(typeof endpoint!=="string"||!/^\/(?!\/)/.test(endpoint)||/[\\\s#]/.test(endpoint)){
    throw new AIError("invalid-request","Expected a same-origin chat path");
  }
  const provider=streamingProvider(async function* (request){
    const response=await transport(endpoint,{
      method:"POST",mode:"same-origin",credentials:"same-origin",redirect:"error",
      headers:{accept:"text/event-stream","content-type":"application/json"},
      body:JSON.stringify({messages:request.messages}),signal:request.signal
    });
    let finish:TextEvent|undefined;
    for await(const data of eventData(response,2*1024*1024,request.signal)){
      const event=jsonRecord(data);
      if(finish)throw invalid();
      if(event.type==="error")throw failed();
      if(event.type==="delta"&&typeof event.text==="string"){
        yield {type:"delta",text:event.text};
      }else if(event.type==="finish"){
        // createAI validates the metadata before exposing the event.
        finish=event as unknown as TextEvent;
      }else throw invalid();
    }
    if(!finish)throw invalid();
    yield finish;
  });
  return createAI({provider,model:"server"});
}

const turn=(role:"user"|"assistant",content:string):Message=>Object.freeze({role,content});
const empty:readonly Message[]=Object.freeze([]);

/** An instance owns one in-memory conversation. Only successful pairs enter subsequent requests. */
export function createChat(options:ChatOptions){
  const maxTurns=positive(options.maxTurns??10);
  if(maxTurns>50)throw new AIError("invalid-request","At most 50 turns are supported");
  const client=options.client??remoteClient(options.endpoint,options.fetch??globalThis.fetch);
  const state=createAIState(client);
  const input=signal<readonly Message[]>(empty);
  let history=empty,disposed=false;

  function messages():readonly Message[]{
    const current=input();
    const text=state.text();
    if(!text&&state.status()!=="complete")return current;
    return Object.freeze([...current,turn("assistant",text)]);
  }
  async function send(content:string){
    if(disposed)throw new Error("Chat disposed");
    if(typeof content!=="string"||!content.trim())throw new AIError("invalid-request","Enter a message");
    // A completion effect may send again before the previous run promise resolves.
    // Snapshot the finished pair synchronously, without subscribing the caller.
    if(untrack(state.status)==="complete")history=untrack(messages);
    const start=Math.max(0,history.length-2*(maxTurns-1));
    const next=Object.freeze([...history.slice(start),turn("user",content)]);
    return batch(()=>{
      input.set(next);
      return state.run({messages:next});
    });
  }
  function clear(){
    if(disposed)return;
    history=empty;
    batch(()=>{state.reset();input.set(empty);});
  }
  function dispose(){
    if(disposed)return;
    batch(()=>{clear();disposed=true;state.dispose();});
  }
  return Object.freeze({
    send,messages,response:state.text,status:state.status,error:state.error,usage:state.usage,
    cancel:state.cancel,clear,dispose
  });
}
