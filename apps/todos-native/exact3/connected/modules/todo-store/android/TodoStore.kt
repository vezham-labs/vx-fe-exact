package exact.local.todo_store

import app.vezham.pilot.Sql
import app.vezham.pilot.Store
import app.vezham.pilot.background
import app.vezham.pilot.empty
import app.vezham.pilot.layout
import exact.android.ExactModuleContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.Proxy
import java.net.URL
import java.time.Instant
import java.util.UUID

private const val session = "/__vx/todos/session"
private const val layout = "id:TEXT:1:0:1,body:TEXT:0:0:1,scope_key:TEXT:0:2:0"
private const val create = """
    CREATE TABLE snapshots (
        id TEXT PRIMARY KEY, body TEXT NOT NULL,
        scope_key TEXT GENERATED ALWAYS AS (
            json_array(json_extract(body,'$.scope.accountId'),json_extract(body,'$.scope.workspaceId'))
        ) VIRTUAL CHECK (
            json_valid(body) AND id IS scope_key AND
            json_type(body,'$.scope.accountId') IS 'text' AND
            json_type(body,'$.scope.workspaceId') IS 'text' AND
            length(trim(json_extract(body,'$.scope.accountId'))) > 0 AND
            length(trim(json_extract(body,'$.scope.workspaceId'))) > 0
        )
    ) STRICT
"""

private class Lease(
    val account: String, val workspace: String, val ticket: String, val until: Long
) {
    val epoch = UUID.randomUUID().toString()
    val key = "[\"$account\",\"$workspace\"]"
}

// Only disposable identities on the loopback broker. No user-supplied URL, redirects or persisted credentials.
internal class Loopback(private val port: Int) {
    init { require(port in 1024..65535) }

    fun send(path: String, body: String, ticket: String): Pair<Int, String> {
        val connection = URL("http://127.0.0.1:$port$path").openConnection(Proxy.NO_PROXY) as HttpURLConnection
        try {
            connection.connectTimeout = 8000
            connection.readTimeout = 8000
            connection.useCaches = false
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("x-vx-lab", "todos")
            if (ticket.isNotEmpty()) connection.setRequestProperty("Authorization", "Bearer $ticket")
            if (body.isNotEmpty()) {
                val bytes = body.toByteArray()
                connection.doOutput = true
                connection.requestMethod = "POST"
                connection.setFixedLengthStreamingMode(bytes.size)
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(bytes) }
            }
            val status = connection.responseCode
            check(status in 200..299 || status in 400..599)
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val text = stream?.use { it.readBytes().decodeToString(throwOnInvalidSequence = true) }.orEmpty()
            return status to text
        } finally {
            connection.disconnect()
        }
    }
}

