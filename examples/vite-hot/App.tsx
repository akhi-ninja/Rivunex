import type { HotComponent } from "@rivunex/runtime-dom/hot";

export const App: HotComponent<{}> = (_props, state) => {
  const count = state.signal("count:v1", 0);
  const draft = state.signal("draft:v1", "");
  return <section>
    <h1>Edit this heading without losing count</h1>
    <label>Draft
      <input data-rv-focus="draft" value={draft()}
        onInput={(event: Event) => draft.set((event.target as HTMLInputElement).value)} />
    </label>
    <button type="button" onClick={() => count.update(n => n + 1)}>Count: {count()}</button>
  </section>;
};
