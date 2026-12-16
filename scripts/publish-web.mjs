import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {appendFile,readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {verifyWeb,webVersion,webNames} from "./web-core.mjs";
import {inspectWebPackage} from "./web-registry.mjs";

export function stagingMode(env){
  if(env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.GITHUB_REF!=="refs/heads/main"||
     env.GITHUB_REPOSITORY!=="akhi-ninja/Rivunex"||env.GITHUB_ACTOR!=="akhi-ninja"||
     env.GITHUB_RUN_ATTEMPT!=="1"||!/^[a-f0-9]{40}$/.test(env.GITHUB_SHA)||
     env.GITHUB_SHA!==env.CANDIDATE_SHA)throw Error("Expected a fresh owner dispatch on the exact main commit");
  if(env.APPROVAL==="stage web "+webVersion)return "stage";
  if(env.APPROVAL==="resume staging web "+webVersion)return "resume";
  throw Error("Select an explicit web staging operation");
}

export async function reviewedWeb(dir,digest){
  const bytes=await readFile(join(dir,"release-plan.json"));
  if(createHash("sha256").update(bytes).digest("hex")!==digest)throw Error("Reviewed plan digest mismatch");
  return verifyWeb(dir);
}

const validId=id=>typeof id==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
function checkReceipt(item,result){
  // npm's --json output is keyed by package name. Never echo raw npm responses.
  const receipt=result?.[item.name];
  assert.ok(receipt?.name===item.name&&receipt.version===webVersion&&
    receipt.integrity===item.integrity&&/^[a-f0-9]{40}$/.test(receipt.shasum),
    "Unexpected npm archive for "+item.name);
  return receipt;
}

export function npmStaging(dir,npm){
  const json=args=>JSON.parse(npm([...args,"--json"]));
  return {
    list(){
      const entries=json(["stage","list"]);
      assert.ok(Array.isArray(entries)&&entries.every(e=>typeof e?.packageName==="string"),
        "Could not read staged packages. Reconcile them on npm before retrying");
      return entries;
    },
    download(item,id){
      assert.ok(validId(id),"Invalid npm staging ID");
      return checkReceipt(item,json(["stage","download",id])).shasum;
    },
    stage(item){
      const receipt=checkReceipt(item,json(["stage","publish",join(dir,item.filename),
        "--access=public","--tag=latest","--ignore-scripts","--provenance","--fetch-retries=0"]));
      assert.ok(validId(receipt.stageId),"Missing npm stage receipt for "+item.name+". Check npm before resuming");
      return receipt.shasum;
    }
  };
}

export async function submit(packages,{mode,inspect,list,download,stage,record}){
  assert.ok(mode==="stage"||mode==="resume","Expected staging mode");
  assert.deepEqual(packages.map(p=>p.name),webNames,"Expected the ten web packages in dependency order");
  // Existing packages can have pending submissions without a public placeholder.
  // Inspect both sources for every package before writing anything.
  const entries=await list();
  const pending=[];
  for(const item of packages){
    const status=await inspect(item);
    const matches=entries.filter(entry=>entry.packageName===item.name);
    const absent=status==="version-absent"||status==="not-visible";
    if(mode==="resume"&&matches.length===0&&status==="matching"){
      await record(item,"Already public");
    }else if(mode==="resume"&&matches.length===1&&(absent||status==="check-staging")){
      const [entry]=matches;
      assert.ok(entry.tag==="latest"&&entry.version===webVersion,"Wrong staged version or tag for "+item.name);
      const shasum=await download(item,entry.id);
      assert.equal(shasum,entry.shasum,"Staged SHASUM mismatch for "+item.name);
      await record(item,"Previously staged",shasum);
    }else if(absent&&matches.length===0){
      pending.push(item);
    }else{
      throw Error(item.name+" blocked before staging ("+status+", "+matches.length+" staged). Reconcile on npm first");
    }
  }
  for(const item of pending){
    const status=await inspect(item);
    if(!["version-absent","not-visible"].includes(status)||
        (await list()).some(entry=>entry.packageName===item.name)){
      throw Error(item.name+" changed during staging. Reconcile on npm before resuming");
    }
    const shasum=await stage(item);
    await record(item,"Staged",shasum);
  }
}

async function stageWeb(dir,packages){
  const mode=stagingMode(process.env);
  assert.ok(process.env.NODE_AUTH_TOKEN,"Set NPM_TOKEN with stage access to @rivunex");
  const cwd=await mkdtemp(join(tmpdir(),"rivunex-web-stage-"));
  const npm=args=>execFileSync("npm",[...args,"--registry=https://registry.npmjs.org/"],
    {cwd,timeout:120000,encoding:"utf8",maxBuffer:8*1024*1024,stdio:["ignore","pipe","inherit"]});
  const summary=async line=>{
    console.log(line);
    if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,line+"\n");
  };
  try{
    npm(["whoami"]);
    await summary("## Rivunex web "+webVersion+" · npm review\n\nCheck the publisher, latest tag and SHASUM on npm before 2FA approval.\n");
    await summary("| Package | Status | npm SHASUM |\n| --- | --- | --- |");
    await submit(packages,{mode,inspect:inspectWebPackage,...npmStaging(dir,npm),
      record:(item,state,shasum)=>summary("| "+item.name+" | "+state+" | "+(shasum??"Verified public integrity")+" |")});
    await summary("\nApprove pending entries on npm with 2FA, then dispatch verify web "+webVersion+" using the same inputs.");
  }catch(error){
    await summary("\nStopped. Check npm for partial submissions before resuming. Do not approve unverified entries.");
    throw error;
  }finally{await rm(cwd,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [,,path,mode]=process.argv;
  if(!path||!["--verify","--stage"].includes(mode))throw Error("Expected candidate directory and --verify or --stage");
  const dir=resolve(path);
  const {packages}=await reviewedWeb(dir,process.env.PLAN_SHA256);
  console.log("Verified reviewed web plan and all ten archives");
  if(mode==="--stage")await stageWeb(dir,packages);
}
