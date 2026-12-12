import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {onMount, onDispose, signal, effect} from "@rivunex/core";
import {mount, child, element, fragment, text, when, each, errorBoundary} from "@rivunex/runtime-dom";
const root=()=>new JSDOM("<main></main>").window.document.querySelector("main")!;

test("DOM hooks observe attached children and stop when the branch is removed",()=>{
  const parent=root(), show=signal(true), log:string[]=[];
  const stop=mount(parent,()=>{
    onMount(()=>{log.push("parent");});
    return when(show,child(()=>{
      onMount(()=>{
        assert.ok(parent.querySelector("button"));
        log.push("mounted");
        return ()=>log.push("removed");
      });
      return element("button");
    },{}));
  },{});
  show.set(false); show.set(true); stop();stop();
  assert.deepEqual(log,["mounted","parent","removed","mounted","removed"]);
  assert.equal(parent.childNodes.length,0);
});

test("keyed reordering keeps component lifetimes and removing a key cleans it once",()=>{
  const parent=root(), items=signal([1,2]), log:number[]=[];
  const stop=mount(parent,()=>each(items,n=>n,item=>child(()=>{
    const id=item();
    onMount(()=>{log.push(id);return ()=>log.push(-id);});
    return text(item);
  },{})),{});
  items.set([2,1]);assert.equal(parent.textContent,"21");assert.deepEqual(log,[1,2]);
  items.set([2]);stop();assert.deepEqual(log,[1,2,-1,-2]);
});

test("boundary removes a partial subtree and its listeners before rendering fallback",()=>{
  const parent=root(), log:string[]=[];
  let button:HTMLButtonElement|undefined;
  const stop=mount(parent,()=>fragment([text("a"),errorBoundary(child(()=>{
    onDispose(()=>log.push("disposed"));
    onMount(()=>{button=parent.querySelector("button")!;throw Error("failed");});
    return element("button",{events:{click:()=>log.push("click")}});
  },{}),error=>{
    assert.match(String(error),/failed/);
    assert.equal(parent.querySelector("button"),null);
    assert.deepEqual(log,["disposed"]);
    return text("fallback");
  }),text("b")]),{});
  button!.click();assert.deepEqual(log,["disposed"]);
  assert.equal(parent.textContent,"afallbackb");stop();assert.equal(parent.childNodes.length,0);
});

test("failed fallback propagates to outer boundary and failures outside it unwind the root",()=>{
  const parent=root();
  const broken=child(()=>{throw Error("setup");},{});
  const nested=errorBoundary(broken,()=>fragment([text("partial"),broken]));
  const stop=mount(parent,()=>errorBoundary(nested,()=>text("outer")),{});
  assert.equal(parent.textContent,"outer");stop();
  assert.throws(()=>mount(parent,()=>nested,{}),/setup/);
  assert.equal(parent.childNodes.length,0);
});

test("1000 branch cycles leave no active mount effects or extra DOM nodes",()=>{
  const parent=root(), visible=signal(false), tick=signal(0);
  let updates=0, disposed=0;
  const stop=mount(parent,()=>when(visible,child(()=>{
    onMount(()=>{
      effect(()=>{tick();updates++;});
      return ()=>{disposed++;};
    });
    return element("span");
  },{})),{});
  for(let i=1;i<=1000;i++){
    visible.set(true); visible.set(false); tick.set(i);
  }
  assert.equal(parent.childNodes.length,1);
  stop();
  assert.equal(parent.childNodes.length,0);
  assert.equal(disposed,1000);
  assert.equal(updates,1000);
});
