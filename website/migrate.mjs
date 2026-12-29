import {element as e,text as t} from "@rivunex/runtime-server";
import {sourceURL} from "./metadata.mjs";
import {examples} from "../tools/migrate/src/examples.mjs";
import {AGENTS} from "../tools/migrate/src/workflow.mjs";
const tag=(name,cls,children)=>e(name,{attrs:{class:cls}},children);
const p=value=>e("p",{},[t(value)]);
const link=(href,label,attrs={})=>e("a",{attrs:{href,...attrs}},[t(label)]);
const code=value=>e("pre",{},[e("code",{},[t(value)])]);
export const migratePath="/migrate/";
export function migrationPage(header,footer){
  return e("div",{},[link("#content","Skip to content",{class:"skip"}),header("migrate"),
    e("main",{attrs:{id:"content",class:"migrate-page",tabindex:-1}},[
      tag("section","migrate-intro",[
        tag("div","migrate-intro-copy",[
          tag("p","eyebrow",[t("EXPERIMENTAL SOURCE PREVIEW")]),
          e("h1",{},[t("Migrate React to Rivunex.")]),
          tag("p","lead",[t("Six coordinated agents analyze your React source, convert supported patterns, check integration and structure, validate the Rivunex compiler, and repair known attribute differences.")]),
          tag("div","actions",[link("#migration-demo","Try migration demo",{class:"primary"}),link(sourceURL("tools/migrate/README.md"),"CLI setup & limitations",{class:"secondary"})])
        ]),
        tag("aside","migrate-release",[
          e("h2",{},[t("Rivunex AI Migrate")]),p("0.1.0 source preview · Not yet on npm"),
          p("Runs locally by default. Your original project is never overwritten. Optional model review requires your own key and explicit source-sharing consent.")
        ])
      ]),
      e("section",{attrs:{id:"migration-demo",class:"migrate-demo","aria-labelledby":"migration-demo-title"}},[
        e("h2",{attrs:{id:"migration-demo-title"}},[t("Live migration demo")]),
        p("Run the actual six-stage engine on built-in React samples. This hosted demo uses deterministic rules—no model calls, user source uploads or generated code execution."),
        tag("div","migrate-control-row",[
          tag("div","migrate-select",[
            e("label",{attrs:{for:"migration-sample"}},[t("React example")]),
            e("select",{attrs:{id:"migration-sample"}},Object.entries(examples).map(([id,sample])=>e("option",{attrs:{value:id}},[t(sample.label)])))
          ]),
          e("button",{attrs:{id:"migration-run",type:"button",class:"primary"}},[t("Run migration")])
        ]),
        e("p",{attrs:{id:"migration-status",role:"status",class:"migrate-status"}},[t("Select an example and run migration.")]),
        e("ol",{attrs:{id:"migration-agents",class:"migrate-agents","aria-label":"Migration stages"}},AGENTS.map((name,i)=>e("li",{attrs:{"data-stage":name}},[
          tag("b","migrate-stage-name",[t(name)]),tag("span","migrate-stage-state",[t("Pending")]),tag("p","migrate-stage-detail",[t(["Scan React","Convert supported AST","Review dependencies","Compare JSX structure","Compile candidate","Normalize & recheck"][i])])
        ]))),
        tag("div","migrate-code-grid",[
          tag("section","migrate-code-panel",[e("h3",{attrs:{id:"migration-source-title"}},[t("React source")]),e("pre",{attrs:{tabindex:0,role:"region","aria-labelledby":"migration-source-title"}},[e("code",{attrs:{id:"migration-source"}},[t(examples.counter.source)])])]),
          tag("section","migrate-code-panel",[e("h3",{attrs:{id:"migration-output-title"}},[t("Rivunex output")]),e("pre",{attrs:{tabindex:0,role:"region","aria-labelledby":"migration-output-title"}},[e("code",{attrs:{id:"migration-output"}},[t("Run migration to see the generated candidate.")])])])
        ]),
        tag("div","migrate-result",[
          e("h3",{},[t("Migration report")]),e("p",{attrs:{id:"migration-verification"}},[t("Results will appear here. A compiler pass does not guarantee runtime or visual parity.")]),
          e("ul",{attrs:{id:"migration-issues"}},[]),
          tag("div","actions",[
            e("button",{attrs:{id:"migration-download",type:"button",class:"secondary",disabled:true}},[t("Download App.tsx")]),
            e("button",{attrs:{id:"migration-report",type:"button",class:"secondary",disabled:true}},[t("Download report JSON")])
          ])
        ]),
        p("Enable JavaScript to run the demo, or follow the local CLI setup below.")
      ]),
      tag("section","migrate-section",[
        e("h2",{},[t("Run against your React project")]),p("From a Rivunex source checkout, build the existing workspace, then analyze or migrate a supported React project into a new directory."),
        code("npm ci --ignore-scripts\nnpm run build\nnode tools/migrate/src/bin.mjs analyze ./react-app\nnode tools/migrate/src/bin.mjs migrate ./react-app --out ./rivunex-app"),
        p("Use a supported simple React/Vite project or a single App.tsx / App.jsx file. Check the report, install pinned web 1.0 dependencies in the generated folder, then run the build and test original workflows."),
        code("cd rivunex-app\nnpm install --ignore-scripts\nnpm run build\nnpm run dev"),
        e("h3",{},[t("Optional AI review (local CLI)")]),p("Provide your own provider key in the local environment, select a model you have access to, and explicitly consent to sharing the component source with that provider. AI feedback is advisory; model-generated commands and patches are never executed."),
        code("node tools/migrate/src/bin.mjs analyze ./react-app --ai --provider openai --model YOUR_MODEL_ID --allow-source-sharing"),
        link(sourceURL("tools/migrate/README.md"),"Read full CLI setup, provider options and verification checklist →")
      ]),
      tag("section","migrate-section migrate-scope",[
        e("h2",{},[t("What this preview supports")]),
        tag("div","migrate-code-grid",[
          tag("article","migrate-scope-card",[e("h3",{},[t("Automatic conversion")]),p("One default-exported App component, primitive useState hooks, scalar expressions, inline single-setter buttons, supported native JSX and local asset-free CSS.")]),
          tag("article","migrate-scope-card",[e("h3",{},[t("Manual review required")]),p("Effects, Context, complex state, custom components, routed pages, backend integrations, asset references, custom build pipelines and unsupported frameworks. No project is written when blockers remain.")])
        ]),
        p("React is the first target. Vue, Angular, Svelte and other migration adapters are future work. Stable Rivunex web and AI packages are unchanged."),
        link("/compare/","Compare frontend frameworks →")
      ])
    ]),footer()]);
}
