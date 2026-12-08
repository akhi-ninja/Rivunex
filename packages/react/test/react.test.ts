import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createStore } from "@rivunex/store";
import { useRivunexStore, useRivunexSelector } from "../src/index.ts";
test("SSR uses supplied snapshot for whole store and selector", () => {
  const store = createStore(() => ({ n: 9 }));
  const snapshot = { n: 2 };
  function View() {
    const state = useRivunexStore(store, () => snapshot);
    const n = useRivunexSelector(store, s => s.n * 2, Object.is, () => snapshot);
    return createElement("div", null, state.n + ":" + n);
  }
  assert.equal(renderToString(createElement(View)), "<div>2:4</div>");
});
