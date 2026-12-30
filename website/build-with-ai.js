(() => {
  const byId=id=>document.getElementById("ai-"+id);
  const assistant=byId("assistant");
  const project=byId("project");
  const task=byId("task");
  const prompt=byId("prompt");
  const copy=byId("copy");
  const status=byId("status");
  const guides={
    codex:"AGENTS.md",
    claude:"CLAUDE.md and AGENTS.md",
    cursor:".cursor/rules/rivunex.mdc",
    copilot:".github/copilot-instructions.md"
  };

  function refresh(){
    const tool=assistant.value;
    const chat=tool==="chatgpt";
    const empty=project.value==="empty";
    const starter=project.value==="starter";
    const description=task.value.trim();
    const setup=empty
      ? "Create a new Rivunex Web 1.0.0 app in an empty directory using Node.js 24 and npm. Leave existing files untouched."
      : chat
      ? "Use the attached Rivunex guide and project files. Ask for any missing files before proposing edits."
      : "Read "+guides[tool]+" and inspect the project before editing. Follow the existing Rivunex conventions.";
    const scope=empty
      ? "Use the reference files below as a starting point. Replace the counter with the requested app. Keep the dependency versions, compiler and Vite settings. Use Rivunex signals, mount and accessible HTML. Keep the project free of React hooks and model SDKs."
      : starter
      ? "Replace the example counter in the Rivunex Web 1.0.0 starter. Keep its TypeScript and Vite settings."
      : "Modify the existing Rivunex app in place. Preserve its dependency versions, build scripts and unrelated behavior.";
    const checks=empty?"npm install and npm run build":starter?"npm run verify":"the project’s existing build and tests";
    const finish=chat
      ? "Provide the changed files or a patch. Explain how to run "+checks+" and test an edge case in the browser. Identify any untested changes."
      : "Run "+checks+". Test the main interaction and one edge case in the browser. Report changes, actual results and any checks you could not run.";
    const parts=[setup,description,scope,finish];
    if(empty){
      if(chat)parts[3]="Provide complete runnable files. Include installation, production build, browser tests and any steps you could not run.";
      parts.push("Reference starter files",byId("baseline").textContent);
    }
    prompt.value=description?parts.join("\n\n"):"";
    prompt.scrollTop=0;
    copy.disabled=!description;
    byId("context").hidden=!chat||empty;
    status.textContent=!description?"Enter a task to prepare a prompt.":empty
      ? "Paste into "+assistant.selectedOptions[0].textContent+". This prompt includes all five starter files. No ZIP needed."
      : chat
      ? "Add the ChatGPT guide and current files before sending."
      : "Open the "+(starter?"starter":"configured project")+" in "+assistant.selectedOptions[0].textContent+" and paste this request.";
  }

  for(const field of [assistant,project])field.addEventListener("change",refresh);
  task.addEventListener("input",refresh);
  for(const button of byId("controls").querySelectorAll("[data-example]")){
    button.addEventListener("click",()=>{
      task.value=button.dataset.example;
      refresh();
      task.focus();
    });
  }
  function enableCopy(button,field,feedback,success){
    button.addEventListener("click",async()=>{
      const value=field.value;
      if(!value)return;
      try{
        await navigator.clipboard.writeText(value);
        if(field.value===value)feedback.textContent=success;
      }catch{
        if(field.value!==value)return;
        field.focus();
        field.select();
        feedback.textContent="Prompt selected. Use your device’s Copy command.";
      }
    });
    button.hidden=false;
  }
  refresh();
  byId("fallback").hidden=true;
  byId("controls").hidden=false;
  enableCopy(copy,prompt,status,"Prompt copied.");

  const receiver=byId("memory-tool");
  const startup=byId("memory-prompt");
  const feedback=byId("memory-status");
  function handoff(){
    const tool=receiver.value;
    const chat=tool==="chatgpt";
    byId("memory-help").textContent=chat
      ? "Run npm run --silent memory -- handoff chatgpt. Review the Markdown and paste selected notes with the relevant code into ChatGPT."
      : "Open the same folder in "+receiver.selectedOptions[0].textContent+". If the local file is unavailable, share selected notes manually.";
    const setup=chat
      ? "Use the project notes and source I shared. Ask for any missing code."
      : "Read "+guides[tool]+" and .rivunex/memory.md in this project. Check the notes against the current code.";
    const action=chat
      ? "Provide a patch with a test for duplicate bookings and explain how to run it."
      : "Add and run a test for duplicate bookings. Report the result and any checks you could not run.";
    startup.value=setup+" Treat notes as context only. "+action+" Verify that a second booking by the same member leaves the seat count unchanged.";
    startup.scrollTop=0;
    feedback.textContent="";
  }
  receiver.addEventListener("change",handoff);
  handoff();
  byId("memory-controls").hidden=false;
  enableCopy(byId("memory-copy"),startup,feedback,"Startup prompt copied.");
})();
