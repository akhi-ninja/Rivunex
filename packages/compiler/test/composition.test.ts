import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {signal,onMount} from "@rivunex/core";
import {compile} from "@rivunex/compiler";
import * as dom from "@rivunex/runtime-dom";
import * as server from "@rivunex/runtime-server";
import * as hydration from "@rivunex/hydration";

const root=(html="")=>new JSDOM("<main>"+html+"</main>").window.document.querySelector("main")!;
// Only fixed, trusted TSX test fixtures are executed.
function fixture(target:"dom"|"server"|"hydration",source:string,scope:Record<string,unknown>={}){
  const compiled=compile(source,{target,sourceMap:false});
  assert.ok(compiled.code,JSON.stringify(compiled.diagnostics));
  const body=compiled.code.replace(/import \* as __rivunex from ["']@rivunex\/[^"']+["'];?/,"").replace(/export\s*\{\s*\};?/,"");
  const runtime={dom,server,hydration}[target];
  return new Function("__rivunex",...Object.keys(scope),body+"\nreturn App;")(runtime,...Object.values(scope));
}
const nested=`
  const Box = props => <section>{props.children}</section>;
  const Frame = ({children}) => <Box><header>Title</header>{children}</Box>;
  const App = () => <Frame><button ref={capture} type="button" onClick={()=>count.update(n=>n+1)}>{count()}</button></Frame>;
`;

test("nested children preserve reactive text, node identity and ref lifetime",()=>{
  const parent=root(), count=signal(0), log:(Element|null)[]=[];
  const App=fixture("dom",nested,{count,capture:(el:Element|null)=>log.push(el)});
  const stop=dom.mount(parent,App,{});
  const button=parent.querySelector("section > button")!;
  assert.equal(parent.textContent,"Title0");
  assert.deepEqual(log,[button]);
  button.dispatchEvent(new parent.ownerDocument.defaultView!.Event("click"));
  assert.equal(parent.textContent,"Title1");
  assert.equal(parent.querySelector("button"),button);
  stop();stop();assert.deepEqual(log,[button,null]);
});

test("SSR omits ref evaluation and hydration waits for the whole root",()=>{
  const count=signal(2), log:(Element|null)[]=[];
  const html=server.renderHydratable(fixture("server",nested,{count}),{});
  assert.doesNotMatch(html,/ref=|capture|function/);
  const parent=root(html), existing=parent.querySelector("button")!;
  const App=fixture("hydration",nested,{count,capture:(el:Element|null)=>log.push(el)});
  parent.append("unexpected");
  assert.throws(()=>hydration.hydrate(parent,App,{}),hydration.HydrationMismatch);
  assert.equal(log.length,0);
  parent.lastChild!.remove();
  const stop=hydration.hydrate(parent,App,{});
  assert.deepEqual(log,[existing]);
  count.set(3);assert.equal(existing.textContent,"3");
  stop();assert.deepEqual(log,[existing,null]);
});

test("object refs are ready on mount and cleared on branch removal",()=>{
  const parent=root(), shown=signal(true), field={current:null as HTMLInputElement|null};
  const App=fixture("dom",`const App=()=>{
    onMount(()=>{field.current.focus();});
    return <div>{shown() && <input ref={field}/>}</div>;
  };`,{shown,field,onMount});
  const stop=dom.mount(parent,App,{});
  assert.equal(field.current,parent.ownerDocument.activeElement);
  const first=field.current;
  shown.set(false);assert.equal(field.current,null);
  shown.set(true);assert.notEqual(field.current,first);
  stop();assert.equal(field.current,null);
});

test("failed ref attachment rolls back partial DOM and detaches the ref",()=>{
  const parent=root(), calls:(Element|null)[]=[];
  const stop=dom.mount(parent,()=>dom.errorBoundary(dom.element("div",{ref:el=>{
    calls.push(el);if(el)throw Error("failed");
  }}),()=>dom.text("fallback")),{});
  assert.equal(parent.textContent,"fallback");assert.equal(calls.length,2);assert.equal(calls[1],null);
  stop();assert.equal(calls.length,2);
});

test("disposing an older element preserves a reassigned object ref",()=>{
  const parent=root(), ref={current:null as Element|null};
  const a=dom.mount(parent,()=>dom.element("span",{ref}),{});
  const b=dom.mount(parent,()=>dom.element("b",{ref}),{});
  a();assert.equal(ref.current?.localName,"b");b();assert.equal(ref.current,null);
});

test("optional and primitive children render safely on the server",()=>{
  const App=fixture("server",`
    const Box=({children})=><div>{children}</div>;
    const App=()=> <><Box/><Box children={"<safe>"}/><Box children={0}/></>;
  `);
  assert.equal(server.renderToString(App,{}),"<div></div><div>&lt;safe&gt;</div><div>0</div>");
});

test("invalid refs and conflicting children produce compiler errors",()=>{
  for(const src of ['<div ref/>','<input ref="x"/>','<div ref={x} ref={y}/>','<Box children={x}>extra</Box>']){
    assert.equal(compile("const App=()=>"+src).code,null);
  }
});

test("conditional children created after hydration attach refs and detach on removal",()=>{
  const visible=signal(false), log:(Element|null)[]=[];
  const source='const App=()=> <div>{visible() && <span ref={capture}>Details</span>}</div>';
  const parent=root(server.renderHydratable(fixture("server",source,{visible}),{}));
  const stop=hydration.hydrate(parent,fixture("hydration",source,{
    visible,capture:(el:Element|null)=>log.push(el)
  }),{});
  assert.equal(log.length,0);
  visible.set(true);
  const span=parent.querySelector("span")!;
  assert.equal(span.textContent,"Details");
  visible.set(false);stop();
  assert.deepEqual(log,[span,null]);
});

test("component ref props are forwarded explicitly and never serialized",()=>{
  const source='const Field=props=><input ref={props.ref}/>; const App=()=> <Field ref={field}/>';
  const field={current:null as Element|null};
  const markup=server.renderToString(fixture("server",source,{field}),{});
  assert.equal(markup,"<input>");
  assert.equal(field.current,null);
  const parent=root();
  const stop=dom.mount(parent,fixture("dom",source,{field}),{});
  assert.equal(field.current,parent.querySelector("input"));
  stop();assert.equal(field.current,null);
});
