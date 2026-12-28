package app.vezham.pilot

import exact.android.ExactModuleContext
import exact.local.notebook.*
import exact.local.todo_store.*
import java.io.File
import java.nio.file.Files
import java.nio.file.Paths
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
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
    check(latch.await(20, TimeUnit.SECONDS))
    return checkNotNull(outcome).getOrThrow()
}

// Feed app.ts through the same suspending entry points that the Exact linker will call.
private suspend fun dispatch(context: ExactModuleContext, call: JSONObject): Any {
    val args = call.getJSONObject("args")
    fun field(name: String) = args.getString(name)
    return when (call.getString("op")) {
        "profile" -> profile(context)
        "enter" -> enter(context, field("account"), field("workspace"))
        "leave" -> leave(context, field("epoch"))
        "stamp" -> stamp(context, field("epoch"))
        "lookup" -> lookup(context, field("key"), field("epoch"))
        "commit" -> commit(context, field("key"), field("previous"), field("next"), field("epoch"))
        "exchange" -> exchange(context, field("path"), field("body"), field("epoch"))
        "readBook" -> readBook(context)
        "writeBook" -> writeBook(context, field("previous"), field("next"))
        else -> error("Unsupported operation")
    }
}

// No real credentials. Finish a request after sign-out to test the lease boundary without timing races.
private fun exerciseLeases(dir: File) {
    val store = Store(File(dir, "unused.sqlite"))
    var now = 1L
    val grant = JSONObject().put("accountId", "alice").put("workspaceId", "north")
        .put("ticket", "a".repeat(64)).put("ttlMs", 100)
    val started = CountDownLatch(1)
    val release = CountDownLatch(1)
    val request = { path: String, _: String, _: String ->
        when {
            path.endsWith("/session") -> 200 to grant.toString()
            path.endsWith("/end") -> 204 to ""
            else -> {
                started.countDown()
                check(release.await(5, TimeUnit.SECONDS))
                200 to "{}"
            }
        }
    }
    val client = TodoStore(store, request) { now }
    check(runCatching { client.enter("bob", "north") }.isFailure)
    val expired = client.enter("alice", "north")
    check(!client.profile().contains("ticket"))
    now += 100
    check(client.profile() == "null")
    check(runCatching { client.stamp(expired) }.isFailure)
    val first = client.enter("alice", "north")
    val response = java.util.concurrent.FutureTask {
        runCatching { client.exchange("/api/v1/workspaces/north/changes?after=0", "", first) }
    }
    Thread(response).start()
    check(started.await(5, TimeUnit.SECONDS))
    try {
        check(client.leave(first))
        val next = client.enter("alice", "north")
        check(first != next && !client.leave(first))
        check(JSONObject(client.profile()).getString("epoch") == next)
    } finally {
        release.countDown()
    }
    check(response.get(5, TimeUnit.SECONDS).exceptionOrNull()?.message == "Session ended")
    client.close()
    check(runCatching { client.profile() }.isFailure)
}

private fun exerciseDatabasePaths(parent: File) {
    val dir = File(Files.createTempDirectory(Paths.get(parent.path), "paths-").toString())
    val root = File(dir.canonicalFile, "real-app")
    val data = File(root, "no_backup")
    check(data.mkdirs())
    val alias = File(dir, "android-app")
    Files.createSymbolicLink(Paths.get(alias.path), Paths.get(root.path))
    val backup = File(alias, "no_backup")
    val db = databaseFile(backup, "notes.sqlite")
    check(db == File(data, "notes.sqlite"))
    check(Store(db).transaction { it.empty() })
    check(db.isFile)
    check(runCatching { databaseFile(backup, "../notes.sqlite") }.isFailure)
    val link = File(data, "todos.sqlite")
    Files.createSymbolicLink(Paths.get(link.path), Paths.get(db.path))
    val original = db.readBytes()
    val linked = databaseFile(backup, "todos.sqlite")
    check(linked == link)
    check(runCatching { Store(linked).transaction { it.empty() } }.isFailure)
    check(original.contentEquals(db.readBytes()))
    val redirect = File(root, "redirect")
    Files.createSymbolicLink(Paths.get(redirect.path), Paths.get(data.path))
    check(runCatching { databaseFile(redirect, "notes.sqlite") }.isFailure)
}

fun main(args: Array<String>) {
    val dir = File(args[0])
    exerciseDatabasePaths(dir)
    exerciseLeases(dir)
    val client = Loopback(args[1].toInt())
    val todos = TodoStore(Store(File(dir, "todos.sqlite")), client::send) { System.nanoTime() / 1000000L }
    val notes = Notebook(Store(File(dir, "notes.sqlite")))
    ExactModuleContext(todos, notes).use { context ->
        System.`in`.bufferedReader().forEachLine { line ->
            val reply = JSONObject()
            try {
                reply.put("value", invoke { dispatch(context, JSONObject(line)) })
            } catch (e: Exception) {
                reply.put("error", e.javaClass.simpleName)
            }
            println(reply)
        }
    }
}
