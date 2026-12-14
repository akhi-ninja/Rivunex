import assert from "node:assert/strict";
import {setImmediate as nextTurn} from "node:timers/promises";
import {JSDOM} from "jsdom";
import {signal,onMount} from "@rivunex/core";
import {mount,element,text,each,child} from "@rivunex/runtime-dom";

if (!globalThis.gc) throw Error("Run node --expose-gc benchmarks/retention.mjs");
const {window}=new JSDOM("<main></main>");
const root=window.document.querySelector("main");
const items=signal([]), counter=signal(0);
const refs=[];
let active=0, reads=0, clicks=0;

function cycle(){
  const stop=mount(root,()=>each(items,id=>id,()=>child(()=>{
    onMount(()=>{ active++; return ()=>{active--;}; });
    return element("button",{events:{click:()=>clicks++}},[text(()=>{reads++;return counter();})]);
  },{})),{});
  items.set([1,2,3,4]);
  const removed=root.firstElementChild;
  removed.click();
  assert.equal(clicks,1);
  clicks=0;
  refs.push(new WeakRef(removed));
  items.set([4,3]);
  assert.equal(active,2);
  removed.click();
  assert.equal(clicks,0);
  refs.push(new WeakRef(root.firstElementChild));
  stop();
  items.set([]);
  assert.equal(active,0);
  assert.equal(root.childNodes.length,0);
  const before=reads;
  counter.update(n=>n+1);
  assert.equal(reads,before);
}

try {
  for(let i=0;i<100;i++)cycle();
  // WeakRef targets stay alive until the end of the current JavaScript job.
  let retained;
  for(let i=0;i<5;i++){
    await nextTurn();
    globalThis.gc();
    retained=refs.filter(ref=>ref.deref()!==undefined).length;
    if(!retained)break;
  }
  console.log(JSON.stringify({cycles:100,sampledButtons:refs.length,retained,active}));
  if(retained)console.warn("Review retained samples across multiple independent runs.");
  // Collection timing varies by engine. Lifecycle assertions above are deterministic.
} finally { window.close(); }
