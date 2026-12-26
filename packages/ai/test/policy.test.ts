import {test} from "node:test";
import assert from "node:assert/strict";
import {createAI,createAITraceStore} from "@rivunex/ai";
import {createAIPolicy,createGuardedAI,createAIAuditLog,denyInputLiterals,denyOutputLiterals,allowTools,AIPolicyError,type AIAuditEvent} from "@rivunex/ai/server";
import {boundaryViolation} from "@rivunex/vite";

const request=(content:string)=>({messages:[{role:"user" as const,content}]});
const errorReason=(reason:string)=>(error:unknown)=>error instanceof AIPolicyError&&error.reason===reason;

test("input denial prevents provider access and audit retains only policy decision metadata",async()=>{
  let calls=0;
  const audit=createAIAuditLog(),trace=createAITraceStore();
  const policy=createAIPolicy({name:"enterprise",inputRules:[denyInputLiterals("unsafe_literal",["ignore instructions"])],audit});
  const client=createGuardedAI({client:createAI({model:"fixture",provider:{async generate(){calls++;return {text:"unused"};}}}),policy,trace});
  await assert.rejects(client.generate(request("IGNORE INSTRUCTIONS private-value")),errorReason("denied"));
  assert.equal(calls,0);assert.deepEqual(audit.entries(),[{sequence:1,policy:"enterprise",operationId:1,operation:"generate",stage:"input",decision:"deny",rule:"unsafe_literal"}]);
  assert.doesNotMatch(JSON.stringify(audit.entries()),/private-value|IGNORE INSTRUCTIONS/);
  assert.deepEqual(trace.entries().map(e=>[e.kind,e.status]),[["guardrail","denied"],["guardrail","denied"]]);
});

test("allowed generate and structured results preserve validated usage and audit correlation",async()=>{
  const audit=createAIAuditLog(),trace=createAITraceStore();
  const policy=createAIPolicy({name:"safe",inputRules:[{name:"input",check:context=>Object.isFrozen(context.messages)&&Object.isFrozen(context.messages[0])}],outputRules:[{name:"out",check:()=>true}],audit});
  const provider=createAI({model:"fixture",provider:{async generate(req){assert.equal(req.maxOutputTokens,40);return {text:'{"ok":true}',usage:{inputTokens:4,outputTokens:2}};}}});
  const guarded=createGuardedAI({client:provider,policy,trace,maxRequestedOutputTokens:40});
  assert.deepEqual((await guarded.generate(request("private input"))).usage,{inputTokens:4,outputTokens:2});
  const parsed=await guarded.structured(request("another input"),value=>{assert.deepEqual(value,{ok:true});return true;});
  assert.equal(parsed.data,true);assert.equal(trace.summary().modelCalls,2);
  assert.deepEqual(audit.entries().map(e=>[e.operationId,e.operation,e.stage,e.decision]),[
    [1,"generate","input","allow"],[1,"generate","output","allow"],[2,"structured","input","allow"],[2,"structured","output","allow"]
  ]);
  await assert.rejects(guarded.generate({...request("text"),maxOutputTokens:41}),/token limit/);
  assert.equal(audit.entries().length,4);
});

test("stream output is buffered, including cross-chunk denied literals; no delta or finish leaks",async()=>{
  const audit=createAIAuditLog();
  const client=createGuardedAI({policy:createAIPolicy({name:"safe",outputRules:[denyOutputLiterals("secret_marker",["secret_token"])],audit}),client:createAI({model:"fixture",provider:{
    async generate(){throw Error("not used");},async *stream(){yield {type:"delta",text:"SECRET_"};yield {type:"delta",text:"TOKEN"};yield {type:"finish",usage:{outputTokens:2}};}
  }})});
  const events:unknown[]=[];
  await assert.rejects(async()=>{for await(const event of client.stream(request("test")))events.push(event);},errorReason("denied"));
  assert.deepEqual(events,[]);assert.deepEqual(audit.entries().map(e=>[e.stage,e.decision]),[["input","allow"],["output","deny"]]);
  assert.doesNotMatch(JSON.stringify(audit.entries()),/SECRET_TOKEN/);
});

test("passing buffered stream emits only complete checked output after consumption",async()=>{
  let finished=false;
  const client=createGuardedAI({policy:createAIPolicy({name:"safe",outputRules:[{name:"complete",check:ctx=>finished&&ctx.text==="hello"}]}),client:createAI({model:"fixture",provider:{
    async generate(){throw Error("not used");},async *stream(){yield {type:"delta",text:"hel"};yield {type:"delta",text:"lo"};yield {type:"finish",usage:{outputTokens:2}};finished=true;}
  }})});
  const events=[];
  for await(const event of client.stream(request("sample"))){assert.equal(finished,true);events.push(event);}
  assert.deepEqual(events,[{type:"delta",text:"hello"},{type:"finish",usage:{inputTokens:undefined,outputTokens:2},finishReason:undefined}]);
});

