import {test} from "node:test";
import assert from "node:assert/strict";
import {webNames,webVersion} from "./web-core.mjs";
import {inspectWebPackage,passes} from "./web-registry.mjs";

const item={name:"@rivunex/core",integrity:"sha512-example"};
const pkg={name:item.name,version:webVersion,dist:{integrity:item.integrity}};
const inspect=(versions,latest)=>inspectWebPackage(item,async (url,options)=>{
  assert.equal(url,"https://registry.npmjs.org/@rivunex%2fcore");
  assert.equal(options.redirect,"error");
  assert.equal(options.headers,undefined);
  return Response.json({name:item.name,versions,"dist-tags":{latest,alpha:webVersion}});
});

test("stable verification requires the same bytes and latest tag",async()=>{
  const versions={[webVersion]:pkg};
  assert.equal(await inspect(versions,webVersion),"matching");
  assert.equal(await inspect(versions,"0.1.0"),"check-latest");
  assert.equal(await inspect({[webVersion]:{...pkg,dist:{integrity:"other"}}},webVersion),"conflict");
  assert.equal(await inspect({[webVersion]:null},webVersion),"unknown");
});

test("distinguish staging and possible latest downgrade from absence",async()=>{
  assert.equal(await inspect({"0.0.0-stage":{}}),"check-staging");
  assert.equal(await inspect({"0.1.0-alpha.1":{}},"0.1.0-alpha.1"),"version-absent");
  assert.equal(await inspect({"1.1.0":{}},"1.1.0"),"review-latest");
  assert.equal(await inspect({"0.1.0":{}}),"unknown");
  assert.equal(await inspect({},webVersion),"unknown");
});

test("scope and response errors cannot establish publication",async()=>{
  await assert.rejects(inspectWebPackage({...item,name:"@rivunex/native"}),/Expected verified/);
  for(const request of [async()=>{throw Error("offline");},async()=>new Response(null,{status:429}),
    async()=>Response.json({}),async()=>Response.json({name:item.name,versions:[],"dist-tags":{}})]){
    assert.equal(await inspectWebPackage(item,request),"unknown");
  }
  assert.equal(await inspectWebPackage(item,async()=>new Response(null,{status:404})),"not-visible");
});

test("require all ten distinct names and reject partial publication",()=>{
  const rows=webNames.map(name=>({name,status:"version-absent"}));
  rows[0].status="not-visible";
  assert.ok(passes(rows,"--preflight"));
  assert.ok(!passes(rows,"--require-published"));
  rows[0].status="unknown";
  assert.ok(!passes(rows,"--preflight"));
  assert.ok(passes(rows,"--report"));
  rows[0].status="matching";
  assert.ok(!passes(rows,"--preflight"));
  for(const row of rows)row.status="matching";
  assert.ok(passes(rows,"--require-published"));
  assert.ok(!passes(rows.slice(1),"--require-published"));
  rows[0]=rows[1];
  assert.ok(!passes(rows,"--require-published"));
});
