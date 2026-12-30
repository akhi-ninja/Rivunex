import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {name, version, filename, verifyCLI} from "./cli-release.mjs";

export async function testCLI(dir, fromRegistry = false) {
  const {packages:[item]} = await verifyCLI(dir);
  const cwd = await mkdtemp(join(tmpdir(), "rivunex-cli-consumer-"));
  const run = (cmd, ...args) => execFileSync(cmd, args, {
    cwd, encoding:"utf8", timeout:180000, maxBuffer:32*1024*1024,
    env:{...process.env, npm_config_cache:join(cwd, "cache"), npm_config_registry:"https://registry.npmjs.org/"}
  });
  const read = path => readFile(join(cwd, path), "utf8");
  try {
    await writeFile(join(cwd, "package.json"), '{"name":"cli-consumer","private":true}\n');
    if (fromRegistry) {
      run("npm", "install", "--ignore-scripts", "--no-audit", "--no-fund", name + "@" + version);
      const {packages} = JSON.parse(await read("package-lock.json"));
      const key = "node_modules/" + name;
      assert.deepEqual(Object.keys(packages).filter(Boolean), [key]);
      assert.equal(packages[key].version, version);
      assert.equal(packages[key].integrity, item.integrity);
      assert.equal(new URL(packages[key].resolved).origin, "https://registry.npmjs.org");
      const {verifyRelease} = await import("./web-provenance.mjs");
      const audit = JSON.parse(run("npm", "audit", "signatures", "--json", "--include-attestations"));
      verifyRelease(audit, [item], process.env.CANDIDATE_SHA, version, ".github/workflows/publish-cli.yml");
    }

    // Local smoke runs use the exact .tgz and an empty cache, never a global install.
    const local = fromRegistry ? [] : ["--package=" + join(dir, filename)];
    const cli = (...args) => run("npx", "--offline", "--yes", "--ignore-scripts", ...local, name, ...args);
    cli("app", "--ai");
    const pkg = JSON.parse(await read("app/package.json"));
    assert.equal(pkg.dependencies["@rivunex/core"], "1.0.0");
    assert.match(pkg.scripts.verify, /check\.mjs/);
    cli("memory", "add", "decision", "Use an offline catalog.", "--project", "app");
    assert.match(run("npm", "--offline", "--prefix", "app", "run", "memory", "--", "search", "catalog"), /offline catalog/);
    cli("memory", "add", "next", "Test catalog search.", "--project", "app");
    cli("memory", "add", "issue", "Review the calendar.", "--project", "app");
    const handoff = cli("memory", "handoff", "chatgpt", "catalog", "--project", "app");
    assert.match(handoff, /offline catalog/);
    assert.match(handoff, /Test catalog search/);
    assert.doesNotMatch(handoff, /calendar/);
    assert.equal(cli("--context"), await read("app/rivunex-context.md"));
    assert.match(cli("--check", "app"), /Framework check finished/);
    console.log("Verified standalone " + name + "@" + version + " using npx");
  } finally {
    await rm(cwd, {recursive:true, force:true});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [,, path, mode] = process.argv;
  if (!path || process.argv.length > 4 || (mode !== undefined && mode !== "--from-registry"))
    throw Error("Expected a CLI candidate directory and optional --from-registry");
  await testCLI(resolve(path), mode === "--from-registry");
}
