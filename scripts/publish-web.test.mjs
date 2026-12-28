import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {npmStaging,stagingMode,submit,reviewedWeb} from "./publish-web.mjs";
import {checkCandidate} from "./prepare-web.mjs";
import {webNames,webVersion} from "./web-core.mjs";

const sha="a".repeat(40);
const approved={GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_REF:"refs/heads/main",
  GITHUB_REPOSITORY:"akhi-ninja/Rivunex",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR:"akhi-ninja",
  GITHUB_SHA:sha,CANDIDATE_SHA:sha,CANDIDATE_RUN:"123",PLAN_SHA256:"b".repeat(64),
  APPROVAL:"stage web 1.0.0"};
const run={id:123,head_sha:sha,event:"push",head_branch:"main",conclusion:"success",path:".github/workflows/ci.yml"};
const artifact={name:"rivunex-web-core-candidate",expired:false};
function api(path){
  if(path==="commits/main")return {sha};
  if(path==="actions/runs/123")return run;
  if(path==="actions/runs/123/artifacts?per_page=100")return {artifacts:[artifact]};
  assert.ok(path.startsWith("actions/workflows/")&&path.endsWith("?branch=main&event=push&head_sha="+sha+"&per_page=1"));
  return {workflow_runs:[run]};
}

test("a fresh owner dispatch on main can stage or reconcile, never publish directly",()=>{
  assert.equal(stagingMode(approved),"stage");
  assert.equal(stagingMode({...approved,APPROVAL:"resume staging web 1.0.0"}),"resume");
  for(const key of Object.keys(approved))assert.throws(()=>checkCandidate({...approved,[key]:""},api));
  for(const change of [{GITHUB_RUN_ATTEMPT:"2"},{GITHUB_ACTOR:"contributor"},{GITHUB_REF:"refs/heads/test"},
    {GITHUB_SHA:"b".repeat(40)},{GITHUB_EVENT_NAME:"push"},{APPROVAL:"publish web 1.0.0"},
    {APPROVAL:"resume web 1.0.0"},{APPROVAL:"verify web 1.0.0"}]){
    assert.throws(()=>stagingMode({...approved,...change}));
  }
});

test("all five successful main pushes and one exact CI artifact are mandatory for staging",()=>{
  checkCandidate(approved,api);
  for(const name of ["ci","security","browser","native","comparative"]){
    for(const row of [null,{...run,conclusion:"failure"},{...run,head_sha:"d".repeat(40)},
      {...run,event:"pull_request"},{...run,head_branch:"other"}]){
      assert.throws(()=>checkCandidate(approved,p=>p.includes("/"+name+".yml")?{workflow_runs:[row]}:api(p)),/must pass/);
    }
  }
  assert.throws(()=>checkCandidate({...approved,ALLOW_UNASSIGNED_IOS:"true"},p=>p.includes("/native.yml")?
    {workflow_runs:[{...run,status:"queued",conclusion:null}]}:api(p)),/native.yml must pass/);
  assert.throws(()=>checkCandidate(approved,p=>p.includes("/ci.yml")?{workflow_runs:[{...run,id:456}]}:api(p)),/latest successful CI/);
  assert.throws(()=>checkCandidate(approved,p=>p==="commits/main"?{sha:"f".repeat(40)}:api(p)),/Main has moved/);
  for(const items of [[],[artifact,artifact],[{...artifact,expired:true}],[{...artifact,name:"rivunex-alpha-candidate"}]]){
    assert.throws(()=>checkCandidate(approved,p=>p.includes("artifacts")?{artifacts:items}:api(p)),/unexpired/);
  }
});

test("post-approval verification stays bound to the original run if main advances",()=>{
  const verify={...approved,APPROVAL:"verify web 1.0.0",GITHUB_SHA:"b".repeat(40)};
  checkCandidate(verify,p=>{assert.ok(p.startsWith("actions/runs/123"));return api(p);});
  for(const change of [{event:"pull_request"},{path:".github/workflows/publish-alpha.yml"},
    {head_sha:"c".repeat(40)},{conclusion:"failure"},{head_branch:"topic"}]){
    assert.throws(()=>checkCandidate(verify,()=>({...run,...change})),/successful main CI/);
  }
});

test("reject a substituted plan before reading any packages",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"web-plan-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(join(dir,"release-plan.json"),"{}");
  await assert.rejects(reviewedWeb(dir,"0".repeat(64)),/digest mismatch/);
});

const items=webNames.map(name=>({name,filename:name.slice(9)+".tgz",integrity:"sha512-fixture"}));
const id="12345678-abcd-1234-abcd-123456789012",shasum="a".repeat(40);
const entry=item=>({packageName:item.name,version:webVersion,tag:"latest",id,shasum});
function registry(){
  const state=new Map(),staged=[],sent=[],rows=[];
  return {state,staged,sent,rows,mode:"stage",inspect:item=>state.get(item)??"not-visible",
    list:()=>staged,download:()=>shasum,record:(...args)=>rows.push(args),
    stage(item){sent.push(item);staged.push(entry(item));return shasum;}};
}

