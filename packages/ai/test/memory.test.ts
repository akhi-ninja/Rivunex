import {test} from "node:test";
import assert from "node:assert/strict";
import {createAITraceStore} from "@rivunex/ai";
import {createAgentMemory,createInMemoryMemoryStorage,type MemoryStorage} from "@rivunex/ai/server";

test("scoped memory persists across controller instances, with explicit writes, forget and clear",async()=>{
  const storage=createInMemoryMemoryStorage(),trace=createAITraceStore();
  const first=createAgentMemory({storage,scope:"tenant_A_user_1",trace});
  const second=createAgentMemory({storage,scope:"tenant_A_user_2"});
  await first.remember("pref","Use weekly sales reports.");
  await second.remember("pref","Use daily shipping reports.");
  const reopened=createAgentMemory({storage,scope:"tenant_A_user_1"});
  assert.deepEqual((await reopened.list()).entries,[{id:"pref",text:"Use weekly sales reports."}]);
  assert.deepEqual((await second.recall("weekly sales")),[]);
  assert.equal((await reopened.recall("weekly sales"))[0].id,"pref");
  const saved=await reopened.remember("pref","Use monthly sales reports.");
  assert.equal(saved.entries.length,1);assert.equal(saved.version,2);
  await reopened.forget("pref");const cleared=await reopened.clear();assert.equal(cleared.version,4);assert.deepEqual(cleared.entries,[]);
  assert.equal((await second.list()).entries.length,1);
  assert.doesNotMatch(JSON.stringify(trace.entries()),/tenant_A|weekly sales|pref/);
  assert.equal(trace.entries()[0].kind,"memory");assert.equal(trace.entries()[0].metrics?.items,1);
});

test("bounded memory evicts oldest entries and ranks relevant recent records",async()=>{
  const memory=createAgentMemory({storage:createInMemoryMemoryStorage(),scope:"demo",maxEntries:2,maxTotalChars:256,maxEntryChars:128});
  await memory.remember("a","old sales");
  await memory.remember("b","new sales");
  await memory.remember("c","latest sales");
  assert.deepEqual((await memory.list()).entries.map(e=>e.id),["b","c"]);
  assert.deepEqual((await memory.recall("sales")).map(e=>e.id),["c","b"]);
  await memory.remember("b","updated sales");
  assert.deepEqual((await memory.recall("sales")).map(e=>e.id),["b","c"]);
  const long='"'.repeat(128);
  await assert.rejects(memory.remember("large",long),/total size/);
  assert.equal((await memory.list()).entries.length,2);
  assert.ok(Object.isFrozen((await memory.list()).entries));
});

test("optimistic CAS retries prevent lost writes between controllers",async()=>{
  const storage=createInMemoryMemoryStorage();
  const a=createAgentMemory({storage,scope:"same"}),b=createAgentMemory({storage,scope:"same"});
  await Promise.all([a.remember("a","alpha"),b.remember("b","beta")]);
  const result=await a.list();assert.equal(result.version,2);assert.equal(result.entries.length,2);
  let attempts=0;
  const conflicting:MemoryStorage={async read(){return undefined;},async compareAndSwap(){attempts++;return false;}};
  await assert.rejects(createAgentMemory({storage:conflicting,scope:"demo",maxRetries:2}).remember("a","alpha"),/conflict/);
  assert.equal(attempts,3);
});

test("malformed stored memory, invalid scopes and oversized snapshots fail closed",async()=>{
  const valid=()=>true;
  assert.throws(()=>createAgentMemory({storage:createInMemoryMemoryStorage(),scope:"../other"}),/scope/);
  for(const raw of [
    {version:0,entries:[{id:"x",text:"bad"}]},
    {version:1,entries:[{id:"x",text:"one"},{id:"x",text:"two"}]},
    {version:1,entries:[{id:"x",text:"a".repeat(3000)}]},
    {version:-1,entries:[]}
  ]){
    const storage:MemoryStorage={async read(){return raw;},async compareAndSwap(){return valid();}};
    await assert.rejects(createAgentMemory({storage,scope:"demo"}).list(),/Invalid memory snapshot/);
  }
  const bad:MemoryStorage={async read(){throw Error("private credential");},async compareAndSwap(){return true;}};
  await assert.rejects(createAgentMemory({storage:bad,scope:"demo"}).list(),e=>e instanceof Error&&!e.message.includes("private credential"));
});

test("cancelled read does not perform compare-and-swap; capacity is bounded",async()=>{
  let resolve!:(v:unknown)=>void,writes=0;
  const waiting=new Promise<unknown>(r=>{resolve=r;});
  const trace=createAITraceStore(),controller=new AbortController();
  const storage:MemoryStorage={async read(){return waiting;},async compareAndSwap(){writes++;return true;}};
  const promise=createAgentMemory({storage,scope:"demo",trace}).remember("a","alpha",{signal:controller.signal});
  controller.abort();resolve(undefined);
  await assert.rejects(promise,/cancelled/);assert.equal(writes,0);assert.equal(trace.entries()[0].status,"cancelled");
  const limited=createInMemoryMemoryStorage({maxScopes:1});
  await createAgentMemory({storage:limited,scope:"first"}).remember("a","alpha");
  await assert.rejects(createAgentMemory({storage:limited,scope:"second"}).remember("a","beta"),/scope capacity/);
});
