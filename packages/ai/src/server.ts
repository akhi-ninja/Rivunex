import {startAITrace,finishAITrace} from "./trace.js";
import {AIError,createAI,type AIClient,type AIOptions,type AIProvider,type ModelRequest,type TextEvent,type TextResult,type Usage} from "./client.js";
import {AIUnavailableError,httpFailure} from "./events.js";
/** A server-only adapter for an explicitly configured Chat Completions-compatible endpoint.
 * The endpoint and credentials must be trusted configuration, never request-controlled.
 */
export function chatCompletionsProvider(options:{endpoint:string;apiKey:string;fetch?:typeof fetch;maxResponseBytes?:number}):AIProvider{
  const endpoint=new URL(options.endpoint);
  if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.hash)throw new Error("Expected trusted HTTPS model endpoint");
  if(!options.apiKey||/[\r\n]/.test(options.apiKey))throw new Error("Invalid provider credential");
  const apiKey=options.apiKey,transport=options.fetch??globalThis.fetch;
  const max=options.maxResponseBytes??1048576;
  if(!Number.isSafeInteger(max)||max<1)throw new Error("Invalid response limit");
  async function generate(request:ModelRequest):Promise<TextResult>{
    const response=await transport(endpoint,{method:"POST",redirect:"error",signal:request.signal,headers:{authorization:"Bearer "+apiKey,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({model:request.model,messages:request.messages,max_tokens:request.maxOutputTokens,stream:false})});
    if(!response.ok){
      await response.body?.cancel().catch(()=>{});
      const error=httpFailure(response.status);
      if(error instanceof AIUnavailableError)throw error;
      throw new AIError("provider-error","Model endpoint rejected request");
    }
    const reader=response.body?.getReader();if(!reader)throw new AIError("invalid-response","Missing model response");
    let size=0,body="";const decoder=new TextDecoder("utf-8",{fatal:true});
    try{
      while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw new AIError("limit","Provider response limit exceeded");body+=decoder.decode(value,{stream:true});}
      body+=decoder.decode();
      const result=JSON.parse(body) as {choices?:{message?:{content?:unknown};finish_reason?:unknown}[];usage?:{prompt_tokens?:number;completion_tokens?:number}};
      const choice=result.choices?.[0];if(typeof choice?.message?.content!=="string")throw new AIError("invalid-response","Missing text response");
      return {text:choice.message.content,finishReason:typeof choice.finish_reason==="string"?choice.finish_reason:undefined,usage:result.usage?{inputTokens:result.usage.prompt_tokens,outputTokens:result.usage.completion_tokens}:undefined};
    }catch(error){await reader.cancel().catch(()=>{});if(error instanceof AIError)throw error;throw new AIError("invalid-response","Invalid model response");}
    finally{reader.releaseLock();}
  }
  return Object.freeze({generate});
}

export {openAIProvider,anthropicProvider,geminiProvider,localProvider,
  type CloudProviderOptions,type LocalProviderOptions} from "./providers.server.js";
export {createChatHandler,type ChatHandlerOptions} from "./handler.server.js";

export {AIUnavailableError} from "./events.js";

export interface ModelRoute {
  readonly name:string;
  readonly model:string;
  readonly provider:AIProvider;
}
export interface RoutingContext {
  readonly messageCount:number;
  readonly inputChars:number;
  readonly maxOutputTokens?:number;
}
export interface ModelAttempt {
  readonly requestId:number;
  readonly attempt:number;
  readonly mode:"generate"|"stream";
  readonly route:string;
  readonly model:string;
  readonly outcome:"complete"|"unavailable"|"error"|"cancelled";
  readonly durationMs:number;
  readonly usage?:Usage;
  readonly errorCode?:AIError["code"];
}
export interface ModelRouterOptions extends Pick<AIOptions,"maxInputChars"|"maxOutputChars"|"trace"> {
  readonly routes:readonly ModelRoute[];
  /** Trusted server policy; receives counts, never the message text. */
  readonly select?:(context:RoutingContext)=>string;
  /** Explicitly consent to sending the same request to another configured provider. */
  readonly fallbackOnUnavailable?:boolean;
  /** Synchronous metadata-only observer. Observer exceptions cannot change execution. */
  readonly onAttempt?:(event:ModelAttempt)=>void;
}

const names=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
function active(signal?:AbortSignal){
  if(signal?.aborted)throw new AIError("aborted","AI request cancelled");
}
function safeError(error:unknown,signal?:AbortSignal):AIError{
  if(signal?.aborted)return new AIError("aborted","AI request cancelled");
  if(error instanceof AIUnavailableError)return new AIUnavailableError();
  const code=error instanceof AIError?error.code:"provider-error";
  const messages={
    "aborted":"AI request cancelled","invalid-request":"Invalid AI request",
    "invalid-response":"Invalid model response","limit":"AI request limit exceeded",
    "provider-error":"AI provider request failed"
  };
  return Object.hasOwn(messages,code)?new AIError(code,messages[code]):new AIError("provider-error",messages["provider-error"]);
}

