# @rivunex/runtime-server

Experimental DOM-free HTML rendering for server and static output.

```ts
import { compile } from "@rivunex/compiler";
import { renderToString, element, text } from "@rivunex/runtime-server";

const compiled = compile("export default () => <h1>Hello</h1>", { target: "server" });
const html = renderToString(() => element("h1", {}, [text("Hello")]), {});
```

The server target uses the same restricted JSX lowering as the DOM target, but imports server instructions. Component setup/rendering is synchronous and each invocation disposes its owned scope. Create mutable stores per request and dispose them explicitly when appropriate. Do not store user data in module globals.

- renderWithData awaits external data before synchronous rendering. Async components and suspense are not supported.
- renderToStream exposes buffered HTML via Web Streams; it does not progressively render components.
- serializeState escapes HTML-significant characters and Unicode separators for a JSON script data block. Use only JSON-compatible, non-sensitive state. No automatic injection or hydration is implemented.
- Output escapes text/attributes, validates basic tags and URL schemes, rejects selected active-content tags and ignores event handlers. This is not an arbitrary HTML sanitizer. Use trusted source, validate inputs, and deploy appropriate CSP.
- Browser DOM property parity is incomplete, especially form values, SVG namespaces, raw-text elements and HTML parser normalization. Use valid HTML and the supported subset.
- Static HTML output requires no client JS unless interactivity is desired. Route-based static generation, hydration markers, streaming suspense, portable IR, server/client import boundaries and edge integration remain future work.
