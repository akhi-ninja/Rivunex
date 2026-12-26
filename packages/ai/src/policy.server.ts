import {AIError,type AIClient,type GenerateOptions,type Message,type TextResult,type TextEvent,type Usage} from "./client.js";
import {startAITrace,finishAITrace,type AITraceContext,type AITraceSpan} from "./trace.js";

export type AIPolicyOperation="generate"|"structured"|"stream"|"tool";
export type AIPolicyStage="input"|"output"|"tool";
export type AIPolicyDecision="allow"|"deny"|"error"|"cancelled";
export interface AIAuditEvent {
  readonly policy:string;
  readonly operationId:number;
  readonly operation:AIPolicyOperation;
  readonly stage:AIPolicyStage;
  readonly decision:AIPolicyDecision;
  readonly rule?:string;
  readonly tool?:string;
  readonly step?:number;
}
export interface AIAuditSink {record(event:AIAuditEvent):void|Promise<void>;}
export interface AIAuditEntry extends AIAuditEvent {readonly sequence:number;}
export interface AIInputPolicyContext {
  readonly operation:Exclude<AIPolicyOperation,"tool">;
  readonly messages:readonly Message[];
  readonly maxOutputTokens?:number;
  readonly signal?:AbortSignal;
}
export interface AIOutputPolicyContext {
  readonly operation:Exclude<AIPolicyOperation,"tool">;
  readonly text:string;
  readonly usage?:Usage;
  readonly signal?:AbortSignal;
}
export interface AIToolPolicyContext {readonly tool:string;readonly step:number;readonly signal?:AbortSignal;}
export interface AIPolicyRule<Context> {
  readonly name:string;
  readonly check:(context:Context)=>boolean|Promise<boolean>;
}
export interface AIPolicyOptions {
  readonly name:string;
  readonly inputRules?:readonly AIPolicyRule<AIInputPolicyContext>[];
  readonly outputRules?:readonly AIPolicyRule<AIOutputPolicyContext>[];
  readonly toolRules?:readonly AIPolicyRule<AIToolPolicyContext>[];
  readonly audit?:AIAuditSink;
  /** When a sink is configured, required is the default. */
  readonly auditMode?:"required"|"best-effort";
  readonly trace?:AITraceContext;
}
export interface AIPolicyRun {
  input(context:Omit<AIInputPolicyContext,"operation">,trace?:AITraceContext):Promise<void>;
  output(context:Omit<AIOutputPolicyContext,"operation">,trace?:AITraceContext):Promise<void>;
}
export interface AIPolicy {
  begin(operation:Exclude<AIPolicyOperation,"tool">):AIPolicyRun;
  authorizeTool(context:AIToolPolicyContext,trace?:AITraceContext):Promise<void>;
}
export class AIPolicyError extends AIError {
  constructor(readonly reason:"denied"|"rule-error"|"audit-error",stage:AIPolicyStage){
    super(stage==="output"?"invalid-response":"invalid-request",reason==="denied"?"AI policy denied the operation":reason==="audit-error"?"AI policy audit failed":"AI policy check failed");
    this.name="AIPolicyError";
  }
}
const names=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const operations:readonly AIPolicyOperation[]=["generate","structured","stream","tool"];
const stages:readonly AIPolicyStage[]=["input","output","tool"];
const decisions:readonly AIPolicyDecision[]=["allow","deny","error","cancelled"];
function identifier(name:unknown):name is string{return typeof name==="string"&&names.test(name);}
function active(signal?:AbortSignal){if(signal?.aborted)throw new AIError("aborted","AI policy operation cancelled");}
function positive(value:number,max:number,label:string){if(!Number.isSafeInteger(value)||value<1||value>max)throw new AIError("invalid-request","Invalid "+label);return value;}
function enumValue<T extends string>(value:unknown,allowed:readonly T[]):value is T{return typeof value==="string"&&allowed.includes(value as T);}
function eventCopy(event:AIAuditEvent):AIAuditEvent{
  if(!event||typeof event!=="object"||![Object.prototype,null].includes(Object.getPrototypeOf(event)))throw new Error("Invalid audit event");
  function read(key:keyof AIAuditEvent):unknown{
    const field=Object.getOwnPropertyDescriptor(event,key);
    if(!field)return undefined;
    if(!("value" in field))throw new Error("Invalid audit event");
    return field.value;
  }
  const policy=read("policy"),operationId=read("operationId"),operation=read("operation"),stage=read("stage"),decision=read("decision"),
    rule=read("rule"),tool=read("tool"),step=read("step");
  if(!identifier(policy)||typeof operationId!=="number"||!Number.isSafeInteger(operationId)||operationId<1||
    !enumValue(operation,operations)||!enumValue(stage,stages)||!enumValue(decision,decisions)||(rule!==undefined&&!identifier(rule))||
    (operation==="tool")!==(stage==="tool"))throw new Error("Invalid audit event");
  if(stage==="tool"){
    if(!identifier(tool)||typeof step!=="number"||!Number.isSafeInteger(step)||step<1)throw new Error("Invalid audit tool metadata");
    return Object.freeze({policy,operationId,operation,stage,decision,...(rule?{rule}:{}),tool,step});
  }
  if(tool!==undefined||step!==undefined)throw new Error("Unexpected audit tool metadata");
  return Object.freeze({policy,operationId,operation,stage,decision,...(rule?{rule}:{})});
}

