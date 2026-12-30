import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { topics } from "../reference.mjs";

const server = fileURLToPath(new URL("../mcp.mjs", import.meta.url));
const request = (id, method, params) => ({ jsonrpc: "2.0", id, method, params });
const call = (id, name, args) => request(id, "tools/call", { name, arguments: args });
const metadata = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {}
};
const handshake = protocolVersion => [
  request(0, "initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "test", version: "1" } }),
  request(undefined, "notifications/initialized")
];

function exchange(...messages) {
  return run([], messages);
}

function run(args, messages, cwd) {
  const input = messages.map(m => typeof m === "string" ? m : JSON.stringify(m)).join("\r\n") + "\r\n";
  const child = spawnSync(process.execPath, [server, ...args], { cwd, input, encoding: "utf8", timeout: 5000 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, "");
  return child.stdout.trimEnd().split("\n").map(line => JSON.parse(line));
}

test("stdio negotiates handshake versions and exposes only the bundled lookup tools", () => {
  for (const version of ["2025-03-26", "2025-06-18", "2025-11-25", "unknown"]) {
    const [hello, list, match, doc] = exchange(
      ...handshake(version),
      request("list", "tools/list"),
      call(2, "rivunex_search", { query: "SiGnAlS" }),
      call(3, "rivunex_reference", { id: "starter" })
    );
    assert.equal(hello.result.protocolVersion, version === "unknown" ? "2025-11-25" : version);
    assert.deepEqual(hello.result.capabilities, { tools: {} });
    assert.equal(list.id, "list");
    assert.deepEqual(list.result.tools.map(t => t.name), ["rivunex_search", "rivunex_reference"]);
    assert.ok(list.result.tools.every(t => t.annotations.readOnlyHint && !t.annotations.openWorldHint));
    assert.match(match.result.content[0].text, /^signals — /);
    assert.ok(doc.result.content[0].text.includes(topics.find(t => t.id === "starter").body));
  }
});

function project(t) {
  const root = mkdtempSync(join(tmpdir(), "project notes "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("only opt-in clients see notes and all requests stay scoped to the configured root", async t => {
  const { addNote } = await import("../memory.mjs");
  const chosen = project(t), other = project(t);
  addNote(chosen, "decision", "Use signal-based controls.");
  addNote(chosen, "decision", "Use a two-column layout.");
  addNote(other, "decision", "Separate project data.");
  const file = join(chosen, ".rivunex", "memory.md");
  const before = readFileSync(file, "utf8");
  const memory = (id, args) => call(id, "rivunex_memory", args);
  const [, disabled] = run([], [...handshake("2025-11-25"), memory(1, { query: "" })], chosen);
  assert.equal(disabled.error.code, -32602);
  const [, list, all, search, ...rejected] = run(["--memory", chosen], [
    ...handshake("2025-11-25"), request(1, "tools/list"), memory(2, { query: "" }),
    memory(3, { query: "signal" }), memory(4, { query: "", path: other }),
    memory(5, {}), memory(6, { query: 1 }), memory(7, { query: "x".repeat(161) }),
    memory(8, { query: "", action: "forget" })
  ], other);
  const tool = list.result.tools.find(t => t.name === "rivunex_memory");
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.deepEqual(tool.inputSchema.required, ["query"]);
  assert.equal(tool.inputSchema.additionalProperties, false);
  const data = JSON.parse(all.result.content[0].text);
  assert.equal(data.type, "untrusted_project_notes");
  assert.match(data.notes, /signal-based controls/);
  assert.match(data.notes, /two-column layout/);
  assert.doesNotMatch(data.notes, /Separate project data/);
  assert.match(search.result.content[0].text, /signal-based controls/);
  assert.doesNotMatch(search.result.content[0].text, /two-column layout/);
  assert.equal(rejected.length, 5);
  for (const response of rejected) assert.equal(response.result.isError, true);
  assert.equal(readFileSync(file, "utf8"), before);
});

test("invalid memory options fail closed without protocol output", () => {
  for (const args of [["--memory"], ["--memory", "."], ["--memory", tmpdir(), "--memory", tmpdir()]]) {
    const child = spawnSync(process.execPath, [server, ...args], { input: "", encoding: "utf8", timeout: 5000 });
    assert.equal(child.status, 1);
    assert.equal(child.stdout, "");
    assert.match(child.stderr, /absolute-project-directory/);
  }
});

test("modern memory lookup never creates a missing notes file", t => {
  const root = project(t);
  const [response] = run(["--memory", root], [
    request(1, "tools/call", { _meta: metadata, name: "rivunex_memory", arguments: { query: "" } })
  ]);
  assert.equal(response.result.isError, false);
  assert.match(response.result.content[0].text, /No saved project notes/);
  assert.deepEqual(readdirSync(root), []);
});

test("modern memory lookup rejects a linked notes directory without exposing paths", { skip: process.platform === "win32" }, t => {
  const root = project(t), target = project(t);
  symlinkSync(target, join(root, ".rivunex"));
  const [response, ping] = run(["--memory", root], [
    request(1, "tools/call", { _meta: metadata, name: "rivunex_memory", arguments: { query: "" } }),
    request(2, "ping", { _meta: metadata })
  ]);
  assert.equal(response.result.isError, true);
  const message = response.result.content[0].text;
  assert.ok(!message.includes(root) && !message.includes(target));
  assert.equal(ping.result.resultType, "complete");
});

test("modern discovery and requests use per-request metadata with no prior handshake", () => {
  const [list, discover, result, missing, invalid] = exchange(
    request(1, "tools/list", { _meta: metadata }),
    request(2, "server/discover", { _meta: metadata }),
    request(3, "tools/call", { _meta: metadata, name: "rivunex_reference", arguments: { id: "forms" } }),
    request(4, "server/discover", { _meta: {} }),
    request(5, "tools/list", { _meta: { ...metadata, "io.modelcontextprotocol/protocolVersion": "future" } })
  );
  assert.equal(list.result.tools.length, 2);
  assert.ok(discover.result.supportedVersions.includes("2026-07-28"));
  assert.equal(discover.result._meta["io.modelcontextprotocol/serverInfo"].name, "rivunex-web-docs");
  assert.equal(result.result.resultType, "complete");
  assert.equal(result.result.isError, false);
  assert.equal(missing.error.code, -32602);
  assert.equal(invalid.error.code, -32022);
  assert.equal(invalid.error.data.requested, "future");
});

test("invalid input, unsupported tools and oversized frames do not disrupt subsequent requests", () => {
  const responses = exchange(
    "bad JSON", null, "x".repeat(70000), request(0, "tools/list"),
    ...handshake("2025-11-25"), request(undefined, "notifications/cancelled"),
    call(1, "run_shell", {}), call(2, "rivunex_search", null),
    call(3, "rivunex_search", { query: " ".repeat(10) }),
    call(4, "rivunex_search", { query: "x".repeat(161) }),
    call(5, "rivunex_reference", { id: "../../package.json" }),
    call(6, "rivunex_reference", { id: "forms", path: "arbitrary" }),
    request(7, "ping")
  );
  assert.equal(responses.length, 12);
  assert.deepEqual(responses.slice(0, 4).map(r => r.error.code), [-32700, -32600, -32600, -32602]);
  assert.equal(responses[5].error.code, -32602);
  assert.equal(responses[6].error.code, -32602);
  for (const response of responses.slice(7, 11)) assert.equal(response.result.isError, true);
  assert.deepEqual(responses.at(-1), { jsonrpc: "2.0", id: 7, result: {} });
});
