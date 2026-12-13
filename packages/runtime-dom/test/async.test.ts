import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { onMount, onDispose, signal, createResource } from "@rivunex/core";
import { mount, Suspense, lazy, element, text } from "@rivunex/runtime-dom";

const root = () => new JSDOM("<main></main>").window.document.querySelector("main")!;
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

test("signal changes abort old loads and late completions cannot replace newer UI", async () => {
  const el = root(),
    key = signal("a");
  const requests: { signal: AbortSignal; resolve: (value: string) => void }[] = [];
  let disposed = 0;
  const stop = mount(
    el,
    () =>
      Suspense<string>({
        load: (signal) => {
          key();
          return new Promise((resolve) => requests.push({ signal, resolve }));
        },
        pending: text("Wait"),
        ready: (value) => {
          onDispose(() => disposed++);
          return text(value);
        },
      }),
    {},
  );
  assert.equal(el.textContent, "Wait");
  key.set("b");
  assert.ok(requests[0].signal.aborted);
  requests[1].resolve("new");
  await tick();
  requests[0].resolve("old");
  await tick();
  assert.equal(el.textContent, "new");
  key.set("c");
  assert.equal(disposed, 1);
  stop();
  assert.ok(requests[2].signal.aborted);
  requests[2].resolve("late");
  await tick();
  assert.equal(el.childNodes.length, 0);
});

test("retry recovers from a failed request and a failed render", async () => {
  const el = root();
  let calls = 0;
  const report = createResource(async (key: string) => {
    if (++calls === 1) throw Error("offline");
    return key;
  });
  const stop = mount(
    el,
    () =>
      Suspense({
        load: (s) => report.load("ok", s),
        ready: (value) => {
          if (calls === 2) throw Error("render");
          return text(value);
        },
        error: (error, retry) => element("button", { events: { click: retry } }, [text(String(error))]),
      }),
    {},
  );
  for (const expected of ["Error: offline", "Error: render"]) {
    await tick();
    assert.equal(el.textContent, expected);
    el.querySelector("button")!.click();
  }
  await tick();
  assert.equal(el.textContent, "ok");
  stop();
});

test("lazy shares the import and each instance owns its hooks", async () => {
  let imports = 0,
    live = 0;
  const Panel = lazy<{ name: string }>(async () => {
    imports++;
    return {
      default: (props) => {
        onMount(() => {
          live++;
          return () => {
            live--;
          };
        });
        return text(props.name);
      },
    };
  });
  const a = root(),
    b = root();
  const stopA = mount(a, Panel, { name: "A" }),
    stopB = mount(b, Panel, { name: "B" });
  await tick();
  assert.equal(imports, 1);
  assert.equal(a.textContent, "A");
  assert.equal(b.textContent, "B");
  assert.equal(live, 2);
  stopA();
  assert.equal(live, 1);
  stopB();
  assert.equal(live, 0);
});

test("a rejected import can be retried and a disposed retry is inert", async () => {
  let attempts = 0,
    retry!: () => void;
  const Panel = lazy(
    async () => {
      if (++attempts === 1) throw Error("offline");
      return { default: () => text("loaded") };
    },
    {
      error: (_, again) => {
        retry = again;
        return text("failed");
      },
    },
  );
  const el = root();
  const stop = mount(el, Panel, {});
  await tick();
  assert.equal(el.textContent, "failed");
  retry();
  await tick();
  assert.equal(el.textContent, "loaded");
  stop();
  retry();
  assert.equal(el.childNodes.length, 0);
});
