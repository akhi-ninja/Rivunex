import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  createRuntimeInspector, errorBoundary, formatRuntimeDiagnostic, fragment,
  lazy, mount, Suspense, text, type RuntimeDiagnostic,
} from "@rivunex/runtime-dom";

const root = () => new JSDOM("<main></main>").window.document.querySelector("main")!;
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

test("labelled mount failures share a bounded history across retries", () => {
  const inspector = createRuntimeInspector(2);
  const parent = root();
  let retryPanel!: () => void;
  const panel = (name: string) => errorBoundary(
    () => { throw Error("private details"); },
    (_, retry) => { retryPanel = retry; return text("Retry"); },
    { onDiagnostic: inspector.forComponent(name) }
  );
  const stop = mount(parent, () => fragment([panel("Left"), panel("Right")]), {});
  const initial = inspector.snapshot();
  assert.deepEqual(initial.map(e => e.component), ["Left", "Right"]);
  retryPanel();
  const history = inspector.snapshot();
  assert.deepEqual(history.map(e => [e.component, e.attempt]), [["Right", 1], ["Right", 2]]);
  assert.match(history[0].hint, /mount hooks/);
  assert.doesNotMatch(JSON.stringify(history), /private details/);
  assert.ok(Object.isFrozen(history) && Object.isFrozen(history[0]));
  inspector.clear();
  assert.equal(inspector.snapshot().length, 0);
  assert.equal(initial[0].component, "Left");
  assert.equal(parent.textContent, "RetryRetry");
  stop();
});

test("async and lazy failures identify the failing stage and preserve recovery", async () => {
  const inspector = createRuntimeInspector();
  const parent = root();
  const Chart = lazy(async () => { throw Error("internal URL"); }, {
    onDiagnostic: inspector.forComponent("Dashboard.Chart")
  });
  const stop = mount(parent, () => fragment([
    Suspense({
      load: async () => "private data",
      ready: value => { throw Error(value); },
      error: () => { throw Error("broken fallback"); },
      onDiagnostic: inspector.forComponent("Feed")
    }),
    Chart({})
  ]), {});
  await tick();
  assert.deepEqual(inspector.snapshot().map(e => [e.component, e.phase]), [
    ["Feed", "ready"], ["Feed", "fallback"], ["Dashboard.Chart", "load"]
  ]);
  assert.equal(parent.textContent, "Unable to load contentUnable to load content");
  stop();
});

test("inspectors are independent and copy only diagnostic fields", () => {
  const a = createRuntimeInspector(), b = createRuntimeInspector();
  const event = { boundary: "async", phase: "cleanup", attempt: 2, props: "private" } as const;
  const record = a.forComponent("Details");
  record(event);
  assert.deepEqual(Object.keys(a.snapshot()[0]).sort(), ["attempt", "boundary", "component", "hint", "phase"]);
  assert.equal(b.snapshot().length, 0);
  a.clear();
  record(event);
  assert.equal(a.snapshot().length, 1);
  for (const phase of ["cleanup", "fallback"] as const) {
    const hint = (boundary: RuntimeDiagnostic["boundary"]) => formatRuntimeDiagnostic({ boundary, phase, attempt: 1 });
    assert.notEqual(hint("mount"), hint("async"));
  }
});

test("invalid limits and labels fail when configuring the inspector", () => {
  for (const limit of [0, -1, NaN, 1.5, Infinity, 1001]) {
    assert.throws(() => createRuntimeInspector(limit), RangeError);
  }
  for (const label of ["", "a".repeat(81), "https://example.org", "user@example.org", "line\nbreak"]) {
    assert.throws(() => createRuntimeInspector().forComponent(label), TypeError);
  }
});
