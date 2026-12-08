import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "@rivunex/store";
import { toReadable } from "@rivunex/svelte";
test("Svelte readable emits initial and selected changes", () => {
  const store = createStore(() => ({ n: 0, other: 0 }));
  const values: number[] = [];
  const stop = toReadable(store, s => s.n).subscribe(v => values.push(v));
  store.setState({ n: 0, other: 1 });
  store.setState({ n: 2, other: 1 });
  stop(); store.setState({ n: 3, other: 1 });
  assert.deepEqual(values,[0,2]);
});
