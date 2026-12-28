package exact.local.notebook

import app.vezham.pilot.Sql
import app.vezham.pilot.Store
import app.vezham.pilot.background
import app.vezham.pilot.empty
import app.vezham.pilot.layout
import exact.android.ExactModuleContext

private const val legacy = "id:INTEGER:1:0:0,body:TEXT:0:0:1"

internal class Notebook(private val store: Store) : AutoCloseable {
    private var closed = false
    @Synchronized override fun close() { closed = true }

    private fun Sql.snapshot(): String {
        if (empty()) return ""
        val version = text("PRAGMA user_version")
        check(version == "0" || version == "1")
        layout("notebook", version, "0", if (version == "0") legacy else "$legacy,revision:INTEGER:0:2:0")
        check(text("SELECT count(*) FROM notebook WHERE id != 1 OR typeof(body) != 'text' OR length(body) = 0") == "0")
        if (version == "1") {
            check(text("SELECT count(*) FROM notebook WHERE revision IS NOT json_extract(body,'$.revision')") == "0")
        }
        return text("SELECT CAST(body AS BLOB) FROM notebook WHERE id=1") ?: ""
    }

    @Synchronized fun read(): String = store.transaction {
        check(!closed)
        it.snapshot()
    }

    @Synchronized fun write(previous: String, next: String): Boolean = store.transaction { db ->
        check(!closed)
        if (db.snapshot() != previous) return@transaction false
        if (db.text("PRAGMA user_version") == "0") {
            db.run("CREATE TABLE IF NOT EXISTS notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL)")
            db.run("""
                ALTER TABLE notebook ADD COLUMN revision INTEGER
                GENERATED ALWAYS AS (json_extract(body,'$.revision')) VIRTUAL
                CHECK (id = 1 AND json_type(body,'$.revision') IS 'integer'
                    AND revision BETWEEN 0 AND 9007199254740991
                    AND json_type(body,'$.items') IS 'array'
                    AND (json_type(body,'$.schemaVersion') IS NULL
                      OR (json_type(body,'$.schemaVersion') IS 'integer'
                        AND json_extract(body,'$.schemaVersion') = 1)))
            """)
            db.run("PRAGMA user_version=1")
        }
        db.run("INSERT INTO notebook(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body", next)
        check(db.text("SELECT changes()") == "1" && db.snapshot() == next)
        true
    }
}

private fun ExactModuleContext.notebook() = service(Notebook::class.java) {
    Notebook(Store(this, "notes.sqlite"))
}

suspend fun readBook(context: ExactModuleContext): String =
    context.background { context.notebook().read() }

suspend fun writeBook(context: ExactModuleContext, previous: String, next: String): Boolean =
    context.background { context.notebook().write(previous, next) }
