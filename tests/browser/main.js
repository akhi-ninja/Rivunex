import {signal} from "@rivunex/core";
import {mount,element,text,each} from "@rivunex/runtime-dom";
import * as HYD from "@rivunex/hydration";
import {createRouter,createBrowserHistory} from "@rivunex/router";
import {RouterView,Link} from "@rivunex/router/dom";
import {Input,Button,Theme} from "@rivunex/ui/dom";
import "@rivunex/ui/theme.css";
import {auditDOM} from "@rivunex/a11y";
import {createOfflineQueue} from "@rivunex/offline";
import {indexedDBStorage} from "@rivunex/offline/indexeddb";
const count=signal(0),items=signal([{id:1,label:"First"},{id:2,label:"Second"}]),value=signal(""),error=signal("");
const router=createRouter({history:createBrowserHistory(window),routes:[{path:"/",name:"shell",children:[{path:"",name:"home"},{path:"details/:id",name:"details"}]}]});
const stop=mount(document.querySelector("#app"),()=>Theme({mode:"light",children:[
 element("h1",{},[text("Browser integration")]),
 element("p",{attrs:{id:"count"}},[text(()=>count())]),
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
]}),{});
await router.start();
const root=document.querySelector("#hydration");
const initial=await fetch("/hydration.html").then(r=>{if(!r.ok)throw Error("SSR fixture unavailable");return r.text();});
root.innerHTML=initial;
const original=root.querySelector("button");
const hydratedCount=signal(0),shown=signal(true);
const disposeHydration=HYD.hydrate(root,()=>HYD.element("section",{},[
 HYD.element("button",{attrs:{type:"button",id:"hydrated-button"},events:{click:()=>hydratedCount.update(n=>n+1)}},[HYD.text(()=> "Hydrated "+hydratedCount())]),
 HYD.element("button",{attrs:{type:"button",id:"toggle"},events:{click:()=>shown.update(v=>!v)}},[HYD.text("Toggle")]),
 HYD.when(shown,HYD.element("p",{attrs:{id:"branch"}},[HYD.text("Visible")]))
]),{});
window.fixture={
 audit:()=>auditDOM(document),
 reused:()=>original===root.querySelector("button"),
 disposeHydration,
 dispose(){disposeHydration();stop();router.dispose();},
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
