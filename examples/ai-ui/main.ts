import {
  createAI,createAIUIRegistry,createAIUIState,defineAIComponent,type AIUIDocument,type AIUIProps,type AIUIValue
} from "@rivunex/ai";
import {computed,onDispose,onMount,signal} from "@rivunex/core";
import {each,element,mount,text,type DOMMount} from "@rivunex/runtime-dom";
import "./style.css";

function record(value:AIUIValue):value is AIUIProps{
  return value!==null&&typeof value==="object"&&!Array.isArray(value);
}
function keys(props:AIUIProps,expected:string[]){
  if(Object.keys(props).length!==expected.length||!expected.every(key=>Object.hasOwn(props,key)))throw Error("Unexpected field");
}
function str(value:AIUIValue,length=100){
  if(typeof value!=="string"||!value.trim()||value.length>length)throw Error("Expected a short string");
  return value;
}

const metric=defineAIComponent({
  name:"metric",description:"Metric card. label, value and detail are short text strings.",
  example:{label:"Revenue",value:"$42,800",detail:"+12% vs. prior month"},
  parse(props){keys(props,["label","value","detail"]);return {label:str(props.label),value:str(props.value),detail:str(props.detail)};},
  render:props=>element("article",{attrs:{class:"panel metric"}},[
    element("h2",{},[text(props.label)]),element("p",{attrs:{class:"metric-value"}},[text(props.value)]),
    element("p",{attrs:{class:"muted"}},[text(props.detail)])
  ])
});

const barChart=defineAIComponent({
  name:"barChart",description:"Bar chart with title, unit, and 1–8 rows containing label and nonnegative numeric value.",
  example:{title:"Revenue by channel",unit:"USD",rows:[{label:"Online",value:18000},{label:"Store",value:9200}]},
  parse(props){
    keys(props,["title","unit","rows"]);
    if(!Array.isArray(props.rows)||!props.rows.length||props.rows.length>8)throw Error("Invalid rows");
    const rows=props.rows.map((row:AIUIValue)=>{
      if(!record(row))throw Error("Invalid row");
      keys(row,["label","value"]);
      if(typeof row.value!=="number"||row.value<0||row.value>1e9)throw Error("Invalid value");
      return {label:str(row.label),value:row.value};
    });
    return {title:str(props.title),unit:str(props.unit,20),rows};
  },
  render:props=>{
    const max=Math.max(1,...props.rows.map(row=>row.value));
    return element("article",{attrs:{class:"panel chart"}},[
      element("h2",{},[text(props.title)]),element("p",{attrs:{class:"muted"}},[text(props.unit)]),
      element("div",{attrs:{class:"bars"}},props.rows.map(row=>element("div",{attrs:{class:"bar-row"}},[
        element("div",{attrs:{class:"bar-label"}},[text(row.label),element("strong",{},[text(row.value.toLocaleString("en-US"))])]),
        element("progress",{attrs:{max,value:row.value,"aria-label":row.label+" "+row.value+" "+props.unit}},[])
      ])))
    ]);
  }
});

