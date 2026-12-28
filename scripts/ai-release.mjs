import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile,readdir} from "node:fs/promises";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {checkPackageMetadata} from "./package-metadata.mjs";

export const aiName="@rivunex/ai";
export const aiVersion="1.2.0";
export const aiPredecessor="1.1.0";
export const aiPredecessorIntegrity="sha512-+RZqfElLL8S/LQ0ITexpje/a2Vm810YqjZWVKiYUrDSFpAxp9wyNOQFiEr/lEJVStQ/mYlru6Dc6q0tMfQ8MWw==";
export const coreVersion="1.0.0";
export const aiFile="rivunex-ai-"+aiVersion+".tgz";

export function hasPlatinumBanner(markdown){
  const banner="[![MYC.dev — Official Platinum Sponsor of Rivunex](https://raw.githubusercontent.com/akhi-ninja/Rivunex/main/website/myc-platinum.svg)](https://myc.dev/)";
  return markdown.split(/\r?\n/).some(line=>line===banner);
}

const modules=["agent-context.server","agents.server","workflow.server","chat","client","events","evaluation.server","handler.server","index","knowledge.server","memory.server","policy.server","providers.server","reactive","server","trace","ui"];
const files=["LICENSE","README.md","package.json",...modules.flatMap(name=>["dist/"+name+".js","dist/"+name+".d.ts"])];
const entries=name=>({types:"./dist/"+name+".d.ts",import:"./dist/"+name+".js"});

export function checkAIManifest(pkg,readme){
  assert.equal(pkg.name,aiName);
  assert.equal(pkg.version,aiVersion);
  assert.equal(pkg.type,"module");
  assert.equal(pkg.license,"MIT");
  for(const field of ["private","scripts","bin","peerDependencies","optionalDependencies","bundledDependencies","bundleDependencies"]){
    assert.ok(!Object.hasOwn(pkg,field),"Unexpected AI manifest field "+field);
  }
  assert.deepEqual(pkg.dependencies,{"@rivunex/core":coreVersion});
  assert.deepEqual(pkg.exports,{".":entries("index"),"./reactive":entries("reactive"),"./server":entries("server")});
  assert.deepEqual(pkg.publishConfig,{access:"public",tag:"latest",registry:"https://registry.npmjs.org/"});
  assert.deepEqual(pkg.repository,{type:"git",url:"git+https://github.com/akhi-ninja/Rivunex.git",directory:"packages/ai"});
  assert.equal(pkg.funding.url,"https://github.com/sponsors/akhi-ninja");
  checkPackageMetadata(pkg,readme);
}

// Runs with Node built-ins only, including on the credential-isolated staging runner.
export async function verifyAI(dir){
  const report=JSON.parse(await readFile(join(dir,"release-plan.json"),"utf8"));
  assert.equal(report.version,1);
  assert.equal(report.mode,"ai-candidate");
  assert.equal(report.publicationAuthorized,false);
  assert.equal(report.proposedVersion,aiVersion);
  assert.equal(report.packages.length,1);
  const [item]=report.packages;
  assert.equal(item.name,aiName);
  assert.equal(item.proposedVersion,aiVersion);
  assert.equal(item.filename,aiFile);
  assert.deepEqual(item.internalDependencies,["@rivunex/core"]);
  assert.deepEqual((await readdir(dir)).sort(),["release-plan.json",aiFile].sort());
  const file=join(dir,aiFile);
  const bytes=await readFile(file);
  assert.equal(item.bytes,bytes.length);
  assert.equal(item.sha256,createHash("sha256").update(bytes).digest("hex"));
  assert.equal(item.integrity,"sha512-"+createHash("sha512").update(bytes).digest("base64"));
  const tar=(...args)=>execFileSync("tar",args,{encoding:"utf8",timeout:15000});
  const contents=tar("-tzf",file).trimEnd().split("\n");
  assert.deepEqual(contents.sort(),files.map(path=>"package/"+path).sort());
  assert.equal(item.fileCount,contents.length);
  assert.ok(tar("-tvzf",file).trimEnd().split("\n").every(row=>row.startsWith("-")),"Expected regular files");
  const readme=tar("-xOf",file,"package/README.md");
  checkAIManifest(JSON.parse(tar("-xOf",file,"package/package.json")),readme);
  assert.ok(readme.includes("npm install "+aiName+"@"+aiVersion));
  assert.ok(hasPlatinumBanner(readme),"Missing the linked Platinum Sponsor banner");
  return report;
}
