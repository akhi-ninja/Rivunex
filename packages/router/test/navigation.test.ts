import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {onDispose} from "@rivunex/core";
import {createRouter,createMemoryHistory,type RouteRecord} from "@rivunex/router";
import {RouterView,Link,prefetchViews,type ViewEntry,type RouteView} from "@rivunex/router/dom";
import {mount,element,text} from "@rivunex/runtime-dom";

const routes:RouteRecord[]=[
  {name:"home",path:"/"},
  {name:"legacy",path:"/legacy",redirect:"/work/a"},
  {name:"work",path:"/work",children:[
    {name:"a",path:"a"},{name:"b",path:"b"}
  ]}
];
const tick=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
const fixture=()=>new JSDOM("<main></main>",{url:"https://example.test/"}).window.document.querySelector("main")!;

test("persistent layout preserves edits and focus while nested views change",async()=>{
  const root=fixture(), router=createRouter({history:createMemoryHistory("/work/a"),routes});
  let releases=0;
  const stop=mount(root,()=>RouterView(router,{views:{
    work:{layout:(state,outlet)=>{
      onDispose(()=>{releases++;});
      return element("section",{},[element("input"),text(()=>state().match.name),outlet]);
    }},
    a:{view:()=>text("first")},b:{view:()=>text("second")},home:{view:()=>text("home")}
  }}),{});
  await tick();
  const input=root.querySelector("input")!;
  input.value="draft";input.focus();
  await router.navigate("/work/b");await tick();
  assert.equal(root.querySelector("input"),input);
  assert.equal(root.ownerDocument.activeElement,input);
  assert.equal(input.value,"draft");assert.equal(root.textContent,"bsecond");
  assert.equal(releases,0);
  await router.navigate("/");await tick();
  assert.equal(root.textContent,"home");assert.equal(releases,1);
  stop();router.dispose();assert.equal(root.childNodes.length,0);
});

test("leave guards run inside out, skip shared parents and block loaders",async()=>{
  const calls:string[]=[], history=createMemoryHistory("/work/a");
  const router=createRouter({history,routes:[
    {path:"/work",name:"work",beforeLeave:()=>{calls.push("work");return false;},children:[
      {path:"a",name:"a",beforeLeave:()=>{calls.push("a");}},
      {path:"b",name:"b",beforeLeave:()=>{calls.push("b");}}
    ]},
    {path:"/",name:"home",load:()=>calls.push("load")}
  ]});
  await router.navigate("/work/b");
  assert.deepEqual(calls,["a"]);
  assert.equal((await router.navigate("/")).status,"blocked");
  assert.deepEqual(calls,["a","b","work"]);
  assert.equal(history.read(),"/work/b");assert.equal(router.pending(),false);router.dispose();
});

test("guarded prefetch shares redirected requests and leaves data and history alone",async()=>{
  let warm=0,loads=0;
  const router=createRouter({routes:[...routes,
    {path:"/to-data",name:"redirect",redirect:"/data"},
    {path:"/data",name:"data",load:()=>++loads,prefetch:()=>{warm++;}},
    {path:"/blocked",name:"blocked",guard:()=>false,prefetch:()=>{throw Error("blocked");}}
  ]});
  const initial=router.state();
  assert.deepEqual(await Promise.all([router.prefetch("/data"),router.prefetch("/to-data")]),[true,true]);
  assert.equal(await router.prefetch("/blocked"),false);
  assert.equal(warm,1);assert.equal(loads,0);assert.equal(router.state(),initial);
  await router.navigate("/data");assert.equal(loads,1);router.dispose();
});

test("navigation and disposal cancel background data work",async()=>{
  let aborted=0;
  const router=createRouter({routes:[...routes,{name:"slow",path:"/slow",prefetch:({signal})=>
    new Promise<void>((_,reject)=>signal.addEventListener("abort",()=>{aborted++;reject(Error("abort"));}))}]});
  const first=router.prefetch("/slow");await tick();await router.navigate("/work/a");
  assert.equal(await first,false);
  const second=router.prefetch("/slow");await tick();router.dispose();
  assert.equal(await second,false);assert.equal(aborted,2);
});

