# @rivunex/ssg

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/rendering/) for context.

Experimental static generation using server rendering and SEO helpers. The main entry returns an in-memory file manifest; the Node-only subpath writes it to a new destination. Example:

```ts
import {generateStaticSite} from "@rivunex/ssg";
import {writeStaticSite} from "@rivunex/ssg/node";
import {element,text} from "@rivunex/runtime-server";
const result=await generateStaticSite({
  origin:"https://example.com",
  pages:[{path:"/",meta:{title:"Home"},render:()=>element("h1",{},[text("Hello")])}]
});
await writeStaticSite(result,"dist");
```

Supports async page factories, bounded concurrency, deterministic ordering, complete HTML documents, canonical defaults, JSON-LD, robots.txt, sitemap, noindex exclusion, optional hydration markers, and explicit dynamic route expansion. Paths use portable ASCII segments and directory index HTML; encoded URLs, queries, hashes and ambiguous outputs are rejected. All page callbacks and output paths are trusted build configuration. The Node writer stages files in a sibling temporary directory, requires a non-existing destination and a trusted parent directory, and never intentionally overwrites an existing site. Use a new release directory each build. Publication via directory rename is tested by CI on Linux; other operating systems may have different rename behavior. No automatic asset bundling, script injection, hydration bootstrap, filesystem discovery, incremental regeneration, CDN invalidation or deployment adapter. Hydration markers alone do not make the output interactive. Build failures return no manifest. Active page factories may finish after another factory fails; cancellation is not supported.

Run npm run build and npm run build:static-example -- /path/to/new-output to generate the included two-page example.


## Incremental regeneration (experimental)

Import createRegenerator and createMemoryPageCache from `@rivunex/ssg/isr`.

```ts
const engine = createRegenerator({
  site: {origin:"https://example.com"},
  pages: [{path:"/products",revalidate:60,tags:["catalog"],render:renderPublicCatalog}]
});
const page = await engine.get("/products");
await engine.invalidateTag("catalog");
```

The cache stores public HTML only, scoped by origin, deployment namespace and explicitly enumerated canonical path. Do not cache authenticated, personalized, cookie-dependent or secret-bearing content. Unknown and query-bearing paths fail. The default cache is bounded in-memory LRU. Time-based freshness uses seconds, with an injectable clock for tests. Concurrent renders for the same path are deduplicated within an engine. Without a host waitUntil hook, stale requests await regeneration and fall back to old HTML on failure. Supply a real hosting lifetime hook to return stale HTML while regeneration runs. invalidate, invalidateTag, clear and regenerate are application APIs; protect any future HTTP endpoints with authorization. Invalidation prevents an older in-flight render from repopulating the cache, but callers already awaiting that render may receive its old result. Storage adapters must implement the async PageCache contract; cross-process locking, persistent adapter implementations, CDN cache invalidation, HTTP handlers and distributed consistency are not included. Use a unique namespace per deployment.
