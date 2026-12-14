import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {hydrateWhenReady,element,text,HydrationMismatch} from "@rivunex/hydration";
import * as server from "@rivunex/runtime-server";

const partial=()=>new JSDOM("<main><!--rv:root:1--><button></button></main>").window.document.querySelector("main")!;

test("waits without remounting a partial root and preserves events and identity",async()=>{
  const root=partial(), button=root.querySelector("button")!;
  let setups=0, clicks=0;
  const ready=hydrateWhenReady(root,()=>{
    setups++;
    return element("button",{events:{click:()=>clicks++}});
  },{},{mismatch:"remount"});
  assert.equal(setups,0);
  root.append(root.ownerDocument.createComment("/rv:root:1"));
  const stop=await ready;
  assert.equal(setups,1);
  assert.equal(root.querySelector("button"),button);
  button.click();stop();button.click();
  assert.equal(clicks,1);
});

test("cancelled waits cannot attach after the closing marker arrives",async()=>{
  const root=partial(), controller=new AbortController();
  let calls=0;
  const ready=hydrateWhenReady(root,()=>{calls++;return element("button");},{},{signal:controller.signal});
  controller.abort();
  await assert.rejects(ready,{name:"AbortError"});
  root.append(root.ownerDocument.createComment("/rv:root:1"));
  await Promise.resolve();
  assert.equal(calls,0);
  const stop=await hydrateWhenReady(root,()=>element("button"),{});
  stop();
});

test("timeout leaves incomplete content intact even with recovery enabled",async()=>{
  const root=partial(), original=root.innerHTML;
  await assert.rejects(hydrateWhenReady(root,()=>element("div"),{},{mismatch:"remount",timeoutMs:1}),HydrationMismatch);
  assert.equal(root.innerHTML,original);
});

test("streamed text and attributes preserve CR and CRLF after HTML parsing",async()=>{
  const value="first\r\nsecond\rlast";
  const stream=server.renderToStream(()=>server.element("p",{attrs:{title:value}},[server.text(value)]),{},{hydratable:true});
  const root=new JSDOM("<main>"+await new Response(stream).text()+"</main>").window.document.querySelector("main")!;
  const stop=await hydrateWhenReady(root,()=>element("p",{attrs:{title:value}},[text(value)]),{});
  assert.equal(root.textContent,value);
  stop();
});
