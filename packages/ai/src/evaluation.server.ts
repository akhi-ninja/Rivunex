import {AIError} from "./client.js";
import {startAITrace,finishAITrace,type AITraceContext} from "./trace.js";

export interface AIEvaluationCase {
  readonly name:string;
  readonly input:string;
  readonly expected:string;
  /** Required cases must pass regardless of the aggregate threshold. */
  readonly required?:boolean;
}
export interface AIEvaluationContext {
  readonly testCase:AIEvaluationCase;
  readonly output:string;
  readonly signal?:AbortSignal;
}
export interface AIEvaluationCheck {
  readonly name:string;
  readonly check:(context:AIEvaluationContext)=>boolean|Promise<boolean>;
}
export interface AIEvaluationOptions {
  readonly cases:readonly AIEvaluationCase[];
  readonly checks:readonly AIEvaluationCheck[];
  /** The application chooses a fixture or a real model; no provider is called automatically. */
  readonly run:(input:string,context:{readonly signal?:AbortSignal;readonly trace?:AITraceContext})=>Promise<string>;
  readonly minPassRate?:number;
  readonly maxCaseChars?:number;
  readonly maxOutputChars?:number;
  readonly signal?:AbortSignal;
  readonly trace?:AITraceContext;
}
export type AIEvaluationStatus="pass"|"fail"|"error"|"cancelled"|"skipped";
export interface AIEvaluationCheckResult {readonly name:string;readonly status:"pass"|"fail"|"error";}
export interface AIEvaluationCaseResult {
  readonly name:string;
  readonly required:boolean;
  readonly status:AIEvaluationStatus;
  readonly checks:readonly AIEvaluationCheckResult[];
  readonly durationMs:number;
}
export interface AIEvaluationReport {
  readonly cases:readonly AIEvaluationCaseResult[];
  readonly passed:number;
  readonly failed:number;
  readonly errors:number;
  readonly cancelled:number;
  readonly skipped:number;
  readonly passRate:number;
  readonly minPassRate:number;
  /** Errors, cancellation, skipped or required failures always fail the release gate. */
  readonly gatePassed:boolean;
}
const names=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
function identifier(value:unknown):value is string{return typeof value==="string"&&names.test(value);}
function bound(value:number,max:number,label:string){if(!Number.isSafeInteger(value)||value<1||value>max)throw new Error("Invalid "+label);return value;}
function active(signal?:AbortSignal){if(signal?.aborted)throw new AIError("aborted","Evaluation cancelled");}
function cancelled(error:unknown,signal?:AbortSignal){return signal?.aborted||error instanceof AIError&&error.code==="aborted";}

/** Exact, case-sensitive equality. No model judge. */
export function exactMatch(name="exact_match"):AIEvaluationCheck{
  if(!identifier(name))throw new Error("Invalid evaluation name");
  return Object.freeze({name,check:({testCase,output}:AIEvaluationContext)=>output===testCase.expected});
}
/** Case-sensitive substring. An empty expected string never passes. */
export function containsExpected(name="contains_expected"):AIEvaluationCheck{
  if(!identifier(name))throw new Error("Invalid evaluation name");
  return Object.freeze({name,check:({testCase,output}:AIEvaluationContext)=>testCase.expected.length>0&&output.includes(testCase.expected)});
}
/** Developer-owned schema predicate; invalid JSON fails instead of invoking the predicate. */
export function validJSON(name:string,validate:(value:unknown)=>boolean|Promise<boolean>):AIEvaluationCheck{
  if(!identifier(name)||typeof validate!=="function")throw new Error("Invalid JSON evaluation");
  return Object.freeze({name,async check({output}:AIEvaluationContext){
    let value:unknown;
    try{value=JSON.parse(output);}catch{return false;}
    return validate(value);
  }});
}

