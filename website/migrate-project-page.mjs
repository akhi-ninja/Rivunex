import {element as e,text as t} from "@rivunex/runtime-server";
import {reactProjectFiles,projectDigest} from "../tools/migrate/src/project-demo.mjs";
import {AGENTS} from "../tools/migrate/src/workflow.mjs";
const tag=(name,cls,children)=>e(name,{attrs:{class:cls}},children);
const p=value=>e("p",{},[t(value)]);
const button=(id,label,attrs={})=>e("button",{attrs:{id,type:"button",...attrs}},[t(label)]);
const fileList=Object.keys(reactProjectFiles).sort((a,b)=>a==="src/App.tsx"?-1:b==="src/App.tsx"?1:a.localeCompare(b));
function explorer(side,title,initial){
  const path=side==="source"?"src/App.tsx":"Waiting for migration";
  return tag("section","project-explorer",[
    tag("div","project-explorer-heading",[e("h3",{},[t(title)]),e("span",{attrs:{id:"project-"+side+"-count"}},[t(initial?"7 files":"No files yet")])]),
    tag("div","project-explorer-body",[
      e("div",{attrs:{id:"project-"+side+"-files",class:"project-file-tree",role:"group","aria-label":title+" files"}},initial?fileList.map(name=>e("button",{attrs:{type:"button",disabled:true,"data-project-file":name,"aria-pressed":name===path?"true":"false"}},[t(name)])):[p("Run migration to generate your files.")]),
      tag("div","project-file-content",[
        e("div",{attrs:{class:"project-file-path",id:"project-"+side+"-path"}},[t(path)]),
        e("pre",{attrs:{tabindex:0,role:"region","aria-label":title+" code"}},[e("code",{attrs:{id:"project-"+side+"-code"}},[t(initial?reactProjectFiles[path]:"The generated project code will appear here.")])])
      ])
    ])
  ]);
}
const framesrc="/migration-project/react-"+projectDigest(reactProjectFiles).slice(0,16)+"/";
export function projectMigrationDemo(){
  return e("section",{attrs:{id:"project-migration-demo",class:"migrate-demo project-walkthrough","aria-labelledby":"project-migration-title"}},[
    tag("div","project-walkthrough-header",[
      tag("div","project-walkthrough-copy",[
        e("h2",{attrs:{id:"project-migration-title"}},[t("Migrate a complete React project")]),
        p("A real Vite project with an entry point, dependencies, styles and an interactive sprint-review app. Explore every original file, run the CLI migration, then inspect and run the generated Rivunex project.")
      ]),
      button("project-migration-run","Migrate React project →",{class:"primary",disabled:true})
    ]),
    tag("div","project-command",[e("strong",{},[t("CLI command")]),e("code",{},[t("node tools/migrate/src/bin.mjs migrate ./sprint-review-react --out ./rivunex-migrated")])]),
    e("p",{attrs:{id:"project-migration-status",class:"migrate-status",role:"status"}},[t("The React source project is ready. Run migration to generate the Rivunex files.")]),
    tag("div","project-file-grid",[explorer("source","React source project",true),explorer("target","Generated Rivunex project",false)]),
    tag("div","project-download-row",[
      e("a",{attrs:{href:"/migration-project/react-source.zip",download:"sprint-review-react.zip",class:"secondary"}},[t("Download React project ZIP")]),
      e("a",{attrs:{id:"project-target-download",href:"/migration-project/rivunex-project.zip",download:"rivunex-migrated.zip",class:"primary",hidden:true}},[t("Download Rivunex project ZIP")])
    ]),
    e("h3",{},[t("How the project changes")]),
    tag("div","project-mapping-grid",[
      tag("article","project-mapping",[e("strong",{},[t("src/App.tsx")]),p("useState → signal; state reads and event handlers rewritten.")]),
      tag("article","project-mapping",[e("strong",{},[t("src/main.tsx")]),p("React createRoot → Rivunex mount.")]),
      tag("article","project-mapping",[e("strong",{},[t("package.json & Vite")]),p("React runtime replaced with Rivunex; target Vite config generated.")]),
      tag("article","project-mapping",[e("strong",{},[t("CSS files")]),p("App.css and index.css preserved byte for byte.")])
    ]),
    e("h3",{},[t("Run both applications")]),
    p("Both panels are real production Vite builds of the shown projects. Resolve reviews to zero and approve the release in each app to compare their behavior."),
    tag("div","project-app-grid",[
      tag("section","project-app-panel",[
        tag("div","project-app-heading",[e("h4",{},[t("Before · React")]),p("Original React + React DOM runtime")]),
        e("div",{attrs:{id:"project-source-slot","data-preview-src":framesrc,class:"project-app-empty"}},[p("Enable JavaScript to run the original React project.")])
      ]),
      tag("section","project-app-panel",[
        tag("div","project-app-heading",[e("h4",{},[t("After · Rivunex")]),p("Generated Rivunex + runtime-dom")]),
        e("div",{attrs:{id:"project-target-empty",class:"project-app-empty"}},[e("strong",{},[t("No candidate yet")]),p("Run migration to launch the project.")]),
        e("div",{attrs:{id:"project-target-slot",hidden:true}},[])
      ])
    ]),
    e("h3",{},[t("Six migration agents")]),
    e("ol",{attrs:{id:"project-migration-agents",class:"migrate-agents","aria-label":"Project migration stages"}},AGENTS.map(name=>e("li",{attrs:{"data-project-stage":name}},[
      tag("b","migrate-stage-name",[t(name)]),tag("span","migrate-stage-state",[t("Pending")]),tag("p","migrate-stage-detail",[t("Waiting for run")])
    ]))),
    e("p",{attrs:{id:"project-migration-verification"}},[t("The hosted sample invokes the actual CLI project reader and six-stage conversion. The resulting full project is matched to its prebuilt preview. No private code uploads or paid model calls.")]),
    e("ul",{attrs:{id:"project-migration-issues"}},[])
  ]);
}
