import { test } from "node:test";
import assert from "node:assert/strict";
import { batch, computed, createScope, effect, onCleanup, signal, watch } from "@rivunex/reactivity";

test("a downstream effect already waiting in the round runs once with the latest value", () => {
  const a=signal(0), b=signal(0), seen:number[]=[];
  const writer=effect(()=>{ b.set(a()*2); });
  const reader=effect(()=>{ seen.push(a()+b()); });
  for(let i=1;i<=1000;i++) a.set(i);
  writer();reader();
  assert.equal(seen.length,1001);
  assert.equal(seen.at(-1),3000);
});

test("a job invalidated after its turn still runs in the next round", () => {
  const a=signal(0), b=signal(0), seen:number[]=[];
  const reader=effect(()=>{seen.push(a()+b());});
  const writer=effect(()=>{b.set(a()*2);});
  a.set(1);reader();writer();
  assert.deepEqual(seen,[0,1,3]);
});

test("failed nested computations recover on a later dependency update",()=>{
  const input=signal(1), seen:number[]=[];
  const parsed=computed(()=>{const n=input();if(n<0)throw Error("invalid input");return n;});
  const doubled=computed(()=>parsed()*2);
  const stop=effect(()=>{seen.push(doubled());});
  assert.throws(()=>input.set(-1),/invalid input/);
  assert.throws(()=>input.set(-2),/invalid input/);
  input.set(3);
  assert.deepEqual(seen,[2,6]);
  stop();doubled.dispose();parsed.dispose();
});

test("explicit reads retry a failed computed value without a signal write",()=>{
  let tries=0;
  const value=computed(()=>{if(!tries++)throw Error("retry");return 42;});
  assert.throws(value,/retry/);
  assert.equal(value(),42);assert.equal(value(),42);assert.equal(tries,2);
  value.dispose();
});

test("batch preserves callback and flush failures and remains usable",()=>{
  const n=signal(0), body=Error("body"), job=Error("job");
  let seen=0;
  const stop=effect(()=>{seen=n();if(seen===1)throw job;});
  assert.throws(()=>batch(()=>{n.set(1);throw body;}),error=>{
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors,[body,job]);return true;
  });
  n.set(2);stop();assert.equal(seen,2);
});

test("watch releases cleanup returned after stopping inside the callback",()=>{
  const n=signal(0), log:number[]=[];
  const stop=watch(n,value=>{stop();return ()=>log.push(value);});
  n.set(1);n.set(2);assert.deepEqual(log,[1]);
  stop();assert.deepEqual(log,[1]);
});

test("an immediate watcher may dispose its owner during registration",()=>{
  const scope=createScope(), input=signal(0);
  let cleaned=0;
  scope.run(()=>watch(input,()=>{scope.dispose();return ()=>{cleaned++;};},{immediate:true}));
  input.set(1);assert.equal(cleaned,1);
});

test("a watcher stopped during its previous cleanup skips the next callback",()=>{
  const n=signal(0), seen:number[]=[];
  const stop=watch(n,value=>{seen.push(value);return ()=>stop();});
  n.set(1);n.set(2);n.set(3);assert.deepEqual(seen,[1]);
});

test("scope disposal retains cleanup failures when another effect fails during flush",()=>{
  const scope=createScope(), n=signal(0);
  const stop=effect(()=>{if(n())throw Error("flush");});
  scope.run(()=>onCleanup(()=>{n.set(1);throw Error("teardown");}));
  assert.throws(()=>scope.dispose(),error=>{
    assert.ok(error instanceof AggregateError);
    assert.match(error.errors[0].errors[0].message,/teardown/);
    assert.match(error.errors[1].message,/flush/);return true;
  });
  stop();
});

test("child and returned cleanup both run once even when both throw",()=>{
  const n=signal(0), log:string[]=[];
  const stop=effect(()=>{
    n();
    onCleanup(()=>{log.push("child");throw Error("nested");});
    return ()=>{log.push("returned");throw Error("returned");};
  });
  assert.throws(()=>n.set(1),error=>{
    assert.ok(error instanceof AggregateError);
    assert.match(error.errors[0].errors[0].message,/nested/);
    assert.match(error.errors[1].message,/returned/);return true;
  });
  stop();n.set(2);
  assert.deepEqual(log,["child","returned"]);
});

test("a disposed queued job cannot run or resubscribe",()=>{
  const n=signal(0);
  let runs=0;
  const stop=effect(()=>{n();runs++;});
  batch(()=>{n.set(1);stop();n.set(2);});
  assert.equal(runs,1);
});

test("repeated watcher creation leaves no callbacks observing later updates",()=>{
  const n=signal(0);
  let runs=0,cleaned=0;
  for(let i=1;i<=5000;i++){
    const scope=createScope();
    scope.run(()=>watch(n,()=>{runs++;return ()=>{cleaned++;};}));
    n.set(i);scope.dispose();
  }
  n.set(-1);assert.equal(runs,5000);assert.equal(cleaned,5000);
});

test("alternating nested and plain runs isolate cleanup ownership",()=>{
  const tick=signal(0), source=signal(0), log:string[]=[];
  const stop=effect(()=>{
    const i=tick();
    if(i%2)return;
    onCleanup(()=>log.push("first "+i));
    const nested=createScope();
    nested.run(()=>effect(()=>{
      log.push("read "+i+"/"+source());
      return ()=>{log.push("nested "+i);};
    }));
    onCleanup(()=>log.push("last "+i));
    return ()=>{log.push("returned "+i);};
  });
  tick.set(1);
  source.set(1);
  tick.set(2);
  stop();stop();
  source.set(2);
  assert.deepEqual(log,[
    "read 0/0","last 0","nested 0","first 0","returned 0",
    "read 2/1","last 2","nested 2","first 2","returned 2"
  ]);
});

test("self-disposal releases nested work and rejects later cleanup registration",()=>{
  const active=signal(false), log:string[]=[];
  const stop=effect(()=>{
    if(!active())return;
    onCleanup(()=>log.push("nested"));
    stop();
    assert.throws(()=>onCleanup(()=>log.push("late")),/disposed/);
    return ()=>{log.push("returned");};
  });
  active.set(true);
  active.set(false);
  assert.deepEqual(log,["nested","returned"]);
});

test("an earlier subscriber can replace a pending subscriber during a flush",()=>{
  const source=signal(0), log:number[]=[];
  const siblings=createScope();
  let remove:()=>void=()=>{};
  const stop=effect(()=>{
    const value=source();
    if(value===1){
      remove();
      remove=siblings.run(()=>effect(()=>{log.push(source()*10);}));
    }
  });
  remove=effect(()=>{log.push(source());});
  source.set(1);
  source.set(2);
  stop();siblings.dispose();
  assert.deepEqual(log,[0,10,20]);
});
