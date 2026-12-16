import {signal,batch} from "@rivunex/core";
import {AIError,type AIClient,type GenerateOptions,type Usage} from "./client.js";
export type AIStatus="idle"|"running"|"complete"|"error"|"cancelled";
export type AIOutcome="complete"|"error"|"cancelled";
/** Client-safe reactive controller. Use a server-backed transport, never provider credentials. */
export function createAIState(client:AIClient){
  const status=signal<AIStatus>("idle"),text=signal(""),usage=signal<Usage|undefined>(undefined),error=signal<string|undefined>(undefined);
  let current:AbortController|undefined,disposed=false;
  function cancel(){const active=current;current=undefined;if(active){active.abort();status.set("cancelled");}}
  function reset(){
    if(disposed)throw new Error("AI state disposed");
    batch(()=>{cancel();status.set("idle");text.set("");usage.set(undefined);error.set(undefined);});
  }
  async function runWithResult(input:Omit<GenerateOptions,"signal">):Promise<AIOutcome>{
    if(disposed)throw new Error("AI state disposed");
    cancel();const controller=new AbortController();current=controller;
    batch(()=>{status.set("running");text.set("");usage.set(undefined);error.set(undefined);});
    try{
      for await(const event of client.stream({...input,signal:controller.signal})){
        if(current!==controller)return "cancelled";
        if(event.type==="delta")text.update(value=>value+event.text);
        else usage.set(event.usage);
      }
    }catch(cause){
      if(current!==controller)return "cancelled";
      current=undefined;
      const result=controller.signal.aborted?"cancelled":"error";
      batch(()=>{error.set(cause instanceof AIError?cause.message:"AI request failed");status.set(result);});
      return result;
    }
    if(current!==controller)return "cancelled";
    current=undefined;
    status.set("complete");
    return "complete";
  }
  async function run(input:Omit<GenerateOptions,"signal">):Promise<void>{await runWithResult(input);}
  return Object.freeze({status:()=>status(),text:()=>text(),usage:()=>usage(),error:()=>error(),run,runWithResult,cancel,reset,dispose(){disposed=true;cancel();}});
}
