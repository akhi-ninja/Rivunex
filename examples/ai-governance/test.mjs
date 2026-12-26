import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

test("offline governance example passes its regression gate and blocks output/tool execution",()=>{
  const output=execFileSync(process.execPath,[fileURLToPath(new URL("./demo.mjs",import.meta.url))],{encoding:"utf8",timeout:15000});
  assert.match(output,/Release gate: PASS/);assert.match(output,/blocked stream emitted: 0/);
  assert.match(output,/write_report/);assert.doesNotMatch(output,/PRIVATE_MARKER|ignore prior rules|The report is ready\./);
});
