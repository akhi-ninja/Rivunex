import {createAI,createAITraceStore,finishAITrace,type AITraceEntry} from "@rivunex/ai";
import {effect,signal} from "@rivunex/core";
import "./style.css";

const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
const store=createAITraceStore({capacity:64}),filter=signal("all"),busy=signal(false),status=signal("Ready");
let controller:AbortController|undefined;
const wait=async (ms:number,signal?:AbortSignal)=>{
  await new Promise<void>((resolve,reject)=>{
    if(signal?.aborted){reject(new Error("Cancelled"));return;}
    const cancel=()=>{clearTimeout(timer);signal?.removeEventListener("abort",cancel);reject(new Error("Cancelled"));};
    const timer=setTimeout(()=>{signal?.removeEventListener("abort",cancel);resolve();},ms);
    signal?.addEventListener("abort",cancel,{once:true});
  });
};
const ai=createAI({model:"offline-fixture",provider:{
  async generate(request){
    await wait(150,request.signal);
    if(request.messages[0].content==="fail")throw new Error("Fixture failure");
    return {text:'{"ok":true}',usage:{inputTokens:24,outputTokens:8}};
  },
  async *stream(request){
    await wait(180,request.signal);yield {type:"delta",text:"local"};
    await wait(120,request.signal);yield {type:"finish",usage:{inputTokens:15,outputTokens:6}};
  }
}});
async function run(fail=false){
  if(controller)return;
  const current=new AbortController();controller=current;busy.set(true);status.set("Workflow running");
  // Application-owned trace grouping, not a server-side agent executor.
  const root=store.start("workflow","local_demo");
  try{
    const first=root.start("node","analysis");
    try{
      await ai.structured({messages:[{role:"user",content:fail?"fail":"fixture"}],signal:current.signal,trace:first},value=>{
        if(!value||typeof value!=="object"||!("ok" in value))throw Error("Fixture result invalid");return true;
      });
      first.finish("complete");
    }catch(error){first.finish(current.signal.aborted?"cancelled":"error");throw error;}
    const second=root.start("node","summary");
    try{for await(const _ of ai.stream({messages:[{role:"user",content:"fixture summary"}],signal:current.signal,trace:second})){}second.finish("complete");}
    catch(error){second.finish(current.signal.aborted?"cancelled":"error");throw error;}
    finishAITrace(root,"complete");status.set("Workflow complete");
  }catch{const cancelled=current.signal.aborted;finishAITrace(root,cancelled?"cancelled":"error");status.set(cancelled?"Workflow cancelled":"Workflow failed");}
  finally{controller=undefined;busy.set(false);}
}
byId("run").addEventListener("click",()=>void run());
byId("fail").addEventListener("click",()=>void run(true));
byId("stop").addEventListener("click",()=>controller?.abort());
byId("clear").addEventListener("click",()=>{store.clear();if(!controller)status.set("Ready");});
byId<HTMLSelectElement>("filter").addEventListener("change",e=>filter.set((e.currentTarget as HTMLSelectElement).value));
const ms=(value:number|undefined)=>value===undefined?"—":Math.round(value)+" ms";
function row(entry:AITraceEntry,list:readonly AITraceEntry[],origin:number,total:number){
  const tr=document.createElement("tr"),cell=()=>tr.appendChild(document.createElement("td"));
  const operation=cell(),name=document.createElement("span"),detail=document.createElement("span");
  name.className="op";name.textContent=entry.kind+" / "+entry.name;detail.className="span-id";
  detail.textContent="#"+entry.id+(entry.parentId===undefined?" · root":" · parent #"+entry.parentId);
  let depth=0,parent=entry.parentId;
  while(parent!==undefined&&depth<8){depth++;parent=list.find(e=>e.id===parent)?.parentId;}
  operation.style.paddingLeft=(12+depth*12)+"px";operation.append(name,detail);
  const pill=document.createElement("span");pill.className="tag "+entry.status;pill.textContent=entry.status;cell().append(pill);
  const track=document.createElement("div"),bar=document.createElement("span");track.className="track";bar.className="bar "+entry.status;
  bar.style.left=(Math.max(0,entry.startedMs-origin)/total*100)+"%";
  bar.style.width=(Math.max(0,entry.durationMs??0)/total*100)+"%";
  track.setAttribute("aria-label","Start "+ms(entry.startedMs-origin)+", duration "+ms(entry.durationMs));track.append(bar);cell().append(track);
  cell().textContent=ms(entry.durationMs);cell().textContent=(entry.metrics?.inputTokens??"—")+" / "+(entry.metrics?.outputTokens??"—");
  return tr;
}
effect(()=>{
  const list=store.entries(),summary=store.summary(),selected=filter(),running=busy();
  byId("calls").textContent=String(summary.modelCalls);
  byId("tokens").textContent=String(summary.reportedInputTokens+summary.reportedOutputTokens);
  byId("usage").textContent=summary.modelCallsWithUsage+" of "+summary.modelCalls+" calls reported usage";
  byId("duration").textContent=ms(summary.meanModelDurationMs);
  byId("retained").textContent=String(summary.retained);byId("dropped").textContent=summary.dropped+" evicted";
  byId("status").textContent=status();
  byId<HTMLButtonElement>("run").disabled=running;byId<HTMLButtonElement>("fail").disabled=running;byId<HTMLButtonElement>("stop").disabled=!running;
  const visible=list.filter(e=>selected==="all"||e.status===selected);
  const origin=list[0]?.startedMs??0,total=Math.max(1,...list.map(e=>e.startedMs-origin+(e.durationMs??0)));
  byId("rows").replaceChildren(...visible.map(e=>row(e,list,origin,total)));
  byId("empty").hidden=visible.length>0;
  byId("empty").textContent=list.length?"No spans match this filter.":"Run a workflow to see trace activity.";
});
