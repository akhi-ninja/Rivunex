import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createAI,createAITraceStore} from "@rivunex/ai";
import {createKnowledgeIndex,createRAG,createAgentMemory} from "@rivunex/ai/server";
import {createAgent,createAgentContextLoader,aiPlanner} from "@rivunex/agents";
import {createFileMemoryStorage} from "./file-storage.mjs";

// Fictional business rules and a scripted model; no network or paid inference.
const directory=await mkdtemp(join(tmpdir(),"rivunex-knowledge-"));
const trace=createAITraceStore();
try{
  const knowledge=createKnowledgeIndex({documents:[
    {id:"returns",title:"Returns policy",text:"Fictional shop: returns are accepted within 30 days with a receipt."},
    {id:"shipping",title:"Shipping policy",text:"Fictional shop: standard shipping takes 3 business days."}
  ]});
  const memory=createAgentMemory({storage:await createFileMemoryStorage(directory),scope:"demo_user",trace});
  await memory.remember("receipt_preference","For returns, the customer prefers an emailed receipt.");
  // Reopen storage and memory to demonstrate actual file-backed persistence.
  const reopened=createAgentMemory({storage:await createFileMemoryStorage(directory),scope:"demo_user",trace});
  assert.equal((await reopened.list()).entries[0].id,"receipt_preference");
  const client=createAI({model:"scripted-fixture",provider:{async generate(request){
    const body=JSON.parse(request.messages.at(-1).content);
    if(body.sources){
      const source=body.sources.find(item=>item.id.startsWith("returns:"));
      return {text:JSON.stringify({answer:source?"Returns are accepted within 30 days with a receipt.":"No returns policy found.",citations:source?[source.id]:[]})};
    }
    const source=body.context?.knowledge?.find(item=>item.documentId==="returns");
    const preference=body.context?.memory?.find(item=>item.id==="receipt_preference");
    return {text:JSON.stringify({type:"final",text:source&&preference?"Return within 30 days with a receipt; offer the customer's preferred emailed receipt.":"Additional information is needed."})};
  }}});
  const rag=createRAG({client,retriever:knowledge,trace});
  const answer=await rag.run("What is the returns policy?");
  console.log("RAG:",answer.answer,"Sources:",answer.citations);
  assert.deepEqual(answer.citations,["returns:1"]);
  const agent=createAgent({plan:aiPlanner(client),loadContext:createAgentContextLoader({knowledge,memory:reopened})});
  const result=await agent.run("Help with a returns receipt",undefined,trace);
  console.log("Agent:",result.text);assert.match(result.text,/preferred emailed receipt/);
  console.table(trace.entries().map(({id,parentId,kind,name,status,metrics})=>({id,parentId,kind,name,status,items:metrics?.items})));
}catch(error){
  throw error;
}finally{await rm(directory,{recursive:true,force:true});}
