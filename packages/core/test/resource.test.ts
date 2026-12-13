import test from "node:test";
import assert from "node:assert/strict";
import { createResource } from "@rivunex/core";

test("one consumer can leave a shared request", async () => {
  let calls = 0;
  const first = new AbortController();
  const resource = createResource(async (key: string, signal) => {
    calls++;
    await Promise.resolve();
    signal.throwIfAborted();
    return key;
  });
  const a = resource.load("x", first.signal);
  const b = resource.load("x");
  first.abort();
  await assert.rejects(a, { name: "AbortError" });
  assert.equal(await b, "x");
  assert.equal(calls, 1);
  await resource.load("x");
  assert.equal(calls, 2);
});

test("last consumer aborts the loader and stale results cannot overwrite a new value", async () => {
  let finish!: (v: string) => void;
  let active!: AbortSignal;
  const resource = createResource(
    async (_: string, signal) => {
      if (active) return "fresh";
      active = signal;
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    },
    { ttlMs: 10000 },
  );
  const controller = new AbortController();
  const old = resource.load("x", controller.signal);
  controller.abort();
  assert.ok(active.aborted);
  await assert.rejects(old, { name: "AbortError" });
  await assert.rejects(resource.load("x", controller.signal), { name: "AbortError" });
  assert.equal(await resource.load("x"), "fresh");
  finish("old");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await resource.load("x"), "fresh");
});

test("expiration, least recently used eviction and per-instance isolation", async (t) => {
  let now = 100;
  t.mock.method(Date, "now", () => now);
  let calls = 0;
  const make = () => createResource(async (_: string) => ++calls, { ttlMs: 10, maxEntries: 2 });
  const r = make();
  assert.equal(await r.load("a"), 1);
  assert.equal(await r.load("b"), 2);
  assert.equal(await r.load("a"), 1);
  assert.equal(await r.load("c"), 3);
  assert.equal(await r.load("b"), 4);
  assert.equal(await make().load("b"), 5);
  now += 10;
  assert.equal(await r.load("b"), 6);
  r.invalidate("b");
  assert.equal(await r.load("b"), 7);
  r.clear();
  assert.equal(await r.load("b"), 8);
});

test("invalidation rejects all subscribers and clear cancels remaining keys", async () => {
  const signals: AbortSignal[] = [];
  const r = createResource((_: string, s) => {
    signals.push(s);
    return new Promise<void>(() => {});
  });
  const results = Promise.all(
    ["a", "a", "b"].map((key) => assert.rejects(r.load(key), { name: "AbortError" })),
  );
  r.invalidate("a");
  assert.deepEqual(
    signals.map((s) => s.aborted),
    [true, false],
  );
  r.clear();
  await results;
  assert.ok(signals.every((s) => s.aborted));
});

test("retries are shared, bounded and filtered, and failures are never cached", async () => {
  let calls = 0;
  const r = createResource(
    async (_: string) => {
      if (++calls < 3) throw Error("offline");
      return calls;
    },
    { ttlMs: 100, retries: 3, retryDelayMs: 0, shouldRetry: (_, attempt) => attempt === 1 },
  );
  await Promise.all([assert.rejects(r.load("x"), /offline/), assert.rejects(r.load("x"), /offline/)]);
  assert.equal(calls, 2);
  assert.equal(await r.load("x"), 3);
  const fail = createResource(
    async () => {
      calls++;
      throw Error("failed");
    },
    { retries: 1, retryDelayMs: 0 },
  );
  await assert.rejects(fail.load(1), /failed/);
  assert.equal(calls, 5);
  assert.throws(() => createResource(async () => 1, { retries: 11 }), RangeError);
});

test("abort interrupts the retry delay", async () => {
  const c = new AbortController();
  const r = createResource(
    async () => {
      throw Error("offline");
    },
    { retries: 2, retryDelayMs: 30000 },
  );
  const p = r.load("a", c.signal);
  await Promise.resolve();
  c.abort();
  await assert.rejects(p, { name: "AbortError" });
});
