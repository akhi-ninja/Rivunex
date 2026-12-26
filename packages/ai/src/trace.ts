import {batch,signal} from "@rivunex/core";

export type AITraceKind="model"|"route"|"workflow"|"node"|"agent"|"step"|"tool"|"retrieval"|"memory"|"rag"|"guardrail"|"evaluation";
export type AITraceOutcome="complete"|"error"|"cancelled"|"unavailable"|"denied";
export interface AITraceMetrics {
  readonly inputTokens?:number;
  readonly outputTokens?:number;
  readonly reportedTokens?:number;
  readonly steps?:number;
  readonly toolCalls?:number;
  readonly items?:number;
}
export interface AITraceContext {
  /** Names must be static, application-owned identifiers, never request text. */
  start(kind:AITraceKind,name:string):AITraceSpan;
}
export interface AITraceSpan extends AITraceContext {
  finish(outcome:AITraceOutcome,metrics?:AITraceMetrics):void;
}
export interface AITraceEntry {
  readonly id:number;
  readonly parentId?:number;
  readonly kind:AITraceKind;
  readonly name:string;
  readonly status:"running"|AITraceOutcome;
  /** Relative to store creation; no wall-clock timestamp or request identity. */
  readonly startedMs:number;
  readonly durationMs?:number;
  readonly metrics?:AITraceMetrics;
}
export interface AITraceSummary {
  readonly retained:number;
  readonly dropped:number;
  readonly running:number;
  readonly completed:number;
  readonly failed:number;
  readonly cancelled:number;
  readonly modelCalls:number;
  readonly routeAttempts:number;
  readonly unavailableAttempts:number;
  readonly toolCalls:number;
  /** Includes only model spans; avoids double-counting route and agent totals. */
  readonly reportedInputTokens:number;
  readonly reportedOutputTokens:number;
  readonly modelCallsWithUsage:number;
  readonly meanModelDurationMs?:number;
}
const kinds:readonly AITraceKind[]=["model","route","workflow","node","agent","step","tool","retrieval","memory","rag","guardrail","evaluation"];
const outcomes:readonly AITraceOutcome[]=["complete","error","cancelled","unavailable","denied"];
const names=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const metricNames=["inputTokens","outputTokens","reportedTokens","steps","toolCalls","items"] as const;
const noop:AITraceSpan=Object.freeze({start:()=>noop,finish:()=>{}});
/** Explicit instrumentation must never interfere with application execution. */
export function startAITrace(context:AITraceContext|undefined,kind:AITraceKind,name:string):AITraceSpan|undefined{
  try{return context?.start(kind,name);}catch{return undefined;}
}
export function finishAITrace(span:AITraceSpan|undefined,outcome:AITraceOutcome,metrics?:AITraceMetrics):void{
  try{void Promise.resolve(span?.finish(outcome,metrics)).catch(()=>{});}catch{/* Diagnostics are not execution policy. */}
}
function safeMetrics(metrics?:AITraceMetrics):AITraceMetrics|undefined{
  if(!metrics||typeof metrics!=="object")return;
  const copy:Record<string,number>={};
  for(const key of metricNames){
    // Only known own data properties, never arbitrary metadata or accessors.
    const prop=Object.getOwnPropertyDescriptor(metrics,key);
    const value=prop&&"value" in prop?prop.value:undefined;
    if(typeof value==="number"&&Number.isSafeInteger(value)&&value>=0)copy[key]=value;
  }
  return Object.keys(copy).length?Object.freeze(copy):undefined;
}
function sum(a:number,b:number){return Math.min(Number.MAX_SAFE_INTEGER,a+b);}

/** Bounded in-memory, reactive metadata. No persistence, automatic logging, or transport. */
export function createAITraceStore(options:{capacity?:number}={}){
  const capacity=options.capacity??256;
  if(!Number.isSafeInteger(capacity)||capacity<1||capacity>2048)throw new Error("Invalid AI trace capacity");
  const entries=signal<readonly AITraceEntry[]>(Object.freeze([])),dropped=signal(0);
  let seq=0,generation=0;
  const origin=performance.now();
  const elapsed=()=>Math.max(0,performance.now()-origin);
  function open(kind:AITraceKind,name:string,parentId?:number,epoch=generation):AITraceSpan{
    if(epoch!==generation||!kinds.includes(kind)||typeof name!=="string"||!names.test(name))return noop;
    const id=++seq,startedMs=elapsed();
    const entry=Object.freeze({id,parentId,kind,name,status:"running" as const,startedMs});
    batch(()=>entries.update(previous=>{
      if(previous.length===capacity){dropped.update(value=>sum(value,1));return Object.freeze([...previous.slice(1),entry]);}
      return Object.freeze([...previous,entry]);
    }));
    let ended=false;
    return Object.freeze({
      start:(childKind:AITraceKind,childName:string)=>ended?noop:open(childKind,childName,id,epoch),
      finish(outcome:AITraceOutcome,metrics?:AITraceMetrics){
        if(ended||epoch!==generation||!outcomes.includes(outcome))return;
        ended=true;
        const durationMs=Math.max(0,elapsed()-startedMs);
        const result:AITraceEntry=Object.freeze({...entry,status:outcome,durationMs,metrics:safeMetrics(metrics)});
        entries.update(previous=>{
          const i=previous.findIndex(item=>item.id===id);
          if(i===-1)return previous; // Evicted/cleared spans cannot reappear.
          const copy=[...previous];copy[i]=result;return Object.freeze(copy);
        });
      }
    });
  }
  function summary():AITraceSummary{
    const list=entries();
    let running=0,completed=0,failed=0,cancelled=0,modelCalls=0,routeAttempts=0,unavailableAttempts=0,toolCalls=0,reportedInputTokens=0,reportedOutputTokens=0,modelCallsWithUsage=0,durationTotal=0,durationCount=0;
    for(const span of list){
      if(span.status==="running")running++;
      else if(span.status==="complete")completed++;
      else if(span.status==="cancelled")cancelled++;
      else failed++;
      if(span.kind==="route"){routeAttempts++;if(span.status==="unavailable")unavailableAttempts++;}
      if(span.kind==="tool")toolCalls++;
      if(span.kind==="model"){
        modelCalls++;
        if(span.durationMs!==undefined){durationTotal+=span.durationMs;durationCount++;}
        const {inputTokens,outputTokens}=span.metrics??{};
        if(inputTokens!==undefined||outputTokens!==undefined)modelCallsWithUsage++;
        reportedInputTokens=sum(reportedInputTokens,inputTokens??0);
        reportedOutputTokens=sum(reportedOutputTokens,outputTokens??0);
      }
    }
    return Object.freeze({retained:list.length,dropped:dropped(),running,completed,failed,cancelled,modelCalls,routeAttempts,unavailableAttempts,toolCalls,reportedInputTokens,reportedOutputTokens,modelCallsWithUsage,meanModelDurationMs:durationCount?durationTotal/durationCount:undefined});
  }
  function clear(){generation++;batch(()=>{entries.set(Object.freeze([]));dropped.set(0);});}
  return Object.freeze({start:(kind:AITraceKind,name:string)=>open(kind,name),entries:()=>entries(),summary,clear});
}
