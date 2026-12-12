# @rivunex/runtime-dom

Experimental direct DOM runtime. No virtual DOM or React/Vue dependency. Uses explicit mount instructions and reactive readers; The Rivunex compiler lowers supported TSX to these instructions.

```ts
import { signal } from "@rivunex/core";
import { mount, element, text } from "@rivunex/runtime-dom";

const dispose = mount(document.querySelector("#app")!, () => {
  const count = signal(0);
  return element("button", {
    events: { click: () => count.update(n => n + 1) }
  }, [text(() => "Count: " + count())]);
}, {});
```

Use `when` for conditional branches, `each` for keyed lists (unique stable keys, item/index readers), and `child` for nested components. Dispose the application to release owned nodes and listeners. Mount functions are synchronous and should be used only within their owner lifetime.

HTML/SVG elements, primitive attributes, selected DOM properties, explicit event listeners and CSS property bindings are supported. Raw HTML, executable URL schemes, inline handlers and several active-content elements are blocked by default. This is not a general HTML sanitizer; tags, styles, URLs and event handlers should be trusted application inputs or separately validated. No arbitrary untrusted markup rendering.

The list implementation reconciles only keyed local ranges; it does not build a virtual DOM. It is not yet optimized for minimal moves or focus preservation. DOM tests use jsdom; real browser tests, hydration, SSR, compiler integration, accessibility audits and benchmarks remain outstanding.

## Mount failures

```ts
import { child, errorBoundary, text } from "@rivunex/runtime-dom";

const status = errorBoundary(
  child(() => text("Connected"), {}),
  () => text("Status unavailable")
);
```

The boundary disposes an unsuccessful subtree before invoking the fallback. A failed fallback propagates to the enclosing boundary or root. This covers synchronous initial setup, DOM insertion and mount hooks. Event handlers, later reactive updates, asynchronous work and hydration are outside this boundary. Prefer a short user-facing fallback message over displaying raw exceptions.


## Element refs

Pass `ref` in the element options to receive the inserted element after its children attach. Callback refs receive `null` on disposal. Object refs clear only if they still point at the disposed node. Use one ref per live element. A throwing ref participates in synchronous mount recovery.
