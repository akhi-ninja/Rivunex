import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {readFileSync,rmSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const cli=(...args)=>execFileSync(process.execPath,["tools/native.mjs",...args],{
  cwd:root,timeout:60000,encoding:"utf8",stdio:"pipe",
  env:Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith("RIVUNEX_")))
});
test("creates isolated hosts, refuses replacement and produces identical app resources",t=>{
  const name="test-"+randomUUID().slice(0,10);
  const folder=join(root,"examples","native-"+name);
  const read=file=>readFileSync(join(folder,file),"utf8");
  assert.throws(()=>cli("init","../escape","dev.test.mobile"),/project name/);
  assert.throws(()=>cli("init",name,"dev.rivunex.pilot"),/new three-part/);
  cli("init",name,"dev.test.mobile");
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  assert.throws(()=>cli("init",name,"dev.test.other"),/EEXIST/);
  assert.match(read("native/android/app/build.gradle.kts"),/applicationId = "dev.test.mobile"/);
  assert.match(read("native/ios/Pilot/HeyOven.xcodeproj/project.pbxproj"),/PRODUCT_BUNDLE_IDENTIFIER = dev.test.mobile;/);
  assert.ok(read("native/ios/Sources/RivunexIOS/BackgroundSync.swift").includes("BGTaskScheduler"));
  assert.ok(read("native/android/host/src/main/java/dev/rivunex/android/OfflineSyncJob.kt").includes("JobScheduler"));
  assert.ok(!readdirSync(join(folder,"native/android")).includes("local.properties"));
  cli("bundle",name);
  const script=read("native/android/app/src/main/assets/heyoven.js");
  assert.equal(script,read("native/ios/Tests/RivunexIOSTests/Fixtures/heyoven.js"));
  assert.match(script,/dev-test-mobile:\/\/recipe/);
  assert.throws(()=>cli("release","android",name),/Missing RIVUNEX_KEYSTORE/);
  assert.throws(()=>cli("release","ios",name),/Missing RIVUNEX_TEAM/);
});
