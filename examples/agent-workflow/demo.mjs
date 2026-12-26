import {createAgent,createWorkflow,defineTool} from "@rivunex/agents";
import {createAITraceStore} from "@rivunex/ai";
import {createAgentRunState} from "@rivunex/ai/reactive";
import {effect} from "@rivunex/core";

// Fictional, local sample data. No network, provider accounts or paid calls.
const readSales=defineTool({
  name:"readSales",description:"Return fictional weekly sales",
  parse(input){if(input!=="week")throw Error("Invalid period");return input;},
  authorize:()=>true,approvalRequired:false,
  run:()=>({current:1200,previous:1000})
});
const analyst=createAgent({tools:[readSales],plan:async context=>{
  if(!context.observations.length)return {decision:{type:"tool",name:"readSales",input:"week"}};
  const {current,previous}=context.observations[0].output;
  return {decision:{type:"final",text:"Revenue increased "+((current-previous)/previous*100)+"%."}};
}});
const reviewer=createAgent({plan:async ({task})=>({decision:{type:"final",text:task+" Sample data only; verify invoices before acting."}})});
const summary=createAgent({plan:async ({task})=>({decision:{type:"final",text:"Weekly review: "+task}})});
const workflow=createWorkflow({nodes:[
  {name:"analyst",agent:analyst},
  {name:"reviewer",agent:reviewer,dependsOn:["analyst"],task:({dependencies})=>dependencies[0].text},
  {name:"summary",agent:summary,dependsOn:["reviewer"],task:({dependencies})=>dependencies[0].text}
]});
// In this Node-only example the transport is in-process; a browser uses an
// authenticated server endpoint and validates its public response.
const trace=createAITraceStore({capacity:64});
const state=createAgentRunState({
  run:async (task,{signal,report})=>{
    const result=await workflow.run(task,{signal,onProgress:report,trace});
    return result.nodes.at(-1).text;
  },
  parse(value){if(typeof value!=="string"||value.length>32000)throw Error("Invalid result");return value;}
});
const stop=effect(()=>{
  const last=state.progress().at(-1);
  console.log(state.status(),last?last.name+":"+last.status:"");
});
try{
  if(await state.run("Analyze weekly sales")!=="complete")throw Error("Workflow failed");
  console.log(state.result());
  console.table(trace.entries().map(({id,parentId,kind,name,status,durationMs})=>({id,parentId,kind,name,status,durationMs:Math.round(durationMs??0)})));
  console.log("Trace summary",trace.summary());
}finally{stop();state.dispose();}
