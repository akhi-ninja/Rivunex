import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkProject } from "../check.mjs";

const command = fileURLToPath(new URL("../check.mjs", import.meta.url));
const starter = fileURLToPath(new URL("../../../examples/web-quickstart/", import.meta.url));

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), "rivunex-check-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const app = join(temp, "app");
  mkdirSync(join(app, "src"), { recursive: true });
  for (const name of ["package.json", "tsconfig.json", "vite.config.mjs", "main.tsx"]) {
    copyFileSync(join(starter, name), join(app, name));
  }
  const write = (name, value) => writeFileSync(join(app, name), value);
  const run = (file = command) => spawnSync(process.execPath, [file], { cwd: app, encoding: "utf8" });
  return { app, write, run, temp };
}

test("the stable starter passes and a changed TSX source fails with a file and line", t => {
  const { app, write, run } = fixture(t);
  assert.deepEqual(checkProject(app), { errors: [], warnings: [] });
  assert.equal(run().status, 0);
  write("src/New.tsx", `// import { useState } from 'react';
import type { ReactNode } from 'react';
import { type ComponentType } from 'react';
const label = "import Footer from 'next/footer'";
import {
  useState
} from 'react';
import Link from 'next/link';`);
  const { errors } = checkProject(app);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /New\.tsx:7:.*react/);
  assert.match(errors[1], /New\.tsx:8:.*next\/link/);
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /New\.tsx/);
});

test("diagnostics identify setup errors and do not execute target code", t => {
  const { app, write } = fixture(t);
  write("package.json", '{"dependencies":{"@rivunex/core":"1.0.0"}}');
  write("tsconfig.json", '{"compilerOptions":{"jsxImportSource":"react"}}');
  write("vite.config.mjs", `import { rivunex } from "@rivunex/vite";
    throw Error("must not run");
    export default {plugins: [/* rivunex() */]};`);
  const messages = checkProject(app).errors.join("\n");
  assert.match(messages, /package.json.*@rivunex\/runtime-dom/);
  assert.match(messages, /tsconfig.json.*jsxImportSource/);
  assert.match(messages, /vite.config.mjs.*plugins/);
  assert.doesNotMatch(messages, /must not run/);
  write("package.json", "not json");
  assert.match(checkProject(app).errors[0], /package.json.*JSON/);
});

test("supports JSONC and named aliases, flags intentional React interoperability for review", t => {
  const { app, write } = fixture(t);
  const pkg = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
  pkg.dependencies["@rivunex/react"] = "workspace:*";
  write("package.json", JSON.stringify(pkg));
  write("src/bridge.ts", "import { useEffect } from 'react';");
  write("tsconfig.json", '// JSX settings\n{"compilerOptions":{"jsxImportSource":"@rivunex/compiler",}}');
  write("vite.config.mjs", 'import {rivunex as rv} from "@rivunex/vite"; export default { plugins: [rv()] };');
  const { errors, warnings } = checkProject(app);
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /bridge.ts.*react/);
});

test("skips links, oversized source and generated files, rejects linked config", { skip: process.platform === "win32" }, t => {
  const { temp, app, write } = fixture(t);
  const outside = join(temp, "elsewhere.ts");
  writeFileSync(outside, "import React from 'react';");
  symlinkSync(outside, join(app, "src/link.ts"));
  symlinkSync(app, join(app, "src/loop"));
  mkdirSync(join(app, "dist"));
  write("dist/bundle.js", "import React from 'react';");
  write("src/large.js", " ".repeat(512 * 1024 + 1));
  const { errors, warnings } = checkProject(app);
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 3);
  rmSync(join(app, "tsconfig.json"));
  symlinkSync(outside, join(app, "tsconfig.json"));
  assert.match(checkProject(app).errors[0], /tsconfig.json.*regular file/);
});

test("unpacked checker works without dependencies, including against an untrusted target", t => {
  const { temp, app, write, run } = fixture(t);
  const checker = join(temp, "check.mjs");
  copyFileSync(command, checker);
  mkdirSync(join(app, "node_modules/typescript"), { recursive: true });
  write("node_modules/typescript/index.js", 'require("node:fs").writeFileSync("ran.txt", "yes");');
  write("src/View.tsx", "import { useEffect } from 'react';");
  const result = run(checker);
  assert.equal(result.status, 0);
  assert.equal(existsSync(join(app, "ran.txt")), false);
  assert.match(result.stderr, /Limited scan/);
  assert.match(result.stderr, /View.tsx:1:.*react/);
});
