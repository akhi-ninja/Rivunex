import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {signal,onDispose} from "@rivunex/core";
import {mount,element,text,when,each,child,setDOMProperty,createDOMHost} from "@rivunex/runtime-dom";
const root=()=>new JSDOM("<main></main>",{url:"https://example.test/"}).window.document.querySelector("main")!;
test("counter uses existing DOM nodes and cleans event listeners",()=>{
  const parent=root(), count=signal(0);let setups=0;
  const stop=mount(parent,()=>{setups++;return element("button",{events:{click:()=>count.update(n=>n+1)},bindings:{"aria-pressed":()=>count()>0}},[text(count)]);},{});
  const button=parent.querySelector("button")!;
  button.click();assert.equal(button.textContent,"1");assert.equal(button.getAttribute("aria-pressed"),"true");
  assert.equal(parent.firstChild,button);assert.equal(setups,1);
  stop();button.click();assert.equal(count(),1);assert.equal(parent.childNodes.length,0);
});
test("conditional branches dispose only on changes",()=>{
  const parent=root(),visible=signal(true);let disposed=0;
  const branch=child(()=>{onDispose(()=>{disposed++;});return element("b",{},[text("yes")]);},{});
  const stop=mount(parent,()=>when(visible,branch,text("no")),{});
  assert.equal(parent.textContent,"yes");visible.set(false);assert.equal(parent.textContent,"no");assert.equal(disposed,1);
  visible.set(true);stop();assert.equal(disposed,2);assert.equal(parent.childNodes.length,0);
});
test("keyed lists preserve identities and update values and positions",()=>{
  const parent=root(),items=signal([{id:1,name:"A"},{id:2,name:"B"}]);
  const stop=mount(parent,()=>each(items,x=>x.id,(item,index)=>element("span",{},[text(()=>index()+":"+item().name)])),{});
  const [a,b]=parent.querySelectorAll("span");
  items.set([{id:2,name:"Bee"},{id:1,name:"A"},{id:3,name:"C"}]);
  assert.equal(parent.querySelectorAll("span")[0],b);assert.equal(parent.querySelectorAll("span")[1],a);
  assert.equal(parent.textContent,"0:Bee1:A2:C");
  items.set([{id:1,name:"A"}]);assert.equal(parent.querySelector("span"),a);assert.equal(parent.textContent,"0:A");
  stop();assert.equal(parent.childNodes.length,0);
});
test("duplicate keys rejected without modifying existing list",()=>{
  const parent=root(),items=signal([1,2]);
  const stop=mount(parent,()=>each(items,x=>x,x=>text(x)),{});
  assert.throws(()=>items.set([1,1]),/Duplicate/);assert.equal(parent.textContent,"12");stop();
});
test("SVG, form values and style bindings",()=>{
  const parent=root(),value=signal("hello");
  const stop=mount(parent,()=>element("div",{},[
    element("svg",{},[element("circle",{attrs:{r:5}})]),
    element("input",{bindings:{value},styles:{color:()=>"red"}})
  ]),{});
  assert.equal(parent.querySelector("circle")!.namespaceURI,"http://www.w3.org/2000/svg");
  const input=parent.querySelector("input")!;assert.equal(input.value,"hello");value.set("world");assert.equal(input.value,"world");assert.equal(input.style.color,"red");stop();
});
test("unsafe HTML, inline handlers and executable URLs are rejected",()=>{
  const parent=root(),a=parent.ownerDocument.createElement("a");
  for(const [k,v] of [["innerHTML","<script>"],["onclick","alert(1)"],["href","java\nscript:alert(1)"],["srcdoc","<p>"]]){
    assert.throws(()=>setDOMProperty(a,k,v),/Unsupported|Unsafe/);
  }
  setDOMProperty(a,"href","/products");assert.equal(a.getAttribute("href"),"/products");
  assert.throws(()=>mount(parent,()=>element("script"),{}),/Unsupported/);
});
test("failed mount removes partially mounted DOM",()=>{
  const parent=root();
  assert.throws(()=>mount(parent,()=>element("div",{},[text("ok"),element("script")]),{}),/Unsupported/);
  assert.equal(parent.childNodes.length,0);
});
test("host can directly create and update text",()=>{
  const parent=root(),host=createDOMHost(parent.ownerDocument);
  const node=host.createText("a");host.insert(parent,node);host.setText(node,"b");assert.equal(parent.textContent,"b");host.remove(parent,node);assert.equal(parent.textContent,"");
});

test("a keyed refresh writes only the changed text and preserves row identity",()=>{
  const parent=root();
  const rows=Array.from({length:100},(_,id)=>({id,label:String(id)}));
  const items=signal(rows);
  const stop=mount(parent,()=>each(items,item=>item.id,item=>element("p",{},[text(()=>item().label)])),{});
  const original=Array.from(parent.querySelectorAll("p"));
  const observer=new parent.ownerDocument.defaultView!.MutationObserver(()=>{});
  observer.observe(parent,{subtree:true,characterData:true,childList:true});
  items.set(rows.map(item=>({...item,label:item.id===42?"updated":item.label})));
  const changes=observer.takeRecords();
  assert.equal(changes.length,1);
  assert.equal(changes[0].target,original[42].firstChild);
  assert.equal(original[42].textContent,"updated");
  parent.querySelectorAll("p").forEach((node,i)=>assert.equal(node,original[i]));
  observer.disconnect();
  stop();
});

test("static text is populated when inserted",()=>{
  const parent=root();
  const insert=parent.insertBefore.bind(parent);
  const values:(string|null)[]=[];
  parent.insertBefore=(node,before)=>{
    values.push(node.nodeValue);
    return insert(node,before);
  };
  const stop=mount(parent,()=>text("ready"),{});
  assert.deepEqual(values,["ready"]);
  stop();
});

test("removed keyed rows release mounted effects and listeners while the source stays live",()=>{
  const parent=root(), items=signal<number[]>([]), tick=signal(0);
  let reads=0, clicks=0, live=0;
  const stop=mount(parent,()=>each(items,id=>id,()=>child(()=>{
    live++;
    onDispose(()=>live--);
    return element("button",{events:{click:()=>clicks++}},[text(()=>{reads++;return tick();})]);
  },{})),{});
  for(let i=0;i<100;i++){
    items.set([1,2,3]);
    const first=parent.querySelector("button")!;
    first.click();
    assert.equal(clicks,i+1);
    items.set([3]);
    assert.equal(live,1);
    first.click();
    assert.equal(clicks,i+1);
    const before=reads;
    tick.update(n=>n+1);
    assert.equal(reads,before+1);
  }
  stop();
  assert.equal(live,0);
  const before=reads;
  items.set([1]);
  tick.set(-1);
  assert.equal(reads,before);
  assert.equal(parent.childNodes.length,0);
});
