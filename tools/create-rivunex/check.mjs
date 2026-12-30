import { lstatSync, opendirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Resolve the parser beside this tool only. Never import the inspected app's
// configuration, follow tsconfig extends, or run its scripts during --check.
function parser() {
  try { return createRequire(import.meta.url)("typescript"); }
  catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") throw error;
    return null;
  }
}

const ignored = new Set(["node_modules", "dist", "build", "coverage", "public", "vendor", "test", "tests", "__tests__"]);
const foreign = /^(?:react(?:-dom)?|next|@vitejs\/plugin-react(?:-swc)?)(?:\/|$)/;

function imports(file, code, ts) {
  if (!ts) {
    // Recognize simple single-line imports only. These are advisory.
    const pattern = /^import\b(?!\s+type\b)(?:[^;"']*?\bfrom)?\s*["']([^"']+)["']/;
    const simple = [];
    code.split("\n").forEach((text, i) => {
      const match = pattern.exec(text.trimStart());
      if (match) simple.push({ name: match[1], line: i + 1 });
    });
    return simple;
  }
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest);
  const found = [];
  for (const node of source.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
    if (node.isTypeOnly || node.importClause?.isTypeOnly || !node.moduleSpecifier) continue;
    const bindings = node.importClause?.namedBindings ?? node.exportClause;
    if (!node.importClause?.name && bindings?.elements?.length && bindings.elements.every(b => b.isTypeOnly)) continue;
    const name = node.moduleSpecifier.text;
    if (name) found.push({ name, line: source.getLineAndCharacterOfPosition(node.moduleSpecifier.getStart(source)).line + 1 });
  }
  return found;
}

