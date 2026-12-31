# Rivunex Native 1.0 development preview

**Decision · Preview only.** Test the Android and iOS implementation in a branch or an isolated app. Production deployments and stable API guarantees remain out of scope for this build. The Web 1.0 package set and lockfile are unchanged.

## Run the HeyOven pilot

The reference app uses its own identifier, `dev.rivunex.pilot`. It renders recipe details, ingredient search, saved favorites, and step-by-step cooking using native controls. It never signs in to HeyOven, starts a paid recipe generation, uploads a photo or writes to a production account.

From a fresh checkout with Node 22.13+ or 24, run these commands at the repository root.

```sh
npm ci --ignore-scripts
npm run build
node tools/native.mjs doctor
node tools/native.mjs bundle
node --experimental-strip-types --test packages/native/test/*.test.ts
node --test examples/heyoven-native/test.mjs
node tools/native.mjs debug android
# Run on macOS with Xcode and an installed iOS simulator.
node tools/native.mjs debug ios
```

Open the [Android app](../../native/android/README.md) in Android Studio or the [iOS project](../../native/ios/README.md) in Xcode. The platform guides cover installing, running SDK tests and opting into signed builds. To create an independent workspace example, run `node tools/native.mjs init cookbook dev.example.cookbook`, then `node tools/native.mjs dev cookbook`. The watcher rebundles local edits. Rebuild and relaunch the native target to load them. A new project inherits the pilot screens and native host sources. Replace the branding, link routes, app icons and example data before distribution.

### Two data modes

CI uses a fixed, abbreviated fixture. To repeat the live-data check run `node tools/native.mjs bundle-live` and `node --test examples/heyoven-native/test.mjs`. This reads only [Tamil Lemon Rice](https://www.heyoven.com/recipes/tamil-lemon-rice), [Black Bean Tacos](https://www.heyoven.com/recipes/black-bean-tacos) and [Mushroom Yaki Udon](https://www.heyoven.com/recipes/mushroom-yaki-udon). The importer validates recipe schema and compiles data into the ignored local bundle. It never evaluates page scripts. Build directly in the IDE to use this bundle. The CLI debug, release and ordinary bundle commands restore the fixture.

### Review walkthrough

1. Launch the installed pilot, save Tamil Lemon Rice and turn on airplane mode. Fully close and reopen the app. Confirm the saved state and the saved-only filter.
2. Remove the favorite. Reopen and verify the removal survives. Search for tortillas, check a no-match query, then open Black Bean Tacos. Advance and reverse a step. Use Android Back or the iOS edge gesture.
3. Open `rivunexpilot://recipe/mushroom-yaki-udon` cold and warm. A query string or unknown recipe must leave the current route unchanged. Exercise background, foreground, rotation, large text and screen readers.
4. For storage testing, exercise an interrupted upload, retry and a revision conflict against a dedicated test transport. The reference app only saves locally. See the [delivery contract](../../packages/native/README.md#offline-delivery).

## Seven work areas

| Area | Included for review | Evidence needed before stable |
| --- | --- | --- |
| Runtime | Lifecycle, disposal, guarded Back, allowlisted links | Physical memory, process death, sustained navigation and OS upgrade testing |
| UI | Scroll, images, keyed lists, input, alerts, gestures and press feedback | Screen readers, keyboard, text scaling and large collections on real devices |
| Device APIs | Isolated native camera, location, biometrics, secure storage, clipboard, haptics and local notifications | Hardware grant, denial and cancellation paths. Push delivery requires a provider and app entitlements |
| Offline | SQLite conditional writes, durable leases, retry, cancellation, conflicts and OS scheduling adapters | Authenticated end-to-end sync, server deduplication and real background scheduling |
| Tooling | Workspace generator, watch, bundle, debug and opt-in AAB / IPA export | Signing identities, provisioning, store artwork and clean-machine verification |
| Validation | Native instrumentation and simulator suites, HeyOven catalog integration, test artifacts | Signed builds on physical devices, crash and performance measurements, Play internal and TestFlight testing |
| Distribution | Reproducible private JS preview and external consumer tests | Reviewed public API baseline, migration and rollback, published artifact integrity and provenance |

## Preview packaging

```sh
node --test scripts/native-preview.test.mjs
node scripts/native-preview.mjs "$(mktemp -d)" --test-install
```

The private archive is named `@rivunex/native@1.0.0-preview.1`. It contains six JS entry points and declarations, the platform-neutral UI contract, and an exact dependency on the published core 1.0.0. The host SDKs stay in source. A clean installation exercises imports, type checking, mounting, updates and disposal. No registry write, app distribution or production build is part of this PR.

## Release record

For each release candidate retain the commit, archive hashes, toolchain versions, device model and OS, test build number, signed artifact reference, suite results, crash reports and performance measurements. Keep account data, private device identifiers and signing keys out of source control. Test upgrade from the previous build and rollback on a copy of offline data. Verify that queued writes survive both transitions. Resolve or document every known regression and obtain maintainer review before changing any stability claim.
