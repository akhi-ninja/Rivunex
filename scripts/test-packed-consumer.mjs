import {testStarters} from "./test-starters.mjs";
import {candidateVersion} from "./release-version.mjs";
import {copyFile,readFile,writeFile,mkdtemp,rm,realpath} from "node:fs/promises";
import {resolve,join,relative,sep,isAbsolute} from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
const root=await realpath(fileURLToPath(new URL("../",import.meta.url)));
if(process.argv.length!==3)throw Error("Usage: test-packed-consumer.mjs CANDIDATE_DIR");
const candidate=await realpath(resolve(process.argv[2]));
const rel=relative(root,candidate);
if(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep))throw Error("Candidate must be outside repository");
const report=JSON.parse(await readFile(join(candidate,"release-plan.json"),"utf8"));
if(report.proposedVersion!==candidateVersion||report.version!==1||report.publicationAuthorized!==false||!["private-pack-validation","public-candidate-validation"].includes(report.mode)||!Array.isArray(report.packages))throw Error("Expected validated candidate report");
const deps={};
for(const item of report.packages){
 if(!/^@rivunex\/[a-z][a-z0-9-]*$/.test(item.name)||!/^rivunex-[a-z0-9-]+-0\.1\.0-alpha\.2\.tgz$/.test(item.filename)||Object.hasOwn(deps,item.name))throw Error("Invalid candidate entry");
 const file=join(candidate,item.filename);
 if(createHash("sha256").update(await readFile(file)).digest("hex")!==item.sha256)throw Error("Candidate integrity mismatch: "+item.name);
 deps[item.name]="file:"+file;
}
if(Object.keys(deps).length!==25)throw Error("Expected all 25 candidate packages");
const dir=await mkdtemp(join(tmpdir(),"rivunex-consumer-"));
function run(command,args){
 const r=spawnSync(command,args,{cwd:dir,encoding:"utf8",shell:false,timeout:240000,maxBuffer:8*1024*1024});
 if(r.status!==0)throw Error(command+" failed: "+(r.stderr||r.stdout||String(r.error??r.signal)));
 console.log(r.stdout);
}
try{
 const workspace=JSON.parse(await readFile(join(root,"package.json"),"utf8"));
 await writeFile(join(dir,"package.json"),JSON.stringify({name:"rivunex-consumer-smoke",version:"0.0.0",private:true,type:"module",dependencies:{...deps,...workspace.devDependencies}},null,2));
 run("npm",["install","--ignore-scripts","--no-audit","--no-fund"]);
 await copyFile(join(root,"scripts/api-surface.mjs"),join(dir,"api-surface.mjs"));
 await copyFile(join(root,"compatibility/consumer.ts"),join(dir,"consumer.ts"));
 run(process.execPath,["api-surface.mjs","--check",join(root,"compatibility/alpha.1.json")]);
 await writeFile(join(dir,"smoke.mjs"),`import assert from "node:assert/strict";
import {signal,computed} from "@rivunex/core";
import {JSDOM} from "jsdom";
import {mount,child,errorBoundary,element,Suspense,createRuntimeInspector,text as domText} from "@rivunex/runtime-dom";
import {createStore} from "@rivunex/store";
import {createMatcher} from "@rivunex/router";
import {compile} from "@rivunex/compiler";
import {renderToString,text} from "@rivunex/runtime-server";
import {createServer,json} from "@rivunex/server";
import {createOfflineQueue,memoryStorage} from "@rivunex/offline";
import {templates,projectFiles} from "@rivunex/cli";
const n=signal(2),d=computed(()=>n()*2);assert.equal(d(),4);n.set(3);assert.equal(d(),6);d.dispose();
const store=createStore(()=>({n:0}));store.setState({n:1});assert.equal(store.getState().n,1);store.destroy();
assert.equal(createMatcher([{name:"home",path:"/"}]).match("/").name,"home");
assert.ok(compile("const App=()=> <main>Hello</main>").code);
assert.equal(renderToString(()=>text("<hello>"),{}),"&lt;hello&gt;");
const app=createServer({routes:[{method:"GET",path:"/",handler:()=>json({ok:true})}]});
assert.deepEqual(await (await app.fetch(new Request("https://example.test/"))).json(),{ok:true});
const q=await createOfflineQueue({storage:memoryStorage(),key:"test",send:async()=>({status:"applied"})});
await q.enqueue({id:"one",operation:"add",payload:1});await q.sync();assert.equal(q.items().length,0);q.dispose();
assert.ok(templates.includes("basic"));for(const template of templates){const m=JSON.parse(projectFiles("demo",template)["package.json"]);for(const [name,version] of Object.entries({...m.dependencies,...m.devDependencies}))if(name.startsWith("@rivunex/"))assert.equal(version,"0.1.0-alpha.2");}
const {window}=new JSDOM("<main></main>");
const root=window.document.querySelector("main");
let attempts=0;
const diagnostics=[];
const dispose=mount(root,()=>errorBoundary(child(()=>{
  if(++attempts===1)throw Error("private detail");
  return domText("ready");
},{}),(_,retry)=>element("button",{events:{click:retry}},[domText("Retry")]),
{onDiagnostic:event=>diagnostics.push(event)}),{});
const retry=root.querySelector("button");
retry.click();
retry.click();
assert.equal(attempts,2);
assert.equal(root.textContent,"ready");
assert.deepEqual(diagnostics,[{boundary:"mount",phase:"content",attempt:1}]);
dispose();
assert.equal(root.childNodes.length,0);
const asyncEvents=[];
const inspector=createRuntimeInspector();
const record=inspector.forComponent("PackedPanel");
const stopAsync=mount(root,()=>Suspense({
  pending:()=>{throw Error("unavailable pending view");},
  load:async()=>"ready",
  ready:domText,
  onDiagnostic:event=>{record(event);asyncEvents.push(event);}
}),{});
assert.equal(root.textContent,"Loading…");
await new Promise(resolve=>setImmediate(resolve));
assert.equal(root.textContent,"ready");
assert.equal(inspector.snapshot()[0].component,"PackedPanel");
assert.deepEqual(asyncEvents,[{boundary:"async",phase:"fallback",attempt:1}]);
stopAsync();
assert.equal(root.childNodes.length,0);
window.close();
console.log("Packed consumer runtime smoke checks passed");`);
 run(process.execPath,["smoke.mjs"]);
 await writeFile(join(dir,"types.ts"),'import {signal} from "@rivunex/core";\nimport {createStore} from "@rivunex/store";\nimport {errorBoundary,text,type RuntimeDiagnostic} from "@rivunex/runtime-dom";\nconst panel=errorBoundary(text("ready"),(_,retry)=>{const run:()=>void=retry;return text("failed");},{onDiagnostic(event){const detail:RuntimeDiagnostic=event;}});\nconst n=signal(1);n.set(2);\nconst store=createStore(()=>({n:1}));store.setState({n:2});\n');
 await writeFile(join(dir,"diagnostics.ts"),`import {hydrate, text, formatHydrationDiagnostic, type HydrationDiagnostic} from "@rivunex/hydration";
export function attach(root: Element) {
  return hydrate(root, () => text("ready"), {}, {onDiagnostic(event) {
    const detail: HydrationDiagnostic = event;
    const hint: string = formatHydrationDiagnostic(detail);
  }});
}`);
 run(process.execPath,["node_modules/typescript/bin/tsc","--noEmit","--strict","--target","ES2022","--module","NodeNext","--skipLibCheck","types.ts","consumer.ts","diagnostics.ts"]);
 console.log("Clean packed consumer installation and selected API checks passed");
 if(report.mode==="public-candidate-validation")await testStarters(dir,report,deps);
}finally{await rm(dir,{recursive:true,force:true});}
