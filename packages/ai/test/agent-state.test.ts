import {test} from "node:test";
import assert from "node:assert/strict";
import {effect} from "@rivunex/core";
import {createAgentRunState,type AgentRunContext} from "@rivunex/ai/reactive";
import {createAgent,createWorkflow} from "@rivunex/agents";

const parse=(value:unknown)=>{if(typeof value!=="string")throw Error("private");return value;};
test("reactive workflow progress and validated result integrate with existing agents",async()=>{
  const agent=createAgent({plan:async ({task})=>({decision:{type:"final",text:task+"!"}})});
  const workflow=createWorkflow({nodes:[{name:"first",agent},{name:"second",agent,dependsOn:["first"],task:({dependencies})=>dependencies[0].text}]});
  const state=createAgentRunState({run:async (task,{signal,report})=>(await workflow.run(task,{signal,onProgress:report})).nodes[1].text,parse});
  const statuses:string[]=[];
  const dispose=effect(()=>{statuses.push(state.status()+":"+state.progress().length);});
  assert.equal(await state.run("hello"),"complete");assert.equal(state.result(),"hello!!");
  assert.deepEqual(state.progress().map(e=>e.status),["running","complete","running","complete"]);
  assert.ok(statuses.includes("running:1"));assert.equal(statuses.at(-1),"complete:4");
  dispose();state.dispose();
});

test("replacement, cancelled runs and late progress never commit stale results",async()=>{
  const calls:{context:AgentRunContext;resolve:(value:unknown)=>void}[]=[];
  const state=createAgentRunState({run:(_task,context)=>new Promise(resolve=>calls.push({context,resolve})),parse});
  const old=state.run("old");const fresh=state.run("fresh");
  assert.ok(calls[0].context.signal.aborted);
  calls[0].context.report({name:"old",status:"running"});
  calls[1].context.report({name:"fresh",status:"running"});
  calls[1].resolve("new");calls[0].resolve("stale");
  assert.equal(await fresh,"complete");assert.equal(await old,"cancelled");assert.equal(state.result(),"new");
  assert.deepEqual(state.progress(),[{name:"fresh",status:"running"}]);
  const cancelled=state.run("cancel");state.cancel();calls[2].resolve("ignored");
  assert.equal(await cancelled,"cancelled");assert.equal(state.status(),"cancelled");assert.equal(state.result(),undefined);
  state.reset();assert.equal(state.status(),"idle");assert.deepEqual(state.progress(),[]);
  state.dispose();await assert.rejects(state.run("new"),/disposed/);
});

test("progress is bounded and stripped of payloads; invalid result and transport errors are sanitized",async()=>{
  const state=createAgentRunState({run:async (_task,{report})=>{
    report({name:"bad name",status:"running"});
    const leaked={name:"node",status:"running" as const,payload:"private"};
    for(let i=0;i<200;i++)report(leaked);
    return 42;
  },parse});
  assert.equal(await state.run("valid"),"error");assert.equal(state.error(),"Agent request failed");
  assert.equal(state.progress().length,128);assert.deepEqual(state.progress()[0],{name:"node",status:"running"});
  assert.ok(Object.isFrozen(state.progress())&&Object.isFrozen(state.progress()[0]));
  const failed=createAgentRunState({run:async()=>{throw Error("secret token");},parse});
  assert.equal(await failed.run("valid"),"error");assert.equal(failed.error(),"Agent request failed");
  await assert.rejects(failed.run(" "),/Invalid agent task/);
});
