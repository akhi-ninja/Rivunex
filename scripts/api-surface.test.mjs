import {test} from "node:test";
import assert from "node:assert/strict";
import {compareSurface} from "./api-surface.mjs";
import {assertNextAlpha, baselineVersion, candidateVersion} from "./release-version.mjs";

const core = {kind:"module", runtime:["signal:function"], types:["Signal"], declarations:["signal","Signal"]};
test("additions are compatible, removals and runtime kind changes fail", () => {
  assert.deepEqual(compareSurface({core}, {core:{...core,types:["Signal","Extra"]},extra:core}), []);
  assert.deepEqual(compareSurface({core}, {core:{kind:"module",runtime:["signal:object"],declarations:["Signal"]}}), [
    "core missing types export: Signal",
    "core missing declarations export: signal",
    "core missing runtime export: signal:function"
  ]);
});
test("guard subpaths, assets and binaries", () => {
  assert.throws(() => compareSurface({}, {}), /Empty API baseline/);
  assert.deepEqual(compareSurface({"router/dom":core,css:{kind:"asset"},cli:{kind:"bin"}}, {css:core}), [
    "Missing entry point: router/dom", "Changed entry point kind: css", "Missing entry point: cli"
  ]);
});
test("alpha release planning rejects skips, invalid versions and promotion", () => {
  assertNextAlpha(baselineVersion, candidateVersion);
  assertNextAlpha("0.1.0-alpha.9","0.1.0-alpha.10");
  for (const next of ["0.1.0","0.1.0-alpha.02","0.1.0-alpha.1","0.1.0-alpha.3","0.2.0-alpha.2","0.1.0-beta.2"]) {
    assert.throws(() => assertNextAlpha("0.1.0-alpha.1",next), /next alpha/);
  }
});
