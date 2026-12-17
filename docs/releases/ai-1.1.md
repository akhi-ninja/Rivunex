# Optional AI 1.1.0 release

This release targets only `@rivunex/ai@1.1.0` on the public `latest` tag. It depends on `@rivunex/core@1.0.0`. The package contains the reactive chat controller, server handler and experimental text providers. The [chat interface](../../examples/ai-chat/main.tsx) is a source example. Applications that use only web 1.0 keep their existing dependencies.

## Review a candidate

The [CI workflow](../../.github/workflows/ci.yml) builds a separate `rivunex-ai-candidate` artifact. It checks the package contents and installs the archive with the public 1.0.0 dependencies in a clean TypeScript app. Provider protocol tests run without cloud credentials.

After review and merge, wait for CI, Security, Browser integration, Native SDK integration and Comparative benchmarks to pass on the same main push. Use the **AI** section of the main CI summary for the run ID, commit, plan SHA-256 and tarball SHASUM. Review the artifact before staging.

From a checkout of the reviewed commit, set `dir` to the extracted artifact directory. Run these checks without an npm token.

```sh
sha256sum "$dir/release-plan.json"
sha1sum "$dir/rivunex-ai-1.1.0.tgz"
tar -tzf "$dir/rivunex-ai-1.1.0.tgz"
tar -xOf "$dir/rivunex-ai-1.1.0.tgz" package/package.json
npm ci --ignore-scripts
node scripts/test-ai-consumer.mjs "$dir/rivunex-ai-1.1.0.tgz"
```

## Stage and approve on npm

1. Confirm release authorization and the existing `npm-release` environment protections. Use `NPM_STAGE_TOKEN` with stage access for the Rivunex scope. Keep 2FA enabled. A first submission may create a public `0.0.0-stage` placeholder.
2. As the repository owner, run [Stage or verify @rivunex/ai 1.1.0](https://github.com/akhi-ninja/Rivunex/actions/workflows/publish-ai.yml) on main. Choose `stage ai 1.1.0` and enter the reviewed run ID, commit and plan digest. If main has advanced, review its new candidate first.
3. Compare the staged name, version, tag, publisher and SHASUM on npm with the reviewed artifact and staging summary. Approve the matching entry using 2FA. If the job stops, reconcile public and staged entries before choosing `resume staging ai 1.1.0`. Stop on any discrepancy.
4. Run `verify ai 1.1.0` with the original inputs. This checks public integrity, the latest tag, npm signatures and provenance for the AI workflow and reviewed commit. It also repeats the consumer tests using a fresh public installation. Announce availability only after verification succeeds.

Keep web, alpha and native releases separate. See the [AI guide](../../packages/ai/README.md) for setup and the [npm staged publishing documentation](https://docs.npmjs.com/staged-publishing/) for approval details.
