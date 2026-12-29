import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {examples} from "../src/examples.mjs";
import {AGENTS,migrate,migrateReact} from "../src/workflow.mjs";
import {readProject,writeCandidate} from "../src/project.mjs";
import {createMigrationDemoHandler} from "../src/hosted.mjs";
import {createReview} from "../src/ai.mjs";

test("all six stages produce real compiler-checked React conversions",async()=>{
  for(const sample of [examples.counter,examples.project]){
    const result=await migrateReact({source:sample.source});
    assert.equal(result.status,"candidate");
    assert.deepEqual(result.stages.map(s=>s.name),AGENTS);
    assert.ok(result.stages.every(s=>s.status==="passed"));
    assert.equal(result.compiler.passed,true);
    assert.equal(result.structureMatched,true);
    assert.match(result.code,/signal\(/);
    assert.match(result.code,/\.update\(/);
    assert.match(result.code,/\.set\(/);
    assert.doesNotMatch(result.code,/from ["']react["']|className=/);
    assert.equal(result.aiReview,null);
  }
});
test("unsupported code fails closed, with all six stages reported",async()=>{
  const sources=[examples.unsupported.source,
    examples.counter.source.replace("useState(0)","useState({ n: 0 })"),
    examples.counter.source.replace("<section className=","<Widget className=").replace("</section>","</Widget>"),
    examples.counter.source.replace('className="dashboard"','{...props}'),
    examples.counter.source.replace("Count: {count}","{count > 0}"),
    examples.counter.source.replace('type="button" onClick','type="button" onMouseOver')];
  for(const source of sources){
    const result=await migrateReact({source});
    assert.equal(result.status,"review-required",source);
    assert.equal(result.code,null);
    assert.ok(result.issues.length);
    assert.deepEqual(result.stages.map(s=>s.name),AGENTS);
  }
});
test("optional advisory cannot alter the conversion or override blockers",async()=>{
  assert.throws(()=>createReview({provider:"openai",model:"test"}),/explicit/);
  const advise=async()=>({text:"Replace App with an untrusted command",tokens:7});
  const expected=await migrateReact({source:examples.counter.source});
  const actual=await migrateReact({source:examples.counter.source,advise});
  assert.equal(actual.code,expected.code);
  assert.equal(actual.aiReview.status,"advisory");
  assert.equal((await migrateReact({source:examples.unsupported.source,advise})).code,null);
  assert.equal((await migrateReact({source:examples.counter.source,advise:async()=>{throw Error("offline")}})).aiReview.status,"unavailable");
});
async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),"rivunex-migrate-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const app=join(root,"react-app");await mkdir(join(app,"src"),{recursive:true});
  const source='import "./App.css";\n'+examples.counter.source;
  await writeFile(join(app,"src/App.tsx"),source);
  await writeFile(join(app,"src/App.css"),".dashboard { color: blue; }\n");
  await writeFile(join(app,"src/index.css"),"body { margin: 0; }\n");
  await writeFile(join(app,"src/main.tsx"),'import { StrictMode } from "react";\nimport { createRoot } from "react-dom/client";\nimport App from "./App.tsx";\nimport "./index.css";\ncreateRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);\n');
  await writeFile(join(app,"index.html"),'<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Demo</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>');
  await writeFile(join(app,"package.json"),JSON.stringify({dependencies:{react:"19.0.0","react-dom":"19.0.0"},devDependencies:{vite:"8.4.2"}}));
  return {root,app,source};
}
test("CLI writes a new project with preserved CSS and report, never overwrites original",async t=>{
  const {root,app,source}=await fixture(t);
  const output=join(root,"output");
  const project=await readProject(app);
  assert.deepEqual(project.projectIssues,[]);
  const result=await migrateReact(project);
  assert.equal(result.status,"candidate",JSON.stringify(result.issues));
  await assert.rejects(writeCandidate(join(app,"new"),project,result),/outside/);
  await writeCandidate(output,project,result);
  assert.equal(await readFile(join(app,"src/App.tsx"),"utf8"),source);
  assert.equal(await readFile(join(output,"src/App.css"),"utf8"),".dashboard { color: blue; }\n");
  const main=await readFile(join(output,"src/main.tsx"),"utf8");
  assert.match(main,/import App from ".\/App";\nimport ".\/index.css";/);
  const manifest=JSON.parse(await readFile(join(output,"package.json")));
  assert.equal(manifest.dependencies["@rivunex/core"],"1.0.0");
  assert.equal(JSON.parse(await readFile(join(output,"migration-report.json"))).status,"candidate");
  await assert.rejects(writeCandidate(output,project,result),/EEXIST/);
  const cli=fileURLToPath(new URL("../src/bin.mjs",import.meta.url));
  const analyzed=JSON.parse(execFileSync(process.execPath,[cli,"analyze",app,"--json"],{encoding:"utf8"}));
  assert.equal(analyzed.status,"candidate");
  await writeFile(join(app,"src/Extra.tsx"),"export const extra = true;");
  const blocked=spawnSync(process.execPath,[cli,"migrate",app,"--out",join(root,"blocked"),"--json"],{encoding:"utf8"});
  assert.equal(blocked.status,2,blocked.stderr);
  assert.equal(JSON.parse(blocked.stdout).code,null);
  await assert.rejects(readFile(join(root,"blocked/package.json")),/ENOENT/);
});
test("reject missing CSS, source symlinks and altered root id",async t=>{
  const {root,app}=await fixture(t);
  await symlink(join(app,"src/App.tsx"),join(root,"app.tsx"));
  await assert.rejects(readProject(join(root,"app.tsx")),/symlink/);
  await rm(join(app,"src/App.css"));
  assert.equal((await migrateReact(await readProject(app))).status,"review-required");
  const main=join(app,"src/main.tsx");
  await writeFile(main,(await readFile(main,"utf8")).replace('"root"','"ro ot"'));
  assert.ok((await readProject(app)).projectIssues.some(x=>x.code==="BOOTSTRAP"));
});
test("hosted engine only accepts fixed same-origin sample runs",async()=>{
  const handler=createMigrationDemoHandler({env:{}});
  const url="https://www.rivunex.org/api/migrate-demo/";
  const req=(data,origin="https://www.rivunex.org")=>new Request(url,{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(data)});
  const good=await handler(req({sample:"counter"}));assert.equal(good.status,200);
  assert.equal((await good.json()).result.status,"candidate");
  assert.equal((await (await handler(req({sample:"unsupported"}))).json()).result.status,"review-required");
  assert.equal((await handler(req({sample:"counter",source:"bad"}))).status,400);
  assert.equal((await handler(req({sample:"counter",key:"x".repeat(201)}))).status,400);
  assert.equal((await handler(req({sample:"counter"},"https://evil.invalid"))).status,403);
  assert.equal((await handler(new Request(url))).status,405);
});
test("generated examples typecheck, production-bundle and preserve interactive behavior",async t=>{
  const {JSDOM}=await import("jsdom");
  const {build}=await import("vite");
  const {readdir}=await import("node:fs/promises");
  const nodeModules=fileURLToPath(new URL("../../../node_modules/",import.meta.url));
  const root=await mkdtemp(join(tmpdir(),"rivunex-migrate-runtime-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  for(const [key,sample] of Object.entries(examples).filter(([,s])=>s.scenario!=="unsupported")){
    const sourceFile=join(root,key+(sample.framework==="Vue"?".vue":sample.framework==="Angular"?".component.ts":".tsx"));
    await writeFile(sourceFile,examples[key].source);
    const project=await readProject(sourceFile);
    const output=join(root,key);
    await writeCandidate(output,project,await migrate(project));
    // CI validates against the unchanged built workspace; publishing/registry
    // verification remains a separate release gate.
    await symlink(nodeModules,join(output,"node_modules"),"junction");
    const checked=spawnSync(process.execPath,[join(nodeModules,"typescript/bin/tsc"),"--noEmit"],{cwd:output,encoding:"utf8"});
    assert.equal(checked.status,0,checked.stdout+checked.stderr);
    await build({root:output,logLevel:"silent"});
    const assets=join(output,"dist/assets");
    const bundle=(await readdir(assets)).find(f=>f.endsWith(".js"));
    assert.ok(bundle);
    const dom=new JSDOM('<div id="root"></div>',{runScripts:"outside-only",url:"https://example.test"});
    try{
      dom.window.eval(await readFile(join(assets,bundle),"utf8"));
      const d=dom.window.document,b=d.querySelectorAll("button");
      const text=()=>d.body.textContent.replace(/\s+/g," ").trim();
      if(sample.scenario==="counter"){
        assert.match(text(),/Count: 0/);b[0].click();assert.match(text(),/Count: 1/);b[0].click();assert.match(text(),/Count: 2/);b[1].click();assert.match(text(),/Count: 0/);
      }else{
        assert.match(text(),/Pending reviews: 8/);assert.match(text(),/Needs review/);b[0].click();assert.match(text(),/Reviewed/);assert.ok(b[0].disabled);b[1].click();assert.match(text(),/Pending reviews: 7/);
      }
    }finally{dom.window.close();}
  }
});


test("Vue and Angular templates convert actual scalar state, while unsupported syntax fails closed",async()=>{
  for(const [id,sample] of Object.entries(examples)){
    const result=await migrate(sample);
    assert.equal(result.framework,sample.framework);
    assert.deepEqual(result.stages.map(s=>s.name),AGENTS);
    if(sample.scenario==="unsupported"){assert.equal(result.status,"review-required");assert.equal(result.code,null);continue;}
    assert.equal(result.status,"candidate",id+JSON.stringify(result.issues));
    assert.equal(result.compiler.passed,true);
    assert.ok(result.stages.every(s=>s.status==="passed"));
    assert.doesNotMatch(result.code,/from ["'](?:react|vue|@angular\/core)["']/);
  }
  const bad=[
    {...examples["vue-project"],source:examples["vue-project"].source.replace('@click="reviewed = true"','@click="reviewed = fetch()"')},
    {...examples["vue-project"],source:examples["vue-project"].source.replace(':disabled="reviewed"','v-html="reviewed"')},
    {...examples["vue-project"],source:examples["vue-project"].source+'<style>p{color:red}</style>'},
    {...examples["angular-project"],source:examples["angular-project"].source.replace('standalone: true','standalone: true, imports: []')},
    {...examples["angular-project"],source:examples["angular-project"].source.replace('reviewed = false;', 'reviewed = false; constructor() {}')},
    {...examples["angular-project"],source:examples["angular-project"].source.replace('[disabled]="reviewed"','[innerHTML]="reviewed"')}
  ];
  for(const sample of bad){const result=await migrate(sample);assert.equal(result.status,"review-required",sample.source);assert.equal(result.code,null);}
});
