import type { TimelineInspector, LiveRuntimeInspector } from "./inspector.js";

const styles = `
:host{display:block;max-width:100%;color-scheme:dark}
*{box-sizing:border-box}
details{background:#111924;color:#eff6ff;border:1px solid #344155;border-radius:14px;
  font:14px/1.5 system-ui,sans-serif;max-width:46rem;overflow:hidden;text-align:left}
details + details{margin-top:10px}
dl{margin:0;max-height:40vh;overflow:auto}
dt,dd{overflow-wrap:anywhere;padding:0 18px}
dt{padding-top:12px;border-top:1px solid #344155;font-weight:600}
dd{margin:0;padding-bottom:12px;color:#86e6d3;font:14px/1.6 ui-monospace,monospace}
summary{cursor:pointer;padding:14px 18px;font-weight:650;letter-spacing:.01em}
summary::marker{color:#63dcc5}
output{float:right;color:#86e6d3;font-size:13px;font-weight:500}
div{display:flex;flex-wrap:wrap;gap:8px;padding:0 16px 12px}
input,button{border-radius:7px;border:1px solid #445269;padding:8px 12px;font:inherit;color:inherit}
input{background:#0b111b;min-width:0;flex:1 1 12rem}
input::placeholder{color:#b1bfd2}
button{background:#243247;cursor:pointer}
button:hover{background:#344861}
:focus-visible{outline:2px solid #86e6d3;outline-offset:-3px}
ul{list-style:none;padding:0;margin:0}
ul[aria-label]{overflow:auto;max-height:45vh}
li:has(>ul){padding-bottom:0;padding-right:0}
ul ul{margin:10px 0 0;border-left:2px solid #477a79}
ul small{color:#86e6d3}
mark{background:#4b321c;color:#ffd9a1;padding:2px 6px;margin-left:8px;border-radius:4px;font-size:12px}
meter{display:block;width:100%;margin-top:6px;accent-color:#86e6d3}
li:has(>mark)>meter{accent-color:#ffc180}
ol{list-style:none;margin:0;padding:0;overflow:auto;max-height:min(55vh,26rem)}
li,p{padding:13px 18px;margin:0;border-top:1px solid #2b374a;color:#c4cfe0;overflow-wrap:anywhere}
strong{color:#fff;font:600 14px/1.6 ui-monospace,monospace}
small{display:block;color:#ffc180;margin:2px 0 4px;font:13px/1.5 ui-monospace,monospace}
`;

