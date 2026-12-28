import {retrieveKnowledge,type KnowledgeRetriever} from "./knowledge.server.js";
import type {AgentMemory} from "./memory.server.js";
import type {AgentContextLoader,JSONValue} from "./agents.server.js";

export interface AgentContextLoaderOptions {
  /** Already authorized for this agent/user; never selected by untrusted model output. */
  readonly knowledge?:KnowledgeRetriever;
  /** Memory object already bound to an authorized scope. */
  readonly memory?:AgentMemory;
  readonly maxSources?:number;
  readonly maxMemories?:number;
  readonly maxContextChars?:number;
}

/** One retrieval + recall snapshot per agent run, without implicit memory writes. */
export function createAgentContextLoader(options:AgentContextLoaderOptions):AgentContextLoader{
  const {knowledge,memory}=options;
  const maxSources=options.maxSources??5,maxMemories=options.maxMemories??5,max=options.maxContextChars??12000;
  if(!knowledge&&!memory)throw new Error("Expected a knowledge retriever or scoped memory");
  if(!Number.isSafeInteger(max)||max<640||max>64000||!Number.isSafeInteger(maxSources)||maxSources<1||maxSources>20||!Number.isSafeInteger(maxMemories)||maxMemories<1||maxMemories>20)throw new Error("Invalid agent context limits");
  const budget=Math.floor((max-64)/(knowledge&&memory?2:1));
  return async({task,signal,trace}):Promise<JSONValue>=>{
    const hits=knowledge?await retrieveKnowledge(knowledge,task,{limit:maxSources,maxContextChars:budget,signal,trace}):[];
    const recalled=memory?await memory.recall(task,{limit:maxMemories,maxContextChars:budget,signal,trace}):[];
    // Explicit projection to data only; source scores and storage versions are not needed by a model.
    const context={knowledge:hits.map(({id,documentId,title,text})=>({id,documentId,title,text})),memory:recalled.map(({id,text})=>({id,text}))};
    if(JSON.stringify(context).length>max)throw new Error("Agent context size exceeded");
    return context;
  };
}
