# @rivunex/seo

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/rendering/) for context.

Dependency-free server/build-time SEO helpers: mergeSEO, canonicalURL, renderHead, renderJSONLD, renderSitemap and renderRobots. HTML attributes and text are escaped; JSON-LD protects the script boundary. Canonical and image URLs require HTTP(S). Supply trusted site configuration; metadata is not a substitute for content security policy. Use routeMeta to obtain inherited route metadata and explicitly map validated fields to SEO inputs. Head output is a fragment, not a whole document. Sitemap URLs should belong to the intended site; the caller owns enumeration and site policy. No client head reconciliation, automatic route discovery, sitemap index, automatic schema generation or indexing guarantees. Robots rules are not access control.

## Streaming a document

`renderDocumentStream` emits the doctype, head and opening root on the first read. The next pull starts the body factory. Pass a trusted UTF-8 renderer stream. Body bytes pass through unchanged. The wrapper closes the document once the renderer finishes.

```ts
import { renderDocumentStream } from "@rivunex/seo";
import { renderToStream, element, text } from "@rivunex/runtime-server";

export function report(load: (signal: AbortSignal) => Promise<string>) {
  const body = renderDocumentStream({
    title: "Weekly report",
    description: "Recent activity",
    canonical: "https://example.org/report"
  }, async signal => {
    const summary = await load(signal);
    return renderToStream(() => element("main", {}, [text(summary)]),
      {}, { hydratable: true });
  }, { lang: "en", rootId: "app" });
  return new Response(body, {
    headers: { "Content-Type": "text/html; charset=utf-8" }
  });
}
```

The default language is en and the root ID is app. Pass optional `jsonLD` data to include structured metadata. The helper includes no client scripts. Load client code separately for interactive pages and supply the same initial data.

Decide access, status codes, redirects and metadata before returning the response. A late body failure can truncate HTML after headers have been sent. Forward the signal to data requests and cancel the response stream on disconnect. Intermediaries may buffer the response.
