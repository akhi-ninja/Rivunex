# @rivunex/offline

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/offline/) for context.

Experimental single-owner offline mutation queue, with asynchronous string storage contract, in-memory adapter and optional IndexedDB adapter. Use the same asynchronous storage shape with existing store persistence where appropriate. The queue stores a version-1 envelope, serializes enqueue/sync/recovery operations, persists attempts before sending and removes entries only after an applied result and successful persistence. Payloads are JSON-serialized snapshots; JSON serialization may normalize values and invoke custom serialization hooks, so callers must validate plain JSON data first. Corrupt or unsupported persisted envelopes are rejected, not silently erased.

```ts
import {createOfflineQueue} from "@rivunex/offline";
import {indexedDBStorage} from "@rivunex/offline/indexeddb";
const storage=await indexedDBStorage(indexedDB,"my-app-offline");
const queue=await createOfflineQueue({
  storage,key:"orders-user-scope",online:()=>navigator.onLine,
  send:sendValidatedMutation
});
await queue.enqueue({id:crypto.randomUUID(),operation:"updateOrder",payload:{id:"123"}});
await queue.sync();
```

The caller supplies a trusted operation dispatcher, authorization, input validation, connectivity check and stable unique mutation IDs. The server MUST implement durable idempotency scoped to the authenticated principal and operation. Delivery can repeat after cancellation, crash, ambiguous response or failed acknowledgment persistence. Not exactly-once delivery. Never reuse IDs for different payloads. Conflicts block FIFO until explicit discard or retry; changed payloads require a fresh ID. Retries are caller-triggered, bounded by persisted attempts, with no automatic timers or background worker. Cancellation is cooperative and cannot undo remote work. Status and queue readers are reactive. The application decides when to synchronize and how to implement optimistic UI or domain-specific conflict resolution.

One active owner per storage key is required; no cross-tab/process locking, distributed consistency, encryption, secure native storage, automatic migrations, service worker, network adapter or background synchronization. Isolate queues by user and clear sensitive local data according to application policy. IndexedDB operations await transaction completion; actual browser IndexedDB integration remains unverified, and tests exercise the memory adapter only. Native platforms can implement the async storage contract. No native OS storage adapters yet.
