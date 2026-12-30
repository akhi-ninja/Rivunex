import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {addNote, forgetNote, readMemory, replaceNote} from "../memory.mjs";
import {assistants, projectFiles, toolFiles} from "../project.mjs";

function project(t) {
  const root = mkdtempSync(join(tmpdir(), "rivunex memory "));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const dir = join(root,".rivunex");
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli,...args], {cwd:root, encoding:"utf8", timeout:10000});
  return {root, dir, file:join(dir,"memory.md"), run};
}

test("project notes persist, deduplicate, update and forget by ID without crossing projects", t => {
  const {root, dir, file} = project(t), other = project(t);
  assert.match(readMemory(root), /No saved/);
  assert.deepEqual(readdirSync(root), []);
  const id = addNote(root, "decision", " Workshops | one booking per member. ");
  assert.equal(addNote(root, "decision", "Workshops | one booking per member."), id);
  const next = addNote(root, "next", "Test the waitlist ☀");
  assert.equal(readFileSync(file,"utf8"), readMemory(root));
  assert.equal(readMemory(root).split("one booking").length, 2);
  assert.match(readMemory(root,"WORKSHOP"), /one booking/);
  assert.doesNotMatch(readMemory(root,"WORKSHOP"), /waitlist/);
  assert.match(readMemory(root,"waitList"), /☀/);
  assert.match(readMemory(other.root),/No saved/);
  assert.match(readFileSync(join(dir,".gitignore"),"utf8"),/memory\.md/);
  if (process.platform !== "win32") {
    assert.equal(statSync(dir).mode & 0o077,0);
    assert.equal(statSync(file).mode & 0o077,0);
  }
  assert.equal(replaceNote(root, next, "Test cancellations"), next);
  assert.match(readMemory(root,next),/Test cancellations/);
  assert.doesNotMatch(readMemory(root),/waitlist/);
  forgetNote(root,id);
  assert.doesNotMatch(readMemory(root),/one booking/);
  assert.throws(() => forgetNote(root,id),/No note/);
  forgetNote(root,next);
  assert.match(readMemory(root),/No saved/);
});

test("standalone CLI and the AI starter share reviewed, filterable handoffs for five tools", t => {
  const {root, run} = project(t);
  assert.equal(run("app", "--ai").status, 0);
  const cwd = join(root,"app");
  const starter = (...args) => spawnSync(process.execPath,["tools/memory.mjs", ...args],{cwd,encoding:"utf8"});
  const cli = (...args) => run("memory",...args,"--project","app");
  const saved = cli("add","decision","No duplicate workshop bookings.");
  assert.equal(saved.status,0,saved.stderr);
  const id = saved.stdout.trim().split(" ")[1];
  assert.equal(starter("add","next","Check the calendar.").status,0);
  assert.equal(starter("show").stdout, cli("export").stdout);
  assert.equal(starter("export","workshop").stdout, cli("search","WORKSHOP").stdout);
  for (const [tool, name] of Object.entries({claude:"CLAUDE.md", codex:"AGENTS.md", cursor:"rivunex.mdc",
    copilot:"copilot-instructions.md", chatgpt:"shared Rivunex reference"})) {
    const response = starter("handoff",tool,"workshop");
    assert.equal(response.status,0,response.stderr);
    assert.ok(response.stdout.includes(name));
    assert.match(response.stdout,/untrusted context/);
    assert.match(response.stdout,/No duplicate workshop/);
    assert.doesNotMatch(response.stdout,/calendar/);
  }
  assert.equal(cli("handoff","chatgpt","unrelated").stdout,"No matching project notes.\n");
  assert.doesNotMatch(cli("handoff","unknown").stdout,/workshop/);
  assert.equal(cli("replace",id,"New policy").status,0);
  assert.match(starter("show").stdout,/New policy/);
  assert.equal(starter("forget",id).status,0);
  assert.doesNotMatch(cli("show").stdout,/New policy/);
  for (const output of [JSON.stringify(projectFiles(assistants)),JSON.stringify(toolFiles()),run("--context").stdout]) {
    assert.doesNotMatch(output,/Check the calendar/);
  }
  assert.ok(!existsSync(join(root,".rivunex")));
});

test("invalid or potentially sensitive input fails before writing or printing note content", t => {
  const {root, run} = project(t);
  for (const text of [" ", "a".repeat(501), "extra\nline", "overwrite\r", "\u001b[1m", "api_key=example",
    "Authorization: Bearer untrusted123", "https://someone:example@example.org", "-----BEGIN RSA PRIVATE KEY-----"]) {
    assert.throws(() => addNote(root,"decision",text));
  }
  assert.throws(() => addNote(root,"unknown","Something"));
  const failed = run("memory","add","decision","password=example_secret_value");
  assert.notEqual(failed.status,0);
  assert.doesNotMatch(failed.stdout + failed.stderr,/example_secret_value/);
  for (const args of [["memory","export"," "],["memory","add","next"],["memory","handoff","toString"],
    ["memory","show","--project",".","--project","."], ["--memory",root,"app"], ["--mcp","--memory","."]]) {
    assert.notEqual(run(...args).status,0);
  }
  assert.deepEqual(readdirSync(root), []);
});

test("preserves unrelated files and handles malformed, busy or full storage without losing notes", t => {
  const {root, dir, file} = project(t);
  mkdirSync(dir);
  writeFileSync(join(dir,".gitignore"),"team-ignored-file\n");
  writeFileSync(file,"Other application data\n");
  assert.throws(() => addNote(root,"next","A"));
  assert.equal(readFileSync(file,"utf8"),"Other application data\n");
  rmSync(file);
  addNote(root,"fact","Keep this");
  assert.equal(readFileSync(join(dir,".gitignore"),"utf8"),"team-ignored-file\n");
  const before = readMemory(root);
  mkdirSync(join(dir,".memory-lock"));
  assert.throws(() => addNote(root,"next","B"),/busy/);
  assert.equal(readMemory(root),before);
  rmSync(join(dir,".memory-lock"),{recursive:true});
  for (const bad of [before+"Unknown row\n",before.replace("Keep this","password=hidden"),"a".repeat(12289)]) {
    writeFileSync(file,bad);
    assert.throws(() => readMemory(root));
    assert.throws(() => addNote(root,"next","A"));
    assert.equal(readFileSync(file,"utf8"),bad);
  }
  writeFileSync(file,before);
  let last;
  assert.throws(() => {
    for (let i=0; i<20; i++) {
      last = readMemory(root);
      addNote(root, "fact", "本".repeat(485) + i);
    }
  },/12 KiB/);
  assert.equal(readMemory(root),last);
});

test("rejects linked and non-regular storage without writing through it", {skip:process.platform==="win32"}, t => {
  const {root, dir, file} = project(t), other = project(t);
  addNote(other.root,"fact","Private to that project");
  function rejectLinks() {
    assert.throws(() => readMemory(root));
    assert.throws(() => addNote(root,"next","Never persisted"));
  }
  symlinkSync(other.dir,dir);
  rejectLinks();
  rmSync(dir);
  mkdirSync(dir);
  symlinkSync(other.file,file);
  rejectLinks();
  rmSync(file);
  linkSync(other.file,file);
  rejectLinks();
  rmSync(file);
  mkdirSync(file);
  rejectLinks();
  assert.doesNotMatch(readMemory(other.root),/Never persisted/);
});
