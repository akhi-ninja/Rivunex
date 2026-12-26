import {AIError} from "./client.js";
import {knowledgeTerms} from "./knowledge.server.js";
import {startAITrace,finishAITrace,type AITraceContext} from "./trace.js";

export interface MemoryEntry {
  readonly id:string;
  readonly text:string;
}
export interface MemorySnapshot {
  readonly version:number;
  /** Oldest to newest; a repeated ID moves to the newest position. */
  readonly entries:readonly MemoryEntry[];
}
/** A durable adapter must implement atomic compare-and-swap for each authorized scope. */
export interface MemoryStorage {
  read(scope:string,signal?:AbortSignal):Promise<unknown>;
  compareAndSwap(scope:string,expectedVersion:number,next:MemorySnapshot,signal?:AbortSignal):Promise<boolean>;
}
export interface AgentMemoryOptions {
  readonly storage:MemoryStorage;
  /** Server-owned, authenticated tenant/user/conversation key. Never use a raw request scope. */
  readonly scope:string;
  readonly maxEntries?:number;
  readonly maxEntryChars?:number;
  readonly maxTotalChars?:number;
  readonly maxRetries?:number;
  readonly trace?:AITraceContext;
}
export interface MemoryOperationOptions {
  readonly signal?:AbortSignal;
  readonly trace?:AITraceContext;
}
export interface MemoryRecallOptions extends MemoryOperationOptions {
  readonly limit?:number;
  readonly maxContextChars?:number;
}

const scopePattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const entryPattern=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const HARD_ENTRIES=128,HARD_ENTRY_CHARS=16000,HARD_TOTAL_CHARS=128000;
const invalid=(message:string)=>new AIError("invalid-request",message);
const badSnapshot=()=>new AIError("invalid-response","Invalid memory snapshot");
const empty:MemorySnapshot=Object.freeze({version:0,entries:Object.freeze([])});
function active(signal?:AbortSignal){if(signal?.aborted)throw new AIError("aborted","Memory operation cancelled");}
function bound(value:number,min:number,max:number,label:string){if(!Number.isSafeInteger(value)||value<min||value>max)throw invalid("Invalid "+label);return value;}
function checkedScope(scope:string){if(typeof scope!=="string"||!scopePattern.test(scope))throw invalid("Invalid memory scope");return scope;}
function validId(id:unknown):id is string{return typeof id==="string"&&entryPattern.test(id);}
function data(value:unknown,key:string):unknown{
  if(!value||typeof value!=="object"||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw badSnapshot();
  const prop=Object.getOwnPropertyDescriptor(value,key);
  if(!prop||!("value" in prop))throw badSnapshot();return prop.value;
}
function validateEntry(id:unknown,text:unknown,maxChars:number):MemoryEntry{
  if(!validId(id)||typeof text!=="string"||!text.trim()||text.length>maxChars)throw invalid("Invalid memory entry");
  return Object.freeze({id,text});
}
function snapshot(value:unknown,maxEntries=HARD_ENTRIES,maxEntryChars=HARD_ENTRY_CHARS,maxTotalChars=HARD_TOTAL_CHARS):MemorySnapshot{
  if(value===undefined||value===null)return empty;
  const version=data(value,"version"),raw=data(value,"entries");
  if(typeof version!=="number"||!Number.isSafeInteger(version)||version<0||!Array.isArray(raw)||raw.length>maxEntries||version===0&&raw.length)throw badSnapshot();
  const entries:MemoryEntry[]=[],ids=new Set<string>();
  let size=2;
  for(let i=0;i<raw.length;i++){
    const field=Object.getOwnPropertyDescriptor(raw,String(i));if(!field||!("value" in field))throw badSnapshot();
    let entry:MemoryEntry;
    try{entry=validateEntry(data(field.value,"id"),data(field.value,"text"),maxEntryChars);}catch{throw badSnapshot();}
    if(ids.has(entry.id))throw badSnapshot();ids.add(entry.id);
    size+=JSON.stringify(entry).length+(entries.length?1:0);
    if(size>maxTotalChars)throw badSnapshot();
    entries.push(entry);
  }
  return Object.freeze({version,entries:Object.freeze(entries)});
}

/** Bounded process-local reference adapter, not durable persistence. */
export function createInMemoryMemoryStorage(options:{maxScopes?:number}={}):MemoryStorage{
  const maxScopes=bound(options.maxScopes??128,1,1024,"memory scope capacity");
  const records=new Map<string,MemorySnapshot>();
  return Object.freeze({
    async read(scope:string,signal?:AbortSignal){active(signal);return records.get(checkedScope(scope));},
    async compareAndSwap(scope:string,expectedVersion:number,next:MemorySnapshot,signal?:AbortSignal){
      active(signal);checkedScope(scope);
      if(!Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion===Number.MAX_SAFE_INTEGER)throw invalid("Invalid memory version");
      const checked=snapshot(next);
      if(checked.version!==expectedVersion+1)throw invalid("Invalid next memory version");
      const previous=records.get(scope);
      if((previous?.version??0)!==expectedVersion)return false;
      if(!previous&&records.size===maxScopes)throw new AIError("limit","Memory storage scope capacity exceeded");
      records.set(scope,checked);return true;
    }
  });
}

/** Explicitly managed, scope-bound memory with bounded optimistic-concurrency retries. */
export function createAgentMemory(options:AgentMemoryOptions){
  const {storage,trace}=options,scope=checkedScope(options.scope);
  if(typeof storage?.read!=="function"||typeof storage?.compareAndSwap!=="function")throw invalid("Invalid memory storage");
  const maxEntries=bound(options.maxEntries??32,1,HARD_ENTRIES,"memory entry capacity");
  const maxEntryChars=bound(options.maxEntryChars??2000,1,HARD_ENTRY_CHARS,"memory entry size");
  const maxTotalChars=bound(options.maxTotalChars??16000,256,HARD_TOTAL_CHARS,"memory total size");
  const maxRetries=bound(options.maxRetries??4,0,8,"memory retry limit");
  async function read(signal?:AbortSignal){
    active(signal);
    let raw:unknown;
    try{raw=await storage.read(scope,signal);}catch(error){active(signal);if(error instanceof AIError)throw error;throw new AIError("provider-error","Memory storage read failed");}
    active(signal);
    return snapshot(raw,maxEntries,maxEntryChars,maxTotalChars);
  }
  async function operation<T>(name:string,options:MemoryOperationOptions,action:()=>Promise<T>,count:(result:T)=>number):Promise<T>{
    const span=startAITrace(options.trace??trace,"memory",name);
    try{const result=await action();finishAITrace(span,"complete",{items:count(result)});return result;}
    catch(error){finishAITrace(span,options.signal?.aborted||error instanceof AIError&&error.code==="aborted"?"cancelled":"error");throw error;}
  }
  async function mutate(transform:(previous:readonly MemoryEntry[])=>readonly MemoryEntry[],signal?:AbortSignal):Promise<MemorySnapshot>{
    for(let attempt=0;attempt<=maxRetries;attempt++){
      const previous=await read(signal);
      if(previous.version===Number.MAX_SAFE_INTEGER)throw new AIError("limit","Memory version limit exceeded");
      const next=snapshot({version:previous.version+1,entries:transform(previous.entries)},maxEntries,maxEntryChars,maxTotalChars);
      active(signal);
      let saved:unknown;
      try{saved=await storage.compareAndSwap(scope,previous.version,next,signal);}
      catch(error){active(signal);if(error instanceof AIError)throw error;throw new AIError("provider-error","Memory storage write failed");}
      // A successful durable write cannot be undone by cancellation.
      if(saved===true)return next;
      active(signal);if(saved!==false)throw badSnapshot();
    }
    throw new AIError("limit","Memory write conflict; retry limit exceeded");
  }
  function remember(id:string,text:string,operationOptions:MemoryOperationOptions={}):Promise<MemorySnapshot>{
    return operation("remember",operationOptions,async()=>{
      const entry=validateEntry(id,text,maxEntryChars),entrySize=JSON.stringify([entry]).length;
      if(entrySize>maxTotalChars)throw new AIError("limit","Memory entry exceeds total size limit");
      return mutate(previous=>{
        const entries=[...previous.filter(item=>item.id!==id),entry];
        while(entries.length>maxEntries||JSON.stringify(entries).length>maxTotalChars)entries.shift();
        return entries;
      },operationOptions.signal);
    },result=>result.entries.length);
  }
  function forget(id:string,operationOptions:MemoryOperationOptions={}):Promise<MemorySnapshot>{
    return operation("forget",operationOptions,async()=>{
      if(!validId(id))throw invalid("Invalid memory entry ID");
      return mutate(previous=>previous.filter(entry=>entry.id!==id),operationOptions.signal);
    },result=>result.entries.length);
  }
  function clear(operationOptions:MemoryOperationOptions={}):Promise<MemorySnapshot>{
    // Keep the monotonically increasing version (prevents stale CAS after clearing).
    return operation("clear",operationOptions,()=>mutate(()=>[],operationOptions.signal),result=>result.entries.length);
  }
  function list(operationOptions:MemoryOperationOptions={}):Promise<MemorySnapshot>{
    return operation("load",operationOptions,()=>read(operationOptions.signal),result=>result.entries.length);
  }
  function recall(query:string,operationOptions:MemoryRecallOptions={}):Promise<readonly MemoryEntry[]>{
    return operation("recall",operationOptions,async()=>{
      if(typeof query!=="string"||!query.trim()||query.length>4096)throw invalid("Invalid memory query");
      const limit=bound(operationOptions.limit??5,1,20,"memory recall limit");
      const max=bound(operationOptions.maxContextChars??8000,256,64000,"memory recall size");
      const terms=new Set(knowledgeTerms(query).slice(0,128));
      const {entries}=await read(operationOptions.signal);
      const ranked=entries.map((entry,index)=>{
        const words=new Set(knowledgeTerms(entry.text));
        let score=0;for(const term of terms)if(words.has(term))score++;
        return {entry,index,score};
      }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score||b.index-a.index);
      const results:MemoryEntry[]=[];let chars=2;
      for(const {entry} of ranked){
        if(results.length===limit)break;
        const size=JSON.stringify(entry).length+(results.length?1:0);
        if(chars+size<=max){results.push(entry);chars+=size;}
      }
      active(operationOptions.signal);
      return Object.freeze(results);
    },result=>result.length);
  }
  return Object.freeze({remember,forget,clear,list,recall});
}
export type AgentMemory=ReturnType<typeof createAgentMemory>;
