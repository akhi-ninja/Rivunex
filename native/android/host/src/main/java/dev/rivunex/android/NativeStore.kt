package dev.rivunex.android

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/** Private, small offline documents. Never store credentials in this unencrypted database. */
internal class NativeStore(context: Context) : SQLiteOpenHelper(
    context.applicationContext, "rivunex-offline.db", null, 1
) {
    private val keyPattern = Regex("[A-Za-z0-9._-]{1,80}")

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE documents (id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        error("Unsupported document schema migration")
    }

    private fun validate(value: String?) {
        if (value == null) return
        require(value.length <= 262144 && '\u0000' !in value) { "Invalid document" }
        val bytes = value.toByteArray(Charsets.UTF_8)
        require(bytes.size <= 262144 && bytes.toString(Charsets.UTF_8) == value) {
            "Document exceeds 256 KiB or contains invalid Unicode"
        }
    }

    private fun lookup(db: SQLiteDatabase, key: String): String? =
        db.rawQuery("SELECT body FROM documents WHERE id = ?", arrayOf(key)).use {
            if (it.moveToFirst()) it.getString(0) else null
        }

    fun read(key: String): String? {
        require(keyPattern.matches(key)) { "Invalid document key" }
        return lookup(readableDatabase, key)
    }

    fun compareAndSet(key: String, expected: String?, next: String?): Boolean {
        require(keyPattern.matches(key)) { "Invalid document key" }
        validate(expected)
        validate(next)
        // Take the write lock before checking the previous value, including on first insert.
        val db = writableDatabase
        db.beginTransaction()
        try {
            if (lookup(db, key) != expected) return false
            if (next == null) {
                db.delete("documents", "id = ?", arrayOf(key))
            } else {
                db.execSQL("INSERT OR REPLACE INTO documents (id, body) VALUES (?, ?)", arrayOf(key, next))
            }
            db.setTransactionSuccessful()
            return true
        } finally {
            db.endTransaction()
        }
    }
}
