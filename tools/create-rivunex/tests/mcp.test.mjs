import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
  const input = messages.map(m => typeof m === "string" ? m : JSON.stringify(m)).join("\r\n") + "\r\n";
  const child = spawnSync(process.execPath, [server], { input, encoding: "utf8", timeout: 5000 });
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
