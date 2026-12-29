const root=document.getElementById("migration-demo");
if(root){
  const $=id=>document.getElementById(id);
  const sample=$("migration-sample"),run=$("migration-run"),status=$("migration-status"),source=$("migration-source"),output=$("migration-output"),issues=$("migration-issues"),verification=$("migration-verification"),download=$("migration-download"),report=$("migration-report");
  let current=null;
  function reset(){
    current=null;download.disabled=true;report.disabled=true;issues.replaceChildren();
    source.textContent="Run migration to load this built-in React sample.";
    output.textContent="Run migration to see the generated candidate.";
    verification.textContent="Results will appear here. A compiler pass does not guarantee runtime or visual parity.";
    for(const el of root.querySelectorAll("[data-stage]")){el.removeAttribute("data-status");el.querySelector(".migrate-stage-state").textContent="Pending";el.querySelector(".migrate-stage-detail").textContent="Waiting for run";}
  }
  sample.addEventListener("change",()=>{reset();status.textContent="Run migration for the selected example.";});
  run.addEventListener("click",async()=>{
    reset();run.disabled=true;sample.disabled=true;status.textContent="Running the six-stage migration workflow…";
    try{
      const response=await fetch("/api/migrate-demo/",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({sample:sample.value}),signal:AbortSignal.timeout(15000)});
      const payload=await response.json();
      if(!response.ok)throw Error("Demo unavailable. Try again shortly.");
      const result=payload.result;
      if(!result||!Array.isArray(result.stages)||result.stages.length!==6)throw Error("Invalid migration response.");
      current=result;source.textContent=payload.source;output.textContent=result.code??"No candidate generated. Review the blockers below.";
      for(const stage of result.stages){
        const el=[...root.querySelectorAll("[data-stage]")].find(node=>node.dataset.stage===stage.name);
        if(!el)continue;
        el.dataset.status=stage.status;el.querySelector(".migrate-stage-state").textContent=stage.status;el.querySelector(".migrate-stage-detail").textContent=stage.detail;
      }
      for(const issue of result.issues){const li=document.createElement("li");li.textContent=issue.code+" · Line "+issue.line+": "+issue.message;issues.append(li);}
      verification.textContent=result.verification;
      status.textContent=result.status==="candidate"?"Candidate generated. Static compiler and structure checks passed.":"Review required. No candidate generated.";
      download.disabled=!result.code;report.disabled=false;
    }catch{status.textContent="Demo unavailable. Try again shortly, or run the local CLI.";}
    finally{run.disabled=false;sample.disabled=false;}
  });
  function save(name,content,type){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  download.addEventListener("click",()=>{if(current?.code)save("App.tsx",current.code,"text/plain");});
  report.addEventListener("click",()=>{if(current)save("migration-report.json",JSON.stringify(current,null,2),"application/json");});
}
