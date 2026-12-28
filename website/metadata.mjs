import {canonicalURL,renderSitemap} from "@rivunex/seo";
import {author} from "../scripts/package-metadata.mjs";

export const github=author.url+"/Rivunex";
// A preview or early production deployment may be ahead of main.
const revision=process.env.VERCEL_GIT_COMMIT_SHA;
const sourceRef=/^[0-9a-f]{40}$/.test(revision??"")?revision:"main";
export const sourceURL=path=>github+"/blob/"+sourceRef+"/"+path;
export const linkedin="https://www.linkedin.com/in/akhil-gopinath-b915bb17/";
export const aboutPath="/about/";
export const origin=process.env.RIVUNEX_DOCS_ORIGIN??
  (process.env.VERCEL_ENV==="production"?"https://www.rivunex.org":"https://rivunex.invalid");
export const preview=process.env.VERCEL_ENV==="preview"||new URL(origin).hostname==="rivunex.invalid";

const homeURL=canonicalURL(origin,"/");
const aboutURL=canonicalURL(origin,aboutPath);
const creator={
  "@type":"Person","@id":aboutURL+"#akhil-gopinath",name:author.name,alternateName:"akhi-ninja",
  url:aboutURL,jobTitle:"Enterprise Solution Architect",sameAs:[author.url,linkedin]
};
const site={"@type":"WebSite","@id":homeURL+"#website",name:"Rivunex",url:homeURL};
const project={
  "@type":"SoftwareSourceCode","@id":homeURL+"#framework",name:"Rivunex",url:homeURL,
  description:"An open-source TypeScript framework for reactive web applications and integrated AI.",
  programmingLanguage:"TypeScript",codeRepository:github,license:sourceURL("LICENSE"),
  creator:{"@id":creator["@id"]}
};

// Vercel serves directory URLs with a trailing slash. Use the same addresses
// in HTML, JSON-LD and the sitemap, independently of the SSG's file paths.
export function page(path,title,description,render){
  const url=canonicalURL(origin,path);
  const profile=path===aboutPath;
  const graph=[site,{
    "@type":profile?"ProfilePage":"WebPage","@id":url+"#page",url,name:title,description,
    isPartOf:{"@id":site["@id"]},
    ...(profile?{mainEntity:creator}:path==="/"?{mainEntity:{"@id":project["@id"]}}:{})
  }];
  if(path==="/")graph.push(project,creator);
  if(path.startsWith("/docs/")){
    graph.push({"@type":"BreadcrumbList",itemListElement:[
      {"@type":"ListItem",position:1,name:"Rivunex",item:homeURL},
      {"@type":"ListItem",position:2,name:title.split(" | ")[0],item:url}
    ]});
  }
  return {path,meta:{title,description,canonical:url},noIndex:preview,render,
    structuredData:{"@context":"https://schema.org","@graph":graph}};
}

export function sitemap(pages){
  return renderSitemap(pages.filter(p=>!p.noIndex).map(p=>({url:p.meta.canonical})));
}
