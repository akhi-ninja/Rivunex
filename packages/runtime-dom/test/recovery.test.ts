import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {onDispose, onMount, signal} from "@rivunex/core";
import {child, element, errorBoundary, fragment, mount, Suspense, text, when,
  type RuntimeDiagnostic} from "@rivunex/runtime-dom";

const root = () => new JSDOM("<main></main>").window.document.querySelector("main")!;
const tick = () => new Promise<void>(done => setImmediate(done));

test("retry replaces only the failed subtree and invalidates older callbacks",()=>{
  const parent=root(), events:RuntimeDiagnostic[]=[], retries:(()=>void)[]=[];
  let mounts=0, released=0;
  const panel=errorBoundary(child(()=>{
    mounts++;
    onMount(()=>{if(mounts<3)throw Error("private input");});
    return text("ready");
  },{}),(_,retry)=>child(()=>{
    retries.push(retry);
    onDispose(()=>released++);
    return element("button",{events:{click:retry}},[text("Retry")]);
  },{}),{onDiagnostic:event=>{events.push(event);}});
  const stop=mount(parent,()=>fragment([text("left"),panel,element("input"),text("right")]),{});
  const input=parent.querySelector("input")!;
  input.value="unsaved";
  const button=parent.querySelector("button")!;
  button.click();
  assert.equal(released,1);
  button.click();
  retries[0]();
  assert.equal(mounts,2);
  assert.equal(parent.textContent,"leftRetryright");
  retries[1]();
  retries[1]();
  assert.equal(released,2);
  assert.equal(mounts,3);
  assert.equal(parent.textContent,"leftreadyright");
  assert.equal(parent.querySelector("input"),input);
  assert.equal(input.value,"unsaved");
  assert.deepEqual(events,[1,2].map(attempt=>({boundary:"mount",phase:"content",attempt})));
  stop();
  assert.equal(parent.childNodes.length,0);
});

test("retry is inert after branch removal and each new mount starts fresh",()=>{
  const parent=root(), visible=signal(true), retries:(()=>void)[]=[];
  const panel=errorBoundary(()=>{throw Error("failure");},(_,retry)=>{
    retries.push(retry);
    return text("failed");
  });
  const stop=mount(parent,()=>when(visible,panel),{});
  visible.set(false);
  retries[0]();
  assert.equal(parent.textContent,"");
  visible.set(true);
  retries[0]();
  assert.equal(retries.length,2);
  stop();
  retries[1]();
  assert.equal(parent.childNodes.length,0);
});

test("reporter failures and fallback cleanup errors cannot prevent recovery",async()=>{
  const parent=root(), phases:string[]=[];
  let attempts=0, again!:()=>void;
  const stop=mount(parent,()=>errorBoundary(child(()=>{
    if(++attempts===1)throw Error("offline");
    return text("ok");
  },{}),(_,retry)=>{
    again=retry;
    onDispose(()=>{throw Error("cleanup");});
    return text("failed");
  },{onDiagnostic:event=>{
    phases.push(event.phase);
    if(event.phase==="content")throw Error("sync");
    return Promise.reject(Error("async"));
  }}),{});
  again();
  await tick();
  assert.equal(parent.textContent,"ok");
  assert.deepEqual(phases,["content","cleanup"]);
  stop();
});

test("a fallback failure after retry displays safe text and cleans partial output",()=>{
  const parent=root(), phases:string[]=[];
  let again:(()=>void)|undefined;
  const stop=mount(parent,()=>errorBoundary(()=>{throw Error("private");},(_,retry)=>{
    if(again)return fragment([text("partial"),()=>{throw Error("sensitive");}]);
    again=retry;
    return text("retry");
  },{onDiagnostic:e=>{phases.push(e.phase);}}),{});
  assert.ok(again);
  again();
  assert.equal(parent.textContent,"Unable to display content");
  assert.deepEqual(phases,["content","content","fallback"]);
  stop();
});

