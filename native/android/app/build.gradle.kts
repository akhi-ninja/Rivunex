plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "dev.rivunex.pilot"
    compileSdk = 35
    defaultConfig {
        applicationId = "dev.rivunex.pilot"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0-pilot"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    if (providers.gradleProperty("signPilot").orNull == "true") {
        fun credential(name: String) = requireNotNull(
            providers.environmentVariable(name).orNull?.takeIf { it.isNotBlank() }
        ) { "Missing signing variable $name" }
        val pilot = signingConfigs.create("pilot") {
            storeFile = file(credential("RIVUNEX_KEYSTORE"))
            storePassword = credential("RIVUNEX_STORE_PASSWORD")
            keyAlias = credential("RIVUNEX_KEY_ALIAS")
            keyPassword = credential("RIVUNEX_KEY_PASSWORD")
        }
        buildTypes.getByName("release").signingConfig = pilot
    }
}

val bundleFile = layout.projectDirectory.file("src/main/assets/heyoven.js")
tasks.matching { it.name == "preBuild" }.configureEach {
    doFirst {
        check(bundleFile.asFile.isFile && bundleFile.asFile.length() > 0) {
            "Missing HeyOven bundle. Follow native/android/README.md to build and copy heyoven.js."
        }
    }
}

dependencies {
    implementation(project(":host"))
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
}
