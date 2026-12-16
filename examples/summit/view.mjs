import {signal} from "@rivunex/core";
import {sessions} from "./schedule.mjs";

export function planner({element:e,text:t},save){
  const filter=signal("All"),saved=signal([]),notice=signal("");
  const selected=s=>saved().includes(s.id);
  const matches=s=>filter()==="All" || filter()===s.track || (filter()==="Saved" && selected(s));
  function toggle(s){
    const next=selected(s)?saved().filter(id=>id!==s.id):[...saved(),s.id];
    saved.set(next);
    try{save(next);notice.set("");}
    catch{notice.set("Storage unavailable. Your choices will last until you reload.");}
  }
  const label=(tag,cls,value)=>e(tag,{attrs:{class:cls}},[t(value)]);
  const page=()=>e("main",{},[
    e("header",{},[
      label("strong","brand","Rivunex"),label("span","demo","Demo event"),
      e("a",{attrs:{href:"https://github.com/akhi-ninja/Rivunex"}},[t("GitHub ↗")])
    ]),
    e("section",{attrs:{class:"hero"}},[
      label("div","eyebrow","ONLINE   /   MAY 14, 2027"),
      label("h1","headline","Rivunex Summit"),
      label("p","intro","One day. Six sessions. Build your own schedule."),
      e("div",{attrs:{class:"art","aria-hidden":"true"}},Array.from({length:14},()=>e("i")))
    ]),
    e("div",{attrs:{class:"heading"}},[
      label("h2","title","Session schedule"),
      label("span","zone","New York time · EDT")
    ]),
    e("nav",{attrs:{"aria-label":"Filter sessions"}},[
      ...["All","Core","Design","Server","Saved"].map(name=>e("button",{
        attrs:{type:"button"},bindings:{"aria-pressed":()=>filter()===name},
        events:{click:()=>filter.set(name)}
      },[t(name==="Saved"?()=>"Saved ("+saved().length+")":name)])),
      e("a",{attrs:{class:"export",download:"rivunex-demo.ics"},bindings:{
        href:()=>saved().length?"/api/schedule?format=ics&ids="+saved().join(","):null,
        hidden:()=>!saved().length
      }},[t("Export calendar ↓")])
    ]),
    e("div",{attrs:{role:"status",class:"status"}},[
      t(()=>notice() || (filter()==="Saved"&&!saved().length?"No saved sessions yet. Choose All and save a talk to get started.":""))
    ]),
    ...sessions.map(s=>e("article",{bindings:{hidden:()=>!matches(s)}},[
      e("div",{attrs:{class:"time"}},[t(s.start),label("small","","until "+s.end)]),
      e("details",{},[
        e("summary",{},[label("span","tag "+s.track,s.track),label("strong","talk",s.title),label("span","speaker",s.speaker)]),
        label("p","summary",s.description)
      ]),
      e("button",{attrs:{class:"save",type:"button","aria-label":"Save "+s.title},
        bindings:{"aria-pressed":()=>selected(s)},events:{click:event=>{
          const button=event.currentTarget;
          const returnFocus=filter()==="Saved"&&button===button.ownerDocument.activeElement;
          toggle(s);
          // Removing a saved talk hides the focused control.
          if(returnFocus)button.closest("main").querySelector('nav button[aria-pressed="true"]').focus();
        }}},[t(()=>selected(s)?"✓ Saved":"+ Save")])
    ])),
    e("footer",{},[t("Fictional event · Saved on this device"),e("a",{attrs:{href:"/api/schedule?format=json"}},[t("Schedule API ↗")])])
  ]);
  return {page,restore(ids){
    if(Array.isArray(ids))saved.set(sessions.map(s=>s.id).filter(id=>ids.includes(id)));
  }};
}
