# Rivunex performance baseline

Run on Node 22.13+ after installing the workspace dependencies:

```sh
npm run benchmark -- --output baseline.json
npm run benchmark -- --baseline baseline.json --output current.json
```

The command builds packages and the production counter example, then measures twelve fixed workloads with five warmups and fifteen measured samples by default. Override with --samples and --warmups. Report files are created exclusively (existing files are not overwritten). The JSON records raw sample timings, median, nearest-rank p95, min/max, per-workload operation counts, approximate heap-used deltas, Node/V8/OS/CPU/jsdom details, and raw/gzip/Brotli sizes of the counter example's emitted JavaScript assets. Correctness assertions run outside the timed region on every sample; setup and disposal are also outside the timer. Workload-specific construction performed inside run is included. The CI smoke run uses fewer samples and checks correctness, build success and counter size. Timings remain informational.

## Counter size budget

Run `npm run benchmark -- --check-size` to apply the CI limits locally. The command sums all JavaScript chunks emitted by the production counter build. Each chunk is compressed independently.

| Measure | Limit in bytes |
| --- | ---: |
| Minified | 6,656 |
| gzip | 2,750 |
| Brotli | 2,500 |

These ceilings allow a small margin over a local Vite 8.4.2 build of 6,326 bytes, 2,590 gzip and 2,330 Brotli. Review the chunk contents and dependency changes if a limit fails. The counter and basic CLI starter ship a single entry and omit Vite's module preload polyfill. Applications that add split chunks can restore Vite's default preload behavior by removing the `build.modulePreload.polyfill` setting.

## Interpretation

DOM and hydration workloads run in jsdom, not a real browser: no layout, paint, GPU, interaction latency or mobile performance is measured. Heap deltas are noisy snapshots affected by allocation and garbage collection; they are neither retained memory nor peak memory. Bundle sizes are application-specific JS assets, not full page transfer sizes or independent package sizes. Report comparison checks reported environment and configuration, but matching metadata does not guarantee equivalent machines or load. For publishable results use pinned dependency resolution, dedicated hardware, repeated independent processes, real-browser measurements, identical workload semantics and production builds for each compared framework. Use npm ci with the committed lockfile for local comparisons.

See the comparative directory for separate browser workloads. No performance superiority claim is supported until measured comparative evidence exists. No automatic timing regression threshold is enforced because shared CI machines are noisy. Native device performance, cold start, real browser memory and package-level tree-shaking benchmarks remain pending.

## Keyed refresh and bundle changes

The keyed refresh replaces all 1,000 item objects while changing one visible label. The benchmark checks the identity and text of every row after each refresh. A DOM regression test separately counts character mutations with MutationObserver, keeping observation overhead outside the timing loop.

The report includes bundleTotals for all emitted JavaScript chunks. When both reports use the same bundle fixture, comparison.bundleDeltaBytes shows current minus baseline bytes for raw, gzip and Brotli output. Each chunk is compressed independently. Check the environment and configuration before interpreting comparisons.

## Checking detached nodes

After building the workspace, run `npm run benchmark:retention`. The script keeps the source signals alive while repeatedly mounting a keyed list, removing rows and disposing the root. It checks that removed buttons stop handling clicks, effects stop observing updates, lifecycle counts return to zero and the root is empty.

The script samples two buttons per cycle using WeakRef and reports how many remain reachable after up to five forced collection attempts. The count is informational. Garbage collection timing varies. Repeat the run in a fresh process and investigate persistent retention with heap snapshots. A zero count covers only the sampled objects in this workload.

## Keyed refresh workloads

The DOM and hydrated refresh benchmarks each replace 1,000 row objects in the same order and change one visible label. The hydrated case first renders server markup and attaches the client outside the timed region. Both workloads verify every original element and updated label after the refresh. Compare the reverse-order benchmark separately to catch regressions when keys move. To compare with a revision predating the hydrated workload, run the same benchmark script against both builds.
