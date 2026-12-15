import {signal,createResource,createForm,onMount} from "@rivunex/core";
import {createRuntimeInspector,mountRuntimePanel,child,errorBoundary,bindField,bindForm,Suspense,mount,element,text,each} from "@rivunex/runtime-dom";
import * as HYD from "@rivunex/hydration";
import {createRouter,createBrowserHistory} from "@rivunex/router";
import {RouterView,Link} from "@rivunex/router/dom";
import {Input,Button,Theme} from "@rivunex/ui/dom";
import "@rivunex/ui/theme.css";
import {auditDOM} from "@rivunex/a11y";
import {createStore,inspectStore,persistStore} from "@rivunex/store";
import {createOfflineQueue} from "@rivunex/offline";
import {indexedDBStorage} from "@rivunex/offline/indexeddb";
const count=signal(0),items=signal([{id:1,label:"First"},{id:2,label:"Second"}]),value=signal(""),error=signal("");
const router=createRouter({history:createBrowserHistory(window),routes:[{path:"/",name:"shell",children:[{path:"",name:"home"},{path:"details/:id",name:"details"}]}]});
let attempts=0;
const asyncEvents=[];
const inspector=createRuntimeInspector();
const recordReport=inspector.forComponent("Dashboard.Report");
const disposePanel=mountRuntimePanel(document.body,inspector);
const report=createResource(async key=>{
 if(++attempts===1)throw Error("offline");
 return key;
});
let panelAttempts=0;
const saved=signal("");
const profile=createForm({nickname:"",alerts:false},{
 validate:values=>({nickname:values.nickname.trim()?"":"Enter a nickname"}),
 onSubmit:values=>{saved.set(values.nickname+(values.alerts?" subscribed":" saved"));}
});
const nickname=profile.field("nickname");
const Counter=inspector.profile("Counter",()=>element("p",{attrs:{id:"count"}},[text(inspector.trackBinding("Counter","count",count))]));
const stop=mount(document.querySelector("#app"),inspector.profile("App",()=>Theme({mode:"light",children:[
 element("form",bindForm(profile),[
   element("label",{attrs:{htmlFor:"nickname"}},[text("Nickname")]),
   element("input",{...bindField(nickname,"nickname-error"),attrs:{id:"nickname"}}),
   element("span",{attrs:{id:"nickname-error",role:"alert"}},[text(nickname.error)]),
   element("label",{},[element("input",{...bindField(profile.field("alerts")),attrs:{type:"checkbox","aria-label":"Alerts"}}),text("Alerts")]),
   element("button",{attrs:{type:"submit"}},[text("Save profile")]),
   element("button",{attrs:{type:"reset"}},[text("Reset profile")]),
   element("output",{},[text(saved)])
 ]),
 errorBoundary(child(()=>{
   if(++panelAttempts===1)throw Error("unavailable");
   return element("p",{attrs:{id:"panel"}},[text("Panel restored")]);
 },{}),(_,retry)=>Button({label:"Retry panel",onPress:retry}),{onDiagnostic:inspector.forComponent("Dashboard.Panel")}),
 Suspense({
   pending:()=>{throw Error("failed loading view");},
   onDiagnostic:event=>{recordReport(event);asyncEvents.push(event);},
   load:signal=>report.load("Report ready",signal),
   error:(_,retry)=>Button({label:"Retry report",onPress:retry}),
   ready:value=>element("p",{},[text(value)])
 }),
 element("h1",{},[text("Browser integration")]),
 child(Counter,{}),
 Button({label:"Increment",onPress:()=>count.update(n=>n+1)}),
 Button({label:"Reverse",onPress:()=>items.set([...items()].reverse())}),
 element("ul",{attrs:{id:"rows"}},[each(items,item=>item.id,item=>element("li",{},[text(()=>item().label),element("input",{attrs:{"aria-label":"Edit "+item().label}})]))]),
 Input({id:"email",label:"Email",value,error,onChange:v=>{value.set(v);error.set(v.includes("@")?"":"Enter an email address");}}),
 Link(router,{to:"/details/42",label:"Details"}),
 RouterView(router, {
   restoreScroll:window,
   views: {
     shell: {layout: (_,outlet) => element("section",{},[
       element("input",{attrs:{"aria-label":"Layout draft"}}),outlet
     ])},
     home: {view: () => element("h2", {}, [text("Home screen")])},
     details: {load: async () => state => element("h2", {}, [text("Details " + state.match.params.id)])}
   }
 })
]})),{});
await router.start();
const root=document.querySelector("#hydration");
const initial=await fetch("/hydration.html").then(r=>{if(!r.ok)throw Error("SSR fixture unavailable");return r.text();});
const parsed=new DOMParser().parseFromString(initial,"text/html");
if(parsed.title!=="Streamed fixture"||parsed.querySelector('link[rel="canonical"]')?.href!=="https://example.org/fixture")
 throw Error("Missing streamed metadata");
