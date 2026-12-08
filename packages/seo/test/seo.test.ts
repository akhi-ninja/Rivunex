import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {mergeSEO,canonicalURL,renderHead,renderJSONLD,renderSitemap,renderRobots} from "@rivunex/seo";
test("metadata inheritance and escaped head",()=>{
  const meta=mergeSEO({title:"Default",description:"Site"},{title:'<script>alert(1)</script>',canonical:"https://example.test/a?x=1&y=2",image:"https://example.test/image.png"});
  const doc=new JSDOM("<head>"+renderHead(meta)+"</head>").window.document;
  assert.equal(doc.title,meta.title);assert.equal(doc.querySelectorAll("script").length,0);
  assert.equal(doc.querySelector('meta[name="description"]')?.getAttribute("content"),"Site");
  assert.equal(doc.querySelector('meta[property="og:image"]')?.getAttribute("content"),meta.image);
});
test("canonical paths and unsafe URL rejection",()=>{
  assert.equal(canonicalURL("https://example.test","/a?q=1#x"),"https://example.test/a?q=1");
  assert.throws(()=>canonicalURL("https://example.test","//evil.test"));
  assert.throws(()=>renderHead({canonical:"javascript:alert(1)"}));
  assert.throws(()=>renderHead({image:"https://a:b@example.test"}));
});
test("JSON-LD cannot break script container",()=>{
  const data={name:"</script><script>alert(1)</script>"};
  const doc=new JSDOM(renderJSONLD(data)).window.document;
  assert.equal(doc.querySelectorAll("script").length,1);
  assert.deepEqual(JSON.parse(doc.querySelector("script")!.textContent!),data);
});
test("sitemap deduplicates and escapes XML",()=>{
  const xml=renderSitemap([{url:"https://example.test/?a=1&b=2"},{url:"https://example.test/?a=1&b=2#fragment"}]);
  assert.match(xml,/&amp;/);assert.equal((xml.match(/<url>/g)??[]).length,1);
  assert.throws(()=>renderSitemap([{url:"file:///etc/passwd"}]));
});
test("robots prevents directive injection",()=>{
  assert.equal(renderRobots({disallow:["/admin"],sitemap:"https://example.test/sitemap.xml"}),"User-agent: *\nDisallow: /admin\nSitemap: https://example.test/sitemap.xml\n");
  assert.throws(()=>renderRobots({allow:["/a\nDisallow: /"]}));
});
