# @rivunex/ssg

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