test("stage exactly ten in order without waiting for public availability",async()=>{
  const r=registry();
  r.state.set(items[0],"version-absent");
  await submit(items,r);
  assert.deepEqual(r.sent,items);
  assert.equal(r.rows.length,10);
  await assert.rejects(submit(items.slice(1),registry()),/ten web/);
  await assert.rejects(submit([...items].reverse(),registry()),/ten web/);
});

test("stop before any write on late public conflicts or private pending entries",async()=>{
  for(const status of ["matching","conflict","check-staging","unknown","review-latest","check-latest"]){
    const r=registry();
    r.state.set(items.at(-1),status);
    await assert.rejects(submit(items,r),/blocked/);
    assert.deepEqual(r.sent,[]);
  }
  const r=registry();
  r.staged.push(entry(items.at(-1)));
  await assert.rejects(submit(items,r),/blocked/);
  assert.deepEqual(r.sent,[]);
});

test("an interrupted run can resume after matching staged and public archives",async()=>{
  const r=registry();
  await assert.rejects(submit(items,{...r,stage(item){
    if(item===items[2])throw Error("timeout");
    return r.stage(item);
  }}),/timeout/);
  assert.deepEqual(r.sent,items.slice(0,2));
  r.state.set(items[0],"matching");
  r.staged.shift();
  r.state.set(items[1],"check-staging");
  await submit(items,{...r,mode:"resume"});
  assert.deepEqual(r.sent,items);
  assert.deepEqual(r.rows.slice(2,4).map(row=>row[1]),["Already public","Previously staged"]);
});

test("resume fails closed on ambiguous or mismatched submissions",async()=>{
  const last=entry(items.at(-1));
  for(const entries of [[last,last],[{...last,tag:"alpha"}],[{...last,version:"0.1.0"}],[{...last,shasum:"bad"}]]){
    const r=registry();
    await assert.rejects(submit(items,{...r,mode:"resume",list:()=>entries}));
    assert.deepEqual(r.sent,[]);
  }
  const r=registry();
  r.state.set(items[9],"check-staging");
  await assert.rejects(submit(items,{...r,mode:"resume"}),/blocked/);
  assert.deepEqual(r.sent,[]);
});

test("recheck both public versions and pending stages immediately before sending",async()=>{
  for(const change of [r=>r.state.set(items[1],"matching"),r=>r.staged.push(entry(items[1]))]){
    const r=registry();
    await assert.rejects(submit(items,{...r,stage(item){change(r);return r.stage(item);}}),/changed/);
    assert.deepEqual(r.sent,[items[0]]);
  }
});

test("only npm stage commands can submit packages, with provenance and matching receipts",()=>{
  const item=items[0],calls=[];
  const receipt={name:item.name,version:webVersion,integrity:item.integrity,stageId:id,shasum};
  const client=npmStaging("/candidate",args=>{
    calls.push(args);
    return JSON.stringify(args[1]==="list"?[]:{[item.name]:receipt});
  });
  assert.deepEqual(client.list(),[]);
  assert.equal(client.stage(item),shasum);
  assert.equal(client.download(item,id),shasum);
  assert.deepEqual(calls,[["stage","list","--json"],
    ["stage","publish","/candidate/"+item.filename,"--access=public","--tag=latest","--ignore-scripts","--provenance","--fetch-retries=0","--json"],
    ["stage","download",id,"--json"]]);
  for(const change of [{stageId:undefined},{version:"0.1.0"},{integrity:"wrong"},{shasum:"bad"},{name:"@other/pkg"}]){
    const bad=npmStaging("/candidate",()=>JSON.stringify({[item.name]:{...receipt,...change}}));
    assert.throws(()=>bad.stage(item));
    if(change.integrity)assert.throws(()=>bad.download(item,id));
  }
  assert.throws(()=>client.download(item,"--help"));
  assert.throws(()=>npmStaging("/candidate",()=>"{}").list());
});

test("the public verification job has no npm secret, environment, staging step or signing permission",async()=>{
  const yaml=await readFile(new URL("../.github/workflows/publish-web.yml",import.meta.url),"utf8");
  const [stage,verify]=yaml.split("  verify-public:");
  assert.match(stage,/default: verify web 1\.0\.0/);
  assert.match(stage,/environment: npm-release/);
  assert.match(stage,/--stage/);
  assert.match(stage,/secrets\.NPM_STAGE_TOKEN/);
  assert.doesNotMatch(stage,/secrets\.NPM_TOKEN/);
  const alpha=await readFile(new URL("../.github/workflows/publish-alpha.yml",import.meta.url),"utf8");
  assert.doesNotMatch(alpha,/secrets\.NPM_STAGE_TOKEN/);
  assert.match(verify,/--require-published/);
  assert.match(verify,/--from-registry/);
  assert.doesNotMatch(verify,/secrets\.|environment:|id-token|--stage|needs: stage/);
  assert.doesNotMatch(yaml,/--publish|npm (?:publish|stage approve)/);
});
