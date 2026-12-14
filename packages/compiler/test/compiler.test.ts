import {test} from "node:test";
import assert from "node:assert/strict";
import {compile} from "@rivunex/compiler";
import {JSDOM} from "jsdom";
import * as runtime from "@rivunex/runtime-dom";
import {signal} from "@rivunex/core";

test("compiler lowers JSX, preserves reactive readers and records metadata",()=>{
  const result=compile('export default () => <button type="button" title={count()} onClick={() => count.set(1)}>{count()}</button>');
  assert.ok(result.code);assert.match(result.code,/\.element\(/);assert.match(result.code,/\.text\(/);
  assert.deepEqual(result.metadata.elements[0].reactiveAttributes,["title"]);
  assert.deepEqual(result.metadata.elements[0].events,["click"]);assert.ok(result.map);
});
test("compiler diagnostics reject spreads and unsafe event syntax",()=>{
  assert.equal(compile("const x=<div {...props}/>;").code,null);
  assert.equal(compile('const x=<button onClick="bad"/>;').code,null);
  assert.equal(compile("const x=<div a={1} a={2}/>;").code,null);
});
test("accessibility warnings do not block output",()=>{
  const r=compile('const x=<img src="/test.png"/>;');
  assert.ok(r.code);assert.ok(r.diagnostics.some(d=>d.code==="RIV-A11Y-001"));
});
test("compiler avoids import alias collision",()=>{
  const r=compile("const __rivunex=1; export default <div>{__rivunex}</div>;");
  assert.ok(r.code);assert.match(r.code,/import \* as __rivunex_ /);
});
test("compiled counter mounts, reacts and disposes",()=>{
  const r=compile('const Counter=()=> <><button type="button" onClick={()=>count.update(n=>n+1)}>Increment</button><p>{count()}</p>{count()>0 ? <b>active</b> : null}</>;',{sourceMap:false});
  assert.ok(r.code,JSON.stringify(r.diagnostics));
  // Execute only this fixed test fixture; never execute untrusted compiler input.
  const body=r.code.replace(/import \* as __rivunex from ["']@rivunex\/runtime-dom["'];?/,"").replace(/export\s*\{\s*\};?/,"");
  const count=signal(0);
  const Counter=new Function("__rivunex","count",body+"\nreturn Counter;")(runtime,count);
  const parent=new JSDOM("<main></main>").window.document.querySelector("main")!;
  const stop=runtime.mount(parent,Counter,{});
  const button=parent.querySelector("button")!,p=parent.querySelector("p")!;
  assert.equal(p.textContent,"0");button.click();assert.equal(p.textContent,"1");
  assert.equal(parent.querySelector("p"),p);assert.equal(parent.querySelector("b")?.textContent,"active");
  stop();assert.equal(parent.childNodes.length,0);
});
test("unsupported mapped JSX expressions fail explicitly",()=>{
  const r=compile("const x=<div>{items.map(i=><p>{i}</p>)}</div>;");
  assert.equal(r.code,null);assert.ok(r.diagnostics.some(d=>d.code==="RIV-COMP-004"));
});

test("empty JSX option groups and unused children arrays are omitted across targets",()=>{
  for(const target of ["dom","server","hydration"] as const){
    const result=compile("export const App=()=> <main><br/></main>",{target,sourceMap:false});
    assert.ok(result.code);
    assert.doesNotMatch(result.code,/attrs|bindings|events/);
    assert.match(result.code,/\.element\("br"\)/);
  }
});

test("server output omits client event wrappers while retaining event metadata",()=>{
  const source='export const App=()=> <button type="button" onClick={handleClick}>Go</button>';
  for(const target of ["dom","server","hydration"] as const){
    const result=compile(source,{target,sourceMap:false});
    assert.ok(result.code);
    assert.deepEqual(result.metadata.elements[0].events,["click"]);
    assert.equal(result.code.includes("handleClick"),target!=="server");
    assert.match(result.code,/type/);
  }
});
