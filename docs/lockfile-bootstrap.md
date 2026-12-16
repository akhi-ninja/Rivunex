# npm lockfile bootstrap

**Historical setup record.** The lockfile is committed. Use `npm ci --ignore-scripts` from the repository root for normal development. See [Contributing](../CONTRIBUTING.md).

The release candidate requires a real npm-generated lockfile, not a manually invented dependency resolution. The initial CI bootstrap preserves the existing lifecycle-script-disabled installation path only while the repository has no committed lockfile. CI validates the generated npm v3 lockfile and uploads the actual package-lock.json as the npm-lockfile-candidate artifact. It prints a SHA-256 digest. Use the artifact from a successful run for the exact reviewed commit, verify its digest, review dependency versions/sources/integrities and commit it in a dedicated PR. Do not auto-commit unreviewed artifacts.

Once the lockfile is present, CI and the security audit workflow use npm ci --ignore-scripts rather than resolving new dependencies. A subsequent PR must remove the missing-lockfile fallback entirely to make locked installation mandatory. Run npm ci, npm audit, full CI and inspect SBOM output on that PR. A successful generated artifact does not establish reproducibility until the actual file is committed and clean locked installs pass.

The verification script checks root and workspace versions, declared dependency maps, workspace links, npm registry HTTPS sources and integrity metadata. It does not cryptographically verify downloaded content itself (npm performs integrity verification), prove package trustworthiness, check license compatibility or guarantee a complete dependency graph. The validator intentionally rejects alternate registries and non-workspace local links; review policy changes explicitly. Candidate generation and verification remain informational for the final release gate until the committed lockfile and mandatory npm ci migration are complete.

Local reproduction: npm install --package-lock-only --ignore-scripts --no-audit --no-fund; node scripts/verify-lockfile.mjs; npm ci --ignore-scripts. Review changes before committing. Do not use --force or --legacy-peer-deps to conceal conflicts. Native Gradle and Swift dependency reproducibility are separate tasks.

## Committed candidate

Phase 43B commits the exact npm-generated lockfile from CI run 48597117222 (artifact 16428064500), SHA-256 `3bc52c7dc497bc8e9490af7425700dbbd908a8bfb9ea0dba3b39f50252ea77d3`. The 80,328-byte file contains 203 entries. The Git blob ID matches the verified local file (`35e1bb50b16409bef41138744d30e5ea92ff6a18`). The temporary fallback is removed from CI and Security; both now require a valid lockfile and npm ci. Clean locked CI results must pass before merging. External dependencies in the independent tarball-consumer test are still resolved separately; native SDKs and action pinning remain separate work.
