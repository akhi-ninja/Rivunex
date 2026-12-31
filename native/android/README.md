# Rivunex Native for Android

The `:host` Kotlin library uses Android Views and an interpreted Rhino runtime. The `:app` module installs the HeyOven pilot as `dev.rivunex.pilot`. Its recipe catalog runs offline. The pilot requests no dangerous permissions and has no network permission.

## Run the pilot

Use Node 22.13+, JDK 17, Gradle 8.9 and Android SDK 35 with platform tools. Set `ANDROID_HOME` or configure `native/android/local.properties`. There is no Gradle wrapper. Run from the repository root with an API 26+ device or emulator connected.

```sh
npm ci --ignore-scripts
npm run build
node tools/native.mjs bundle
cd native/android
gradle --no-daemon :host:assembleDebug :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n dev.rivunex.pilot/.MainActivity
adb shell am start -a android.intent.action.VIEW -d rivunexpilot://recipe/black-bean-tacos dev.rivunex.pilot
```

The bundle command copies the generated script to `app/src/main/assets/heyoven.js`. Rebuild the APK after changes. A missing bundle fails the app build. The counter remains a separate library test fixture.

## Run instrumentation

After building the framework and bundling the pilot, run from the repository root on a fresh API 35 test emulator with the bundled sample catalog.

```sh
npm run build:android-example
mkdir -p native/android/host/src/androidTest/assets
cp examples/native-android/dist/app.js native/android/host/src/androidTest/assets/app.js
cd native/android
gradle --no-daemon :host:assembleDebugAndroidTest :app:assembleDebugAndroidTest
gradle --no-daemon :host:connectedDebugAndroidTest :app:connectedDebugAndroidTest
```

The library tests cover the TypeScript counter, input, listener disposal, scroll and image ownership, lifecycle, SQLite conflicts and Keystore round trips. The pilot tests launch the installed Activity, save and remove a favorite across recreation, filter recipes, advance cooking steps and exercise cold and warm links. Reports appear under each module's `build/reports/androidTests`. Hardware prompts and process death require separate device testing.

## Signing

From the repository root create an app with your own ID using `node tools/native.mjs init cookbook com.example.cookbook`. Supply `RIVUNEX_KEYSTORE` (absolute path outside the repository), `RIVUNEX_STORE_PASSWORD`, `RIVUNEX_KEY_ALIAS` and `RIVUNEX_KEY_PASSWORD` via a secret manager. Run `node tools/native.mjs release android cookbook`. It opts into `-PsignPilot=true :app:bundleRelease` and produces an AAB under the new project's `native/android/app/build/outputs/bundle/release/`. Without that Gradle property, release artifacts are unsigned. The build never uploads them.

## Embedding and limits

- Retain `NativeHost(root)` on the main thread, evaluate a trusted bundled script once, call `lifecycle("active")` and `lifecycle("background")`, and `close()` on destruction. See `MainActivity.kt` for system Back, insets and the exact allowlist for incoming recipe links. A custom scheme does not authenticate a sender.
- The version-1 bridge supports a vertical scroll view with one stack, bundled drawables, input, buttons, press animation and a system alert. Pass an image name to drawable-ID map as the second constructor argument to replace the default `recipe` icon. Width presets use the available space. Line wrapping for stacks and inherited dark styling remain unsupported.
- Rhino and SQLite calls run synchronously on the UI thread. Keep scripts and documents small. `rivunexStore` uses private, unencrypted SQLite with atomic compare-and-set, 1–80 character ASCII keys matching `[A-Za-z0-9._-]+`, and up to 256 KiB of UTF-8 text per value. Use `null` for absence or deletion. Favorites survive recreation. Screens and cooking progress reset.
- JavaScript receives only `rivunexDevice.haptic()` and `alert(title, message)` for device feedback. The host is intended for trusted code. Sensitive adapters stay in Kotlin. Use `AndroidSecrets(context)` on a worker thread for small values up to 4 KiB. It uses an Android Keystore AES-GCM key and app-private storage excluded from backup.
- For opt-in services, declare only the permissions your application uses. Ask for `CAMERA` for a system camera thumbnail, both location permissions for a precise GPS fix (API 30+), or `POST_NOTIFICATIONS` for immediate local notifications (API 33+). Call `host.device.requestPermission` from a user action and forward Activity results to `host.device.onRequestPermissionsResult(requestCode)` and `host.device.onActivityResult(requestCode, resultCode, data)`. Reserve request codes `0x5276` and `0x5277`. Biometric prompts require API 28+ and `USE_BIOMETRIC`. Clipboard access requires window focus. Backgrounding cancels location and biometric callbacks. Activity destruction drops outstanding results.

## Optional background sync

The pilot never schedules work. To opt in, add a service and network-state permission to the **consuming app** manifest. Declare `INTERNET` separately if its transport needs it.

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <application>
        <service android:name=".RecipeSyncJob" android:exported="true"
            android:permission="android.permission.BIND_JOB_SERVICE" />
    </application>
</manifest>
```

Implement the transport in your app. In this example `recipeQueue` is the app's durable, idempotent queue and `drain` returns true once all eligible changes are committed.

```kotlin
class RecipeSyncJob : OfflineSyncJob() {
    override fun sync(params: JobParameters, cancellation: CancellationSignal): Outcome {
        val network = if (Build.VERSION.SDK_INT >= 28) params.network else null
        return if (recipeQueue.drain(network, cancellation)) Outcome.COMPLETE else Outcome.RETRY
    }
}

// After committing local edits, reserve an app-wide job ID and check scheduling success.
fun queueSync(context: Context) =
    OfflineSyncJob.schedule(context, RecipeSyncJob::class.java, 410, unmetered = true)
// On logout, cancel queued and running work.
fun stopSync(context: Context) = OfflineSyncJob.cancel(context, 410)
```

Jobs run once when connectivity permits. Omit `unmetered` to allow metered connections. Use the supplied network on API 28+ and respect cancellation and thread interruption. The worker runs independently of the Activity and its JS context. A retry result or exception requests exponential backoff starting at 30 seconds. Handle permanent failures in the app. Reusing an ID replaces the previous job. Keep cancellation handlers nonblocking. Jobs do not survive reboot, so check for pending edits on startup and reschedule as needed.
