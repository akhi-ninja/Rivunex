import {signal,onDispose} from "@rivunex/core";
import {element as e,text,mount,type DOMMount} from "@rivunex/runtime-dom";
import {parseUXDocument,renderUXPreview,exportUXSource,type UXDocument} from "@rivunex/ux";
import {demoDesign,examples} from "./fixtures.js";

const root=document.getElementById("rivunex-ux");
if(root){
  const local=root.dataset.mode==="local";
  const label=(title:string,control:DOMMount)=>e("label",{attrs:{class:"ux-label"}},[text(title),control]);
  const el=(tag:string,className:string,children:readonly DOMMount[])=>e(tag,{attrs:{class:className}},children);
  const options=["demo","openai","anthropic","gemini","local","compatible"];
  const names:Record<string,string>={demo:"Offline sample",openai:"OpenAI",anthropic:"Anthropic Claude",gemini:"Google Gemini",local:"Local model",compatible:"Custom compatible model"};
  function App(){
    const brief=signal(examples[0].prompt as string),revision=signal(false),provider=signal("demo");
    const available=signal<string[]>(["demo"]),pending=signal(false),status=signal("Ready · scripted sample. Actions are visual placeholders.");
    const design=signal<UXDocument>(demoDesign(brief())),device=signal<"desktop"|"mobile">("desktop");
    let frame:HTMLIFrameElement|undefined,controller:AbortController|undefined,disposed=false;
    onDispose(()=>{disposed=true;controller?.abort();frame?.remove();});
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
      const abort=new AbortController();controller=abort;pending.set(true);
      status.set(chosen==="demo"?"Building the scripted sample…":"Generating with "+names[chosen]+"… Your brief is sent to this provider.");
      try{
        let next:unknown;
        if(chosen==="demo"){
          next=demoDesign(prompt,previous);
        }else{
          const response=await fetch("/api/generate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({provider:chosen,prompt,...(previous?{previous}:{})}),signal:abort.signal,cache:"no-store"});
          if(!response.ok)throw Error(response.status===409?"Another generation is running.":"Generation failed. Check the configured model or refine the brief.");
          next=(await response.json()).document;
        }
        if(abort.signal.aborted||disposed)return;
        show(next);status.set(chosen==="demo"?"Sample ready · scripted layout, no model calls.":"Validated design ready. Review the prototype before export.");
      }catch(error){if(!disposed&&!abort.signal.aborted)status.set(error instanceof Error?error.message:"Generation failed.");}
      finally{if(controller===abort&&!disposed){controller=undefined;pending.set(false);}}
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
        e("p",{},[text(local?"Select a server-configured model or use the offline sample. Live generation sends the brief to the chosen provider.":"Try the built-in sample layouts. This public preview uses scripted data, not live AI. Run the local studio to use your own model.")])
      ]),
      el("div","ux-controls",[
        label("Model",e("select",{bindings:{value:provider,disabled:pending},events:{change:event=>provider.set((event.target as HTMLSelectElement).value)}},
          options.map(name=>e("option",{attrs:{value:name},bindings:{disabled:()=>!available().includes(name),hidden:()=>!available().includes(name)}},[text(names[name])])))),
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
