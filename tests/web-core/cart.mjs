import {createStore} from "@rivunex/store";
import {createRouter, createBrowserHistory} from "@rivunex/router";
import {mount, element as el, text, each, when} from "@rivunex/runtime-dom";

const cart=createStore(()=>({items:[{id:"Tea",price:3},{id:"Coffee",price:5}]}));
const items=cart.select(state=>state.items);
const total=cart.select(state=>state.items.reduce((sum,item)=>sum+item.price,0));
const router=createRouter({history:createBrowserHistory(window),routes:[
  {name:"cart",path:"/cart"}, {name:"review",path:"/review"}
]});
await router.start();
const button=(label,click)=>el("button",{attrs:{type:"button"},events:{click}},[text(label)]);
const stop=mount(document.querySelector("main"),()=>el("section",{},[
  el("h1",{},[text("Basket")]),
  el("output",{attrs:{"aria-label":"Total"}},[text(()=>"$"+total())]),
  button("Reverse",()=>cart.setState(s=>({items:[...s.items].reverse()}))),
  el("ul",{},[each(items,row=>row.id,row=>el("li",{},[
    el("label",{},[text(row().id+" note"),el("input")]),
    button("Remove "+row().id,()=>cart.setState(s=>({items:s.items.filter(x=>x.id!==row().id)})))
  ]))]),
  when(()=>router.state().match.name==="review",
    el("h2",{},[text("Review order")]),button("Review",()=>router.navigate("/review")))
]),{});
window.disposeCart=()=>{stop();router.dispose();cart.destroy();};
