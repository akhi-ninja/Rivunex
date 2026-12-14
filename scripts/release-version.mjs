export const baselineVersion = "0.1.0-alpha.1";
export const candidateVersion = "0.1.0-alpha.2";

// The current release train allows exactly one alpha increment per release.
export function assertNextAlpha(previous, next) {
  const alpha = /^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))-alpha\.(0|[1-9]\d*)$/;
  const from = alpha.exec(previous);
  const to = alpha.exec(next);
  if (!from || !to || from[1] !== to[1] || BigInt(to[2]) !== BigInt(from[2]) + 1n) {
    throw Error("Expected the next alpha in the same release series");
  }
}
assertNextAlpha(baselineVersion, candidateVersion);
