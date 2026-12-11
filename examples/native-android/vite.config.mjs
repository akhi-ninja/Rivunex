import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";
export default defineConfig({
  esbuild:{supported:{destructuring:false,"object-rest-spread":false,"arrow":false,"for-of":true}},
  build:{target:"es2015",minify:false,lib:{entry:fileURLToPath(new URL("main.ts",import.meta.url)),name:"RivunexApp",formats:["iife"],fileName:()=>"app.js"},outDir:fileURLToPath(new URL("dist",import.meta.url)),emptyOutDir:true}
});
