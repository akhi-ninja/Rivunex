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
