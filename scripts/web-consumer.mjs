// Copied to the clean consumer so all imports resolve against packed artifacts.
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {signal} from "@rivunex/core";
import * as server from "@rivunex/runtime-server";
import * as client from "@rivunex/hydration";
import {createStore} from "@rivunex/store";
import {createMatcher} from "@rivunex/router";

const store=createStore(()=>({count:0}));
assert.equal(createMatcher([{name:"home",path:"/"}]).match("/").name,"home");
const html=server.renderHydratable(()=>server.element("button",{},[server.text(store.getState().count)]),{});
const {window}=new JSDOM("<main>"+html+"</main>");
try{
  const root=window.document.querySelector("main");
  const button=root.querySelector("button");
  const count=signal(0);
  const dispose=client.hydrate(root,()=>client.element("button",{events:{click:()=>{
    store.setState({count:store.getState().count+1});
    count.set(store.getState().count);
  }}},[client.text(count)]),{});
  assert.equal(root.querySelector("button"),button);
  button.click();
  assert.equal(button.textContent,"1");
  dispose();
  button.click();
  assert.equal(store.getState().count,1);
}finally{store.destroy();window.close();}
