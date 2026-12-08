# Vue adapter

`const { state, dispose } = useRivunexSelector(store, s => s.count)` returns a shallow ref and a disposer. Automatically unsubscribes inside Vue effect scopes. Outside a scope call dispose manually. Treat state as read-only; updates go through the source store. The caller owns store lifetime.
