import {element as e,text as t} from "@rivunex/runtime-server";
import {sourceURL} from "./metadata.mjs";

export const comparePath="/compare/";
const tag=(name,cls,children)=>e(name,{attrs:{class:cls}},children);
const p=value=>e("p",{},[t(value)]);
const link=(href,label,attrs={})=>e("a",{attrs:{href,...attrs}},[t(label)]);
const frameworks=[
  {name:"Rivunex",kind:"TypeScript framework",href:"/docs/getting-started/",fit:"Reactive web apps that need explicit state, direct DOM updates and an optional application-facing AI stack.",tradeoff:"A young ecosystem. Test integrations, accessibility, production operations and migration needs before adopting it.",sources:[["Web 1.0 release",sourceURL("docs/releases/web-1.0.md")],["AI SDK","/docs/ai/"],["UX Studio","/docs/ux/"]]},
  {name:"React",kind:"UI library",href:"https://react.dev/",fit:"Component-based products with an existing React team, ecosystem dependencies or React Native requirements.",tradeoff:"Routing, application conventions and server integration depend on the framework and libraries you select.",sources:[["React frameworks","https://react.dev/learn/creating-a-react-app"],["React Native","https://reactnative.dev/"]]},
  {name:"Vue",kind:"Progressive framework",href:"https://vuejs.org/guide/introduction.html",fit:"Incrementally adopted interfaces and teams that prefer templates, single-file components and the Composition API.",tradeoff:"Choose how to combine official companion libraries and server-rendering tools for the project.",sources:[["Vue state management","https://vuejs.org/guide/scaling-up/state-management.html"],["Vue SSR","https://vuejs.org/guide/scaling-up/ssr.html"]]},
  {name:"Angular",kind:"Application framework",href:"https://angular.dev/overview",fit:"Large teams that value shared application conventions, dependency injection, routing and forms.",tradeoff:"Its broader framework concepts and conventions require onboarding and architectural alignment.",sources:[["Angular signals","https://angular.dev/guide/signals"],["Angular routing","https://angular.dev/guide/routing"],["Angular SSR","https://angular.dev/guide/ssr"]]},
  {name:"Svelte",kind:"Compiler-based UI framework",href:"https://svelte.dev/docs/kit/introduction",fit:"Teams that prefer compiled components, concise reactive syntax and a full-app workflow with SvelteKit.",tradeoff:"Learn the component syntax and, for app-wide conventions, SvelteKit’s routing and rendering model.",sources:[["Svelte runes","https://svelte.dev/docs/svelte/what-are-runes"],["Svelte stores","https://svelte.dev/docs/svelte/stores"],["SvelteKit","https://svelte.dev/docs/kit/introduction"]]}
];
// Compare the documented web component APIs and their named companion tools.
// Do not conflate optional ecosystem packages with built-in capabilities.
const rows=[
  ["Component authoring","TypeScript / TSX","JSX / TSX","Vue SFC templates / TS","HTML templates / TS","Svelte components / TS"],
  ["Reactivity & rendering","Signals; direct DOM bindings","State and props; reconciliation","Reactive refs/proxies; component rendering","Signals and template change detection","Compiler-generated updates; runes"],
  ["Shared state","@rivunex/store","Context, reducers or libraries","Composition API or Pinia","Signals, services, RxJS or libraries","Runes or stores"],
  ["Routing","@rivunex/router","Framework or router library","Vue Router","Angular Router","SvelteKit"],
  ["Server rendering","Stable SSR + hydration packages","React server APIs; app frameworks","Vue SSR; Nuxt or custom setup","Angular SSR / hybrid rendering","SvelteKit SSR / prerendering"],
  ["Forms","Core form model and DOM bindings","Native forms, framework or libraries","v-model and validation libraries","Angular forms APIs","Bindings and SvelteKit form actions"],
  ["Application AI","Optional @rivunex/ai 1.2.0","Integrate provider or agent SDKs","Integrate provider or agent SDKs","Integrate provider or agent SDKs","Integrate provider or agent SDKs"],
  ["Generative UX","@rivunex/ux 0.1.0 (experimental)","Compatible external tools / SDKs","Compatible external tools / SDKs","Compatible external tools / SDKs","Compatible external tools / SDKs"],
  ["Native mobile","iOS / Android source previews; not web 1.0","React Native (separate project)","Native or hybrid integrations","Native or hybrid integrations","Native or hybrid integrations"],
  ["Ecosystem considerations","Newer project; growing integrations","Established ecosystem; many options","Established ecosystem; official companions","Established framework suite","Established compiler ecosystem"]
];
const compareTable=()=>tag("div","compare-table-container",[
  tag("p","compare-scroll-note",[t("Scroll horizontally on narrow screens to see every framework.")]),
  e("div",{attrs:{class:"compare-table-scroll",role:"region","aria-label":"Scrollable framework feature comparison",tabindex:0}},[
    e("table",{attrs:{class:"compare-table"}},[
      e("caption",{},[t("Modern web frameworks and their commonly used companion tools")]),
      e("thead",{},[e("tr",{},[
        e("th",{attrs:{scope:"col"}},[t("Capability")]),
        ...frameworks.map((f,i)=>e("th",{attrs:{scope:"col",class:i===0?"compare-rivunex":null}},[t(f.name),tag("small","compare-kind",[t(f.kind)])]))
      ])]),
      e("tbody",{},rows.map(([label,...values])=>e("tr",{},[
        e("th",{attrs:{scope:"row"}},[t(label)]),
        ...values.map((value,i)=>e("td",{attrs:{class:i===0?"compare-rivunex":null}},[t(value)]))
      ])))
    ])
  ])
]);

