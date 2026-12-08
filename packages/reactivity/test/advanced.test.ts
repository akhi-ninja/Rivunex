import { test } from "node:test";
import assert from "node:assert/strict";
import { signal, computed, effect, batch, createScope, onCleanup, watch } from "@rivunex/reactivity";

test("computed is lazy and memoized", () => {
  const n = signal(2); let runs = 0;
  const c = computed(() => { runs++; return n() * 2; });
  assert.equal(runs, 0); assert.equal(c(), 4); assert.equal(c(), 4);
  assert.equal(runs, 1); n.set(3); assert.equal(runs, 1);
  assert.equal(c(), 6); assert.equal(runs, 2); c.dispose();
});
test("diamond dependencies are consistent within a batch", () => {
  const n = signal(1), a = computed(() => n() + 1), b = computed(() => n() * 2);
  const total = computed(() => a() + b());
  const seen: number[][] = [];
  const stop = effect(() => { seen.push([n(), a(), b(), total()]); });
  batch(() => { n.set(2); n.set(3); assert.equal(total(), 10); });
  assert.deepEqual(seen, [[1,2,2,4],[3,4,6,10]]);
  stop(); total.dispose(); a.dispose(); b.dispose();
});
test("computed switches dependencies", () => {
  const flag = signal(true), a = signal(1), b = signal(2); let runs = 0;
  const c = computed(() => { runs++; return flag() ? a() : b(); });
  assert.equal(c(),1); flag.set(false); assert.equal(c(),2);
  a.set(10); assert.equal(c(),2); assert.equal(runs,2); c.dispose();
});
test("scope disposes nested effects and cleanups", () => {
  const n = signal(0); const scope = createScope(); let runs = 0; let cleaned = 0;
  scope.run(() => {
    onCleanup(() => { cleaned++; });
    createScope().run(() => { effect(() => { n(); runs++; }); });
  });
  n.set(1); scope.dispose(); scope.dispose(); n.set(2);
  assert.equal(runs,2); assert.equal(cleaned,1);
  assert.throws(() => scope.run(() => {}), /disposed/);
});
test("nested effects do not accumulate across reruns", () => {
  const outer = signal(0), inner = signal(0); let runs = 0;
  const stop = effect(() => { outer(); effect(() => { inner(); runs++; }); });
  outer.set(1); inner.set(1); stop(); inner.set(2);
  assert.equal(runs,3);
});
test("watch suppresses unchanged values and cleans up", () => {
  const n = signal(0), unrelated = signal(0);
  const values: (number | undefined)[][] = []; let cleaned = 0;
  const scope = createScope();
  scope.run(() => watch(() => n() % 2, (v,p) => {
    unrelated(); values.push([v,p]); return () => { cleaned++; };
  }, { immediate: true }));
  n.set(2); unrelated.set(1); n.set(3); scope.dispose(); n.set(4);
  assert.deepEqual(values, [[0,undefined],[1,0]]); assert.equal(cleaned,2);
});
test("circular computed and writes during computation are rejected", () => {
  const a: () => number = computed(() => a());
  assert.throws(a, /Circular/);
  const n = signal(0), c = computed(() => { n.set(1); return n(); });
  assert.throws(c, /not allowed/); assert.equal(n(),0); c.dispose();
});
test("one failing effect does not prevent other queued effects", () => {
  const n = signal(0); let seen = 0;
  const a = effect(() => { if (n()) throw new Error("failure"); });
  const b = effect(() => { seen = n(); });
  assert.throws(() => n.set(1), /failure/); assert.equal(seen,1);
  a(); n.set(2); assert.equal(seen,2); b();
});
