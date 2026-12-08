import {test} from "node:test";
import assert from "node:assert/strict";
import {fileRoutes,createFileRouteRecords,createMatcher} from "@rivunex/router";
test("index, dynamic, static and wildcard pages",()=>{
  const m=createMatcher(createFileRouteRecords(["index.tsx","shop/index.tsx","shop/[id].tsx","shop/new.tsx","docs/[...rest].tsx"]));
  assert.equal(m.match("/").name,"page:index.tsx");
  assert.equal(m.match("/shop/new").name,"page:shop/new.tsx");
  assert.equal(m.match("/shop/a").params.id,"a");
  assert.equal(m.match("/docs/a/b").params.rest,"a/b");
});
test("deterministic manifest excludes private files and non-pages",()=>{
  assert.deepEqual(fileRoutes(["z.tsx","_layout.tsx","a.jsx","styles.css","_internal/a.tsx"]).map(x=>x.file),["a.jsx","z.tsx"]);
});
test("conflicts and invalid page paths fail early",()=>{
  for(const paths of [["shop.tsx","shop/index.tsx"],["[id].tsx","[slug].tsx"],["../a.tsx"],["[...rest]/a.tsx"],["[__proto__].tsx"]])assert.throws(()=>fileRoutes(paths));
});
