import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {name, version, verifyCLI} from "./cli-release.mjs";
import {checkCandidate} from "./prepare-web.mjs";
import {reviewedCandidate, stageCandidate} from "./publish-web.mjs";

const repo = "akhi-ninja/Rivunex";
export const cliRelease = Object.freeze({label:"cli " + version, version, names:Object.freeze([name]),
  artifact:"rivunex-cli-candidate", verify:verifyCLI, inspect:inspectCLI});

// First release of @rivunex/create. An existing package requires manual review.
// The shared staging code also checks for pending submissions and verifies receipts.
export async function inspectCLI(item, request = fetch) {
  assert.equal(item.name, name);
  assert.ok(item.integrity);
  try {
    const res = await request("https://registry.npmjs.org/" + name.replace("/", "%2f"), {redirect:"error", signal:AbortSignal.timeout(10000)});
    if (res.status === 404) return "not-visible";
    if (res.status !== 200) return "unknown";
    const data = await res.json(), versions = data.versions, tags = data["dist-tags"];
    if (data.name !== name || !versions || !tags) return "unknown";
    const pkg = versions[version];
    if (pkg) {
      if (pkg.name !== name || pkg.version !== version || !pkg.dist?.integrity) return "unknown";
      if (pkg.dist.integrity !== item.integrity) return "conflict";
      return tags.latest === version ? "matching" : "check-latest";
    }
    if (Object.keys(versions).length === 1 && versions["0.0.0-stage"] &&
        (!tags.latest || tags.latest === "0.0.0-stage")) return "check-staging";
    return "review-latest";
  } catch {
    return "unknown";
  }
}

export function checkWorkflow(env) {
  assert.equal(env.GITHUB_WORKFLOW_REF, repo + "/.github/workflows/publish-cli.yml@refs/heads/main");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [,, path, operation] = process.argv;
  if (process.argv.length !== 4 || !["--prepare", "--stage", "--require-published", "--verify"].includes(operation))
    throw Error("Expected candidate directory and --prepare, --stage, --require-published or --verify");
  const dir = resolve(path);
  if (operation === "--prepare") {
    checkWorkflow(process.env);
    const gh = (...args) => execFileSync("gh", args, {encoding:"utf8", timeout:120000, maxBuffer:8*1024*1024});
    checkCandidate(process.env, path => JSON.parse(gh("api", "repos/" + repo + "/" + path)), cliRelease);
    gh("run", "download", process.env.CANDIDATE_RUN, "--repo", repo, "--name", cliRelease.artifact, "--dir", dir);
  }
  const {packages} = await reviewedCandidate(dir, process.env.PLAN_SHA256, cliRelease);
  console.log("Verified reviewed " + name + "@" + version + " release plan and archive");
  if (operation === "--stage") {
    checkWorkflow(process.env);
    await stageCandidate(dir, packages, cliRelease);
  }
  if (operation === "--require-published") {
    assert.equal(await inspectCLI(packages[0]), "matching", "Check public bytes and latest tag for " + name);
  }
}
