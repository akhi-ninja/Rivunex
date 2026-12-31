import {fileURLToPath} from "node:url";
import android from "../native-android/vite.config.mjs";
export function pilotConfig(dir,live) {
  return {
    ...android,
    plugins:[...android.plugins,...(live?[{
      name:"heyoven-live-data",
      // Inject data as JSON through Vite, never execute remote JavaScript.
      enforce:"pre",
      load(id) { if(id === dir+"/catalog.json") return JSON.stringify(live); }
    }]:[])],
    build:{...android.build,lib:{...android.build.lib,entry:dir+"/main.ts",fileName:()=>"heyoven.js"},outDir:dir+"/dist/assets"}
  };
}
export default pilotConfig(fileURLToPath(new URL(".",import.meta.url)).replace(/\/$/,""));
