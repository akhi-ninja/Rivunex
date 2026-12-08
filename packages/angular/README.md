# Angular adapter

`const binding = bindRivunexSelector(store, s => s.count, { destroyRef: inject(DestroyRef) })` exposes a read-only Angular signal at `binding.state`. Pass DestroyRef for automatic cleanup or call dispose manually. The caller owns source-store lifetime. The supported peer range starts at Angular 20.3.28, above the affected range reported by the repository security audit. Angular 21 is not currently declared compatible; future peer ranges require security and compatibility verification.
