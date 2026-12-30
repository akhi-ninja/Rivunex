import {readFile,readdir} from "node:fs/promises";
import {resolve} from "node:path";
import {generateStaticSite} from "@rivunex/ssg";
import {writeStaticSite} from "@rivunex/ssg/node";
import {element as e,text as t,escapeHTML} from "@rivunex/runtime-server";
import api from "../compatibility/web-1.0.json" with {type:"json"};
import {buildWithAI} from "./build-with-ai.mjs";
import {aiDownloads} from "./ai-downloads.mjs";
import {sections} from "./content.mjs";
import {showcase,showcaseAssets} from "./showcase.mjs";
import {comparePath,comparison} from "./compare.mjs";
import {buildProjectWalkthrough} from "./migrate-project-build.mjs";
import {buildMigrationPreview} from "./migrate-preview.mjs";
import {migratePath,migrationPage} from "./migrate.mjs";
import {buildChat} from "../examples/ai-chat/build.mjs";
import {buildStudio} from "../examples/ux-studio/build.mjs";
import {install,starterArchive,starterPath} from "./quickstart.mjs";
import {author} from "../scripts/package-metadata.mjs";
import {aboutPath,github,linkedin,origin,page,preview,sitemap,socialImage,sourceURL} from "./metadata.mjs";

