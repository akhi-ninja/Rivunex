import type {OfflineStorage} from "./index.js";
/** Dedicated database with one string key/value store. No cross-tab queue locking. */
export async function indexedDBStorage(factory:IDBFactory,name:string):Promise<OfflineStorage&{close():void}>{
  if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(name))throw Error("Invalid database name");
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=factory.open(name,1);let abandoned=false;
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("values"))request.result.createObjectStore("values");};
    request.onerror=()=>reject(request.error??Error("IndexedDB open failed"));
    request.onblocked=()=>{abandoned=true;reject(Error("IndexedDB open blocked"));};
    request.onsuccess=()=>{if(abandoned)request.result.close();else resolve(request.result);};
  });
  db.onversionchange=()=>db.close();
  function run<T>(mode:IDBTransactionMode,operation:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("values",mode);
      const req=operation(tx.objectStore("values"));
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error??req.error??Error("IndexedDB transaction aborted"));
      tx.onerror=()=>{/* abort event supplies final outcome */};
    });
  }
  return {async getItem(key){const result=await run("readonly",s=>s.get(key));if(result===undefined)return null;if(typeof result!=="string")throw Error("Invalid stored value");return result;},async setItem(key,value){await run("readwrite",s=>s.put(value,key));},async removeItem(key){await run("readwrite",s=>s.delete(key));},close(){db.close();}};
}
