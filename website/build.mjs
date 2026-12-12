import {readFile,readdir} from "node:fs/promises";
import {resolve} from "node:path";
import {generateStaticSite} from "@rivunex/ssg";
import {writeStaticSite} from "@rivunex/ssg/node";
import {element as e,text as t} from "@rivunex/runtime-server";
import {sections} from "./content.mjs";
const github="https://github.com/akhi-ninja/Rivunex";
const origin=process.env.RIVUNEX_DOCS_ORIGIN??(process.env.VERCEL_ENV==="production"&&process.env.VERCEL_PROJECT_PRODUCTION_URL?"https://"+process.env.VERCEL_PROJECT_PRODUCTION_URL:"https://rivunex.invalid");
const preview=origin==="https://rivunex.invalid"||process.env.VERCEL_ENV==="preview";
const link=(href,label,attrs={})=>e("a",{attrs:{href,...attrs}},[t(label)]);
const tag=(name,cls,children)=>e(name,{attrs:{class:cls}},children);
const p=value=>e("p",{},[t(value)]);
const groups=[...new Set(sections.map(s=>s.group))];
const nav=current=>e("nav",{attrs:{"aria-label":"Documentation",class:"sidebar"}},groups.map(group=>tag("div","nav-group",[
  tag("p","nav-heading",[t(group)]),
  ...sections.filter(s=>s.group===group).map(s=>link("/docs/"+s.slug+"/",s.title,{"aria-current":current===s.slug?"page":null}))
])));
const header=()=>tag("header","topbar",[
  e("a",{attrs:{href:"/",class:"brand"}},[e("img",{attrs:{src:"/logo.svg",alt:"",width:36,height:36}}),t("rivunex")]),tag("span","preview",[t("Developer preview")]),
  tag("div","toplinks",[link("/docs/getting-started/","Docs"),link("/docs/performance/","Benchmarks"),link("/docs/releases/","Releases"),link(github,"GitHub")])
]);
const footer=()=>tag("footer","footer",[p("Rivunex · MIT licensed · Experimental development"),link("https://myc.dev/","Platinum Sponsor · MYC.dev"),link("https://github.com/sponsors/akhi-ninja","Sponsor Rivunex"),link(github,"Source repository")]);
function shell(current,content){
 return e("div",{},[link("#content","Skip to content",{class:"skip"}),header(),
   tag("div","docs-layout",[nav(current),e("main",{attrs:{id:"content",class:"article",tabindex:-1}},content)]),footer()]);
}
function renderBlock(block){
 if(block[0]==="p")return p(block[1]);
 if(block[0]==="h")return e("h2",{},[t(block[1])]);
 if(block[0]==="code")return e("pre",{},[e("code",{},[t(block[1])])]);
 if(block[0]==="link")return pLink(block[2],block[1]);
 throw Error("Unknown documentation block");
}
function pLink(path,label){return e("p",{},[link(github+"/blob/main/"+path,label+" ↗")]);}
const packages=[];
for(const name of (await readdir(new URL("../packages/",import.meta.url),{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name).sort()){
 const manifest=JSON.parse(await readFile(new URL("../packages/"+name+"/package.json",import.meta.url),"utf8"));
 packages.push({name,manifest});
}
const features=[
 ["01","Direct rendering","Fine-grained signals and owned mount instructions.","reactivity"],
 ["02","Full-stack web","Routing, server actions, SSR, SSG and regeneration.","routing"],
 ["03","Universal UI","Web and experimental native view contracts.","components"],
 ["04","AI tooling","Optional providers, agents, MCP and compiler metadata.","ai"],
 ["05","Offline-first","Persistent queues and explicit synchronization.","offline"],
 ["06","Quality by design","Accessibility checks, benchmarks and security gates.","security"]
];
const home=()=>e("div",{},[link("#content","Skip to content",{class:"skip"}),header(),e("main",{attrs:{id:"content",class:"landing",tabindex:-1}},[
 tag("section","hero",[
  tag("p","eyebrow",[t("OPEN SOURCE · TYPESCRIPT FIRST")]),
  e("h1",{},[t("One framework."),e("br"),t("Every platform."),e("br"),tag("span","accent",[t("Every runtime.")])]),
  tag("p","lead",[t("Fine-grained reactive applications for the web, server and experimental native mobile hosts. Build directly, without a general-purpose virtual DOM.")]),
  tag("div","actions",[link("/docs/getting-started/","Get started",{class:"primary"}),link(github,"Explore source",{class:"secondary"})]),
  tag("p","notice",[t("Experimental developer preview · Alpha release in progress")]),tag("div","metrics",[tag("div","metric",[e("strong",{},[t("25")]),p("Modular packages")]),tag("div","metric",[e("strong",{},[t("3")]),p("Browser engines tested")]),tag("div","metric",[e("strong",{},[t("2")]),p("Native simulator hosts")])])
 ]),
 tag("section","features",[e("h2",{},[t("A modular foundation")]),tag("div","grid",features.map(([n,title,desc,slug])=>tag("article","feature",[
  tag("span","number",[t(n)]),e("h3",{},[t(title)]),p(desc),link("/docs/"+slug+"/","Read guide →")
 ])))]),
 e("a",{attrs:{href:"https://myc.dev/",class:"platinum"}},[e("img",{attrs:{src:"/myc-platinum.svg",alt:"MYC.dev — Official Platinum Sponsor of Rivunex",width:1000,height:188}})]),
 tag("section","example",[e("h2",{},[t("Small reactive primitives. Explicit behavior.")]),e("pre",{},[e("code",{},[t('import { signal, effect } from "@rivunex/core";\n\nconst count = signal(0);\nconst stop = effect(() => console.log(count()));\ncount.set(1);\nstop();')])]),link("/docs/reactivity/","Learn about signals →")])
]),footer()]);
const pages=[{path:"/",meta:{title:"Rivunex — One framework. Every platform. Every runtime.",description:"Experimental open-source TypeScript framework for direct reactive rendering."},noIndex:preview,render:home}];
for(const [i,section] of sections.entries()){
 const next=sections[i+1];
 pages.push({path:"/docs/"+section.slug,meta:{title:section.title+" | Rivunex",description:section.description},noIndex:preview,render:()=>shell(section.slug,[
  tag("p","eyebrow",[t(section.group)]),e("h1",{},[t(section.title)]),tag("p","lead",[t(section.description)]),
  ...section.blocks.map(renderBlock),
  ...(section.slug==="packages"?packages.map(({name,manifest})=>tag("section","package",[
    e("h2",{},[t(manifest.name)]),p("Development version "+manifest.version+" · "+(manifest.private?"Private workspace":"Review publication status")),
    p("Exports: "+Object.keys(manifest.exports??{}).join(", ")),pLink("packages/"+name+"/README.md","Package README")
  ])):[]),
  ...(next?[tag("div","next",[link("/docs/"+next.slug+"/","Next: "+next.title+" →")])]:[])
 ])});
}
const site=await generateStaticSite({origin,pages,defaults:{siteName:"Rivunex"},robots:preview?{disallow:["/"]}:{allow:["/"]}});
const css=await readFile(new URL("style.css",import.meta.url),"utf8");
const logo=await readFile(new URL("logo.svg",import.meta.url),"utf8");
// SSG currently has no asset/head injection API; add a fixed trusted stylesheet link to generated HTML.
const sponsor=await readFile(new URL("myc-platinum.svg",import.meta.url),"utf8");
const result={pageCount:site.pageCount,files:[{path:"myc-platinum.svg",content:sponsor,contentType:"image/svg+xml"},...site.files.map(file=>file.contentType.startsWith("text/html")?{...file,content:file.content.replace("</head>",'<link rel="icon" type="image/svg+xml" href="/logo.svg"><link rel="stylesheet" href="/style.css">\n</head>')}:file),{path:"style.css",content:css,contentType:"text/css; charset=utf-8"},{path:"logo.svg",content:logo,contentType:"image/svg+xml"}]};
await writeStaticSite(result,resolve(process.argv[2]??"website/dist"));
console.log("Generated",result.pageCount,"documentation pages");