// Published version is independent of private workspace versions and future candidates.
const buildAIPath="/build-with-ai/";
const release="1.0.0";
const aiRelease="1.2.0";
const aiInstall="npm install @rivunex/ai@"+aiRelease;
const aiNpm="https://www.npmjs.com/package/@rivunex/ai/v/"+aiRelease;
const uxRelease="0.1.0";
const uxInstall="npm install @rivunex/ux@"+uxRelease;
const uxNpm="https://www.npmjs.com/package/@rivunex/ux/v/"+uxRelease;
const webNames=Object.keys(api).filter(name=>name.split("/").length===2);
const descriptions={
  core:"Create signals and components, share context and manage cleanup.",
  "runtime-dom":"Mount a component in the browser and bind DOM events, forms and lists.",
  reactivity:"Use signals, effects and computed values independently of a renderer.",
  renderer:"Implement a custom host for mounting elements and updating their properties.",
  "runtime-server":"Render a component to an HTML string or a readable stream.",
  hydration:"Connect browser interactions to server-rendered HTML.",
  store:"Manage shared state, select values and persist snapshots.",
  router:"Match routes, navigate between views and run guards.",
  compiler:"Compile TSX and provide JSX types for TypeScript.",
  vite:"Apply the Rivunex compiler during Vite development and production builds."
};
const link=(href,label,attrs={})=>e("a",{attrs:{href,...attrs}},[t(label)]);
const tag=(name,cls,children)=>e(name,{attrs:{class:cls}},children);
const p=value=>e("p",{},[t(value)]);
const groups=[...new Set(sections.map(s=>s.group))];
const nav=current=>e("nav",{attrs:{"aria-label":"Documentation",class:"sidebar"}},groups.map(group=>tag("div","nav-group",[
  tag("p","nav-heading",[t(group)]),
  ...sections.filter(s=>s.group===group).map(s=>link("/docs/"+s.slug+"/",s.title,{"aria-current":current===s.slug?"page":null}))
])));
const header=(current)=>tag("header","topbar",[
  e("a",{attrs:{href:"/",class:"brand"}},[e("img",{attrs:{src:"/logo.svg",alt:"",width:36,height:36}}),t("rivunex")]),
  tag("div","release-links",[link("/docs/releases/","Web "+release,{class:"preview"}),link("/docs/ai/","AI "+aiRelease,{class:"preview ai-version"})]),
  tag("div","toplinks",[link("/docs/getting-started/","Docs"),link("/docs/packages/","Packages"),link(buildAIPath,"Build with AI",{"aria-current":current==="build-ai"?"page":null}),link("/docs/ux/","UX Studio"),link(comparePath,"Compare",{"aria-current":current==="compare"?"page":null}),link(migratePath,"Migrate",{"aria-current":current==="migrate"?"page":null}),link("/docs/releases/","Releases"),link(aboutPath,"About"),link(github,"GitHub")])
]);
const footer=()=>tag("footer","footer",[
  e("p",{},[t("Rivunex · Created by "),link(aboutPath,author.name),t(" · MIT license")]),
  link("https://myc.dev/","Platinum Sponsor · MYC.dev"),
  link("https://github.com/sponsors/akhi-ninja","Sponsor Rivunex"),link(github,"Source repository")
]);
function shell(current,content){
  return e("div",{},[link("#content","Skip to content",{class:"skip"}),header(),
    tag("div","docs-layout",[
      e("details",{attrs:{class:"guide-menu",open:true}},[e("summary",{},[t("Browse documentation")]),nav(current)]),
      e("main",{attrs:{id:"content",class:"article",tabindex:-1}},content)
    ]),footer()]);
}
function snippet(value,label="Example"){
  return tag("div","snippet",[
    tag("div","snippet-header",[tag("span","snippet-label",[t(label)])]),
    e("pre",{},[e("code",{},[t(value)])])
  ]);
}
function renderBlock([kind,value,extra]){
  if(kind==="ux")return e("div",{attrs:{id:"rivunex-ux","data-mode":"embedded"}},[p("Enable JavaScript to try live or offline UX Studio, or run the local example below.")]);
  if(kind==="chat")return e("div",{attrs:{id:"rivunex-chat","data-mode":"embedded"}},[
    p("Enable JavaScript to try the sample chat, or run the local example below.")
  ]);
  if(kind==="p")return p(value);
  if(kind==="h")return e("h2",{},[t(value)]);
  if(kind==="code")return snippet(value,extra);
  if(kind==="link")return pLink(extra,value);
  if(kind==="url")return e("p",{},[link(extra,value+" →")]);
  if(kind==="download")return link(extra,value,{class:"primary",download:starterPath});
  throw Error("Unknown documentation block");
}
function pLink(path,label){return e("p",{},[link(sourceURL(path),label+" ↗")]);}
const packages=[];
for(const name of (await readdir(new URL("../packages/",import.meta.url),{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name).sort()){
  const manifest=JSON.parse(await readFile(new URL("../packages/"+name+"/package.json",import.meta.url),"utf8"));
  packages.push({name,manifest,stable:webNames.includes(manifest.name)});
}
function packageList(stable){
  const entries=packages.filter(pkg=>pkg.stable===stable&&pkg.name!=="ai"&&pkg.name!=="ux");
  if(stable){
    const order=Object.keys(descriptions);
    entries.sort((a,b)=>order.indexOf(a.name)-order.indexOf(b.name));
  }
  return [e("h2",{},[t(stable?"Stable web "+release:"Experimental workspaces")]),
    p(stable?"These "+entries.length+" packages are available on npm. Choose a package to see its README and public imports.":
      "These "+entries.length+" workspaces are outside the published web, AI and UX releases. Follow the contributor guide to build them from source."),
    ...entries.map(({name,manifest})=>{
      const dev=name==="compiler"||name==="vite";
      const spec=manifest.name+"@"+release;
      const paths=stable?Object.keys(api).filter(path=>path===manifest.name||path.startsWith(manifest.name+"/"))
        :Object.keys(manifest.exports??{}).map(key=>key.replace(/^\./,manifest.name));
      return tag("section","package",[
        e("h3",{},[t(manifest.name)]),
        ...(stable?[p(descriptions[name]),link("https://www.npmjs.com/package/"+manifest.name+"/v/"+release,"npm · "+release),
          snippet("npm install "+(dev?"--save-dev ":"")+spec,"Terminal")]:[]),
        p("Import paths · "+paths.join(", ")),pLink("packages/"+name+"/README.md","Read "+manifest.name+" documentation")
      ]);
    })];
}
function publishedAI(){
  return [e("h2",{},[t("Rivunex AI "+aiRelease)]),p("Optional AI SDK for the stable web runtime. Published separately from the ten web packages."),
    tag("section","package",[
      e("h3",{},[t("@rivunex/ai")]),
      p("Streaming chat, model routing, generative UI, agents, workflows, knowledge retrieval and governance."),
      link(aiNpm,"npm · "+aiRelease),snippet(aiInstall,"Terminal"),
      p("Import paths · @rivunex/ai, @rivunex/ai/reactive, @rivunex/ai/server"),
      e("p",{},[link("/docs/ai/","AI guide →")])
    ])];
}
function publishedUX(){
  return [e("h2",{},[t("Rivunex UX "+uxRelease)]),p("Independent experimental SDK for validated generative UX and editable source export."),
    tag("section","package",[
      e("h3",{},[t("@rivunex/ux")]),
      p("Generate and revise designs with compatible AI providers; preview and export TSX, CSS and JSON."),
      link(uxNpm,"npm · "+uxRelease),snippet(uxInstall,"Terminal"),
      p("Import paths · @rivunex/ux, @rivunex/ux/server"),
      e("p",{},[link("/docs/ux/","UX guide and live Studio →")])
    ])];
}
const features=[
  ["Direct rendering","Read signals in TSX and update the DOM when their values change.","components"],
  ["State management","Share application state and subscribe to selected values.","state"],
  ["Routing","Connect named routes, protect unsaved edits and retain shared layouts.","routing"],
  ["Server rendering","Stream HTML and hydrate interactive elements in the browser.","rendering"],
  ["Performance","Run benchmarks and interpret browser measurements.","performance"],
  ["Experimental native apps","Explore iOS and Android hosts in the source workspace.","native"]
];
const aiFeatures=[
  ["Generative UI","Render validated, application-owned components from model output."],
  ["Model routing","Choose providers on the server with opt-in availability fallback."],
  ["Reactive agents & workflows","Coordinate authorized tools and sequential agent workflows with signal-based progress."],
  ["RAG & scoped memory","Retrieve authorized knowledge with source references and explicit memory scopes."],
  ["Tracing & DevTools","Inspect bounded metadata-only execution traces for models, agents and tools."],
  ["Governance & evaluations","Apply input, output and tool policies, audit decisions and run regression gates."]
];
const home=()=>e("div",{},[link("#content","Skip to content",{class:"skip"}),header(),e("main",{attrs:{id:"content",class:"landing",tabindex:-1}},[
  tag("section","hero",[
    tag("div","hero-main",[
      tag("div","hero-copy",[
        tag("p","eyebrow",[t("OPEN SOURCE · TYPESCRIPT FIRST")]),
        e("h1",{},[t("One framework."),e("br"),t("Every platform."),e("br"),tag("span","accent",[t("Every runtime.")])]),
        tag("p","lead",[t("Rivunex is an open-source TypeScript framework created by "),link(aboutPath,author.name),
          t(". Build reactive web apps with signals, direct DOM updates, server rendering and integrated AI.")]),
        tag("div","actions",[link("/docs/getting-started/","Get started",{class:"primary"}),link(buildAIPath,"Build with AI",{class:"secondary"}),link(comparePath,"Compare frameworks",{class:"secondary"})]),
        snippet(install,"Web runtime")
      ]),
      tag("div","hero-art",[
        e("img",{attrs:{src:"/rivunex-mascot.webp",alt:"Rivunex’s purple and orange 3D robot mascot",width:900,height:900,fetchpriority:"high",decoding:"async"}})
      ])
    ]),
    tag("div","metrics",[
      tag("div","metric",[e("strong",{},[t(String(webNames.length))]),p("Stable web packages")]),
      tag("div","metric",[e("strong",{},[t("3")]),p("Browser engines tested")]),
      tag("div","metric",[e("strong",{},[t("2")]),p("Experimental native hosts")])
    ])
  ]),
  showcase(),
  tag("section","ai-release",[
    tag("div","ai-release-top",[
      tag("div","ai-release-copy",[
        tag("p","eyebrow",[t("NOW AVAILABLE ON NPM")]),
        e("h2",{},[t("Rivunex AI "+aiRelease)]),
        p("Build agentic applications with one optional SDK, powered by the Rivunex web runtime."),
        tag("div","actions",[link("/docs/ai/","AI guide",{class:"primary"}),link(aiNpm,"View on npm",{class:"secondary"})])
      ]),
      snippet(aiInstall,"Install the AI SDK")
    ]),
    tag("div","ai-grid",aiFeatures.map(([title,desc])=>tag("article","ai-feature",[e("h3",{},[t(title)]),p(desc)])))
  ]),
  tag("section","features",[e("h2",{},[t("Explore Rivunex")]),
    e("p",{},[link("/docs/ux/","Try Rivunex UX Studio →"),t(" · Generate interfaces with OpenAI, Claude or Gemini using your own key. Try free samples or install "),link(uxNpm,"Rivunex UX "+uxRelease),t(" from npm.")]),e("p",{},[link(migratePath,"Try React, Vue or Angular migration →"),t(" · Six coordinated agents and a safe source-preview CLI.")]),tag("div","grid",features.map(([title,desc,slug])=>tag("article","feature",[
    e("h3",{},[t(title)]),p(desc),link("/docs/"+slug+"/","Read guide →",{"aria-label":"Read guide — "+title})
  ])))]),
  e("a",{attrs:{href:"https://myc.dev/",class:"platinum"}},[e("img",{attrs:{src:"/myc-platinum.svg",alt:"MYC.dev — Official Platinum Sponsor of Rivunex",width:1000,height:188}})]),
  tag("section","example",[e("h2",{},[t("React to a signal")]),snippet('import { signal, effect } from "@rivunex/core";\n\nconst count = signal(0);\nconst stop = effect(() => console.log(count()));\ncount.set(1);\nstop();',"TypeScript"),link("/docs/reactivity/","Learn about signals →")])
]),footer()]);
const about=()=>e("div",{},[link("#content","Skip to content",{class:"skip"}),header(),
  e("main",{attrs:{id:"content",class:"creator",tabindex:-1}},[
    tag("section","creator-intro",[
      tag("p","eyebrow",[t("Creator of Rivunex")]),
      e("h1",{},[t(author.name)]),
      tag("p","lead",[t("Akhil Gopinath is an enterprise solution architect and the creator of Rivunex. He maintains the open-source TypeScript framework as "),
        link(author.url,"@akhi-ninja",{rel:"me"}),t(" on GitHub.")]),
      tag("div","actions",[link(author.url,"GitHub profile",{class:"primary",rel:"me"}),link(linkedin,"LinkedIn profile",{class:"secondary",rel:"me"})])
    ]),
    tag("section","creator-work",[
      e("div",{},[
        e("h2",{},[t("How Rivunex works")]),
        p("Rivunex connects state to the parts of a page that use it. When a counter changes, the framework can update the text that displays the count and leave the rest of the page alone."),
        p("The same TypeScript component can render HTML on the server and respond to user input in the browser."),
        link("/docs/getting-started/","Build your first Rivunex app →")
      ]),
      snippet('import { signal } from "@rivunex/core";\n\nfunction Counter() {\n  const count = signal(0);\n  return (\n    <button type="button"\n      onClick={() => count.update(n => n + 1)}>\n      Count: {count()}\n    </button>\n  );\n}',"Counter.tsx")
    ]),
    tag("section","creator-project",[
      e("h2",{},[t("Contribute to Rivunex")]),
      e("p",{},[t("Rivunex is available under the "),link(sourceURL("LICENSE"),"MIT license"),
        t(". Explore the "),link(github,"source code"),t(" or read the "),link("/docs/contributing/","contribution guide"),t(" to get involved.")])
    ])
  ]),footer()]);
const pages=[
  page("/","Rivunex | Open-source AI-ready TypeScript framework",
    "Rivunex is Akhil Gopinath’s open-source TypeScript framework for reactive web apps, server rendering, AI agents and multi-model generative UX.",home),
  page(buildAIPath,"Build with AI | Rivunex",
    "Build Rivunex apps with Codex, Claude Code, ChatGPT, Cursor or GitHub Copilot. Get the starter, project instructions and local MCP documentation server.",
    ()=>e("div",{},[link("#content","Skip to content",{class:"skip"}),header("build-ai"),buildWithAI(),footer()])),
  page(aboutPath,"Akhil Gopinath | Creator of Rivunex",
    "Meet Akhil Gopinath, creator and maintainer of Rivunex. Explore his open-source TypeScript framework, the source code and how to contribute.",about),
  page(comparePath,"Rivunex vs React, Vue, Angular & Svelte | Framework comparison",
    "Compare Rivunex, React, Vue, Angular and Svelte: reactivity, routing, SSR, forms, AI, generative UX and mobile. Includes Silverlight migration considerations.",()=>comparison(header,footer)),
  page(migratePath,"Rivunex AI Migrate | React, Vue & Angular migration CLI",
    "Migrate a complete React project to Rivunex and compare the original and generated files and running apps. Vue and Angular component examples, six agents and CLI setup.",()=>migrationPage(header,footer))
];
for(const [i,section] of sections.entries()){
  const next=sections[i+1];
  pages.push(page("/docs/"+section.slug+"/",section.title+" | Rivunex",section.description,()=>shell(section.slug,[
    tag("p","eyebrow",[t(section.group)]),e("h1",{},[t(section.title)]),tag("p","lead",[t(section.description)]),
    ...section.blocks.map(renderBlock),
    ...(section.slug==="packages"?[...packageList(true),...publishedAI(),...publishedUX(),...packageList(false)]:[]),
    ...(next?[tag("div","next",[link("/docs/"+next.slug+"/","Next → "+next.title)])]:[])
  ])));
}
const site=await generateStaticSite({origin,pages,defaults:{siteName:"Rivunex"},robots:preview?{disallow:["/"]}:{allow:["/"]}});
// The SSG has no head injection API. Add local assets and page-specific metadata here.
const token=!preview&&process.env.VERCEL_ENV==="production"&&process.env.GOOGLE_SITE_VERIFICATION;
if(token&&!/^[A-Za-z0-9_-]+$/.test(token))throw Error("GOOGLE_SITE_VERIFICATION must contain only the Google HTML tag's content value");
const verification=token?'<meta name="google-site-verification" content="'+escapeHTML(token)+'">':"";
const assets='<link rel="icon" type="image/svg+xml" href="/logo.svg"><link rel="stylesheet" href="/style.css"><script src="/docs.js" defer></script>';
const chat=await buildChat();
const ux=await buildStudio();
const migratePreview=await buildMigrationPreview();
const projectWalkthrough=await buildProjectWalkthrough();
const buildAIAssets='<link rel="stylesheet" href="/build-with-ai.css"><script src="/build-with-ai.js" defer></script>';
const migrateAssets='<link rel="stylesheet" href="/migrate.css"><script src="/migration-preview.js" defer></script><script src="/migrate-demo.js" defer></script><script src="/migrate-project.js" defer></script>';
const uxAssets='<link rel="stylesheet" href="/ux.css"><script type="module" src="/ux.js"></script>';
const chatAssets='<link rel="stylesheet" href="/chat.css"><script type="module" src="/chat.js"></script>';
const imageTags=[
  ...(socialImage.url.startsWith("https:")?[["og:image:secure_url",socialImage.url]]:[]),
  ["og:image:type",socialImage.type],["og:image:width",String(socialImage.width)],
  ["og:image:height",String(socialImage.height)],["og:image:alt",socialImage.alt]
].map(([property,content])=>'<meta property="'+property+'" content="'+escapeHTML(content)+'">').join("\n");
const imageAlt='<meta name="twitter:image:alt" content="'+escapeHTML(socialImage.alt)+'">';
const files=site.files.map(file=>{
  if(file.path==="sitemap.xml")return {...file,content:sitemap(pages)};
  if(!file.contentType.startsWith("text/html"))return file;
  const attribution=file.path==="index.html"||file.path==="about/index.html"
    ?'<meta name="author" content="'+escapeHTML(author.name)+'"><link rel="author" href="'+aboutPath+'">':"";
  const head=attribution+(file.path==="index.html"?verification:"")+assets+(file.path==="docs/ai/index.html"?chatAssets:"")+(file.path==="docs/ux/index.html"?uxAssets:"")+(file.path==="migrate/index.html"?migrateAssets:"")
    +(file.path==="build-with-ai/index.html"?buildAIAssets:"");
  return {...file,content:file.content
    .replace(/<meta property="og:image"[^>]*>/,tag=>tag+"\n"+imageTags)
    .replace("</head>",imageAlt+head+"\n</head>")};
});
files.push(...projectWalkthrough, ...aiDownloads(origin,sections));
files.push({path:"migration-preview.js",contentType:"text/javascript",content:migratePreview},
  {path:"chat.js",contentType:"text/javascript",content:chat.script},
  {path:"chat.css",contentType:"text/css",content:chat.style},
  {path:"ux.js",contentType:"text/javascript",content:ux.script},{path:"ux.css",contentType:"text/css",content:ux.style});
for(const [path,contentType] of [["build-with-ai.css","text/css"],["build-with-ai.js","text/javascript"],["myc-platinum.svg","image/svg+xml"],["logo.svg","image/svg+xml"],["style.css","text/css"],["docs.js","text/javascript"],["migrate.css","text/css"],["migrate-demo.js","text/javascript"],["migrate-project.js","text/javascript"]]){
  files.push({path,contentType,content:await readFile(new URL(path,import.meta.url),"utf8")});
}
for(const [path,contentType] of showcaseAssets){
  files.push({path,contentType,content:await readFile(new URL(path,import.meta.url))});
}
files.push({path:"rivunex-mascot.webp",contentType:"image/webp",content:await readFile(new URL("rivunex-mascot.webp",import.meta.url))});
files.push({path:socialImage.path.slice(1),contentType:socialImage.type,content:await readFile(new URL(socialImage.path.slice(1),import.meta.url))});
files.push({path:starterPath,contentType:"application/zip",content:starterArchive()});
await writeStaticSite({pageCount:site.pageCount,files},resolve(process.argv[2]??"website/dist"));
console.log("Generated",site.pageCount,"documentation pages and the web starter");

