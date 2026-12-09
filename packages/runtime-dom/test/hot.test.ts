import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {onDispose} from "@rivunex/core";
import {element,text} from "@rivunex/runtime-dom";
import {createHotState,mountHot,replaceHotRoot,type HotData,type HotContext,type HotComponent} from "@rivunex/runtime-dom/hot";
test("explicit hot signals preserve values across scopes",()=>{
  const data:HotData={};const state=createHotState(data);
  const count=state.signal("count:v1",1);count.update(n=>n+2);
  assert.equal(state.signal("count:v1",99),count);
  const next=createHotState(data);assert.equal(next.signal("count:v1",0)(),3);
  assert.equal(next.signal("count:v2",0)(),0);assert.throws(()=>next.signal("",1));
});
test("hot replacement preserves state and disposes owned DOM and events",()=>{
  const doc=new JSDOM("<main></main>").window.document,root=doc.querySelector("main")!;
  let cleaned=0;
  const first:HotComponent<{}>=(_p,state)=>{
    const count=state.signal("count",0);onDispose(()=>cleaned++);
    return element("button",{events:{click:()=>count.update(n=>n+1)}},[text(()=>count())]);
  };
  const app=mountHot(root,first,{});
  const old=root.querySelector("button")!;old.click();assert.equal(old.textContent,"1");
  app.replace((_p,state)=>{const count=state.signal("count",99);return element("p",{},[text(()=>"New "+count())]);});
  assert.equal(cleaned,1);assert.equal(root.textContent,"New 1");old.click();assert.equal(root.textContent,"New 1");
  app.dispose();app.dispose();assert.equal(root.textContent,"");assert.throws(()=>app.replace(first),/disposed/);
});
test("invalid exports and failed replacements invalidate HMR",()=>{
  const root=new JSDOM("<main></main>").window.document.querySelector("main")!;
  const app=mountHot(root,()=>text("original"),{});
  const messages:string[]=[];
  const hot:HotContext={data:{},accept(){},dispose(){},invalidate(message){messages.push(message??"");}};
  replaceHotRoot(hot,app,{});assert.equal(root.textContent,"original");
  replaceHotRoot(hot,app,{App:()=>{throw Error("broken");}});assert.equal(messages.length,2);
  app.dispose();
});
