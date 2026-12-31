/** compareAndSet commits atomically and returns false only for a stale snapshot. */
export interface NativeStore {
  read(key:string):string|null;
  compareAndSet(key:string,expected:string|null,next:string|null):boolean;
}
export interface OfflineMutation {
  readonly mutationId:string;
  readonly id:string;
  readonly value:string|null;
  readonly baseRevision:string|null;
  readonly attempt:number;
}
export interface OfflineConflict {
  readonly mutation:OfflineMutation;
  readonly remoteValue:string|null;
  readonly remoteRevision:string|null;
}

type Remote={value:string|null;revision:string|null};
type Row=Remote & {id:string;seq:number};
type Snapshot={
  version:1;serial:number;saved:Row[];queue:Row[];
  attempt:number;leased:boolean;due:number;remote:Remote|null;
};

const maxBytes=256*1024, maxValueBytes=16*1024, leaseMs=30000, maxBackoffMs=60000;
function natural(n:number){return typeof n==="number"&&n>=0&&n<=9007199254740991&&Math.floor(n)===n;}
function validId(id:string){return typeof id==="string"&&/^[A-Za-z0-9._:-]{1,128}$/.test(id);}
function validRevision(r:string|null){return r===null||typeof r==="string"&&/^[\x20-\x7e]{1,128}$/.test(r);}
// Rhino has no TextEncoder. Count the serialized JSON, including escapes.
function bytes(text:string){
  let size=0;
  for(let i=0;i<text.length;i++){
    const c=text.charCodeAt(i);
    if(c<128)size++;
    else if(c<2048)size+=2;
    else if(c>=0xd800&&c<=0xdbff){
      const low=text.charCodeAt(++i);
      if(!(low>=0xdc00&&low<=0xdfff))throw Error("Invalid Unicode");
      size+=4;
    }else if(c>=0xdc00&&c<=0xdfff)throw Error("Invalid Unicode");
    else size+=3;
  }
  return size;
}
function validValue(value:string|null){
  return value===null||typeof value==="string"&&value.length<=maxValueBytes&&bytes(JSON.stringify(value))<=maxValueBytes;
}
function validRemote(r:Remote){return r&&validValue(r.value)&&validRevision(r.revision);}
function decode(raw:string|null):Snapshot{
  if(raw===null)return {version:1,serial:0,saved:[],queue:[],attempt:0,leased:false,due:0,remote:null};
  const invalid=Error("Invalid offline snapshot");
  if(typeof raw!=="string"||raw.length>maxBytes||bytes(raw)>maxBytes)throw invalid;
  let s:Snapshot;
  try{s=JSON.parse(raw);}catch{throw invalid;}
  if(!s||s.version!==1||!natural(s.serial)||!Array.isArray(s.saved)||!Array.isArray(s.queue)||
    !natural(s.attempt)||!natural(s.due)||typeof s.leased!=="boolean"||
    (s.attempt===0&&(s.leased||s.due!==0||s.remote!==null))||
    (s.attempt>0&&(!s.queue.length||s.remote===null&&s.due===0))||
    (s.remote!==null&&(!validRemote(s.remote)||s.leased||s.due!==0)))throw invalid;
  // Only the head may have a newer local edit waiting behind it.
  const ids:Record<string,boolean>=Object.create(null),sequences:Record<string,boolean>=Object.create(null);
  for(const row of s.saved){
    if(!validRemote(row)||!validId(row.id)||row.seq!==0||ids[row.id])throw invalid;
    ids[row.id]=true;
  }
  for(let i=0;i<s.queue.length;i++){
    const row=s.queue[i];
    if(!validRemote(row)||!validId(row.id)||!natural(row.seq)||!row.seq||row.seq>s.serial||sequences[row.seq]||ids[row.id])throw invalid;
    if(i>0)ids[row.id]=true;
    sequences[row.seq]=true;
  }
  return s;
}
function lookup(rows:Row[],id:string){
  for(let i=rows.length-1;i>=0;i--)if(rows[i].id===id)return rows[i];
  return null;
}
function sequence(s:Snapshot){
  if(!natural(++s.serial))throw Error("Offline sequence exhausted");
  return s.serial;
}
function checkClock(now:number){
  if(!natural(now)||!natural(now+maxBackoffMs))throw Error("Invalid offline clock");
}
function reset(s:Snapshot){s.attempt=0;s.due=0;s.leased=false;s.remote=null;}
function complete(s:Snapshot,result:Remote){
  const row=s.queue.shift()!;
  const newer=lookup(s.queue,row.id);
  if(newer)newer.revision=result.revision;
  else if(result.value!==null||result.revision!==null)
    s.saved.push({id:row.id,seq:0,value:result.value,revision:result.revision});
  reset(s);
}

/**
 * A small, synchronous, local-first collection. Scope namespaces to one account.
 * Drive claim() on reconnect and at nextAt(). Send null as a deletion and enforce
 * baseRevision remotely. The server must deduplicate by principal, installation
 * and mutationId before checking revisions. A lost response can cause redelivery.
 */
