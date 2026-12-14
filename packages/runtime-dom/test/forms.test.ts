import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createForm } from "@rivunex/core";
import { bindForm, bindField, element, mount, text } from "@rivunex/runtime-dom";
const root = () => new JSDOM("<main></main>").window.document.querySelector("main")!;

test("text composition, blur, error associations and cleanup", () => {
  const el = root();
  const f = createForm(
    { name: "" },
    { validate: (v) => ({ name: v.name ? "" : "Required" }), onSubmit: () => {} },
  );
  const field = f.field("name");
  const stop = mount(el, () => element("textarea", bindField(field, "issue")), {});
  const input = el.querySelector("textarea")!;
  const fire = (name: string) => input.dispatchEvent(new el.ownerDocument.defaultView!.Event(name));
  fire("blur");
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(input.getAttribute("aria-describedby"), "issue");
  fire("compositionstart");
  input.value = "東京";
  fire("input");
  assert.equal(field.value(), "");
  fire("compositionend");
  assert.equal(field.value(), "東京");
  assert.equal(input.hasAttribute("aria-describedby"), false);
  field.set("new");
  assert.equal(input.value, "new");
  stop();
  input.value = "old";
  fire("input");
  assert.equal(field.value(), "new");
});

test("select, radio buttons and checkbox stay in sync through reset", () => {
  const el = root();
  const f = createForm({ choice: "b", ok: true }, { onSubmit: () => {} });
  const choice = f.field("choice");
  const stop = mount(
    el,
    () =>
      element("form", bindForm(f), [
        element(
          "select",
          bindField(choice),
          ["a", "b"].map((value) => element("option", { attrs: { value } }, [text(value)])),
        ),
        ...["a", "b"].map((value) =>
          element("input", { ...bindField(choice), attrs: { type: "radio", name: "choice", value } }),
        ),
        element("input", { ...bindField(f.field("ok")), attrs: { type: "checkbox" } }),
      ]),
    {},
  );
  const select = el.querySelector("select")!;
  const [a, b, box] = el.querySelectorAll("input");
  assert.equal(select.value, "b");
  assert.ok(b.checked);
  a.click();
  assert.equal(select.value, "a");
  box.click();
  assert.equal(f.values().ok, false);
  select.value = "b";
  select.dispatchEvent(new el.ownerDocument.defaultView!.Event("change"));
  assert.ok(b.checked);
  a.click();
  el.querySelector("form")!.reset();
  assert.ok(box.checked && b.checked);
  assert.equal(select.value, "b");
  assert.equal(f.dirty(), false);
  stop();
});

test("submit prevents navigation and removal cancels work", () => {
  const el = root();
  let request!: AbortSignal;
  const f = createForm(
    { value: "" },
    {
      onSubmit: (_, s) => {
        request = s;
        return new Promise<void>(() => {});
      },
    },
  );
  const stop = mount(el, () => element("form", bindForm(f)), {});
  const event = new el.ownerDocument.defaultView!.Event("submit", { cancelable: true });
  assert.equal(el.querySelector("form")!.dispatchEvent(event), false);
  assert.ok(f.submitting());
  stop();
  assert.ok(request.aborted);
  assert.equal(f.submitting(), false);
});

test("incompatible controls fail at mount", () => {
  const el = root();
  const f = createForm({ ok: false }, { onSubmit: () => {} });
  assert.throws(
    () => mount(el, () => element("input", bindField(f.field("ok"))), {}),
    /Unsupported control/,
  );
  assert.equal(el.childNodes.length, 0);
});
