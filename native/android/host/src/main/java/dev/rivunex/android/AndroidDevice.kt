package dev.rivunex.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.hardware.biometrics.BiometricPrompt
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Looper
import android.provider.MediaStore
import android.view.HapticFeedbackConstants
import android.view.View

/**
 * Main-thread services. The embedding Activity controls prompts and forwards results.
 * Only haptic and alert are installed in the script global scope.
 */
class AndroidDevice internal constructor(private val root: View) : AutoCloseable {
    enum class Permission { CAMERA, PRECISE_LOCATION, NOTIFICATIONS }
    enum class Status { UNAVAILABLE, PROMPT, DENIED, GRANTED }

    private companion object {
        const val PERMISSION_REQUEST = 0x5276
        const val PHOTO_REQUEST = 0x5277
        const val CHANNEL = "rivunex-local"
    }

    private var active = true
    private var dialog: AlertDialog? = null
    private var permissionRequest: Pair<Permission, (Status) -> Unit>? = null
    private val denied = mutableSetOf<Permission>()
    private var photo: ((Bitmap?) -> Unit)? = null
    private var location: CancellationSignal? = null
    private var biometric: CancellationSignal? = null

    private fun checkActive() {
        check(Looper.myLooper() == Looper.getMainLooper() && active) { "Foreground host required" }
    }

    private fun activity(): Activity {
        checkActive()
        val owner = root.context as? Activity ?: error("Activity required")
        check(!owner.isFinishing && !owner.isDestroyed) { "Activity is closing" }
        return owner
    }

    internal fun setActive(value: Boolean) {
        active = value
        if (!value) {
            dialog?.dismiss()
            dialog = null
            location?.cancel()
            location = null
            biometric?.cancel()
            biometric = null
        }
    }

    fun haptic(): Boolean {
        checkActive()
        return root.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
    }

    fun alert(title: String, message: String) {
        val owner = activity()
        require(title.length <= 128 && message.length <= 4096)
        dialog?.dismiss()
        dialog = AlertDialog.Builder(owner)
            .setTitle(title).setMessage(message).setPositiveButton(android.R.string.ok, null)
            .show()
    }

    private fun permissionNames(kind: Permission): Array<String> = when (kind) {
        Permission.CAMERA -> arrayOf(Manifest.permission.CAMERA)
        Permission.PRECISE_LOCATION -> arrayOf(
            Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION
        )
        Permission.NOTIFICATIONS -> if (Build.VERSION.SDK_INT >= 33) {
            arrayOf(Manifest.permission.POST_NOTIFICATIONS)
        } else emptyArray()
    }

    @Suppress("DEPRECATION")
    fun permission(kind: Permission): Status {
        val context = root.context
        val names = permissionNames(kind)
        val declared = context.packageManager.getPackageInfo(
            context.packageName, PackageManager.GET_PERMISSIONS
        ).requestedPermissions.orEmpty()
        if (names.any { it !in declared }) return Status.UNAVAILABLE
        if (names.all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) {
            if (kind == Permission.NOTIFICATIONS &&
                context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() != true
            ) return Status.DENIED
            return Status.GRANTED
        }
        return if (kind in denied) Status.DENIED else Status.PROMPT
    }

    fun requestPermission(kind: Permission, result: (Status) -> Unit) {
        val owner = activity()
        check(permissionRequest == null) { "Permission request pending" }
        val status = permission(kind)
        val names = permissionNames(kind)
        if (status == Status.UNAVAILABLE || status == Status.GRANTED || names.isEmpty()) {
            result(status)
            return
        }
        owner.requestPermissions(names, PERMISSION_REQUEST)
        permissionRequest = kind to result
    }

    fun onRequestPermissionsResult(requestCode: Int): Boolean {
        if (requestCode != PERMISSION_REQUEST) return false
        val (kind, result) = permissionRequest ?: return false
        permissionRequest = null
        denied.add(kind)
        val status = permission(kind)
        if (status == Status.GRANTED) denied.remove(kind)
        result(status)
        return true
    }

