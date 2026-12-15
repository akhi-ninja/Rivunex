import {test} from "node:test";
import assert from "node:assert/strict";
import {inspectPackage,inspectPlan} from "./registry-status.mjs";
import {baselineVersion,candidateVersion} from "./release-version.mjs";

const item={name:"@rivunex/core",integrity:"sha512-example"};
const published={dist:{integrity:item.integrity}};
const registry=(versions,alpha=candidateVersion)=>async url=>{
  assert.equal(url,"https://registry.npmjs.org/@rivunex%2fcore");
  return Response.json({name:item.name,versions,"dist-tags":{alpha}});
};

test("only matching integrity and alpha tag verify the candidate",async()=>{
  const versions={[baselineVersion]:published,[candidateVersion]:published};
  assert.deepEqual(await inspectPackage(item,registry(versions)),{baseline:true,status:"verified"});
  assert.equal((await inspectPackage(item,registry(versions,baselineVersion))).status,"check-tag");
  assert.equal((await inspectPackage({...item,integrity:"different"},registry(versions))).status,"conflict");
});

test("distinguish historical stage entries from a possible pending first publication",async()=>{
  const staged={"0.0.0-stage":published};
  assert.equal((await inspectPackage(item,registry(staged))).status,"check-staging");
  assert.deepEqual(await inspectPackage(item,registry({...staged,[baselineVersion]:published})),{baseline:true,status:"absent"});
});

test("outages and unrecognized metadata never establish absence or publication",async()=>{
  for(const request of [async()=>{throw Error("offline");},async()=>new Response(null,{status:429}),async()=>Response.json({})]){
    assert.deepEqual(await inspectPackage(item,request),{baseline:null,status:"unknown"});
  }
  assert.equal((await inspectPackage(item,async()=>new Response(null,{status:404}))).status,"not-visible");
  await assert.rejects(inspectPackage({...item,name:"other"}),/Unexpected package/);
  await assert.rejects(inspectPlan({packages:[]}),/Expected verified/);
});
