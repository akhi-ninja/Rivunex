import { test } from "node:test";
import assert from "node:assert/strict";
import { effectScope } from "vue";
import { createStore } from "@rivunex/store";
import { useRivunexSelector } from "../src/index.ts";
test("Vue binding updates and stops with scope", () => {
  const store = createStore(() => ({ n: 0, other: 0 }));
  const scope = effectScope();
  const binding = scope.run(() => useRivunexSelector(store, s => s.n))!;
  store.setState({ n: 2, other: 1 });
  assert.equal(binding.state.value, 2);
  scope.stop();
  store.setState({ n: 3, other: 1 });
  assert.equal(binding.state.value, 2);
});
