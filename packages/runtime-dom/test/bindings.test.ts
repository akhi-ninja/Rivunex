import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { batch, instantiate, signal } from "@rivunex/core";
import { createRuntimeInspector, mountRuntimePanel, mount, text } from "@rivunex/runtime-dom";

test("an observed text binding tracks displayed changes without extra reads", async () => {
  const { window } = new JSDOM("<main></main>");
  const host = window.document.querySelector("main")!;
  const inspector = createRuntimeInspector();
  const close = mountRuntimePanel(window.document.body, inspector);
  const shadow = window.document.body.lastElementChild!.shadowRoot!;
  const count = signal(0);
  let reads = 0;
  const stop = mount(host, () => text(inspector.trackBinding("Counter", "count", () => {
    reads++;
    return count();
  })), {});
  assert.equal(reads, 1);
  batch(() => { count.set(1); count.set(2); });
  await Promise.resolve();
  assert.equal(reads, 2);
  assert.equal(host.textContent, "2");
  assert.deepEqual(inspector.bindings(), [
    { component: "Counter", name: "count", previous: "0", current: "2", changes: 1 }
  ]);
  assert.match(shadow.querySelector("dd")!.textContent!, /0 → 2/);
  inspector.clear();
  assert.equal(inspector.bindings().length, 1);
  stop();
  await Promise.resolve();
  assert.equal(shadow.querySelector("dd"), null);
  assert.equal(inspector.bindings().length, 0);
  count.set(3);
  assert.equal(reads, 2);
  close();
  window.close();
});

test("same labels have independent lifetimes and capacity is reclaimed on disposal", () => {
  const inspector = createRuntimeInspector(2);
  const setup = (value: string) => instantiate(() =>
    inspector.trackBinding("Row", "name", () => value), {});
  const a = setup("A"), b = setup("B"), c = setup("C");
  assert.equal(inspector.bindings().length, 0);
  a.output();
  b.output();
  assert.equal(c.output(), "C");
  assert.equal(inspector.bindings().length, 2);
  a.dispose();
  a.output();
  c.output();
  assert.deepEqual(inspector.bindings().map(row => row.current), ['"B"', '"C"']);
  b.dispose();
  c.dispose();
  assert.equal(inspector.bindings().length, 0);
});

test("previews never traverse objects and failed reads retain the last displayed value", () => {
  const inspector = createRuntimeInspector();
  const secret = { toString() { throw Error("should not run"); } };
  let fail = false;
  const instance = instantiate(() => inspector.trackBinding("User", "data", () => {
    if (fail) throw Error("read failed");
    return secret;
  }), {});
  assert.equal(instance.output(), secret);
  instance.output();
  fail = true;
  assert.throws(instance.output, /read failed/);
  const snapshot = inspector.bindings();
  assert.ok(Object.isFrozen(snapshot) && Object.isFrozen(snapshot[0]));
  assert.equal(snapshot[0].current, "[hidden]");
  assert.equal(snapshot[0].changes, 0);
  instance.dispose();
});
