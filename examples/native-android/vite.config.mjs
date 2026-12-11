import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";
import ts from "typescript";

export default defineConfig({
  plugins:[{
    name:"rhino-syntax-compatibility",
    enforce:"post",
    generateBundle(_options,bundle){
      for(const chunk of Object.values(bundle)){
        if(chunk.type!=="chunk")continue;
        const result=ts.transpileModule(chunk.code,{
          fileName:"app.js",
          reportDiagnostics:true,
          compilerOptions:{allowJs:true,target:ts.ScriptTarget.ES5,module:ts.ModuleKind.ESNext,downlevelIteration:true,sourceMap:false}
        });
        const errors=(result.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
        if(errors.length)this.error(errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,"\n")).join("\n"));
        chunk.code=result.outputText;
        chunk.map=null;
      }
    }
  }],
  build:{target:"es2015",minify:false,lib:{entry:fileURLToPath(new URL("main.ts",import.meta.url)),name:"RivunexApp",formats:["iife"],fileName:()=>"app.js"},outDir:fileURLToPath(new URL("dist",import.meta.url)),emptyOutDir:true}
});
