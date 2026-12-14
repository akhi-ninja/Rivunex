/** Both adapters use the same versioned envelope and validation boundary. */
export function readSnapshot<S>(raw: string, decode: (data: unknown, version: number) => S): S {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null ||
      !("version" in parsed) || typeof parsed.version !== "number" || !("data" in parsed)) {
    throw new Error("Invalid persisted store envelope");
  }
  return decode(parsed.data, parsed.version);
}

export function serializeSnapshot(version: number, data: unknown): string {
  const envelope = { version, data };
  return JSON.stringify(envelope, function (key, value) {
    if (key === "data" && this === envelope && ["undefined","function","symbol"].includes(typeof value))
      throw new TypeError("Expected JSON-compatible persisted data");
    return value;
  });
}
