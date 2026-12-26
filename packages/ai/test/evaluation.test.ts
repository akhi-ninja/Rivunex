import {test} from "node:test";
import assert from "node:assert/strict";
import {createAITraceStore} from "@rivunex/ai";
import {runAIEvaluations,exactMatch,containsExpected,validJSON,type AIEvaluationCase} from "@rivunex/ai/server";
import {boundaryViolation} from "@rivunex/vite";

const cases:readonly AIEvaluationCase[]=[
  {name:"good",input:"private prompt",expected:"private output",required:true},
  {name:"bad",input:"other secret",expected:"different"}
];

test("evaluation gate computes pass rate, required checks, immutable metadata and trace hierarchy",async()=>{
  const trace=createAITraceStore();
  const report=await runAIEvaluations({cases,checks:[exactMatch()],run:async input=>input==="private prompt"?"private output":"wrong",minPassRate:0.5,trace});
  assert.equal(report.passRate,0.5);assert.equal(report.passed,1);assert.equal(report.failed,1);assert.equal(report.gatePassed,true);
  assert.deepEqual(report.cases.map(testCase=>[testCase.name,testCase.status]),[["good","pass"],["bad","fail"]]);
  assert.ok(Object.isFrozen(report)&&Object.isFrozen(report.cases)&&Object.isFrozen(report.cases[0].checks));
  assert.doesNotMatch(JSON.stringify(report),/private prompt|private output|other secret|wrong|different/);
  assert.deepEqual(trace.entries().map(e=>[e.kind,e.status]),[["evaluation","complete"],["evaluation","complete"],["evaluation","denied"]]);
  assert.equal(trace.entries()[1].parentId,trace.entries()[0].id);
  const bad=await runAIEvaluations({cases,checks:[exactMatch()],run:async()=> "different",minPassRate:0.5});
  assert.equal(bad.passRate,0.5);assert.equal(bad.gatePassed,false);
});

test("malformed JSON fails, custom evaluator exceptions error, and errors always fail the gate",async()=>{
  const json=validJSON("schema",v=>!!v&&typeof v==="object"&&(v as Record<string,unknown>).ok===true);
  const c=[{name:"case1",input:"x",expected:"ok"}];
  const first=await runAIEvaluations({cases:c,checks:[json,containsExpected()],run:async()=> '{"ok":true}'});
  assert.equal(first.gatePassed,true);assert.deepEqual(first.cases[0].checks.map(c=>c.status),["pass","pass"]);
  const second=await runAIEvaluations({cases:c,checks:[json],run:async()=> "malformed"});
  assert.equal(second.failed,1);assert.equal(second.gatePassed,false);
  const errors=await runAIEvaluations({cases:c,checks:[{name:"broken",check(){throw Error("private diagnostic");}}],run:async()=> "out",minPassRate:0});
  assert.equal(errors.errors,1);assert.equal(errors.gatePassed,false);assert.doesNotMatch(JSON.stringify(errors),/private diagnostic/);
});

test("invalid/duplicate fixture and check names are rejected before invoking runner",async()=>{
  let calls=0;
  const run=async()=>{calls++;return "unused";};
  await assert.rejects(runAIEvaluations({cases:[cases[0],cases[0]],checks:[exactMatch()],run}),/duplicate/);
  await assert.rejects(runAIEvaluations({cases,checks:[exactMatch(),exactMatch()],run}),/duplicate/);
  await assert.rejects(runAIEvaluations({cases,checks:[exactMatch()],run,minPassRate:1.1}),/threshold/);
  assert.equal(calls,0);
});

test("runner failures and oversized output are errors; later cases still run",async()=>{
  const report=await runAIEvaluations({cases,checks:[exactMatch()],run:async input=>{if(input==="private prompt")throw Error("private provider error");return "x".repeat(16);},maxOutputChars:10,minPassRate:0});
  assert.equal(report.errors,2);assert.equal(report.gatePassed,false);
  assert.doesNotMatch(JSON.stringify(report),/private provider error/);
});

test("evaluation cancellation skips later cases and fails release gate",async()=>{
  const controller=new AbortController(),trace=createAITraceStore();
  let release!:(output:string)=>void,calls=0;
  const waiting=new Promise<string>(resolve=>{release=resolve;});
  const promise=runAIEvaluations({cases,checks:[exactMatch()],run:async()=>{calls++;return waiting;},signal:controller.signal,trace,minPassRate:0});
  controller.abort();release("private output");
  const report=await promise;
  assert.equal(calls,1);assert.equal(report.cancelled,1);assert.equal(report.skipped,1);assert.equal(report.gatePassed,false);
  assert.deepEqual(trace.entries().map(e=>e.status),["cancelled","cancelled"]);
  assert.ok(boundaryViolation("/repo/packages/ai/dist/evaluation.server.js",false));
});
