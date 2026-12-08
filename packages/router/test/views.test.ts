import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createRouter,createMemoryHistory,routeMeta} from "@rivunex/router";
import {RouterView,Link,prefetchViews} from "@rivunex/router/dom";
import {resolveServerView} from "@rivunex/router/server";
import {mount,element,text,fragment} from "@rivunex/runtime-dom";
import {renderToString,element as se,text as st} from "@rivunex/runtime-server";
const routes=[{path:"/",name:"home"},{path:"/old",name:"old",redirect:"/products/42"},{path:"/products",name:"products",meta:{title:"Products"},children:[{path:":id",name:"product",meta:{title:"Product"}}]}];
const tick=()=>new Promise<void>(r=>setTimeout(r,0));
test("redirects and metadata",async()=>{
  const router=createRouter({routes});await router.navigate("/old");
  assert.equal(router.state().match.url,"/products/42");assert.equal(routeMeta(router.state().match).title,"Product");router.dispose();
});
test("redirect loops reject",async()=>{
  const router=createRouter({routes:[{path:"/",name:"loop",redirect:"/"}]});
  await assert.rejects(router.start(),/loop/);router.dispose();
});
test("nested views and accessible links",async()=>{
  const doc=new JSDOM("<main></main>",{url:"https://example.test/"}).window.document;
  const root=doc.querySelector("main")!,router=createRouter({routes});
  const stop=mount(root,()=>fragment([Link(router,{to:"/products/42",label:"Product"}),RouterView(router,{views:{home:{view:()=>text("Home")},products:{view:(_s,outlet)=>element("section",{},[outlet])},product:{load:async()=>state=>text(state.match.params.id)}}})]),{});
  await tick();assert.match(root.textContent!,/Home/);root.querySelector("a")!.click();await tick();
  assert.equal(root.querySelector("section")!.textContent,"42");assert.equal(root.querySelector("a")!.getAttribute("aria-current"),"page");
  stop();router.dispose();assert.equal(root.textContent,"");
});
test("missing routes render fallback and late loaders cannot replace new view",async()=>{
  const doc=new JSDOM("<main></main>").window.document;const root=doc.querySelector("main")!,router=createRouter({routes});
  let resolve!: (v:()=>ReturnType<typeof text>)=>void;
  const stop=mount(root,()=>RouterView(router,{views:{home:{load:()=>new Promise<()=>ReturnType<typeof text>>(r=>{resolve=r;})}},loading:text("Loading"),notFound:text("Missing")}),{});
  await tick();await router.navigate("/missing");resolve(()=>text("Old"));await tick();assert.equal(root.textContent,"Missing");stop();router.dispose();
});
test("prefetch loads module without navigation",async()=>{
  const router=createRouter({routes});let count=0;
  await prefetchViews(router,"/products/42",{product:{load:async()=>{count++;return ()=>text("product");}}});assert.equal(count,1);assert.equal(router.state().match.name,"home");router.dispose();
});
test("server view resolves nested layout and not found",async()=>{
  const router=createRouter({routes,history:createMemoryHistory("/products/42")});
  const result=await resolveServerView(router,{products:(_s,outlet)=>se("main",{},[outlet]),product:state=>st(state.match.params.id)});
  assert.equal(result.status,200);assert.equal(renderToString(()=>result.mount,{}),"<main>42</main>");router.dispose();
  const missing=createRouter({routes,history:createMemoryHistory("/missing")});assert.equal((await resolveServerView(missing,{})).status,404);missing.dispose();
});
