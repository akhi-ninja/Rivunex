import { untrack } from "@rivunex/reactivity";

export interface ResourceOptions {
  /** Successful results are retained for this many milliseconds. Default 0. */
  ttlMs?: number;
  /** Maximum number of completed entries, most recently used first. Default 100. */
  maxEntries?: number;
  /** Extra attempts after a failure. Default 0. */
  retries?: number;
  retryDelayMs?: number;
  shouldRetry?: (error: unknown, failedAttempt: number) => boolean;
}

export interface Resource<K, V> {
  load(key: K, signal?: AbortSignal): Promise<V>;
  invalidate(key: K): void;
  clear(): void;
}

type Waiter<V> = {
  resolve(value: V): void;
  reject(error: unknown): void;
  detach(): void;
};
type RequestGroup<V> = { controller: AbortController; waiters: Set<Waiter<V>> };

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}

/** Independent request and value caches. Create one per server request or user session. */
export function createResource<K, V>(
  loader: (key: K, signal: AbortSignal) => Promise<V>,
  options: ResourceOptions = {},
): Resource<K, V> {
  const { ttlMs = 0, maxEntries = 100, retries = 0, retryDelayMs = 250, shouldRetry } = options;
  for (const [name, n] of Object.entries({ ttlMs, maxEntries, retries, retryDelayMs })) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("Invalid " + name);
  }
  if (retries > 10 || retryDelayMs > 30000) throw new RangeError("Retry policy exceeds limits");
  const values = new Map<K, { value: V; expires: number }>();
  const pending = new Map<K, RequestGroup<V>>();

  function settle(key: K, group: RequestGroup<V>, result: { value: V } | { error: unknown }): void {
    if (pending.get(key) !== group) return;
    pending.delete(key);
    if ("value" in result && ttlMs && maxEntries) {
      values.set(key, { value: result.value, expires: Date.now() + ttlMs });
      if (values.size > maxEntries) values.delete(values.keys().next().value!);
    }
    for (const waiter of group.waiters) {
      waiter.detach();
      if ("value" in result) waiter.resolve(result.value);
      else waiter.reject(result.error);
    }
    group.waiters.clear();
  }

  async function run(key: K, signal: AbortSignal): Promise<V> {
    for (let attempt = 1; ; attempt++) {
      signal.throwIfAborted();
      try {
        return await untrack(() => loader(key, signal));
      } catch (error) {
        if (signal.aborted || attempt > retries || (shouldRetry && !shouldRetry(error, attempt)))
          throw error;
        signal.throwIfAborted();
        await pause(Math.min(30000, retryDelayMs * 2 ** (attempt - 1)), signal);
      }
    }
  }

  function load(key: K, signal?: AbortSignal): Promise<V> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const cached = values.get(key);
    if (cached) {
      values.delete(key);
      if (cached.expires > Date.now()) {
        values.set(key, cached);
        return Promise.resolve(cached.value);
      }
    }
    const existing = pending.get(key);
    const group = existing ?? { controller: new AbortController(), waiters: new Set<Waiter<V>>() };
    if (!existing) pending.set(key, group);
    const promise = new Promise<V>((resolve, reject) => {
      const abort = () => {
        if (!group.waiters.delete(waiter)) return;
        reject(signal!.reason);
        if (!group.waiters.size && pending.get(key) === group) {
          pending.delete(key);
          group.controller.abort();
        }
      };
      const waiter: Waiter<V> = {
        resolve,
        reject,
        detach: () => signal?.removeEventListener("abort", abort),
      };
      group.waiters.add(waiter);
      signal?.addEventListener("abort", abort, { once: true });
    });
    if (!existing) {
      void run(key, group.controller.signal).then(
        (value) => settle(key, group, { value }),
        (error) => settle(key, group, { error }),
      );
    }
    return promise;
  }

  function invalidate(key: K): void {
    values.delete(key);
    const group = pending.get(key);
    if (!group) return;
    settle(key, group, { error: new DOMException("Resource invalidated", "AbortError") });
    group.controller.abort();
  }
  return {
    load,
    invalidate,
    clear() {
      values.clear();
      for (const key of [...pending.keys()]) invalidate(key);
    },
  };
}
