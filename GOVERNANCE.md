# Project Governance

Rivunex is an independent open-source project under the MIT License. The creator and repository owner, [Akhil Gopinath (@akhi-ninja)](https://github.com/akhi-ninja), is the initial maintainer and release authority.

Contributors may propose changes through issues and pull requests. Maintainers review correctness, compatibility, security, accessibility and alignment with the architecture. Significant decisions should be recorded in public RFCs or architecture decision records. Seek consensus and document unresolved tradeoffs; maintainers make final decisions when consensus cannot be reached.

The project policy is to require non-author human review and passing applicable checks for code changes before merge. Branch protection and reviewer availability must be established to enforce this policy. Maintainers should recuse themselves from conflicts of interest where possible.

For the [web 1.0 release](docs/web-stability.md#stable-web-release-procedure), the repository owner may stage the ten reviewed archives after all five workflows pass on main. The final release decision takes place on npm with a maintainer's two-factor authentication. This permits a solo maintainer to approve the staged versions without a separate GitHub deployment reviewer. Existing repository and environment protections still apply. This release procedure does not change the code review policy.

The [optional AI 1.1.0 release](docs/releases/ai-1.1.md) follows the same owner staging and npm approval procedure for one reviewed archive, `@rivunex/ai@1.1.0`. Its workflow and approval are separate from web 1.0 and alpha releases.

New maintainers may be invited based on sustained constructive contributions, technical judgment and community trust. Release authority and repository access remain with authorized maintainers. Changes to governance should be proposed publicly and reviewed before adoption.
