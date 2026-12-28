import {startAITrace,finishAITrace,type AITraceContext,type AITraceSpan,type AITraceOutcome} from "./trace.js";
import {AgentError,type AgentResult} from "./agents.server.js";

export interface WorkflowNodeResult {
  readonly name:string;
  readonly text:string;
  readonly steps:number;
  readonly toolCalls:number;
  readonly reportedTokens:number;
}
export interface WorkflowContext {
  readonly task:string;
  /** Only the explicitly declared, completed dependencies; never tool observations. */
  readonly dependencies:readonly WorkflowNodeResult[];
  readonly signal?:AbortSignal;
}
export interface WorkflowNode {
  readonly name:string;
  readonly agent:{run(task:string,signal?:AbortSignal,trace?:AITraceContext):Promise<AgentResult>};
  readonly dependsOn?:readonly string[];
  /** Required for dependent nodes: the application chooses what data crosses each edge. */
  readonly task?:(context:WorkflowContext)=>string;
}
export type WorkflowProgress=Readonly<{name:string;status:"running"|"complete"|"error"|"cancelled"}>;
export interface WorkflowOptions {
  readonly nodes:readonly WorkflowNode[];
  readonly maxTaskChars?:number;
  readonly maxOutputChars?:number;
  /** Aggregate reported tokens, checked after each node; not a hard billing limit. */
  readonly maxReportedTokens?:number;
  readonly trace?:AITraceContext;
}
export interface WorkflowRunOptions {
  readonly signal?:AbortSignal;
  readonly onProgress?:(event:WorkflowProgress)=>void;
  readonly trace?:AITraceContext;
}
export interface WorkflowResult {
  readonly nodes:readonly WorkflowNodeResult[];
  readonly steps:number;
  readonly toolCalls:number;
  readonly reportedTokens:number;
}

const namePattern=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const invalid=(message:string)=>new AgentError("invalid",message);
const limit=(message:string)=>new AgentError("limit",message);
function active(signal?:AbortSignal){
  if(signal?.aborted)throw new AgentError("cancelled","Workflow cancelled");
}
function bound(value:number,max:number){
  if(!Number.isSafeInteger(value)||value<1||value>max)throw invalid("Invalid workflow limit");
  return value;
}
function count(value:number){
  if(!Number.isSafeInteger(value)||value<0)throw invalid("Invalid agent result count");
  return value;
}
function add(a:number,b:number){return count(a+count(b));}
function checkedTask(task:string,max:number){
  if(typeof task!=="string"||!task.trim()||task.length>max)throw invalid("Invalid workflow task");
  return task;
}

