import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { signal, onMount } from "@rivunex/core";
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
test("compiler targets hydration",()=>{
  const r=compile("export default ()=> <p>Hello</p>",{target:"hydration"});
  assert.ok(r.code);assert.match(r.code,/@rivunex\/hydration/);assert.equal(r.metadata.target,"hydration");
});

test("conditional hydration preserves initial node and switches branches",()=>{
  const parent=root(s.renderHydratable(()=>s.when(()=>true,s.element("b",{},[s.text("yes")]),s.text("no")),{}));
  const before=parent.querySelector("b"),visible=signal(true);
  const stop=h.hydrate(parent,()=>h.when(visible,h.element("b",{},[h.text("yes")]),h.text("no")),{});
  assert.equal(parent.querySelector("b"),before);visible.set(false);assert.equal(parent.textContent,"no");visible.set(true);assert.equal(parent.textContent,"yes");stop();
});
test("keyed hydration reuses and moves server nodes, adds and removes entries",()=>{
  const initial=[{id:"a",name:"A"},{id:"b",name:"B"}];
  const parent=root(s.renderHydratable(()=>s.element("ul",{},[s.each(()=>initial,x=>x.id,x=>s.element("li",{},[s.text(()=>x().name)]))]),{}));
  const nodes=parent.querySelectorAll("li"),items=signal(initial);
  const stop=h.hydrate(parent,()=>h.element("ul",{},[h.each(items,x=>x.id,(x,i)=>h.element("li",{},[h.text(()=>x().name)]))]),{});
  assert.equal(parent.querySelectorAll("li")[0],nodes[0]);
  items.set([{id:"b",name:"B2"},{id:"a",name:"A2"},{id:"c",name:"C"}]);
  assert.equal(parent.querySelectorAll("li")[0],nodes[1]);assert.equal(parent.textContent,"B2A2C");
  items.set([{id:"a",name:"A3"}]);assert.equal(parent.querySelector("li"),nodes[0]);assert.equal(parent.textContent,"A3");stop();
});
test("branch and list key mismatches fail before attaching",()=>{
  const parent=root(s.renderHydratable(()=>s.when(()=>true,s.text("yes")),{}));
  assert.throws(()=>h.hydrate(parent,()=>h.when(()=>false,h.text("yes")),{}),h.HydrationMismatch);
  const list=root(s.renderHydratable(()=>s.each(()=>["a"],x=>x,x=>s.text(x)),{}));
  assert.throws(()=>h.hydrate(list,()=>h.each(()=>["b"],x=>x,x=>h.text(x)),{}),h.HydrationMismatch);
});
test("duplicate keys rejected without replacing existing DOM",()=>{
  const parent=root(s.renderHydratable(()=>s.each(()=>["a"],x=>x,x=>s.text(x)),{}));
  const items=signal(["a"]);const stop=h.hydrate(parent,()=>h.each(items,x=>x,x=>h.text(x)),{});
  assert.throws(()=>items.set(["a","a"]),/Duplicate/);assert.equal(parent.textContent,"a");stop();
});
test("marker encoding supports hostile string keys without injecting markup",()=>{
  const keys=["--><script>","\ud800",1,"1"];
  const parent=root(s.renderHydratable(()=>s.each(()=>keys,x=>x,()=>s.text("item")),{}));
  assert.equal(parent.querySelector("script"),null);
  const stop=h.hydrate(parent,()=>h.each(()=>keys,x=>x,()=>h.text("item")),{});stop();
});

test("SSR skips mount hooks and strict hydration commits children only after root validation",()=>{
  const log:string[]=[];
  const markup=s.renderHydratable(()=>{
    onMount(()=>{log.push("server");});
    return s.element("div",{},[s.child(()=>s.text("ready"),{})]);
  },{});
  const parent=root(markup), original=parent.firstChild;
  const setup=()=>{
    onMount(()=>{log.push("root");});
    return h.element("div",{},[h.child(()=>{
      onMount(()=>{log.push("child");return ()=>log.push("cleanup");});
      return h.text("ready");
    },{})]);
  };
  parent.append("extra");
  assert.throws(()=>h.hydrate(parent,setup,{}),h.HydrationMismatch);
  assert.deepEqual(log,[]);
  parent.lastChild!.remove();
  const stop=h.hydrate(parent,setup,{});
  assert.equal(parent.firstChild,original);
  assert.deepEqual(log,["child","root"]);
  stop();stop();assert.deepEqual(log,["child","root","cleanup"]);
});

