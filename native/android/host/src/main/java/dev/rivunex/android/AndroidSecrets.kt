package dev.rivunex.android

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.io.FileNotFoundException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Kotlin-only store for small, app-private values. Call from a worker thread. */
class AndroidSecrets(context: Context) {
    private val directory = context.applicationContext.noBackupFilesDir
    private companion object {
        const val ALIAS = "dev.rivunex.secrets.v1"
        const val PROVIDER = "AndroidKeyStore"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_LENGTH = 12
        val lock = Any()
    }

    private fun key(create: Boolean): SecretKey {
        val keys = KeyStore.getInstance(PROVIDER).apply { load(null) }
        val existing = keys.getKey(ALIAS, null) as? SecretKey
        if (existing != null) return existing
        check(create) { "Secret key unavailable" }
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER).run {
            init(spec)
            generateKey()
        }
    }

    private fun file(name: String): AtomicFile {
        require(name.matches(Regex("[A-Za-z0-9_-]{1,80}"))) { "Invalid secret name" }
        return AtomicFile(File(directory, "rv-secret-$name"))
    }

    fun write(name: String, value: ByteArray) = synchronized(lock) {
        require(value.size <= 4096) { "Secret exceeds 4 KiB" }
        val target = file(name)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key(true))
        cipher.updateAAD(name.toByteArray())
        val encrypted = cipher.doFinal(value)
        check(cipher.iv.size == IV_LENGTH)
        val stream = target.startWrite()
        try {
            stream.write(cipher.iv)
            stream.write(encrypted)
            target.finishWrite(stream)
        } catch (error: Exception) {
            target.failWrite(stream)
            throw error
        }
    }

    fun read(name: String): ByteArray? = synchronized(lock) {
        val source = file(name)
        val record = try { source.readFully() } catch (_: FileNotFoundException) { return@synchronized null }
        require(record.size in (IV_LENGTH + 16)..(IV_LENGTH + 16 + 4096))
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, record, 0, IV_LENGTH))
        cipher.updateAAD(name.toByteArray())
        cipher.doFinal(record, IV_LENGTH, record.size - IV_LENGTH)
    }

    fun remove(name: String) = synchronized(lock) { file(name).delete() }
}
