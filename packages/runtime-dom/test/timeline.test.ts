import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { instantiate, signal } from "@rivunex/core";
import { createRuntimeInspector, mountRuntimePanel, text, mount } from "@rivunex/runtime-dom";

test("report captures individual successful calls without values, props or errors", () => {
  const inspector = createRuntimeInspector(5, 0);
  let fail = false;
  const Card = inspector.profile("Card", (props: { title: string }) =>
    inspector.trackBinding("Card", "title", () => {
      if (fail) throw Error("private error");
      return props.title;
    }));
  const card = instantiate(Card, { title: "private string" });
  card.output();
  card.output();
  fail = true;
  assert.throws(card.output, /private error/);
  card.dispose();
  const report = inspector.profileReport();
  assert.deepEqual(report.samples.map(s => s.phase), ["setup", "read", "read"]);
  assert.equal(report.samples[1].binding, "title");
  assert.ok(report.samples.every(s => s.slow && s.durationMs >= 0 && s.startMs >= 0));
  assert.ok(Object.isFrozen(report) && Object.isFrozen(report.samples) && Object.isFrozen(report.samples[0]));
  assert.doesNotMatch(JSON.stringify(report), /private/);
  inspector.clearTimeline();
  assert.equal(inspector.profileReport().samples.length, 0);
  assert.equal(report.samples.length, 3);
});

test("bounded timeline is independent of live metrics and diagnostic history", () => {
  const inspector = createRuntimeInspector(2, Number.MAX_VALUE);
  const instance = instantiate(inspector.profile("List", () =>
    inspector.trackBinding("List", "total", () => 7)), {});
  inspector.forComponent("List")({ phase: "ready", boundary: "async", attempt: 1 });
  instance.output();
  instance.output();
  const report = inspector.profileReport();
  assert.equal(report.dropped, 1);
  assert.deepEqual(report.samples.map(s => [s.phase, s.slow]), [["read", false], ["read", false]]);
  inspector.clearTimeline();
  assert.equal(inspector.profileReport().dropped, 0);
  assert.equal(inspector.components()[0].reads, 2);
  assert.equal(inspector.snapshot().length, 1);
  instance.output();
  inspector.clear();
  assert.equal(inspector.profileReport().samples.length, 1);
  instance.dispose();
  for (const threshold of [-1, NaN, Infinity]) {
    assert.throws(() => createRuntimeInspector(10, threshold), RangeError);
  }
  assert.equal(createRuntimeInspector().profileReport().slowMs, 16);
});

test("slow badges follow retained samples and clear without unmounting the application", async () => {
  const { window } = new JSDOM("<main></main>");
  const inspector = createRuntimeInspector(5, 0);
  const count = signal(1);
  const stop = mount(window.document.querySelector("main")!, inspector.profile("App", () =>
    text(inspector.trackBinding("App", "count", count))), {});
  const remove = mountRuntimePanel(window.document.body, inspector);
  const shadow = window.document.body.lastElementChild!.shadowRoot!;
  const timeline = shadow.querySelector("ol[aria-label='Performance samples']")!;
  timeline.closest("details")!.open = true;
  count.set(2);
  await Promise.resolve();
  assert.equal(timeline.querySelectorAll("meter").length, 3);
  assert.equal(shadow.querySelector("ul mark")!.textContent, "Slow");
  const clear = Array.from(shadow.querySelectorAll("button")).find(b => b.textContent === "Clear timeline")!;
  clear.click();
  await Promise.resolve();
  assert.equal(shadow.querySelector("ul mark"), null);
  assert.equal(timeline.children.length, 0);
  count.set(3);
  await Promise.resolve();
  assert.equal(timeline.children.length, 1);
  assert.equal(window.document.querySelector("main")!.textContent, "3");
  remove();
  stop();
  window.close();
});
