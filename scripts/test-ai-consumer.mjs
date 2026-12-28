import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {appendFile,copyFile,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {aiName,aiVersion,coreVersion} from "./ai-release.mjs";

const fromRegistry=process.argv[3]==="--from-registry";
if(process.argv.length!==(fromRegistry?4:3))throw Error("Usage: node scripts/test-ai-consumer.mjs path-to-ai.tgz [--from-registry]");
if(fromRegistry)assert.match(process.env.CANDIDATE_SHA??"",/^[0-9a-f]{40}$/);
const archive=resolve(process.argv[2]);
const registry="https://registry.npmjs.org/";
const tsc=fileURLToPath(new URL("../node_modules/typescript/bin/tsc",import.meta.url));
const cwd=await mkdtemp(join(tmpdir(),"rivunex-ai-consumer-"));
const run=(command,...args)=>execFileSync(command,args,{cwd,stdio:"inherit",timeout:180000});
try{
  await copyFile(archive,join(cwd,"candidate.tgz"));
  const integrity="sha512-"+createHash("sha512").update(await readFile(join(cwd,"candidate.tgz"))).digest("base64");
  await writeFile(join(cwd,"package.json"),JSON.stringify({
    name:"rivunex-ai-consumer",private:true,type:"module",
    dependencies:{[aiName]:fromRegistry?aiVersion:"file:./candidate.tgz","@rivunex/core":coreVersion}
  }));
  run("npm","install","--ignore-scripts","--no-audit","--no-fund","--strict-peer-deps","--package-lock","--registry="+registry);
  const {packages}=JSON.parse(await readFile(join(cwd,"package-lock.json"),"utf8"));
  const ai="node_modules/"+aiName;
  const web=["node_modules/@rivunex/core","node_modules/@rivunex/reactivity"];
  assert.deepEqual(Object.keys(packages).filter(Boolean).sort(),[ai,...web]);
  assert.equal(packages[ai].version,aiVersion);
  assert.equal(packages[ai].integrity,integrity);
  for(const name of web)assert.equal(packages[name].version,coreVersion);
  for(const name of fromRegistry?[ai,...web]:web){
    assert.equal(new URL(packages[name].resolved).origin,new URL(registry).origin);
  }
  if(fromRegistry){
    const {checkAIProvenance}=await import("./web-provenance.mjs");
    const audit=execFileSync("npm",["audit","signatures","--json","--include-attestations","--registry="+registry],
      {cwd,encoding:"utf8",maxBuffer:32*1024*1024,timeout:300000});
    checkAIProvenance(JSON.parse(audit),[{name:aiName,integrity}],process.env.CANDIDATE_SHA);
    console.log("Verified public npm provenance for the reviewed AI workflow, commit and archive");
  }

  // Resolve the declarations and run the emitted ESM entirely outside the workspace.
  await writeFile(join(cwd,"consumer.ts"),`import {effect} from "@rivunex/core";
import {createAI,createChat} from "@rivunex/ai";
import {createAIState,type AIOutcome} from "@rivunex/ai/reactive";
import {createChatHandler,openAIProvider,anthropicProvider,geminiProvider,localProvider} from "@rivunex/ai/server";

for(const adapter of [openAIProvider,anthropicProvider,geminiProvider,localProvider]){
  if(typeof adapter!=="function")throw Error("Missing provider adapter");
}
const requests:string[][]=[];
const ai=createAI({model:"fixture",provider:{
  async generate(){throw Error("Expected a stream");},
  async *stream(request){
    requests.push(request.messages.map(message=>message.content));
    yield {type:"delta",text:"Hello"};
    yield {type:"delta",text:" world"};
    yield {type:"finish",usage:{outputTokens:2}};
  }
}});
const handler=createChatHandler({ai,authorize:req=>req.url==="https://app.invalid/api/chat"});
const chat=createChat({endpoint:"/api/chat",fetch:async(path,init)=>
  handler(new Request(new URL(String(path),"https://app.invalid"),init))
});
const seen:string[]=[];
const stop=effect(()=>{seen.push(chat.response());});
const first:AIOutcome=await chat.send("First");
if(first!=="complete"||!seen.includes("Hello")||chat.response()!=="Hello world")throw Error("Streaming failed");
if(chat.usage()?.outputTokens!==2)throw Error("Missing token usage");
if(await chat.send("Next")!=="complete"||JSON.stringify(requests[1])!==JSON.stringify(["First","Hello world","Next"])){
  throw Error("Follow-up lost the completed turn");
}
stop();
chat.clear();
if(chat.messages().length||chat.status()!=="idle")throw Error("Chat did not reset");
chat.dispose();
const state=createAIState(ai);
await state.run({messages:[{role:"user",content:"Test"}]});
if(state.text()!=="Hello world"||state.status()!=="complete")throw Error("Reactive request failed");
state.dispose();
`);
  // Exercise the same full API against the candidate and the exact verified public archive.
  await appendFile(join(cwd,"consumer.ts"),`
import {createAIUIRegistry,defineAIComponent,generateAIUI,createAIUIState} from "@rivunex/ai";
const registry=createAIUIRegistry({components:[defineAIComponent({
  name:"metric",description:"Numeric metric",example:{value:1},
  parse(props){if(Object.keys(props).length!==1||typeof props.value!=="number")throw Error("Invalid metric");return {value:props.value};},
  render:props=>props.value
})]});
const uiClient=createAI({model:"fixture",provider:{
  async generate(){return {text:JSON.stringify({version:1,blocks:[{component:"metric",props:{value:7}}]})};}
}});
const uiInput={messages:[{role:"user" as const,content:"Metric"}]};
const generated=await generateAIUI(uiClient,registry,uiInput);
if(registry.render(generated.document)[0]!==7)throw Error("Generative UI registry failed");
const uiState=createAIUIState(uiClient,registry);
if(await uiState.run(uiInput)!=="complete"||registry.render(uiState.document())[0]!==7)throw Error("Reactive UI failed");
uiState.dispose();

import {createAgentRunState} from "@rivunex/ai/reactive";
const agentState=createAgentRunState({
  run:async (task,{report})=>{
    report({name:"analysis",status:"running"});
    report({name:"analysis",status:"complete"});
    return task+"!";
  },
  parse(value){if(typeof value!=="string")throw Error("Invalid public result");return value;}
});
if(await agentState.run("Review")!=="complete"||agentState.result()!=="Review!"||
  agentState.progress().length!==2)throw Error("Reactive agent run failed");
agentState.dispose();

import {createAITraceStore} from "@rivunex/ai";
const trace=createAITraceStore({capacity:4});
for await(const _ of ai.stream({messages:[{role:"user",content:"Trace test"}],trace})){}
if(trace.entries().length!==1||trace.entries()[0].status!=="complete"||
  trace.summary().reportedOutputTokens!==2)throw Error("AI trace store failed");
trace.clear();
if(trace.entries().length!==0)throw Error("AI trace store did not clear");

import {createKnowledgeIndex,createRAG,createAgentMemory,createInMemoryMemoryStorage} from "@rivunex/ai/server";
const knowledge=createKnowledgeIndex({documents:[{id:"policy",title:"Policy",text:"Returns accepted with receipt."}]});
const ragClient=createAI({model:"fixture",provider:{async generate(){return {text:JSON.stringify({answer:"Keep receipt",citations:["policy:1"]})};}}});
const ragResult=await createRAG({client:ragClient,retriever:knowledge}).run("returns receipt");
if(ragResult.citations[0]!=="policy:1")throw Error("Knowledge RAG failed");
const storage=createInMemoryMemoryStorage();
await createAgentMemory({storage,scope:"fixture"}).remember("receipt","Prefer an emailed receipt");
const recalled=await createAgentMemory({storage,scope:"fixture"}).recall("receipt");
if(recalled[0]?.id!=="receipt")throw Error("Scoped memory failed");

import {createAIAuditLog,createAIPolicy,createGuardedAI,denyInputLiterals,AIPolicyError,runAIEvaluations,exactMatch} from "@rivunex/ai/server";
const audit=createAIAuditLog({capacity:8});
const policy=createAIPolicy({name:"fixture",inputRules:[denyInputLiterals("blocked",["blocked literal"])],audit});
const guarded=createGuardedAI({client:ragClient,policy});
let denied=false;try{await guarded.generate({messages:[{role:"user",content:"blocked literal"}]});}
catch(error){denied=error instanceof AIPolicyError&&error.reason==="denied";}
if(!denied||audit.entries()[0].decision!=="deny")throw Error("AI policy failed");
const regression=await runAIEvaluations({cases:[{name:"one",input:"in",expected:"out",required:true}],checks:[exactMatch()],run:async()=>"out"});
if(!regression.gatePassed)throw Error("AI evaluation gate failed");

import {createModelRouter,AIUnavailableError,createAgent,defineTool,createWorkflow,createAgentContextLoader,AgentError,aiPlanner,allowTools} from "@rivunex/ai/server";
const router=createModelRouter({fallbackOnUnavailable:true,routes:[
  {name:"primary",model:"fixture",provider:{async generate(){throw new AIUnavailableError();}}},
  {name:"backup",model:"fixture",provider:{async generate(){return {text:"fallback"};}}}
]});
if((await router.generate({messages:[{role:"user",content:"Route"}]})).text!=="fallback")throw Error("Model routing failed");
let calls=0;
const tool=defineTool({name:"lookup",description:"Fixture lookup",
  parse(input){if(input!=="receipt")throw Error("Invalid input");return input;},
  authorize:()=>true,run:()=>{calls++;return {privateObservation:"receipt"};}
});
const agentPolicy=createAIPolicy({name:"agent",toolRules:[allowTools("allowed",["lookup"])]});
const agent=createAgent({tools:[tool],policy:agentPolicy,approve:()=>true,
  loadContext:createAgentContextLoader({knowledge}),
  async plan(context){
    if(!JSON.stringify(context.data).includes("Returns accepted"))throw Error("Missing authorized knowledge");
    return context.observations.length?
      {decision:{type:"final",text:"Review complete"}}:
      {decision:{type:"tool",name:"lookup",input:"receipt"}};
  }
});
const reviewer=createAgent({plan:aiPlanner(createAI({model:"fixture",provider:{
  async generate(){return {text:JSON.stringify({type:"final",text:"Approved"})};}
}}))});
const workflow=createWorkflow({nodes:[
  {name:"review",agent},
  {name:"approval",agent:reviewer,dependsOn:["review"],task:({dependencies})=>{
    if(JSON.stringify(dependencies).includes("privateObservation"))throw Error("Leaked tool observation");
    return dependencies[0].text;
  }}
]});
const runTrace=createAITraceStore({capacity:64});
const workflowResult=await workflow.run("returns receipt",{trace:runTrace});
if(calls!==1||workflowResult.nodes[1]?.text!=="Approved"||!runTrace.entries().some(x=>x.kind==="tool"))throw Error("Agent workflow failed");
let approvalDenied=false;
try{await createAgent({tools:[tool],async plan(){return {decision:{type:"tool",name:"lookup",input:"receipt"}};}}).run("Test");}
catch(error){approvalDenied=error instanceof AgentError&&error.code==="denied";}
if(!approvalDenied||calls!==1)throw Error("Missing tool approval gate");

`);
  run(process.execPath,tsc,"--strict","--target","ES2022","--module","NodeNext","consumer.ts");
  run(process.execPath,"consumer.js");
  console.log("Verified "+aiName+"@"+aiVersion+", public web "+coreVersion+" dependencies, TypeScript, streaming chat and advanced AI APIs");
}finally{
  await rm(cwd,{recursive:true,force:true});
}
