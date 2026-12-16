import {readFile,readdir,mkdtemp,rm} from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {stageReader,pendingStage} from "./staged-archives.mjs";
import {candidateVersion as version,baselineVersion} from "./release-version.mjs";
import {webVersion} from "./web-core.mjs";
const names="a11y agents ai angular cli compiler core hydration mcp native offline react reactivity renderer router runtime-dom runtime-server seo server ssg store svelte ui vite vue".split(" ").map(n=>"@rivunex/"+n);
const registry="https://registry.npmjs.org/";
if(process.argv.length!==4||!["--verify","--publish"].includes(process.argv[3]))throw Error("Usage: publish-alpha.mjs CANDIDATE_DIR --verify|--publish");
const publish=process.argv[3]==="--publish",dir=resolve(process.argv[2]);
if(publish&&(process.env.GITHUB_REF!=="refs/heads/main"||process.env.GITHUB_EVENT_NAME!=="workflow_dispatch"||process.env.RIVUNEX_RELEASE_APPROVAL!=="publish "+version||!process.env.NODE_AUTH_TOKEN))throw Error("Publishing requires approved main-branch manual workflow and npm authentication");
const report=JSON.parse(await readFile(join(dir,"release-plan.json"),"utf8"));
if(report.version!==1||report.proposedVersion!==version||report.mode!=="public-candidate-validation"||report.publicationAuthorized!==false||report.packages?.length!==names.length)throw Error("Invalid candidate report");
const seen=new Set(),entries=[];
for(const item of report.packages){
 if(!names.includes(item.name)||seen.has(item.name))throw Error("Unexpected or duplicate package");
 const filename="rivunex-"+item.name.slice(9)+"-"+version+".tgz";
 if(item.filename!==filename)throw Error("Unexpected filename");
 const path=join(dir,filename),bytes=await readFile(path);
 if(createHash("sha256").update(bytes).digest("hex")!==item.sha256||"sha512-"+createHash("sha512").update(bytes).digest("base64")!==item.integrity||bytes.length!==item.bytes)throw Error("Integrity mismatch: "+item.name);
 const manifestResult=spawnSync("tar",["-xOf",path,"package/package.json"],{encoding:"utf8",timeout:10000,maxBuffer:1024*1024});
 if(manifestResult.status!==0)throw Error("Cannot read packed manifest");
 const m=JSON.parse(manifestResult.stdout);
 if(m.name!==item.name||m.version!==version||m.private===true||m.license!=="MIT"||m.publishConfig?.registry!==registry||m.publishConfig?.tag!=="alpha"||m.publishConfig?.access!=="public"||["prepublish","prepublishOnly","publish","postpublish","prepare","prepack","postpack","preinstall","install","postinstall"].some(k=>Object.hasOwn(m.scripts??{},k)))throw Error("Unsafe manifest: "+item.name);
 for(const section of ["dependencies","optionalDependencies","peerDependencies"])for(const [dep,v] of Object.entries(m[section]??{}))if(dep.startsWith("@rivunex/")&&(!seen.has(dep)||v!==version))throw Error("Incorrect dependency order/version: "+item.name+" -> "+dep);
 seen.add(item.name);entries.push({item,path});
}
const expected=["release-plan.json",...entries.map(x=>x.item.filename)].sort();
if(JSON.stringify((await readdir(dir)).sort())!==JSON.stringify(expected))throw Error("Unexpected candidate directory contents");
console.log("Verified all 25 candidate tarballs, manifests, digests and dependency order");
if(publish){
 const cwd=await mkdtemp(join(tmpdir(),"rivunex-publish-"));
 const npm=(args)=>spawnSync("npm",[...args,"--registry",registry],{cwd,encoding:"utf8",timeout:120000,maxBuffer:2*1024*1024});
 function view(item,target=version,field="dist.integrity"){
  const result=npm(["view",item.name+"@"+target,field,"--json","--prefer-online"]);
  if(result.status===0){const value=JSON.parse(result.stdout||"null");if(typeof value!=="string")throw Error("Unclear registry response for "+item.name);return value;}
  if(/\bE404\b/.test(result.stderr??""))return null;
  throw Error("Registry lookup failed: "+item.name+"; inspect npm authentication and connectivity");
 }
 try{
  if(npm(["whoami"]).status!==0)throw Error("npm authentication failed; confirm token permissions and expiration");

  const {list,download}=stageReader(args=>{
   const result=npm(args);
   if(result.status!==0)throw Error("Cannot inspect staged submissions. Check npm before retrying.");
   return result.stdout;
  },version);
  const checkPending=(stages,item)=>pendingStage(stages,item,version,"alpha",download);
  const review=[];
  function defer(item,shasum){
   review.push(item.name);
   console.log("Review in npm Staged Packages: "+item.name+"@"+version+" expected SHASUM "+shasum);
  }
  // Resolve every overlap before the first write, including names owned by web 1.0.
  const stages=list(),pending=[];
  for(const entry of entries){
   const {item}=entry;
   const existing=view(item);
   if(existing!==null&&existing!==item.integrity)throw Error("Version collision: "+item.name);
   const shasum=checkPending(stages,item);
   if(existing!==null){
    if(shasum)throw Error("Both public and staged copies found for "+item.name);
    continue;
   }
   if(shasum){defer(item,shasum);continue;}
   if(view(item,"0.0.0-stage","version")!==null&&!view(item,baselineVersion)&&!view(item,webVersion)){
    throw Error("Unresolved npm staging placeholder for "+item.name);
   }
   pending.push(entry);
  }
  console.log("Registry preflight complete; "+pending.length+" packages absent");
  for(const {item,path} of pending){
   const prior=checkPending(list(),item);
   if(prior){defer(item,prior);continue;}
   const result=npm(["publish",path,"--access","public","--tag","alpha","--ignore-scripts","--provenance"]);
   if(result.status!==0)throw Error("Publish stopped at "+item.name+"; inspect npm error code and reconcile immutable versions before rerun: "+(result.stderr??"").split("\n").filter(x=>/npm error code|npm ERR! code/.test(x)).join(" "));
   console.log("Submitted "+item.name+"@"+version);
   let verified=false,staged=null;
   for(let attempt=0;attempt<6;attempt++){
    const integrity=view(item);
    if(integrity===item.integrity){verified=true;break;}
    if(integrity!==null)throw Error("Registry integrity mismatch: "+item.name);
    staged=checkPending(list(),item);
    if(staged)break;
    await new Promise(ok=>setTimeout(ok,5000));
   }
   if(staged){defer(item,staged);continue;}
   if(!verified)throw Error("Published version not visible yet: "+item.name);
  }
  if(review.length)throw Error(review.length+" package(s) need npm review or registry verification. Review publisher, alpha tag, version and SHASUM in npm, approve matching entries, then rerun to verify. Investigate missing stages before retrying.");
  for(const {item} of entries)if(view(item)!==item.integrity)throw Error("Final registry verification failed: "+item.name);
  console.log("All 25 exact alpha versions verified in npm registry");
 }finally{await rm(cwd,{recursive:true,force:true});}
}
