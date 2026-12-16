import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {baselineVersion,candidateVersion} from "./release-version.mjs";

export async function inspectPackage(item,request=fetch){
  if(!/^@rivunex\/[a-z][a-z0-9-]*$/.test(item.name))throw Error("Unexpected package");
  const url="https://registry.npmjs.org/"+item.name.replace("/","%2f");
  try {
    const response=await request(url,{redirect:"error",signal:AbortSignal.timeout(6000)});
    if(response.status===404)return {baseline:false,status:"not-visible"};
    if(!response.ok)return {baseline:null,status:"unknown"};
    const data=await response.json();
    if(data.name!==item.name||!data.versions||!data["dist-tags"])return {baseline:null,status:"unknown"};
    const baseline=Boolean(data.versions[baselineVersion]?.dist?.integrity);
    const candidate=data.versions[candidateVersion];
    if(!candidate)return {baseline,status:data.versions["0.0.0-stage"]&&Object.keys(data.versions).length===1?"check-staging":"absent"};
    if(!candidate.dist?.integrity)return {baseline,status:"unknown"};
    if(candidate.dist.integrity!==item.integrity)return {baseline,status:"conflict"};
    return {baseline,status:data["dist-tags"].alpha===candidateVersion?"verified":"check-tag"};
  } catch {
    return {baseline:null,status:"unknown"};
  }
}

export async function inspectPlan(plan,request=fetch){
  if(plan.mode!=="public-candidate-validation"||plan.proposedVersion!==candidateVersion||
    plan.packages?.length!==25||new Set(plan.packages.map(p=>p.name)).size!==25||plan.packages.some(p=>!p.integrity))throw Error("Expected verified public candidate plan");
  const results=[];
  for(let i=0;i<plan.packages.length;i+=4){
    const batch=plan.packages.slice(i,i+4);
    results.push(...await Promise.all(batch.map(async item=>({
      name:item.name,...await inspectPackage(item,request)
    }))));
  }
  return results;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [, , file, mode]=process.argv;
  if(!file||!["--report","--require-published"].includes(mode))
    throw Error("Usage: registry-status.mjs release-plan.json --report|--require-published");
  const results=await inspectPlan(JSON.parse(await readFile(file,"utf8")));
  for(const row of results)console.log(row.name, "baseline="+row.baseline, "candidate="+row.status);
  const verified=results.filter(row=>row.status==="verified").length;
  console.log("Public npm baseline",baselineVersion,results.filter(row=>row.baseline).length,"of",results.length);
  console.log("Matching npm integrity and alpha tag",candidateVersion,verified,"of",results.length);
  if(mode==="--require-published"&&verified!==results.length)process.exitCode=1;
}