/** Bounded process-local metadata. Not a durable or tamper-evident audit system. */
export function createAIAuditLog(options:{capacity?:number}={}){
  const capacity=positive(options.capacity??256,4096,"audit capacity");
  let sequence=0,dropped=0;const entries:AIAuditEntry[]=[];
  return Object.freeze({
    record(event:AIAuditEvent){
      const copy=eventCopy(event);
      if(entries.length===capacity){entries.shift();dropped++;}
      entries.push(Object.freeze({...copy,sequence:++sequence}));
    },
    entries:()=>Object.freeze([...entries]),
    dropped:()=>dropped,
    clear(){entries.length=0;dropped=0;}
  });
}
function rules<Context>(list:readonly AIPolicyRule<Context>[]|undefined):readonly AIPolicyRule<Context>[]{
  if(list===undefined)return Object.freeze([]);
  if(!Array.isArray(list)||list.length>32)throw new Error("Invalid AI policy rules");
  const seen=new Set<string>();
  const copy:AIPolicyRule<Context>[]=[];
  for(const rule of list){
    if(!rule||!identifier(rule.name)||seen.has(rule.name)||typeof rule.check!=="function")throw new Error("Invalid or duplicate AI policy rule");
    seen.add(rule.name);copy.push(Object.freeze({name:rule.name,check:rule.check}));
  }
  return Object.freeze(copy);
}

