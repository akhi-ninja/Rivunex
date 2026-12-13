import {test} from "node:test";
import assert from "node:assert/strict";
import {createContext,provide,inject,onDispose,signal} from "@rivunex/core";
import {compile} from "@rivunex/compiler";
import * as server from "@rivunex/runtime-server";
const {element,text,fragment,child,when,each,renderToString,renderWithData,renderToStream,serializeState}=server;
test("HTML escaping and primitive attributes",()=>{
  const html=renderToString(()=>element("p",{attrs:{title:'"><img>',className:"a","aria-hidden":false}},[text("<script>&")]),{});
  assert.equal(html,'<p title="&quot;&gt;&lt;img&gt;" class="a" aria-hidden="false">&lt;script&gt;&amp;</p>');
});
test("server events are not invoked or serialized",()=>{
  const html=renderToString(()=>element("button",{attrs:{type:"button"},events:{click:()=>{throw Error("event");}}},[text("OK")]),{});
  assert.equal(html,'<button type="button">OK</button>');
});
test("blocks executable URLs and raw HTML",()=>{
  for(const attrs of [{href:"java\nscript:alert(1)"},{innerHTML:"<b>"},{onclick:"bad"}]){
    assert.throws(()=>renderToString(()=>element("a",{attrs}),{}),/Unsafe|Unsupported/);
  }
  assert.throws(()=>renderToString(()=>element("script"),{}),/Unsupported/);
});
test("void elements and boolean properties",()=>{
  assert.equal(renderToString(()=>element("input",{attrs:{checked:true,disabled:false,value:"ok"}}),{}),'<input checked value="ok">');
  assert.throws(()=>renderToString(()=>element("br",{},[text("bad")]),{}),/Void/);
});
test("request context and cleanup are isolated",()=>{
  const ctx=createContext<string>();let cleaned=0;
  const App=(p:{name:string})=>{provide(ctx,p.name);onDispose(()=>{cleaned++;});return child(()=>text(inject(ctx)),{});};
  assert.equal(renderToString(App,{name:"A"}),"A");assert.equal(renderToString(App,{name:"B"}),"B");assert.equal(cleaned,2);
});
test("cleanup on render failure",()=>{
  let cleaned=0;
  assert.throws(()=>renderToString(()=>{onDispose(()=>{cleaned++;});return ()=>{throw Error("fail");};},{}),/fail/);
  assert.equal(cleaned,1);
});
test("conditions and keyed lists",()=>{
  const html=renderToString(()=>fragment([when(()=>true,text("yes")),each(()=>[1,2],n=>n,(n,i)=>text(()=>n()+i()))]),{});
  assert.equal(html,"yes13");
  assert.throws(()=>renderToString(()=>each(()=>[1,1],n=>n,n=>text(n)),{}),/Duplicate/);
});
test("async data loading isolates concurrent requests",async()=>{
  const App=(p:{value:string})=>text(p.value);
  assert.deepEqual(await Promise.all([renderWithData(async()=>({value:"A"}),App),renderWithData(async()=>({value:"B"}),App)]),["A","B"]);
});
test("Web Stream output",async()=>{
  const stream=renderToStream(()=>element("h1",{},[text("Hello")]),{});
  assert.equal(await new Response(stream).text(),"<h1>Hello</h1>");
});
test("serialized state cannot close a script data block",()=>{
  const input={name:"</script><script>&\u2028"};
  const encoded=serializeState(input);
  assert.ok(!encoded.includes("<"));assert.deepEqual(JSON.parse(encoded),input);
});
test("server compiler target executes the same JSX subset",()=>{
  const r=compile('const App=()=> <main><p>{count()}</p><button type="button" onClick={()=>count.set(1)}>Click</button></main>;',{target:"server",sourceMap:false});
  assert.ok(r.code,JSON.stringify(r.diagnostics));assert.equal(r.metadata.target,"server");
  const body=r.code.replace(/import \* as __rivunex from ["']@rivunex\/runtime-server["'];?/,"").replace(/export\s*\{\s*\};?/,"");
  const App=new Function("__rivunex","count",body+"\nreturn App;")(server,signal(3));
  assert.equal(renderToString(App,{}),'<main><p>3</p><button type="button">Click</button></main>');
});

test("stream backpressure delays child setup and cancellation releases owners",async()=>{
  const log:string[]=[];
  const reader=renderToStream(()=>{
    onDispose(()=>log.push("root disposed"));
    return element("section",{},[child(()=>{
      log.push("child");onDispose(()=>log.push("child disposed"));return text("first");
    },{}),text(()=>{throw Error("unread");})]);
  },{}).getReader();
  const decode=new TextDecoder();
  assert.equal(decode.decode((await reader.read()).value),"<section>");
  assert.deepEqual(log,[]);
  assert.equal(decode.decode((await reader.read()).value),"first");
  await reader.cancel();await reader.cancel();
  assert.deepEqual(log,["child","child disposed","root disposed"]);
});

test("streamed markup matches string output including markers, escaping and split Unicode",async()=>{
  const setup=()=>fragment([element("pre",{},[text(""),text("\nhello")]),
    element("p",{attrs:{title:'"<'}},[text("\ud83d"),text("\ude03"),text("<&")]),
    when(()=>true,each(()=>[1,2],n=>n,n=>child(()=>text(n),{}))),element("br")]);
  for(const hydratable of [false,true]){
    const bytes=await new Response(renderToStream(setup,{},{hydratable})).arrayBuffer();
    const expected=hydratable?server.renderHydratable(setup,{}):renderToString(setup,{});
    assert.deepEqual(new Uint8Array(bytes),new TextEncoder().encode(expected));
    if (!hydratable) assert.ok(new TextDecoder().decode(bytes).includes("😃"));
  }
});

test("late rendering errors reject the next read and release the request",async()=>{
  let disposed=0;
  const reader=renderToStream(()=>{
    onDispose(()=>{disposed++;});
    return fragment([text("ready"),element("a",{attrs:{href:"javascript:bad"}})]);
  },{}).getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value),"ready");
  await assert.rejects(reader.read(),/Unsafe/);
  assert.equal(disposed,1);
});

test("interleaved streams resume in the correct request and child context",async()=>{
  const ctx=createContext<string>();
  const make=(name:string)=>renderToStream(()=>{
    provide(ctx,name);
    return child(()=>{
      provide(ctx,inject(ctx)+"!");
      return fragment([text(()=>inject(ctx)),text(()=>inject(ctx))]);
    },{});
  },{}).getReader();
  const a=make("A"), b=make("B");
  const next=async(reader:typeof a)=>new TextDecoder().decode((await reader.read()).value);
  assert.deepEqual([await next(a),await next(b),await next(a),await next(b)],["A!","B!","A!","B!"]);
  await a.cancel();await b.cancel();
});
