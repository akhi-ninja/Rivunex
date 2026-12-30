import {readFileSync} from "node:fs";
import {strToU8,zipSync} from "fflate";
import {assistants,projectFiles,toolFiles} from "../tools/create-rivunex/project.mjs";
import {context,version} from "../tools/create-rivunex/reference.mjs";

const license = readFileSync(new URL("../LICENSE",import.meta.url),"utf8");
function archive(folder, files) {
  const entries = Object.entries({...files, LICENSE: license}).map(([name, data]) =>
    [folder + "/" + name, strToU8(data)]);
  return {path:folder+".zip", contentType:"application/zip",
    content:zipSync(Object.fromEntries(entries), {mtime:new Date(2026,11,16)})};
}

export function aiDownloads(origin, sections) {
  const index = [
    "# Rivunex", "",
    "> Rivunex is a TypeScript framework for reactive web applications. The starter and API reference target Web " + version + ".", "",
    "## Build with AI", "",
    "- [Developer reference](" + origin + "/rivunex-context.md): Setup, tested TSX examples, signal patterns and stable public exports.",
    "- [Starter and project instructions](" + origin + "/build-with-ai/): Setup for coding assistants and the optional local MCP server.",
    "", "## Documentation", "",
    ...sections.map(s => "- [" + s.title + "](" + origin + "/docs/" + s.slug + "/): " + s.description), ""
  ].join("\n");
  return [
    archive("rivunex-ai-starter", projectFiles(assistants)),
    archive("rivunex-ai-tools", toolFiles()),
    {path:"rivunex-context.md", contentType:"text/markdown", content:context},
    {path:"llms.txt", contentType:"text/plain", content:index}
  ];
}
