import { compile, type CompileOptions, type CompileResult, type CompilerDiagnostic } from "@rivunex/compiler";

type Target = NonNullable<CompileOptions["target"]>;

/** One LRU per dev server. Reuse only byte-identical inputs for the same file and target. */
export function createDevCompiler(limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError("Invalid Rivunex dev cache size");
  const entries = new Map<string, { source: string; result: CompileResult }>();
  return (source: string, fileName: string, target: Target): CompileResult => {
    const key = target + ":" + fileName;
    const previous = entries.get(key);
    entries.delete(key);
    if (previous && previous.source === source) {
      entries.set(key, previous);
      return previous.result;
    }
    const result = compile(source, { fileName, target, sourceMap: true });
    if (limit && result.code !== null) {
      entries.set(key, { source, result });
      if (entries.size > limit) entries.delete(entries.keys().next().value!);
    }
    return result;
  };
}

const hints: Record<string,string> = {
  "RIV-COMP-001": "Pass attributes individually, for example id={props.id}.",
  "RIV-COMP-002": "Render a list with each() and a stable key.",
  "RIV-COMP-003": "Keep one value for each attribute or children property.",
  "RIV-COMP-006": "Pass a function, for example onClick={handleClick}.",
  "RIV-COMP-009": "Use ref={field} with a ref object or callback."
};

export function diagnosticMessage(diagnostic: CompilerDiagnostic): string {
  const hint = hints[diagnostic.code];
  return diagnostic.code + ": " + diagnostic.message + (hint ? " " + hint : "");
}
