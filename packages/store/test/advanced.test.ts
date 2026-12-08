import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, transaction, createHistory, optimisticUpdate, createStoreRegistry, persistStoreAsync } from "../src/index.ts";
test("transaction commits once and aborts on exception", () => {
  const s = createStore(() => 0); let calls = 0;
  s.subscribe(() => calls++);
  transaction(s,d => { d.setState(1); d.setState(n => n+2); assert.equal(s.getState(),0); });
  assert.equal(s.getState(),3); assert.equal(calls,1);
  assert.throws(() => transaction(s,d => { d.setState(8); throw Error("abort"); }), /abort/);
  assert.equal(s.getState(),3); assert.equal(calls,1);
});
test("async transaction rejected", () => {
  const s = createStore(() => 0);
  assert.throws(() => transaction(s,async d => { d.setState(1); }), /synchronous/);
  assert.equal(s.getState(),0);
});
test("history is bounded and clears redo after new updates", () => {
  const s = createStore(() => 0), h = createHistory(s,2);
  s.setState(1); s.setState(2); s.setState(3);
  assert.equal(h.undo(),true); assert.equal(s.getState(),2);
  h.undo(); assert.equal(s.getState(),1); assert.equal(h.canUndo(),false);
  h.redo(); assert.equal(s.getState(),2);
  s.setState(9); assert.equal(h.canRedo(),false); h.dispose(); assert.equal(h.undo(),false);
});
test("optimistic failure restores unchanged state", async () => {
  const s = createStore(() => 0);
  const r = await optimisticUpdate(s,1,async () => { throw Error("failed"); });
  assert.equal(r.ok,false); if (!r.ok) assert.equal(r.rolledBack,true);
  assert.equal(s.getState(),0);
});
test("optimistic failure does not overwrite intervening state", async () => {
  const s = createStore(() => 0);
  const r = await optimisticUpdate(s,1,async () => { s.setState(2); throw Error("failed"); });
  assert.equal(r.ok,false); if (!r.ok) assert.equal(r.conflict,true);
  assert.equal(s.getState(),2);
});
test("registry validates all before restoring and keeps instances isolated", () => {
  const a = createStore(() => 0), b = createStore(() => 1);
  const registry = createStoreRegistry(); registry.register("a",a); registry.register("b",b);
  const number = (v: unknown) => { if (typeof v !== "number") throw Error("invalid"); return v; };
  assert.throws(() => registry.restore({a:4,b:"bad"},{a:number,b:number}), /invalid/);
  assert.equal(a.getState(),0);
  registry.restore({a:4,b:5},{a:number,b:number});
  assert.deepEqual(registry.snapshot(),{a:4,b:5});
  registry.dispose(); assert.equal(a.getState(),4);
});
test("async persistence hydrates and serializes writes", async () => {
  const s = createStore(() => 0); const written: number[] = [];
  const p = persistStoreAsync(s,{key:"n",version:1,storage:{
    async getItem(){return '{"version":1,"data":3}';},
    async setItem(_k,v){await Promise.resolve();written.push(JSON.parse(v).data);}
  },decode(v){if(typeof v!=="number")throw Error("invalid");return v;},onError(e){throw e;}});
  await p.ready; assert.equal(s.getState(),3);
  s.setState(4); s.setState(5); await p.flush(); assert.deepEqual(written,[4,5]);
  p.dispose(); s.setState(6); await p.flush(); assert.deepEqual(written,[4,5]);
});
test("async hydration cannot overwrite a local update", async () => {
  const s = createStore(() => 0);
  let resolve!: (v: string) => void;
  const p = persistStoreAsync(s,{key:"n",version:1,storage:{
    getItem:()=>new Promise<string>(r=>{resolve=r;}),async setItem(){}
  },decode:v=>Number(v),onError(e){throw e;}});
  s.setState(9); resolve('{"version":1,"data":3}'); await p.flush();
  assert.equal(s.getState(),9); p.dispose();
});
