import {test} from "node:test";
import assert from "node:assert/strict";
import {summarize,compareReports,checkCounterBudget} from "./statistics.mjs";
test("summary does not reorder source samples",()=>{const samples=[4,1,3,2];assert.deepEqual(summarize(samples),{min:1,median:2.5,p95:4,max:4});assert.deepEqual(samples,[4,1,3,2]);assert.throws(()=>summarize([]));assert.throws(()=>summarize([NaN]));});
test("comparison flags different environments and workloads",()=>{
 const baseline={version:1,environment:{node:"v22"},configuration:{samples:15},results:[{name:"a",operations:1,ms:{median:10}},{name:"b",operations:2,ms:{median:2}}]};
 const current={...baseline,environment:{node:"v24"},results:[{name:"a",operations:1,ms:{median:15}},{name:"b",operations:3,ms:{median:1}}]};
 assert.deepEqual(compareReports(baseline,current),{sameReportedEnvironment:false,measurements:[{name:"a",baselineMedianMs:10,currentMedianMs:15,changePercent:50}]});
});

test("bundle comparison sums all chunks independently of filenames",()=>{
 const before={version:1,configuration:{bundle:"counter"},environment:{},results:[],
   bundles:[{name:"before.js",rawBytes:300,gzipBytes:150,brotliBytes:100}]};
 const after={...before,bundles:[
   {name:"main.js",rawBytes:180,gzipBytes:95,brotliBytes:70},
   {name:"chunk.js",rawBytes:100,gzipBytes:50,brotliBytes:31}
 ]};
 assert.deepEqual(compareReports(before,after).bundleDeltaBytes,{rawBytes:-20,gzipBytes:-5,brotliBytes:1});
 assert.equal(compareReports(before,{...after,configuration:{bundle:"other"}}).bundleDeltaBytes,undefined);
});

test("counter budget accepts the limits and rejects missing or oversized metrics",()=>{
  const sizes={rawBytes:6656,gzipBytes:2750,brotliBytes:2500};
  checkCounterBudget(sizes);
  for(const [metric,size] of Object.entries(sizes)){
    assert.throws(()=>checkCounterBudget({...sizes,[metric]:size+1}),new RegExp(metric));
    assert.throws(()=>checkCounterBudget({...sizes,[metric]:undefined}),new RegExp(metric));
  }
});
