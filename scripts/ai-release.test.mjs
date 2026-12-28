import assert from "node:assert/strict";
import {test} from "node:test";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {aiName,aiVersion,aiPredecessorIntegrity,aiFile,checkAIManifest,verifyAI,hasPlatinumBanner} from "./ai-release.mjs";
import {checkCandidate} from "./prepare-web.mjs";
import {npmStaging,releaseFor,reviewedCandidate,stagingMode,submit} from "./publish-web.mjs";
import {inspectAIPackage} from "./web-registry.mjs";

const ai=releaseFor("--ai");
const sha="a".repeat(40);
const env={GITHUB_REPOSITORY:"akhi-ninja/Rivunex",GITHUB_ACTOR:"akhi-ninja",GITHUB_RUN_ATTEMPT:"1",
  GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_SHA:sha,
  GITHUB_WORKFLOW_REF:"akhi-ninja/Rivunex/.github/workflows/publish-ai.yml@refs/heads/main",
  CANDIDATE_SHA:sha,CANDIDATE_RUN:"123",APPROVAL:"stage ai 1.2.0",PLAN_SHA256:"f".repeat(64)};
const run={id:123,head_sha:sha,head_branch:"main",path:".github/workflows/ci.yml",event:"push",conclusion:"success"};
const item={name:aiName,filename:aiFile,integrity:"sha512-example"};
const id="12345678-abcd-1234-abcd-123456789012",shasum="1".repeat(40);

test("the complete sponsor banner must link to the official destination",async()=>{
  const source=await readFile(new URL("../README.md",import.meta.url),"utf8");
  assert.equal(hasPlatinumBanner(source),true);
  const changed=source.replace(")](https://myc.dev/)",")](https://example.org/https://myc.dev/)");
  assert.equal(hasPlatinumBanner(changed),false);
});

test("stage only the AI artifact after the five exact main checks and owner dispatch",()=>{
  function read(path){
    if(path==="actions/runs/123")return run;
    if(path==="commits/main")return {sha};
    if(path.includes("artifacts"))return {artifacts:[{name:"rivunex-ai-candidate",expired:false}]};
    return {workflow_runs:[run]};
  }
  checkCandidate(env,read,ai);
  assert.equal(stagingMode({...env,APPROVAL:"resume staging ai 1.2.0"},ai),"resume");
  assert.throws(()=>releaseFor("--alpha"));
  assert.throws(()=>checkCandidate(env,read));
  for(const key of Object.keys(env))assert.throws(()=>checkCandidate({...env,[key]:""},read,ai));
  for(const APPROVAL of ["stage ai 1.1.0","stage web 1.0.0","publish ai 1.2.0","verify ai 1.2.0"]){
    assert.throws(()=>stagingMode({...env,APPROVAL},ai));
  }
  assert.throws(()=>checkCandidate(env,p=>p.includes("artifacts")?
    {artifacts:[{name:"rivunex-web-core-candidate",expired:false}]}:read(p),ai));
  for(const wf of ["ci","security","browser","comparative","native"]){
    assert.throws(()=>checkCandidate(env,p=>p.includes("/"+wf+".yml")?{workflow_runs:[]}:read(p),ai));
  }
  checkCandidate({...env,APPROVAL:"verify ai 1.2.0",GITHUB_SHA:"b".repeat(40)},p=>{
    assert.ok(p.startsWith("actions/runs/123"));return read(p);
  },ai);
});

