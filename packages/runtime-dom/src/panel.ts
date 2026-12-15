import type { BindingInspector, LiveRuntimeInspector } from "./inspector.js";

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
ol{list-style:none;margin:0;padding:0;overflow:auto;max-height:min(55vh,26rem)}
li,p{padding:13px 18px;margin:0;border-top:1px solid #2b374a;color:#c4cfe0;overflow-wrap:anywhere}
strong{color:#fff;font:600 14px/1.6 ui-monospace,monospace}
small{display:block;color:#ffc180;margin:2px 0 4px;font:13px/1.5 ui-monospace,monospace}
`;

/** Attach an inline development panel. Disposal preserves the inspector and host contents. */
export function mountRuntimePanel(host: HTMLElement, inspector: LiveRuntimeInspector & Partial<Pick<BindingInspector, "bindings">>): () => void {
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

  function render() {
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
    clear.removeEventListener("click", reset);
    search.removeEventListener("input", render);
    container.remove();
  };
}
