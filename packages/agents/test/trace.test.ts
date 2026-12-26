import {test} from "node:test";
import assert from "node:assert/strict";
import {createAI,createAITraceStore} from "@rivunex/ai";
import {createAgent,createWorkflow,defineTool,aiPlanner} from "@rivunex/agents";

test("workflow, node, agent, planner, model and authorized tool spans share a hierarchy",async()=>{
  const trace=createAITraceStore();
  const lookup=defineTool({name:"lookup",description:"sample",parse:()=> "private-input",authorize:()=>true,approvalRequired:false,run:()=> "private-observation"});
  const ai=createAI({model:"fixture",provider:{async generate(request){
    // deterministic planner: first step uses a tool, second returns a final answer.
    const body=JSON.parse(request.messages.at(-1)!.content);
    return {text:JSON.stringify(body.step===1?{type:"tool",name:"lookup",input:"sensitive"}:{type:"final",text:"private-summary"}),usage:{inputTokens:3,outputTokens:1}};
  }}});
  const agent=createAgent({tools:[lookup],plan:aiPlanner(ai)});
  const workflow=createWorkflow({nodes:[{name:"analyst",agent},{name:"review",agent:createAgent({plan:async()=>({decision:{type:"final",text:"private-review"}})}),dependsOn:["analyst"],task:({dependencies})=>dependencies[0].text}]});
  const result=await workflow.run("private-task",{trace});
  assert.equal(result.nodes[1].text,"private-review");
  const list=trace.entries(),root=list[0];
  assert.equal(root.kind,"workflow");assert.equal(root.status,"complete");
  assert.equal(root.metrics?.reportedTokens,8);
  for(const entry of list.slice(1))assert.ok(list.some(parent=>parent.id===entry.parentId));
  assert.ok(list.every(e=>e.status==="complete"));
  assert.equal(trace.summary().modelCalls,2);assert.equal(trace.summary().reportedInputTokens,6);
  assert.equal(trace.summary().toolCalls,1);
  assert.doesNotMatch(JSON.stringify(list),/private-|sensitive/);
});

test("tool denial marks tool, agent, workflow node and workflow without executing tool",async()=>{
  const trace=createAITraceStore();let executions=0;
  const tool=defineTool({name:"write",description:"sample",parse:()=>1,authorize:()=>false,run:()=>{executions++;return true;}});
  const agent=createAgent({tools:[tool],plan:async()=>({decision:{type:"tool",name:"write",input:1}})});
  await assert.rejects(createWorkflow({nodes:[{name:"worker",agent}]}).run("task",{trace}),/denied/);
  assert.equal(executions,0);
  assert.deepEqual(trace.entries().filter(e=>e.kind!=="step").map(e=>[e.kind,e.status]),[["workflow","denied"],["node","denied"],["agent","denied"],["tool","denied"]]);
});

test("workflow cancellation propagates through planner and agent; no subsequent nodes",async()=>{
  const trace=createAITraceStore(),controller=new AbortController();
  let release!:()=>void;
  const waiting=new Promise<void>(resolve=>{release=resolve;});
  const agent=createAgent({plan:async()=>{await waiting;return {decision:{type:"final",text:"ignored"}};}});
  const workflow=createWorkflow({nodes:[{name:"first",agent},{name:"second",agent}]});
  const promise=workflow.run("task",{trace,signal:controller.signal});
  controller.abort();release();
  await assert.rejects(promise,/cancelled/);
  assert.ok(trace.entries().every(e=>e.status==="cancelled"));
  assert.ok(!trace.entries().some(e=>e.name==="second"));
});
