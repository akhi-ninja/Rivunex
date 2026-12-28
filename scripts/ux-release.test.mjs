import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {releaseFor,reviewedCandidate,stagingMode,submit} from "./publish-web.mjs";
import {checkCandidate} from "./prepare-web.mjs";
import {uxName,uxVersion,uxFile,inspectUXPackage} from "./ux-release.mjs";

const release=releaseFor("--ux"),sha="a".repeat(40);
const env={GITHUB_REPOSITORY:"akhi-ninja/Rivunex",GITHUB_ACTOR:"akhi-ninja",GITHUB_RUN_ATTEMPT:"1",
  GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_SHA:sha,
  GITHUB_WORKFLOW_REF:"akhi-ninja/Rivunex/.github/workflows/publish-ux.yml@refs/heads/main",CANDIDATE_SHA:sha,
  CANDIDATE_RUN:"123",APPROVAL:"stage ux 0.1.0",PLAN_SHA256:"f".repeat(64)};
const run={id:123,head_sha:sha,head_branch:"main",path:".github/workflows/ci.yml",event:"push",conclusion:"success"};
const read=p=>p==="commits/main"?{sha}:p==="actions/runs/123"?run:p.includes("artifacts")?{artifacts:[{name:"rivunex-ux-candidate",expired:false}]}:{workflow_runs:[run]};
test("UX staging is isolated, requires owner, exact workflow, exact SHA and all five checks",()=>{
  assert.equal(stagingMode(env,release),"stage");checkCandidate(env,read,release);
  assert.equal(stagingMode({...env,APPROVAL:"resume staging ux 0.1.0"},release),"resume");
  for(const change of [{APPROVAL:"stage ai 1.2.0"},{GITHUB_WORKFLOW_REF:"akhi-ninja/Rivunex/.github/workflows/publish-ai.yml@refs/heads/main"},{GITHUB_ACTOR:"other"},{GITHUB_SHA:"b".repeat(40)}])assert.throws(()=>stagingMode({...env,...change},release));
  for(const name of ["ci","security","browser","native","comparative"])assert.throws(()=>checkCandidate({...env,ALLOW_UNASSIGNED_IOS:"true"},p=>p.includes("/"+name+".yml")?{workflow_runs:[{...run,conclusion:null}]}:read(p),release));
});
test("UX 0.1.0 can explicitly defer only an unassigned never-started iOS job; Android and every other exact main check must pass",async()=>{
  const android={name:"Android emulator",head_sha:sha,run_id:456,status:"completed",conclusion:"success"};
  const ios={name:"iOS simulator",head_sha:sha,run_id:456,status:"queued",conclusion:null,runner_id:null,runner_name:null,labels:["macos-15"],steps:[]};
  const native={...run,id:456,path:".github/workflows/native.yml",status:"queued",conclusion:null};
  const api=(latest=native,jobs=[android,ios],count=jobs.length)=>p=>{
    if(p.includes("/native.yml/runs?"))return {workflow_runs:[latest]};
    if(p==="actions/runs/456/jobs?filter=latest&per_page=100")return {total_count:count,jobs};
    return read(p);
  };
  const optIn={...env,ALLOW_UNASSIGNED_IOS:"true"};
  for(const approval of [env,{...env,ALLOW_UNASSIGNED_IOS:"false"},{...env,ALLOW_UNASSIGNED_IOS:"TRUE"}])
    assert.throws(()=>checkCandidate(approval,api(),release),/native.yml must pass/);
  assert.deepEqual(checkCandidate(optIn,api(),release),{iosDeferred:true});
  assert.deepEqual(checkCandidate(optIn,api({...native,status:"completed",conclusion:"failure"},[android,{...ios,status:"completed",conclusion:"cancelled"}]),release),{iosDeferred:true});
  assert.deepEqual(checkCandidate(env,api({...native,status:"completed",conclusion:"success"}),release),{iosDeferred:false});
  for(const changed of [
    {...ios,status:"in_progress"},{...ios,status:"completed",conclusion:"failure"},{...ios,runner_id:42},
    {...ios,runner_name:"runner"},{...ios,steps:[{name:"Set up job"}]},{...ios,steps:null},
    {...ios,labels:["macos-26"]},{...ios,head_sha:"b".repeat(40)},{...ios,run_id:999}
  ])assert.throws(()=>checkCandidate(optIn,api(native,[android,changed]),release),/native.yml must pass/);
  for(const jobs of [[{...android,conclusion:"failure"},ios],[android],[android,ios,{...ios,name:"Other"}]])
    assert.throws(()=>checkCandidate(optIn,api(native,jobs),release),/native.yml must pass/);
  assert.throws(()=>checkCandidate(optIn,api(native,[android,ios],3),release),/native.yml must pass/);
  for(const latest of [{...native,head_sha:"b".repeat(40)},{...native,event:"pull_request"},{...native,path:".github/workflows/other.yml"}])
    assert.throws(()=>checkCandidate(optIn,api(latest),release),/native.yml must pass/);
  for(const name of ["ci","security","browser","comparative"])
    assert.throws(()=>checkCandidate(optIn,p=>p.includes("/"+name+".yml")?{workflow_runs:[]}:api()(p),release));
  assert.throws(()=>checkCandidate({...optIn,GITHUB_ACTOR:"contributor"},api(),release),/owner dispatch/);
  assert.throws(()=>checkCandidate(optIn,p=>p==="commits/main"?{sha:"f".repeat(40)}:api()(p),release),/Main has moved/);
  const workflow=await readFile(new URL("../.github/workflows/publish-ux.yml",import.meta.url),"utf8");
  assert.match(workflow,/allow_unassigned_ios:[\s\S]*?default: false/);
  assert.match(workflow,/ALLOW_UNASSIGNED_IOS: \$\{\{ inputs\.allow_unassigned_ios \}\}/);
});
test("candidate includes precisely one UX archive and rejects altered plans or bytes",async t=>{
  const root=await mkdtemp(join(tmpdir(),"ux-pack-")),dir=join(root,"candidate");t.after(()=>rm(root,{recursive:true,force:true}));
  execFileSync(process.execPath,["scripts/package-plan.mjs","--ux-candidate",dir]);
  const plan=await readFile(join(dir,"release-plan.json")),digest=createHash("sha256").update(plan).digest("hex");
  const {packages}=await reviewedCandidate(dir,digest,release);
  assert.deepEqual(packages.map(item=>item.name),[uxName]);
  await assert.rejects(reviewedCandidate(dir,"0".repeat(64),release));
  await assert.rejects(reviewedCandidate(dir,digest,releaseFor("--ai")));
  await writeFile(join(dir,uxFile),"tampered");
  await assert.rejects(reviewedCandidate(dir,digest,release));
});
test("first release refuses unexpected versions and checks exact public integrity",async()=>{
  const item={name:uxName,integrity:"sha512-example",filename:uxFile};
  const response=(versions,tags)=>async()=>Response.json({name:uxName,versions,"dist-tags":tags});
  assert.equal(await inspectUXPackage(item,async()=>new Response(null,{status:404})),"not-visible");
  assert.equal(await inspectUXPackage(item,response({"0.0.0-stage":{}},{})),"check-staging");
  assert.equal(await inspectUXPackage(item,response({"0.0.2":{}},{latest:"0.0.2"})),"review-latest");
  const pkg={name:uxName,version:uxVersion,dist:{integrity:item.integrity}};
  assert.equal(await inspectUXPackage(item,response({[uxVersion]:pkg},{latest:uxVersion})),"matching");
  assert.equal(await inspectUXPackage({...item,integrity:"different"},response({[uxVersion]:pkg},{latest:uxVersion})),"conflict");
  const sent=[];const ops={mode:"stage",inspect:async()=>"not-visible",list:async()=>[],stage:async i=>{sent.push(i.name);return "a".repeat(40);},record:()=>{}};
  await assert.rejects(submit([{...item,name:"@rivunex/ai"}],ops,release));
  await submit([item],ops,release);assert.deepEqual(sent,[uxName]);
});
