import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {appendFile, mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {name, version, filename, packCLI} from "./cli-release.mjs";
import {checkCandidate} from "./prepare-web.mjs";
import {checkWorkflow, cliRelease, inspectCLI} from "./publish-cli.mjs";
import {reviewedCandidate, stagingMode, submit} from "./publish-web.mjs";

test("only the standalone archive is public and its plan binds the exact bytes", async t => {
  const dir = await mkdtemp(join(tmpdir(), "cli-release-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const report = await packCLI(dir);
  const digest = createHash("sha256").update(await readFile(join(dir, "release-plan.json"))).digest("hex");
  assert.deepEqual(await reviewedCandidate(dir, digest, cliRelease), report);
  const source = JSON.parse(await readFile(new URL("../tools/create-rivunex/package.json", import.meta.url), "utf8"));
  assert.equal(source.private, true);
  const read = file => execFileSync("tar", ["-xOf", join(dir, filename), "package/" + file], {encoding:"utf8"});
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.private, undefined);
  assert.equal(pkg.publishConfig.access, "public");
  assert.deepEqual(pkg.bin, {"create-rivunex":"cli.mjs"});
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.scripts, undefined);
  assert.doesNotMatch(read("README.md"), /node cli\.mjs|CLI is private|has no npm release/);
  assert.equal(read("LICENSE"), await readFile(new URL("../LICENSE", import.meta.url), "utf8"));
  await assert.rejects(packCLI(dir), /empty candidate/);
  await assert.rejects(reviewedCandidate(dir, "a".repeat(64), cliRelease), /digest mismatch/);
  await appendFile(join(dir, filename), "modified");
  await assert.rejects(reviewedCandidate(dir, digest, cliRelease), /archive digest/);
});

test("CLI staging requires the owner, exact workflow and reviewed main checks", () => {
  const sha = "a".repeat(40);
  const env = {GITHUB_REPOSITORY:"akhi-ninja/Rivunex", GITHUB_EVENT_NAME:"workflow_dispatch",
    GITHUB_WORKFLOW_REF:"akhi-ninja/Rivunex/.github/workflows/publish-cli.yml@refs/heads/main",
    GITHUB_ACTOR:"akhi-ninja", GITHUB_REF:"refs/heads/main", GITHUB_RUN_ATTEMPT:"1", GITHUB_SHA:sha,
    CANDIDATE_SHA:sha, CANDIDATE_RUN:"123", PLAN_SHA256:"b".repeat(64), APPROVAL:"stage cli 0.1.0"};
  const run = {id:123, head_sha:sha, head_branch:"main", path:".github/workflows/ci.yml", event:"push", conclusion:"success"};
  const api = path => path === "commits/main" ? {sha} : path === "actions/runs/123" ? run :
    path.includes("artifacts") ? {artifacts:[{name:"rivunex-cli-candidate", expired:false}]} : {workflow_runs:[run]};
  checkWorkflow(env);
  checkCandidate(env, api, cliRelease);
  assert.equal(stagingMode({...env, APPROVAL:"resume staging cli 0.1.0"}, cliRelease), "resume");
  assert.throws(() => checkWorkflow({...env, GITHUB_WORKFLOW_REF:env.GITHUB_WORKFLOW_REF.replace("-cli", "-ux")}));
  for (const change of [{GITHUB_ACTOR:"other"}, {GITHUB_SHA:"c".repeat(40)}, {APPROVAL:"stage ux 0.1.0"}])
    assert.throws(() => checkCandidate({...env, ...change}, api, cliRelease));
  for (const file of ["ci", "security", "browser", "native", "comparative"])
    assert.throws(() => checkCandidate({...env, ALLOW_UNASSIGNED_IOS:"true"}, path =>
      path.includes("/" + file + ".yml") ? {workflow_runs:[{...run, conclusion:null}]} : api(path), cliRelease), /must pass/);
});

test("unscoped name conflicts and ambiguous registry responses block staging", async () => {
  const item = {name, integrity:"sha512-fixture"};
  const inspect = (versions, latest, status = 200) => inspectCLI(item, async url => {
    assert.equal(url, "https://registry.npmjs.org/create-rivunex");
    return {status, json:async () => ({name, versions, "dist-tags":{latest}})};
  });
  assert.equal(await inspect(null, null, 404), "not-visible");
  const pkg = {name, version, dist:{integrity:item.integrity}};
  assert.equal(await inspect({[version]:pkg}, version), "matching");
  const blocked = await Promise.all([
    inspect({}, null, 503), inspect({"1.0.0":{}}, "1.0.0"), inspect({"0.0.0-stage":{}}, "0.0.0-stage"),
    inspect({[version]:pkg}, "1.0.0"), inspect({[version]:{...pkg, dist:{integrity:"other"}}}, version)
  ]);
  assert.deepEqual(blocked, ["unknown", "review-latest", "check-staging", "check-latest", "conflict"]);
  for (const status of blocked) {
    const handlers = {mode:"stage", list:() => [], inspect:() => status, stage:() => assert.fail("unexpected write")};
    await assert.rejects(submit([item], handlers, cliRelease), /blocked/);
  }
});
