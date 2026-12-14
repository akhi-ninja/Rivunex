import {untrack} from "@rivunex/core";

export interface RuntimeDiagnostic {
  readonly boundary: "mount" | "async";
  readonly phase: "content" | "load" | "ready" | "fallback" | "cleanup";
  readonly attempt: number;
}

export interface BoundaryOptions {
  /** Receives metadata only. Reporting failures do not interrupt recovery. */
  onDiagnostic?: (event: RuntimeDiagnostic) => void | Promise<void>;
}

export function report(options: BoundaryOptions, event: RuntimeDiagnostic): void {
  if (!options.onDiagnostic) return;
  try {
    const result = untrack(() => options.onDiagnostic!(Object.freeze(event)));
    if (result) void Promise.resolve(result).catch(() => {});
  } catch { /* Reporting is best effort. */ }
}