/** Server-only, fixed DAG execution in deterministic dependency order. No retries or shared tool registry. */
export function createWorkflow(options:WorkflowOptions){
  if(!Array.isArray(options.nodes)||!options.nodes.length||options.nodes.length>32)throw invalid("Expected 1–32 workflow nodes");
  const maxTask=bound(options.maxTaskChars??16000,1000000);
  const maxOutput=bound(options.maxOutputChars??32000,1000000);
  const maxTokens=options.maxReportedTokens===undefined?undefined:bound(options.maxReportedTokens,Number.MAX_SAFE_INTEGER);
  type PlannedNode=Required<Pick<WorkflowNode,"name"|"agent"|"dependsOn">>&Pick<WorkflowNode,"task">;
  const nodes=new Map<string,PlannedNode>();
  for(const node of options.nodes){
    if(!node||typeof node.name!=="string"||!namePattern.test(node.name)||nodes.has(node.name)||typeof node.agent?.run!=="function"||(node.task!==undefined&&typeof node.task!=="function"))throw invalid("Invalid or duplicate workflow node");
    const dependencies=node.dependsOn??[];
    if(!Array.isArray(dependencies)||dependencies.length>32||dependencies.some(n=>typeof n!=="string"||!namePattern.test(n))||new Set(dependencies).size!==dependencies.length)throw invalid("Invalid workflow dependencies");
    if(dependencies.length&&!node.task)throw invalid("Dependent nodes require a task mapper");
    nodes.set(node.name,{name:node.name,agent:{run:node.agent.run.bind(node.agent)},dependsOn:Object.freeze([...dependencies]),task:node.task});
  }
  for(const node of nodes.values())for(const name of node.dependsOn)if(!nodes.has(name))throw invalid("Unknown workflow dependency");
  const order:PlannedNode[]=[];
  const visiting=new Set<string>(),visited=new Set<string>();
  function visit(name:string){
    if(visiting.has(name))throw invalid("Cyclic workflow dependencies");
    if(visited.has(name))return;
    visiting.add(name);
    const node=nodes.get(name)!;
    for(const dependency of node.dependsOn)visit(dependency);
    visiting.delete(name);visited.add(name);order.push(node);
  }
  for(const name of nodes.keys())visit(name);

  function outcome(error:unknown,signal?:AbortSignal):AITraceOutcome{
    return signal?.aborted||error instanceof AgentError&&error.code==="cancelled"?"cancelled":error instanceof AgentError&&error.code==="denied"?"denied":"error";
  }
  async function execute(task:string,runOptions:WorkflowRunOptions,span?:AITraceSpan):Promise<WorkflowResult>{
    const {signal,onProgress}=runOptions;
    const progress=(name:string,status:WorkflowProgress["status"])=>{try{void Promise.resolve(onProgress?.(Object.freeze({name,status}))).catch(()=>{});}catch{/* Diagnostics are not execution policy. */}};
    active(signal);checkedTask(task,maxTask);
    const results=new Map<string,WorkflowNodeResult>();
    let steps=0,toolCalls=0,reportedTokens=0,outputChars=0;
    for(const node of order){
      active(signal);progress(node.name,"running");
      const nodeSpan=startAITrace(span,"node",node.name);
      try{
        active(signal);
        const context=Object.freeze({task,dependencies:Object.freeze(node.dependsOn.map(name=>results.get(name)!)),signal});
        let input:string;
        try{input=node.task?node.task(context):task;}catch{throw invalid("Workflow task mapping failed");}
        checkedTask(input,maxTask);active(signal);
        const result=await node.agent.run(input,signal,nodeSpan);
        active(signal);
        if(!result||typeof result.text!=="string"||count(result.steps)<1||count(result.toolCalls)>result.steps)throw invalid("Invalid agent result");
        outputChars+=result.text.length;
        if(outputChars>maxOutput)throw limit("Workflow output limit exceeded");
        steps=add(steps,result.steps);toolCalls=add(toolCalls,result.toolCalls);reportedTokens=add(reportedTokens,result.reportedTokens);
        if(maxTokens!==undefined&&reportedTokens>maxTokens)throw limit("Workflow reported token budget exceeded");
        results.set(node.name,Object.freeze({name:node.name,text:result.text,steps:result.steps,toolCalls:result.toolCalls,reportedTokens:result.reportedTokens}));
        finishAITrace(nodeSpan,"complete",{steps:result.steps,toolCalls:result.toolCalls,reportedTokens:result.reportedTokens});
        progress(node.name,"complete");
      }catch(cause){
        finishAITrace(nodeSpan,outcome(cause,signal));
        if(signal?.aborted){progress(node.name,"cancelled");active(signal);}
        progress(node.name,"error");
        if(cause instanceof AgentError)throw cause;
        throw new AgentError("model-error","Workflow node failed");
      }
    }
    active(signal);
    return Object.freeze({nodes:Object.freeze([...results.values()]),steps,toolCalls,reportedTokens});
  }
  async function run(task:string,runOptions:WorkflowRunOptions={}):Promise<WorkflowResult>{
    const span=startAITrace(runOptions.trace??options.trace,"workflow","run");
    try{
      const result=await execute(task,runOptions,span);
      finishAITrace(span,"complete",{steps:result.steps,toolCalls:result.toolCalls,reportedTokens:result.reportedTokens});
      return result;
    }catch(error){finishAITrace(span,outcome(error,runOptions.signal));throw error;}
  }
  return Object.freeze({run});
}
