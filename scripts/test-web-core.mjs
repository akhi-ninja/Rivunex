import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {checkProvenance} from "./web-provenance.mjs";
import {execFileSync} from "node:child_process";
import {mkdtemp,copyFile,rm,writeFile,readFile,mkdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {webNames,webVersion,verifyWeb} from "./web-core.mjs";
import {projectFiles} from "@rivunex/cli";
import {JSDOM} from "jsdom";

const fromRegistry=process.argv[3]==="--from-registry";
if(process.argv.length!==(fromRegistry?4:3))throw Error("Expected a web candidate directory and optional --from-registry");
if(fromRegistry)assert.match(process.env.CANDIDATE_SHA??"",/^[a-f0-9]{40}$/);
const dir=resolve(process.argv[2]);
const report=await verifyWeb(dir);
const baseline=JSON.parse(await readFile(new URL("../compatibility/web-1.0.json",import.meta.url),"utf8"));
assert.ok(webNames.every(name=>baseline[name]));
const cwd=await mkdtemp(join(tmpdir(),"rivunex-web-"));
const run=(cmd,...args)=>execFileSync(cmd,args,{cwd,stdio:"inherit",timeout:180000});
try{
  // Reuse starter source only. The CLI itself is outside the stable distribution.
  const files=projectFiles("web-check","basic");
  const pkg=JSON.parse(files["package.json"]);
  const deps=Object.fromEntries(report.packages.map(item=>[item.name,fromRegistry?webVersion:"file:"+join(dir,item.filename)]));
  for(const section of [pkg.dependencies,pkg.devDependencies]){
    for(const name of Object.keys(section)){
      if(!name.startsWith("@rivunex/"))continue;
      assert.ok(deps[name],"Starter depends on excluded package "+name);
      delete section[name];
    }
  }
  Object.assign(pkg.dependencies,deps);
  pkg.devDependencies.jsdom="26.1.0";
  await mkdir(join(cwd,"src"));
  for(const [name,source] of Object.entries(files)){
    if(name!=="package.json")await writeFile(join(cwd,name),source);
  }
  await writeFile(join(cwd,"package.json"),JSON.stringify(pkg));
  run("npm","install","--ignore-scripts","--no-audit","--no-fund","--strict-peer-deps");
  const lock=JSON.parse(await readFile(join(cwd,"package-lock.json"),"utf8"));
  const installed=Object.entries(lock.packages).filter(([path])=>path.includes("node_modules/@rivunex/"));
  assert.deepEqual(installed.map(([path])=>path).sort(),webNames.map(n=>"node_modules/"+n).sort());
  for(const item of report.packages){
    const entry=lock.packages["node_modules/"+item.name];
    assert.equal(entry.version,webVersion);
    assert.equal(entry.integrity,item.integrity,"Wrong installed archive for "+item.name);
    if(fromRegistry)assert.equal(new URL(entry.resolved).origin,"https://registry.npmjs.org");
  }
  if(fromRegistry){
    const audit=execFileSync("npm",["audit","signatures","--json","--include-attestations"],
      {cwd,encoding:"utf8",maxBuffer:32*1024*1024,timeout:300000});
    checkProvenance(JSON.parse(audit),report.packages,process.env.CANDIDATE_SHA);
    console.log("Verified public npm attestations against the reviewed workflow, commit and archives");
  }
  await copyFile(new URL("./api-surface.mjs",import.meta.url),join(cwd,"api-surface.mjs"));
  await writeFile(join(cwd,"surface.json"),JSON.stringify(baseline));
  run(process.execPath,"api-surface.mjs","--check","surface.json");
  run("npm","run","build");
  const {window}=new JSDOM(await readFile(join(cwd,"dist/index.html"),"utf8"),{runScripts:"outside-only"});
  try{
    const script=window.document.querySelector('script[type="module"]').getAttribute("src");
    assert.match(script,/^\/assets\/[\w-]+\.js$/);
    window.eval(await readFile(join(cwd,"dist",script),"utf8"));
    window.document.querySelector("button").click();
    assert.equal(window.document.querySelector("p").textContent,"Count: 1");
  }finally{window.close();}
  await copyFile(new URL("./web-consumer.mjs",import.meta.url),join(cwd,"consumer.mjs"));
  run(process.execPath,"consumer.mjs");
  if(process.env.RIVUNEX_BROWSER_TOOLS){
    for(const file of ["client.mjs","view.mjs","schedule.mjs","response.mjs","style.css"]){
      await copyFile(new URL("../examples/summit/"+file,import.meta.url),join(cwd,file));
    }
    await mkdir(join(cwd,"upgrade"));
    for(const file of ["cart.mjs","build.mjs","upgrade/order.mjs","upgrade/index.html","upgrade/package.json","upgrade/package-lock.json"]){
      await copyFile(new URL("../tests/web-core/"+file,import.meta.url),join(cwd,file));
    }
    run(process.execPath,"build.mjs");
    const {verifyBrowsers}=await import("../tests/web-core/run.mjs");
    const browser=await verifyBrowsers(join(cwd,"pilot"),process.env.RIVUNEX_BROWSER_TOOLS);
    const evidence={
      version:webVersion,source:fromRegistry?"npm":"archives",commit:process.env.GITHUB_SHA??null,
      run:process.env.GITHUB_RUN_ID??null,
      planSha256:createHash("sha256").update(await readFile(join(dir,"release-plan.json"))).digest("hex"),
      packages:report.packages.map(({name,sha256,integrity,bytes})=>({name,sha256,integrity,bytes})),
      entryPoints:Object.keys(baseline).length,
      vite:lock.packages["node_modules/vite"].version,
      ...browser
    };
    if(process.env.RIVUNEX_WEB_REPORT)await writeFile(process.env.RIVUNEX_WEB_REPORT,JSON.stringify(evidence,null,2)+"\n");
    console.log("Summit and cart JavaScript gzip bytes",browser.gzipBytes);
    for(const result of browser.results){
      const review=result.scans.flatMap(scan=>scan.manualReview.map(rule=>scan.label+" / "+rule.id));
      console.log(result.name,"manual accessibility review",JSON.stringify(review));
    }
  }
  console.log("Verified isolated web 1.0 consumer and production bundle");
}finally{await rm(cwd,{recursive:true,force:true});}
