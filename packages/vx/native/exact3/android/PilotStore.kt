package app.vezham.pilot

import androidx.sqlite.SQLITE_DATA_BLOB
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.driver.bundled.SQLITE_OPEN_CREATE
import androidx.sqlite.driver.bundled.SQLITE_OPEN_NOFOLLOW
import androidx.sqlite.driver.bundled.SQLITE_OPEN_READWRITE
import exact.android.ExactModuleContext
import java.io.File
import java.util.concurrent.Executors
import kotlin.coroutines.suspendCoroutine

internal class Sql(private val db: SQLiteConnection) {
    fun run(sql: String, vararg args: String) {
        db.prepare(sql).use { query ->
            args.forEachIndexed { i, value -> query.bindText(i + 1, value) }
            query.step()
        }
    }

    fun text(sql: String, vararg args: String): String? =
        db.prepare(sql).use { query ->
            args.forEachIndexed { i, value -> query.bindText(i + 1, value) }
            if (!query.step()) return null
            check(!query.isNull(0))
            if (query.getColumnType(0) == SQLITE_DATA_BLOB) {
                query.getBlob(0).decodeToString(throwOnInvalidSequence = true)
            } else {
                query.getText(0)
            }
        }
}

// vx-bot/NOTE: Android aliases the app root. Resolve only that root before SQLite checks the remaining path.
internal fun databaseFile(noBackup: File, name: String): File {
    require(name == "notes.sqlite" || name == "todos.sqlite")
    val root = checkNotNull(noBackup.parentFile).canonicalFile
    val directory = File(root, noBackup.name)
    check(directory.isDirectory && directory.canonicalFile == directory)
    return File(directory, name)
}

// API 31 ships SQLite 3.32. Use one pinned driver for STRICT tables and JSON generated columns.
internal class Store(private val file: File) {
    constructor(context: ExactModuleContext, name: String) :
        this(databaseFile(checkNotNull(context.androidContext).noBackupFilesDir, name))

    fun <T> transaction(block: (Sql) -> T): T {
        val flags = SQLITE_OPEN_READWRITE or SQLITE_OPEN_CREATE or SQLITE_OPEN_NOFOLLOW
        return BundledSQLiteDriver().open(file.absolutePath, flags).use { db ->
            val sql = Sql(db)
            sql.run("PRAGMA trusted_schema=OFF")
            sql.run("PRAGMA busy_timeout=3000")
            sql.run("BEGIN IMMEDIATE")
            try {
                val value = block(sql)
                sql.run("COMMIT")
                value
            } catch (failure: Throwable) {
                if (db.inTransaction()) sql.run("ROLLBACK")
                throw failure
            }
        }
    }
}

internal fun Sql.layout(table: String, version: String, app: String, signature: String) {
    check(text("PRAGMA encoding") == "UTF-8" && text("PRAGMA user_version") == version)
    check(text("PRAGMA application_id") == app)
    check(text("SELECT count(*) FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'") == "1")
    check(text("SELECT count(*) FROM sqlite_schema WHERE type='table' AND name=?", table) == "1")
    val columns = text("""
        SELECT group_concat(signature, ',') FROM (
            SELECT name || ':' || type || ':' || pk || ':' || hidden || ':' || "notnull" AS signature
            FROM pragma_table_xinfo(?) ORDER BY cid
        )
    """, table)
    check(columns == signature)
}

internal fun Sql.empty(): Boolean =
    text("PRAGMA application_id") == "0" && text("PRAGMA user_version") == "0" &&
        text("SELECT count(*) FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'") == "0"

// Exact does not ship kotlinx.coroutines. Keep disk and loopback work off the UI thread.
private class Worker : AutoCloseable {
    val pool = Executors.newFixedThreadPool(3)
    override fun close() = pool.shutdown()
}

internal suspend fun <T> ExactModuleContext.background(block: () -> T): T {
    val worker = service(Worker::class.java) { Worker() }
    return suspendCoroutine { task -> worker.pool.execute { task.resumeWith(runCatching(block)) } }
}
