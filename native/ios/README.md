# Rivunex iOS and the HeyOven pilot

The Swift package targets iOS 16+. JavaScriptCore evaluates a trusted local bundle on the main thread. UIKit owns the controls. The example app in `Pilot/HeyOven.xcodeproj` links the local `RivunexIOS` product and copies the same `heyoven.js` resource as the simulator tests. There is no remote code loader or WebView. This runtime does not sandbox untrusted scripts.

## Build and run on a Mac

Use Node 22.13+, Xcode 16+ and an installed iOS simulator. From the repository root, build the workspace and both test resources.

```sh
npm ci --ignore-scripts
npm run build
node tools/native.mjs bundle
npm run build:ios-example
cp examples/native-ios/dist/app.js native/ios/Tests/RivunexIOSTests/Fixtures/app.js
xcrun simctl list devices available
```

Set `RIVUNEX_SIMULATOR` to an installed iPhone simulator UDID. From the repository root, run the Swift package tests and launch the pilot.

```sh
cd native/ios
dest="platform=iOS Simulator,id=${RIVUNEX_SIMULATOR:?Set an installed iPhone UDID}"
xcodebuild -scheme RivunexIOS -destination "$dest" -parallel-testing-enabled NO test CODE_SIGNING_ALLOWED=NO
xcodebuild -project Pilot/HeyOven.xcodeproj -scheme HeyOven -configuration Debug \
  -destination "$dest" -derivedDataPath "$PWD/DerivedData" build
xcrun simctl bootstatus "$RIVUNEX_SIMULATOR" -b
xcrun simctl install "$RIVUNEX_SIMULATOR" DerivedData/Build/Products/Debug-iphonesimulator/HeyOven.app
xcrun simctl launch "$RIVUNEX_SIMULATOR" dev.rivunex.pilot
xcrun simctl openurl "$RIVUNEX_SIMULATOR" rivunexpilot://recipe/black-bean-tacos
```

The tests exercise the counter, UIKit controls, search, cooking steps, back, lifecycle, exact links, SQLite stale-write rejection, and save/removal across fresh JS contexts and database connections. Missing generated resources fail the tests. For a manual check, save a recipe, terminate the app, reopen it, then check the saved-only filter. Rebuild after bundling new TypeScript.

## Opt-in signing

On a Mac configured with your development team, certificate and provisioning profile, initialize a separate app with an identifier you control. Run from the repository root. Replace the example ID and supply your own local export options plist with `destination` set to `export` and the desired signing method.

```sh
node tools/native.mjs init cookbook dev.example.cookbook
RIVUNEX_TEAM="$YOUR_TEAM_ID" RIVUNEX_EXPORT_PLIST="$HOME/ExportOptions.plist" \
  node tools/native.mjs release ios cookbook
```

The archive and IPA export stay in `examples/native-cookbook/dist/`. Keep signing material out of version control. The pilot has no distribution artwork or store metadata. A simulator run cannot verify provisioning, biometric hardware, camera or haptic output.

## Host boundaries

- Retain one `NativeHost` per scene. Pass its root stack, optional `OfflineStore`, presenting controller and a dictionary of allowed images. The pilot maps `recipe` to a local image or system symbol. Call `setActive(_:)` on foreground/background changes and `close()` on permanent disconnection.
- A vertical scroll view owns one content stack. Buttons respect Reduce Motion. The pilot forwards edge swipe and VoiceOver escape to back navigation. Incoming links must match one of the three full recipe URLs on launch or while running. Width modes fill available width, wrapping is unsupported and input error text is an accessibility hint.
- `rivunexStore` exposes only read and atomic compare-and-set. Each snapshot is limited to 256 KiB of UTF-8 with no raw NUL. Keys contain 1–80 ASCII letters, digits, dots, underscores or hyphens. SQLite is synchronous and unencrypted. Use it for small offline records. The pilot performs no network sync.
- JavaScript receives only alert and light haptic feedback through `rivunexDevice`. The optional Swift-only `DeviceServices` handles clipboard, camera, one-shot location, biometrics and local notifications. Request access from a user action and call `cancel()` when disconnecting. Enable camera, location or Face ID in an embedding app by adding truthful `NSCameraUsageDescription`, `NSLocationWhenInUseUsageDescription` or `NSFaceIDUsageDescription` entries respectively. The pilot omits those permissions. `KeychainStore` stores native secrets using device-only, unlocked access.

## Optional background sync for an embedding app

HeyOven leaves background processing disabled. To opt in, enable **Background Modes → Background processing** on your app target. Merge these entries into the app’s Info.plist, using a task ID you own.

```xml
<key>UIBackgroundModes</key>
<array><string>processing</string></array>
<key>BGTaskSchedulerPermittedIdentifiers</key>
<array><string>dev.example.cookbook.sync</string></array>
```

Create `let sync = BackgroundSync(identifier: "dev.example.cookbook.sync")`. In the app delegate’s `application(_:didFinishLaunchingWithOptions:)`, call `sync.register { try await queue.flushOneBatch() }` exactly once and check its Boolean result. Supply your own sendable queue and transport. When changes are pending, call `try sync.schedule(earliestBegin: nextAttempt)` with a `Date?`. Resubmit for remaining work. Use `sync.cancelPending()` to withdraw a queued request.

iOS chooses when to run with network connectivity. Each launch has a 20-second local limit and may expire earlier. Expiry requests cooperative cancellation and reports failure once. Check cancellation before committing results, use bounded I/O, and make retries idempotent. Keep UIKit and the foreground JavaScript context out of this worker. Test actual scheduler delivery on a device.
