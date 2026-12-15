// Runs outside the repository with the same Vite installation as the TSX consumer.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFile,writeFile,copyFile} from "node:fs/promises";
import {resolve} from "node:path";
import {build} from "vite";

await build({configFile:false,build:{target:"es2022",outDir:"pilot",rollupOptions:{
  input:{cart:"cart.mjs",client:"client.mjs"},output:{entryFileNames:"[name].js"}
}}});
await copyFile("style.css","pilot/style.css");
await writeFile("pilot/cart.html",`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Basket</title>
<style>
  body{font:1rem/1.5 system-ui;margin:1rem}
  output{display:block;margin-bottom:1rem}
  ul{padding:0}
  li{display:flex;flex-wrap:wrap;align-items:end;gap:.75rem;margin-bottom:1rem}
  input,button{display:block;box-sizing:border-box;font:inherit;min-height:44px;max-width:100%;padding:.5rem}
  label{max-width:100%}
</style>
<main></main><script type="module" src="/cart.js"></script></html>`);

// Only core and reactivity have a public preview to migrate from.
const root=resolve("upgrade");
const npm=(...args)=>execFileSync("npm",[...args,"--no-audit","--no-fund","--ignore-scripts","--strict-peer-deps"],
  {cwd:root,stdio:"inherit",timeout:120000});
const read=async file=>JSON.parse(await readFile(file,"utf8"));
const previous=await read("upgrade/package-lock.json");
const current=await read("package-lock.json");
const names=Object.keys(previous.packages[""].dependencies);
assert.deepEqual(names.sort(),["@rivunex/core","@rivunex/reactivity"]);
const entry=(lock,name)=>lock.packages["node_modules/"+name];
assert.deepEqual(Object.keys(previous.packages).sort(),["",...names.map(name=>"node_modules/"+name)]);
for(const name of names){
  const entryBefore=entry(previous,name);
  assert.equal(entryBefore.version,"0.1.0-alpha.1");
  assert.equal(entryBefore.resolved,"https://registry.npmjs.org/"+name+"/-/"+name.slice(9)+"-"+entryBefore.version+".tgz");
  assert.match(entryBefore.integrity,/^sha512-[A-Za-z0-9+/]{86}==$/);
}
async function bundle(phase,expected){
  const installed=await read("upgrade/package-lock.json");
  for(const name of names){
    const pkg=await read("upgrade/node_modules/"+name+"/package.json");
    assert.equal(pkg.version,entry(expected,name).version);
    assert.ok(entry(expected,name).integrity);
    assert.equal(entry(installed,name).integrity,entry(expected,name).integrity);
  }
  await build({root,configFile:false,base:"./",build:{target:"es2022",outDir:resolve("pilot",phase),emptyOutDir:true}});
}
const originals=await Promise.all(["package.json","package-lock.json"].map(async file=>
  ["upgrade/"+file,await readFile("upgrade/"+file)]));
npm("ci");
await bundle("before",previous);
const {dependencies}=await read("package.json");
npm("install",...names.map(name=>dependencies[name].startsWith("file:")?dependencies[name]:name+"@"+dependencies[name]));
await bundle("candidate",current);
for(const [path,data] of originals)await writeFile(path,data);
npm("ci");
await bundle("rollback",previous);