test("failed hydration hook releases the root for a retry",()=>{
  const parent=root(s.renderHydratable(()=>s.text("ok"),{}));
  assert.throws(()=>h.hydrate(parent,()=>{
    onMount(()=>{throw Error("attach failed");});
    return h.text("ok");
  },{}),/attach failed/);
  h.hydrate(parent,()=>h.text("ok"),{})();
});

test("hydrated rows retain focus and selection across mixed moves, inserts and deletes",()=>{
  const initial=[1,2,3,4],items=signal(initial);
  const parent=root(s.renderHydratable(()=>s.each(()=>initial,n=>n,item=>
    s.element("label",{},[s.text(item),s.element("input")])),{}));
  const fields=parent.querySelectorAll("input");
  const stop=h.hydrate(parent,()=>h.each(items,n=>n,item=>
    h.element("label",{},[h.text(item),h.element("input")])),{});
  const field=fields[3];
  field.value="test input";field.focus();field.setSelectionRange(2,5);
  items.set([4,5,1,3,6]);
  assert.equal(parent.textContent,"45136");
  assert.equal(parent.querySelector("input"),field);
  assert.equal(parent.ownerDocument.activeElement,field);
  assert.deepEqual([field.selectionStart,field.selectionEnd],[2,5]);
  assert.equal(fields[1].isConnected,false);
  stop();
});

test("opt-in remount rebuilds a mismatched root and keeps structural updates live",()=>{
  const parent=root(s.renderHydratable(()=>s.text("old"),{})), shown=signal(true), errors:Error[]=[];
  const stop=h.hydrate(parent,()=>h.when(shown,h.element("b",{},[h.text("new")])),{},
    {mismatch:"remount",onMismatch:e=>errors.push(e)});
  assert.equal(errors.length,1);assert.equal(parent.textContent,"new");
  shown.set(false);assert.equal(parent.textContent,"");
  shown.set(true);assert.equal(parent.textContent,"new");
  stop();shown.set(false);assert.equal(parent.textContent,"new");
});

test("failed recovery restores the original nodes and unlocks the root",()=>{
  const parent=root(s.renderHydratable(()=>s.text("old"),{})), original=Array.from(parent.childNodes);
  assert.throws(()=>h.hydrate(parent,()=>{
    onMount(()=>{throw Error("failed hook");});
    return h.text("new");
  },{},{mismatch:"remount"}),/failed hook/);
  assert.equal(parent.childNodes.length,original.length);
  original.forEach((node,i)=>assert.equal(parent.childNodes[i],node));
  h.hydrate(parent,()=>h.text("old"),{})();
});

test("a hook error cannot trigger remount even if it resembles a mismatch",()=>{
  const parent=root(s.renderHydratable(()=>s.text("ok"),{}));
  let calls=0;
  assert.throws(()=>h.hydrate(parent,()=>{
    calls++;onMount(()=>{throw new h.HydrationMismatch("hook");});return h.text("ok");
  },{},{mismatch:"remount"}),/hook/);
  assert.equal(calls,1);
});

test("keyed refresh preserves server markers and rejects invalid batches atomically",()=>{
  const initial=[{id:1 as number|string,value:"A"},{id:"1",value:"B"}];
  const items=signal(initial);
  const parent=root(s.renderHydratable(()=>s.each(items,x=>x.id,x=>
    s.element("p",{},[s.text(()=>x().value)])),{}));
  const original=[...parent.childNodes];
  const stop=h.hydrate(parent,()=>h.each(items,x=>x.id,x=>
    h.element("p",{},[h.text(()=>x().value)])),{});
  items.set([{id:1,value:"C"},{id:"1",value:"D"}]);
  assert.equal(parent.textContent,"CD");
  assert.equal(parent.childNodes.length,original.length);
  original.forEach((node,i)=>assert.equal(parent.childNodes[i],node));
  for(const id of [NaN,Infinity,1]){
    assert.throws(()=>items.set([{id:1,value:"partial"},{id,value:"bad"}]),/finite numbers|Duplicate/);
    assert.equal(parent.textContent,"CD");
  }
  items.set([{id:"1",value:"E"},{id:"--><script>",value:"F"}]);
  assert.equal(parent.textContent,"EF");
  assert.equal(parent.querySelector("script"),null);
  stop();
});
