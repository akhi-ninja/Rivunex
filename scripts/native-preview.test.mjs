import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";

const script=fileURLToPath(new URL("./native-preview.mjs",import.meta.url));
const filename="rivunex-native-1.0.0-preview.1.tgz";
async function workspace(t){
  const path=await mkdtemp(join(tmpdir(),"rivunex-native-pack-test-"));
  t.after(()=>rm(path,{recursive:true,force:true}));
  return path;
}

test("private native preview is reproducible and contains only reviewed modules",async t=>{
  const temp=await workspace(t),a=join(temp,"first build"),b=join(temp,"second");
  await mkdir(a);
  const build=path=>JSON.parse(execFileSync(process.execPath,[script,path],{cwd:temp,encoding:"utf8"}));
  const first=build(a);
  assert.deepEqual(build(b),first);
  assert.deepEqual(await readdir(a),[filename]);
  const archive=join(a,filename),bytes=await readFile(archive);
  assert.deepEqual(bytes,await readFile(join(b,filename)));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),first.sha256);
  const tar=(...args)=>execFileSync("tar",args,{encoding:"utf8"});
  const manifest=JSON.parse(tar("-xOf",archive,"package/package.json"));
  assert.equal(manifest.name,"@rivunex/native");
  assert.equal(manifest.version,"1.0.0-preview.1");
  assert.equal(manifest.private,true);
  assert.equal(manifest.scripts,undefined);
  assert.equal(manifest.publishConfig,undefined);
  assert.deepEqual(manifest.dependencies,{"@rivunex/core":"1.0.0"});
  assert.deepEqual(Object.keys(manifest.exports).sort(),[".","./application","./device","./navigation","./offline","./ui"]);
  const entries=Object.values(manifest.exports).flatMap(entry=>[entry.import,entry.types]).map(p=>p.slice(2));
  const expected=[...entries,"dist/internal-ui.js","dist/internal-ui.d.ts","LICENSE","package.json","README.md"];
  assert.deepEqual(tar("-tzf",archive).trim().split("\n").sort(),expected.map(p=>"package/"+p).sort());
  for(const suffix of [".js",".d.ts"]){
    const bundled=tar("-xOf",archive,"package/dist/internal-ui"+suffix);
    assert.equal(bundled,await readFile(new URL("../packages/ui/dist/index"+suffix,import.meta.url),"utf8"));
    const ui=tar("-xOf",archive,"package/dist/ui"+suffix);
    assert.match(ui,/from "\.\/internal-ui\.js"/);
    assert.doesNotMatch(ui,/@rivunex\/ui/);
  }
});

test("reject nonempty destinations without touching their contents",async t=>{
  const temp=await workspace(t),artifact=join(temp,filename);
  await writeFile(artifact,"existing archive");
  const result=spawnSync(process.execPath,[script,temp],{encoding:"utf8"});
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/empty output directory/);
  assert.equal(await readFile(artifact,"utf8"),"existing archive");
  assert.deepEqual(await readdir(temp),[filename]);
});