const content=parsed.getElementById("app");
// Deliver the final marker separately to exercise early client startup.
const closing=content.lastChild;
closing.remove();
root.replaceChildren(...content.childNodes);
const original=root.querySelector("button");
const hydratedCount=signal(0),shown=signal(true);
const waiting=HYD.hydrateWhenReady(root,()=>HYD.element("section",{},[
 HYD.element("button",{attrs:{type:"button",id:"hydrated-button"},events:{click:()=>hydratedCount.update(n=>n+1)}},[HYD.text(()=> "Hydrated "+hydratedCount())]),
 HYD.element("button",{attrs:{type:"button",id:"toggle"},events:{click:()=>shown.update(v=>!v)}},[HYD.text("Toggle")]),
 HYD.when(shown,HYD.element("p",{attrs:{id:"branch"}},[HYD.text("Visible")]))
]),{});
root.append(closing);
const disposeHydration=await waiting;
const lazy=document.createElement("div");
document.body.append(lazy);
lazy.innerHTML='<!--rv:root:1--><button type="button"><!--rv:t-->Lazy 0<!--/rv:t--></button><!--/rv:root:1-->';
let finish;
const ready=new Promise(resolve=>{finish=resolve;});
const island=HYD.registerIsland(lazy,{
 strategy:"interaction",replayClicks:true,props:{},
 load:async()=>{
   await ready;
   return ()=>{
     const taps=signal(0);
     return HYD.element("button",{attrs:{type:"button"},events:{click:()=>taps.update(n=>n+1)}},[HYD.text(()=>"Lazy "+taps())]);
   };
 }
});
window.fixture={
 asyncEvents,
 rollbackInput(){
   const host=document.createElement("div");
   host.innerHTML='<!--rv:root:1--><input value="original"><!--/rv:root:1-->';
   document.body.append(host);
   try {
     const input=host.querySelector("input");
     input.value="user draft";
     input.focus();
     input.setSelectionRange(1,6);
     const failure=new Error("recovery failed"), diagnostics=[];
     try {
       HYD.hydrate(host,()=>{
         onMount(()=>{throw failure;});
         return HYD.text("replacement");
       },{},{mismatch:"remount",onDiagnostic:event=>diagnostics.push(event)});
       throw Error("Expected hydration rollback");
     } catch(error) {
       if(error!==failure)throw error;
     }
     return {diagnostics,same:host.querySelector("input")===input,focused:document.activeElement===input,
       value:input.value,start:input.selectionStart,end:input.selectionEnd};
   } finally {host.remove();}
 },
 finishLoad:async()=>{finish();await island.activate();},
 audit:()=>auditDOM(document),
 reused:()=>original===root.querySelector("button"),
 disposeHydration,
 dispose(){disposePanel();island.dispose();disposeHydration();stop();router.dispose();},
 preferences(save){
  const prefs=createStore(()=>({compact:false,draft:""}));
  const stop=persistStore(prefs,{
   storage:localStorage,key:"rv-prefs",version:1,deduplicate:true,
   encode:s=>s.compact,
   decode:(value,version)=>{
    if(version!==1||typeof value!=="boolean")throw Error("Bad preference");
    return {compact:value,draft:""};
   }
  });
  const log=inspectStore(prefs,{select:s=>({compact:s.compact})});
  if(save){
   prefs.setState({compact:true,draft:"temporary"});
   prefs.setState({compact:true,draft:"edited"});
  }
  const result={values:log.entries().map(e=>e.values.compact),draft:prefs.getState().draft};
  log.dispose();stop();prefs.destroy();
  return result;
 },
 async offline(){
  const storage=await indexedDBStorage(indexedDB,"rivunex-browser-test");
  try{
   await storage.removeItem("queue");
   const q=await createOfflineQueue({storage,key:"queue",online:()=>false,send:async()=>({status:"applied"})});
   await q.enqueue({id:"one",operation:"save",payload:{count:1}});
   const status=await q.sync();q.dispose();
   const seen=[];
   const next=await createOfflineQueue({storage,key:"queue",send:async m=>{seen.push(m.id);return {status:"applied"};}});
   const restored=next.items().length;await next.sync();const remaining=next.items().length;next.dispose();
   return {status,restored,remaining,seen};
  }finally{storage.close();}
 }
};
