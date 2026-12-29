const root=document.getElementById("migration-demo");
if(root){
  const $=id=>document.getElementById(id);
  const framework=$("migration-framework"),sample=$("migration-sample"),run=$("migration-run"),status=$("migration-status"),source=$("migration-source"),output=$("migration-output"),issues=$("migration-issues"),verification=$("migration-verification"),download=$("migration-download"),report=$("migration-report"),before=$("migration-before"),after=$("migration-after");
  let current=null,unmount=null;
  const sampleId=()=>framework.value==="React"?sample.value:framework.value.toLowerCase()+"-"+sample.value;
  function node(tag,text,attrs={}){
    const el=document.createElement(tag);if(text!==undefined)el.textContent=text;
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    return el;
  }
  function empty(title,message){const el=node("div",undefined,{class:"migrate-empty"});el.append(node("strong",title),node("p",message));after.replaceChildren(el);}
  // Independent, explicitly labelled reference behavior for the fixed examples.
  // This is not execution of React/Vue/Angular source.
  function reference(){
    $("migration-before-title").textContent="Before · "+framework.value;
    before.replaceChildren();
    const app=node("div",undefined,{class:sample.value==="counter"?"dashboard":"workspace"});
    before.append(app);
    if(sample.value==="unsupported"){
      app.append(node("h4","Unsupported pattern"),node("p","This sample intentionally uses a feature that needs manual review. Run migration to inspect the blocker."));return;
    }
    const button=(label,fn)=>{const b=node("button",label,{type:"button"});b.addEventListener("click",fn);return b;};
    if(sample.value==="counter"){
      let count=0;const value=node("p","Count: 0",{role:"status"});
      app.append(node("h4","Counter"),value,button("Increment",()=>{value.textContent="Count: "+(++count);}),button("Reset",()=>{count=0;value.textContent="Count: 0";}));
    }else{
      let pending=8,reviewed=false;const amount=node("p","Pending reviews: 8"),state=node("p","Needs review",{role:"status"});
      const approve=button("Approve project",()=>{reviewed=true;state.textContent="Reviewed";approve.disabled=reviewed;});
      const resolve=button("Resolve one review",()=>{pending=Math.max(0,pending-1);amount.textContent="Pending reviews: "+pending;resolve.disabled=pending===0;});
      app.append(node("h4","Project workspace"),amount,state,approve,resolve);
    }
  }
  function reset(){
    if(unmount){unmount();unmount=null;}
    current=null;download.disabled=true;report.disabled=true;issues.replaceChildren();
    $("migration-source-title").textContent=framework.value+" source";
    source.textContent="Run migration to load this built-in "+framework.value+" source.";
    output.textContent="Run migration to see the generated candidate.";
    verification.textContent="Run the demo to see actual compiler and structural checks.";
    empty("Ready when you are","Run migration to launch the converted app.");
    for(const el of root.querySelectorAll("[data-stage]")){el.removeAttribute("data-status");el.querySelector(".migrate-stage-state").textContent="Pending";el.querySelector(".migrate-stage-detail").textContent="Waiting for run";}
    reference();
  }
  for(const select of [framework,sample])select.addEventListener("change",()=>{reset();status.textContent="Run migration for the selected example.";});
  reference();
  run.addEventListener("click",async()=>{
    reset();run.disabled=true;sample.disabled=true;framework.disabled=true;status.textContent="Running the six-stage migration workflow…";
    try{
      const id=sampleId();
      const response=await fetch("/api/migrate-demo/",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({sample:id}),signal:AbortSignal.timeout(15000)});
      const payload=await response.json();
      if(!response.ok)throw Error("Demo unavailable. Try again shortly.");
      const result=payload.result;
      if(payload.sample!==id||result?.framework!==framework.value||!Array.isArray(result.stages)||result.stages.length!==6)throw Error("Invalid migration response.");
      current=result;source.textContent=payload.source;output.textContent=result.code??"No candidate generated. Review the blockers below.";
      for(const stage of result.stages){
        const el=[...root.querySelectorAll("[data-stage]")].find(node=>node.dataset.stage===stage.name);
        if(!el)continue;
        el.dataset.status=stage.status;el.querySelector(".migrate-stage-state").textContent=stage.status;el.querySelector(".migrate-stage-detail").textContent=stage.detail;
      }
      for(const issue of result.issues){const li=document.createElement("li");li.textContent=issue.code+": "+issue.message;issues.append(li);}
      verification.textContent=result.verification;
      if(result.status==="candidate"){
        after.replaceChildren();
        // The bundle accepts only known sample IDs and the exact server code digest.
        // API-provided JavaScript is never evaluated.
        unmount=window.RivunexMigrationPreview?.mountCandidate(id,payload.previewDigest,after)??null;
        if(unmount)status.textContent="Migration complete. Try the same actions in both panels.";
        else{empty("Preview not available","The verified candidate remains downloadable. Reload the page to try the visual preview.");status.textContent="Candidate generated; visual preview not available.";}
      }else{
        empty("Manual review required","No candidate was generated. See the migration report for the unsupported pattern.");
        status.textContent="Review required. No candidate generated.";
      }
      download.disabled=!result.code;report.disabled=false;
    }catch{empty("Demo unavailable","Please retry or use the local CLI.");status.textContent="Demo unavailable. Try again shortly, or run the local CLI.";}
    finally{run.disabled=false;sample.disabled=false;framework.disabled=false;}
  });
  function save(name,content,type){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  download.addEventListener("click",()=>{if(current?.code)save("App.tsx",current.code,"text/plain");});
  report.addEventListener("click",()=>{if(current)save("migration-report.json",JSON.stringify(current,null,2),"application/json");});
}
