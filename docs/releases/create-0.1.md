# @rivunex/create 0.1.0 release candidate

This standalone CLI scaffolds a Rivunex Web 1.0.0 project. Its npm name is `@rivunex/create` and its installed command is `create-rivunex`. The source manifest stays private. The candidate contains the CLI and its reference snapshot, with no runtime dependencies or installation scripts.

Until publication, use the [AI starter and tools](https://www.rivunex.org/build-with-ai/). After npm approval, the versioned command is `npx @rivunex/create@0.1.0 my-app --ai`.

## Review the candidate

From the checkout, use an empty directory outside the repository.

```sh
out="$(mktemp -d)"
node --test scripts/cli-release.test.mjs
node scripts/cli-release.mjs --pack "$out"
node scripts/test-cli-consumer.mjs "$out"
```

The consumer installs the local archive offline, checks its integrity and runs the scoped npx command in a temporary project. It verifies scaffolding, CLI checks, the reference and filtered project memory.

## Stage and verify

1. After merge, review the CI run on the exact current main commit. Check the `rivunex-cli-candidate` artifact contains only `rivunex-create-0.1.0.tgz` and `release-plan.json`. Confirm the package identity, archive checksum and plan digest. Discard inputs from the earlier unscoped candidate.
2. Wait for CI, security, browser integration, native SDK integration and comparative benchmarks to pass. The owner can then dispatch **Stage or verify @rivunex/create 0.1.0** on main with `stage cli 0.1.0`, the main CI run ID, the full commit SHA and the plan SHA-256. Use the existing `npm-release` environment and its access to the Rivunex scope.
3. Match the staged package name, version, `latest` tag and SHASUM to the reviewed archive before approving on npm with 2FA. A first submission can create a `0.0.0-stage` placeholder. If staging was interrupted, reconcile the existing submission before selecting `resume staging cli 0.1.0`.
4. Dispatch `verify cli 0.1.0` with the same reviewed inputs. Check public integrity, provenance and the fresh npm consumer test before announcing availability.
