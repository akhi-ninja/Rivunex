import { test } from "node:test";
import assert from "node:assert/strict";
import { createComponentOwner, signal } from "@rivunex/core";
import { mountText,bindProperty,bindEvent,type HostRenderer } from "@rivunex/renderer";
type Node={text:string;props:Record<string,unknown>;events:Map<string,(event:unknown)=>void>};
const node=(text=""):Node=>({text,props:{},events:new Map()});
function host():HostRenderer<Node,Node[]> {
  return {
    createElement:()=>node(),createText:node,
    setText(n,v){n.text=v;},setProperty(n,k,v){n.props[k]=v;},
    insert(p,n,b){p.splice(b?p.indexOf(b):p.length,0,n);},
    remove(p,n){const i=p.indexOf(n);if(i>=0)p.splice(i,1);},
    listen(n,e,h){n.events.set(e,h);return()=>{n.events.delete(e);};}
  };
}
test("direct text binding preserves node identity and removes on disposal",()=>{
  const count=signal(0),owner=createComponentOwner(),parent:Node[]=[];
  const n=mountText(host(),parent,()=>String(count()),owner);
  count.set(4); assert.equal(parent[0],n);assert.equal(n.text,"4");
  owner.dispose();count.set(8);assert.equal(parent.length,0);assert.equal(n.text,"4");
});
test("property and event bindings clean up",()=>{
  const owner=createComponentOwner(),h=host(),n=node(),value=signal(1);let calls=0;
  bindProperty(h,n,"value",value,owner);
  const stop=bindEvent(h,n,"press",()=>{calls++;},owner);
  n.events.get("press")?.(null);value.set(2);assert.equal(n.props.value,2);
  stop();owner.dispose();value.set(3);
  assert.equal(n.events.size,0);assert.equal(calls,1);assert.equal(n.props.value,2);
});
test("failed initial binding removes inserted node",()=>{
  const owner=createComponentOwner(),parent:Node[]=[];
  assert.throws(()=>mountText(host(),parent,()=>{throw Error("read failed");},owner),/read failed/);
  assert.equal(parent.length,0);owner.dispose();
});
