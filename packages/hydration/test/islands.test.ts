import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { signal } from "@rivunex/core";
import { registerIsland, element, text } from "@rivunex/hydration";
import { renderIsland, element as se, text as st } from "@rivunex/runtime-server";
const markup=(id:string)=>renderIsland(id,()=>se("button",{attrs:{type:"button"}},[st(0)]),{});
const setup=()=>{const n=signal(0);return element("button",{attrs:{type:"button"},events:{click:()=>n.update(v=>v+1)}},[text(n)]);};
const page=()=>new JSDOM("<h1>Static</h1>"+markup("a")+markup("b")).window.document;
test("manual independent islands preserve static content and node identity",async()=>{
  const doc=page(),a=doc.querySelector('[data-rivunex-island="a"]')!,b=doc.querySelector('[data-rivunex-island="b"]')!;
  const button=a.querySelector("button")!,heading=doc.querySelector("h1");
  let loads=0;
  const first=registerIsland(a,{strategy:"manual",props:{},load:async()=>{loads++;return setup;}});
  const second=registerIsland(b,{strategy:"manual",props:{},load:async()=>setup});
  assert.equal(first.status,"pending");assert.equal(loads,0);
  await Promise.all([first.activate(),first.activate()]);assert.equal(loads,1);
  button.click();assert.equal(button.textContent,"1");assert.equal(a.querySelector("button"),button);
  assert.equal(second.status,"pending");assert.equal(b.textContent,"0");assert.equal(doc.querySelector("h1"),heading);
  first.dispose();second.dispose();button.click();assert.equal(button.textContent,"1");
});
test("interaction starts loading once without replay",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!;
  const button=root.querySelector("button")!;let loads=0;
  const island=registerIsland(root,{strategy:"interaction",props:{},load:async()=>{loads++;return setup;}});
  button.click();await island.activate();assert.equal(loads,1);assert.equal(button.textContent,"0");
  button.click();assert.equal(button.textContent,"1");island.dispose();
});
test("disposing pending load prevents late attachment",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!;
  let resolve!:(value:typeof setup)=>void;
  const island=registerIsland(root,{strategy:"manual",props:{},load:()=>new Promise<typeof setup>(r=>{resolve=r;})});
  const task=island.activate();await Promise.resolve();island.dispose();resolve(setup);await task;
  root.querySelector("button")!.click();assert.equal(root.textContent,"0");assert.equal(island.status,"disposed");
});
test("failed island preserves server content and reports error",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!;let errors=0;
  const island=registerIsland(root,{strategy:"manual",props:{},load:async()=>{throw Error("load failed");},onError:()=>errors++});
  await assert.rejects(island.activate(),/load failed/);assert.equal(island.status,"failed");assert.equal(errors,1);assert.equal(root.textContent,"0");island.dispose();
});
test("overlapping island roots rejected",()=>{
  const root=page().querySelector("[data-rivunex-island]")!;
  const island=registerIsland(root,{strategy:"manual",props:{},load:async()=>setup});
  assert.throws(()=>registerIsland(root.querySelector("button")!,{strategy:"manual",props:{},load:async()=>setup}),/Overlapping/);
  island.dispose();
});
test("visible fallback and immediate activation",async()=>{
  const doc=page(),roots=doc.querySelectorAll("[data-rivunex-island]");
  const a=registerIsland(roots[0],{strategy:"visible",props:{},load:async()=>setup});
  const b=registerIsland(roots[1],{strategy:"immediate",props:{},load:async()=>setup});
  await Promise.resolve();await Promise.all([a.activate(),b.activate()]);
  assert.equal(a.status,"hydrated");assert.equal(b.status,"hydrated");a.dispose();b.dispose();
});
test("invalid island IDs cannot inject HTML",()=>{
  assert.throws(()=>markup('bad"><script>'),/Invalid island/);
});

test("interaction replay catches clicks during loading and delivers them once",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!,button=root.querySelector("button")!;
  const island=registerIsland(root,{strategy:"interaction",replayClicks:true,load:async()=>setup,props:{}});
  button.dispatchEvent(new button.ownerDocument.defaultView!.Event("pointerdown",{bubbles:true}));
  button.click();button.click();
  await island.activate();assert.equal(button.textContent,"2");
  button.click();assert.equal(button.textContent,"3");island.dispose();
});

test("activation by click replays only on the original enabled button",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!,button=root.querySelector("button")!;
  const island=registerIsland(root,{strategy:"interaction",replayClicks:true,load:async()=>setup,props:{}});
  button.click();await island.activate();assert.equal(button.textContent,"1");island.dispose();
});

test("disposal drops pending clicks and ignores load completion",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!,button=root.querySelector("button")!;
  const island=registerIsland(root,{strategy:"interaction",replayClicks:true,load:async()=>setup,props:{}});
  button.click();const task=island.activate();island.dispose();await task;
  assert.equal(button.textContent,"0");assert.equal(island.status,"disposed");
});

test("a replaced button never receives a queued action",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!,button=root.querySelector("button")!;
  button.textContent="old";
  const island=registerIsland(root,{strategy:"interaction",replayClicks:true,hydration:{mismatch:"remount"},load:async()=>setup,props:{}});
  button.click();await island.activate();
  assert.notEqual(root.querySelector("button"),button);assert.equal(root.textContent,"0");island.dispose();
});

test("replay skips modified clicks and submit buttons and bounds queued clicks",async()=>{
  const root=page().querySelector("[data-rivunex-island]")!,button=root.querySelector("button")!;
  const island=registerIsland(root,{strategy:"interaction",replayClicks:true,load:async()=>setup,props:{}});
  const click=(ctrlKey=false)=>button.dispatchEvent(new button.ownerDocument.defaultView!.MouseEvent("click",{bubbles:true,cancelable:true,ctrlKey}));
  assert.equal(click(true),true);
  button.type="submit";assert.equal(click(),true);button.type="button";
  for(let i=0;i<20;i++)assert.equal(click(),false);
  await island.activate();assert.equal(button.textContent,"16");
  island.dispose();
});
