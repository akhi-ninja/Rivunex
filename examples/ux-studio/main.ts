import {signal,onDispose} from "@rivunex/core";
import {element as e,text,mount,type DOMMount} from "@rivunex/runtime-dom";
import {parseUXDocument,renderUXPreview,exportUXSource,type UXDocument} from "@rivunex/ux";
import {demoDesign,examples} from "./fixtures.js";

const root=document.getElementById("rivunex-ux");
if(root){
  const local=root.dataset.mode==="local",hosted=root.dataset.mode==="embedded";
  const label=(title:string,control:DOMMount)=>e("label",{attrs:{class:"ux-label"}},[text(title),control]);
  const el=(tag:string,className:string,children:readonly DOMMount[])=>e(tag,{attrs:{class:className}},children);
  const options=["demo","openai","anthropic","gemini","local","compatible"];
  const names:Record<string,string>={demo:"Offline sample",openai:"OpenAI",anthropic:"Anthropic Claude",gemini:"Google Gemini",local:"Local model",compatible:"Custom compatible model"};
  function App(){
    const brief=signal(examples[0].prompt as string),revision=signal(false),provider=signal("demo");
    const model=signal(""),available=signal<string[]>(hosted?["demo","openai","anthropic","gemini"]:["demo"]),pending=signal(false),status=signal("Ready · scripted sample. Actions are visual placeholders.");
    const design=signal<UXDocument>(demoDesign(brief())),device=signal<"desktop"|"mobile">("desktop");
    let keyInput:HTMLInputElement|undefined;
    let frame:HTMLIFrameElement|undefined,controller:AbortController|undefined,disposed=false;
    onDispose(()=>{disposed=true;controller?.abort();frame?.remove();if(keyInput)keyInput.value="";});
    function show(doc:unknown){
      const next=parseUXDocument(doc);
      const html=renderUXPreview(next);
      design.set(next);
      if(frame)frame.srcdoc=html;
    }
    if(local)void fetch("/api/providers",{cache:"no-store"}).then(async response=>{
      if(!response.ok)throw Error();
      const data:unknown=await response.json();
      if(!Array.isArray(data))throw Error();
      if(!disposed)available.set(options.filter(name=>name==="demo"||data.includes(name)));
    }).catch(()=>{if(!disposed)status.set("Provider list unavailable. Offline sample is still available.");});
    const button=(title:string,click:()=>void,extra:Record<string,unknown>={},disabled=()=>false)=>e("button",{
      attrs:{type:"button",...extra},bindings:{disabled},events:{click}
    },[text(title)]);
    async function generate(){
      const prompt=brief().trim();if(!prompt||prompt.length>4000){status.set("Enter a brief of 1–4000 characters.");return;}
      if(pending())return;
      const chosen=provider(),previous=revision()?design():undefined;
      const live=hosted&&chosen!=="demo";
      const selectedModel=model().trim();
      let key="";
      if(live){
        if(location.protocol!=="https:"){status.set("Live requests require HTTPS. Use the offline or local Studio instead.");return;}
        if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(selectedModel)){status.set("Enter a model ID supported by your provider account.");return;}
        key=keyInput?.value.trim()??"";
        if(!/^[A-Za-z0-9_.-]{16,512}$/.test(key)){status.set("Enter a temporary API key for the selected model.");return;}
        if(JSON.stringify({prompt,previous,model:selectedModel}).includes(key)){status.set("Remove credentials from the design brief.");return;}
        if(keyInput)keyInput.value="";
      }
      const abort=new AbortController();controller=abort;pending.set(true);
      status.set(chosen==="demo"?"Building the scripted sample…":"Generating with "+names[chosen]+"… Your brief is sent to this provider.");
      try{
        let next:unknown;
        if(chosen==="demo"){
          next=demoDesign(prompt,previous);
        }else{
          const headers:Record<string,string>={"content-type":"application/json"};
          if(live)headers.authorization="Bearer "+key;
          const request=fetch(live?"/api/ux-generate/":"/api/generate",{method:"POST",headers,
            body:JSON.stringify({provider:chosen,prompt,...(live?{model:selectedModel}:{}),...(previous?{previous}:{})}),
            signal:abort.signal,cache:"no-store",credentials:"same-origin",redirect:"error"});
          key="";delete headers.authorization;
          const response=await request;
          if(!response.ok)throw Error(response.status===409||response.status===429?"Studio busy. Try again shortly.":response.status===504?"Generation timed out. Previous design retained.":live?"Generation failed. Check your key, model access and brief.":"Generation failed. Check the configured model or refine the brief.");
          next=(await response.json()).document;
        }
        if(abort.signal.aborted||disposed)return;
        show(next);status.set(chosen==="demo"?"Sample ready · scripted layout, no model calls.":"Validated design ready. Review the prototype before export.");
      }catch(error){if(!disposed&&!abort.signal.aborted)status.set(error instanceof Error&&["Studio busy. Try again shortly.","Generation timed out. Previous design retained.","Generation failed. Check your key, model access and brief.","Generation failed. Check the configured model or refine the brief."].includes(error.message)?error.message:"Generation failed. Previous design retained.");}
      finally{key="";if(controller===abort&&!disposed){controller=undefined;pending.set(false);}}
    }
    function cancel(){controller?.abort();status.set("Generation cancelled. Previous design retained.");}
    function download(format:"tsx"|"css"|"json"){
      const source=exportUXSource(design());
      const content=format==="tsx"?source.tsx:format==="css"?source.css:JSON.stringify(design(),null,2);
      const name=format==="tsx"?"Experience.tsx":format==="css"?"experience.css":"experience.json";
      const url=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"}));
      const anchor=document.createElement("a");anchor.href=url;anchor.download=name;anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    return el("section","ux-studio",[
      el("div","ux-header",[
        e("h2",{},[text("UX Studio")]),
        e("p",{},[text(local?"Select a server-configured model or use the offline sample. Live generation sends the brief to the chosen provider.":"Start with a free sample, or generate a real design using your own OpenAI, Claude or Gemini API key.")])
      ]),
      el("div","ux-controls",[
        label("Model",e("select",{bindings:{value:provider,disabled:pending},events:{change:event=>{provider.set((event.target as HTMLSelectElement).value);model.set("");if(keyInput)keyInput.value="";}}},
          options.map(name=>e("option",{attrs:{value:name},bindings:{disabled:()=>!available().includes(name),hidden:()=>!available().includes(name)}},[text(names[name])])))),
        ...(hosted?[e("div",{attrs:{class:"ux-live"},bindings:{hidden:()=>provider()==="demo"}},[
          label("Model ID",e("input",{attrs:{type:"text",maxlength:120,placeholder:"Enter the model ID from your provider",autocomplete:"off",spellcheck:"false"},bindings:{value:model,disabled:pending},events:{input:event=>model.set((event.target as HTMLInputElement).value)}})),
          label("Temporary provider API key",e("input",{attrs:{type:"password",maxlength:512,autocomplete:"off",spellcheck:"false",placeholder:"Paste a dedicated test key"},bindings:{disabled:pending},ref:node=>{keyInput=node as HTMLInputElement|undefined;}})),
          e("p",{attrs:{class:"ux-note"}},[text("Your key is sent once over HTTPS to Rivunex and forwarded only to the selected provider. It is not stored by Studio and the field clears on submission. The provider bills your account. Use a restricted test key and revoke it after use. Your brief and current design are shared with the provider; do not enter confidential data.")])
        ])]:[]),
        label("Design brief",e("textarea",{attrs:{rows:4,maxlength:4000,placeholder:"Describe an interface…"},bindings:{value:brief,disabled:pending},events:{input:event=>brief.set((event.target as HTMLTextAreaElement).value)}})),
        el("div","ux-samples",examples.map(sample=>button(sample.label,()=>{brief.set(sample.prompt);revision.set(false);},{class:"ux-chip"},pending))),
        e("label",{attrs:{class:"ux-check"}},[e("input",{attrs:{type:"checkbox"},bindings:{checked:revision,disabled:pending},events:{change:event=>revision.set((event.target as HTMLInputElement).checked)}}),text("Revise the current design (try “dark”, “light” or “compact” in sample mode)")]),
        el("div","ux-actions",[
          button("Generate UX",()=>void generate(),{class:"ux-primary"},pending),
          button("Cancel",cancel,{},()=>!pending())
        ]),
        e("p",{attrs:{role:"status","aria-live":"polite",class:"ux-status"}},[text(status)])
      ]),
      el("div","ux-preview-panel",[
        el("div","ux-toolbar",[
          e("h3",{},[text("Design preview")]),
          e("div",{attrs:{class:"ux-actions","aria-label":"Preview width",role:"group"}},[
            e("button",{attrs:{type:"button"},bindings:{"aria-pressed":()=>String(device()==="desktop")},events:{click:()=>device.set("desktop")}},[text("Desktop")]),
            e("button",{attrs:{type:"button"},bindings:{"aria-pressed":()=>String(device()==="mobile")},events:{click:()=>device.set("mobile")}},[text("Mobile")])
          ])
        ]),
        e("div",{bindings:{class:()=>device()==="mobile"?"ux-frame ux-mobile":"ux-frame"},ref:host=>{
          if(!host){frame=undefined;return;}
          frame=document.createElement("iframe");frame.title="Sandboxed generated UX preview";
          frame.setAttribute("sandbox","");frame.setAttribute("referrerpolicy","no-referrer");
          frame.srcdoc=renderUXPreview(design());host.append(frame);
        }}),
        e("p",{attrs:{class:"ux-note"}},[text("Prototype only. Buttons and fields are inert; no data is submitted, scripts executed or external assets loaded.")])
      ]),
      el("div","ux-export",[
        e("h3",{},[text("Export editable source")]),
        el("div","ux-actions",[button("Download TSX",()=>download("tsx")),button("Download CSS",()=>download("css")),button("Download JSON",()=>download("json"))]),
        e("details",{},[e("summary",{},[text("View generated TSX")]),e("pre",{},[e("code",{},[text(()=>exportUXSource(design()).tsx)])])]),
        e("details",{},[e("summary",{},[text("View validated design JSON")]),e("pre",{},[e("code",{},[text(()=>JSON.stringify(design(),null,2))])])])
      ])
    ]);
  }
  root.replaceChildren();mount(root,App,{});
}
