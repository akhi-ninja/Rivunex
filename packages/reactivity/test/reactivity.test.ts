import { test } from "node:test";
import assert from "node:assert/strict";
import { signal, effect, computed, batch, untrack } from "@rivunex/reactivity";
test("signal updates and disposal", () => {
  const count = signal(0); const values: number[] = [];
  const stop = effect(() => { values.push(count()); });
  count.set(1); count.set(1); count.update(n => n + 1);
  stop(); count.set(3);
  assert.deepEqual(values, [0, 1, 2]);
});
test("batch and derived reads", () => {
  const a = signal(2), b = signal(3);
  const total = computed(() => a() * b());
  const values: number[] = [];
  const stop = effect(() => { values.push(total()); });
  batch(() => { a.set(4); b.set(5); assert.equal(total(), 20); });
  assert.deepEqual(values, [6, 20]); stop();
});
test("dynamic dependencies and cleanup", () => {
  const flag = signal(true), a = signal(1), b = signal(2);
  const values: number[] = []; let cleanups = 0;
  const stop = effect(() => { values.push(flag() ? a() : b()); return () => { cleanups++; }; });
  flag.set(false); a.set(9); b.set(8); stop();
  assert.deepEqual(values, [1, 2, 8]); assert.equal(cleanups, 3);
});
test("untracked reads", () => {
  const a = signal(0); let runs = 0;
  const stop = effect(() => { untrack(a); runs++; });
  a.set(1); assert.equal(runs, 1); stop();
});
