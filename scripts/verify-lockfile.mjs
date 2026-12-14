import {verifyBrowserLock} from "./browser-lock.mjs";
import {readFile,readdir} from "node:fs/promises";
import assert from "node:assert/strict";
const root=new URL("../",import.meta.url);
const read=async path=>JSON.parse(await readFile(new URL(path,root),"utf8"));
const lock=await read("package-lock.json");
assert.equal(lock.lockfileVersion,3,"Expected npm v3 lockfile");
assert.ok(lock.packages&&typeof lock.packages==="object");
function normalized(value){return Object.fromEntries(Object.entries(value??{}).sort(([a],[b])=>a.localeCompare(b)));}
function verifyManifest(path,manifest){
 const entry=lock.packages[path];
 assert.ok(entry,"Missing lockfile entry: "+path);
 assert.equal(entry.version,manifest.version,"Version mismatch: "+path);
 if(entry.name!==undefined)assert.equal(entry.name,manifest.name,"Package name mismatch: "+path);
 for(const field of ["dependencies","devDependencies","optionalDependencies","peerDependencies"]){
  assert.deepEqual(normalized(entry[field]),normalized(manifest[field]),"Dependency mismatch: "+path+" "+field);
 }
}
verifyManifest("",await read("package.json"));
const workspacePaths=new Set();
for(const entry of (await readdir(new URL("packages/",root),{withFileTypes:true})).filter(e=>e.isDirectory())){
 const path="packages/"+entry.name,manifest=await read(path+"/package.json");
 workspacePaths.add(path);verifyManifest(path,manifest);
 const linked=lock.packages["node_modules/"+manifest.name];
 assert.ok(linked?.link===true&&linked.resolved===path,"Missing workspace link: "+manifest.name);
}
for(const [path,entry] of Object.entries(lock.packages)){
 if(path===""||workspacePaths.has(path))continue;
 if(entry.link===true){assert.ok(workspacePaths.has(entry.resolved),"Unexpected local link: "+path);continue;}
 assert.equal(typeof entry.resolved,"string","Missing resolved URL: "+path);
 const url=new URL(entry.resolved);
 assert.ok(url.protocol==="https:"&&url.hostname==="registry.npmjs.org"&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash,"Unexpected dependency source: "+path);
 assert.match(entry.integrity??"",/^sha(?:512|384|256|1)-[A-Za-z0-9+/=]+(?:\s+sha(?:512|384|256|1)-[A-Za-z0-9+/=]+)*$/,"Missing or invalid integrity metadata: "+path);
}
await verifyBrowserLock();
console.log("Verified browser tooling lockfile");
console.log("Verified lockfile metadata, workspace links and registry integrity fields for",Object.keys(lock.packages).length,"entries");
