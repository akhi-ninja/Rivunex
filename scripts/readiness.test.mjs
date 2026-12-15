import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdir,mkdtemp,copyFile,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),"rivunex-readiness-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  for (const file of ["scripts/check-release-readiness.mjs","scripts/browser-lock.mjs",
    "tests/browser/tools/package.json","tests/browser/tools/package-lock.json","package-lock.json"]) {
    await mkdir(dirname(join(dir,file)),{recursive:true});
    await copyFile(new URL("../"+file,import.meta.url),join(dir,file));
  }
  await mkdir(join(dir,"packages/demo"),{recursive:true});
  await writeFile(join(dir,"packages/demo/package.json"),JSON.stringify({name:"demo",private:true}));
  await mkdir(join(dir,".github/workflows"),{recursive:true});
  return {
    workflow: source=>writeFile(join(dir,".github/workflows/fixture.yml"),source),
    async changeLock(mutate){
      const path=join(dir,"tests/browser/tools/package-lock.json");
      const lock=JSON.parse(await readFile(path,"utf8"));
      mutate(lock.packages);
      await writeFile(path,JSON.stringify(lock));
    },
    check(expected){
      const result=spawnSync(process.execPath,["scripts/check-release-readiness.mjs","--strict"],{cwd:dir,encoding:"utf8"});
      assert.equal(result.status,expected.length?1:0,result.stderr||result.stdout);
      assert.deepEqual(JSON.parse(result.stdout).findings.map(f=>f.rule),expected);
    }
  };
}

test("strict readiness accepts locked installs and pinned actions including subpaths",async t=>{
  const f=await fixture(t);
  await f.workflow('steps:\n  - uses: owner/repo/sub@'+"a".repeat(40)+' # v4\n  - run: npm ci --ignore-scripts');
  f.check([]);
});

test("strict readiness rejects mutable actions and unlocked installs",async t=>{
  const f=await fixture(t);
  for(const command of ["npm install","npm i","npm add"]){
    await f.workflow('steps:\n  - uses: "owner/repo@v4"\n  - run: '+command+' example');
    f.check(["immutable-action","locked-install"]);
  }
});

test("browser dependency source, integrity and manifest drift fail closed",async t=>{
  for(const change of [
    packages=>{packages["node_modules/playwright"].resolved="https://example.org/package.tgz";},
    packages=>{delete packages["node_modules/playwright-core"].integrity;},
    packages=>{packages["node_modules/axe-core"].version="0.0.0";},
    packages=>{packages[""].devDependencies.playwright="0.0.0";}
  ]){
    const f=await fixture(t);
    await f.changeLock(change);
    f.check(["browser-lockfile"]);
  }
});