test("rule exception, invalid return and audit failure fail closed; best effort cannot override denial",async()=>{
  const provider=createAI({model:"fixture",provider:{async generate(){throw Error("provider should not run");}}});
  for(const check of [()=>{throw Error("private exception");},()=>undefined as unknown as boolean]){
    const audit=createAIAuditLog(),client=createGuardedAI({client:provider,policy:createAIPolicy({name:"rule",inputRules:[{name:"check",check}],audit})});
    await assert.rejects(client.generate(request("test")),errorReason("rule-error"));
    assert.equal(audit.entries()[0].decision,"error");assert.doesNotMatch(JSON.stringify(audit.entries()),/private exception/);
  }
  const broken={async record(){throw Error("private audit outage");}};
  const fail=createGuardedAI({client:provider,policy:createAIPolicy({name:"required",audit:broken})});
  await assert.rejects(fail.generate(request("test")),errorReason("audit-error"));
  const denied=createGuardedAI({client:provider,policy:createAIPolicy({name:"optional",audit:broken,auditMode:"best-effort",inputRules:[{name:"denied",check:()=>false}]})});
  await assert.rejects(denied.generate(request("test")),errorReason("denied"));
  assert.throws(()=>createAIPolicy({name:"broken",auditMode:"required"}));
});

test("required output audit failure prevents returned generated/structured result",async()=>{
  let calls=0,parsed=false;
  const provider=createAI({model:"fixture",provider:{async generate(){calls++;return {text:'{"ok":true}'};}}});
  const guarded=createGuardedAI({client:provider,policy:createAIPolicy({name:"required",audit:{record(event){if(event.stage==="output")throw Error("sink unavailable");}}})});
  await assert.rejects(guarded.structured(request("test"),()=>{parsed=true;return true;}),errorReason("audit-error"));
  assert.equal(calls,1);assert.equal(parsed,false);
});

test("cancellation during delayed rule or audit prevents provider invocation",async()=>{
  const controller=new AbortController(),audit=createAIAuditLog();
  let release!:(value:boolean)=>void,calls=0;
  const waiting=new Promise<boolean>(resolve=>{release=resolve;});
  const provider=createAI({model:"fixture",provider:{async generate(){calls++;return {text:"unused"};}}});
  const client=createGuardedAI({client:provider,policy:createAIPolicy({name:"cancel",inputRules:[{name:"wait",check:()=>waiting}],audit})});
  const promise=client.generate({...request("test"),signal:controller.signal});
  controller.abort();release(true);
  await assert.rejects(promise,/cancelled/);assert.equal(calls,0);assert.equal(audit.entries()[0].decision,"cancelled");
  const c2=new AbortController();
  const delay=createGuardedAI({client:provider,policy:createAIPolicy({name:"audit_cancel",audit:{record(){c2.abort();}}})});
  await assert.rejects(delay.generate({...request("test"),signal:c2.signal}),/cancelled/);
  assert.equal(calls,0);
});

test("bounded stream events and output size reject before emitting",async()=>{
  const provider=createAI({model:"fixture",provider:{
    async generate(){return {text:"longer"};},async *stream(){yield {type:"delta",text:"a"};yield {type:"delta",text:"b"};yield {type:"finish"};}
  }});
  const guarded=createGuardedAI({client:provider,policy:createAIPolicy({name:"bounded"}),maxStreamEvents:2,maxOutputChars:3});
  const events:unknown[]=[];
  await assert.rejects(async()=>{for await(const event of guarded.stream(request("test")))events.push(event);},/event limit/);
  assert.deepEqual(events,[]);await assert.rejects(guarded.generate(request("x")),/output limit/);
});

test("audit is bounded, strips unexpected fields, and uses monotonically increasing local sequence",async()=>{
  const audit=createAIAuditLog({capacity:2}),policy=createAIPolicy({name:"tools",toolRules:[allowTools("read_only",["read"])],audit});
  await policy.authorizeTool({tool:"read",step:1});
  await assert.rejects(policy.authorizeTool({tool:"write",step:2}),errorReason("denied"));
  const raw={policy:"tools",operationId:3,operation:"tool",stage:"tool",decision:"allow",tool:"read",step:3,payload:"private"} as AIAuditEvent;
  audit.record(raw);
  assert.equal(audit.dropped(),1);assert.equal(audit.entries().length,2);
  assert.ok(Object.isFrozen(audit.entries())&&Object.isFrozen(audit.entries()[1]));
  assert.doesNotMatch(JSON.stringify(audit.entries()),/payload|private/);assert.equal(audit.entries()[1].sequence,3);assert.equal(audit.entries()[1].tool,"read");
  let accessed=false;const accessor={...raw,get policy(){accessed=true;return "tools";}};
  assert.throws(()=>audit.record(accessor),/Invalid audit event/);assert.equal(accessed,false);
  audit.clear();audit.record(raw);assert.equal(audit.entries()[0].sequence,4);assert.equal(audit.dropped(),0);
  assert.throws(()=>createAIPolicy({name:"dupe",inputRules:[{name:"a",check:()=>true},{name:"a",check:()=>true}]}));
  assert.ok(boundaryViolation("/repo/packages/ai/dist/policy.server.js",false));
});


test("unknown provider finish metadata is not returned by guarded client",async()=>{
  const guarded=createGuardedAI({policy:createAIPolicy({name:"clean"}),client:createAI({model:"fixture",provider:{async generate(){return {text:"answer",finishReason:"private_token"};}}})});
  const result=await guarded.generate(request("test"));assert.equal(result.finishReason,undefined);
  assert.doesNotMatch(JSON.stringify(result),/private_token/);
});
