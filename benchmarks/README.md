# Rivunex performance baseline

Run on Node 22.13+ after installing the workspace dependencies:

```sh
npm run benchmark -- --output baseline.json
npm run benchmark -- --baseline baseline.json --output current.json
```

The command builds packages and the production counter example, then measures ten fixed workloads with five warmups and fifteen measured samples by default. Override with --samples and --warmups. Report files are created exclusively (existing files are not overwritten). The JSON records raw sample timings, median, nearest-rank p95, min/max, per-workload operation counts, approximate heap-used deltas, Node/V8/OS/CPU/jsdom details, and raw/gzip/Brotli sizes of the counter example's emitted JavaScript assets. Correctness assertions run outside the timed region on every sample; setup and disposal are also outside the timer. Workload-specific construction performed inside run is included. The CI smoke run uses fewer samples and uploads the report; it gates correctness/build success only, not timing.

## Interpretation

DOM and hydration workloads run in jsdom, not a real browser: no layout, paint, GPU, interaction latency or mobile performance is measured. Heap deltas are noisy snapshots affected by allocation and garbage collection; they are neither retained memory nor peak memory. Bundle sizes are application-specific JS assets, not full page transfer sizes or independent package sizes. Report comparison checks reported environment and configuration, but matching metadata does not guarantee equivalent machines or load. For publishable results use pinned dependency resolution, dedicated hardware, repeated independent processes, real-browser measurements, identical workload semantics and production builds for each compared framework. The repository currently lacks a committed lockfile, so exact transitive dependency reproducibility is not guaranteed.

No React/Vue/Svelte/Angular ranking is included; equivalent cross-framework fixtures and browser harness remain future work. No performance superiority claim is supported until measured comparative evidence exists. No automatic timing regression threshold is enforced because shared CI machines are noisy. Native device performance, cold start, real browser memory and package-level tree-shaking benchmarks remain pending.