// A literal plugins array can be checked directly. For a factory, imported
// config, or composed plugin list, avoid claiming certainty or evaluating JS.
function checkVite(file, code, ts, { errors, warnings }) {
  const message = file + ": register rivunex() from @rivunex/vite in plugins.";
  if (!ts) {
    if (/export\s+default\s*\{\s*(?:plugins\s*:\s*\[\s*\]\s*,?\s*)?\}/.test(code)) errors.push(message);
    else if (!code.includes("@rivunex/vite") || !/\brivunex\s*\(/.test(code)) warnings.push(message);
    return;
  }
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest);
  const names = new Set();
  for (const node of source.statements) {
    if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== "@rivunex/vite") continue;
    for (const item of node.importClause?.namedBindings?.elements ?? []) {
      if ((item.propertyName ?? item.name).text === "rivunex") names.add(item.name.text);
    }
  }
  const lists = [];
  function visit(node) {
    if (ts.isPropertyAssignment(node) && node.name.text === "plugins" && ts.isArrayLiteralExpression(node.initializer)) {
      lists.push(node.initializer.elements);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (lists.some(list => list.some(item => ts.isCallExpression(item) && names.has(item.expression.text)))) return;
  const simple = lists.length === 1 && lists[0].every(item => ts.isCallExpression(item) && ts.isIdentifier(item.expression));
  const literal = source.statements.some(node => ts.isExportAssignment(node)
    && ts.isObjectLiteralExpression(node.expression)
    && node.expression.properties.every(item => ts.isPropertyAssignment(item) && item.name.text !== "plugins"));
  (simple || literal ? errors : warnings).push(message);
}

export function checkProject(root) {
  const errors = [], warnings = [];
  const result = { errors, warnings };
  function limit() {
    if (errors.length + warnings.length >= 50) throw Error("Too many issues. Resolve the first 50 and retry.");
  }
  const ts = parser();
  if (!ts) warnings.push("Limited scan without TypeScript. Verify imports and run the project's typecheck and build.");
  const absolute = resolve(root);
  const stat = name => lstatSync(join(absolute, name), { throwIfNoEntry: false });
  let remaining = 8 * 1024 * 1024;
  function read(name, diagnostics = errors) {
    const info = stat(name);
    if (!info?.isFile() || info.size > 512 * 1024) {
      diagnostics.push(name + ": expected a regular file no larger than 512 KiB. Links are not read.");
      return;
    }
    remaining -= info.size;
    if (remaining < 0) throw Error("Source scan exceeded 8 MiB. Run the check in a smaller app directory.");
    return readFileSync(join(absolute, name), "utf8");
  }
  function json(name) {
    const code = read(name);
    if (code === undefined) return;
    try {
      if (name === "package.json" || !ts) return JSON.parse(code);
      const parsed = ts.parseConfigFileTextToJson(name, code);
      if (!parsed.error) return parsed.config;
    } catch {
      if (!ts && name !== "package.json") {
        warnings.push(name + ": cannot parse JSON with comments without TypeScript. Check jsxImportSource manually.");
        return;
      }
    }
    errors.push(name + ": fix invalid JSON.");
  }

  try {
    if (!stat("")?.isDirectory()) throw Error("Choose an existing Rivunex app directory. Symbolic links are skipped.");
    const pkg = json("package.json");
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) {
      if (!errors.length) errors.push("package.json: expected a package object.");
      return result;
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of ["@rivunex/core", "@rivunex/runtime-dom", "@rivunex/compiler", "@rivunex/vite", "vite", "typescript"]) {
      if (!deps[name]) errors.push("package.json: declare " + name + " for the Rivunex Web starter.");
    }
    const hybrid = Boolean(deps["@rivunex/react"]);
    for (const name of Object.keys(deps).filter(name => foreign.test(name))) {
      limit();
      warnings.push("package.json: review " + name + " and keep it only for intentional interoperability.");
    }

    const settings = json("tsconfig.json");
    const jsx = settings?.compilerOptions?.jsxImportSource;
    const inherited = jsx === undefined && (settings?.extends || settings?.references);
    if (settings !== undefined && jsx !== "@rivunex/compiler") {
      (inherited ? warnings : errors).push("tsconfig.json: " + (inherited ? "verify inherited" : "set") + ' jsxImportSource to "@rivunex/compiler".');
    }

    const vite = ["js", "mjs", "ts", "cjs", "mts", "cts"].map(ext => "vite.config." + ext).filter(stat);
    if (!vite.length) errors.push("Create vite.config.mjs and register rivunex() from @rivunex/vite.");
    if (vite.length > 1) warnings.push("Multiple Vite configs found. Checking " + vite[0] + ".");
    if (vite.length) {
      const code = read(vite[0]);
      if (code !== undefined) checkVite(vite[0], code, ts, result);
    }

    let budget = 4096;
    function scan(dir, depth) {
      const handle = opendirSync(join(absolute, dir));
      try {
        for (let entry; (entry = handle.readSync());) {
          if (--budget < 0 || depth > 16) throw Error("Source scan limit reached. Run the check in a smaller app directory.");
          limit();
          if (entry.name.startsWith(".") || ignored.has(entry.name)) continue;
          const path = join(dir, entry.name);
          if (entry.isSymbolicLink()) { warnings.push(path + ": skipped symbolic link."); continue; }
          if (entry.isDirectory()) { scan(path, depth + 1); continue; }
          if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(path) || /\.(?:test|spec|d)\.[^.]+$/.test(path)) continue;
          const code = read(path, warnings);
          if (!code) continue;
          for (const { name, line } of imports(path, code, ts)) {
            if (!foreign.test(name)) continue;
            limit();
            const report = hybrid || !ts ? warnings : errors;
            report.push(path + ":" + line + ": review " + name + ". Use Rivunex signals and @rivunex/runtime-dom for native views.");
          }
        }
      } finally { handle.closeSync(); }
    }
    scan("", 0);
  } catch (error) {
    errors.push("Cannot complete the Rivunex check. " + error.message);
  }
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { errors, warnings } = checkProject(process.cwd());
  for (const warning of warnings) console.warn("Warning:", warning);
  for (const error of errors) console.error("Error:", error);
  if (errors.length) process.exitCode = 1;
  else console.log("Rivunex project checks passed.");
}
