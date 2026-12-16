# Publishing the Rivunex alpha

> **Historical preview documentation.** For stable apps, follow [Getting started](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) and the [web 1.0.0 release notes](releases/web-1.0.md). The alpha workflow is outside this release.

The manually dispatched **Publish Rivunex alpha** workflow never runs on pushes or PRs. It accepts only main, the literal approval phrase, a successful reviewed main CI run and its exact SHA. The approved candidate must also have successful Security, Browser integration, Native SDK integration and Comparative benchmarks runs. It downloads the existing public-format artifact and verifies all 25 names, manifest versions, internal dependency order, SHA-256 and SHA-512, and rejects lifecycle scripts. It does not rebuild the packages or expose npm credentials to build steps.

Before dispatch, the maintainer must complete the security checklist, including resolving Dependency Review, review final artifact contents and licenses, confirm scope ownership and token write permission, and configure the GitHub environment npm-release with main-only deployment and required human approval where supported. The environment is named in YAML, but GitHub does not automatically enforce protection merely because it is named. Do not dispatch until the review is complete. Use the existing repository secret NPM_TOKEN (never put it in code or a message). For the first release the token must support package creation and CI publishing under the organization, including applicable 2FA requirements. Revoke temporary credentials after use. Trusted publishing should be configured for subsequent releases.

## Sponsor and documentation release

For `0.1.0-alpha.2`, use the successful main CI run **after** the sponsor changes merge. Verify the artifact contains the MYC.dev banner, documentation URL and GitHub Sponsors funding metadata in all 25 packages. The original alpha.1 artifact is immutable and cannot carry these updates.

Open Actions → Publish Rivunex alpha → Run workflow on main. Enter `publish 0.1.0-alpha.2`, the reviewed main CI run ID and that run’s exact 40-character commit SHA. The workflow uses npm provenance and alpha dist-tag, never latest explicitly. Note that a first-ever package may have registry-specific default-tag behavior; verify actual dist-tags. If npm rejects provenance or authentication, stop; do not silently disable provenance or change scope. The preflight rejects conflicting immutable versions, skips exact matching versions and checks registry integrity after each publish. A partial failure requires review before rerun. No automatic retries of publishing, unpublishing, or version overwrites.

After all 25 versions are verified, check registry provenance and dist-tags, install from npm in a clean consumer, and create a GitHub prerelease targeting the reviewed candidate commit, not merely the workflow commit. No registry publication is claimed until workflow evidence exists.

## Staged first releases

The alpha workflow uses its own `NPM_TOKEN`. Web 1.0 uses `NPM_STAGE_TOKEN` and a separate approval process. Never run the alpha workflow to release web 1.0.

Before any submission, the alpha preflight checks pending entries on npm. It stops on an overlapping web submission, conflicting tag, mismatched archive or unexplained placeholder. A historical `0.0.0-stage` marker can remain after a web release. Only an exact pending alpha version with the expected tag, downloaded SHA-512 integrity and SHASUM goes on the alpha review list. Verify its publisher and contents before approving with 2FA. Recheck all registry digests after approval.

## Check public availability independently

CI runs a read-only comparison against the public npm registry after verifying the archives. A successful pre-publication CI run does not imply public availability. Use the original reviewed artifact for the post-publication check.

```sh
node scripts/publish-alpha.mjs /path/to/candidate --verify
node scripts/registry-status.mjs /path/to/candidate/release-plan.json --require-published
```

The strict command requires the candidate integrity and alpha tag to match for every package. It does not publish anything. Use `--report` for an informational check before publication. A 404 means the package was not visible to that client. An unknown result means the lookup failed or the response was incomplete. Check staging in npm for first releases. Investigate conflicting digests before taking any further publishing action. Verify provenance and perform a clean registry install separately.
