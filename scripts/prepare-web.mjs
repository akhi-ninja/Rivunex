import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {reviewedWeb,stagingMode} from "./publish-web.mjs";
import {webVersion} from "./web-core.mjs";

const checks=["ci","security","browser","native","comparative"];
const artifact="rivunex-web-core-candidate";
const repo="akhi-ninja/Rivunex";

// No registry credential is available during candidate selection.
export function checkCandidate(env,read){
  const {CANDIDATE_RUN:run,CANDIDATE_SHA:sha,PLAN_SHA256:digest}=env;
  assert.ok(env.GITHUB_REPOSITORY===repo&&env.GITHUB_EVENT_NAME==="workflow_dispatch"&&
    env.GITHUB_REF==="refs/heads/main","Select the Rivunex main branch for a manual dispatch");
  assert.match(run,/^[1-9][0-9]*$/,"Use the numeric main CI run ID");
  assert.match(sha,/^[a-f0-9]{40}$/,"Use the full reviewed commit SHA");
  assert.match(digest,/^[a-f0-9]{64}$/,"Use the SHA-256 of release-plan.json");
  const verify=env.APPROVAL==="verify web "+webVersion;
  const ci=read("actions/runs/"+run);
  assert.ok(ci.head_sha===sha&&ci.head_branch==="main"&&ci.event==="push"&&
    ci.path===".github/workflows/ci.yml"&&ci.conclusion==="success",
    "The reviewed run must be a successful main CI push for this commit");
  // Verification remains possible after main advances. Only staging needs a live release freeze.
  if(!verify){
    stagingMode(env);
    assert.equal(read("commits/main").sha,sha,"Main has moved. Review the new candidate");
    for(const file of checks){
      const {workflow_runs:[latest]}=read("actions/workflows/"+file+".yml/runs?branch=main&event=push&head_sha="+sha+"&per_page=1");
      assert.ok(latest?.head_sha===sha&&latest.head_branch==="main"&&latest.event==="push"&&latest.conclusion==="success",
        file+".yml must pass on this exact main push");
      if(file==="ci")assert.equal(String(latest.id),run,"Use the latest successful CI run for this main push");
    }
  }
  const {artifacts}=read("actions/runs/"+run+"/artifacts?per_page=100");
  assert.equal(artifacts.filter(a=>a.name===artifact&&a.expired===false).length,1,
    "Expected one unexpired web core artifact from the reviewed CI run");
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const dir=resolve(process.argv[2]);
  const gh=(...args)=>execFileSync("gh",args,{encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024});
  checkCandidate(process.env,path=>JSON.parse(gh("api","repos/"+repo+"/"+path)));
  gh("run","download",process.env.CANDIDATE_RUN,"--repo",repo,"--name",artifact,"--dir",dir);
  await reviewedWeb(dir,process.env.PLAN_SHA256);
  console.log("Verified the web release plan and all ten archives");
}
