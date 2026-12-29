import {createWorkflow} from "@rivunex/ai/server";
import {compile} from "@rivunex/compiler";
import {structure,normalizeAttributes,MAX_SOURCE} from "./react.mjs";

import {inspectSource} from "./adapters.mjs";

export const AGENTS=["Discovery","Migration","Integration","UX","Testing","Repair"];
const block=(code,message)=>({code,message,line:1,severity:"blocker"});
const validCss=path=>/^\.\/[A-Za-z0-9_-]+\.css$/.test(path);
export function checkCss(css){
  return typeof css==="string"&&css.length<=64_000&&!/[\\\u0000]/.test(css)&&!/@\s*import\b|url\s*\(|@\s*font-face/i.test(css);
}
function checkCode(source,code){
  if(!code)return {passed:false,diagnostics:[]};
  const result=compile(code,{fileName:"App.tsx",sourceMap:false});
  const diagnostics=result.diagnostics.map(d=>({code:d.code,severity:d.severity,message:d.message}));
  const passed=result.code!==null&&!diagnostics.some(d=>d.severity==="error")&&JSON.stringify(structure(source))===JSON.stringify(structure(code));
  return {passed,diagnostics};
}
export async function migrate({framework="React",source,styles={},projectIssues=[],advise,signal,onProgress}={}){
  if(typeof source!=="string"||!source.trim()||source.length>MAX_SOURCE)throw Error("Invalid or oversized source");
  // Each dependency hands the next agent a fresh, serialized result. The source is
  // fixed within this invocation; no agent may execute source, install, write or deploy.
  const wrap=run=>({async run(task,signal){
    const state=JSON.parse(task);
    const result=await run(state,signal);
    return {text:JSON.stringify(result),steps:1,toolCalls:0,reportedTokens:result.aiTokens??0,observations:[]};
  }});
  const step=(state,name,status,detail)=>({...state,stages:[...(state.stages??[]),{name,status,detail}]});
  const agent=(name,previous,run)=>({name,...(previous?{dependsOn:[previous],task:ctx=>ctx.dependencies[0].text}:{}),agent:wrap(run)});
  const workflow=createWorkflow({maxTaskChars:300_000,maxOutputChars:950_000,nodes:[
    agent("Discovery",null,()=>{const info=inspectSource(framework,source);return step({comparisonSource:info.comparisonSource,issues:[...info.issues,...projectIssues],info:{stateCount:info.states.length,css:info.css,elementCount:info.signature.filter(s=>s.tag).length},code:info.code,aiReview:null},"Discovery",info.supported&&!projectIssues.length?"passed":"review",info.supported?`Found ${info.states.length} primitive state values and ${info.signature.filter(s=>s.tag).length} elements.`:"Unsupported patterns detected; review required.");}),
    agent("Migration","Discovery",state=>step(state,"Migration",state.code?"passed":"blocked",state.code?framework+" state → Rivunex signals; template and handlers converted.":"No candidate generated for unsupported source code.")),
    agent("Integration","Migration",state=>{
      const missing=state.info.css.filter(path=>!validCss(path)||!Object.hasOwn(styles,path)||!checkCss(styles[path]));
      const unexpected=Object.keys(styles).filter(path=>!state.info.css.includes(path));
      const issues=[...state.issues,...missing.map(path=>block("CSS_INTEGRATION","Missing or unsupported CSS: "+path)),...unexpected.map(path=>block("UNTRACKED_CSS","Untracked stylesheet: "+path))];
      return step({...state,issues},"Integration",issues.length?"review":"passed",issues.length?"Integration or project blockers require review.":"Only supported imports; local styles preserved. No backend or dependency changes executed.");
    }),
    agent("UX","Integration",state=>{
      const matched=!!state.code&&JSON.stringify(structure(state.comparisonSource))===JSON.stringify(structure(state.code));
      return step({...state,structureMatched:matched},"UX",matched?"passed":"blocked",matched?"Native tags, static text, attributes and child-expression positions match. Visual and accessibility parity require browser review.":"No matching native JSX structure.");
    }),
    agent("Testing","UX",state=>{
      const check=checkCode(state.comparisonSource,state.code);
      return step({...state,compiler:check},"Testing",check.passed?"passed":"blocked",check.passed?"Rivunex compiler and structure checks passed (not a project build or E2E test).":"Compiler or structural validation did not pass.");
    }),
    agent("Repair","Testing",async(state,signal)=>{
      const repaired=state.code?normalizeAttributes(state.code):{code:null,repaired:0};
      const check=checkCode(state.comparisonSource,repaired.code);
      const issues=[...state.issues];
      if(state.code&&!check.passed)issues.push(block("VALIDATION","Candidate did not pass the compiler and structure checks."));
      let aiReview=null,aiTokens=0;
      if(advise){
        try{
          const result=await advise({framework,source,issues,code:repaired.code,signal});
          if(!result||typeof result.text!=="string"||result.text.length>8000)throw Error("Invalid AI response");
          aiReview={status:"advisory",text:result.text};
          aiTokens=Number.isSafeInteger(result.tokens)&&result.tokens>=0?result.tokens:0;
        }catch(error){if(signal?.aborted)throw error;aiReview={status:"unavailable",text:"AI review failed or timed out. Deterministic verification is unchanged."};}
      }
      const ready=!!repaired.code&&check.passed&&!issues.length;
      return step({...state,code:ready?repaired.code:null,issues,compiler:check,aiReview,aiTokens,repaired:repaired.repaired,ready},"Repair",ready?"passed":"review",ready?`Normalized ${repaired.repaired} attribute alias(es); recompiled and rechecked structure.`:"Blocked output. Review unsupported patterns or integration issues before retrying.");
    })
  ]});
  const result=await workflow.run("{}",{signal,onProgress});
  const final=JSON.parse(result.nodes.at(-1).text);
  return {version:1,framework,status:final.ready?"candidate":"review-required",stages:final.stages,issues:final.issues,info:final.info,code:final.code,compiler:final.compiler,structureMatched:final.structureMatched,repairCount:final.repaired,aiReview:final.aiReview,reportedTokens:result.reportedTokens,
    verification:"Syntax/target compiler and static normalized template structure only. Run a production build, original-vs-migrated user-flow tests and developer review before deployment."};
}


export function migrateReact(options){return migrate({...options,framework:"React"});}
