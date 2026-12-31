package dev.rivunex.android

import android.content.Context as AndroidContext
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.mozilla.javascript.BaseFunction
import org.mozilla.javascript.Context
import org.mozilla.javascript.Function
import org.mozilla.javascript.Scriptable
import org.mozilla.javascript.ScriptableObject
import org.mozilla.javascript.Undefined

/**
 * Experimental UI-thread-only host for trusted application bundles.
 * Rhino runs in interpreted mode. This is not an untrusted-code sandbox.
 */
class NativeHost @JvmOverloads constructor(
    private val root: LinearLayout,
    private val images: Map<String, Int> = mapOf("recipe" to R.drawable.rv_recipe)
) : AutoCloseable {
    private val store = NativeStore(root.context)
    val device = AndroidDevice(root)
    private val nodes = mutableMapOf<Int, View>(0 to root)
    private val parents = mutableMapOf<Int, Int>()
    private val listeners = mutableMapOf<Int, Listener>()
    private val changing = mutableSetOf<Int>()
    private val backgrounds = mutableMapOf<Int, GradientDrawable>()
    private var nextHandle = 1
    private var nextListener = 1
    private var closed = false
    private var active: Boolean? = null
    private val scope: ScriptableObject
    private data class Listener(val handle: Int, val event: String, val detach: () -> Unit)

    init {
        mainThread()
        root.orientation = LinearLayout.VERTICAL
        scope = withContext { it.initSafeStandardObjects() }
        install()
    }

    private fun mainThread() {
        check(Looper.myLooper() == Looper.getMainLooper()) { "Native host requires the main thread" }
    }
    private fun <T> withContext(action: (Context) -> T): T {
        mainThread()
        val cx = Context.enter()
        try {
            cx.optimizationLevel = -1
            cx.languageVersion = Context.VERSION_ECMASCRIPT
            return action(cx)
        } finally { Context.exit() }
    }
    private fun node(id: Int): View {
        check(!closed) { "Native host closed" }
        return requireNotNull(nodes[id]) { "Unknown native handle" }
    }
    private fun dp(amount: Double): Int {
        require(amount.isFinite() && amount in 0.0..1000.0) { "Invalid dimension" }
        return (amount * root.resources.displayMetrics.density + 0.5).toInt()
    }
    private fun id(value: Any?): Int {
        val n = value as? Number ?: error("Expected numeric handle")
        val d = n.toDouble()
        require(d.isFinite() && d >= 0 && d <= Int.MAX_VALUE && d == d.toInt().toDouble()) { "Invalid native handle" }
        return d.toInt()
    }
    private fun string(value: Any?): String? =
        if (value == null || value === Undefined.instance) null else Context.toString(value)
    private fun argument(value: Any?): String {
        require(value is CharSequence) { "Expected a string" }
        return value.toString()
    }
    private fun document(value: Any?): String? = if (value == null) null else argument(value)

    private fun create(kind: String): Int {
        check(!closed && nextHandle < Int.MAX_VALUE)
        val context: AndroidContext = root.context
        val view = when(kind) {
            "view" -> LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
            "scroll" -> ScrollView(context).apply { isFillViewport = true }
            "image" -> ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_INSIDE }
            "text" -> TextView(context).apply { textSize = 16f }
            "button" -> Button(context).apply { minHeight = dp(48.0); isAllCaps = false }
            "input" -> EditText(context).apply { minHeight = dp(48.0); setSingleLine(true); textSize = 16f }
            else -> error("Unsupported native view")
        }
        val handle = nextHandle++
        nodes[handle] = view
        return handle
    }
    private fun insert(parent: Int, child: Int, before: Any?) {
        val container = node(parent) as? ViewGroup ?: error("Expected native container")
        val view = node(child)
        require(child != 0 && child != parent && child !in parents && view.parent == null)
        if (container is ScrollView) {
            require(view is LinearLayout && container.childCount == 0) { "Scroll requires one view child" }
        }
        var ancestor: Int? = parent
        while (ancestor != null) {
            require(ancestor != child) { "Cyclic native insertion" }
            ancestor = parents[ancestor]
        }
        val index = if (before == null || before === Undefined.instance) container.childCount else {
            val anchor = id(before)
            require(parents[anchor] == parent)
            container.indexOfChild(node(anchor)).also { require(it >= 0) }
        }
        container.addView(view, index)
        parents[child] = parent
    }
    private fun remove(parent: Int, child: Int) {
        val container = node(parent) as? ViewGroup ?: error("Expected native container")
        val view = node(child)
        require(parents[child] == parent && view.parent === container)
        container.removeView(view)
        parents.remove(child)
    }
    private fun destroy(handle: Int) {
        val view = node(handle)
        require(handle != 0 && handle !in parents && handle !in parents.values)
        release(view)
        listeners.filterValues { it.handle == handle }.keys.toList().forEach(::unlisten)
        backgrounds.remove(handle)
        nodes.remove(handle)
    }
    private fun release(view: View) {
        view.animate().cancel()
        if (view is ImageView) view.setImageDrawable(null)
    }
    private fun shape(handle: Int, view: View): GradientDrawable =
        backgrounds.getOrPut(handle) { GradientDrawable().also { view.background = it } }
    private fun rgb(value: String?): Int {
        require(value != null && Regex("^#[0-9a-fA-F]{6}$").matches(value))
        return Color.parseColor(value)
    }
    private fun set(handle: Int, property: String, value: Any?) {
        val view = node(handle)
        val text = string(value)
        when(property) {
            "asset" -> {
                require(view is ImageView)
                view.setImageResource(requireNotNull(images[argument(value)]) { "Unknown bundled image" })
            }
            "text" -> {
                require(view is TextView && view !is EditText)
                view.text = text
            }
            "value" -> {
                require(view is EditText)
                if (view.text.toString() != (text ?: "")) {
                    changing.add(handle)
                    try { view.setText(text ?: "") } finally { changing.remove(handle) }
                }
            }
            "disabled" -> view.isEnabled = !Context.toBoolean(value)
            "hidden" -> view.visibility = if (Context.toBoolean(value)) View.GONE else View.VISIBLE
            "accessibilityLabel" -> view.contentDescription = text
            "accessibilityHint" -> if (view is EditText) view.hint = text else view.tooltipText = text
            "testID" -> view.tag = text
            "label" -> { require(view is EditText); view.hint = text; view.contentDescription = text }
            "inputType" -> {
                require(view is EditText)
                view.inputType = when(text) {
                    "password" -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                    "email" -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
                    "tel" -> InputType.TYPE_CLASS_PHONE
                    "text", "search" -> InputType.TYPE_CLASS_TEXT
                    else -> error("Unsupported input type")
                }
            }
            "error" -> { require(view is EditText); view.error = text?.takeIf { it.isNotEmpty() } }
            "invalid" -> { require(view is EditText); view.isActivated = Context.toBoolean(value) }
            "required" -> {
                // Semantic hint only; application validates submissions.
                if (android.os.Build.VERSION.SDK_INT >= 30)
                    view.stateDescription = if (Context.toBoolean(value)) "Required" else null
            }
            "variant" -> {
                require(view is TextView && view !is Button && view !is EditText)
                view.textSize = when(text) { "heading" -> 24f; "caption" -> 14f; "body" -> 16f; else -> error("Unsupported variant") }
            }
            "headingLevel" -> if (android.os.Build.VERSION.SDK_INT >= 28) view.isAccessibilityHeading = value != null && value !== Undefined.instance
            "tone" -> {
                require(view is Button)
                when(text) {
                    "primary" -> { view.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(23,78,182))); view.setTextColor(Color.WHITE) }
                    "danger" -> { view.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(180,35,24))); view.setTextColor(Color.WHITE) }
                    "neutral" -> { view.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.LTGRAY)); view.setTextColor(Color.BLACK) }
                    else -> error("Unsupported tone")
                }
            }
            "direction" -> {
                require(view is LinearLayout)
                view.orientation = when(text) { "horizontal" -> LinearLayout.HORIZONTAL; "vertical" -> LinearLayout.VERTICAL; else -> error("Unsupported direction") }
            }
            "padding" -> { val n = dp(Context.toNumber(value)); view.setPadding(n,n,n,n) }
            "gap" -> {
                require(view is LinearLayout)
                val n = dp(Context.toNumber(value))
                view.dividerDrawable = GradientDrawable().apply { setColor(Color.TRANSPARENT); setSize(n,n) }
                view.showDividers = LinearLayout.SHOW_DIVIDER_MIDDLE
            }
            "width" -> require(text in listOf("fluid","wide","narrow")) // available width only
            "wrap" -> require(!Context.toBoolean(value)) { "Wrapping layout is not implemented" }
            "theme" -> {
                // Initial adapter changes container background only; no inherited theme engine.
                require(text == "light" || text == "dark")
                view.setBackgroundColor(if (text == "dark") Color.rgb(23,32,51) else Color.WHITE)
            }
            "backgroundColor" -> shape(handle,view).setColor(rgb(text))
            "borderColor" -> shape(handle,view).setStroke(dp(1.0),rgb(text))
            "borderRadius" -> shape(handle,view).cornerRadius = dp(Context.toNumber(value)).toFloat()
            "color" -> { require(view is TextView); view.setTextColor(rgb(text)) }
            else -> error("Unsupported native property")
        }
    }
    private fun dispatch(callback: Function, event: String, value: String? = null) {
        if (closed) return
        withContext { cx ->
            val payload = cx.newObject(scope)
            ScriptableObject.putProperty(payload,"type",event)
            if (value != null) ScriptableObject.putProperty(payload,"value",value)
            callback.call(cx,scope,scope,arrayOf(payload))
        }
    }
    private fun listen(handle: Int, event: String, callback: Function): Int {
        val view = node(handle)
        require(nextListener < Int.MAX_VALUE)
        require(listeners.values.none { it.handle == handle && it.event == event }) { "Duplicate event listener" }
        val detach: () -> Unit
        if (event == "press" && view is Button) {
            view.setOnClickListener {
                if (view.isEnabled && active != false) {
                    // ViewPropertyAnimator observes the system animation scale.
                    view.animate().cancel()
                    view.alpha = 0.8f
                    view.animate().alpha(1f).setDuration(140).start()
                    dispatch(callback,"press")
                }
            }
            detach = { view.setOnClickListener(null) }
        } else if (event == "change" && view is EditText) {
            val watcher = object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                override fun afterTextChanged(s: Editable?) {
                    if (view.isEnabled && active != false && handle !in changing) dispatch(callback,"change",s?.toString() ?: "")
                }
            }
            view.addTextChangedListener(watcher)
            detach = { view.removeTextChangedListener(watcher) }
        } else error("Unsupported native event")
        val token = nextListener++
        listeners[token] = Listener(handle,event,detach)
        return token
    }
    private fun unlisten(token: Int) { listeners.remove(token)?.detach?.invoke() }

    private fun install() {
        withContext {
            fun bind(name: String, fn: (Array<out Any?>) -> Any?) {
                val function = object : BaseFunction() {
                    override fun call(cx: Context, callScope: Scriptable, thisObj: Scriptable, args: Array<out Any?>): Any? {
                        return try { fn(args) } catch (e: Exception) { throw Context.reportRuntimeError(e.message ?: "Native operation failed") }
                    }
                }
                ScriptableObject.putProperty(scope,name,function)
            }
            bind("__rvCreate") { create(Context.toString(it[0])) }
            bind("__rvSet") { set(id(it[0]),Context.toString(it[1]),it[2]); Undefined.instance }
            bind("__rvInsert") { insert(id(it[0]),id(it[1]),it.getOrNull(2)); Undefined.instance }
            bind("__rvRemove") { remove(id(it[0]),id(it[1])); Undefined.instance }
            bind("__rvDestroy") { destroy(id(it[0])); Undefined.instance }
            bind("__rvListen") { listen(id(it[0]),Context.toString(it[1]),it[2] as Function) }
            bind("__rvUnlisten") { unlisten(id(it[0])); Undefined.instance }
            bind("__rvRead") { store.read(argument(it[0])) }
            bind("__rvCompareAndSet") { store.compareAndSet(argument(it[0]),document(it[1]),document(it[2])) }
            bind("__rvHaptic") { device.haptic(); Undefined.instance }
            bind("__rvAlert") { device.alert(argument(it[0]),argument(it[1])); Undefined.instance }
        }
        evaluate("""
            var rivunexHost = Object.freeze({
              protocolVersion: 1, platform: "android",
              create: __rvCreate, set: __rvSet, insert: __rvInsert,
              remove: __rvRemove, destroy: __rvDestroy,
              listen: function(handle,event,callback) {
                var token = __rvListen(handle,event,callback);
                return function() { __rvUnlisten(token); };
              }
            });
            var rivunexRoot = 0;
            var rivunexStore = Object.freeze({ read: __rvRead, compareAndSet: __rvCompareAndSet });
            var rivunexDevice = Object.freeze({ haptic: __rvHaptic, alert: __rvAlert });
            if (typeof globalThis === "undefined") this.globalThis = this;
            if (typeof AggregateError !== "function") this.AggregateError = function(errors, message) {
              var error = new Error(message); error.name = "AggregateError"; error.errors = errors; return error;
            };
            if (typeof Object.hasOwn !== "function") Object.hasOwn = function(o,k) {
              return Object.prototype.hasOwnProperty.call(o,k);
            };
        """.trimIndent())
    }
    fun evaluate(source: String): Any? {
        mainThread()
        check(!closed)
        return withContext {
            try { it.evaluateString(scope,source,"rivunex-bundle",1,null) }
            catch (e: org.mozilla.javascript.RhinoException) {
                val line = source.lineSequence().drop((e.lineNumber()-1).coerceAtLeast(0)).firstOrNull()
                // Only report source location; application source can contain sensitive data.
                throw IllegalStateException("JavaScript execution failed at line ${e.lineNumber()}, column ${e.columnNumber()} (line length ${line?.length ?: 0})",e)
            }
        }
    }
    private fun invoke(name: String, vararg args: Any): Any? = withContext { cx ->
        val callback = ScriptableObject.getProperty(scope, name) as? Function
        callback?.call(cx, scope, scope, args)
    }

    /** Forward foreground transitions once and stop delivering input while backgrounded. */
    fun lifecycle(state: String) {
        mainThread()
        check(!closed)
        require(state == "active" || state == "background")
        val isActive = state == "active"
        if (active == isActive) return
        active = isActive
        device.setActive(isActive)
        invoke("rivunexLifecycle", state)
    }

    fun back(): Boolean {
        mainThread()
        return !closed && active != false && invoke("rivunexBack") == true
    }

    /** The application validates the full URL before passing it as a value to its resolver. */
    fun openURL(url: String): Boolean {
        mainThread()
        return !closed && url.length <= 8192 && invoke("rivunexOpenURL", url) == true
    }

    override fun close() {
        mainThread()
        if (closed) return
        try { invoke("rivunexDispose") }
        finally {
            closed = true
            listeners.keys.toList().forEach(::unlisten)
            nodes.filterKeys { it != 0 }.values.forEach {
                release(it)
                (it.parent as? ViewGroup)?.removeView(it)
            }
            device.close()
            store.close()
            parents.clear()
            nodes.clear()
            backgrounds.clear()
            changing.clear()
        }
    }
}
