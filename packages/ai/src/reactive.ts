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

/** Metadata only, not prompts, tool payloads or model output. */
export type AgentRunProgress=Readonly<{name:string;status:"running"|"complete"|"error"|"cancelled"}>;
export interface AgentRunContext {
  readonly signal:AbortSignal;
  readonly report:(event:AgentRunProgress)=>void;
}
export interface AgentRunStateOptions<T> {
  /** Application-owned transport to an authorized server endpoint. */
  readonly run:(task:string,context:AgentRunContext)=>Promise<unknown>;
  /** Validate and project an application-defined public response. */
  readonly parse:(value:unknown)=>T;
  readonly maxTaskChars?:number;
}
export function createAgentRunState<T>(options:AgentRunStateOptions<T>){
  const {run:transport,parse}=options;
  const maxTask=options.maxTaskChars??16000;
  if(typeof transport!=="function"||typeof parse!=="function"||!Number.isSafeInteger(maxTask)||maxTask<1||maxTask>1000000)throw new Error("Invalid agent state options");
  const status=signal<AIStatus>("idle"),result=signal<T|undefined>(undefined),error=signal<string|undefined>(undefined);
  const progress=signal<readonly AgentRunProgress[]>(Object.freeze([]));
  let current:AbortController|undefined,disposed=false;
  function cancel(){
    const active=current;if(!active)return;
    current=undefined;status.set("cancelled");active.abort();
  }
  function reset(){
    if(disposed)throw new Error("Agent state disposed");
    const active=current;current=undefined;
    batch(()=>{status.set("idle");result.set(undefined);error.set(undefined);progress.set(Object.freeze([]));});
    active?.abort();
  }
  async function run(task:string):Promise<AIOutcome>{
    if(disposed)throw new Error("Agent state disposed");
    if(typeof task!=="string"||!task.trim()||task.length>maxTask)throw new Error("Invalid agent task");
    const previous=current,controller=new AbortController();current=controller;
    batch(()=>{status.set("running");result.set(undefined);error.set(undefined);progress.set(Object.freeze([]));});
    previous?.abort();
    if(current!==controller)return "cancelled";
    function report(event:AgentRunProgress){
      if(current!==controller||controller.signal.aborted)return;
      if(!event||typeof event.name!=="string"||!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(event.name)||!["running","complete","error","cancelled"].includes(event.status))return;
      progress.update(events=>events.length>=128?events:Object.freeze([...events,Object.freeze({name:event.name,status:event.status})]));
    }
    try{
      const raw=await transport(task,Object.freeze({signal:controller.signal,report}));
      if(current!==controller)return "cancelled";
      const value=parse(raw);
      if(current!==controller)return "cancelled";
      current=undefined;
      batch(()=>{result.set(value);status.set("complete");});
      return "complete";
    }catch{
      if(current!==controller)return "cancelled";
      current=undefined;
      batch(()=>{error.set("Agent request failed");status.set("error");});
      return "error";
    }
  }
  return Object.freeze({status:()=>status(),result:()=>result(),error:()=>error(),progress:()=>progress(),run,cancel,reset,dispose(){disposed=true;cancel();}});
}