test("a data error reaches the closest ancestor and preserves the committed view",async()=>{
  const errors:unknown[]=[],problem=Error("load failed");
  const router=createRouter({routes:[{path:"/",name:"home"},{path:"/work",name:"work",
    onLoadError:e=>errors.push(e),children:[{name:"child",path:"child",load:()=>{throw problem;}}]}]});
  await assert.rejects(router.navigate("/work/child"),problem);
  assert.deepEqual(errors,[problem]);assert.equal(router.state().match.name,"home");router.dispose();
});

test("module prefetch shares in-flight and resolved work only within a router",async()=>{
  const router=createRouter({routes}), other=createRouter({routes}),root=fixture();
  let calls=0;
  const views:Record<string,ViewEntry>={a:{load:async()=>{calls++;return ()=>text("ready");}}};
  await Promise.all([prefetchViews(router,"/legacy",views),prefetchViews(router,"/work/a",views)]);
  await router.navigate("/legacy");
  const stop=mount(root,()=>RouterView(router,{views}),{});
  await tick();assert.equal(root.textContent,"ready");assert.equal(calls,1);
  await prefetchViews(other,"/work/a",views);assert.equal(calls,2);
  stop();router.dispose();other.dispose();
});

test("lazy route failure keeps the layout, uses nearest fallback and allows retry",async()=>{
  const root=fixture(),router=createRouter({routes,history:createMemoryHistory("/work/a")});
  let calls=0;
  const stop=mount(root,()=>RouterView(router,{views:{
    work:{layout:(_,outlet)=>element("section",{},[outlet]),error:()=>text("Try again")},
    a:{load:async()=>{if(!calls++)throw Error("network");return ()=>text("Ready");}}
  }}),{});
  await tick();const section=root.querySelector("section")!;
  assert.equal(section.textContent,"Try again");
  await router.navigate("/work/a");await tick();
  assert.equal(root.querySelector("section"),section);
  assert.equal(section.textContent,"Ready");assert.equal(calls,2);
  stop();router.dispose();
});

test("scroll restores on pop after rendering and resets native policy on disposal",async()=>{
  const root=fixture(),history=createMemoryHistory(),router=createRouter({routes,history});
  const win=root.ownerDocument.defaultView!;
  const positions:number[]=[];
  win.history.scrollRestoration="auto";
  Object.defineProperty(win,"scrollY",{value:235,writable:true});
  Object.defineProperty(win,"scrollTo",{value:(_x:number,y:number)=>positions.push(y)});
  let resolve!:(view:RouteView)=>void;
  const stop=mount(root,()=>RouterView(router,{restoreScroll:win,views:{
    home:{view:()=>text("home")},a:{load:()=>new Promise<RouteView>(r=>{resolve=r;})}
  }}),{});
  await tick();await router.navigate("/work/a");await tick();assert.deepEqual(positions,[]);
  resolve(()=>text("ready"));await tick();assert.deepEqual(positions,[0]);
  history.back();await tick();assert.deepEqual(positions,[0,235]);
  stop();router.dispose();assert.equal(win.history.scrollRestoration,"auto");
});

test("a superseded loader cannot report an obsolete error",async()=>{
  let reject!:(error:Error)=>void,errors=0;
  const router=createRouter({routes:[...routes,{path:"/slow",name:"slow",load:()=>new Promise((_,r)=>{reject=r;}),onLoadError:()=>{errors++;}}]});
  const slow=router.navigate("/slow");
  await router.navigate("/work/a");reject(Error("late"));
  assert.equal((await slow).status,"superseded");assert.equal(errors,0);router.dispose();
});

test("focus prefetch warms only requested resources without committing a navigation",async()=>{
  const root=fixture(),calls:string[]=[];
  const router=createRouter({routes:[...routes,{path:"/report",name:"report",
    guard:()=>{calls.push("guard");},prefetch:()=>{calls.push("warm");},load:()=>calls.push("load")}]});
  const views={report:{load:async()=>{calls.push("module");return ()=>text("ready");}}};
  const stop=mount(root,()=>Link(router,{label:"Report",to:"/report",prefetch:{views,data:true}}),{});
  root.querySelector("a")!.focus();await tick();
  assert.deepEqual(calls.sort(),["guard","module","warm"]);
  assert.equal(router.state().match.name,"home");stop();router.dispose();
});
