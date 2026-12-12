import {test} from "node:test";
import assert from "node:assert/strict";
import {createScope,effect,signal} from "@rivunex/reactivity";

test("an effect that disposes its owner still runs the cleanup it returns",()=>{
  const scope=createScope();
  let cleanups=0;
  scope.run(()=>effect(()=>{
    scope.dispose();
    return ()=>{cleanups++;};
  }));
  scope.dispose();
  assert.equal(cleanups,1);
});

test("self-disposal on update frees both runs and removes subscriptions",()=>{
  const value=signal(0), log:number[]=[];
  const stop=effect(()=>{
    const n=value();
    if (n) stop();
    return ()=>{log.push(n);};
  });
  value.set(1); value.set(2); stop();
  assert.deepEqual(log,[0,1]);
});
