// Keep this deferred classic script isolated from migrate-demo.js and docs.js.
(()=>{
const root=document.getElementById("project-migration-demo");
if(root){
  const $=id=>document.getElementById(id),run=$("project-migration-run"),status=$("project-migration-status");
  const sourceSlot=$("project-source-slot"),targetSlot=$("project-target-slot"),targetEmpty=$("project-target-empty"),download=$("project-target-download");
  const verification=$("project-migration-verification"),issues=$("project-migration-issues");
  let manifest=null,sourceFiles=null,targetFiles=null,selected="src/App.tsx";
  const validFiles=files=>files!==null&&typeof files==="object"&&!Array.isArray(files)&&Object.keys(files).length<=30&&Object.entries(files).every(([path,value])=>/^(?:src\/)?[A-Za-z0-9_.-]+$/.test(path)&&!path.split("/").some(x=>x==="."||x==="..")&&typeof value==="string"&&value.length<=100000);
  const ordered=files=>Object.keys(files).sort((a,b)=>a==="src/App.tsx"?-1:b==="src/App.tsx"?1:a.localeCompare(b));
  async function digest(files){
    const bytes=new TextEncoder().encode(JSON.stringify(Object.keys(files).sort().map(name=>[name,files[name]])));
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
  }
  function fileButtons(side,files){
    const tree=$("project-"+side+"-files");tree.replaceChildren();
    if(!files){const p=document.createElement("p");p.textContent="Run migration to generate your files.";tree.append(p);return;}
    for(const name of ordered(files)){
      const button=document.createElement("button");button.type="button";button.dataset.projectFile=name;
      const label=document.createElement("span");label.textContent=name;button.append(label);
      if(side==="target"){
        const badge=document.createElement("small");badge.textContent=Object.hasOwn(sourceFiles,name)?sourceFiles[name]===files[name]?"Preserved":"Rewritten":"Generated";button.append(badge);
      }
      tree.append(button);
    }
  }
  function view(){
    for(const [side,files] of [["source",sourceFiles],["target",targetFiles]]){
      if(!files)continue;
      const available=Object.hasOwn(files,selected);
      $("project-"+side+"-path").textContent=selected;
      $("project-"+side+"-code").textContent=available?files[selected]:"No corresponding "+(side==="source"?"source":"output")+" file.";
      for(const button of $("project-"+side+"-files").querySelectorAll("button"))button.setAttribute("aria-pressed",button.dataset.projectFile===selected?"true":"false");
    }
  }
  root.addEventListener("click",event=>{
    const b=event.target.closest("[data-project-file]");if(b){selected=b.dataset.projectFile;view();}
  });
  function mountFrame(slot,id,title,url){
    const frame=document.createElement("iframe");frame.id=id;frame.title=title;frame.setAttribute("sandbox","allow-scripts allow-same-origin");frame.referrerPolicy="no-referrer";frame.src=url;
    slot.classList.remove("project-app-empty");slot.replaceChildren(frame);slot.hidden=false;
  }
  const manifestReady=(async()=>{
    try{
      const response=await fetch("/migration-project/manifest.json",{cache:"no-cache"});
      if(!response.ok)throw Error("Manifest not available");
      const data=await response.json();
      if(data.sample!=="react-review-project"||!validFiles(data.sourceFiles)||!/^\/migration-project\/react-[a-f0-9]{16}\/$/.test(data.sourcePreview)||data.sourcePreview!==sourceSlot.dataset.previewSrc||!/^[a-f0-9]{64}$/.test(data.previewDigest)||data.targetPreview!=="/migration-project/rivunex-"+data.previewDigest.slice(0,16)+"/"||data.targetZip!=="/migration-project/rivunex-project.zip")throw Error("Invalid project manifest");
      manifest=data;sourceFiles=data.sourceFiles;fileButtons("source",sourceFiles);view();mountFrame(sourceSlot,"project-source-frame","Running original React project",data.sourcePreview);run.disabled=false;return true;
    }catch{status.textContent="Project manifest unavailable. Please reload the page.";run.disabled=true;return false;}
  })();
  function reset(){
    targetFiles=null;targetSlot.hidden=true;targetSlot.replaceChildren();targetEmpty.hidden=false;download.hidden=true;
    $("project-target-count").textContent="No files yet";$("project-target-path").textContent="Waiting for migration";$("project-target-code").textContent="The generated project code will appear here.";fileButtons("target",null);
    issues.replaceChildren();
    for(const item of root.querySelectorAll("[data-project-stage]")){item.removeAttribute("data-status");item.querySelector(".migrate-stage-state").textContent="Pending";item.querySelector(".migrate-stage-detail").textContent="Waiting for run";}
  }
  run.addEventListener("click",async()=>{
    run.disabled=true;
    if(!await manifestReady){return;}
    reset();status.textContent="Reading the React project and running the six migration agents…";
    try{
      const response=await fetch("/api/migrate-demo/",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({sample:manifest.sample}),signal:AbortSignal.timeout(15000)});
      const payload=await response.json(),result=payload.result;
      if(!response.ok||payload.sample!==manifest.sample||result?.framework!=="React"||!validFiles(payload.sourceFiles)||!Array.isArray(result.stages)||result.stages.length!==6)throw Error("Invalid project response");
      if(await digest(payload.sourceFiles)!==await digest(sourceFiles))throw Error("Source snapshot changed");
      for(const stage of result.stages){
        const item=[...root.querySelectorAll("[data-project-stage]")].find(x=>x.dataset.projectStage===stage.name);if(!item)continue;
        item.dataset.status=stage.status;item.querySelector(".migrate-stage-state").textContent=stage.status;item.querySelector(".migrate-stage-detail").textContent=stage.detail;
      }
      for(const issue of result.issues){const li=document.createElement("li");li.textContent=issue.code+": "+issue.message;issues.append(li);}
      verification.textContent=result.verification;
      if(result.status!=="candidate"){status.textContent="Migration requires review. No project was written.";return;}
      if(!validFiles(payload.outputFiles)||payload.previewDigest!==manifest.previewDigest||await digest(payload.outputFiles)!==manifest.previewDigest||payload.outputFiles["src/App.tsx"]!==result.code)throw Error("Generated project did not match the deployed preview");
      targetFiles=payload.outputFiles;
      $("project-target-count").textContent=Object.keys(targetFiles).length+" files";
      selected="src/App.tsx";fileButtons("target",targetFiles);view();
      mountFrame(targetSlot,"project-target-frame","Running migrated Rivunex project",manifest.targetPreview);targetEmpty.hidden=true;download.hidden=false;
      status.textContent="Project migrated. Compare all generated files and run both applications.";
      verification.textContent="All six stages completed. The complete generated file set matches the independently built Rivunex preview and ZIP. This is a supported sample; test your own production project separately.";
    }catch(error){reset();status.textContent="Project migration could not be verified. Please retry.";verification.textContent="The generated project must match the deployed, trusted preview before it can be displayed or downloaded.";}
    finally{run.disabled=false;}
  });
}
})();