/** Ordered checks, deny or error short-circuit; metadata-only audit before each boundary. */
export function createAIPolicy(options:AIPolicyOptions):AIPolicy{
  const {name,audit,trace}=options,mode=options.auditMode??"required";
  if(!identifier(name)||(mode!=="required"&&mode!=="best-effort")||(audit!==undefined&&typeof audit.record!=="function")||(options.auditMode==="required"&&!audit))throw new Error("Invalid AI policy options");
  const inputs=rules(options.inputRules),outputs=rules(options.outputRules),tools=rules(options.toolRules);
  let nextId=0;
  async function evaluate<C extends {readonly signal?:AbortSignal}>(operationId:number,operation:AIPolicyOperation,stage:AIPolicyStage,list:readonly AIPolicyRule<C>[],context:C,parent?:AITraceContext,tool?:{readonly tool:string;readonly step:number}){
    const span=startAITrace(parent??trace,"guardrail",stage);
    let decision:AIPolicyDecision="allow",ruleName:string|undefined;
    const {signal}=context;
    try{
      active(signal);
      for(const rule of list){
        ruleName=rule.name;
        let result:unknown;
        try{result=await rule.check(context);}catch{active(signal);decision="error";break;}
        active(signal);
        if(result===false){decision="deny";break;}
        if(result!==true){decision="error";break;}
        ruleName=undefined;
      }
    }catch{decision=signal?.aborted?"cancelled":"error";}
    const event=eventCopy({policy:name,operationId,operation,stage,decision,rule:ruleName,...tool});
    try{
      if(audit)await audit.record(event);
    }catch{
      if(mode==="required"){
        finishAITrace(span,"error");
        active(signal);throw new AIPolicyError("audit-error",stage);
      }
    }
    if(signal?.aborted||decision==="cancelled"){finishAITrace(span,"cancelled");active(signal);throw new AIError("aborted","AI policy operation cancelled");}
    if(decision==="deny"){finishAITrace(span,"denied");throw new AIPolicyError("denied",stage);}
    if(decision==="error"){finishAITrace(span,"error");throw new AIPolicyError("rule-error",stage);}
    finishAITrace(span,"complete");
  }
  function begin(operation:Exclude<AIPolicyOperation,"tool">):AIPolicyRun{
    if(operation!=="generate"&&operation!=="stream"&&operation!=="structured")throw new Error("Invalid AI policy operation");
    const id=++nextId;
    return Object.freeze({
      input:(context:Omit<AIInputPolicyContext,"operation">,parent?:AITraceContext)=>evaluate(id,operation,"input",inputs,Object.freeze({...context,operation}),parent),
      output:(context:Omit<AIOutputPolicyContext,"operation">,parent?:AITraceContext)=>evaluate(id,operation,"output",outputs,Object.freeze({...context,operation}),parent)
    });
  }
  async function authorizeTool(context:AIToolPolicyContext,parent?:AITraceContext){
    if(!identifier(context.tool)||!Number.isSafeInteger(context.step)||context.step<1)throw new AIPolicyError("rule-error","tool");
    await evaluate(++nextId,"tool","tool",tools,Object.freeze({tool:context.tool,step:context.step,signal:context.signal}),parent,{tool:context.tool,step:context.step});
  }
  return Object.freeze({begin,authorizeTool});
}
function literalSet(phrases:readonly string[]){
  if(!Array.isArray(phrases)||!phrases.length||phrases.length>64||phrases.some(p=>typeof p!=="string"||!p.trim()||p.length>256))throw new Error("Invalid policy literals");
  return Object.freeze(phrases.map(p=>p.normalize("NFKC").toLowerCase()));
}
function hits(text:string,phrases:readonly string[]){const normalized=text.normalize("NFKC").toLowerCase();return phrases.some(phrase=>normalized.includes(phrase));}
/** Deterministic literal heuristic for developer-owned phrases; not a general injection detector. */
export function denyInputLiterals(name:string,phrases:readonly string[]):AIPolicyRule<AIInputPolicyContext>{
  if(!identifier(name))throw new Error("Invalid rule name");const list=literalSet(phrases);
  return Object.freeze({name,check:(context:AIInputPolicyContext)=>!context.messages.some(message=>message.role!=="system"&&hits(message.content,list))});
}
export function denyOutputLiterals(name:string,phrases:readonly string[]):AIPolicyRule<AIOutputPolicyContext>{
  if(!identifier(name))throw new Error("Invalid rule name");const list=literalSet(phrases);
  return Object.freeze({name,check:(context:AIOutputPolicyContext)=>!hits(context.text,list)});
}
export function allowTools(name:string,allowed:readonly string[]):AIPolicyRule<AIToolPolicyContext>{
  if(!identifier(name)||!Array.isArray(allowed)||allowed.length>64||allowed.some(tool=>!identifier(tool)))throw new Error("Invalid tool allowlist");
  const set=new Set(allowed);
  return Object.freeze({name,check:(context:AIToolPolicyContext)=>set.has(context.tool)});
}
export interface GuardedAIOptions {
  readonly client:AIClient;
  readonly policy:AIPolicy;
  readonly maxInputChars?:number;
  readonly maxOutputChars?:number;
  readonly maxRequestedOutputTokens?:number;
  readonly maxStreamEvents?:number;
  readonly trace?:AITraceContext;
}
const finishCodes=new Set(["stop","length","content_filter","tool_calls","function_call","end_turn","max_tokens","stop_sequence","tool_use","pause_turn","refusal","STOP","MAX_TOKENS","SAFETY","RECITATION","OTHER","BLOCKLIST","PROHIBITED_CONTENT","SPII","MALFORMED_FUNCTION_CALL"]);
function finishCode(value:string|undefined){return value!==undefined&&finishCodes.has(value)?value:undefined;}
function copyUsage(value:Usage|undefined):Usage|undefined{
  if(value===undefined)return;
  if(!value||typeof value!=="object")throw new AIError("invalid-response","Invalid guarded usage");
  const {inputTokens,outputTokens}=value;
  for(const count of [inputTokens,outputTokens])if(count!==undefined&&(!Number.isSafeInteger(count)||count<0))throw new AIError("invalid-response","Invalid guarded usage");
  return Object.freeze({inputTokens,outputTokens});
}

