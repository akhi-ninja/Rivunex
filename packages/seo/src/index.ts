export interface SEO {title?:string;description?:string;canonical?:string;robots?:string;image?:string;siteName?:string;type?:"website"|"article"|"product";locale?:string;}
const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
function httpURL(input:string):string{
  const url=new URL(input);
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw new Error("Expected HTTP(S) URL");
  return url.href;
}
export function mergeSEO(...layers:readonly SEO[]):Readonly<SEO>{
  const result:SEO={};
  const keys=["title","description","canonical","robots","image","siteName","type","locale"] as const;
  for(const layer of layers)for(const key of keys){const value=layer[key];if(value!==undefined)Object.assign(result,{[key]:value});}
  return Object.freeze(result);
}
export function canonicalURL(origin:string,path:string):string{
  const base=new URL(httpURL(origin));
  if(!path.startsWith("/")||path.startsWith("//")||/[\\\u0000-\u0020\u007f]/.test(path))throw new Error("Expected local absolute path");
  const url=new URL(path,base.origin);
  if(url.origin!==base.origin)throw new Error("External canonical path");
  url.hash="";return url.href;
}
/** Safe HTML head fragment. Inputs are data, not raw HTML. */
export function renderHead(meta:SEO):string{
  const tags:string[]=[];
  const tag=(key:string,value:string|undefined,property=false)=>{if(value!==undefined)tags.push('<meta '+(property?'property':'name')+'="'+key+'" content="'+escape(value)+'">');};
  if(meta.title!==undefined)tags.push("<title>"+escape(meta.title)+"</title>");
  tag("description",meta.description);tag("robots",meta.robots);
  const canonical=meta.canonical===undefined?undefined:httpURL(meta.canonical);
  const image=meta.image===undefined?undefined:httpURL(meta.image);
  if(canonical)tags.push('<link rel="canonical" href="'+escape(canonical)+'">');
  tag("og:title",meta.title,true);tag("og:description",meta.description,true);tag("og:url",canonical,true);
  tag("og:image",image,true);tag("og:site_name",meta.siteName,true);tag("og:type",meta.type??"website",true);tag("og:locale",meta.locale,true);
  tag("twitter:card",image?"summary_large_image":"summary");tag("twitter:title",meta.title);tag("twitter:description",meta.description);tag("twitter:image",image);
  return tags.join("\n");
}
export function renderJSONLD(data:unknown):string{
  const json=JSON.stringify(data);
  if(json===undefined)throw new TypeError("Expected JSON serializable structured data");
  return '<script type="application/ld+json">'+json.replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"))+"</script>";
}
export interface SitemapEntry {url:string;lastModified?:string;}
export function renderSitemap(entries:readonly SitemapEntry[]):string{
  const seen=new Set<string>();const body:string[]=[];
  for(const entry of entries){
    const url=new URL(httpURL(entry.url));url.hash="";
    if(seen.has(url.href))continue;seen.add(url.href);
    if(entry.lastModified!==undefined&&!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}Z)?$/.test(entry.lastModified))throw new Error("Invalid lastModified format");
    body.push("<url><loc>"+escape(url.href)+"</loc>"+(entry.lastModified?"<lastmod>"+escape(entry.lastModified)+"</lastmod>":"")+"</url>");
  }
  if(body.length>50000)throw new Error("Sitemap exceeds 50000 URLs");
  const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+body.join("")+"</urlset>";
  if(new TextEncoder().encode(xml).length>52428800)throw new Error("Sitemap exceeds 50 MB");
  return xml;
}
export function renderRobots(options:{allow?:readonly string[];disallow?:readonly string[];sitemap?:string}={}):string{
  const path=(value:string)=>{if(!value.startsWith("/")||/[\r\n\u0000]/.test(value))throw new Error("Invalid robots path");return value;};
  return ["User-agent: *",...(options.allow??[]).map(v=>"Allow: "+path(v)),...(options.disallow??[]).map(v=>"Disallow: "+path(v)),...(options.sitemap?["Sitemap: "+httpURL(options.sitemap)]:[])].join("\n")+"\n";
}

export interface DocumentStreamOptions {
  lang?: string;
  rootId?: string;
  jsonLD?: unknown;
}

/** Emit metadata first, then forward a trusted renderer's UTF-8 bytes on demand. */
export function renderDocumentStream(
  meta: SEO,
  body: (signal: AbortSignal) => ReadableStream<Uint8Array> | Promise<ReadableStream<Uint8Array>>,
  options: DocumentStreamOptions = {}
): ReadableStream<Uint8Array> {
  const {lang = "en", rootId = "app", jsonLD} = options;
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(rootId)) throw new TypeError("Invalid root ID");
  const encoder = new TextEncoder();
  const prefix = encoder.encode(
    '<!doctype html><html lang="' + escape(lang) + '"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    renderHead(meta) + (jsonLD === undefined ? "" : renderJSONLD(jsonLD)) +
    '</head><body><div id="' + rootId + '">'
  );
  const abort = new AbortController();
  let started = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!started) {
        started = true;
        controller.enqueue(prefix);
        return;
      }
      try {
        if (!reader) {
          const source = await body(abort.signal);
          if (abort.signal.aborted) {
            await source.cancel(abort.signal.reason);
            return;
          }
          reader = source.getReader();
        }
        const part = await reader.read();
        if (abort.signal.aborted) return;
        if (!part.done) {
          controller.enqueue(part.value);
          return;
        }
        reader.releaseLock();
        controller.enqueue(encoder.encode("</div></body></html>"));
        controller.close();
      } catch (error) {
        if (abort.signal.aborted) return;
        reader?.releaseLock();
        abort.abort(error);
        controller.error(error);
      }
    },
    async cancel(reason) {
      abort.abort(reason);
      try { await reader?.cancel(reason); }
      finally { reader?.releaseLock(); }
    }
  }, {highWaterMark: 0});
}
