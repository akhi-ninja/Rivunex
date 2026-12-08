import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "@rivunex/server";
import {defineAction,actionRoutes,validatedJSON} from "@rivunex/server/actions";
import {createActionClient,ActionClientError,defineContract} from "@rivunex/server/client";
const origin="https://example.test";
const contract=defineContract({input(value){if(typeof value!=="number"||!Number.isFinite(value))throw Error("private validator detail");return value;},output(value){if(typeof value!=="number"||!Number.isFinite(value))throw Error("bad output");return value;}});
const call=(body:string,headers:Record<string,string>={},method="POST")=>new Request(origin+"/_rivunex/actions/double",{method,headers:{"content-type":"application/json",origin,...headers},...(method==="GET"?{}:{body})});
function setup(authorize=()=>true,run=(n:number)=>n*2){
  const action=defineAction({name:"double",contract,authorize,run},origin);
  return createServer({routes:actionRoutes([action])});
}
test("authorized action validates input and returns typed envelope",async()=>{
  const result=await setup().fetch(call("21"));
  assert.equal(result.status,200);assert.deepEqual(await result.json(),{data:42});assert.equal(result.headers.get("cache-control"),"no-store");
});
test("origin, fetch metadata and authorization fail before mutation",async()=>{
  let runs=0;const app=setup(()=>true,n=>{runs++;return n;});
  const deniedHeaders:Record<string,string>[]=[{origin:"https://evil.test"},{origin:"null"},{"sec-fetch-site":"cross-site"}];
  for(const headers of deniedHeaders)assert.equal((await app.fetch(call("2",headers))).status,403);
  const noOrigin=new Request(origin+"/_rivunex/actions/double",{method:"POST",headers:{"content-type":"application/json"},body:"2"});
  assert.equal((await app.fetch(noOrigin)).status,403);
  assert.equal((await setup(()=>false).fetch(call("2"))).status,403);
  assert.equal((await app.fetch(call("",{},"GET"))).status,405);assert.equal(runs,0);
});
test("validation details are not exposed",async()=>{
  const response=await setup().fetch(call('"wrong"'));
  assert.equal(response.status,400);assert.doesNotMatch(await response.text(),/private validator/);
  const bad=await setup(()=>true,()=>NaN).fetch(call("1"));assert.equal(bad.status,500);assert.doesNotMatch(await bad.text(),/validation failed/);
});
test("action body limits and media type enforced",async()=>{
  const app=createServer({routes:actionRoutes([defineAction({name:"double",contract,authorize:()=>true,run:n=>n,maxBytes:2},origin)])});
  assert.equal((await app.fetch(call("123"))).status,413);
  assert.equal((await app.fetch(call("1",{"content-type":"text/plain"}))).status,415);
});
test("action client uses relative POST and validates response",async()=>{
  const app=setup();
  const invoke=createActionClient("double",contract);
  const transport:typeof fetch=async(input,init)=>{
    assert.equal(input,"/_rivunex/actions/double");assert.equal(init?.method,"POST");assert.equal(init?.credentials,"same-origin");assert.equal(init?.redirect,"error");
    const headers=new Headers(init?.headers);headers.set("origin",origin);
    return app.fetch(new Request(origin+String(input),{...init,headers}));
  };
  assert.equal(await invoke(6,{fetch:transport}),12);
  await assert.rejects(invoke(2,{fetch:async()=>new Response('{"data":"bad"}',{headers:{"content-type":"application/json"}})}),ActionClientError);
  await assert.rejects(invoke(2,{fetch:async()=>new Response("secret",{status:403})}),(e:unknown)=>e instanceof ActionClientError&&e.status===403&&!e.message.includes("secret"));
});
test("action registry rejects invalid and duplicate names",()=>{
  const action=defineAction({name:"double",contract,authorize:()=>true,run:n=>n},origin);
  assert.throws(()=>actionRoutes([action,action]),/duplicate/);
  assert.throws(()=>defineAction({name:"../bad",contract,authorize:()=>true,run:n=>n},origin),/name/);
});
test("general API request and response contract validation",async()=>{
  const app=createServer({routes:[{method:"POST",path:"/api/value",handler:validatedJSON(contract,n=>n+1)}]});
  const req=(body:string)=>new Request(origin+"/api/value",{method:"POST",headers:{"content-type":"application/json"},body});
  assert.equal(await (await app.fetch(req("3"))).json(),4);
  assert.equal((await app.fetch(req("null"))).status,400);
});
