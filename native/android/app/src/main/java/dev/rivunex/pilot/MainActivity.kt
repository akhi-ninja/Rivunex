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
            val restored = savedInstanceState?.getString("selectedRecipe")
            if (restored == null || !openRecipe(restored)) handleLink(intent)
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
        // The launch intent identifies this Activity throughout its lifetime.
        // Keep subsequent navigation separate so observers still see teardown.
        handleLink(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        // Only retain an allowlisted route. Never persist the external intent.
        val route = host?.evaluate("typeof rivunexCurrentURL === 'function' ? rivunexCurrentURL() : null")
        if (route is CharSequence && knownRecipe(route.toString())) {
            outState.putString("selectedRecipe", route.toString())
        }
    }

    private fun handleLink(intent: Intent): Boolean {
        if (intent.action != Intent.ACTION_VIEW) return false
        return openRecipe(intent.dataString ?: return false)
    }

    // Match the entire raw URL. Reject credentials, ports, encoding, queries and fragments.
    private fun knownRecipe(url: String) =
        url == "rivunexpilot://recipe/tamil-lemon-rice" ||
        url == "rivunexpilot://recipe/black-bean-tacos" ||
        url == "rivunexpilot://recipe/mushroom-yaki-udon"

    private fun openRecipe(url: String) = knownRecipe(url) && host?.openURL(url) == true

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