    private fun clipboard(): ClipboardManager {
        val owner = activity()
        check(owner.hasWindowFocus()) { "Window focus required" }
        return checkNotNull(owner.getSystemService(ClipboardManager::class.java))
    }

    fun readClipboard(): String? {
        val clip = clipboard().primaryClip ?: return null
        if (clip.itemCount == 0) return null
        // Read plain text only. Never dereference URIs supplied by other applications.
        return clip.getItemAt(0).text?.takeIf { it.length <= 100000 }?.toString()
    }

    fun writeClipboard(text: String) {
        require(text.length <= 100000)
        clipboard().setPrimaryClip(ClipData.newPlainText("", text))
    }

    /** A user-approved system camera preview, without a file or URI grant. */
    @Suppress("DEPRECATION")
    fun capturePreview(result: (Bitmap?) -> Unit) {
        val owner = activity()
        check(photo == null && permission(Permission.CAMERA) == Status.GRANTED)
        owner.startActivityForResult(Intent(MediaStore.ACTION_IMAGE_CAPTURE), PHOTO_REQUEST)
        photo = result
    }

    @Suppress("DEPRECATION")
    fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
        if (requestCode != PHOTO_REQUEST) return false
        val result = photo ?: return false
        photo = null
        val preview = if (resultCode == Activity.RESULT_OK) data?.extras?.get("data") as? Bitmap else null
        result(preview)
        return true
    }

    /** Single GPS fix, API 30+. A null result means no fix. Backgrounding cancels delivery. */
    @SuppressLint("MissingPermission") // Checked via permission() just before the request.
    fun locate(result: (Location?) -> Unit) {
        val owner = activity()
        check(Build.VERSION.SDK_INT >= 30 && location == null)
        check(permission(Permission.PRECISE_LOCATION) == Status.GRANTED)
        val manager = checkNotNull(owner.getSystemService(LocationManager::class.java))
        check(manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) { "GPS unavailable" }
        val signal = CancellationSignal()
        manager.getCurrentLocation(LocationManager.GPS_PROVIDER, signal, owner.mainExecutor) {
            if (location === signal && active) {
                location = null
                result(it)
            }
        }
        location = signal
    }

    /** Interactive biometric check, API 28+. Does not unlock a key or authorize a server operation. */
    fun authenticate(title: String, result: (Boolean) -> Unit) {
        val owner = activity()
        check(Build.VERSION.SDK_INT >= 28 && biometric == null)
        check(owner.checkSelfPermission(Manifest.permission.USE_BIOMETRIC) == PackageManager.PERMISSION_GRANTED)
        require(title.isNotBlank() && title.length <= 128)
        val signal = CancellationSignal()
        fun finish(success: Boolean) {
            if (biometric === signal && active) {
                biometric = null
                result(success)
            }
        }
        val prompt = BiometricPrompt.Builder(owner)
            .setTitle(title)
            .setNegativeButton(owner.getString(android.R.string.cancel), owner.mainExecutor) { _, _ -> finish(false) }
            .build()
        prompt.authenticate(signal, owner.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = finish(true)
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) = finish(false)
        })
        biometric = signal
    }

    @SuppressLint("MissingPermission") // Includes POST_NOTIFICATIONS on API 33+.
    fun notifyLocal(id: Int, smallIcon: Int, title: String, body: String) {
        val owner = activity()
        check(permission(Permission.NOTIFICATIONS) == Status.GRANTED)
        require(title.length <= 128 && body.length <= 4096 && smallIcon != 0)
        val manager = checkNotNull(owner.getSystemService(NotificationManager::class.java))
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Local", NotificationManager.IMPORTANCE_DEFAULT))
        manager.notify(id, Notification.Builder(owner, CHANNEL)
            .setSmallIcon(smallIcon).setContentTitle(title).setContentText(body).setAutoCancel(true).build())
    }

    override fun close() {
        setActive(false)
        permissionRequest = null
        photo = null
        denied.clear()
    }
}
