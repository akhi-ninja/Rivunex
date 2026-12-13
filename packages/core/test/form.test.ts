import { test } from "node:test";
import assert from "node:assert/strict";
import { createForm } from "@rivunex/core";

test("validation can compare fields and errors appear on touch or submit", async () => {
  let calls = 0;
  const f = createForm(
    { email: "", confirm: "" },
    {
      validate: (v) => ({
        email: v.email ? "" : "Required",
        confirm: v.email === v.confirm ? "" : "Mismatch",
      }),
      onSubmit: () => {
        calls++;
      },
    },
  );
  const email = f.field("email"),
    confirm = f.field("confirm");
  assert.equal(f.valid(), false);
  assert.equal(email.error(), "");
  email.touch();
  assert.equal(email.error(), "Required");
  email.set("a");
  assert.equal(confirm.error(), "");
  assert.equal(await f.submit(), false);
  assert.equal(calls, 0);
  assert.equal(confirm.error(), "Mismatch");
  confirm.set("a");
  assert.ok(f.valid());
  assert.ok(f.dirty());
  assert.equal(await f.submit(), true);
  assert.equal(calls, 1);
  f.reset();
  assert.equal(confirm.touched(), false);
  assert.equal(email.dirty(), false);
  assert.equal(f.dirty(), false);
});

test("a pending submit owns a frozen snapshot and blocks duplicates", async () => {
  let finish!: () => void;
  let calls = 0;
  const f = createForm(
    { enabled: false },
    {
      onSubmit: async (v) => {
        calls++;
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        assert.ok(Object.isFrozen(v));
        assert.equal(v.enabled, false);
      },
    },
  );
  const pending = f.submit();
  f.field("enabled").set(true);
  assert.ok(f.submitting());
  assert.equal(await f.submit(), false);
  assert.equal(calls, 1);
  finish();
  assert.equal(await pending, true);
  assert.equal(f.values().enabled, true);
  assert.equal(f.submitting(), false);
});

test("reset cancels the active save and a stale failure leaves the next one alone", async () => {
  const jobs: { signal: AbortSignal; resolve: () => void; reject: (err: unknown) => void }[] = [];
  const f = createForm(
    { name: "" },
    {
      onSubmit: (_, signal) =>
        new Promise<void>((resolve, reject) => jobs.push({ resolve, reject, signal })),
    },
  );
  const old = f.submit();
  f.reset();
  assert.ok(jobs[0].signal.aborted);
  const next = f.submit();
  jobs[0].reject(Error("stale"));
  assert.equal(await old, false);
  assert.ok(f.submitting());
  assert.equal(f.submitError(), undefined);
  jobs[1].resolve();
  assert.equal(await next, true);
});

test("submission errors can be cleared and retried", async () => {
  const problem = Error("offline");
  const f = createForm(
    { name: "" },
    {
      onSubmit: (v) => {
        if (!v.name) throw problem;
      },
    },
  );
  assert.equal(await f.submit(), false);
  assert.equal(f.submitError(), problem);
  f.field("name").set("Jo");
  assert.equal(f.submitError(), undefined);
  assert.equal(await f.submit(), true);
});

test("a failure for an older snapshot does not mark edited values as failed", async () => {
  const form = createForm({ name: "old" }, {
    onSubmit: async () => { throw Error("Name taken"); },
  });
  const pending = form.submit();
  form.field("name").set("new");
  assert.equal(await pending, false);
  assert.equal(form.submitError(), undefined);
  assert.equal(form.values().name, "new");
});
