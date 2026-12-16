const menu=document.querySelector(".guide-menu");
if(menu){
  const compact=matchMedia("(max-width: 850px)");
  const syncMenu=()=>{menu.open=!compact.matches;};
  syncMenu();
  compact.addEventListener("change",syncMenu);
}

for(const header of document.querySelectorAll(".snippet-header")){
  const code=header.nextElementSibling.querySelector("code");
  const button=document.createElement("button");
  button.type="button";
  button.textContent="Copy";
  button.setAttribute("aria-label","Copy "+header.textContent);
  const status=document.createElement("span");
  status.setAttribute("role","status");
  let timeout;
  button.addEventListener("click",async()=>{
    clearTimeout(timeout);
    try{
      await navigator.clipboard.writeText(code.textContent);
      status.textContent="Copied";
    }catch{
      window.getSelection().selectAllChildren(code);
      status.textContent="Selected. Use your device’s Copy command.";
    }
    timeout=setTimeout(()=>{status.textContent="";},4000);
  });
  header.append(status,button);
}
