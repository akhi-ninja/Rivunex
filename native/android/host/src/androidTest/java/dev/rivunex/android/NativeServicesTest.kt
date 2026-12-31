package dev.rivunex.android

import android.app.job.JobInfo
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeServicesTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context get() = instrumentation.targetContext

    @Suppress("DEPRECATION")
    @Test fun offlineJobEnforcesConnectivityAndExponentialBackoff() {
        // Inspect requests without registering a service or scheduling any real work.
        val service = OfflineSyncJob::class.java
        val request = OfflineSyncJob.request(context, service, 42, false)
        assertEquals(42, request.id)
        assertEquals(service.name, request.service.className)
        assertEquals(JobInfo.NETWORK_TYPE_ANY, request.networkType)
        assertEquals(JobInfo.BACKOFF_POLICY_EXPONENTIAL, request.backoffPolicy)
        assertEquals(30_000L, request.initialBackoffMillis)
        assertFalse(request.isPersisted)
        assertFalse(request.isPeriodic)
        assertEquals(JobInfo.NETWORK_TYPE_UNMETERED, OfflineSyncJob.request(context, service, 42, true).networkType)
        assertTrue(runCatching { OfflineSyncJob.request(context, service, -1, false) }.isFailure)
    }

    @Test fun scrollAndImageEnforceOwnership() {
        instrumentation.runOnMainSync {
            val root = LinearLayout(context)
            NativeHost(root).use { host ->
                host.evaluate("""
                    var h = rivunexHost;
                    var scroller = h.create("scroll"), column = h.create("view"), image = h.create("image");
                    h.insert(0, scroller); h.insert(scroller, column); h.insert(column, image);
                    h.set(image, "asset", "recipe"); h.set(image, "accessibilityLabel", "Recipe book");
                """.trimIndent())
                val scroll = root.getChildAt(0) as ScrollView
                val column = scroll.getChildAt(0) as LinearLayout
                val image = column.getChildAt(0) as ImageView
                val drawable = image.drawable
                assertNotNull(drawable)
                assertEquals("Recipe book", image.contentDescription)
                assertTrue(runCatching { host.evaluate("h.set(image, 'asset', '../other')") }.isFailure)
                assertSame(drawable, image.drawable)
                assertTrue(runCatching { host.evaluate("h.insert(scroller, h.create('view'))") }.isFailure)
                assertEquals(1, scroll.childCount)
            }
            assertEquals(0, root.childCount)
        }
    }

    @Test fun lifecycleDisposalAndValueOnlyLinkDispatch() {
        instrumentation.runOnMainSync {
            val root = LinearLayout(context)
            val host = NativeHost(root)
            host.evaluate("""
                var states = [], taps = 0, link = "";
                var h = rivunexHost, b = h.create("button");
                h.insert(0, b); h.listen(b, "press", function() { taps++; });
                function rivunexLifecycle(state) { states.push(state); }
                function rivunexBack() { return true; }
                function rivunexOpenURL(value) { link = value; return true; }
                function rivunexDispose() { throw new Error("cleanup test"); }
            """.trimIndent())
            val button = root.getChildAt(0) as Button
            host.lifecycle("active")
            host.lifecycle("active")
            assertTrue(host.back())
            host.lifecycle("background")
            button.performClick()
            assertFalse(host.back())
            assertTrue(runCatching { host.device.haptic() }.isFailure)
            host.lifecycle("active")
            button.performClick()
            assertEquals("active,background,active", host.evaluate("states.join(',')").toString())
            val value = "test'); taps=100; //"
            assertTrue(host.openURL(value))
            assertEquals(value, host.evaluate("link").toString())
            assertEquals(1, (host.evaluate("taps") as Number).toInt())
            assertTrue(runCatching { host.close() }.isFailure)
            host.close()
            assertFalse(host.back())
            assertFalse(button.hasOnClickListeners())
            assertEquals(0, root.childCount)
        }
    }

    @Test fun staleWritesAreRejectedAcrossHostsAndReopen() {
        instrumentation.runOnMainSync {
            val key = "test." + System.nanoTime()
            NativeHost(LinearLayout(context)).use { first ->
                assertNull(first.evaluate("rivunexStore.read('$key')"))
                assertEquals(true, first.evaluate("rivunexStore.compareAndSet('$key',null,'🍋')"))
                NativeHost(LinearLayout(context)).use { second ->
                    assertEquals(false, second.evaluate("rivunexStore.compareAndSet('$key',null,'stale')"))
                    assertEquals(true, second.evaluate("rivunexStore.compareAndSet('$key','🍋','other')"))
                }
                assertEquals(false, first.evaluate("rivunexStore.compareAndSet('$key','🍋',null)"))
                assertTrue(runCatching {
                    first.evaluate("rivunexStore.compareAndSet('$key','other',Array(131074).join('é'))")
                }.isFailure)
                assertTrue(runCatching { first.evaluate("rivunexStore.read('../unsafe')") }.isFailure)
                assertTrue(runCatching { first.evaluate("rivunexStore.compareAndSet('$key','other',42)") }.isFailure)
            }
            NativeHost(LinearLayout(context)).use { reopened ->
                assertEquals("other", reopened.evaluate("rivunexStore.read('$key')").toString())
                assertEquals(true, reopened.evaluate("rivunexStore.compareAndSet('$key','other',null)"))
                assertNull(reopened.evaluate("rivunexStore.read('$key')"))
                assertEquals(AndroidDevice.Status.UNAVAILABLE, reopened.device.permission(AndroidDevice.Permission.CAMERA))
                assertEquals("alert,haptic", reopened.evaluate("Object.keys(rivunexDevice).sort().join(',')").toString())
            }
        }
    }

    @Test fun secretsPersistSeparatelyAndCanBeRemoved() {
        val secrets = AndroidSecrets(context)
        val name = "instrumentation"
        val data = byteArrayOf(0, 1, 2, 3)
        try {
            secrets.write(name, data)
            assertArrayEquals(data, AndroidSecrets(context).read(name))
            assertTrue(runCatching { secrets.write("../other", data) }.isFailure)
        } finally { secrets.remove(name) }
        assertNull(secrets.read(name))
    }
}
