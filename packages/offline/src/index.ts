import {signal} from "@rivunex/core";
export interface OfflineStorage {
  getItem(key:string):Promise<string|null>;
  setItem(key:string,value:string):Promise<void>;
  removeItem(key:string):Promise<void>;
}
export function memoryStorage():OfflineStorage{
  const values=new Map<string,string>();
  return {async getItem(key){return values.get(key)??null;},async setItem(key,value){values.set(key,value);},async removeItem(key){values.delete(key);}};
}
export interface Mutation {readonly id:string;readonly operation:string;readonly payload:unknown;readonly attempts:number;readonly conflict?:boolean;}
export type SendResult={readonly status:"applied"}|{readonly status:"retry"}|{readonly status:"conflict"};
export type SyncStatus="idle"|"syncing"|"offline"|"retry"|"conflict"|"error";
export interface QueueOptions {
  readonly storage:OfflineStorage;
  readonly key:string;
  readonly send:(mutation:Mutation,signal?:AbortSignal)=>Promise<SendResult>;
  readonly online?:()=>boolean;
  readonly maxEntries?:number;
  readonly maxChars?:number;
  readonly maxAttempts?:number;
}
const name=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
function positive(n:number,max:number){if(!Number.isSafeInteger(n)||n<1||n>max)throw Error("Invalid offline queue limit");return n;}
function freezeJSON(value:unknown):unknown{
  if(value!==null&&typeof value==="object"){for(const child of Object.values(value))freezeJSON(child);Object.freeze(value);}
  return value;
}
function mutation(value:unknown):Mutation{
  if(!value||typeof value!=="object")throw Error("Invalid persisted mutation");
  const v=value as Record<string,unknown>;
  if(typeof v.id!=="string"||!name.test(v.id)||typeof v.operation!=="string"||!name.test(v.operation)||!Number.isSafeInteger(v.attempts)||(v.attempts as number)<0||!Object.hasOwn(v,"payload")||(v.conflict!==undefined&&typeof v.conflict!=="boolean"))throw Error("Invalid persisted mutation");
  return Object.freeze({id:v.id,operation:v.operation,payload:freezeJSON(v.payload),attempts:v.attempts as number,conflict:v.conflict===true});
}
/** Single-owner durable FIFO queue. Server must deduplicate stable mutation IDs. */
export async function createOfflineQueue(options:QueueOptions){
  const {storage,key,send}=options;
  if(!name.test(key))throw Error("Invalid queue key");
  const maxEntries=positive(options.maxEntries??256,10000),maxChars=positive(options.maxChars??1000000,10000000),maxAttempts=positive(options.maxAttempts??5,1000);
  const raw=await storage.getItem(key);
  let initial:Mutation[]=[];
  if(raw!==null){
    if(raw.length>maxChars)throw Error("Persisted queue limit exceeded");
    const envelope=JSON.parse(raw);
    if(!envelope||envelope.version!==1||!Array.isArray(envelope.items)||envelope.items.length>maxEntries)throw Error("Invalid queue envelope");
    initial=envelope.items.map(mutation);
    if(new Set(initial.map(m=>m.id)).size!==initial.length)throw Error("Duplicate mutation ID");
  }
  const items=signal<readonly Mutation[]>(Object.freeze(initial)),status=signal<SyncStatus>("idle");
  let chain:Promise<unknown>=Promise.resolve(),disposed=false,controller:AbortController|undefined;
  function serial<T>(fn:()=>Promise<T>):Promise<T>{
    const result=chain.then(()=>{if(disposed)throw Error("Offline queue disposed");return fn();});
    chain=result.catch(()=>{});return result;
  }
  async function commit(next:readonly Mutation[]){
    if(next.length>maxEntries)throw Error("Offline queue capacity exceeded");
    const encoded=JSON.stringify({version:1,items:next});
    if(encoded.length>maxChars)throw Error("Offline queue size exceeded");
    await storage.setItem(key,encoded);
    items.set(Object.freeze([...next]));
  }
  function enqueue(input:{id:string;operation:string;payload:unknown}):Promise<void>{
    // Snapshot synchronously, before queued async work. Payloads are JSON data only.
    let next:Mutation;
    try{
      const encoded=JSON.stringify({id:input.id,operation:input.operation,payload:input.payload,attempts:0});
      if(encoded.length>maxChars)throw Error("Mutation too large");
      next=mutation(JSON.parse(encoded));
    }catch(error){return Promise.reject(error);}
    return serial(async()=>{
      if(items().some(m=>m.id===next.id))throw Error("Duplicate mutation ID");
      await commit([...items(),next]);
    });
  }
  function sync(signal?:AbortSignal):Promise<SyncStatus>{
    return serial(async()=>{
      const abort=new AbortController();controller=abort;
      const cancel=()=>abort.abort();
      signal?.addEventListener("abort",cancel,{once:true});
      if(signal?.aborted)abort.abort();
      try{
        if(abort.signal.aborted){status.set("idle");return "idle";}
        status.set("syncing");
        while(items().length){
          if(abort.signal.aborted){status.set("idle");return "idle";}
          if(options.online?.()===false){status.set("offline");return "offline";}
          const head=items()[0];
          if(head.conflict){status.set("conflict");return "conflict";}
          if(head.attempts>=maxAttempts){status.set("retry");return "retry";}
          // Persist attempts before delivery; failures cannot silently erase work.
          const attempt=Object.freeze({...head,attempts:head.attempts+1});
          await commit([attempt,...items().slice(1)]);
          if(abort.signal.aborted){status.set("idle");return "idle";}
          let result:SendResult;
          try{result=await send(attempt,abort.signal);}
          catch{status.set(abort.signal.aborted?"idle":"retry");return status();}
          if(abort.signal.aborted){status.set("idle");return "idle";}
          if(result?.status==="applied"){await commit(items().slice(1));continue;}
          if(result?.status==="conflict"){await commit([Object.freeze({...attempt,conflict:true}),...items().slice(1)]);status.set("conflict");return "conflict";}
          if(result?.status==="retry"){status.set("retry");return "retry";}
          throw Error("Invalid synchronization response");
        }
        status.set("idle");return "idle";
      }catch(error){status.set("error");throw error;}
      finally{signal?.removeEventListener("abort",cancel);if(controller===abort)controller=undefined;}
    });
  }
  /** Explicit recovery only; never silently discard conflicting changes. */
  function resolveHead(id:string,action:"discard"|"retry",replacement?:{id:string;operation:string;payload:unknown}):Promise<void>{
    return serial(async()=>{
      const head=items()[0];if(!head||head.id!==id)throw Error("Mutation is not queue head");
      if(action!=="discard"&&action!=="retry")throw Error("Invalid resolution");
      if(action==="discard"&&replacement!==undefined)throw Error("Discard cannot replace a mutation");
      let next:readonly Mutation[];
      if(action==="discard")next=items().slice(1);
      else if(replacement){
        if(replacement.id===id||items().some(m=>m.id===replacement.id))throw Error("Replacement requires a fresh mutation ID");
        const encoded=JSON.stringify({id:replacement.id,operation:replacement.operation,payload:replacement.payload,attempts:0});if(encoded.length>maxChars)throw Error("Mutation too large");
        next=[mutation(JSON.parse(encoded)),...items().slice(1)];
      }else next=[Object.freeze({...head,attempts:0,conflict:false}),...items().slice(1)];
      await commit(next);status.set("idle");
    });
  }
  return Object.freeze({items:()=>items(),status:()=>status(),enqueue,sync,resolveHead,
    cancel(){controller?.abort();},dispose(){disposed=true;controller?.abort();}});
}
