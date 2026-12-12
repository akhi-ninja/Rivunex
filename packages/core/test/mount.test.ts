import {test} from "node:test";
import assert from "node:assert/strict";
import {createContext, inject, provide, onMount, instantiate, effect, signal} from "@rivunex/core";

test("mount runs once in the component context without tracking caller reads",()=>{
  const theme=createContext("default"), value=signal(0);
  const log:string[]=[];
  assert.throws(()=>onMount(()=>{}),/setup/);
  const instance=instantiate(()=>{
    provide(theme,"dark");
    onMount(()=>{
      value();
      log.push(inject(theme));
      assert.throws(()=>onMount(()=>{}),/setup/);
      return ()=>log.push("first");
    });
    onMount(()=>()=>log.push("second"));
  },{});
  assert.deepEqual(log,[]);
  let runs=0;
  const stop=effect(()=>{runs++;instance.commitMount();});
  instance.commitMount(); value.set(1); stop();
  assert.equal(runs,1);
  instance.dispose(); instance.dispose();
  assert.deepEqual(log,["dark","second","first"]);
});

test("disposed instances skip queued hooks and release a self-disposing hook",()=>{
  const log:string[]=[];
  const setup=()=>{
    onMount(()=>{current.dispose();return ()=>log.push("cleanup");});
    onMount(()=>{log.push("late");});
  };
  const current=instantiate(setup,{});
  current.commitMount();
  const cancelled=instantiate(setup,{});
  cancelled.dispose(); cancelled.commitMount();
  assert.deepEqual(log,["cleanup"]);
});
