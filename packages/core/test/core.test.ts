import { test } from "node:test";
import assert from "node:assert/strict";
import { component, instantiate, createComponentOwner, createContext, provide, inject, onDispose, signal, effect } from "../src/index.ts";
test("component setup runs once with owned reactive effects",()=>{
  const count=signal(0); let setups=0; const seen:number[]=[];
  const Counter=component((p:{factor:number})=>{
    setups++; effect(()=>{seen.push(count()*p.factor);}); return count;
  });
  const instance=instantiate(Counter,{factor:2});
  count.set(3); instance.dispose(); count.set(4);
  assert.equal(setups,1); assert.deepEqual(seen,[0,6]);
});
test("context inherits and shadows without leaking across roots",()=>{
  const theme=createContext("light");
  const root=createComponentOwner(), other=createComponentOwner();
  root.run(()=>provide(theme,"dark"));
  const child=createComponentOwner(root);
  assert.equal(child.run(()=>inject(theme)),"dark");
  child.run(()=>provide(theme,"blue"));
  assert.equal(root.run(()=>inject(theme)),"dark");
  assert.equal(other.run(()=>inject(theme)),"light");
  root.dispose(); assert.equal(child.active,false); other.dispose();
});
test("required context and undefined values",()=>{
  const context=createContext<string|undefined>();
  assert.throws(()=>inject(context),/Missing/);
  const root=createComponentOwner();
  root.run(()=>{provide(context,undefined); assert.equal(inject(context),undefined);});
  root.dispose();
});
test("failed setup cleans resources and restores context",()=>{
  let cleaned=0;
  assert.throws(()=>instantiate(()=>{onDispose(()=>{cleaned++;});throw Error("setup failed");},{}),/setup failed/);
  assert.equal(cleaned,1);
  assert.throws(()=>onDispose(()=>{}),/active/);
});
test("setup reads do not subscribe calling effects",()=>{
  const n=signal(0); let runs=0;
  const stop=effect(()=>{runs++;instantiate(()=>n(),{});});
  n.set(1); stop(); assert.equal(runs,1);
});
