import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer,json} from "@rivunex/server";
test("invalid response objects become sanitized HTTP errors",async()=>{
 const app=createServer({routes:[
  {method:"GET",path:"/network",handler:()=>Response.error()},
  {method:"GET",path:"/used",handler:async()=>{const r=json("private");await r.text();return r;}},
  {method:"GET",path:"/locked",handler:()=>{const r=json("private");r.body!.getReader();return r;}}
 ]});
 for(const path of ["/network","/used","/locked"]){
  const result=await app.fetch(new Request("https://example.test"+path));
  assert.equal(result.status,500);assert.deepEqual(await result.json(),{error:"Internal server error"});assert.equal(result.headers.get("cache-control"),"no-store");
 }
});
test("invalid normalized request path never dispatches",async()=>{
 let called=false;const app=createServer({routes:[{method:"GET",path:"/*rest",handler:()=>{called=true;return json("ok");}}]});
 const r=await app.fetch(new Request("https://example.test/a/..//other.example"));
 assert.equal(r.status,400);assert.equal(called,false);
});
