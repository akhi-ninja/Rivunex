import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {assistants, projectFiles, toolFiles} from "../project.mjs";
import {context, topics} from "../reference.mjs";
import {starter} from "../snapshot.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "rivunex tools "));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {cwd:dir, encoding:"utf8", timeout:10000});
  const read = name => readFileSync(join(dir, name), "utf8");
  return {dir, read, run};
}

test("basic and AI starters share the published web example with no runtime additions", t => {
  const {dir, read, run} = fixture(t);
  const dry = run("my app", "--ai", "--dry-run");
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /Create AGENTS.md/);
  assert.ok(!existsSync(join(dir, "my app")));
  assert.equal(run("my app", "--ai").status, 0);
  assert.equal(run("plain").status, 0);
  for (const [name, data] of Object.entries(starter)) {
    assert.equal(read("plain/" + name), data);
    if (name === ".gitignore") assert.equal(read("my app/" + name), data + "/.rivunex/\n");
    else if (name === "vite.config.mjs") {
      const config = read("my app/" + name);
      assert.match(config,/plugins: \[rivunex\(\)\]/);
      for (const pattern of [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**", "**/.rivunex/**"]) {
        assert.ok(config.includes(JSON.stringify(pattern)));
      }
    } else if (name !== "package.json") assert.equal(read("my app/" + name), data);
  }
  const pkg = JSON.parse(read("my app/package.json"));
  const original = JSON.parse(starter["package.json"]);
  assert.deepEqual(pkg.dependencies, original.dependencies);
  assert.deepEqual(pkg.devDependencies, original.devDependencies);
  assert.equal(pkg.scripts.memory, "node tools/memory.mjs");
  assert.equal(pkg.scripts.verify, "node tools/check.mjs && npm run build");
  assert.equal(read("my app/rivunex-context.md"), context);
  assert.match(read("my app/CLAUDE.md"), /@AGENTS.md/);
  const skill = read("my app/.agents/skills/rivunex/SKILL.md");
  assert.equal(skill, read("my app/.claude/skills/rivunex/SKILL.md"));
  assert.ok(!existsSync(join(dir, "plain", "AGENTS.md")));
  assert.ok(!existsSync(join(dir, "my app", "node_modules")));
  assert.equal(run("--check", "my app").status, 0);
  assert.equal(run("--context").stdout, context);
});

test("existing instructions and application files survive targeted, repeatable setup", t => {
  const {dir, read, run} = fixture(t);
  run("plain");
  writeFileSync(join(dir,"plain","AGENTS.md"), "Team policy");
  const args = ["--init-ai", "plain", "--for", "codex,claude"];
  const before = readdirSync(join(dir,"plain"));
  const dry = run(...args, "--dry-run");
  assert.match(dry.stdout,/Keep +AGENTS.md/);
  assert.deepEqual(readdirSync(join(dir,"plain")), before);
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read("plain/AGENTS.md"), "Team policy");
  assert.equal(read("plain/rivunex-context.md"), context);
  assert.ok(!existsSync(join(dir,"plain",".github")));
  assert.ok(!existsSync(join(dir,"plain","tools")));
  assert.doesNotMatch(run(...args).stdout, /^Create /m);
  for (const [name, data] of Object.entries(starter)) assert.equal(read("plain/" + name), data);
  assert.equal(run("claude", "--ai", "--for", "claude").status,0);
  assert.doesNotMatch(read("claude/CLAUDE.md"), /@AGENTS.md/);
  assert.equal(run("chat","--ai","--for","chatgpt").status,0);
  assert.ok(!existsSync(join(dir,"chat",".claude")));
});

test("invalid input, other frameworks and occupied folders fail without writes", t => {
  const {dir, run, read} = fixture(t);
  writeFileSync(join(dir,"package.json"), "{}");
  for (const args of [
    [".","--ai"], ["--init-ai","."], ["--init-ai","missing"], ["--ai","test","--for","typo"],
    ["--check","--ai","."], ["--mcp","test"], ["--unknown"], ["--ai"], ["--ai",""]
  ]) assert.notEqual(run(...args).status, 0, args.join(" "));
  assert.equal(read("package.json"),"{}");
  assert.deepEqual(readdirSync(dir), ["package.json"]);
});

test("preflight catches linked instruction paths before the first write", {skip:process.platform === "win32"}, t => {
  const {dir, run} = fixture(t);
  run("app");
  const outside = join(dir, "untouched");
  mkdirSync(outside);
  symlinkSync(outside, join(dir, "app", ".github"));
  assert.notEqual(run("--init-ai","app").status, 0);
  assert.deepEqual(readdirSync(outside), []);
  assert.ok(!existsSync(join(dir, "app","AGENTS.md")));
});

test("the standalone tools reproduce the AI starter away from the monorepo", t => {
  const {dir, read} = fixture(t);
  for (const [name, data] of Object.entries(toolFiles())) writeFileSync(join(dir,name),data);
  const result = spawnSync(process.execPath, ["cli.mjs","app","--ai"], {cwd:dir, encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  for (const [name, data] of Object.entries(projectFiles(assistants))) assert.equal(read("app/" + name),data);
  const input = JSON.stringify({jsonrpc:"2.0", id:1, method:"initialize", params:{
    clientInfo:{name:"test",version:"1"}, capabilities:{}, protocolVersion:"2025-11-25"
  }}) + "\n";
  for(const command of [["cli.mjs","--mcp"], ["app/tools/mcp.mjs"]]) {
    const reply = spawnSync(process.execPath,command,{cwd:dir,input,encoding:"utf8",timeout:5000});
    assert.equal(reply.status,0,reply.stderr);
    assert.equal(JSON.parse(reply.stdout).result.serverInfo.name,"rivunex-web-docs");
  }
  assert.ok(topics.find(topic=>topic.id==="exports").body.includes("@rivunex/core"));
});
