import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {verifyWeb,webNames,webVersion} from "./web-core.mjs";

import {aiName,aiVersion,aiPredecessor,aiPredecessorIntegrity} from "./ai-release.mjs";

const record=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);

export async function inspectWebPackage(item,request=fetch){
  if(!webNames.includes(item.name)||!item.integrity)throw Error("Expected verified web package");
  return inspect(item,request,webVersion);
}

export async function inspectAIPackage(item,request=fetch){
  if(item.name!==aiName||!item.integrity)throw Error("Expected verified AI package");
  return inspect(item,request,aiVersion,aiPredecessor);
}

async function inspect(item,request,version,predecessor){
  const url="https://registry.npmjs.org/"+item.name.replace("/","%2f");
  try{
    const response=await request(url,{redirect:"error",signal:AbortSignal.timeout(10000)});
    if(response.status===404)return predecessor?"review-latest":"not-visible";
    if(response.status!==200)return "unknown";
    const data=await response.json();
    const versions=data.versions,tags=data["dist-tags"];
    if(data.name!==item.name||!record(versions)||!record(tags))return "unknown";
    if(!Object.hasOwn(versions,version)){
      if(tags.latest===version)return "unknown";
      if(predecessor){
        // An AI upgrade may advance only the reviewed predecessor, never an unknown tag or first-stage marker.
        const previous=versions[predecessor];
        if(tags.latest!==predecessor)return "review-latest";
        if(previous?.name!==item.name||previous.version!==predecessor||
          previous.dist?.integrity!==aiPredecessorIntegrity)return "unknown";
        return "version-absent";
      }
      if(Object.keys(versions).length===1&&versions["0.0.0-stage"])return "check-staging";
      if(typeof tags.latest!=="string"||!Object.hasOwn(versions,tags.latest)||!record(versions[tags.latest]))return "unknown";
      // Only advance an existing 0.x tag automatically. Review other versions first.
      if(!/^0\.\d+\.\d+(-[\w.-]+)?$/.test(tags.latest))return "review-latest";
      return "version-absent";
    }
    const pkg=versions[version];
    if(pkg?.name!==item.name||pkg.version!==version||!pkg.dist?.integrity)return "unknown";
    if(pkg.dist.integrity!==item.integrity)return "conflict";
    return tags.latest===version?"matching":"check-latest";
  }catch{return "unknown";}
}

export function passes(rows,mode){
  if(rows.length!==webNames.length||!webNames.every(name=>rows.some(row=>row.name===name)))return false;
  if(mode==="--require-published")return rows.every(row=>row.status==="matching");
  if(mode==="--preflight")return rows.every(row=>["version-absent","not-visible"].includes(row.status));
  return mode==="--report";
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [, ,dir,mode]=process.argv;
  if(!dir||!["--report","--preflight","--require-published"].includes(mode))
    throw Error("Usage: web-registry.mjs candidate-dir --report|--preflight|--require-published");
  const {packages}=await verifyWeb(resolve(dir));
  const rows=[];
  for(let i=0;i<packages.length;i+=4){
    rows.push(...await Promise.all(packages.slice(i,i+4).map(async item=>({
      name:item.name,status:await inspectWebPackage(item)
    }))));
  }
  for(const row of rows)console.log(row.name,webVersion,row.status);
  console.log("Public metadata only. Ownership, write access and provenance require separate verification.");
  if(!passes(rows,mode))process.exitCode=1;
}
