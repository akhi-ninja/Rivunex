# Advanced store utilities

All helpers are optional and platform independent.

- `transaction(store, draft => { ... })`: synchronous staged single-store replacement; no intermediate notifications. Use pure immutable updaters and never access or mutate the source store inside the callback. Middleware runs once at commit. Not a multi-store or database transaction; listener errors can occur after commit.
- `createHistory(store, limit)`: bounded undo/redo of immutable snapshot references. Middleware can reject or transform restores; transformed restores invalidate history. Dispose when finished. No deep cloning.
- `optimisticUpdate(store, update, request)`: apply a local change and await a request; on failure restore the prior snapshot only when there was no intervening notification or replacement. Conflicts require application reconciliation. Middleware, destroyed stores and subscriber failures may throw. Not a distributed transaction.
- `createStoreRegistry()`: explicit per-request registry, snapshot and decoder-validated restore. Registry does not own store lifetimes. All decoders run before sequential commits; commits are not atomic across stores. Never serialize secrets; callers must safely escape data embedded in HTML.
- `persistStoreAsync(store, options)`: asynchronous storage adapter, version-aware decoding, serialized writes and local-write-wins hydration. Await ready before using loaded state and flush before shutdown. Dispose prevents new writes but does not cancel queued writes. Error handler should not throw in normal use. No cross-tab/device synchronization or encryption.

These utilities remain experimental. Benchmarks, framework integration and native storage testing are pending.
