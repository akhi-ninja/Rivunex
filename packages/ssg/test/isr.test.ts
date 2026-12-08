import {test} from "node:test";
import assert from "node:assert/strict";
import {text} from "@rivunex/runtime-server";
import {createRegenerator,createMemoryPageCache} from "@rivunex/ssg/isr";
const site={origin:"https://example.test"};
test("miss, fresh and synchronous regeneration",async()=>{
  let now=0,count=0;
  const engine=createRegenerator({site,now:()=>now,pages:[{path:"/",revalidate:5,render:()=>text(++count)}]});
  assert.equal((await engine.get("/")).status,"miss");
  now=4999;assert.equal((await engine.get("/")).status,"fresh");
  now=5000;const next=await engine.get("/");assert.equal(next.status,"regenerated");assert.match(next.html,/>2<\/div>/);
});
test("concurrent misses share a single render",async()=>{
  let count=0;
  const engine=createRegenerator({site,pages:[{path:"/",revalidate:5,render:async()=>{count++;await Promise.resolve();return text(count);}}]});
  const values=await Promise.all(Array.from({length:8},()=>engine.get("/")));assert.equal(count,1);assert.ok(values.every(v=>v.html===values[0].html));
});
test("stale while revalidate uses host lifetime hook",async()=>{
  let now=0,count=0;const tasks:Promise<void>[]=[];
  const engine=createRegenerator({site,now:()=>now,waitUntil:t=>tasks.push(t),pages:[{path:"/",revalidate:1,render:()=>text(++count)}]});
  await engine.get("/");now=1000;const old=await engine.get("/");assert.equal(old.status,"stale");assert.match(old.html,/>1<\/div>/);
  await Promise.all(tasks);assert.match((await engine.get("/")).html,/>2<\/div>/);
});
test("failed regeneration retains stale HTML",async()=>{
  let now=0,fail=false,errors=0;
  const engine=createRegenerator({site,now:()=>now,onError:()=>{errors++;},pages:[{path:"/",revalidate:1,render:()=>{if(fail)throw Error("failure");return text("old");}}]});
  await engine.get("/");now=1000;fail=true;
  const stale=await engine.get("/");assert.equal(stale.status,"stale");assert.match(stale.html,/old/);assert.equal(errors,1);
  await assert.rejects(engine.regenerate("/"),/generation failed/);
});
test("tag invalidation and namespace isolation",async()=>{
  const cache=createMemoryPageCache();let count=0;
  const pages=[{path:"/a",tags:["catalog"],revalidate:60,render:()=>text(++count)},{path:"/b",tags:["catalog"],revalidate:60,render:()=>text(++count)},{path:"/c",revalidate:60,render:()=>text(++count)}];
  const a=createRegenerator({site,pages,cache,namespace:"a"}),b=createRegenerator({site,pages,cache,namespace:"b"});
  await Promise.all([a.get("/a"),a.get("/b"),a.get("/c"),b.get("/a")]);
  assert.equal(await a.invalidateTag("catalog"),2);
  assert.equal((await a.get("/a")).status,"miss");assert.equal((await a.get("/c")).status,"fresh");assert.equal((await b.get("/a")).status,"fresh");
});
test("invalidated in-flight render cannot repopulate cache",async()=>{
  let resolve!:()=>void,started!:()=>void,count=0;
  const ready=new Promise<void>(r=>{started=r;});
  const engine=createRegenerator({site,pages:[{path:"/",revalidate:60,render:async()=>{const n=++count;if(n===1){started();await new Promise<void>(r=>{resolve=r;});}return text(n);}}]});
  const first=engine.get("/");await ready;await engine.invalidate("/");
  const second=await engine.get("/");resolve();await first;
  assert.match(second.html,/>2<\/div>/);assert.equal((await engine.get("/")).html,second.html);
});
test("bounded cache evicts least recently used entry",async()=>{
  const cache=createMemoryPageCache(2),value={html:"x",generatedAt:0,tags:[]};
  await cache.set("a",value);await cache.set("b",value);await cache.get("a");await cache.set("c",value);
  assert.equal(await cache.get("b"),undefined);assert.deepEqual(await cache.keys(),["a","c"]);
});
test("rejects invalid configuration and non-enumerated paths",async()=>{
  assert.throws(()=>createRegenerator({site,pages:[{path:"/",revalidate:-1,render:()=>text("x")}]}));
  const engine=createRegenerator({site,pages:[{path:"/",revalidate:1,render:()=>text("x")}]});
  await assert.rejects(engine.get("/private"),/Unknown/);
  await assert.rejects(engine.get("/?secret=1"),/Invalid/);
});
