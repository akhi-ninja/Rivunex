import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {onDispose} from "@rivunex/core";
import {renderDocumentStream} from "@rivunex/seo";
import {renderToStream,element,text} from "@rivunex/runtime-server";

test("metadata is available before body loading, with a complete hydratable document",async()=>{
  let calls=0;
  const reader=renderDocumentStream({title:"A & B",canonical:"https://example.org/a"},async()=>{
    calls++;
    return renderToStream(()=>element("h1",{},[text("Hello 🌍")]),{},{hydratable:true});
  },{rootId:"page",lang:"fr",jsonLD:{name:"</script><script>oops"}}).getReader();
  const decoder=new TextDecoder();
  let html=decoder.decode((await reader.read()).value);
  assert.equal(calls,0);
  assert.match(html,/<title>A &amp; B<\/title>/);
  assert.match(html,/<link rel="canonical"/);
  while(true){
    const part=await reader.read();
    if(part.done)break;
    html+=decoder.decode(part.value,{stream:true});
  }
  html+=decoder.decode();
  assert.equal(calls,1);
  assert.ok(html.endsWith("</div></body></html>"));
  const doc=new JSDOM(html).window.document;
  assert.equal(doc.documentElement.lang,"fr");
  assert.equal(doc.scripts.length,1);
  assert.equal(doc.querySelector("#page h1")!.textContent,"Hello 🌍");
  assert.equal(doc.querySelector("#page")!.lastChild!.nodeValue,"/rv:root:1");
});

test("invalid URLs and root IDs fail before streaming",()=>{
  const body=()=>new ReadableStream<Uint8Array>();
  assert.throws(()=>renderDocumentStream({canonical:"file:///tmp"},body),/HTTP/);
  assert.throws(()=>renderDocumentStream({},body,{rootId:'bad"'}),/root ID/);
});

test("cancellation before body demand skips loading",async()=>{
  let calls=0;
  const reader=renderDocumentStream({},()=>{calls++;return new ReadableStream();}).getReader();
  await reader.read();
  await reader.cancel();
  assert.equal(calls,0);
});

test("cancellation during loading aborts the signal and cancels late streams",async()=>{
  let resolve!:(stream:ReadableStream<Uint8Array>)=>void;
  let started!:(value:AbortSignal)=>void;
  const loading=new Promise<AbortSignal>(done=>{started=done;});
  let cancelled=false;
  const reader=renderDocumentStream({},s=>{
    started(s);
    return new Promise<ReadableStream<Uint8Array>>(done=>{resolve=done;});
  }).getReader();
  await reader.read();
  const pending=reader.read();
  const signal=await loading;
  await reader.cancel("gone");
  assert.equal(signal.reason,"gone");
  resolve(new ReadableStream({cancel(){cancelled=true;}}));
  assert.ok((await pending).done);
  await new Promise(done=>setImmediate(done));
  assert.ok(cancelled);
});

test("cancelling a partially rendered document disposes the component",async()=>{
  let disposed=0;
  const reader=renderDocumentStream({},()=>renderToStream(()=>{
    onDispose(()=>disposed++);
    return element("p",{},[text("later")]);
  },{})).getReader();
  await reader.read();
  await reader.read();
  await reader.cancel();
  assert.equal(disposed,1);
});

test("body errors propagate without a false closing document",async()=>{
  const source=new ReadableStream<Uint8Array>({pull(){throw Error("failed");}});
  const reader=renderDocumentStream({},()=>source).getReader();
  await reader.read();
  await assert.rejects(reader.read(),/failed/);
  assert.equal(source.locked,false);
});