test("AI owner may defer only a never-started unassigned iOS job on the exact native push",()=>{
  const native={...run,id:456,path:".github/workflows/native.yml",status:"queued",conclusion:null};
  const android={name:"Android emulator",head_sha:sha,run_id:456,status:"completed",conclusion:"success"};
  const ios={name:"iOS simulator",head_sha:sha,run_id:456,status:"queued",conclusion:null,
    runner_id:null,runner_name:null,labels:["macos-15"],steps:[]};
  const optIn={...env,ALLOW_UNASSIGNED_IOS:"true"};
  const read=(latest=native,jobs=[android,ios],total_count=jobs.length)=>(path)=>{
    if(path==="actions/runs/123")return run;
    if(path==="commits/main")return {sha};
    if(path.includes("artifacts"))return {artifacts:[{name:"rivunex-ai-candidate",expired:false}]};
    if(path.includes("/native.yml/"))return {workflow_runs:[latest]};
    if(path==="actions/runs/456/jobs?filter=latest&per_page=100")return {total_count,jobs};
    return {workflow_runs:[run]};
  };
  for(const approval of [env,{...env,ALLOW_UNASSIGNED_IOS:"false"},{...env,ALLOW_UNASSIGNED_IOS:"TRUE"}]){
    assert.throws(()=>checkCandidate(approval,read(),ai),/native.yml must pass/);
  }
  assert.deepEqual(checkCandidate(optIn,read(),ai),{iosDeferred:true});
  assert.deepEqual(checkCandidate(optIn,read({...native,status:"completed",conclusion:"failure"},
    [android,{...ios,status:"completed",conclusion:"cancelled"}]),ai),{iosDeferred:true});
  assert.deepEqual(checkCandidate(env,read({...native,status:"completed",conclusion:"success"}),ai),{iosDeferred:false});
  for(const [latest,jobs] of [
    [{...native,head_sha:"b".repeat(40)},[android,ios]],
    [{...native,event:"pull_request"},[android,ios]],
    [{...native,head_branch:"other"},[android,ios]],
    [{...native,path:".github/workflows/other.yml"},[android,ios]],
    [native,[android,{...ios,status:"completed",conclusion:"failure"}]],
    [native,[android,{...ios,status:"in_progress"}]],
    [native,[android,{...ios,runner_id:42}]],
    [native,[android,{...ios,runner_name:"runner"}]],
    [native,[android,{...ios,steps:[{name:"Set up job"}]}]],
    [native,[android,{...ios,steps:null}]],
    [native,[android,{...ios,labels:["macos-26"]}]],
    [native,[android,{...ios,head_sha:"b".repeat(40)}]],
    [native,[android,{...ios,run_id:999}]],
    [native,[{...android,conclusion:"failure"},ios]],
    [native,[android]],
    [native,[android,ios,{name:"Extra job",head_sha:sha,run_id:456}]],
  ])assert.throws(()=>checkCandidate(optIn,read(latest,jobs),ai),/native.yml must pass/);
  assert.throws(()=>checkCandidate(optIn,read(native,[android,ios],3),ai),/native.yml must pass/);
  for(const wf of ["ci","security","browser","comparative"]){
    const api=read();
    assert.throws(()=>checkCandidate(optIn,p=>p.includes("/"+wf+".yml")?{workflow_runs:[]}:api(p),ai),/must pass/);
  }
  assert.throws(()=>checkCandidate({...optIn,GITHUB_ACTOR:"contributor"},read(),ai),/owner dispatch/);
  assert.throws(()=>checkCandidate(optIn,p=>p==="commits/main"?{sha:"b".repeat(40)}:read()(p),ai),/Main has moved/);
});

test("AI candidate contains exactly the checked package and detects archive or plan substitution",async t=>{
  const root=await mkdtemp(join(tmpdir(),"ai-test-")),dir=join(root,"release");
  t.after(()=>rm(root,{recursive:true,force:true}));
  execFileSync(process.execPath,["scripts/package-plan.mjs","--ai-candidate",dir]);
  const plan=await readFile(join(dir,"release-plan.json"));
  const digest=createHash("sha256").update(plan).digest("hex");
  const report=await reviewedCandidate(dir,digest,ai);
  assert.deepEqual(report.packages.map(p=>p.name),["@rivunex/ai"]);
  await assert.rejects(reviewedCandidate(dir,"0".repeat(64),ai),/digest/);
  await assert.rejects(reviewedCandidate(dir,digest,releaseFor()));
  const archive=join(dir,aiFile);
  const manifest=JSON.parse(execFileSync("tar",["-xOf",archive,"package/package.json"]));
  const readme=execFileSync("tar",["-xOf",archive,"package/README.md"],{encoding:"utf8"});
  assert.equal(manifest.homepage,"https://rivunex.vercel.app/");
  assert.deepEqual(manifest.author,{name:"Akhil Gopinath",url:"https://github.com/akhi-ninja"});
  assert.ok(readme.includes("Rivunex was created by [Akhil Gopinath](https://rivunex.vercel.app/about/)."));
  assert.throws(()=>checkAIManifest(manifest,readme.replaceAll("Akhil Gopinath","Unknown")),/creator credit/);
  assert.throws(()=>checkAIManifest({...manifest,author:undefined}));
  assert.throws(()=>checkAIManifest({...manifest,homepage:"https://example.org/"}));
  for(const change of [{name:"@rivunex/native"},{private:true},{scripts:{prepare:"no"}},
    {dependencies:{"@rivunex/core":"1.1.0"}},{publishConfig:{tag:"alpha"}},{version:"0.0.1"},{exports:{}}]){
    assert.throws(()=>checkAIManifest({...manifest,...change}));
  }
  await writeFile(join(dir,"release-plan.json"),JSON.stringify({...report,packages:[item,item]}));
  await assert.rejects(verifyAI(dir));
  await writeFile(join(dir,"release-plan.json"),plan);
  await writeFile(archive,"other bytes");
  await assert.rejects(verifyAI(dir));
});

