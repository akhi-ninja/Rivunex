import {test} from "node:test";
import assert from "node:assert/strict";
import {createAgent,createWorkflow,defineTool,AgentError,type AgentResult,type WorkflowNode} from "@rivunex/agents";

const final=(text:string,reportedTokens=2):AgentResult=>({text,steps:1,toolCalls:0,reportedTokens,observations:[{tool:"private",output:"not forwarded"}]});
const runner=(fn:(task:string,signal?:AbortSignal)=>AgentResult|Promise<AgentResult>)=>({async run(task:string,signal?:AbortSignal){return fn(task,signal);}});

test("fixed DAG sorts dependencies, shares only direct summaries and returns bounded metadata",async()=>{
  const calls:string[]=[],events:string[]=[];
  const leaf=runner(task=>{calls.push(task);return final(task);});
  const workflow=createWorkflow({nodes:[
    {name:"summary",agent:leaf,dependsOn:["review","metrics"],task:({dependencies})=>{
      assert.deepEqual(dependencies.map(n=>n.name),["review","metrics"]);
      assert.ok(Object.isFrozen(dependencies)&&Object.isFrozen(dependencies[0]));
      assert.ok(!JSON.stringify(dependencies).includes("not forwarded"));
      return dependencies.map(n=>n.text).join("+");
    }},
    {name:"review",agent:leaf,dependsOn:["metrics"],task:({dependencies})=>"review:"+dependencies[0].text},
    {name:"metrics",agent:leaf},
    {name:"other",agent:leaf,task:({task})=>"other:"+task}
  ]});
  const result=await workflow.run("sales",{onProgress:event=>{events.push(event.name+":"+event.status);throw Error("observer");}});
  assert.deepEqual(calls,["sales","review:sales","review:sales+sales","other:sales"]);
  assert.deepEqual(result.nodes.map(n=>n.name),["metrics","review","summary","other"]);
  assert.equal(result.steps,4);assert.equal(result.toolCalls,0);assert.equal(result.reportedTokens,8);
  assert.ok(Object.isFrozen(result)&&Object.isFrozen(result.nodes));
  assert.deepEqual(events,["metrics:running","metrics:complete","review:running","review:complete","summary:running","summary:complete","other:running","other:complete"]);
});

test("invalid graph is rejected before any agent runs",()=>{
  const agent=runner(()=>final("ok"));
  const node=(name:string,dependsOn?:string[]):WorkflowNode=>({name,agent,dependsOn,task:()=>name});
  for(const nodes of [
    [],[node("a"),node("a")],[node("a",["absent"])],[node("a",["a"])],
    [node("a",["b"]),node("b",["a"])],[node("a",["b","b"]),node("b")],
    [{name:"a",agent,dependsOn:["b"]},node("b")],[node("invalid name")],
    Array.from({length:33},(_,i)=>node("a"+i))
  ])assert.throws(()=>createWorkflow({nodes}),AgentError);
});

test("registered agent authorization and approval remain enforced in workflows",async()=>{
  let executions=0;
  const tool=defineTool({name:"calculate",description:"Read metric",parse:()=>21,authorize:()=>true,run:n=>{executions++;return n*2;}});
  const agent=(approve?:()=>boolean)=>createAgent({tools:[tool],approve,plan:async c=>({
    decision:c.observations.length?{type:"final",text:String(c.observations[0].output)}:{type:"tool",name:"calculate",input:21},
    usage:{inputTokens:2,outputTokens:1}
  })});
  const follow=runner(task=>final(task));
  const make=(first:ReturnType<typeof createAgent>)=>createWorkflow({nodes:[{name:"metric",agent:first},{name:"review",agent:follow,dependsOn:["metric"],task:({dependencies})=>dependencies[0].text}]});
  await assert.rejects(make(agent()).run("metric"),/approval denied/);
  assert.equal(executions,0);
  const result=await make(agent(()=>true)).run("metric");
  assert.equal(executions,1);assert.equal(result.nodes[1].text,"42");assert.equal(result.toolCalls,1);
  assert.equal(result.reportedTokens,8);
});

test("fail-closed limits and malformed results stop subsequent nodes",async()=>{
  let later=0;
  const next=runner(()=>{later++;return final("next");});
  for(const options of [
    {maxOutputChars:2,agent:runner(()=>final("long"))},
    {maxReportedTokens:1,agent:runner(()=>final("ok",2))},
    {agent:runner(()=>({...final("ok"),reportedTokens:-1}))},
    {agent:runner(()=>{throw Error("private secret");})}
  ]){
    const {agent,...limits}=options;
    const workflow=createWorkflow({...limits,nodes:[{name:"a",agent},{name:"b",agent:next}]});
    const events:string[]=[];
    await assert.rejects(workflow.run("task",{onProgress:e=>events.push(e.status)}),e=>e instanceof AgentError&&!e.message.includes("private secret"));
    assert.deepEqual(events,["running","error"]);
  }
  assert.equal(later,0);
  const workflow=createWorkflow({nodes:[{name:"a",agent:next,task:()=>{throw Error("private");}}]});
  await assert.rejects(workflow.run("task"),/task mapping failed/);assert.equal(later,0);
});

test("cancellation prevents later nodes even when running agent ignores signal",async()=>{
  const controller=new AbortController();
  let resolve!:(result:AgentResult)=>void,later=0;
  const waiting=new Promise<AgentResult>(r=>{resolve=r;});
  const workflow=createWorkflow({nodes:[{name:"a",agent:runner(()=>waiting)},{name:"b",agent:runner(()=>{later++;return final("b");})}]});
  const events:string[]=[];
  const promise=workflow.run("task",{signal:controller.signal,onProgress:e=>events.push(e.status)});
  controller.abort();resolve(final("late"));
  await assert.rejects(promise,e=>e instanceof AgentError&&e.code==="cancelled");
  assert.deepEqual(events,["running","cancelled"]);assert.equal(later,0);
  await assert.rejects(workflow.run("task",{signal:controller.signal}),/cancelled/);
});

test("workflow configuration is snapshotted and simultaneous runs remain independent",async()=>{
  const dependencies=["first"];
  const first=runner(async task=>final(task));
  const second=runner(task=>final(task));
  const nodes:WorkflowNode[]=[{name:"first",agent:first},{name:"second",agent:second,dependsOn:dependencies,task:({dependencies})=>dependencies[0].text+"!"}];
  const workflow=createWorkflow({nodes});
  dependencies[0]="other";nodes.pop();
  const [a,b]=await Promise.all([workflow.run("A"),workflow.run("B")]);
  assert.equal(a.nodes[1].text,"A!");assert.equal(b.nodes[1].text,"B!");
});
