import {mkdir,readFile,rename,rm,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {randomUUID} from "node:crypto";

// Local single-process example. Production multi-process adapters must use a
// database transaction / atomic conditional update, not this process-local lock.
const locks=new Map();
const pattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
export async function createFileMemoryStorage(directory){
  const root=resolve(directory);
  await mkdir(root,{recursive:true,mode:0o700});
  function path(scope){if(typeof scope!=="string"||!pattern.test(scope))throw Error("Invalid scope");return join(root,scope+".json");}
  async function read(scope,signal){
    signal?.throwIfAborted();
    try{
      const bytes=await readFile(path(scope),{signal});
      if(bytes.length>512000)throw Error("Memory file too large");
      return JSON.parse(bytes.toString("utf8"));
    }catch(error){if(error?.code==="ENOENT")return undefined;throw error;}
  }
  async function compareAndSwap(scope,expectedVersion,next,signal){
    const file=path(scope),previous=locks.get(file)??Promise.resolve();
    let unlock;const gate=new Promise(resolve=>{unlock=resolve;}),tail=previous.then(()=>gate);
    locks.set(file,tail);
    await previous;
    let temporary;
    try{
      signal?.throwIfAborted();
      const current=await read(scope,signal);
      if((current?.version??0)!==expectedVersion)return false;
      if(next.version!==expectedVersion+1)throw Error("Invalid next version");
      const json=JSON.stringify(next);
      if(Buffer.byteLength(json)>512000)throw Error("Memory file too large");
      temporary=file+"."+randomUUID()+".tmp";
      await writeFile(temporary,json,{mode:0o600,flag:"wx",signal});
      signal?.throwIfAborted();
      await rename(temporary,file);temporary=undefined;
      return true;
    }finally{
      try{if(temporary)await rm(temporary,{force:true});}
      finally{unlock();if(locks.get(file)===tail)locks.delete(file);}
    }
  }
  return Object.freeze({read,compareAndSwap});
}