/** Server-only router with request-local routing and pre-output availability failover. */
export function createModelRouter(options:ModelRouterOptions):AIClient{
  if(!Array.isArray(options.routes)||options.routes.length<1||options.routes.length>16){
    throw new AIError("invalid-request","Expected 1–16 model routes");
  }
  const {select,onAttempt}=options,fallback=options.fallbackOnUnavailable===true;
  const limits={maxInputChars:options.maxInputChars,maxOutputChars:options.maxOutputChars};
  const routes=new Map<string,{name:string;model:string;client:AIClient}>();
  for(const route of options.routes){
    if(!route||typeof route.name!=="string"||!names.test(route.name)||routes.has(route.name)
      ||!route.provider||typeof route.provider.generate!=="function"){
      throw new AIError("invalid-request","Invalid or duplicate model route");
    }
    routes.set(route.name,Object.freeze({name:route.name,model:route.model,
      client:createAI({...limits,model:route.model,provider:route.provider})}));
  }
  const ordered=[...routes.values()];
  let nextId=0;
  function candidates(req:ModelRequest){
    active(req.signal);
    let selected=ordered[0];
    if(select){
      try{
        const name=select(Object.freeze({messageCount:req.messages.length,
          inputChars:req.messages.reduce((sum,m)=>sum+m.content.length,0),maxOutputTokens:req.maxOutputTokens}));
        const route=routes.get(name);
        if(!route)throw new Error();
        selected=route;
      }catch{throw new AIError("invalid-request","Model routing policy rejected request");}
    }
    active(req.signal);
    return fallback?[selected,...ordered.filter(route=>route!==selected)]:[selected];
  }
  function trace(event:ModelAttempt){
    try{void Promise.resolve(onAttempt?.(Object.freeze(event))).catch(()=>{});}catch{/* Diagnostics cannot change generation. */}
  }
  function outcome(error:AIError):ModelAttempt["outcome"]{
    return error.code==="aborted"?"cancelled":error instanceof AIUnavailableError?"unavailable":"error";
  }

  async function generate(req:ModelRequest):Promise<TextResult>{
    const plan=candidates(req),requestId=++nextId;
    for(let index=0;index<plan.length;index++){
      active(req.signal);
      const route=plan[index],start=performance.now();
      const info={requestId,attempt:index+1,mode:"generate" as const,route:route.name,model:route.model};
      const span=startAITrace(req.trace,"route",route.name);
      try{
        const result=await route.client.generate({...req,trace:undefined});
        finishAITrace(span,"complete",result.usage);
        trace({...info,outcome:"complete",durationMs:performance.now()-start,usage:result.usage});
        return result;
      }catch(cause){
        const error=safeError(cause,req.signal);
        finishAITrace(span,outcome(error));
        trace({...info,outcome:outcome(error),durationMs:performance.now()-start,errorCode:error.code});
        if(!(error instanceof AIUnavailableError)||index===plan.length-1)throw error;
      }
    }
    throw new AIUnavailableError();
  }

  async function* stream(req:ModelRequest):AsyncGenerator<TextEvent>{
    const plan=candidates(req),requestId=++nextId;
    for(let index=0;index<plan.length;index++){
      active(req.signal);
      const route=plan[index],start=performance.now();
      const info={requestId,attempt:index+1,mode:"stream" as const,route:route.name,model:route.model};
      const span=startAITrace(req.trace,"route",route.name);
      let emitted=false,reported=false,finish:Extract<TextEvent,{type:"finish"}>|undefined;
      try{
        for await(const event of route.client.stream({...req,trace:undefined})){
          if(event.type==="delta"){
            // Once anything crosses the boundary, never switch models mid-response.
            emitted=true;
            yield event;
          }else finish=event;
        }
        if(!finish)throw new AIError("invalid-response","Missing stream finish");
        active(req.signal);
        reported=true;
        finishAITrace(span,"complete",finish.usage);
        trace({...info,outcome:"complete",durationMs:performance.now()-start,usage:finish.usage});
        yield finish;
        return;
      }catch(cause){
        const error=safeError(cause,req.signal);
        reported=true;
        finishAITrace(span,outcome(error));
        trace({...info,outcome:outcome(error),durationMs:performance.now()-start,errorCode:error.code});
        if(emitted||!(error instanceof AIUnavailableError)||index===plan.length-1)throw error;
      }finally{
        // A consumer that closes the stream early is not a successful completion.
        if(!reported){finishAITrace(span,"cancelled");trace({...info,outcome:"cancelled",durationMs:performance.now()-start,errorCode:"aborted"});}
      }
    }
    throw new AIUnavailableError();
  }
  return createAI({...limits,model:"router",provider:{generate,stream},trace:options.trace});
}

export {createKnowledgeIndex,retrieveKnowledge,createRAG,type KnowledgeDocument,type KnowledgeHit,type KnowledgeSearchOptions,type KnowledgeRetriever,type KnowledgeIndexOptions,type KnowledgeContextOptions,type RAGOptions,type RAGSource,type RAGResult} from "./knowledge.server.js";
export {createAgentMemory,createInMemoryMemoryStorage,type AgentMemory,type MemoryStorage,type MemorySnapshot,type MemoryEntry,type AgentMemoryOptions,type MemoryOperationOptions,type MemoryRecallOptions} from "./memory.server.js";

export {createAIPolicy,createGuardedAI,createAIAuditLog,denyInputLiterals,denyOutputLiterals,allowTools,AIPolicyError,
  type AIPolicy,type AIPolicyOptions,type AIPolicyRun,type AIPolicyRule,type AIPolicyOperation,type AIPolicyStage,type AIPolicyDecision,
  type AIInputPolicyContext,type AIOutputPolicyContext,type AIToolPolicyContext,type AIAuditSink,type AIAuditEvent,type AIAuditEntry,type GuardedAIOptions} from "./policy.server.js";
export {runAIEvaluations,exactMatch,containsExpected,validJSON,type AIEvaluationCase,type AIEvaluationContext,type AIEvaluationCheck,type AIEvaluationOptions,type AIEvaluationStatus,type AIEvaluationCheckResult,type AIEvaluationCaseResult,type AIEvaluationReport} from "./evaluation.server.js";

export * from "./agents.server.js";