/** Server-only AIClient wrapper; streaming output is buffered until the entire response passes. */
export function createGuardedAI(options:GuardedAIOptions):AIClient{
  const {client,policy,trace}=options;
  if(typeof client?.generate!=="function"||typeof client?.stream!=="function"||typeof policy?.begin!=="function")throw new Error("Invalid guarded AI options");
  const maxInput=positive(options.maxInputChars??100000,1000000,"guard input limit"),maxOutput=positive(options.maxOutputChars??100000,1000000,"guard output limit");
  const maxEvents=positive(options.maxStreamEvents??10000,100000,"guard event limit");
  const tokenLimit=options.maxRequestedOutputTokens===undefined?undefined:positive(options.maxRequestedOutputTokens,1000000,"guard token limit");
  function snapshot(input:GenerateOptions,span?:AITraceSpan):GenerateOptions{
    active(input.signal);
    if(!Array.isArray(input.messages)||!input.messages.length||input.messages.length>1000)throw new AIError("invalid-request","Invalid guarded messages");
    let chars=0;
    const messages:Message[]=[];
    for(const message of input.messages){
      if(!message||typeof message!=="object")throw new AIError("invalid-request","Invalid guarded message");
      const {role,content}=message;
      if(!["user","assistant","system"].includes(role)||typeof content!=="string")throw new AIError("invalid-request","Invalid guarded message");
      chars+=content.length;if(chars>maxInput)throw new AIError("limit","Guarded input limit exceeded");
      messages.push(Object.freeze({role,content}));
    }
    const maxOutputTokens=input.maxOutputTokens===undefined?tokenLimit:positive(input.maxOutputTokens,1000000,"requested token limit");
    if(tokenLimit!==undefined&&maxOutputTokens!==undefined&&maxOutputTokens>tokenLimit)throw new AIError("limit","Guarded requested token limit exceeded");
    return Object.freeze({messages:Object.freeze(messages),maxOutputTokens,signal:input.signal,trace:span});
  }
  function checked(result:TextResult):TextResult{
    if(!result||typeof result.text!=="string"||result.finishReason!==undefined&&typeof result.finishReason!=="string")throw new AIError("invalid-response","Invalid guarded response");
    if(result.text.length>maxOutput)throw new AIError("limit","Guarded output limit exceeded");
    return Object.freeze({text:result.text,usage:copyUsage(result.usage),finishReason:finishCode(result.finishReason)});
  }
  async function collect(input:GenerateOptions):Promise<TextResult>{
    let text="",count=0,finish:Extract<TextEvent,{type:"finish"}>|undefined;
    for await(const event of client.stream(input)){
      active(input.signal);
      if(++count>maxEvents)throw new AIError("limit","Guarded stream event limit exceeded");
      if(!event||finish)throw new AIError("invalid-response","Invalid guarded stream order");
      if(event.type==="delta"&&typeof event.text==="string"){
        if(text.length+event.text.length>maxOutput)throw new AIError("limit","Guarded output limit exceeded");
        text+=event.text;
      }else if(event.type==="finish")finish=Object.freeze({type:"finish",usage:copyUsage(event.usage),finishReason:event.finishReason});
      else throw new AIError("invalid-response","Invalid guarded stream event");
    }
    active(input.signal);if(!finish)throw new AIError("invalid-response","Guarded stream ended without finish");
    return checked({text,usage:finish.usage,finishReason:finish.finishReason});
  }
  async function execute(input:GenerateOptions,operation:Exclude<AIPolicyOperation,"tool">):Promise<TextResult>{
    const span=startAITrace(input.trace??trace,"guardrail",operation);
    try{
      const request=snapshot(input,span),run=policy.begin(operation);
      await run.input({messages:request.messages,maxOutputTokens:request.maxOutputTokens,signal:request.signal},span);
      active(request.signal);
      let response:TextResult;
      try{response=operation==="stream"?await collect(request):checked(await client.generate(request));}
      catch(error){active(request.signal);if(error instanceof AIError)throw error;throw new AIError("provider-error","Guarded provider request failed");}
      active(request.signal);
      await run.output({text:response.text,usage:response.usage,signal:request.signal},span);
      active(request.signal);
      finishAITrace(span,"complete");return response;
    }catch(error){
      finishAITrace(span,input.signal?.aborted||error instanceof AIError&&error.code==="aborted"?"cancelled":error instanceof AIPolicyError&&error.reason==="denied"?"denied":"error");
      throw error;
    }
  }
  async function generate(input:GenerateOptions){return execute(input,"generate");}
  async function* stream(input:GenerateOptions):AsyncGenerator<TextEvent>{
    const result=await execute(input,"stream");active(input.signal);
    yield {type:"delta",text:result.text};active(input.signal);
    yield {type:"finish",usage:result.usage,finishReason:result.finishReason};
  }
  async function structured<T>(input:GenerateOptions,parse:(value:unknown)=>T):Promise<{data:T;usage?:Usage}>{
    const result=await execute(input,"structured");active(input.signal);
    try{return {data:parse(JSON.parse(result.text)),usage:result.usage};}
    catch{throw new AIError("invalid-response","Invalid guarded structured output");}
  }
  return Object.freeze({generate,stream,structured});
}
