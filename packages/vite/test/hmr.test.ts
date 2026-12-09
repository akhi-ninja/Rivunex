import {test} from "node:test";
import assert from "node:assert/strict";
import {rivunex} from "@rivunex/vite";
import type {HmrContext} from "vite";
test("explicit mode delegates updates to Vite; default retains full reload",()=>{
 const sent:unknown[]=[];
 const context={file:"/src/App.tsx",server:{ws:{send:(message:unknown)=>sent.push(message)}}} as unknown as HmrContext;
 for(const mode of ["explicit","reload"] as const){
  const hook=rivunex({hmr:mode}).handleHotUpdate;
  if(typeof hook!=="function")throw Error("Expected HMR hook");
  Reflect.apply(hook,{},[context]);
 }
 assert.deepEqual(sent,[{type:"full-reload",path:"*"}]);
});
