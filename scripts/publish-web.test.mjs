import {test} from "node:test";
import assert from "node:assert/strict";
import {authorize,submit,reviewedWeb} from "./publish-web.mjs";
import {webNames} from "./web-core.mjs";

const approved={GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_REF:"refs/heads/main",
  GITHUB_REPOSITORY:"akhi-ninja/Rivunex",GITHUB_RUN_ATTEMPT:"1",NODE_AUTH_TOKEN:"test",
  GITHUB_SHA:"a".repeat(40),CANDIDATE_SHA:"a".repeat(40),APPROVAL:"publish web 1.0.0"};
test("require a new approval on the exact main commit",()=>{
  assert.equal(authorize(approved),false);
  assert.equal(authorize({...approved,APPROVAL:"resume web 1.0.0"}),true);
  for(const key of Object.keys(approved))assert.throws(()=>authorize({...approved,[key]:""}));
  assert.throws(()=>authorize({...approved,APPROVAL:"publish 0.1.0-alpha.2"}));
  assert.throws(()=>authorize({...approved,GITHUB_RUN_ATTEMPT:"2"}));
});

test("reject a substituted plan before reading any packages",async t=>{
  const {mkdtemp,writeFile,rm}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const dir=await mkdtemp(join(tmpdir(),"web-plan-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(join(dir,"release-plan.json"),"{}");
  await assert.rejects(reviewedWeb(dir,"0".repeat(64)),/digest mismatch/);
});

const items=webNames.map(name=>({name}));
function registry(){
  const state=new Map(),published=[];
  return {state,published,inspect:item=>state.get(item)??"not-visible",pause:async()=>{},
    publish(item){published.push(item);state.set(item,"matching");}};
}
test("inspect the entire set before making any write",async()=>{
  for(const status of ["matching","conflict","check-staging","unknown","review-latest","check-latest"]){
    const r=registry();
    r.state.set(items.at(-1),status);
    await assert.rejects(submit(items,r),/blocked/);
    assert.deepEqual(r.published,[]);
  }
});
test("stop for staging and resume only after matching prior submissions",async()=>{
  const r=registry();
  await assert.rejects(submit(items,{...r,publish(item){
    r.publish(item);
    if(item===items[1])r.state.set(item,"check-staging");
  }}),/check-staging/);
  assert.deepEqual(r.published,items.slice(0,2));
  await assert.rejects(submit(items,{...r,resume:true}),/blocked/);
  r.state.set(items[1],"matching");
  await submit(items,{...r,resume:true});
  assert.deepEqual(r.published,items);
});
test("stop before the next dependency on registry mismatch or delay",async()=>{
  for(const status of ["unknown","conflict","check-latest","not-visible"]){
    const r=registry();
    await assert.rejects(submit(items,{...r,publish(item){
      r.publish(item);r.state.set(item,status);
    }}),/verification stopped/);
    assert.deepEqual(r.published,[items[0]]);
  }
});
test("recheck every package after publication",async()=>{
  const r=registry();
  await assert.rejects(submit(items,{...r,publish(item){
    r.publish(item);
    if(item===items.at(-1))r.state.set(items[0],"conflict");
  }}),/Final registry/);
});
