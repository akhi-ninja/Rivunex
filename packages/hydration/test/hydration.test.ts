import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { signal } from "@rivunex/core";
import * as h from "@rivunex/hydration";
import * as s from "@rivunex/runtime-server";
import { compile } from "@rivunex/compiler";
const root=(html:string)=>new JSDOM("<main>"+html+"</main>").window.document.querySelector("main")!;
test("reuses server nodes and attaches reactive text and events",()=>{
  const server=s.renderHydratable(()=>s.element("button",{attrs:{type:"button"}},[s.text("Count: "),s.text(0)]),{});
  const parent=root(server), button=parent.querySelector("button")!, count=signal(0);
  const stop=h.hydrate(parent,()=>h.element("button",{attrs:{type:"button"},events:{click:()=>count.update(n=>n+1)}},[h.text("Count: "),h.text(count)]),{});
  assert.equal(parent.querySelector("button"),button);
  button.click();assert.equal(button.textContent,"Count: 1");
  stop();button.click();assert.equal(count(),1);assert.equal(parent.querySelector("button"),button);
});
test("empty adjacent text gets its own reactive node",()=>{
  const parent=root(s.renderHydratable(()=>s.fragment([s.text("A"),s.text(""),s.text("B")]),{}));
  const value=signal("");
  const stop=h.hydrate(parent,()=>h.fragment([h.text("A"),h.text(value),h.text("B")]),{});
  value.set("X");assert.equal(parent.textContent,"AXB");stop();assert.equal(parent.textContent,"AB");
});
test("mismatch detaches previously attached listeners",()=>{
  const parent=root(s.renderHydratable(()=>s.fragment([s.element("button",{},[s.text("OK")]),s.text("server")]),{}));
  const button=parent.querySelector("button")!;let clicks=0;
  assert.throws(()=>h.hydrate(parent,()=>h.fragment([h.element("button",{events:{click:()=>clicks++}},[h.text("OK")]),h.text("client")]),{}),h.HydrationMismatch);
  button.click();assert.equal(clicks,0);assert.equal(parent.textContent,"OKserver");
});
test("initial hydration preserves live input value, later signals update",()=>{
  const parent=root(s.renderHydratable(()=>s.element("input",{attrs:{value:"server"}}),{}));
  const input=parent.querySelector("input")!;input.value="typed";
  const value=signal("server");
  const stop=h.hydrate(parent,()=>h.element("input",{bindings:{value}}),{});
  assert.equal(input.value,"typed");value.set("next");assert.equal(input.value,"next");stop();
});
test("nested components propagate server text markers",()=>{
  const parent=root(s.renderHydratable(()=>s.child(()=>s.text("nested"),{}),{}));
  const stop=h.hydrate(parent,()=>h.child(()=>h.text("nested"),{}),{});
  assert.equal(parent.textContent,"nested");stop();
});
test("duplicate root attachment rejected",()=>{
  const parent=root(s.renderHydratable(()=>s.text("x"),{}));
  const stop=h.hydrate(parent,()=>h.text("x"),{});
  assert.throws(()=>h.hydrate(parent,()=>h.text("x"),{}),/already hydrated/);
  stop();h.hydrate(parent,()=>h.text("x"),{})();
});
test("validated JSON data",()=>{
  const doc=new JSDOM("").window.document;
  const node=doc.createElement("script");node.type="application/json";node.textContent=s.serializeState({n:3});
  assert.equal(h.readState(node,v=>{if(typeof v!=="object"||v===null||!("n" in v)||typeof v.n!=="number")throw Error("invalid");return v.n;}),3);
});
test("structural boundaries fail explicitly",()=>{
  assert.throws(()=>s.renderHydratable(()=>s.when(()=>true,s.text("x")),{}),/not supported/);
  const r=compile("export default ()=> <p>Hello</p>",{target:"hydration"});
  assert.ok(r.code);assert.match(r.code,/@rivunex\/hydration/);assert.equal(r.metadata.target,"hydration");
});
