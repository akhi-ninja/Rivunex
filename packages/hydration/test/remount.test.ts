import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {onMount,signal} from "@rivunex/core";
import * as h from "@rivunex/hydration";
import * as s from "@rivunex/runtime-server";

function fixture(){
  const html=s.renderHydratable(()=>s.element("input",{attrs:{value:"original"}}),{});
  const {document}=new JSDOM("<main>"+html+"</main><button>Outside</button>").window;
  const root=document.querySelector("main")!, input=root.querySelector("input")!;
  input.value="user draft";
  input.focus();
  input.setSelectionRange(1,6,"backward");
  return {document,root,input};
}

test("failed remount restores edited input, focus and selection and permits retry",()=>{
  const {document,root,input}=fixture();
  assert.throws(()=>h.hydrate(root,()=>{
    onMount(()=>{throw Error("mount failed");});
    return h.text("replacement");
  },{},{mismatch:"remount"}),/mount failed/);
  assert.equal(root.querySelector("input"),input);
  assert.equal(input.value,"user draft");
  assert.equal(document.activeElement,input);
  assert.deepEqual([input.selectionStart,input.selectionEnd,input.selectionDirection],[1,6,"backward"]);
  h.hydrate(root,()=>h.element("input",{attrs:{value:"original"}}),{})();
});

test("rollback respects focus transferred outside the root",()=>{
  const {document,root}=fixture();
  const outside=document.querySelector("button")!;
  assert.throws(()=>h.hydrate(root,()=>{
    onMount(()=>{outside.focus();throw Error("stop");});
    return h.text("replacement");
  },{},{mismatch:"remount"}),/stop/);
  assert.equal(document.activeElement,outside);
});

function nested(log:string[],ids:()=>number[],ready:()=>boolean){
  return h.element("section",{},[h.when(()=>true,h.each(ids,id=>id,id=>h.child(()=>{
    onMount(()=>{log.push("mount "+id()+" "+ready());});
    return h.element("span",{ref:node=>{log.push(node?"attach":"detach");}});
  },{})))]);
}

test("a late creation error discards queued nested remount hooks and refs",()=>{
  const {root,input}=fixture(),log:string[]=[];
  assert.throws(()=>h.hydrate(root,()=>h.fragment([
    nested(log,()=>[1],()=>true),
    ()=>{throw Error("late failure");}
  ]),{},{mismatch:"remount"}),/late failure/);
  assert.deepEqual(log,[]);
  assert.equal(root.querySelector("input"),input);
});

test("nested commits see the whole replacement and later rows still mount",()=>{
  const {root}=fixture(),log:string[]=[],ids=signal([1]);
  const stop=h.hydrate(root,()=>{
    onMount(()=>{log.push("root");});
    return h.fragment([nested(log,ids,()=>!!root.querySelector("footer")),h.element("footer")]);
  },{},{mismatch:"remount"});
  assert.deepEqual(log,["attach","mount 1 true","root"]);
  ids.set([1,2]);
  assert.deepEqual(log.slice(3),["attach","mount 2 true"]);
  stop();
  assert.deepEqual(log.slice(5),["detach","detach"]);
});

test("a focus restoration error preserves the hook error and unlocks the root",()=>{
  const {root,input}=fixture();
  const hookError=Error("hook"),focusError=Error("focus");
  input.focus=()=>{throw focusError;};
  assert.throws(()=>h.hydrate(root,()=>{
    onMount(()=>{throw hookError;});
    return h.text("new");
  },{},{mismatch:"remount"}),error=>{
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors,[hookError,focusError]);
    return true;
  });
  h.hydrate(root,()=>h.element("input"),{})();
});