/** Sequential explicit regression runner with immutable metadata-only reports. */
export async function runAIEvaluations(options:AIEvaluationOptions):Promise<AIEvaluationReport>{
  const {run,signal,trace}=options;
  if(typeof run!=="function"||!Array.isArray(options.cases)||!options.cases.length||options.cases.length>128||
    !Array.isArray(options.checks)||!options.checks.length||options.checks.length>16)throw new Error("Invalid evaluation suite");
  const minPassRate=options.minPassRate??1;
  if(typeof minPassRate!=="number"||!Number.isFinite(minPassRate)||minPassRate<0||minPassRate>1)throw new Error("Invalid evaluation pass threshold");
  const maxCase=bound(options.maxCaseChars??16000,100000,"evaluation case limit"),
    maxOutput=bound(options.maxOutputChars??32000,1000000,"evaluation output limit");
  const caseNames=new Set<string>(),checkNames=new Set<string>();
  // Snapshot and validate the complete suite before running any case.
  const cases:AIEvaluationCase[]=[];
  for(const testCase of options.cases){
    if(!testCase||!identifier(testCase.name)||caseNames.has(testCase.name)||typeof testCase.input!=="string"||
      !testCase.input.trim()||testCase.input.length>maxCase||typeof testCase.expected!=="string"||testCase.expected.length>maxCase||
      testCase.required!==undefined&&typeof testCase.required!=="boolean")throw new Error("Invalid or duplicate evaluation case");
    caseNames.add(testCase.name);cases.push(Object.freeze({name:testCase.name,input:testCase.input,expected:testCase.expected,required:testCase.required??false}));
  }
  const checks:AIEvaluationCheck[]=[];
  for(const check of options.checks){
    if(!check||!identifier(check.name)||checkNames.has(check.name)||typeof check.check!=="function")throw new Error("Invalid or duplicate evaluation check");
    checkNames.add(check.name);checks.push(Object.freeze({name:check.name,check:check.check}));
  }
  const root=startAITrace(trace,"evaluation","suite");
  const results:AIEvaluationCaseResult[]=[];
  let stopped=false;
  for(const testCase of cases){
    if(stopped||signal?.aborted){
      stopped=true;results.push(Object.freeze({name:testCase.name,required:!!testCase.required,status:"skipped",checks:Object.freeze([]),durationMs:0}));continue;
    }
    const span=startAITrace(root,"evaluation",testCase.name),start=performance.now();
    const outcomes:AIEvaluationCheckResult[]=[];
    let status:AIEvaluationStatus="pass";
    try{
      active(signal);
      const output=await run(testCase.input,Object.freeze({signal,trace:span}));
      active(signal);
      if(typeof output!=="string"||output.length>maxOutput)throw new Error("Invalid evaluation output");
      const context=Object.freeze({testCase,output,signal});
      for(const check of checks){
        active(signal);
        let checkStatus:AIEvaluationCheckResult["status"];
        try{
          const result=await check.check(context);
          active(signal);
          checkStatus=result===true?"pass":result===false?"fail":"error";
        }catch(error){if(cancelled(error,signal))throw error;checkStatus="error";}
        outcomes.push(Object.freeze({name:check.name,status:checkStatus}));
        if(checkStatus==="error")status="error";
        else if(checkStatus==="fail"&&status!=="error")status="fail";
      }
      active(signal);
    }catch(error){
      if(cancelled(error,signal)){status="cancelled";stopped=true;}
      else status="error";
    }
    finishAITrace(span,status==="pass"?"complete":status==="cancelled"?"cancelled":status==="fail"?"denied":"error",{items:outcomes.length});
    results.push(Object.freeze({name:testCase.name,required:!!testCase.required,status,checks:Object.freeze(outcomes),durationMs:Math.max(0,performance.now()-start)}));
  }
  const count=(status:AIEvaluationStatus)=>results.filter(result=>result.status===status).length;
  const passed=count("pass"),failed=count("fail"),errors=count("error"),cancelledCount=count("cancelled"),skipped=count("skipped");
  const passRate=passed/cases.length;
  const gatePassed=passRate>=minPassRate&&errors===0&&cancelledCount===0&&skipped===0&&!results.some(result=>result.required&&result.status!=="pass")&&!signal?.aborted;
  finishAITrace(root,cancelledCount||skipped||signal?.aborted?"cancelled":errors?"error":gatePassed?"complete":"denied",{items:results.length});
  return Object.freeze({cases:Object.freeze(results),passed,failed,errors,cancelled:cancelledCount,skipped,passRate,minPassRate,gatePassed});
}