internal class TodoStore(
    private val store: Store,
    private val send: (String, String, String) -> Pair<Int, String>,
    private val now: () -> Long
) : AutoCloseable {
    private var lease: Lease? = null
    private var closed = false

    @Synchronized override fun close() {
        closed = true
        lease = null
    }

    @Synchronized private fun current(): Lease? {
        check(!closed)
        if ((lease?.until ?: 0L) <= now()) lease = null
        return lease
    }

    private fun active(epoch: String): Lease =
        checkNotNull(current()?.takeIf { it.epoch == epoch }) { "Session ended" }

    @Synchronized fun profile(): String {
        val user = current() ?: return "null"
        return JSONObject().put("accountId", user.account).put("workspaceId", user.workspace)
            .put("epoch", user.epoch).put("lifetime", maxOf(1L, user.until - now())).toString()
    }

    fun enter(account: String, workspace: String): String {
        check(current() == null)
        require("$account/$workspace" in setOf("alice/north", "alice/south", "bob/north"))
        val issued = now()
        val payload = JSONObject().put("accountId", account).put("workspaceId", workspace)
        val (status, data) = send(session, payload.toString(), "")
        check(status == 200)
        val grant = JSONObject(data)
        check(grant.get("accountId") == account && grant.get("workspaceId") == workspace)
        val ticket = grant.get("ticket") as String
        val ttl = grant.get("ttlMs")
        check(ttl is Int && ttl in 1..900000 && ticket.matches(Regex("[0-9a-f]{64}")))
        val next = Lease(account, workspace, ticket, issued + ttl)
        synchronized(this) {
            check(current() == null && next.until > now())
            lease = next
        }
        return next.epoch
    }

    fun leave(epoch: String): Boolean {
        val user = synchronized(this) {
            val user = lease?.takeIf { it.epoch == epoch } ?: return false
            lease = null
            user
        }
        return runCatching { send("$session/end", "{}", user.ticket).first == 204 }.getOrDefault(false)
    }

    fun stamp(epoch: String): String {
        active(epoch)
        return JSONObject().put("id", UUID.randomUUID().toString()).put("date", Instant.now().toString()).toString()
    }

    fun exchange(path: String, body: String, epoch: String): String {
        val user = active(epoch)
        val base = "/api/v1/workspaces/${user.workspace}"
        if (body.isEmpty()) require(path.matches(Regex("$base/changes\\?after=[0-9]+")))
        else require(path == "$base/mutations")
        // Do not hold the session lock during I/O. Sign-out must invalidate a late reply.
        val (status, text) = send(path, body, user.ticket)
        active(epoch)
        return JSONObject().put("status", status).put("text", text).toString()
    }

    @Synchronized private fun <T> access(key: String, epoch: String, action: (Sql) -> T): T {
        check(active(epoch).key == key)
        return store.transaction { db ->
            if (db.empty()) {
                db.run(create)
                db.run("PRAGMA application_id=1448621107")
                db.run("PRAGMA user_version=2")
            }
            db.layout("snapshots", "2", "1448621107", layout)
            check(db.text("SELECT strict FROM pragma_table_list WHERE schema='main' AND name='snapshots'") == "1")
            val value = action(db)
            active(epoch)
            value
        }
    }

    fun lookup(key: String, epoch: String): String = access(key, epoch) { db ->
        val body = db.text("SELECT CASE WHEN id IS scope_key THEN CAST(body AS BLOB) END FROM snapshots WHERE id=?", key)
        if (body == null) "" else body.also { check(it.isNotEmpty() && '\u0000' !in it) }
    }

    fun commit(key: String, previous: String, next: String, epoch: String): Boolean = access(key, epoch) { db ->
        if (previous.isEmpty()) {
            db.run("INSERT INTO snapshots(id,body) VALUES(?,?) ON CONFLICT(id) DO NOTHING", key, next)
        } else {
            db.run("UPDATE snapshots SET body=? WHERE id=? AND body=?", next, key, previous)
        }
        if (db.text("SELECT changes()") != "1") return@access false
        check(db.text("SELECT CAST(body AS BLOB) FROM snapshots WHERE id=? AND id IS scope_key", key) == next)
        true
    }
}

private fun ExactModuleContext.todos() = service(TodoStore::class.java) {
    TodoStore(Store(this, "todos.sqlite"), Loopback(48786)::send, android.os.SystemClock::elapsedRealtime)
}

suspend fun profile(context: ExactModuleContext): String = context.background { context.todos().profile() }
suspend fun enter(context: ExactModuleContext, account: String, workspace: String): String =
    context.background { context.todos().enter(account, workspace) }
suspend fun leave(context: ExactModuleContext, epoch: String): Boolean =
    context.background { context.todos().leave(epoch) }
suspend fun lookup(context: ExactModuleContext, key: String, epoch: String): String =
    context.background { context.todos().lookup(key, epoch) }
suspend fun commit(context: ExactModuleContext, key: String, previous: String, next: String, epoch: String): Boolean =
    context.background { context.todos().commit(key, previous, next, epoch) }
suspend fun stamp(context: ExactModuleContext, epoch: String): String = context.background { context.todos().stamp(epoch) }
suspend fun exchange(context: ExactModuleContext, path: String, body: String, epoch: String): String =
    context.background { context.todos().exchange(path, body, epoch) }
