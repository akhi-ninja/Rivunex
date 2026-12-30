#!/usr/bin/env node
import {lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {basename, dirname, join, resolve} from "node:path";
import {parseArgs} from "node:util";
import {assistants, instructionFiles, projectFiles} from "./project.mjs";

const usage = `Rivunex web project tools
  node cli.mjs <new-folder> [--ai] [--dry-run]
  node cli.mjs --init-ai <existing-app> [--dry-run]
  node cli.mjs --check <app>
  node cli.mjs --context
  node cli.mjs memory <add|show|search|replace|forget|handoff|export> [arguments] [--project <app>]
  node cli.mjs --mcp [--memory <absolute-project-directory>]

With --ai or --init-ai, optionally select a comma-separated subset:
  --for codex,claude,chatgpt,cursor,copilot
No dependencies are installed automatically. Existing instruction files are preserved.`.replaceAll("node cli.mjs", /create-rivunex(?:\.cmd)?$/.test(process.argv[1]) ? "create-rivunex" : "node cli.mjs");

const stat = path => lstatSync(path, {throwIfNoEntry:false});
function ensureDirectory(path) {
  const info = stat(path);
  if (!info?.isDirectory()) throw Error("Expected an existing directory, not a link: " + path);
}

function plan(root, files, existing) {
  if (existing) {
    ensureDirectory(root);
    const manifest = join(root, "package.json");
    const info = stat(manifest);
    if (!info?.isFile() || info.size > 512 * 1024) throw Error("Expected a regular package.json in the app directory.");
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    const deps = {...pkg?.dependencies, ...pkg?.devDependencies};
    if (!["@rivunex/core","@rivunex/runtime-dom","@rivunex/vite"].some(name => deps[name])) {
      throw Error("No Rivunex web dependencies here. Select a Rivunex app or create a new folder with --ai.");
    }
  } else if (stat(root)) {
    ensureDirectory(root);
    if (readdirSync(root).length) throw Error("Choose a new or empty folder. Use --init-ai for an existing Rivunex app.");
  } else ensureDirectory(dirname(root));

  // Inspect every destination before writing so a conflicting path cannot
  // leave a partially configured project. All relative names are built in.
  return Object.entries(files).map(([name, data]) => {
    const parts = name.split("/");
    let dir = root;
    for (const part of parts.slice(0,-1)) {
      dir = join(dir, part);
      if (stat(dir)) ensureDirectory(dir);
    }
    const path = join(root, name);
    const info = stat(path);
    if (info && !info.isFile()) throw Error("Refusing to replace a link or special file: " + path);
    return {name, data, path, keep: Boolean(info)};
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "memory" && !["--ai", "--dry-run", "--for"].includes(args[1])) {
    return (await import("./memory.mjs")).runMemory(args.slice(1));
  }
  const {values: flags, positionals} = parseArgs({allowPositionals:true, options:{
    help:{type:"boolean",short:"h"}, ai:{type:"boolean"}, "init-ai":{type:"boolean"},
    for:{type:"string"}, "dry-run":{type:"boolean"}, check:{type:"boolean"},
    context:{type:"boolean"}, mcp:{type:"boolean"}, memory:{type:"string", multiple:true}
  }});
  if (flags.help || !process.argv.slice(2).length) return console.log(usage);
  const modes = [flags.ai, flags["init-ai"], flags.check, flags.context, flags.mcp].filter(Boolean);
  const readOnly = flags.check || flags.context || flags.mcp;
  if (modes.length > 1 || positionals.length !== (flags.context || flags.mcp ? 0 : 1)
    || (flags.memory && (!flags.mcp || flags.memory.length !== 1))
    || (readOnly && flags["dry-run"]) || (flags.for !== undefined && !flags.ai && !flags["init-ai"])) {
    throw Error(usage);
  }
  if (flags.mcp) return (await import("./mcp.mjs")).serve({memoryRoot:flags.memory?.[0]});
  if (flags.context) return process.stdout.write((await import("./reference.mjs")).context);

  if (!positionals[0].trim()) throw Error("Choose a non-empty path.");
  const root = resolve(positionals[0]);
  if (flags.check) {
    const {errors,warnings} = (await import("./check.mjs")).checkProject(root);
    for (const warning of warnings) console.error("Warning: " + warning);
    for (const error of errors) console.error("Error: " + error);
    if (errors.length) process.exitCode = 1;
    else console.log("Framework check finished with " + warnings.length + " warning(s). Run your build and tests.");
    return;
  }
  const selected = flags.for === undefined ? assistants : flags.for.split(",");
  if (selected.some(name => !assistants.includes(name))) throw Error("Choose one or more of " + assistants.join(", "));
  const existing = flags["init-ai"];
  const files = existing ? instructionFiles(selected) : projectFiles(flags.ai ? selected : []);
  const entries = plan(root, files, existing);
  console.log((flags["dry-run"] ? "Preview: " : "Project: ") + root);
  for (const {path, name, data, keep} of entries) {
    if (!keep && !flags["dry-run"]) {
      mkdirSync(dirname(path), {recursive:true});
      writeFileSync(path, data, {flag:"wx"});
    }
    console.log((keep ? "Keep   " : "Create ") + name);
  }
  if (entries.some(entry => entry.keep)) console.log("Review preserved instructions. Merge guidance manually if needed. Use --context to print the reference.");
  if (!existing && !flags["dry-run"]) console.log("Open " + basename(root) + " and run npm install, then npm run dev.");
  if (existing && !flags["dry-run"]) console.log("Review the new files before committing. Start a new assistant session to load them.");
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
