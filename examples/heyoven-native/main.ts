import { batch, signal } from "@rivunex/core";
import { mountNative, nativeElement, nativeList, type NativeHost, type NativeMount } from "@rivunex/native";
import { startNativeApplication, type NativeFeedback } from "@rivunex/native/application";
import { createNativeNavigation, NativeScreenView } from "@rivunex/native/navigation";
import { createOfflineCollection, type NativeStore } from "@rivunex/native/offline";
import { nativeImage, nativeScroll } from "@rivunex/native/ui";
import catalog from "./catalog.json" with {type:"json"};

declare const rivunexHost: NativeHost<number>, rivunexRoot: number;
declare const rivunexStore: NativeStore, rivunexDevice: NativeFeedback;
type Recipe = typeof catalog[number];
type View = NativeMount<number>;
const el = nativeElement<number>;
const nav = createNativeNavigation({screens:["recipe","browse","cook"],initial:"recipe"});
const favorites = createOfflineCollection(rivunexStore,"heyoven-pilot");
const selected = signal(catalog[0]);
const step = signal(0);
const query = signal("");
const savedOnly = signal(false);
const saved = signal<string[]>([]);
const storageError = signal(false);
const isSaved = () => saved().indexOf(selected().slug) !== -1;
function refresh() {
  try { saved.set(favorites.ids()); storageError.set(false); }
  catch { storageError.set(true); }
}
function toggle() {
  const recipe = selected();
  try {
    if (favorites.get(recipe.slug) !== null) favorites.remove(recipe.slug);
    else favorites.put(recipe.slug,JSON.stringify(recipe));
  } catch {
    storageError.set(true);
    rivunexDevice.alert("Could not update favorites","Check device storage and try again.");
    return;
  }
  refresh();
  if (!storageError()) rivunexDevice.haptic();
}
function open(recipe:Recipe) {
  batch(() => {
    selected.set(recipe);
    step.set(0);
    nav.reset("recipe");
  });
}
function matches() {
  const term = query().toLowerCase().trim();
  return catalog.filter(r => (!savedOnly() || saved().indexOf(r.slug) !== -1) &&
    (r.title+" "+r.ingredients.join(" ")).toLowerCase().indexOf(term) !== -1);
}
const text = (testID:string, read:()=>string, heading=false):View =>
  el("text",{props:{testID,variant:heading?"heading":"body",headingLevel:heading?2:null},bindings:{text:read}});
const button = (testID:string, read:()=>string, press:()=>void, primary=false):View =>
  el("button",{props:{testID,tone:primary?"primary":"neutral"},bindings:{text:read},events:{press}});
const back = () => button("back",()=>"Back to recipe",()=>nav.back());
function recipe():View {
  return nativeScroll([
    text("brand",()=>"HeyOven   /   Recipe book"),
    nativeImage("recipe","Recipe book"),
    text("recipe-title",()=>selected().title,true),
    text("duration",()=>selected().minutes+" min   ·   Serves "+selected().servings),
    button("save",()=>isSaved()?"Remove saved":"Save offline",toggle,true),
    text("status",()=>storageError()?"Storage unavailable. Try again.":saved().length+" saved on this device"),
    button("start",()=>"Start cooking",()=>{step.set(0);nav.push("cook");}),
    button("browse",()=>"Browse recipes",()=>nav.push("browse")),
    text("ingredients-heading",()=>"Ingredients",true),
    text("ingredients",()=>selected().ingredients.join("\n"))
  ]);
}
function browse():View {
  return nativeScroll([
    back(),text("browse-heading",()=>"Find a recipe",true),
    el("input",{props:{testID:"search",label:"Recipe or ingredient",accessibilityLabel:"Recipe or ingredient",inputType:"search"},
      bindings:{value:query},events:{change:e=>{if(e.type==="change") query.set(e.value.slice(0,80));}}}),
    button("filter",()=>savedOnly()?"Show all recipes":"Saved only",()=>savedOnly.update(v=>!v)),
    text("results",()=>{
      const count=matches().length;
      return !count?"No recipes match. Try another ingredient or filter.":count===1?"1 recipe":count+" recipes";
    }),
    nativeList<number,Recipe>(matches,r=>r.slug,read=>button("open-"+read().slug,()=>read().title,()=>open(read())))
  ]);
}
function cook():View {
  const last = () => step() === selected().steps.length - 1;
  return nativeScroll([
    back(),text("cook-title",()=>selected().title,true),
    text("position",()=>"Step "+(step()+1)+" of "+selected().steps.length),
    text("instruction",()=>selected().steps[step()]),
    button("next",()=>last()?"Finish":"Next step",()=>{
      if (!last()) return step.update(n=>n+1);
      nav.back();
      rivunexDevice.alert("Finished",selected().title);
    },true),
    button("previous",()=>step()?"Previous step":"View ingredients",()=>{
      if (step()) step.update(n=>n-1);
      else nav.back();
    })
  ]);
}
refresh();
Object.assign(globalThis,{rivunexCurrentURL:()=>"rivunexpilot://recipe/"+selected().slug},startNativeApplication({
  navigation:nav,
  onForeground:refresh,
  openURL(url) {
    const match = catalog.find(r => url === "rivunexpilot://recipe/"+r.slug);
    if (!match) return false;
    open(match);
    return true;
  },
  mount:()=>mountNative(rivunexHost,rivunexRoot,
    ()=>NativeScreenView(nav,{recipe,browse,cook}),{})
}));