export function createOfflineCollection(store:NativeStore,namespace:string){
  if(typeof namespace!=="string"||!/^[A-Za-z0-9._-]{1,64}$/.test(namespace))throw Error("Invalid offline namespace");
  const key="rivunex.offline."+namespace;
  function read(){return decode(store.read(key));}
  function update<T>(change:(s:Snapshot)=>T,reserveSpace=false):T{
    for(let i=0;i<8;i++){
      const raw=store.read(key),s=decode(raw),result=change(s);
      if(result===false||result===null)return result;
      const next=JSON.stringify(s);
      // Leave room for a conflict, retry metadata and revisions as the queue drains.
      const reserve=reserveSpace&&s.queue.length?maxValueBytes+1024+256*s.queue.length:0;
      if(bytes(next)+reserve>maxBytes)throw Error("Offline collection capacity exceeded");
      if(store.compareAndSet(key,raw,next)===true)return result;
    }
    throw Error("Offline write contention");
  }
  function edit(id:string,value:string|null){
    if(!validId(id)||!validValue(value))throw Error("Invalid offline edit");
    update(s=>{
      // Coalesce only unsent writes. Never change an attempted payload or its ID.
      const start=s.attempt?1:0;
      let revision:string|null=null;
      for(let i=s.queue.length-1;i>=start;i--)
        if(s.queue[i].id===id)revision=s.queue.splice(i,1)[0].revision;
      for(let i=0;i<s.saved.length;i++)
        if(s.saved[i].id===id){revision=s.saved.splice(i,1)[0].revision;break;}
      s.queue.push({id,seq:sequence(s),value,revision});
    },true);
  }
  function mutation(s:Snapshot):OfflineMutation{
    const row=s.queue[0];
    return Object.freeze({mutationId:namespace+"."+row.seq,id:row.id,value:row.value,baseRevision:row.revision,attempt:s.attempt});
  }
  function finish(sent:OfflineMutation,apply:(s:Snapshot)=>void){
    return update(s=>{
      if(!s.leased||s.attempt!==sent.attempt||mutation(s).mutationId!==sent.mutationId)return false;
      s.leased=false;
      apply(s);
      return true;
    });
  }
  return {
    get(id:string):string|null{
      if(!validId(id))throw Error("Invalid offline id");
      const s=read(),row=lookup(s.queue,id)||lookup(s.saved,id);
      return row?row.value:null;
    },
    ids():string[]{
      const s=read(),ids:string[]=[];
      for(const row of s.saved)if(row.value!==null)ids.push(row.id);
      for(let i=0;i<s.queue.length;i++){
        const row=s.queue[i];
        if(row.value!==null&&(i!==0||lookup(s.queue,row.id)===row))ids.push(row.id);
      }
      return ids;
    },
    put(id:string,value:string):void{
      if(typeof value!=="string")throw Error("Invalid offline value");
      edit(id,value);
    },
    remove(id:string):void{edit(id,null);},
    pending():number{return read().queue.length;},
    nextAt():number|null{
      const s=read();
      return s.queue.length&&!s.remote?s.due:null;
    },
    claim(nowMs=Date.now()):OfflineMutation|null{
      checkClock(nowMs);
      return update(s=>{
        if(!s.queue.length||s.remote||s.due>nowMs)return null;
        if(!natural(++s.attempt))throw Error("Offline attempts exhausted");
        s.leased=true;
        s.due=nowMs+leaseMs;
        return mutation(s);
      });
    },
    ack(sent:OfflineMutation,revision:string|null):boolean{
      if(!validRevision(revision))throw Error("Invalid offline revision");
      return finish(sent,s=>complete(s,{value:s.queue[0].value,revision}));
    },
    fail(sent:OfflineMutation,nowMs=Date.now()):boolean{
      checkClock(nowMs);
      return finish(sent,s=>{
        const delay=1000*Math.pow(2,Math.min(6,s.attempt-1));
        s.due=nowMs+Math.min(maxBackoffMs,delay);
      });
    },
    conflict(sent:OfflineMutation,remoteValue:string|null,remoteRevision:string|null):boolean{
      if(!validValue(remoteValue)||!validRevision(remoteRevision))throw Error("Invalid offline conflict");
      return finish(sent,s=>{s.due=0;s.remote={value:remoteValue,revision:remoteRevision};});
    },
    getConflict():OfflineConflict|null{
      const s=read();
      return s.remote?{mutation:mutation(s),remoteValue:s.remote.value,remoteRevision:s.remote.revision}:null;
    },
    resolve(mutationId:string,choice:"local"|"remote"|{value:string|null}):boolean{
      return update(s=>{
        if(!s.remote||mutation(s).mutationId!==mutationId)return false;
        if(choice==="remote")complete(s,s.remote);
        else{
          const row=s.queue[0];
          if(choice!=="local"){
            if(!choice||!validValue(choice.value))throw Error("Invalid offline resolution");
            row.value=choice.value;
          }
          row.revision=s.remote.revision;
          row.seq=sequence(s);
          reset(s);
        }
        return true;
      },choice!=="local");
    }
  };
}
export type OfflineCollection=ReturnType<typeof createOfflineCollection>;