export function comparison(header,footer){
  return e("div",{},[
    link("#content","Skip to content",{class:"skip"}),header("compare"),
    e("main",{attrs:{id:"content",class:"compare-page",tabindex:-1}},[
      tag("section","compare-intro",[
        tag("div","compare-intro-copy",[
          e("h1",{},[t("Compare frontend frameworks.")]),
          tag("p","lead",[t("Rivunex vs React, Vue, Angular and Svelte. Compare architecture, developer experience, application AI and release maturity before choosing your stack.")]),
          tag("div","actions",[link("/docs/getting-started/","Build with Rivunex",{class:"primary"}),link("#feature-comparison","Compare features",{class:"secondary"})])
        ]),
        tag("aside","compare-release",[
          e("h2",{},[t("Rivunex release scope")]),
          e("dl",{},[
            tag("div","compare-version",[e("dt",{},[t("Web runtime")]),e("dd",{},[link("/docs/releases/","1.0.0"),t(" · 10 stable packages")])]),
            tag("div","compare-version",[e("dt",{},[t("AI SDK")]),e("dd",{},[link("/docs/ai/","1.2.0"),t(" · Optional, published")])]),
            tag("div","compare-version",[e("dt",{},[t("UX Studio")]),e("dd",{},[link("/docs/ux/","0.1.0"),t(" · Published, experimental")])])
          ]),
          p("Native hosts, offline sync, framework adapters and other source previews are not part of stable web 1.0.")
        ])
      ]),
      e("section",{attrs:{id:"feature-comparison",class:"compare-section"}},[
        e("h2",{},[t("Feature comparison")]),
        tag("p","compare-context",[t("Published scope and documented APIs, not a speed ranking. Companion libraries are named explicitly. All five projects can integrate AI services; the distinction is whether application-facing AI and UX SDKs are provided as part of the framework project.")]),
        compareTable()
      ]),
      tag("section","compare-section",[
        e("h2",{},[t("Where each framework fits")]),
        tag("div","compare-framework-grid",frameworks.map((f,i)=>tag("article",i===0?"compare-card compare-card-featured":"compare-card",[
          e("h3",{},[link(f.href,f.name)]),
          tag("p","compare-type",[t(f.kind)]),
          e("p",{},[e("strong",{},[t("Good fit: ")]),t(f.fit)]),
          e("p",{},[e("strong",{},[t("Consider: ")]),t(f.tradeoff)]),
          e("ul",{attrs:{class:"compare-source-list"}},f.sources.map(([label,url])=>e("li",{},[link(url,label)])))
        ])))
      ]),
      tag("section","compare-section compare-ai",[
        tag("div","compare-ai-copy",[
          e("h2",{},[t("Rivunex: from reactive UI to agentic apps")]),
          p("The stable web runtime works without AI. Add the optional AI SDK for validated generative UI, provider routing, reactive agents, workflows, retrieval and governance. Use the experimental UX SDK to preview designs and export editable TSX, CSS and JSON."),
          p("UX Studio can generate a design with a configured OpenAI, Anthropic Claude or Google Gemini model. The free scripted sample does not make an AI request. Exported controls are visual prototypes until a developer connects real application logic."),
          tag("div","actions",[link("/docs/ai/","Explore AI 1.2.0",{class:"secondary"}),link("/docs/ux/","Try UX Studio",{class:"primary"})])
        ]),
        tag("div","compare-ai-stack",[
          tag("div","compare-stack-layer",[e("strong",{},[t("UX · 0.1.0")]),p("Prompt → validated design → source export")]),
          tag("div","compare-stack-layer",[e("strong",{},[t("AI · 1.2.0")]),p("Models, agents, workflows and policies")]),
          tag("div","compare-stack-layer",[e("strong",{},[t("Web · 1.0.0")]),p("Signals, routing, rendering and hydration")])
        ])
      ]),
      tag("section","compare-section compare-evidence",[
        e("h2",{},[t("Compare performance with evidence")]),
        p("Rivunex includes a reproducible Chromium benchmark suite for Rivunex, React, Vue and Svelte. It uses separate production Vite builds of the same keyed-list and counter workload. Angular is not currently included in this comparative suite."),
        tag("div","compare-workloads",[
          tag("div","compare-workload",[e("strong",{},[t("1,000")]),p("Keyed rows mounted")]),
          tag("div","compare-workload",[e("strong",{},[t("100")]),p("Committed counter updates")]),
          tag("div","compare-workload",[e("strong",{},[t("1,000")]),p("Keyed rows reversed")])
        ]),
        p("The suite records bundle sizes and DOM commit timing, not paint or full user-perceived latency. No universal performance winner or bundle-size ranking is asserted. Run the locked benchmark on comparable builds and hardware, then test representative application workloads."),
        e("p",{},[link(sourceURL("benchmarks/comparative/README.md"),"Read the benchmark method"),t(" · "),link("/docs/performance/","Rivunex performance guide")])
      ]),
      tag("section","compare-section compare-legacy",[
        e("h2",{},[t("Migrating from Microsoft Silverlight?")]),
        p("Silverlight was a browser plug-in application platform, not a modern JavaScript UI framework. Microsoft ended Silverlight support on October 12, 2021. Treat a move to Rivunex, React, Vue, Angular or Svelte as a migration, not an in-place upgrade."),
        p("Inventory XAML/C# screens, business rules, data services and integrations. Rebuild interfaces using modern web components; preserve service contracts where possible and validate workflows, security and accessibility before switching users over. Rivunex does not provide automatic XAML conversion."),
        link("https://learn.microsoft.com/en-us/lifecycle/announcements/silverlight-end-of-support","Microsoft Silverlight end-of-support notice")
      ]),
      tag("section","compare-section compare-end",[
        e("h2",{},[t("Start with one real workflow.")]),
        p("Choose a framework against your team’s requirements. Compare a production build, a keyboard-accessible user journey, integration effort and operational costs before committing."),
        tag("div","actions",[link("/docs/getting-started/","Try Rivunex",{class:"primary"}),link("/docs/packages/","Review packages",{class:"secondary"})]),
        p("Comparison maintained December 28, 2026. Framework descriptions link to their official documentation; Rivunex release claims link to its published documentation.")
      ])
    ]),footer()
  ]);
}
