import {mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {createHash} from "node:crypto";
import {readProject,candidateFiles} from "./project.mjs";
import {migrate} from "./workflow.mjs";

export const PROJECT_SAMPLE="react-review-project";
const json=o=>JSON.stringify(o,null,2)+"\n";
// A complete, intentionally bounded Vite project rather than a component
// snippet or simulated React reference. No user-provided source is accepted.
export const reactProjectFiles=Object.freeze({
  "package.json":json({name:"sprint-review-react",private:true,type:"module",scripts:{dev:"vite",build:"tsc --noEmit && vite build",preview:"vite preview"},dependencies:{react:"19.3.1","react-dom":"19.3.1"},devDependencies:{vite:"8.4.2",typescript:"5.9.3","@types/react":"19.3.4","@types/react-dom":"19.3.0"}}),
  "tsconfig.json":json({compilerOptions:{target:"ES2022",module:"ESNext",moduleResolution:"Bundler",jsx:"react-jsx",strict:true,noEmit:true},include:["src"]}),
  "index.html":'<!doctype html>\n<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sprint review</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n',
  "src/main.tsx":'import { StrictMode } from "react";\nimport { createRoot } from "react-dom/client";\nimport App from "./App";\nimport "./index.css";\n\ncreateRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);\n',
  "src/App.tsx":`import { useState } from "react";
import "./App.css";

export default function App() {
  const [pending, setPending] = useState(8);
  const [approved, setApproved] = useState(false);

  return (
    <main className="review-app">
      <header className="app-heading">
        <p className="kicker">PROJECTS / SPRINT 04</p>
        <h1>Sprint review</h1>
        <p>Launch readiness · Web platform</p>
      </header>
      <section className="metrics" aria-label="Sprint metrics">
        <div className="metric">
          <p>Pending reviews</p>
          <strong>{pending}</strong>
        </div>
        <div className="metric">
          <p>Completed</p>
          <strong>{8 - pending}</strong>
        </div>
      </section>
      <section className="review-card">
        <div className="review-header">
          <h2>Release checklist</h2>
          <p className="review-status" role="status">{approved ? "Approved" : "In review"}</p>
        </div>
        <p>{pending === 0 ? "All reviews complete." : "Resolve outstanding reviews."}</p>
        <button type="button" disabled={pending === 0} onClick={() => setPending(n => n - 1)}>Resolve a review</button>
        <button type="button" disabled={pending !== 0 || approved} onClick={() => setApproved(true)}>Approve release</button>
        <button type="button" className="reset" disabled={approved} onClick={() => setPending(8)}>Reset review count</button>
      </section>
    </main>
  );
}
`,
  "src/index.css":`* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; background: #f2f5f9; color: #122337; }
button { font: inherit; }
button:focus-visible { outline: 3px solid #0078a0; outline-offset: 2px; }
`,
  "src/App.css":`.review-app { max-width: 540px; margin: auto; padding: 20px; }
.app-heading { background: #142b44; color: #fff; padding: 20px; border-radius: 15px; }
.app-heading h1 { margin: 5px 0; font-size: clamp(24px, 5vw, 31px); letter-spacing: -.04em; }
.app-heading p { margin: 4px 0; color: #deebf7; font-size: 13px; }
.app-heading .kicker { font-size: 10px; font-weight: 750; letter-spacing: .1em; }
.metrics { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; margin: 12px 0; }
.metric { padding: 13px; border: 1px solid #c8d5e3; border-radius: 12px; background: #fff; }
.metric p { margin: 0 0 4px; font-size: 12px; color: #425a71; }
.metric strong { font-size: 28px; line-height: 1.2; }
.review-card { padding: 15px; border: 1px solid #c8d5e3; border-radius: 12px; background: #fff; }
.review-header { display: flex; gap: 5px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
.review-header h2 { font-size: 16px; margin: 0; }
.review-card p { font-size: 13px; line-height: 1.35; color: #3d536b; margin: 8px 0; }
.review-card .review-status { background: #e7efff; color: #244989; padding: 5px 8px; border-radius: 20px; font-weight: 700; margin: 0; }
.review-card button { display: block; width: 100%; padding: 8px; margin-top: 7px; min-height: 39px; border: 1px solid #2653a3; border-radius: 7px; color: #fff; background: #2653a3; font-size: 13px; cursor: pointer; font-weight: 650; }
.review-card button:disabled { background: #e1e7ed; color: #4c6176; border-color: #b8c5d2; cursor: not-allowed; }
.review-card button.reset { background: #fff; color: #244989; }
@media (max-width: 320px) { .review-app { padding: 9px; } .app-heading { padding: 14px; } }
`
});
export function projectDigest(files){
  return createHash("sha256").update(JSON.stringify(Object.keys(files).sort().map(name=>[name,files[name]]))).digest("hex");
}
// Called for trusted fixture/generated files only, with exclusively owned
// temporary directories. No dependency installs, builds or arbitrary execution
// happen in a live API request.
export async function materializeProject(root,files){
  await mkdir(root);
  for(const [name,content] of Object.entries(files)){
    if(!/^(?:src\/)?[A-Za-z0-9_.-]+$/.test(name)||name.split("/").some(x=>x==="."||x===".."))throw Error("Unexpected project path");
    const path=join(root,name);
    await mkdir(dirname(path),{recursive:true});
    await writeFile(path,content,{encoding:"utf8",flag:"wx"});
  }
}
export async function migrateProjectDemo({signal}={}){
  const temp=await mkdtemp(join(tmpdir(),"rivunex-project-demo-"));
  try{
    const source=join(temp,"react");
    await materializeProject(source,reactProjectFiles);
    const project=await readProject(source);
    const result=await migrate({...project,signal});
    const outputFiles=result.status==="candidate"?candidateFiles(project,result):null;
    return {sample:PROJECT_SAMPLE,sourceFiles:reactProjectFiles,result,outputFiles,previewDigest:outputFiles?projectDigest(outputFiles):null};
  }finally{await rm(temp,{recursive:true,force:true});}
}
