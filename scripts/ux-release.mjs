import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile,readdir} from "node:fs/promises";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {aiName,aiVersion,hasPlatinumBanner} from "./ai-release.mjs";
import {checkPackageMetadata} from "./package-metadata.mjs";

export const uxName="@rivunex/ux",uxVersion="0.1.0",uxFile="rivunex-ux-0.1.0.tgz";
const entries=name=>({types:"./dist/"+name+".d.ts",import:"./dist/"+name+".js"});
const files=["LICENSE","README.md","package.json",...["document","engine.server","index","render"].flatMap(name=>["dist/"+name+".js","dist/"+name+".d.ts"])];
export function checkUXManifest(pkg,readme){
  assert.equal(pkg.name,uxName);assert.equal(pkg.version,uxVersion);
  assert.equal(pkg.license,"MIT");assert.equal(pkg.type,"module");
  for(const key of ["private","scripts","bin","peerDependencies","optionalDependencies","bundledDependencies","bundleDependencies"])
    assert.ok(!Object.hasOwn(pkg,key),"Unexpected UX manifest field "+key);
  assert.deepEqual(pkg.dependencies,{[aiName]:aiVersion});
  assert.deepEqual(pkg.exports,{".":entries("index"),"./server":entries("engine.server")});
  assert.deepEqual(pkg.files,["dist"]);assert.equal(pkg.sideEffects,false);
  assert.deepEqual(pkg.publishConfig,{access:"public",tag:"latest",registry:"https://registry.npmjs.org/"});
  assert.deepEqual(pkg.repository,{type:"git",url:"git+https://github.com/akhi-ninja/Rivunex.git",directory:"packages/ux"});
  assert.equal(pkg.funding.url,"https://github.com/sponsors/akhi-ninja");
  checkPackageMetadata(pkg,readme);
  assert.ok(readme.includes("npm install "+uxName+"@"+uxVersion)&&hasPlatinumBanner(readme));
}
export async function verifyUX(dir){
  const report=JSON.parse(await readFile(join(dir,"release-plan.json"),"utf8"));
  assert.equal(report.version,1);assert.equal(report.mode,"ux-candidate");
  assert.equal(report.proposedVersion,uxVersion);assert.equal(report.publicationAuthorized,false);
  assert.equal(report.packages.length,1);
  const [item]=report.packages;
  assert.equal(item.name,uxName);assert.equal(item.proposedVersion,uxVersion);assert.equal(item.filename,uxFile);
  assert.deepEqual(item.internalDependencies,[aiName]);
  assert.deepEqual((await readdir(dir)).sort(),["release-plan.json",uxFile].sort());
  const file=join(dir,uxFile),bytes=await readFile(file);
  assert.equal(item.bytes,bytes.length);
  assert.equal(item.sha256,createHash("sha256").update(bytes).digest("hex"));
  assert.equal(item.integrity,"sha512-"+createHash("sha512").update(bytes).digest("base64"));
  const tar=(...args)=>execFileSync("tar",args,{encoding:"utf8",timeout:15000});
  const contents=tar("-tzf",file).trimEnd().split("\n");
  assert.deepEqual(contents.sort(),files.map(name=>"package/"+name).sort());assert.equal(item.fileCount,contents.length);
  assert.ok(tar("-tvzf",file).trimEnd().split("\n").every(row=>row.startsWith("-")));
  checkUXManifest(JSON.parse(tar("-xOf",file,"package/package.json")),tar("-xOf",file,"package/README.md"));
  return report;
}
// Initial release: allow a new name (or reconcile a staging placeholder), not unexpected preexisting versions/tags.
export async function inspectUXPackage(item,request=fetch){
  assert.equal(item.name,uxName);assert.ok(item.integrity);
  try{
    const res=await request("https://registry.npmjs.org/@rivunex%2fux",{redirect:"error",signal:AbortSignal.timeout(10000)});
    if(res.status===404)return "not-visible";
    if(res.status!==200)return "unknown";
    const data=await res.json(),versions=data.versions,tags=data["dist-tags"];
    if(data.name!==uxName||!versions||typeof versions!=="object"||!tags||typeof tags!=="object")return "unknown";
    const pkg=versions[uxVersion];
    if(pkg){
      if(pkg.name!==uxName||pkg.version!==uxVersion||!pkg.dist?.integrity)return "unknown";
      if(pkg.dist.integrity!==item.integrity)return "conflict";
      return tags.latest===uxVersion?"matching":"check-latest";
    }
    if(Object.keys(versions).length===1&&versions["0.0.0-stage"]&&(!tags.latest||tags.latest==="0.0.0-stage"))return "check-staging";
    return "review-latest";
  }catch{return "unknown";}
}
