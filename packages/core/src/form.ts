import { batch, computed, signal } from "@rivunex/reactivity";

export interface FormField<T extends string | boolean> {
  value: () => T;
  set: (value: T) => void;
  touched: () => boolean;
  touch: () => void;
  dirty: () => boolean;
  error: () => string;
}
type Fields = Record<string, string | boolean>;
type Values<T extends Fields> = { readonly [K in keyof T]: T[K] extends boolean ? boolean : string };
export interface FormOptions<T extends Fields> {
  validate?: (values: Values<T>) => Partial<Record<keyof T, string>>;
  onSubmit: (values: Values<T>, signal: AbortSignal) => void | Promise<void>;
}

export function createForm<T extends Fields>(initial: T, options: FormOptions<NoInfer<T>>) {
  const defaults = Object.freeze({ ...initial }) as Values<T>;
  const keys = Object.keys(defaults) as (keyof T)[];
  for (const value of Object.values(defaults)) {
    if (typeof value !== "string" && typeof value !== "boolean")
      throw new TypeError("Form values must be strings or booleans");
  }
  const data = signal(defaults);
  const touched = signal<ReadonlySet<keyof T>>(new Set());
  const errors = computed<Partial<Record<keyof T, string>>>(() => options.validate?.(data()) ?? {});
  function message(key: keyof T) {
    const issues = errors();
    return Object.hasOwn(issues, key) ? (issues[key] ?? "") : "";
  }
  const valid = computed(() => keys.every((k) => !message(k)));
  const dirty = computed(() => keys.some((k) => data()[k] !== defaults[k]));
  const submitting = signal(false);
  const failure = signal<unknown>(undefined);
  let active: AbortController | undefined;

  function field<K extends keyof T>(key: K): FormField<Values<T>[K]> {
    if (!Object.hasOwn(defaults, key)) throw new Error("Unknown form field");
    return {
      value: () => data()[key],
      set(value) {
        if (typeof value !== typeof defaults[key]) throw new TypeError("Invalid field value");
        if (data()[key] === value) return;
        batch(() => {
          failure.set(undefined);
          data.set(Object.freeze({ ...data(), [key]: value }) as Values<T>);
        });
      },
      touched: () => touched().has(key),
      touch() {
        if (!touched().has(key)) touched.set(new Set(touched()).add(key));
      },
      dirty: () => data()[key] !== defaults[key],
      error: () => (touched().has(key) ? message(key) : ""),
    };
  }
  function cancel() {
    const previous = active;
    active = undefined;
    submitting.set(false);
    previous?.abort();
  }
  function reset() {
    batch(() => {
      cancel();
      failure.set(undefined);
      touched.set(new Set());
      data.set(defaults);
    });
  }
  async function submit(): Promise<boolean> {
    if (active) return false;
    const request = new AbortController();
    active = request;
    let snapshot = data();
    try {
      batch(() => {
        touched.set(new Set(keys));
        failure.set(undefined);
      });
      if (active !== request || !valid()) return false;
      snapshot = data();
      submitting.set(true);
      if (active !== request) return false;
      await options.onSubmit(snapshot, request.signal);
      return active === request;
    } catch (error) {
      if (active === request && snapshot === data()) failure.set(error);
      return false;
    } finally {
      if (active === request) {
        active = undefined;
        submitting.set(false);
      }
    }
  }
  return {
    field,
    values: () => data(),
    valid: () => valid(),
    dirty: () => dirty(),
    submitting: () => submitting(),
    submitError: () => failure(),
    submit,
    reset,
    cancel,
  };
}
