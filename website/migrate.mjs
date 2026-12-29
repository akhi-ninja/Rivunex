import {element as e,text as t} from "@rivunex/runtime-server";
import {sourceURL} from "./metadata.mjs";
import {examples} from "../tools/migrate/src/examples.mjs";
import {projectMigrationDemo} from "./migrate-project-page.mjs";
import {AGENTS} from "../tools/migrate/src/workflow.mjs";
const tag=(name,cls,children)=>e(name,{attrs:{class:cls}},children);
const p=value=>e("p",{},[t(value)]);
const link=(href,label,attrs={})=>e("a",{attrs:{href,...attrs}},[t(label)]);
const code=value=>e("pre",{},[e("code",{},[t(value)])]);
const select=(id,label,options)=>tag("div","migrate-select",[
  e("label",{attrs:{for:id}},[t(label)]),
  e("select",{attrs:{id}},options.map(([value,label])=>e("option",{attrs:{value},},[t(label)])))
]);
const panel=(id,title,subtitle,content)=>tag("section","migrate-visual-panel",[
  tag("div","migrate-panel-heading",[e("h3",{attrs:{id:id+"-title"}},[t(title)]),p(subtitle)]),
  e("div",{attrs:{id,class:"migrate-app-surface",role:"region","aria-labelledby":id+"-title"}},content)
]);
export const migratePath="/migrate/";
export function migrationPage(header,footer){
  return e("div",{},[link("#content","Skip to content",{class:"skip"}),header("migrate"),
    e("main",{attrs:{id:"content",class:"migrate-page",tabindex:-1}},[
      tag("section","migrate-intro",[
        tag("div","migrate-intro-copy",[
          tag("p","eyebrow",[t("RIVUNEX AI MIGRATE · SOURCE PREVIEW")]),
          e("h1",{},[t("From React project to Rivunex app.")]),
          tag("p","lead",[t("See a complete React project migrate into a working Rivunex app. Inspect every generated file, compare code, run both production builds and download the new project. Vue and Angular component migrations are also available.")]),
          tag("div","actions",[link("#project-migration-demo","Try project migration",{class:"primary"}),link(sourceURL("tools/migrate/README.md"),"CLI setup & limitations",{class:"secondary"})])
        ]),
        tag("aside","migrate-release",[
          e("h2",{},[t("Migrate with confidence")]),p("React · Vue · Angular"),
          p("Your source remains untouched. Unsupported code is flagged, not silently rewritten. Optional AI review runs locally with your own provider key. Experimental 0.1.0 source preview. Not yet on npm.")
        ])
      ]),
      projectMigrationDemo(),
      e("section",{attrs:{id:"migration-demo",class:"migrate-demo","aria-labelledby":"migration-demo-title"}},[
        e("h2",{attrs:{id:"migration-demo-title"}},[t("Component migration examples")]),
        p("Choose a framework, run migration, then try the same actions in both panels. The right panel runs a real Rivunex candidate built from the selected sample."),
        tag("div","migrate-control-row",[
          select("migration-framework","Source framework",[["React","React"],["Vue","Vue"],["Angular","Angular"]]),
          select("migration-sample","Example",[["project","Project workspace"],["counter","Counter"],["unsupported","Unsupported pattern"]]),
          e("button",{attrs:{id:"migration-run",type:"button",class:"primary"}},[t("Run migration →")])
        ]),
        tag("div","migrate-visual-grid",[
          panel("migration-before","Before · React","Interactive reference of the built-in source's behavior (not the original runtime).",[p("Enable JavaScript to try the sample.")]),
          panel("migration-after","After · Rivunex","Live, compiled Rivunex candidate.",[
            tag("div","migrate-empty",[e("strong",{},[t("Ready when you are")]),p("Run migration to launch the converted app.")])
          ])
        ]),
        e("p",{attrs:{id:"migration-status",role:"status",class:"migrate-status"}},[t("Choose a framework and run migration.")]),
        e("h3",{},[t("Follow the six-agent workflow")]),
        e("ol",{attrs:{id:"migration-agents",class:"migrate-agents","aria-label":"Migration stages"}},AGENTS.map((name,i)=>e("li",{attrs:{"data-stage":name}},[
          tag("b","migrate-stage-name",[t(name)]),tag("span","migrate-stage-state",[t("Pending")]),tag("p","migrate-stage-detail",[t(["Find state and UI","Convert to Rivunex","Check dependencies","Compare structure","Compile candidate","Repair & recheck"][i])])
        ]))),
        tag("div","migrate-result",[
          e("h3",{},[t("Migration report")]),e("p",{attrs:{id:"migration-verification"}},[t("Run the demo to see actual compiler and structural checks.")]),
          e("ul",{attrs:{id:"migration-issues"}},[]),
          e("details",{attrs:{class:"migrate-details"}},[
            e("summary",{},[t("View original and converted code")]),
            tag("div","migrate-code-grid",[
              tag("section","migrate-code-panel",[e("h3",{attrs:{id:"migration-source-title"}},[t("React source")]),e("pre",{attrs:{tabindex:0,role:"region","aria-labelledby":"migration-source-title"}},[e("code",{attrs:{id:"migration-source"}},[t(examples.project.source)])])]),
              tag("section","migrate-code-panel",[e("h3",{attrs:{id:"migration-output-title"}},[t("Rivunex output")]),e("pre",{attrs:{tabindex:0,role:"region","aria-labelledby":"migration-output-title"}},[e("code",{attrs:{id:"migration-output"}},[t("Run migration to see the generated candidate.")])])])
            ])
          ]),
          tag("div","actions",[
            e("button",{attrs:{id:"migration-download",type:"button",class:"secondary",disabled:true}},[t("Download App.tsx")]),
            e("button",{attrs:{id:"migration-report",type:"button",class:"secondary",disabled:true}},[t("Download report JSON")])
          ])
        ]),
        p("This hosted demo uses the actual deterministic six-agent pipeline and precompiled, fixed samples. No user code uploads or paid model calls. Try the local CLI for optional OpenAI, Claude or Gemini advisory review.")
      ]),
      tag("section","migrate-section",[
        e("h2",{},[t("Migrate your own application")]),p("From a Rivunex source checkout, build the workspace, then analyze or migrate into a new directory. React supports a narrow Vite project layout; Vue and Angular currently support individual components."),
        code("npm ci --ignore-scripts\nnpm run build\nnode tools/migrate/src/bin.mjs migrate ./react-app --out ./rivunex-app\nnode tools/migrate/src/bin.mjs migrate ./App.vue --out ./rivunex-vue\nnode tools/migrate/src/bin.mjs migrate ./app.component.ts --out ./rivunex-angular"),
        p("Inspect the report and test the original user flows before production deployment."),
        code("cd rivunex-app\nnpm install --ignore-scripts\nnpm run build\nnpm run dev"),
        e("h3",{},[t("Optional AI review (local CLI)")]),p("Provide your own provider key, choose a model and explicitly consent to sharing source. AI feedback is advisory; model-generated commands and patches are never executed."),
        code("node tools/migrate/src/bin.mjs analyze ./App.vue --ai --provider openai --model YOUR_MODEL_ID --allow-source-sharing"),
        link(sourceURL("tools/migrate/README.md"),"Read full CLI setup, provider options and verification checklist →")
      ]),
      tag("section","migrate-section migrate-scope",[
        e("h2",{},[t("What can be migrated today?")]),
        tag("div","migrate-scope-grid",[
          tag("article","migrate-scope-card",[e("h3",{},[t("React")]),p("Simple Vite projects or App.tsx / App.jsx, primitive useState, scalar JSX, buttons and local asset-free CSS.")]),
          tag("article","migrate-scope-card",[e("h3",{},[t("Vue")]),p("One .vue file with script setup, primitive ref state, scalar template interpolation and simple click / disabled bindings.")]),
          tag("article","migrate-scope-card",[e("h3",{},[t("Angular")]),p("One standalone component with inline template, primitive class fields, interpolation, simple click / disabled bindings.")])
        ]),
        p("Effects, services, routing, complex templates, external styles for Vue/Angular, custom components and backend integrations require manual review. No project is written when blockers remain. Stable Rivunex web and AI packages are unchanged."),
        link("/compare/","Compare frontend frameworks →")
      ])
    ]),footer()]);
}
