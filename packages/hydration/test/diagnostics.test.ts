import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {effect,signal} from "@rivunex/core";
import * as h from "@rivunex/hydration";
import * as s from "@rivunex/runtime-server";

function root(markup:string){
  return new JSDOM("<main>"+markup+"</main>").window.document.querySelector("main")!;
}

test("nested text diagnostics use childNodes including comment markers",()=>{
  const host=root(s.renderHydratable(()=>s.element("section",{},[
    s.element("p",{},[s.text("private server text")])
  ]),{}));
  const events:h.HydrationDiagnostic[]=[];
  let mismatch:Error|undefined;
  assert.throws(()=>h.hydrate(host,()=>h.element("section",{},[
    h.element("p",{},[h.text("private client text")])
  ]),{},{
    onDiagnostic:event=>{events.push(event);},
    onMismatch:error=>{mismatch=error;}
  }),error=>error===mismatch && error instanceof h.HydrationMismatch);
  assert.deepEqual(events,[{reason:"text",path:[1,0,1],policy:"throw"}]);
  assert.ok(Object.isFrozen(events[0]) && Object.isFrozen(events[0].path));
  const message=h.formatHydrationDiagnostic(events[0]);
  assert.match(message,/root\.childNodes\[1\]\.childNodes\[0\]\.childNodes\[1\]/);
  assert.match(message,/locale/);
  assert.doesNotMatch(message,/private/);
});

test("mismatch locations cover consumed, extra and absent nodes",()=>{
  const cases:[string,h.HydrationMount,h.HydrationDiagnostic["reason"],number[]][]=[
    ["<p></p>",h.element("div"),"element",[1]],
    ["<p title='private'></p>",h.element("p",{attrs:{title:"other"}}),"attribute",[1]],
    ["<input disabled>",h.element("input",{attrs:{disabled:false}}),"property",[1]],
    ["<p><b></b></p>",h.element("p"),"extra-node",[1,0]],
    ["<p></p>",h.element("p",{},[h.text("missing")]),"missing-node",[1,0]],
    ["<p></p>",h.element("textarea"),"unsupported",[1]],
    ["<!--rv:each--><!--rv:item:private-->",h.each(()=>["secret"],x=>x,()=>h.text("x")),"marker",[2]]
  ];
  for(const [html,mount,reason,path] of cases){
    const host=root("<!--rv:root:1-->"+html+"<!--/rv:root:1-->");
    const events:h.HydrationDiagnostic[]=[];
    assert.throws(()=>h.hydrate(host,()=>mount,{},{onDiagnostic:e=>{events.push(e);}}),h.HydrationMismatch);
    assert.deepEqual(events,[{reason,path,policy:"throw"}]);
    assert.doesNotMatch(h.formatHydrationDiagnostic(events[0]),/secret|private/);
  }
});

test("reporter failures and reactive reads cannot change remount behavior",()=>{
  const host=root("<b></b>"),value=signal(0);
  let runs=0;
  const events:h.HydrationDiagnostic[]=[];
  const stop=effect(()=>{
    runs++;
    return h.hydrate(host,()=>h.text("ok"),{},{mismatch:"remount",onDiagnostic:event=>{
      events.push(event);value();throw Error("reporter");
    }});
  });
  value.set(1);
  assert.equal(runs,1);
  assert.equal(host.textContent,"ok");
  assert.deepEqual(events,[{reason:"marker",path:[0],policy:"remount"}]);
  stop();
});

test("custom errors never expose raw messages and successful retries stay quiet",async()=>{
  const host=root(s.renderHydratable(()=>s.text("ok"),{}));
  const events:h.HydrationDiagnostic[]=[];
  const options={onDiagnostic:async (e:h.HydrationDiagnostic)=>{events.push(e);throw Error("observer");}};
  const failure=new h.HydrationMismatch("private details");
  assert.throws(()=>h.hydrate(host,()=>()=>{throw failure;},{},options),e=>e===failure);
  h.hydrate(host,()=>h.text("ok"),{},options)();
  await Promise.resolve();
  assert.deepEqual(events,[{reason:"custom",path:null,policy:"throw"}]);
});

test("a timeout always reports throw and cancellation stays silent",async()=>{
  const host=root("<!--rv:root:1-->"), events:h.HydrationDiagnostic[]=[];
  const options:h.StreamHydrationOptions={mismatch:"remount",timeoutMs:5,onDiagnostic:e=>{events.push(e);}};
  await assert.rejects(h.hydrateWhenReady(host,()=>h.text("x"),{},options),h.HydrationMismatch);
  const controller=new AbortController();
  const wait=h.hydrateWhenReady(host,()=>h.text("x"),{},{...options,signal:controller.signal});
  controller.abort();
  await assert.rejects(wait,{name:"AbortError"});
  assert.deepEqual(events,[{reason:"timeout",path:null,policy:"throw"}]);
});
