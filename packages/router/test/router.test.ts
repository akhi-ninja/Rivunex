import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createMatcher,createMemoryHistory,createBrowserHistory,createRouter} from "@rivunex/router";
const routes=[{path:"/",name:"home"},{path:"/products",name:"products",children:[{path:":id",name:"product"},{path:"new",name:"new"}]},{path:"/docs/*rest",name:"docs"}];
test("static route beats parameter and nested chain is retained",()=>{
  const matcher=createMatcher(routes);
  assert.equal(matcher.match("/products/new").name,"new");
  const result=matcher.match("/products/caf%C3%A9?x=1#info");
  assert.equal(result.params.id,"café");assert.deepEqual(result.matched.map(x=>x.name),["products","product"]);
  assert.equal(result.search,"?x=1");assert.equal(result.hash,"#info");
});
test("wildcard, not found and malformed encodings",()=>{
  const m=createMatcher(routes);
  assert.equal(m.match("/docs/a/b").params.rest,"a/b");assert.equal(m.match("/docs").params.rest,"");
  assert.equal(m.match("/missing").name,null);assert.equal(m.match("/products/%ZZ").name,null);
});
test("named URL generation encodes parameters and query",()=>{
  const m=createMatcher(routes);
  assert.equal(m.href("product",{id:"a/b"},new URLSearchParams({q:"a b"})),"/products/a%2Fb?q=a+b");
  assert.throws(()=>m.href("product",{}),/Missing/);assert.throws(()=>m.href("product",{id:".."}),/Invalid/);
});
test("rejects external URLs and unsafe route definitions",()=>{
  const m=createMatcher(routes);
  for(const url of ["//evil.test","https://evil.test","/\\evil.test"])assert.throws(()=>m.match(url),/local/);
  assert.throws(()=>createMatcher([{name:"x",path:"/:__proto__"}]),/parameter/);
  assert.throws(()=>createMatcher([{name:"x",path:"/*rest/a"}]),/Wildcard/);
  assert.throws(()=>createMatcher([{name:"x",path:"/a"},{name:"x",path:"/b"}]),/Duplicate/);
});
test("request-local routers load nested data independently",async()=>{
  const config=[{path:"/item/:id",name:"item",load:({to}:import("@rivunex/router").NavigationContext)=>to.params.id}];
  const a=createRouter({routes:config,history:createMemoryHistory("/item/a")});
  const b=createRouter({routes:config,history:createMemoryHistory("/item/b")});
  await Promise.all([a.start(),b.start()]);assert.equal(a.state().data.item,"a");assert.equal(b.state().data.item,"b");a.dispose();b.dispose();
});
test("blocked guard leaves committed state and history unchanged",async()=>{
  const history=createMemoryHistory();
  const router=createRouter({history,routes:[...routes,{path:"/private",name:"private",guard:()=>false}]});
  assert.equal((await router.navigate("/private")).status,"blocked");assert.equal(history.read(),"/");assert.equal(router.state().match.name,"home");router.dispose();
});
test("superseded async navigation cannot commit",async()=>{
  let finish!:(value:string)=>void;
  const router=createRouter({routes:[...routes,{path:"/slow",name:"slow",load:()=>new Promise<string>(r=>{finish=r;})}]});
  const slow=router.navigate("/slow");await Promise.resolve();
  await router.navigate("/products/new");finish("stale");assert.equal((await slow).status,"superseded");assert.equal(router.state().match.name,"new");router.dispose();
});
test("memory history back and forward update router",async()=>{
  const history=createMemoryHistory();const router=createRouter({routes,history});
  await router.navigate("/products/new");history.back();assert.equal(router.state().match.name,"home");history.forward();assert.equal(router.state().match.name,"new");router.dispose();
});
test("browser history is bound to supplied window",()=>{
  const dom=new JSDOM("",{url:"https://example.test/"});
  const history=createBrowserHistory(dom.window as unknown as Window);
  history.push("/products/new");assert.equal(history.read(),"/products/new");history.replace("/docs");assert.equal(dom.window.location.pathname,"/docs");dom.window.close();
});
test("loader errors preserve committed route",async()=>{
  const router=createRouter({routes:[...routes,{name:"bad",path:"/bad",load:()=>{throw Error("bad");}}]});
  await assert.rejects(router.navigate("/bad"),/bad/);assert.equal(router.state().match.name,"home");assert.equal(router.pending(),false);router.dispose();
});
