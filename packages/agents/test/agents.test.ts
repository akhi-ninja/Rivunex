import {test} from "node:test";
import assert from "node:assert/strict";
import {createAgent,defineTool,aiPlanner,AgentError,type Planner} from "@rivunex/agents";
import {createAI} from "@rivunex/ai";
import {boundaryViolation} from "@rivunex/vite";
const number=(v:unknown)=>{if(typeof v!=="number"||!Number.isFinite(v))throw Error("private validation");return v;};
const double=defineTool({name:"double",description:"Double a number",parse:number,authorize:()=>true,approvalRequired:false,run:n=>n*2});
const plan:Planner=async c=>({decision:c.observations.length?{type:"final",text:String(c.observations[0].output)}:{type:"tool",name:"double",input:21}});
test("multi-step agent executes registered typed tool",async()=>{
 const trace:string[]=[];const agent=createAgent({tools:[double],plan,onTrace:e=>trace.push(e.type)});
 const result=await agent.run("double 21");assert.equal(result.text,"42");assert.equal(result.steps,2);assert.equal(result.toolCalls,1);assert.deepEqual(trace,["step","tool","step","finish"]);
});
test("approval defaults to required and denies missing consent",async()=>{
 let runs=0;const tool=defineTool({name:"double",description:"test",parse:number,authorize:()=>true,run:n=>{runs++;return n*2;}});
 await assert.rejects(createAgent({tools:[tool],plan}).run("task"),/approval denied/);
 await assert.rejects(createAgent({tools:[tool],plan,approve:()=>false}).run("task"),/approval denied/);
 assert.equal(runs,0);assert.equal((await createAgent({tools:[tool],plan,approve:request=>request.input===21}).run("task")).text,"42");assert.equal(runs,1);
});
test("authorization cannot be bypassed by approval",async()=>{
 let ran=false;const tool=defineTool({name:"double",description:"test",parse:number,authorize:()=>false,run:n=>{ran=true;return n;}});
 await assert.rejects(createAgent({tools:[tool],plan,approve:()=>true}).run("task"),/authorization denied/);assert.equal(ran,false);
});
test("unknown tools and invalid input fail closed",async()=>{
 await assert.rejects(createAgent({plan}).run("task"),/not registered/);
 const invalid:Planner=async()=>({decision:{type:"tool",name:"double",input:"wrong"}});
 await assert.rejects(createAgent({tools:[double],plan:invalid}).run("task"),/Invalid tool input/);
 assert.throws(()=>createAgent({tools:[double,double],plan}),/Duplicate/);
});
test("step and tool-call limits prevent further side effects",async()=>{
 let runs=0;const tool=defineTool({name:"double",description:"test",parse:number,authorize:()=>true,approvalRequired:false,run:n=>{runs++;return n;}});
 const loop:Planner=async()=>({decision:{type:"tool",name:"double",input:1}});
 await assert.rejects(createAgent({tools:[tool],plan:loop,maxSteps:1}).run("task"),/execution limit/);assert.equal(runs,0);
 await assert.rejects(createAgent({tools:[tool],plan:loop,maxToolCalls:1}).run("task"),/execution limit/);assert.equal(runs,1);
});
test("reported token budget fails closed on missing or excessive usage",async()=>{
 await assert.rejects(createAgent({plan,maxReportedTokens:10}).run("task"),/usage unavailable/);
 const costly:Planner=async()=>({decision:{type:"final",text:"done"},usage:{inputTokens:10,outputTokens:10}});
 await assert.rejects(createAgent({plan:costly,maxReportedTokens:10}).run("task"),/budget exceeded/);
});
test("cancellation after approval prevents tool invocation",async()=>{
 const controller=new AbortController();let ran=false;const tool=defineTool({name:"double",description:"test",parse:number,authorize:()=>true,run:n=>{ran=true;return n;}});
 const agent=createAgent({tools:[tool],plan,approve:()=>{controller.abort();return true;}});
 await assert.rejects(agent.run("task",controller.signal),e=>e instanceof AgentError&&e.code==="cancelled");assert.equal(ran,false);
});
test("observations are bounded and JSON-only",async()=>{
 const tool=defineTool({name:"double",description:"test",parse:number,authorize:()=>true,approvalRequired:false,run:()=>({value:"x".repeat(100)})});
 await assert.rejects(createAgent({tools:[tool],plan,maxObservationChars:20}).run("task"),/data limit/);
});
test("AI SDK JSON planner integration",async()=>{
 let calls=0;const ai=createAI({model:"test",provider:{async generate(){calls++;return {text:calls===1?'{"type":"tool","name":"double","input":21}':'{"type":"final","text":"42"}',usage:{inputTokens:1,outputTokens:2}};}}});
 const result=await createAgent({tools:[double],plan:aiPlanner(ai),maxReportedTokens:10}).run("task");assert.equal(result.text,"42");assert.equal(result.reportedTokens,6);
});
test("agent execution is blocked by opt-in client boundary checks",()=>{
 assert.ok(boundaryViolation("@rivunex/agents",false));assert.ok(boundaryViolation("/repo/packages/agents/dist/index.js",false));assert.equal(boundaryViolation("@rivunex/agents",true),undefined);
});
