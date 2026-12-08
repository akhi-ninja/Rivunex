import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "@rivunex/store";
import { bindRivunexSelector } from "@rivunex/angular";
test("Angular signal binding updates and disposes", () => {
  const store = createStore(() => ({ n: 0 }));
  const binding = bindRivunexSelector(store, s => s.n);
  store.setState({ n: 2 }); assert.equal(binding.state(),2);
  binding.dispose(); store.setState({ n: 3 }); assert.equal(binding.state(),2);
});
