package dev.rivunex.android

import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeHostTest {
    @Test fun nativeViewsAndEvents() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val root = LinearLayout(instrumentation.targetContext)
            val host = NativeHost(root)
            host.evaluate("""
                var h = rivunexHost;
                var label = h.create("text"); h.set(label,"text","Hello"); h.insert(0,label);
                var button = h.create("button"); h.set(button,"text","Increment"); h.insert(0,button);
                var count = 0;
                var stop = h.listen(button,"press",function(){h.set(label,"text",String(++count));});
                globalThis.rivunexDispose = function(){
                    stop(); h.remove(0,button); h.destroy(button); h.remove(0,label); h.destroy(label);
                };
            """.trimIndent())
            val label = root.getChildAt(0) as TextView
            val button = root.getChildAt(1) as Button
            assertEquals("Hello",label.text.toString())
            button.performClick()
            assertEquals("1",label.text.toString())
            host.close()
            assertEquals(0,root.childCount)
            button.performClick()
            assertEquals("1",label.text.toString())
        }
    }
    @Test fun controlledInputDoesNotEchoProgrammaticChanges() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync {
            val root = LinearLayout(instrumentation.targetContext)
            val host = NativeHost(root)
            host.evaluate("""
                var h = rivunexHost;
                var input = h.create("input"); h.set(input,"inputType","password"); h.insert(0,input);
                var changes = 0;
                h.listen(input,"change",function(e){changes++;});
                h.set(input,"value","initial");
            """.trimIndent())
            assertEquals(0.0,(host.evaluate("changes") as Number).toDouble(),0.0)
            val input = root.getChildAt(0) as EditText
            input.setText("updated")
            assertEquals(1.0,(host.evaluate("changes") as Number).toDouble(),0.0)
            host.close()
        }
    }
    @Test fun bundledReactiveApplication() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val source = instrumentation.context.assets.open("app.js").bufferedReader().use { it.readText() }
        instrumentation.runOnMainSync {
            val root = LinearLayout(instrumentation.targetContext)
            val host = NativeHost(root)
            try {
                host.evaluate(source)
                val theme = root.getChildAt(0) as LinearLayout
                val stack = theme.getChildAt(0) as LinearLayout
                assertEquals(3, stack.childCount)
                val title = stack.getChildAt(0) as TextView
                val count = stack.getChildAt(1) as TextView
                val button = stack.getChildAt(2) as Button
                assertEquals("Rivunex native Android", title.text.toString())
                assertEquals("Count: 0", count.text.toString())
                button.performClick()
                assertEquals("Count: 1", count.text.toString())
                host.close()
                assertEquals(0, root.childCount)
                button.performClick()
                assertEquals("Count: 1", count.text.toString())
            } finally { host.close() }
        }
    }
}
