import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("foundation rejects mutable action references and reports other readiness findings", async t => {
  const root = await mkdtemp(join(tmpdir(), "rivunex-readiness-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ["scripts", "packages", ".github/workflows"]) {
    await mkdir(join(root, dir), { recursive: true });
  }
  const script = join(root, "scripts/check-release-readiness.mjs");
  await copyFile(new URL("./check-release-readiness.mjs", import.meta.url), script);
  const workflow = join(root, ".github/workflows/example.yml");
  const run = (...args) => {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.ifError(result.error);
    return { status: result.status, rules: JSON.parse(result.stdout).findings.map(finding => finding.rule) };
  };

  // The missing lockfile gives every invocation an unrelated readiness finding.
  const uses = ref => `jobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@${ref}\n`;
  await writeFile(workflow, uses("v7"));
  assert.deepEqual(run("--require-pinned-actions"), { status: 1, rules: ["lockfile", "immutable-action"] });
  assert.equal(run().status, 0);
  await writeFile(workflow, uses("a".repeat(40)));
  assert.deepEqual(run("--require-pinned-actions"), { status: 0, rules: ["lockfile"] });
  assert.deepEqual(run("--strict"), { status: 1, rules: ["lockfile"] });
});
