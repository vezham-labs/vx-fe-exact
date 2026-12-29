package exact.local.todo_store

import app.vezham.pilot.Sql
import app.vezham.pilot.background
import exact.android.ExactModuleContext
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.TimeUnit

private val identifier = Regex("[a-z][a-z0-9-]{0,62}")

private class Lease(
    val account: String, val workspace: String, val until: Long,
    val auth: Authorization, host: Host, token: String
) {
    val epoch = UUID.randomUUID().toString()
    val database = Database(host, account, workspace)
    val credential = Credential(host, database.scope + "\n" + epoch, token)
    var ready = false
}

internal class TodoStore(private val host: Host) : AutoCloseable {
    private val timer = ScheduledThreadPoolExecutor(1).apply { removeOnCancelPolicy = true }
    private var expiry: java.util.concurrent.ScheduledFuture<*>? = null
    private var lease: Lease? = null
    private var opening: Authorization? = null
    private var closed = false

    private fun reset() {
        expiry?.cancel(false)
        expiry = null
        val old = lease
        lease = null
        old?.credential?.clear()
        old?.auth?.cancel()
    }

    @Synchronized override fun close() {
        closed = true
        reset()
        opening?.cancel()
        opening = null
        timer.shutdownNow()
    }

    private fun current(): Lease? {
        check(!closed)
        if (lease?.let { it.until <= host.now() } == true) reset()
        return lease
    }

    private fun active(epoch: String) = checkNotNull(current()?.takeIf { it.epoch == epoch })

    private fun token(user: Lease): String = try {
        user.credential.read(host).also { active(user.epoch) }
    } catch (failure: Exception) {
        reset()
        throw failure
    }

    @Synchronized fun profile(): String {
        val user = current() ?: return "null"
        if (runCatching { token(user) }.isFailure) return "null"
        return JSONObject().put("accountId", user.account).put("workspaceId", user.workspace)
            .put("epoch", user.epoch).put("lifetime", maxOf(1L, user.until - host.now())).toString()
    }

    suspend fun enter(context: ExactModuleContext, workspace: String): String {
        require(identifier.matches(workspace))
        val auth = synchronized(this) {
            check(current() == null && opening == null)
            Authorization(host.settings).also { opening = it }
        }
        try {
            val callback = host.authorize(context, auth.start())
            return context.background {
                synchronized(this) { check(opening === auth) }
                val issued = host.now()
                auth.redeem(callback) { token, lifetime ->
                    val start = host.now()
                    val (status, body) = auth.api("/auth/native/$workspace", "", token)
                    check(status == 200)
                    val grant = JSONObject(body)
                    val account = grant.get("accountId") as String
                    val ttl = grant.get("ttlMs")
                    check(identifier.matches(account) && grant.get("workspaceId") == workspace)
                    check(grant.get("role") == "editor" && ttl is Int && ttl in 1..900000)
                    val end = minOf(issued + 1000L * lifetime, start + ttl)
                    synchronized(this) {
                        check(opening === auth && end > host.now())
                        val user = Lease(account, workspace, end, auth, host, token)
                        val remaining = end - host.now()
                        check(remaining > 0)
                        expiry = timer.schedule({
                            synchronized(this) { if (lease === user) reset() }
                        }, remaining, TimeUnit.MILLISECONDS)
                        lease = user
                        user.epoch
                    }
                }
            }
        } finally {
            synchronized(this) {
                if (opening === auth) opening = null
                if (lease?.auth !== auth) auth.cancel()
            }
        }
    }

    fun leave(epoch: String): Boolean {
        val (auth, bearer) = synchronized(this) {
            val user = current()?.takeIf { it.epoch == epoch } ?: return false
            val bearer = token(user)
            reset()
            user.auth to bearer
        }
        return auth.revoke(bearer)
    }

    @Synchronized fun stamp(epoch: String): String {
        val user = active(epoch)
        check(user.ready)
        token(user)
        return JSONObject().put("id", UUID.randomUUID().toString()).put("date", Instant.now().toString()).toString()
    }

    fun exchange(path: String, body: String, epoch: String): String {
        require(path.length <= 160 && body.toByteArray().size <= 8192)
        val user = synchronized(this) { active(epoch) }
        val base = "/api/v1/workspaces/" + user.workspace
        val first = path == "$base/changes?after=0" && body.isEmpty()
        if (body.isEmpty()) require(path.matches(Regex("$base/changes\\?after=[0-9]+")))
        else require(path == "$base/mutations")
        val bearer = synchronized(this) {
            check(active(epoch) === user && (user.ready || first))
            token(user)
        }
        val (status, data) = user.auth.api(path, body, bearer, user.account)
        synchronized(this) {
            check(active(epoch) === user)
            if (status == 401 || status == 403) {
                reset()
            } else {
                token(user)
                if (first && status == 200) {
                    val feed = JSONObject(data)
                    val cursor = feed.get("cursor")
                    check((cursor is Int && cursor >= 0 || cursor is Long && cursor >= 0) && feed.get("more") is Boolean)
                    val rows = feed.get("items") as JSONArray
                    for (index in 0 until rows.length()) check(rows.get(index) is JSONObject)
                    user.ready = true
                }
            }
            return JSONObject().put("status", status).put("text", data).toString()
        }
    }

    @Synchronized private fun <T> access(key: String, epoch: String, action: (Sql) -> T): T {
        val user = active(epoch)
        check(user.ready && user.database.key == key)
        token(user)
        return user.database.transaction { db ->
            val result = action(db)
            token(user)
            result
        }
    }

    fun lookup(key: String, epoch: String): String = access(key, epoch) { db ->
        val body = db.text("SELECT CAST(body AS BLOB) FROM snapshots WHERE id=?", key)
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

private fun ExactModuleContext.todos() = service(TodoStore::class.java) { TodoStore(AndroidHost(this)) }

// vx-bot/NOTE: Keep URL, response and credential errors out of the bridge, even for rejected requests.
private suspend fun <T> guarded(action: suspend () -> T): T =
    try { action() } catch (_: Exception) { error("Workspace unavailable") }

private suspend fun <T> ExactModuleContext.runStore(action: (TodoStore) -> T) =
    guarded { background { action(todos()) } }

suspend fun enter(context: ExactModuleContext, workspace: String): String =
    guarded { context.todos().enter(context, workspace) }
suspend fun profile(context: ExactModuleContext): String = context.runStore { it.profile() }
suspend fun leave(context: ExactModuleContext, epoch: String): Boolean = context.runStore { it.leave(epoch) }
suspend fun lookup(context: ExactModuleContext, key: String, epoch: String): String =
    context.runStore { it.lookup(key, epoch) }
suspend fun commit(context: ExactModuleContext, key: String, previous: String, next: String, epoch: String): Boolean =
    context.runStore { it.commit(key, previous, next, epoch) }
suspend fun stamp(context: ExactModuleContext, epoch: String): String = context.runStore { it.stamp(epoch) }
suspend fun exchange(context: ExactModuleContext, path: String, body: String, epoch: String): String =
    context.runStore { it.exchange(path, body, epoch) }