const insight=defineAIComponent({
  name:"insight",description:"A read-only insight panel with title and body text.",
  example:{title:"Next step",body:"Review the latest performance report."},
  parse(props){keys(props,["title","body"]);return {title:str(props.title),body:str(props.body,600)};},
  render:props=>element("article",{attrs:{class:"panel insight"}},[
    element("h2",{},[text(props.title)]),element("p",{},[text(props.body)])
  ])
});
const registry=createAIUIRegistry<DOMMount>({components:[metric,barChart,insight]});
const samples:Record<string,AIUIDocument>={
  sales:{version:1,blocks:[
    {component:"metric",props:{label:"Revenue",value:"$42,800",detail:"+12% vs. prior month"}},
    {component:"metric",props:{label:"Orders",value:"1,248",detail:"Across all channels"}},
    {component:"metric",props:{label:"Avg. order",value:"$34.29",detail:"Current month"}},
    {component:"barChart",props:{title:"Revenue by channel",unit:"USD",rows:[{label:"Online",value:24000},{label:"Retail",value:12800},{label:"Partners",value:6000}]}},
    {component:"insight",props:{title:"Sales insight",body:"Online sales account for 56% of this sample revenue. Compare channel performance and prioritize the strongest opportunities."}}
  ]},
  support:{version:1,blocks:[
    {component:"metric",props:{label:"Open tickets",value:"35",detail:"Across support queues"}},
    {component:"metric",props:{label:"Resolved today",value:"62",detail:"Sample daily total"}},
    {component:"metric",props:{label:"Satisfaction",value:"96%",detail:"Survey responses"}},
    {component:"barChart",props:{title:"Open tickets by priority",unit:"Tickets",rows:[{label:"High",value:5},{label:"Medium",value:12},{label:"Low",value:18}]}},
    {component:"insight",props:{title:"Queue insight",body:"Five high-priority items need review. Assign owners based on your team's normal escalation policy."}}
  ]},
  inventory:{version:1,blocks:[
    {component:"metric",props:{label:"SKUs",value:"186",detail:"Active catalog"}},
    {component:"metric",props:{label:"Low stock",value:"12",detail:"Below reorder point"}},
    {component:"metric",props:{label:"Available units",value:"3,640",detail:"Across categories"}},
    {component:"barChart",props:{title:"Units by category",unit:"Units",rows:[{label:"Home",value:1250},{label:"Apparel",value:920},{label:"Accessories",value:830},{label:"Other",value:640}]}},
    {component:"insight",props:{title:"Inventory insight",body:"Twelve items are below their sample reorder point. Review supplier lead times before taking purchasing action."}}
  ]}
};
// Explicitly deterministic fixtures; no API key, paid inference or network.
const ai=createAI({model:"offline-demo",provider:{async generate(req){
  const selected=req.messages.at(-1)?.content??"sales";
  await new Promise(resolve=>setTimeout(resolve,220));
  const document=samples[selected];
  if(!document)throw Error("Unknown example");
  return {text:JSON.stringify(document)};
}}});

function App(){
  const ui=createAIUIState(ai,registry),selected=signal("sales");
  const views=computed(()=>{const doc=ui.document();return doc?registry.render(doc):[];});
  onDispose(ui.dispose);
  function load(key:string){
    selected.set(key);void ui.run({messages:[{role:"user",content:key}]});
  }
  onMount(()=>load("sales"));
  const choice=(key:string,label:string)=>element("button",{
    attrs:{type:"button"},bindings:{"aria-pressed":()=>String(selected()===key)},events:{click:()=>load(key)}
  },[text(label)]);
  return element("main",{attrs:{class:"shell"}},[
    element("header",{attrs:{class:"hero"}},[
      element("p",{attrs:{class:"eyebrow"}},[text("Rivunex AI · Offline demo")]),
      element("h1",{},[text("Generative UI")]),
      element("p",{},[text("Choose a sample request. A validated JSON document selects trusted components from the registry.")])
    ]),
    element("nav",{attrs:{"aria-label":"Sample dashboard",class:"choices"}},[
      choice("sales","Sales overview"),choice("support","Support queue"),choice("inventory","Inventory snapshot"),
      element("button",{attrs:{type:"button",class:"stop"},bindings:{disabled:()=>ui.status()!=="running"},events:{click:ui.cancel}},[text("Stop")])
    ]),
    element("div",{attrs:{role:"status","aria-live":"polite",class:"status"}},[text(()=>{
      const status=ui.status();
      if(status==="running")return "Validating sample response…";
      if(status==="complete")return ui.document()!.blocks.length+" registered components rendered";
      if(status==="cancelled")return "Request stopped";
      return ui.error()??"Choose a sample";
    })]),
    element("section",{attrs:{class:"dashboard","aria-label":"Generated dashboard"},bindings:{"aria-busy":()=>String(ui.status()==="running")}},[
      each(views,view=>view,read=>read())
    ]),
    element("section",{attrs:{class:"source"}},[
      element("details",{},[
        element("summary",{},[text("Inspect validated JSON")]),
        element("pre",{},[text(()=>ui.document()?JSON.stringify(ui.document(),null,2):"No completed document")])
      ])
    ]),
    element("footer",{},[
      element("a",{attrs:{href:"https://www.rivunex.org/"}},[text("Rivunex")]),
      text(" · Scripted data, no live model calls. No generated HTML or executable code.")
    ])
  ]);
}
const root=document.getElementById("app");
if(root)mount(root,App,{});
