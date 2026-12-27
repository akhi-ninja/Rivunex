import {test} from "node:test";
import assert from "node:assert/strict";
import {createAITraceStore} from "@rivunex/ai";
import {createAIPolicy,createAIAuditLog,allowTools} from "@rivunex/ai/server";
import {createAgent,defineTool,type AgentDecision} from "@rivunex/agents";

test("central tool policy denies before parse, tool authorization or execution",async()=>{
  let parsed=0,authorized=0,executed=0;
  const tool=defineTool({name:"write",description:"sample",parse:()=>{parsed++;return 1;},authorize:()=>{authorized++;return true;},approvalRequired:false,run:()=>{executed++;return 1;}});
  const audit=createAIAuditLog(),trace=createAITraceStore();
  const policy=createAIPolicy({name:"read_only",toolRules:[allowTools("read_allowlist",["read"])],audit});
  const agent=createAgent({tools:[tool],plan:async()=>({decision:{type:"tool",name:"write",input:"private-data"}}),policy});
  await assert.rejects(agent.run("private task",undefined,trace),/agent policy/);
  assert.deepEqual([parsed,authorized,executed],[0,0,0]);assert.equal(audit.entries()[0].decision,"deny");
  assert.doesNotMatch(JSON.stringify(audit.entries()),/private-data|private task/);
  assert.deepEqual(trace.entries().map(e=>[e.kind,e.status]),[["agent","denied"],["step","complete"],["tool","denied"],["guardrail","denied"]]);
});

test("central allow does not bypass per-tool authorization or human approval",async()=>{
  let executed=0;
  const policy=createAIPolicy({name:"policy",toolRules:[allowTools("allowed",["write"])]});
  const make=(authorize:()=>boolean)=>defineTool({name:"write",description:"write",parse:()=>1,authorize,run:()=>{executed++;return 1;}});
  const plan=async():Promise<AgentDecision>=>({decision:{type:"tool",name:"write",input:1}});
  await assert.rejects(createAgent({tools:[make(()=>false)],plan,policy,approve:()=>true}).run("task"),/authorization denied/);
  await assert.rejects(createAgent({tools:[make(()=>true)],plan,policy}).run("task"),/approval denied/);
  assert.equal(executed,0);
});

test("required policy audit failure prevents operation; allowed tool remains functional",async()=>{
  let executions=0;
  const tool=defineTool({name:"read",description:"read",parse:()=>1,authorize:()=>true,approvalRequired:false,run:()=>{executions++;return 42;}});
  const make=(policy:ReturnType<typeof createAIPolicy>)=>createAgent({tools:[tool],policy,plan:async ctx=>({decision:ctx.observations.length?{type:"final",text:"done"}:{type:"tool",name:"read",input:1}})});
  await assert.rejects(make(createAIPolicy({name:"audit",audit:{record(){throw Error("private outage");}}})).run("task"),/agent policy/);assert.equal(executions,0);
  const audit=createAIAuditLog();
  const result=await make(createAIPolicy({name:"allowed",toolRules:[allowTools("read",["read"])],audit})).run("task");
  assert.equal(result.text,"done");assert.equal(executions,1);assert.equal(audit.entries()[0].decision,"allow");
});
