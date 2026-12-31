// Opt-in, read-only import. CI uses a small curated catalog without network access.
import catalog from "./catalog.json" with {type:"json"};
const text = (v, max) => {
  if (typeof v !== "string" || !v.trim() || v.length > max || /[\u0000-\u001f]/.test(v)) throw Error("Unexpected recipe text");
  return v.trim();
};
function lines(items, read) {
  if (!Array.isArray(items) || !items.length || items.length > 32) throw Error("Unexpected recipe list");
  return items.map(item => text(read(item),512));
}
export function extractRecipe(html,slug) {
  if (!catalog.some(item=>item.slug===slug)) throw Error("Unknown recipe");
  const url = "https://www.heyoven.com/recipes/" + slug;
  for (const [,json] of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const doc = JSON.parse(json);
    const recipe = (doc["@graph"] ?? [doc]).find(item => item["@type"] === "Recipe" && item.url === url);
    if (!recipe) continue;
    const time = /^PT(\d{1,3})M$/.exec(recipe.totalTime);
    if (!time || Number(time[1]) < 1) throw Error("Unexpected time for " + slug);
    return {slug,title:text(recipe.name,100),minutes:Number(time[1]),servings:text(recipe.recipeYield,32),
      ingredients:lines(recipe.recipeIngredient,x=>x),steps:lines(recipe.recipeInstructions,x=>x.text)};
  }
  throw Error("Missing HeyOven Recipe schema for " + slug);
}
export async function readHeyOven() {
  return Promise.all(catalog.map(async ({slug}) => {
    const response = await fetch("https://www.heyoven.com/recipes/"+slug, {
      redirect:"error", signal:AbortSignal.timeout(20000), credentials:"omit"
    });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("text/html")) throw Error("HeyOven HTTP "+response.status);
    let html = "";
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      html += decoder.decode(chunk,{stream:true});
      if (html.length > 2_000_000) throw Error("Oversized recipe page");
    }
    return extractRecipe(html+decoder.decode(),slug);
  }));
}
