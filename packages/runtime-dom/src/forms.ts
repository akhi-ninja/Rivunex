import { effect, onDispose, type FormField } from "@rivunex/core";
import type { ElementOptions } from "./index.js";

export function bindForm(form: {
  submit(): Promise<boolean>;
  reset(): void;
  cancel(): void;
}): ElementOptions {
  return {
    attrs: { novalidate: true },
    ref(node) {
      if (node) onDispose(form.cancel);
    },
    events: {
      submit(event) {
        event.preventDefault();
        void form.submit();
      },
      reset(event) {
        event.preventDefault();
        form.reset();
      },
    },
  };
}

export function bindField(
  field: FormField<string> | FormField<boolean>,
  errorId?: string,
): ElementOptions {
  return {
    bindings: {
      "aria-invalid": () => Boolean(field.error()),
      ...(errorId ? { "aria-describedby": () => (field.error() ? errorId : null) } : {}),
    },
    ref(node) {
      if (!node) return;
      const control = node as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
      const checkbox = control.type === "checkbox";
      const radio = control.type === "radio";
      if (
        ![
          "text",
          "email",
          "url",
          "password",
          "search",
          "tel",
          "textarea",
          "select-one",
          "radio",
          "checkbox",
        ].includes(control.type) ||
        checkbox !== (typeof field.value() === "boolean")
      )
        throw new TypeError("Unsupported control or field type");
      let composing = false;
      const update = () => {
        if (composing) return;
        if (checkbox) (field as FormField<boolean>).set((control as HTMLInputElement).checked);
        else if (!radio || (control as HTMLInputElement).checked)
          (field as FormField<string>).set(control.value);
      };
      const start = () => {
        composing = true;
      };
      const end = () => {
        composing = false;
        update();
      };
      const change = checkbox || radio || control.type === "select-one" ? "change" : "input";
      control.addEventListener(change, update);
      control.addEventListener("blur", field.touch);
      control.addEventListener("compositionstart", start);
      control.addEventListener("compositionend", end);
      onDispose(() => {
        control.removeEventListener(change, update);
        control.removeEventListener("blur", field.touch);
        control.removeEventListener("compositionstart", start);
        control.removeEventListener("compositionend", end);
      });
      // Refs run after option children have been inserted.
      effect(() => {
        const value = field.value();
        if (radio || checkbox)
          (control as HTMLInputElement).checked = radio ? value === control.value : value === true;
        else if (!composing && control.value !== value) control.value = String(value);
      });
    },
  };
}