test("AI registry status checks name, version, latest tag and integrity, and allows only the verified predecessor",async()=>{
  const inspect=(versions,latest)=>inspectAIPackage(item,async(url,options)=>{
    assert.equal(url,"https://registry.npmjs.org/@rivunex%2fai");
    assert.equal(options.redirect,"error");
    return Response.json({name:aiName,versions,"dist-tags":{latest}});
  });
  const pkg={name:aiName,version:aiVersion,dist:{integrity:item.integrity}};
  assert.equal(await inspect({[aiVersion]:pkg},aiVersion),"matching");
  assert.equal(await inspect({[aiVersion]:pkg},"other"),"check-latest");
  assert.equal(await inspect({[aiVersion]:{...pkg,dist:{integrity:"wrong"}}},aiVersion),"conflict");
  const previous={name:aiName,version:"1.1.0",dist:{integrity:aiPredecessorIntegrity}};
  assert.equal(await inspect({"1.1.0":previous},"1.1.0"),"version-absent");
  assert.equal(await inspect({"1.1.0":{...previous,dist:{}}},"1.1.0"),"unknown");
  assert.equal(await inspect({"0.0.0-stage":{}}),"review-latest");
  assert.equal(await inspect({"0.1.0":{}},"0.1.0"),"review-latest");
  assert.equal(await inspectAIPackage(item,async()=>new Response(null,{status:404})),"review-latest");
  assert.equal(await inspect({"2.0.0":{}},"2.0.0"),"review-latest");
  await assert.rejects(inspectAIPackage({...item,name:"@rivunex/core"}));
});

test("a single npm stage submission uses provenance and resume verifies the existing entry",async()=>{
  const staged=[],calls=[];
  const client=npmStaging("/candidate",args=>{
    calls.push(args);
    const receipt={...item,version:aiVersion,shasum,stageId:id};
    if(args[1]==="list")return JSON.stringify(staged);
    if(args[1]==="publish")staged.push({packageName:aiName,id,version:aiVersion,tag:"latest",shasum});
    return JSON.stringify({[aiName]:receipt});
  },ai);
  const ops={...client,mode:"stage",inspect:()=>"version-absent",record:()=>{}};
  for(const packages of [[],[item,item],[{...item,name:"@rivunex/core"}]])await assert.rejects(submit(packages,ops,ai));
  assert.deepEqual(calls,[]);
  await submit([item],ops,ai);
  await assert.rejects(submit([item],ops,ai));
  await submit([item],{...ops,mode:"resume",inspect:()=>"version-absent"},ai);
  assert.deepEqual(calls.filter(args=>args[1]!=="list"),[
    ["stage","publish","/candidate/"+aiFile,"--access=public","--tag=latest","--ignore-scripts","--provenance","--fetch-retries=0","--json"],
    ["stage","download",id,"--json"]
  ]);
  staged[0].tag="alpha";
  await assert.rejects(submit([item],{...ops,mode:"resume"},ai));
});

test("AI workflow is manual and its registry check cannot stage or access secrets",async()=>{
  const yaml=await readFile(new URL("../.github/workflows/publish-ai.yml",import.meta.url),"utf8");
  const [stage,verify]=yaml.split("  verify-public:");
  assert.match(stage,/default: verify ai 1\.2\.0/);
  assert.match(stage,/allow_unassigned_ios:[\s\S]*?default: false/);
  assert.match(stage,/ALLOW_UNASSIGNED_IOS: \$\{\{ inputs\.allow_unassigned_ios \}\}/);
  assert.match(stage,/environment: npm-release/);
  assert.match(stage,/group: rivunex-npm-alpha/);
  assert.match(stage,/secrets\.NPM_STAGE_TOKEN/);
  assert.match(stage,/--stage --ai/);
  assert.doesNotMatch(stage,/npm ci|NPM_TOKEN|npm publish/);
  assert.doesNotMatch(verify,/secrets\.|id-token:|environment:|--stage/);
  assert.match(verify,/--require-published --ai/);
  assert.match(verify,/--from-registry/);
});
