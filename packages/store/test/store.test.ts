import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, defineStore, persistStore } from "../src/index.ts";
import { effect } from "@rivunex/reactivity";

test("immutable snapshot identity and unsubscribe", () => {
  const store = createStore(() => ({ count: 0 }));
  const initial = store.getState();
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.setState(s => ({ count: s.count + 1 }));
  assert.equal(initial.count, 0);
  assert.equal(store.getState().count, 1);
  store.setState(s => s); assert.equal(calls, 1);
  stop(); store.reset(); assert.equal(calls, 1);
  assert.equal(store.getState().count, 0);
});
test("selector subscriptions filter unchanged state", () => {
  const store = createStore(() => ({ count: 0, name: "a" }));
  const values: number[][] = [];
  const stop = store.subscribeSelector(s => s.count, (v,p) => values.push([v,p]));
  store.setState(s => ({ ...s, name: "b" }));
  store.setState(s => ({ ...s, count: 2 }));
  assert.deepEqual(values, [[2,0]]); stop();
});
test("reactive selectors interoperate with effects", () => {
  const store = createStore(() => ({ count: 1 }));
  const double = store.select(s => s.count * 2);
  const values: number[] = [];
  const stop = effect(() => { values.push(double()); });
  store.setState({ count: 3 });
  assert.deepEqual(values, [2,6]);
  stop(); store.destroy(); assert.throws(double, /disposed/);
});
test("typed actions and isolated instances", () => {
  const create = defineStore(() => ({ count: 0 }), s => ({
    increment(by: number) { s.setState(p => ({ count: p.count + by })); }
  }));
  const requestA = create(), requestB = create();
  requestA.actions.increment(3);
  assert.equal(requestA.getState().count, 3);
  assert.equal(requestB.getState().count, 0);
  requestA.destroy(); requestB.destroy();
});
test("middleware transforms updates", () => {
  const store = createStore(() => ({ n: 0 }), {
    middleware: [({next}) => ({ n: Math.max(0, next.n) })]
  });
  store.setState({ n: -2 }); assert.equal(store.getState().n,0);
});
test("listener failures do not block other listeners", () => {
  const store = createStore(() => 0);
  let seen = 0;
  store.subscribe(() => { throw new Error("bad listener"); });
  store.subscribe(() => { seen = store.getState(); });
  assert.throws(() => store.setState(3), /listener errors/);
  assert.equal(seen,3);
});
test("persistence uses validated versioned data and can detach", () => {
  const values = new Map<string,string>();
  values.set("counter", JSON.stringify({version:1,data:{count:2}}));
  const store = createStore(() => ({ count: 0 }));
  const stop = persistStore(store, {
    key: "counter", version: 2,
    storage: { getItem: k => values.get(k) ?? null, setItem: (k,v) => { values.set(k,v); } },
    decode(data, version) {
      assert.equal(version,1);
      if (typeof data !== "object" || data === null || !("count" in data) || typeof data.count !== "number") throw new Error("invalid");
      return { count: data.count };
    }
  });
  assert.equal(store.getState().count,2);
  store.setState({count:4});
  assert.deepEqual(JSON.parse(values.get("counter")!),{version:2,data:{count:4}});
  stop(); store.setState({count:5});
  assert.equal(JSON.parse(values.get("counter")!).data.count,4);
});
test("invalid persistence fails closed without changing initial state", () => {
  const store = createStore(() => 1); let errors = 0;
  const stop = persistStore(store,{key:"x",version:1,storage:{getItem:()=>"{",setItem:()=>{}},decode:()=>2,onError:()=>{errors++;}});
  assert.equal(store.getState(),1); assert.equal(errors,1); stop();
});
test("destroy is idempotent and prevents later access", () => {
  const store = createStore(() => 0);
  store.destroy(); store.destroy();
  assert.throws(() => store.getState(), /destroyed/);
  assert.throws(() => store.setState(1), /destroyed/);
});
test("subscriptions can be removed independently", () => {
  const store = createStore(() => 0); let calls = 0;
  const listener = () => calls++;
  const a = store.subscribe(listener), b = store.subscribe(listener);
  a(); store.setState(1); assert.equal(calls,1); b();
});
