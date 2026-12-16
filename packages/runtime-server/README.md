# @rivunex/runtime-server

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/runtime-server/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/rendering/)

```sh
npm install @rivunex/runtime-server@1.0.0
```

DOM-free HTML rendering for server and static output.

```ts
import { compile } from "@rivunex/compiler";
import { renderToString, element, text } from "@rivunex/runtime-server";

const compiled = compile("export default () => <h1>Hello</h1>", { target: "server" });
const html = renderToString(() => element("h1", {}, [text("Hello")]), {});
```

The server target uses the same restricted JSX lowering as the DOM target, but imports server instructions. Component setup/rendering is synchronous and each invocation disposes its owned scope. Create mutable stores per request and dispose them explicitly when appropriate. Do not store user data in module globals.

- renderWithData awaits external data before synchronous rendering. Async components and suspense are not supported.
- renderToStream returns a pull-driven UTF-8 Web Stream.
- serializeState escapes HTML-significant characters and Unicode separators for a JSON script data block. Use only JSON-compatible, non-sensitive state. No automatic injection or hydration is implemented.
- Output escapes text/attributes, validates basic tags and URL schemes, rejects selected active-content tags and ignores event handlers. This is not an arbitrary HTML sanitizer. Use trusted source, validate inputs, and deploy appropriate CSP.
- Browser DOM property parity is incomplete, especially form values, SVG namespaces, raw-text elements and HTML parser normalization. Use valid HTML and the supported subset.
- Static HTML output requires no client JS unless interactivity is desired. Streaming suspense and automatic server/client import boundaries remain future work.

## Streaming a response

```ts
import { renderToStream, element, text } from "@rivunex/runtime-server";

const body = renderToStream(() => element("main", {}, [text("Ready")]), {}, {hydratable:true});
const response = new Response(body, {headers: {"Content-Type": "text/html; charset=utf-8"}});
```

The first read starts component setup. Built-in instructions emit ordered chunks as the reader requests them. A custom synchronous instruction returns its string as one chunk. Use a stable data snapshot for the request. Consume or cancel the stream to release component resources. A late error rejects the read and can leave a partial response. Hydrate only after the complete root arrives. The optional hydratable flag includes root, text and structural markers.

Use `renderDocumentStream` from `@rivunex/seo` to emit metadata before loading body data. Return the stream from `renderToStream` inside the body factory. For interactive output set `hydratable: true` and call `hydrateWhenReady` from `@rivunex/hydration` on the client with the same snapshot. Text and attribute values encode carriage returns as character references to preserve CR and CRLF through HTML parsing.