test("async diagnostics distinguish loading, ready and fallback failures",async()=>{
  const parent=root(), events:RuntimeDiagnostic[]=[];
  let again!:()=>void, count=0;
  const stop=mount(parent,()=>Suspense({
    load:async()=>{if(++count===1)throw Error("private");return "data";},
    ready:()=>{throw Error("render");},
    error:(_,retry)=>{
      if(count===2)throw Error("fallback");
      again=retry;
      return text("retry");
    },
    onDiagnostic:event=>{events.push(event);}
  }),{});
  await tick();
  again();
  await tick();
  assert.deepEqual(events,[
    {boundary:"async",phase:"load",attempt:1},
    {boundary:"async",phase:"ready",attempt:2},
    {boundary:"async",phase:"fallback",attempt:2}
  ]);
  assert.equal(parent.textContent,"Unable to load content");
  stop();
});

test("cancelled async work cannot report a stale failure",async()=>{
  const parent=root(), events:RuntimeDiagnostic[]=[];
  let reject!:(error:unknown)=>void;
  const stop=mount(parent,()=>Suspense<string>({
    load:()=>new Promise((_,fail)=>{reject=fail;}),
    ready:value=>text(value),
    onDiagnostic:event=>{events.push(event);}
  }),{});
  stop();
  reject(Error("late"));
  await tick();
  assert.deepEqual(events,[]);
});

test("a broken pending view is removed and the request still completes",async()=>{
  const parent=root(), events:RuntimeDiagnostic[]=[];
  let clicks=0,loads=0;
  let button!:Element;
  const stop=mount(parent,()=>fragment([text("shell "),Suspense({
    pending:fragment([
      element("button",{events:{click:()=>clicks++},ref:node=>{if(node)button=node;}}),
      ()=>{throw Error("private pending details");}
    ]),
    load:async()=>{loads++;return "done";},
    ready:text,
    onDiagnostic:event=>{events.push(event);}
  })]),{});
  assert.equal(parent.textContent,"shell Loading…");
  assert.equal(button.isConnected,false);
  (button as HTMLButtonElement).click();
  assert.equal(clicks,0);
  await tick();
  assert.equal(loads,1);
  assert.equal(parent.textContent,"shell done");
  assert.deepEqual(events,[{boundary:"async",phase:"fallback",attempt:1}]);
  stop();assert.equal(parent.childNodes.length,0);
});

test("cleanup errors do not discard a ready result or block a reload",async()=>{
  const parent=root(), key=signal("one"), events:RuntimeDiagnostic[]=[];
  const stop=mount(parent,()=>Suspense({
    pending:child(()=>{onDispose(()=>{throw Error("pending cleanup");});return text("wait");},{}),
    load:async()=>key(),
    ready:value=>{
      if(value==="one")onDispose(()=>{throw Error("ready cleanup");});
      return text(value);
    },
    onDiagnostic:event=>{events.push(event);}
  }),{});
  await tick();
  assert.equal(parent.textContent,"one");
  key.set("two");
  await tick();
  assert.equal(parent.textContent,"two");
  assert.deepEqual(events.map(e=>[e.phase,e.attempt]),[["cleanup",1],["cleanup",2],["cleanup",2]]);
  stop();
});

test("a cleanup-triggered reload cannot mount a superseded result",async()=>{
  const parent=root(), key=signal("first"), rendered:string[]=[];
  const stop=mount(parent,()=>Suspense({
    pending:child(()=>{onDispose(()=>key.set("second"));return text("wait");},{}),
    load:async()=>key(),
    ready:value=>{rendered.push(value);return text(value);}
  }),{});
  await tick();
  assert.deepEqual(rendered,["second"]);
  assert.equal(parent.textContent,"second");
  stop();
});

test("a failed ready view preserves its original error when teardown also fails",async()=>{
  const parent=root(), failure=Error("render"), events:RuntimeDiagnostic[]=[];
  let received:unknown;
  const stop=mount(parent,()=>Suspense({
    load:async()=>1,
    ready:()=>{onDispose(()=>{throw Error("cleanup");});throw failure;},
    error:error=>{received=error;return text("unavailable");},
    onDiagnostic:event=>{events.push(event);}
  }),{});
  await tick();
  assert.equal(received,failure);
  assert.equal(parent.textContent,"unavailable");
  assert.deepEqual(events.map(e=>e.phase),["cleanup","ready"]);
  stop();
});
