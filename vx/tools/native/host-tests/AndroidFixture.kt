package exact.local.todo_store

import exact.android.ExactModuleContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.file.Files
import java.nio.file.Paths
import java.util.concurrent.CountDownLatch
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import kotlin.coroutines.Continuation
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.startCoroutine
import org.json.JSONObject

private fun invoke(task: suspend () -> Any): Any {
    val latch = CountDownLatch(1)
    var outcome: Result<Any>? = null
    task.startCoroutine(object : Continuation<Any> {
        override val context = EmptyCoroutineContext
        override fun resumeWith(result: Result<Any>) {
            outcome = result
            latch.countDown()
        }
    })
    check(latch.await(25, TimeUnit.SECONDS))
    return checkNotNull(outcome).getOrThrow()
}

private fun freshKey() = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

private class Fixture(val base: File, override val settings: Deployment) : Host {
    override val root: File
        get() {
            val created = Files.createDirectories(Paths.get(base.path, scheme),
                java.nio.file.attribute.PosixFilePermissions.asFileAttribute(
                    java.nio.file.attribute.PosixFilePermissions.fromString("rwx------")))
            return created.toFile()
        }
    var foreground = true
    var locked = false
    var loseOnRead = false
    var secret: SecretKey? = null

    override fun now() = System.nanoTime() / 1000000L
    override fun links(file: File) = Files.getAttribute(Paths.get(file.path), "unix:nlink").toString().toLong()
    override fun key(create: Boolean): SecretKey {
        check(!locked)
        if (!create && loseOnRead) secret = null
        if (secret == null && create) secret = freshKey()
        return checkNotNull(secret)
    }

    fun read(url: String, status: Int): String {
        check(url.startsWith(settings.issuer + "/"))
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 5000
            connection.readTimeout = 5000
            check(connection.responseCode == status)
            return connection.inputStream.use { it.readBytes().decodeToString() }
        } finally { connection.disconnect() }
    }

    override suspend fun authorize(context: ExactModuleContext, url: String): String {
        check(foreground)
        return read(url, 200)
    }
}

private class Probe(val host: Fixture, private val store: TodoStore, val context: ExactModuleContext) {
    private fun interrupt(epoch: String, path: String): Boolean {
        val delayed = FutureTask {
            runCatching { invoke { exchange(context, path, "", epoch) } }.isFailure
        }
        Thread(delayed).start()
        host.read(host.settings.issuer + "/pending", 204)
        return invoke { leave(context, epoch) } == true && delayed.get(10, TimeUnit.SECONDS) &&
            invoke { profile(context) } == "null"
    }

    private fun storage(args: JSONObject): JSONObject {
        when (args.optString("fault")) {
            "locked" -> host.locked = true
            "readback" -> host.loseOnRead = true
            "ok" -> {
                host.locked = false
                host.loseOnRead = false
            }
            "missing" -> host.secret = null
            "changed" -> host.secret = freshKey()
            "" -> Unit
            else -> error("Unexpected fault")
        }
        // vx-bot/NOTE: Inspect only presence, without calling profile() which would itself expire a stale credential.
        val lease = TodoStore::class.java.getDeclaredField("lease").apply { isAccessible = true }
        return synchronized(store) { JSONObject().put("items", if (lease.get(store) == null) 0 else 1) }
    }

    suspend fun dispatch(call: JSONObject): Any {
        val args = call.getJSONObject("args")
        fun field(name: String) = args.getString(name)
        return when (call.getString("op")) {
            "storage" -> storage(args)
            "profile" -> profile(context)
            "background" -> {
                host.foreground = false
                try { enter(context, field("workspace")) } finally { host.foreground = true }
            }
            "enter" -> enter(context, field("workspace"))
            "leave" -> leave(context, field("epoch"))
            "stamp" -> stamp(context, field("epoch"))
            "lookup" -> lookup(context, field("key"), field("epoch"))
            "commit" -> commit(context, field("key"), field("previous"), field("next"), field("epoch"))
            "exchange" -> exchange(context, field("path"), field("body"), field("epoch"))
            "interrupt" -> interrupt(field("epoch"), field("path"))
            else -> error("Unknown operation")
        }
    }
}

fun main(args: Array<String>) {
    require(args[1].matches(Regex("http://127[.]0[.]0[.]1:[0-9]+")))
    require(args[2].matches(Regex("http://localhost:[0-9]+")))
    val root = File(args[3])
    val host = Fixture(root, Deployment(args[1], args[2], deployment.client))
    val store = TodoStore(host)
    ExactModuleContext(store).use { context ->
        val probe = Probe(host, store, context)
        System.`in`.bufferedReader().forEachLine { line ->
            val reply = JSONObject()
            try {
                reply.put("value", invoke { probe.dispatch(JSONObject(line)) })
            } catch (e: Exception) {
                check(e.message == "Workspace unavailable")
                reply.put("error", "refused")
            }
            println(reply)
        }
    }
}
