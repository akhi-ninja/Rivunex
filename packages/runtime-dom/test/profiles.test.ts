import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { instantiate, signal } from "@rivunex/core";
import { child, createRuntimeInspector, element, fragment, mount, mountRuntimePanel, text } from "@rivunex/runtime-dom";

test("profiles show nested instances and count actual reads with unchanged previews", async () => {
  const { window } = new JSDOM("<main></main>");
  const host = window.document.querySelector("main")!;
  const inspector = createRuntimeInspector();
  const remove = mountRuntimePanel(window.document.body, inspector);
  const shadow = window.document.body.lastElementChild!.shadowRoot!;
  const count = signal(0);
  let reads = 0;
  const Badge = inspector.profile("Badge", () => text(inspector.trackBinding("Badge", "parity", () => {
    reads++;
    return count() % 2;
  })));
  const App = inspector.profile("App", () => element("section", {}, [
    child(Badge, {}), child(Badge, {})
  ]));
  const stop = mount(host, App, {});
  const initial = inspector.components();
  assert.deepEqual(initial.map(p => [p.id, p.parentId, p.name]), [
    [1, null, "App"], [2, 1, "Badge"], [3, 1, "Badge"]
  ]);
  assert.ok(Object.isFrozen(initial) && Object.isFrozen(initial[1]));
  count.set(2);
  count.set(3);
  await Promise.resolve();
  assert.equal(host.textContent, "11");
  assert.equal(reads, 6);
  assert.equal(initial[1].reads, 1);
  assert.deepEqual(inspector.components().map(p => [p.reads, p.unchanged]), [[0,0],[3,1],[3,1]]);
  assert.ok(inspector.components().every(p => p.readMs >= 0 && p.setupMs >= 0));
  assert.equal(shadow.querySelectorAll("ul > li > ul > li").length, 2);
  assert.match(shadow.querySelector("ul")!.textContent!, /3 reads · 1 unchanged/);
  stop();
  await Promise.resolve();
  assert.equal(shadow.querySelector("ul li"), null);
  assert.deepEqual(inspector.components(), []);
  remove();
  window.close();
});

test("failed setup releases its slot and overflow components still run", () => {
  const inspector = createRuntimeInspector(1);
  const failure = new Error("setup");
  const Broken = inspector.profile("Broken", () => { throw failure; });
  assert.throws(() => instantiate(Broken, {}), error => error === failure);
  assert.equal(inspector.components().length, 0);
  const Item = inspector.profile("Item", () => 42);
  const first = instantiate(Item, {});
  const second = instantiate(Item, {});
  assert.equal(second.output, 42);
  assert.equal(inspector.components().length, 1);
  first.dispose();
  const third = instantiate(Item, {});
  assert.equal(inspector.components().length, 1);
  second.dispose();
  third.dispose();
  assert.deepEqual(inspector.components(), []);
});

test("inspectors stay isolated and skip unprofiled intermediary owners", () => {
  const a = createRuntimeInspector(), b = createRuntimeInspector();
  const leaf = a.profile("Leaf", () => text("ok"));
  const other = b.profile("Other", () => child(leaf, {}));
  const root = a.profile("Root", () => fragment([child(other, {})]));
  const { window } = new JSDOM("<main></main>");
  const stop = mount(window.document.querySelector("main")!, root, {});
  assert.deepEqual(a.components().map(p => p.parentId), [null, 1]);
  assert.deepEqual(b.components().map(p => p.parentId), [null]);
  stop();
  window.close();
});
