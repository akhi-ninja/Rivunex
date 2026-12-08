# Angular adapter

`const binding = bindRivunexSelector(store, s => s.count, { destroyRef: inject(DestroyRef) })` exposes a read-only Angular signal at `binding.state`. Pass DestroyRef for automatic cleanup or call dispose manually. The caller owns source-store lifetime. Angular 20 is the initial CI target; Angular 21 compatibility is not verified.
