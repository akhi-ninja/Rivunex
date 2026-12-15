import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {setTimeout as wait} from "node:timers/promises";
import {verifyWeb,webVersion} from "./web-core.mjs";
import {inspectWebPackage} from "./web-registry.mjs";

export function authorize(env){
  if(env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.GITHUB_REF!=="refs/heads/main"||
     env.GITHUB_REPOSITORY!=="akhi-ninja/Rivunex"||env.GITHUB_RUN_ATTEMPT!=="1"||
     !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA)||env.GITHUB_SHA!==env.CANDIDATE_SHA||
     !env.NODE_AUTH_TOKEN)throw Error("Expected a fresh approved main dispatch with npm credentials");
  if(env.APPROVAL==="publish web "+webVersion)return false;
  if(env.APPROVAL==="resume web "+webVersion)return true;
  throw Error("Explicit stable web approval required");
}

export async function reviewedWeb(dir,digest){
  const bytes=await readFile(join(dir,"release-plan.json"));
  if(createHash("sha256").update(bytes).digest("hex")!==digest)throw Error("Reviewed plan digest mismatch");
  return verifyWeb(dir);
}

export async function submit(packages,{resume,inspect,publish,pause=wait}){
  const absent=status=>status==="version-absent"||status==="not-visible";
  const pending=[];
  for(const item of packages){
    const status=await inspect(item);
    if(resume&&status==="matching")continue;
    if(!absent(status))throw Error(item.name+" blocked before publication: "+status);
    pending.push(item);
  }
  for(const item of pending){
    const status=await inspect(item);
    if(!absent(status))throw Error(item.name+" changed before submission: "+status);
    await publish(item);
    for(let i=0;i<6;i++){
      const result=await inspect(item);
      if(result==="matching")break;
      if(result==="conflict"||result==="check-staging"||i===5)
        throw Error(item.name+" verification stopped: "+result+". Check npm staging and integrity before resuming.");
      await pause(5000);
    }
  }
  for(const item of packages){
    if(await inspect(item)!=="matching")throw Error("Final registry verification failed for "+item.name);
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [,,path,mode]=process.argv;
  if(!path||!["--verify","--publish"].includes(mode))throw Error("Expected candidate directory and --verify or --publish");
  const dir=resolve(path);
  const {packages}=await reviewedWeb(dir,process.env.PLAN_SHA256);
  console.log("Verified reviewed web plan and all ten archives");
  if(mode==="--publish"){
    const resume=authorize(process.env);
    const cwd=await mkdtemp(join(tmpdir(),"rivunex-web-release-"));
    const npm=args=>execFileSync("npm",[...args,"--registry=https://registry.npmjs.org/"],{cwd,timeout:120000,stdio:"inherit"});
    try{
      npm(["whoami"]);
      await submit(packages,{resume,inspect:item=>inspectWebPackage(item),
        publish:item=>npm(["publish",join(dir,item.filename),"--access=public","--tag=latest","--ignore-scripts","--provenance"])});
      console.log("Verified all ten web integrity values and latest tags");
    }finally{await rm(cwd,{recursive:true,force:true});}
  }
}