/** Attach an inline development panel. Disposal preserves the inspector and host contents. */
export function mountRuntimePanel(host: HTMLElement, inspector: LiveRuntimeInspector & Partial<Pick<TimelineInspector, "bindings" | "components" | "profileReport" | "clearTimeline">>): () => void {
  const doc = host.ownerDocument;
  function make<K extends keyof HTMLElementTagNameMap>(tag: K, label = "") {
    const node = doc.createElement(tag);
    node.textContent = label;
    return node;
  }
  const container = make("div");
  const root = container.attachShadow({ mode: "open" });
  const details = make("details");
  details.open = true;
  const title = make("summary", "Rivunex failures");
  const count = make("output");
  title.append(count);
  const controls = make("div");
  const search = make("input");
  search.type = "search";
  search.placeholder = "Filter failures";
  search.setAttribute("aria-label", "Filter by component or phase");
  const clear = make("button", "Clear history");
  clear.type = "button";
  controls.append(search, clear);
  const list = make("ol");
  list.setAttribute("aria-label", "Failure history");
  list.tabIndex = 0;
  const empty = make("p");
  details.append(title, controls, list, empty);
  root.append(make("style", styles), details);

  const state = make("details");
  state.open = true;
  const heading = make("summary", "Live bindings");
  const total = make("output");
  heading.append(total);
  const values = make("dl");
  values.setAttribute("aria-label", "Component bindings");
  values.tabIndex = 0;
  state.append(heading, values);
  state.hidden = true;
  root.append(state);

  const tree = make("details");
  tree.open = true;
  const titleTree = make("summary", "Component profiles");
  const size = make("output");
  titleTree.append(size);
  const roots = make("ul");
  roots.setAttribute("aria-label", "Profiled components");
  roots.tabIndex = 0;
  tree.append(titleTree, roots);
  root.append(tree);

  const timeline = make("details");
  const caption = make("summary", "Performance timeline");
  const summary = make("output");
  caption.append(summary);
  const tools = make("div");
  const download = make("button", "Download JSON");
  const resetTimeline = make("button", "Clear timeline");
  download.type = resetTimeline.type = "button";
  tools.append(download, resetTimeline);
  const note = make("p");
  const events = make("ol");
  events.setAttribute("aria-label", "Performance samples");
  events.tabIndex = 0;
  timeline.append(caption, tools, note, events);
  root.append(timeline);

  function save() {
    const view = doc.defaultView;
    const report = inspector.profileReport?.();
    if (!view || !report) return;
    const link = make("a");
    const blob = new view.Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = view.URL.createObjectURL(blob);
    link.href = url;
    link.download = "rivunex-profile.json";
    try { link.click(); }
    finally { view.setTimeout(() => view.URL.revokeObjectURL(url), 1000); }
  }
  const clearSamples = () => inspector.clearTimeline?.();
  download.addEventListener("click", save);
  resetTimeline.addEventListener("click", clearSamples);

  function renderTimeline() {
    const report = inspector.profileReport?.();
    timeline.hidden = !report || (!report.samples.length && !timeline.open);
    if (!report) return new Set<number>();
    const { samples, slowMs, dropped } = report;
    const slow = samples.filter(sample => sample.slow);
    summary.textContent = slow.length + " slow / " + samples.length;
    note.textContent = samples.length
      ? "Newest first · Slow at " + slowMs + " ms · " + dropped + " older samples discarded"
      : "Waiting for a component setup or binding read.";
    download.disabled = !samples.length;
    resetTimeline.hidden = !inspector.clearTimeline;
    if (timeline.open) {
      const max = Math.max(0.01, slowMs, ...samples.map(sample => sample.durationMs));
      events.replaceChildren(...samples.slice().reverse().map(sample => {
        const item = make("li");
        const label = sample.component + " #" + sample.id;
        item.append(make("strong", label + (sample.binding ? " · " + sample.binding : " · setup")));
        if (sample.slow) item.append(make("mark", "Slow"));
        const meter = make("meter");
        meter.setAttribute("aria-label", "Duration in milliseconds");
        meter.max = max;
        meter.value = sample.durationMs;
        item.append(make("small", sample.durationMs.toFixed(2) + " ms · started at " +
          sample.startMs.toFixed(2) + " ms"), meter);
        return item;
      }));
    } else events.replaceChildren();
    return new Set(slow.map(sample => sample.id));
  }
  timeline.addEventListener("toggle", renderTimeline);

  function render() {
    const slowIds = renderTimeline();
    const profiles = inspector.components?.() ?? [];
    tree.hidden = !profiles.length;
    size.textContent = String(profiles.length);
    const lists = new Map<number, HTMLUListElement>();
    const nodes = new Map<number, HTMLLIElement>();
    const fragment = doc.createDocumentFragment();
    // Parents register before their children. Build detached to preserve the scroll container.
    for (const row of profiles) {
      const item = make("li");
      item.append(make("strong", row.name + " #" + row.id),
        make("small", "Setup " + row.setupMs.toFixed(2) + " ms"),
        doc.createTextNode(row.reads + " reads · " + row.unchanged + " unchanged · " +
          row.readMs.toFixed(2) + " ms total"));
      if (slowIds.has(row.id)) item.append(make("mark", "Slow"));
      nodes.set(row.id, item);
      const parent = row.parentId === null ? undefined : nodes.get(row.parentId);
      if (parent && row.parentId !== null) {
        let list = lists.get(row.parentId);
        if (!list) {
          list = make("ul");
          lists.set(row.parentId, list);
          parent.append(list);
        }
        list.append(item);
      } else fragment.append(item);
    }
    roots.replaceChildren(fragment);
    const bindings = inspector.bindings?.() ?? [];
    state.hidden = !bindings.length;
    total.textContent = String(bindings.length);
    values.replaceChildren(...bindings.flatMap(binding => {
      const { component, name, previous, current, changes } = binding;
      const label = make("dt", component + "." + name);
      const value = make("dd", previous === undefined ? current : previous + " → " + current);
      value.append(make("small", changes === 1 ? "1 change" : changes + " changes"));
      return [label, value];
    }));
    const entries = inspector.snapshot();
    const query = search.value.trim().toLowerCase();
    const matches = entries.filter(e =>
      [e.component, e.phase, e.boundary].some(value => value.toLowerCase().includes(query)));
    count.textContent = query ? matches.length + " of " + entries.length : String(entries.length);
    empty.hidden = matches.length > 0;
    empty.textContent = entries.length ? "No matching failures." : "No failures recorded.";
    list.hidden = !matches.length;
    list.replaceChildren(...matches.reverse().map(entry => {
      const row = make("li");
      row.append(make("strong", entry.component),
        make("small", [entry.boundary, entry.phase, "attempt " + entry.attempt].join(" · ")),
        doc.createTextNode(entry.hint));
      return row;
    }));
  }

  search.addEventListener("input", render);
  const reset = () => inspector.clear();
  clear.addEventListener("click", reset);
  render();
  host.append(container);
  const unsubscribe = inspector.subscribe(render);
  return () => {
    unsubscribe();
    timeline.removeEventListener("toggle", renderTimeline);
    download.removeEventListener("click", save);
    resetTimeline.removeEventListener("click", clearSamples);
    clear.removeEventListener("click", reset);
    search.removeEventListener("input", render);
    container.remove();
  };
}
