import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile,readdir} from "node:fs/promises";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {checkPackageMetadata} from "./package-metadata.mjs";

export const webVersion="1.0.0";
export const webNames=Object.freeze([
  "reactivity","core","renderer","runtime-dom","runtime-server",
  "hydration","router","store","compiler","vite"
].map(name=>"@rivunex/"+name));

export function checkWebManifest(pkg,expected,seen){
  assert.equal(pkg.name,expected);
  assert.ok(webNames.includes(expected)&&!seen.has(expected),"Unexpected web package "+expected);
  assert.equal(pkg.version,webVersion);
  assert.equal(pkg.license,"MIT");
  assert.equal(pkg.private,undefined);
  assert.deepEqual(pkg.publishConfig,{access:"public",tag:"latest",registry:"https://registry.npmjs.org/"});
  assert.deepEqual(Object.keys(pkg.scripts??{}),[],"No lifecycle scripts in web distribution");
  for(const field of ["dependencies","peerDependencies","optionalDependencies"]){
    for(const [name,version] of Object.entries(pkg[field]??{})){
      if(!name.startsWith("@rivunex/"))continue;
      assert.ok(seen.has(name)&&webNames.includes(name),"Missing or out-of-order dependency "+name);
      assert.equal(version,webVersion);
    }
  }
}

export async function verifyWeb(dir){
  const report=JSON.parse(await readFile(join(dir,"release-plan.json"),"utf8"));
  assert.equal(report.version,1);
  assert.equal(report.mode,"web-core-candidate");
  assert.equal(report.publicationAuthorized,false);
  assert.equal(report.proposedVersion,webVersion);
  assert.equal(report.packages.length,webNames.length);
  const seen=new Set();
  for(const item of report.packages){
    assert.ok(webNames.includes(item.name));
    assert.equal(item.filename,"rivunex-"+item.name.slice(9)+"-"+webVersion+".tgz");
    const file=join(dir,item.filename);
    const bytes=await readFile(file);
    assert.equal(createHash("sha256").update(bytes).digest("hex"),item.sha256);
    assert.equal("sha512-"+createHash("sha512").update(bytes).digest("base64"),item.integrity);
    const get=path=>execFileSync("tar",["-xOf",file,"package/"+path],{encoding:"utf8"});
    const manifest=JSON.parse(get("package.json"));
    checkWebManifest(manifest,item.name,seen);
    const readme=get("README.md");
    checkPackageMetadata(manifest,readme,{allowLegacy:true});
    assert.equal(manifest.funding.url,"https://github.com/sponsors/akhi-ninja");
    assert.match(readme,/myc-platinum\.svg/);
    seen.add(item.name);
  }
  assert.deepEqual((await readdir(dir)).sort(),["release-plan.json",...report.packages.map(p=>p.filename)].sort());
  return report;
}
