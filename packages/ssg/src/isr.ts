import {generateStaticSite,normalizeStaticPath,type StaticPage,type StaticOptions} from "./index.js";

/** A public, request-independent page snapshot. Never cache personalized or authenticated HTML. */
export interface CachedPage {
  readonly html:string;
  readonly generatedAt:number;
  readonly tags:readonly string[];
}
export interface PageCache {
  get(key:string):Promise<CachedPage|undefined>;
  set(key:string,value:CachedPage):Promise<void>;
  delete(key:string):Promise<void>;
  keys():Promise<readonly string[]>;
}
export function createMemoryPageCache(maxEntries=256):PageCache {
  if(!Number.isInteger(maxEntries)||maxEntries<1)throw new RangeError("Invalid cache capacity");
  const map=new Map<string,CachedPage>();
  return {
    async get(key){const value=map.get(key);if(value){map.delete(key);map.set(key,value);}return value;},
    async set(key,value){map.delete(key);map.set(key,Object.freeze({...value,tags:Object.freeze([...value.tags])}));while(map.size>maxEntries)map.delete(map.keys().next().value!);},
    async delete(key){map.delete(key);},
    async keys(){return [...map.keys()];}
  };
}
export interface RegenerationPage extends StaticPage {
  /** Seconds until stale. */
  readonly revalidate:number;
  readonly tags?:readonly string[];
}
export interface RegenerationOptions {
  readonly site:Omit<StaticOptions,"pages"|"concurrency">;
  readonly pages:readonly RegenerationPage[];
  readonly cache?:PageCache;
  /** Isolate deployments when sharing a storage adapter. */
  readonly namespace?:string;
  readonly now?:()=>number;
  /** Host must keep the supplied task alive if responding before completion. */
  readonly waitUntil?:(task:Promise<void>)=>void;
  readonly onError?:(error:unknown,path:string)=>void;
}
export interface RegenerationResult {
  readonly html:string;
  readonly generatedAt:number;
  readonly status:"miss"|"fresh"|"stale"|"regenerated";
}
export function createRegenerator(options:RegenerationOptions){
  const origin=new URL(options.site.origin);
  if(!["http:","https:"].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash)throw new Error("Expected site origin");
  const namespace=options.namespace??"default";
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(namespace))throw new Error("Invalid cache namespace");
  const prefix=origin.origin+"|"+namespace+"|";
  const cache=options.cache??createMemoryPageCache(),now=options.now??Date.now;
  const pages=new Map<string,RegenerationPage>();
  const tags=new Map<string,Set<string>>();
  for(const page of options.pages){
    const path=normalizeStaticPath(page.path);
    if(pages.has(path))throw new Error("Duplicate regeneration path: "+path);
    if(!Number.isFinite(page.revalidate)||page.revalidate<0||page.revalidate>Number.MAX_SAFE_INTEGER/1000)throw new RangeError("Invalid revalidate interval");
    const list=Object.freeze([...new Set(page.tags??[])]);
    for(const tag of list){
      if(!/^[A-Za-z0-9_.:-]{1,128}$/.test(tag))throw new Error("Invalid cache tag");
      let paths=tags.get(tag);if(!paths){paths=new Set();tags.set(tag,paths);}paths.add(path);
    }
    pages.set(path,Object.freeze({...page,path,tags:list}));
  }
  const running=new Map<string,Promise<CachedPage>>();
  const revisions=new Map<string,number>();
  // Serialize writes and invalidation per key so a late render cannot repopulate invalidated content.
  const locks=new Map<string,Promise<void>>();
  function locked<T>(path:string,fn:()=>Promise<T>):Promise<T>{
    const previous=locks.get(path)??Promise.resolve();
    const task=previous.then(fn);
    const tail=task.then(()=>{},()=>{});locks.set(path,tail);
    void tail.then(()=>{if(locks.get(path)===tail)locks.delete(path);});
    return task;
  }
  function pathFor(input:string):string {
    const path=normalizeStaticPath(input);
    if(!pages.has(path))throw new Error("Unknown regeneration path: "+path);
    return path;
  }
  function render(path:string):Promise<CachedPage>{
    const existing=running.get(path);if(existing)return existing;
    const revision=revisions.get(path)??0,page=pages.get(path)!;
    const task=(async()=>{
      const result=await generateStaticSite({...options.site,pages:[page]});
      const value=Object.freeze({html:result.files[0].content,generatedAt:now(),tags:Object.freeze([...(page.tags??[])])});
      await locked(path,async()=>{if((revisions.get(path)??0)===revision)await cache.set(prefix+path,value);});
      return value;
    })();
    running.set(path,task);
    void task.then(()=>{if(running.get(path)===task)running.delete(path);},()=>{if(running.get(path)===task)running.delete(path);});
    return task;
  }
  const result=(value:CachedPage,status:RegenerationResult["status"]):RegenerationResult=>Object.freeze({html:value.html,generatedAt:value.generatedAt,status});
  function report(error:unknown,path:string){try{options.onError?.(error,path);}catch{/* Reporting cannot fail a stale response. */}}
  async function invalidate(input:string):Promise<void>{
    const path=pathFor(input);revisions.set(path,(revisions.get(path)??0)+1);running.delete(path);
    await locked(path,()=>cache.delete(prefix+path));
  }
  return {
    async get(input:string):Promise<RegenerationResult>{
      const path=pathFor(input);
      const cached=await locked(path,()=>cache.get(prefix+path));
      if(!cached)return result(await render(path),"miss");
      if(now()-cached.generatedAt<pages.get(path)!.revalidate*1000)return result(cached,"fresh");
      const task=render(path);
      if(!options.waitUntil){
        // Without a host lifetime hook, do not promise background regeneration.
        try{return result(await task,"regenerated");}catch(error){report(error,path);return result(cached,"stale");}
      }
      const completion=task.then(()=>{},error=>report(error,path));
      try{options.waitUntil(completion);}catch(error){report(error,path);await completion;}
      return result(cached,"stale");
    },
    async regenerate(input:string):Promise<RegenerationResult>{
      const path=pathFor(input);return result(await render(path),"regenerated");
    },
    invalidate,
    async invalidateTag(tag:string):Promise<number>{
      const paths=[...(tags.get(tag)??[])];await Promise.all(paths.map(invalidate));return paths.length;
    },
    async clear():Promise<void>{await Promise.all([...pages.keys()].map(invalidate));}
  };
}
