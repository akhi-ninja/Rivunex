import { signal } from "@rivunex/core";
import { mount } from "@rivunex/runtime-dom";

function App() {
  const count = signal(0);
  return (
    <main>
      <h1>My Rivunex app</h1>
      <p role="status">Count: {count()}</p>
      <button type="button" onClick={() => count.update(n => n + 1)}>
        Increment
      </button>
      <button type="button" onClick={() => count.set(0)}>
        Reset
      </button>
    </main>
  );
}

mount(document.querySelector("#app")!, App, {});
