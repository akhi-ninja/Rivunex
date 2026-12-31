import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {hasPlatinumBanner} from "./ai-release.mjs";
import {author} from "./package-metadata.mjs";

export const name = "@rivunex/create", version = "0.1.0";
export const filename = "rivunex-create-" + version + ".tgz";
const executable = "create-rivunex";
const homepage = "https://www.rivunex.org/";
const files = ["LICENSE", "README.md", "package.json", "cli.mjs", "check.mjs",
  "mcp.mjs", "memory.mjs", "project.mjs", "reference.mjs", "snapshot.mjs"];
const json = data => JSON.stringify(data, null, 2) + "\n";
const rootFile = file => readFile(new URL("../" + file, import.meta.url), "utf8");

function publicManifest(description) {
  return {
    name, version, description, type:"module", bin:{[executable]:"cli.mjs"}, engines:{node:">=22.13"},
    license:"MIT", author, homepage, funding:{type:"github", url:"https://github.com/sponsors/akhi-ninja"},
    repository:{type:"git", url:"git+https://github.com/akhi-ninja/Rivunex.git", directory:"tools/create-rivunex"},
    publishConfig:{access:"public", tag:"latest", registry:"https://registry.npmjs.org/"}
  };
}

async function standaloneFiles() {
  // Only the build imports CLI sources. The credentialed step inspects archived data.
  const {toolFiles} = await import("../tools/create-rivunex/project.mjs");
  const data = {...toolFiles(), LICENSE:await rootFile("LICENSE")};
  assert.deepEqual(Object.keys(data).sort(), [...files].sort());
  const source = JSON.parse(data["package.json"]);
  assert.deepEqual(source, {name, version, private:true, description:source.description,
    type:"module", bin:{[executable]:"./cli.mjs"}, engines:{node:">=22.13"}, license:"MIT"});
  data["package.json"] = json(publicManifest(source.description));

  const sponsor = (await rootFile("README.md")).match(/<!-- platinum:start -->([\s\S]+?)<!-- platinum:end -->/)?.[1].trim();
  assert.ok(sponsor && hasPlatinumBanner(sponsor), "Missing sponsor block");
  const guide = data["README.md"].match(/^## [\s\S]+/m)?.[0];
  assert.ok(guide, "Missing CLI usage guide");
  data["README.md"] = "# Create Rivunex\n\n" + source.description + ". Use Node.js 24 or 22.13+ on the 22.x line.\n\n"
    + guide.replaceAll("node cli.mjs", "npx " + name + "@" + version)
      .replace("Run from the tools directory, substituting", "Substitute").trim()
    + "\n\nRivunex was created by [" + author.name + "](" + homepage + "about/).\n\n" + sponsor + "\n";
  return data;
}

function plan(bytes) {
  return {version:1, mode:"cli-candidate", proposedVersion:version, publicationAuthorized:false,
    packages:[{name, proposedVersion:version, filename, internalDependencies:[], fileCount:files.length,
      bytes:bytes.length, sha256:createHash("sha256").update(bytes).digest("hex"),
      integrity:"sha512-" + createHash("sha512").update(bytes).digest("base64")}]};
}

export async function verifyCLI(dir) {
  const entries = await readdir(dir, {withFileTypes:true});
  assert.deepEqual(entries.map(entry => entry.name).sort(), [filename, "release-plan.json"].sort());
  assert.ok(entries.every(entry => entry.isFile()));
  const archive = join(dir, filename);
  const report = JSON.parse(await readFile(join(dir, "release-plan.json"), "utf8"));
  assert.deepEqual(report, plan(await readFile(archive)), "Unexpected CLI plan or archive digest");
  const tar = (...args) => execFileSync("tar", args, {encoding:"utf8", timeout:15000});
  const contents = tar("-tzf", archive).trimEnd().split("\n");
  assert.deepEqual(contents.sort(), files.map(path => "package/" + path).sort());
  const rows = tar("-tvzf", archive).trimEnd().split("\n");
  assert.ok(rows.every(row => row.startsWith("-")), "Expected regular files");
  assert.ok(rows.some(row => row.startsWith("-rwx") && row.endsWith(" package/cli.mjs")), "CLI must be executable");
  const read = file => tar("-xOf", archive, "package/" + file);
  const pkg = JSON.parse(read("package.json"));
  assert.ok(typeof pkg.description === "string" && pkg.description.trim());
  assert.deepEqual(pkg, publicManifest(pkg.description));
  assert.ok(read("cli.mjs").startsWith("#!/usr/bin/env node\n"));
  const guide = read("README.md");
  assert.ok(guide.includes("npx " + name + "@" + version + " my-app --ai") && hasPlatinumBanner(guide));
  assert.doesNotMatch(guide, /npx create-rivunex\b/);
  assert.ok(read("LICENSE").includes("MIT License"));
  assert.doesNotMatch(read("snapshot.mjs"), /\.\.\/\.\.\//, "Expected a standalone snapshot");
  return report;
}

export async function packCLI(dir) {
  await mkdir(dir, {recursive:true});
  assert.deepEqual(await readdir(dir), [], "Use an empty candidate directory");
  const data = await standaloneFiles();
  const cwd = await mkdtemp(join(tmpdir(), "rivunex-cli-pack-"));
  try {
    for (const [file, text] of Object.entries(data)) {
      await writeFile(join(cwd, file), text, {flag:"wx", mode:file === "cli.mjs" ? 0o755 : 0o644});
    }
    execFileSync("npm", ["pack", "--ignore-scripts", "--offline", "--json"], {cwd, timeout:30000});
    const bytes = await readFile(join(cwd, filename));
    await writeFile(join(dir, filename), bytes, {flag:"wx"});
    await writeFile(join(dir, "release-plan.json"), json(plan(bytes)), {flag:"wx"});
    return await verifyCLI(dir);
  } finally {
    await rm(cwd, {recursive:true, force:true});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [,, mode, path] = process.argv;
  if (process.argv.length !== 4 || mode !== "--pack") throw Error("Expected --pack <empty-directory>");
  console.log(json(await packCLI(resolve(path))));
}
