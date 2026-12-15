import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,copyFile,rm,writeFile,readFile,mkdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {webNames,webVersion,verifyWeb} from "./web-core.mjs";
import {projectFiles} from "@rivunex/cli";
import {JSDOM} from "jsdom";

if(process.argv.length!==3)throw Error("Expected a web candidate directory");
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
  const deps=Object.fromEntries(report.packages.map(item=>[item.name,"file:"+join(dir,item.filename)]));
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
  for(const [,entry] of installed)assert.equal(entry.version,webVersion);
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
    for(const file of ["client.mjs","view.mjs","schedule.mjs"]){
      await copyFile(new URL("../examples/summit/"+file,import.meta.url),join(cwd,file));
    }
    for(const file of ["cart.mjs","build.mjs"]){
      await copyFile(new URL("../tests/web-core/"+file,import.meta.url),join(cwd,file));
    }
    run(process.execPath,"build.mjs");
    const {verifyBrowsers}=await import("../tests/web-core/run.mjs");
    await verifyBrowsers(join(cwd,"pilot"),process.env.RIVUNEX_BROWSER_TOOLS);
  }
  console.log("Verified isolated web 1.0 consumer and production bundle");
}finally{await rm(cwd,{recursive:true,force:true});}
