package dev.rivunex.pilot

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowInsets
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import dev.rivunex.android.NativeHost

class MainActivity : Activity() {
    private var host: NativeHost? = null
    private var unregisterBack: (() -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this)
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { view, insets ->
                val safe = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime()
                )
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                insets
            }
        }
        setContentView(root)
        try {
            val app = NativeHost(root)
            host = app
            val source = assets.open("heyoven.js").bufferedReader().use { it.readText() }
            app.evaluate(source)
            handleLink(intent)
        } catch (_: Exception) {
            // Avoid displaying bundle source, data or engine errors.
            runCatching { host?.close() }
            host = null
            setContentView(TextView(this).apply { setText(R.string.startup_error) })
        }
        if (Build.VERSION.SDK_INT >= 33) {
            val dispatcher = onBackInvokedDispatcher
            val callback = android.window.OnBackInvokedCallback { navigateBack() }
            dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
            unregisterBack = { dispatcher.unregisterOnBackInvokedCallback(callback) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (handleLink(intent)) setIntent(intent)
    }

    private fun handleLink(intent: Intent): Boolean {
        if (intent.action != Intent.ACTION_VIEW) return false
        val url = intent.dataString ?: return false
        // Match the entire raw URL. Reject credentials, ports, encoding, queries and fragments.
        if (url != "rivunexpilot://recipe/tamil-lemon-rice" &&
            url != "rivunexpilot://recipe/black-bean-tacos" &&
            url != "rivunexpilot://recipe/mushroom-yaki-udon") return false
        return host?.openURL(url) == true
    }

    private fun navigateBack() {
        if (host?.back() != true) finishAfterTransition()
    }

    @Deprecated("Platform fallback for API 26–32")
    override fun onBackPressed() = navigateBack()

    override fun onResume() {
        super.onResume()
        host?.lifecycle("active")
    }

    override fun onPause() {
        try { host?.lifecycle("background") } finally { super.onPause() }
    }

    override fun onDestroy() {
        unregisterBack?.invoke()
        unregisterBack = null
        try { host?.close() } finally {
            host = null
            super.onDestroy()
        }
    }
}
