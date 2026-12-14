import {verifyBrowserLock} from "./browser-lock.mjs";
import {readFile,readdir} from "node:fs/promises";
const root=new URL("../",import.meta.url);
const read=path=>readFile(new URL(path,root),"utf8");
const findings=[];
const add=(rule,location,message)=>findings.push({rule,location,message});
let lock;
try{lock=JSON.parse(await read("package-lock.json"));if(lock.lockfileVersion!==3||!lock.packages?.[""])add("lockfile","package-lock.json","Expected npm v3 lockfile with root package.");}
catch{add("lockfile","package-lock.json","Reviewed npm lockfile is missing or invalid.");}
try { await verifyBrowserLock(); }
catch (error) { add("browser-lockfile","tests/browser/tools/package-lock.json",error.message); }
const workflowDir=new URL(".github/workflows/",root);
for(const name of (await readdir(workflowDir)).filter(n=>/\.ya?ml$/.test(n)).sort()){
 const source=await read(".github/workflows/"+name);
 for(const [i,line] of source.split("\n").entries()){
  const match=line.match(/^\s*(?:-\s*)?uses:\s*["']?([^\s"'#]+)/);
  if(match&&!match[1].startsWith("./")&&!/^[^@]+@[a-f0-9]{40}$/i.test(match[1]))add("immutable-action",".github/workflows/"+name+":"+(i+1),"Unpinned action: "+match[1]);
 }
 if(/\bnpm\s+(?:install|i|add)\b/.test(source))add("locked-install",".github/workflows/"+name,"Workflow resolves dependencies rather than using a reviewed lockfile.");
}
const packages=[];
for(const name of (await readdir(new URL("packages/",root),{withFileTypes:true})).filter(e=>e.isDirectory()).map(e=>e.name).sort()){
 const manifest=JSON.parse(await read("packages/"+name+"/package.json"));
 packages.push({name:manifest.name,version:manifest.version,private:manifest.private===true});
 if(manifest.private!==true)add("publish-policy","packages/"+name+"/package.json","Package is not private; public publishing requires explicit release review.");
}
console.log(JSON.stringify({version:1,scope:"static development readiness; not certification",packages,findings,manualChecks:["human review enforcement","dependency graph and alerts","code scanning merge protection","trusted publishing and provenance","license and threat model review","native SDK verification"]},null,2));
if(process.argv.includes("--strict")&&findings.length)process.exitCode=1;
