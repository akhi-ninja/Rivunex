import {test} from "node:test";
import assert from "node:assert/strict";
import {summarize,compareReports} from "./statistics.mjs";
test("summary does not reorder source samples",()=>{const samples=[4,1,3,2];assert.deepEqual(summarize(samples),{min:1,median:2.5,p95:4,max:4});assert.deepEqual(samples,[4,1,3,2]);assert.throws(()=>summarize([]));assert.throws(()=>summarize([NaN]));});
test("comparison flags different environments and workloads",()=>{
 const baseline={version:1,environment:{node:"v22"},configuration:{samples:15},results:[{name:"a",operations:1,ms:{median:10}},{name:"b",operations:2,ms:{median:2}}]};
 const current={...baseline,environment:{node:"v24"},results:[{name:"a",operations:1,ms:{median:15}},{name:"b",operations:3,ms:{median:1}}]};
 assert.deepEqual(compareReports(baseline,current),{sameReportedEnvironment:false,measurements:[{name:"a",baselineMedianMs:10,currentMedianMs:15,changePercent:50}]});
});
