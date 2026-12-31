package dev.rivunex.pilot

import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Exercise the APK's actual bundle with its native controls and database. */
@RunWith(AndroidJUnit4::class)
class PilotTest {
    private inline fun <reified T : View> MainActivity.control(id: String): T =
        requireNotNull(window.decorView.findViewWithTag<T>(id)) { "Missing native control: $id" }

    @Test fun saveRecreateAndRemove() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                assertEquals("Tamil Lemon Rice", activity.control<TextView>("recipe-title").text.toString())
                val save = activity.control<Button>("save")
                assertEquals("Save offline", save.text.toString())
                assertTrue(save.performClick())
                assertEquals("Remove saved", save.text.toString())
            }
            scenario.recreate()
            scenario.onActivity { activity ->
                val save = activity.control<Button>("save")
                assertEquals("Remove saved", save.text.toString())
                assertTrue(save.performClick())
                assertEquals("Save offline", save.text.toString())
            }
            scenario.recreate()
            scenario.onActivity { activity ->
                assertEquals("Save offline", activity.control<Button>("save").text.toString())
            }
        }
    }

    @Test fun searchAndFollowCookingSteps() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                activity.control<Button>("browse").performClick()
                activity.control<EditText>("search").setText("tortillas")
                assertEquals("1 recipe", activity.control<TextView>("results").text.toString())
                assertNull(activity.window.decorView.findViewWithTag<View>("open-mushroom-yaki-udon"))
                activity.control<Button>("open-black-bean-tacos").performClick()
                assertEquals("Black Bean Tacos", activity.control<TextView>("recipe-title").text.toString())
                activity.control<Button>("start").performClick()
                activity.control<Button>("next").performClick()
                assertEquals("Step 2 of 5", activity.control<TextView>("position").text.toString())
                activity.control<Button>("back").performClick()
                assertEquals("Black Bean Tacos", activity.control<TextView>("recipe-title").text.toString())
            }
            scenario.recreate()
            scenario.onActivity { activity ->
                assertEquals("Black Bean Tacos", activity.control<TextView>("recipe-title").text.toString())
            }
        }
    }

    @Test fun exactRecipeLinksOnLaunchAndNewIntent() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        fun link(slug: String) = Intent(
            Intent.ACTION_VIEW, Uri.parse("rivunexpilot://recipe/$slug"),
            instrumentation.targetContext, MainActivity::class.java
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ActivityScenario.launch<MainActivity>(link("mushroom-yaki-udon")).use { scenario ->
            scenario.onActivity { activity ->
                assertEquals("Mushroom Yaki Udon", activity.control<TextView>("recipe-title").text.toString())
                instrumentation.callActivityOnNewIntent(activity, link("black-bean-tacos"))
                assertEquals("Black Bean Tacos", activity.control<TextView>("recipe-title").text.toString())
                instrumentation.callActivityOnNewIntent(activity, link("tamil-lemon-rice?other=1"))
                assertEquals("Black Bean Tacos", activity.control<TextView>("recipe-title").text.toString())
                assertEquals("rivunexpilot://recipe/mushroom-yaki-udon", activity.intent.dataString)
            }
            scenario.recreate()
            scenario.onActivity { activity ->
                assertEquals("Black Bean Tacos", activity.control<TextView>("recipe-title").text.toString())
            }
        }
    }
}
