import test from "node:test";
import assert from "node:assert/strict";
import {unzipSync,strFromU8} from "fflate";
import {PROJECT_SAMPLE,reactProjectFiles,migrateProjectDemo,projectDigest} from "../src/project-demo.mjs";
import {createMigrationDemoHandler} from "../src/hosted.mjs";
import {buildProjectWalkthrough} from "../../../website/migrate-project-build.mjs";

test("complete React project is analyzed and migrated into the CLI's full file set",async()=>{
  const demo=await migrateProjectDemo();
  assert.equal(demo.result.status,"candidate");
  assert.ok(demo.result.stages.every(s=>s.status==="passed"));
  assert.equal(Object.keys(demo.sourceFiles).length,7);
  assert.equal(Object.keys(demo.outputFiles).length,10);
  assert.match(demo.sourceFiles["src/App.tsx"],/useState/);
  assert.match(demo.outputFiles["src/App.tsx"],/signal\(/);
  assert.match(demo.sourceFiles["src/main.tsx"],/createRoot/);
  assert.match(demo.outputFiles["src/main.tsx"],/mount\(/);
  for(const path of ["src/App.css","src/index.css"])assert.equal(demo.outputFiles[path],reactProjectFiles[path]);
  assert.equal(JSON.parse(demo.outputFiles["package.json"]).dependencies["@rivunex/core"],"1.0.0");
  assert.equal(demo.previewDigest,projectDigest(demo.outputFiles));
  const handler=createMigrationDemoHandler({env:{}});
  const run=async sample=>handler(new Request("https://www.rivunex.org/api/migrate-demo/",{method:"POST",headers:{origin:"https://www.rivunex.org","content-type":"application/json"},body:JSON.stringify(sample)}));
  const response=await run({sample:PROJECT_SAMPLE});assert.equal(response.status,200);
  const payload=await response.json();
  assert.deepEqual(payload,demo);
  assert.equal((await run({sample:PROJECT_SAMPLE,code:"arbitrary"})).status,400);
});

test("both complete projects typecheck and build, archives match the exact live conversion",async()=>{
  const files=await buildProjectWalkthrough();
  const manifest=JSON.parse(files.find(f=>f.path==="migration-project/manifest.json").content);
  const live=await migrateProjectDemo();
  assert.equal(manifest.previewDigest,live.previewDigest);
  for(const [zipPath,prefix,expected] of [[manifest.sourceZip,"sprint-review-react/",live.sourceFiles],[manifest.targetZip,"rivunex-migrated/",live.outputFiles]]){
    const archive=unzipSync(files.find(f=>f.path===zipPath.slice(1)).content);
    assert.deepEqual(Object.keys(archive).sort(),Object.keys(expected).map(k=>prefix+k).sort());
    for(const [name,code] of Object.entries(expected))assert.equal(strFromU8(archive[prefix+name]),code);
  }
  for(const prefix of [manifest.sourcePreview,manifest.targetPreview]){
    const html=files.find(f=>f.path===prefix.slice(1)+"index.html");
    assert.ok(html);
    assert.match(html.content,/noindex, nofollow/);
    assert.ok(files.some(f=>f.path.startsWith(prefix.slice(1)+"assets/")&&f.path.endsWith(".js")));
    assert.ok(files.some(f=>f.path.startsWith(prefix.slice(1)+"assets/")&&f.path.endsWith(".css")));
  }
});

test("project file explorer links the verified live response to trusted runnable previews",async()=>{
  const {projectMigrationDemo}=await import("../../../website/migrate-project-page.mjs");
  const {renderToString}=await import("@rivunex/runtime-server");
  const {JSDOM}=await import("jsdom");
  const {webcrypto}=await import("node:crypto");
  const {readFile}=await import("node:fs/promises");
  const demo=await migrateProjectDemo();
  const manifest={sample:demo.sample,sourceFiles:demo.sourceFiles,previewDigest:demo.previewDigest,sourcePreview:"/migration-project/react-"+projectDigest(demo.sourceFiles).slice(0,16)+"/",targetPreview:"/migration-project/rivunex-"+demo.previewDigest.slice(0,16)+"/",sourceZip:"/migration-project/react-source.zip",targetZip:"/migration-project/rivunex-project.zip"};
  const dom=new JSDOM(renderToString(()=>projectMigrationDemo(),{}),{runScripts:"outside-only",url:"https://www.rivunex.org/migrate/"});
  try{
    const w=dom.window,d=w.document;
    Object.defineProperty(w.crypto,"subtle",{value:webcrypto.subtle});w.TextEncoder=TextEncoder;
    const handler=createMigrationDemoHandler({env:{}});
    w.fetch=async(url,opts)=>url.endsWith("manifest.json")?Response.json(manifest):handler(new Request("https://www.rivunex.org"+url,{method:opts.method,headers:{...opts.headers,origin:"https://www.rivunex.org"},body:opts.body}));
    // Classic deferred scripts share one browser global lexical environment.
    // Exercise the same load order as the migration page, rather than isolated
    // eval calls (which would hide duplicate global declarations).
    const {Script}=await import("node:vm");
    const context=dom.getInternalVMContext();
    for(const name of ["migrate-demo.js","migrate-project.js"]){
      new Script(await readFile(new URL("../../../website/"+name,import.meta.url),"utf8"),{filename:name}).runInContext(context);
    }
    const get=id=>d.getElementById(id),run=get("project-migration-run");
    const wait=async()=>{for(let i=0;run.disabled&&i<100;i++)await new Promise(r=>setTimeout(r,10));assert.equal(run.disabled,false);};
    await wait();
    assert.equal(get("project-source-frame").getAttribute("src"),manifest.sourcePreview);
    d.querySelector('#project-source-files [data-project-file="package.json"]').click();
    assert.match(get("project-source-code").textContent,/"react":/);
    run.click();await wait();
    assert.match(get("project-migration-status").textContent,/Project migrated/);
    assert.equal(d.querySelectorAll("#project-target-files button").length,10);
    assert.match(get("project-target-code").textContent,/signal\(/);
    d.querySelector('#project-source-files [data-project-file="src/main.tsx"]').click();
    assert.match(get("project-target-code").textContent,/mount\(/);
    assert.equal(get("project-target-frame").getAttribute("src"),manifest.targetPreview);
    assert.equal(get("project-target-download").hidden,false);
    // A response with an altered file must not launch the existing bundle or
    // enable the archive download, even if its digest field is unchanged.
    w.fetch=async()=>Response.json({...demo,outputFiles:{...demo.outputFiles,"README.md":"altered"}});
    run.click();await wait();
    assert.match(get("project-migration-status").textContent,/could not be verified/);
    assert.equal(get("project-target-frame"),null);
    assert.equal(get("project-target-download").hidden,true);
  }finally{dom.window.close();}
});
