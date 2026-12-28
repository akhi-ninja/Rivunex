import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {releaseFor,reviewedCandidate,stagingMode} from "./publish-web.mjs";

const checks=["ci","security","browser","native","comparative"];
const repo="akhi-ninja/Rivunex";

// Only the fixed standalone AI and UX releases may explicitly defer an
// unassigned iOS runner. Android and every other check must still pass.
function unassignedIOS(latest,read,sha){
  if(!Number.isSafeInteger(latest.id)||latest.id<1||latest.path!==".github/workflows/native.yml")return false;
  const {total_count,jobs}=read("actions/runs/"+latest.id+"/jobs?filter=latest&per_page=100");
  if(total_count!==2||!Array.isArray(jobs)||jobs.length!==2||
    jobs.some(j=>j?.head_sha!==sha||j.run_id!==latest.id))return false;
  const android=jobs.find(j=>j.name==="Android emulator"),ios=jobs.find(j=>j.name==="iOS simulator");
  if(android?.status!=="completed"||android.conclusion!=="success"||
    !ios||ios.runner_id!==null||ios.runner_name!==null||
    !Array.isArray(ios.steps)||ios.steps.length!==0||
    !Array.isArray(ios.labels)||ios.labels.length!==1||ios.labels[0]!=="macos-15")return false;
  return (ios.status==="queued"&&ios.conclusion===null)||
    (ios.status==="completed"&&ios.conclusion==="cancelled");
}

// No registry credential is available during candidate selection.
export function checkCandidate(env,read,release=releaseFor()){
  const {CANDIDATE_RUN:run,CANDIDATE_SHA:sha,PLAN_SHA256:digest}=env;
  assert.ok(env.GITHUB_REPOSITORY===repo&&env.GITHUB_EVENT_NAME==="workflow_dispatch"&&
    env.GITHUB_REF==="refs/heads/main","Select the Rivunex main branch for a manual dispatch");
  assert.match(run,/^[1-9][0-9]*$/,"Use the numeric main CI run ID");
  assert.match(sha,/^[a-f0-9]{40}$/,"Use the full reviewed commit SHA");
  assert.match(digest,/^[a-f0-9]{64}$/,"Use the SHA-256 of release-plan.json");
  const verify=env.APPROVAL==="verify "+release.label;
  const ci=read("actions/runs/"+run);
  assert.ok(ci.head_sha===sha&&ci.head_branch==="main"&&ci.event==="push"&&
    ci.path===".github/workflows/ci.yml"&&ci.conclusion==="success",
    "The reviewed run must be a successful main CI push for this commit");
  let iosDeferred=false;
  // Verification remains possible after main advances. Only staging needs a live release freeze.
  if(!verify){
    stagingMode(env,release);
    assert.equal(read("commits/main").sha,sha,"Main has moved. Review the new candidate");
    for(const file of checks){
      const {workflow_runs:[latest]}=read("actions/workflows/"+file+".yml/runs?branch=main&event=push&head_sha="+sha+"&per_page=1");
      const exact=latest?.head_sha===sha&&latest.head_branch==="main"&&latest.event==="push";
      assert.ok(exact,file+".yml must pass on this exact main push");
      if(latest.conclusion!=="success"){
        const allowed=file==="native"&&(release===releaseFor("--ai")||release===releaseFor("--ux"))&&env.ALLOW_UNASSIGNED_IOS==="true"&&
          unassignedIOS(latest,read,sha);
        assert.ok(allowed,file+".yml must pass on this exact main push");
        iosDeferred=true;
      }
      if(file==="ci")assert.equal(String(latest.id),run,"Use the latest successful CI run for this main push");
    }
  }
  const {artifacts}=read("actions/runs/"+run+"/artifacts?per_page=100");
  assert.equal(artifacts.filter(a=>a.name===release.artifact&&a.expired===false).length,1,
    "Expected one unexpired "+release.artifact+" artifact from the reviewed CI run");
  return {iosDeferred};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const dir=resolve(process.argv[2]);
  const release=releaseFor(process.argv[3]);
  const gh=(...args)=>execFileSync("gh",args,{encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024});
  const {iosDeferred}=checkCandidate(process.env,path=>JSON.parse(gh("api","repos/"+repo+"/"+path)),release);
  gh("run","download",process.env.CANDIDATE_RUN,"--repo",repo,"--name",release.artifact,"--dir",dir);
  await reviewedCandidate(dir,process.env.PLAN_SHA256,release);
  console.log("Verified the release plan and archives for "+release.label);
  if(iosDeferred)console.warn("::warning::Owner approved deferring the unassigned iOS simulator for standalone "+release.label+" only. Android and all other main checks passed; no iOS test result is claimed.");
}
