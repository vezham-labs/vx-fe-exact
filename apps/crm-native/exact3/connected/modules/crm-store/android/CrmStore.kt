package exact.local.crm_store

import android.util.AtomicFile
import exact.android.ExactModuleContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.Proxy
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.coroutines.suspendCoroutine

// vx-bot/NOTE: An isolated emulator receives only a short-lived local test grant.
// No session, token, origin or URL is supplied by the Contract.
private class Host(private val home: File) : AutoCloseable {
    private val worker = Executors.newSingleThreadExecutor()
    private var session: JSONObject? = null
    @Volatile private var closed = false

    override fun close() {
        closed = true
        worker.shutdown()
    }
    suspend fun <T> onWorker(block: Host.() -> T): T = suspendCoroutine { task ->
        worker.execute { task.resumeWith(runCatching {
            check(!closed)
            val result = block()
            check(!closed)
            result
        }) }
    }

    private fun exchange(port: Int, path: String, token: String, body: String): Pair<Int, String> {
        check(port in 1024..65535 && body.toByteArray().size <= 8192)
        val http = URL("http://127.0.0.1:$port$path").openConnection(Proxy.NO_PROXY) as HttpURLConnection
        try {
            http.instanceFollowRedirects = false
            http.useCaches = false
            http.connectTimeout = 8000
            http.readTimeout = 8000
            http.setRequestProperty("X-Vx-Lab", "crm")
            if (token.isNotEmpty()) http.setRequestProperty("Authorization", "Bearer $token")
            if (body.isNotEmpty()) {
                val bytes = body.toByteArray()
                http.doOutput = true
                http.requestMethod = "POST"
                http.setRequestProperty("Content-Type", "application/json")
                http.setFixedLengthStreamingMode(bytes.size)
                http.outputStream.use { it.write(bytes) }
            }
            val code = http.responseCode
            check(code == 200 || code in 400..599)
            check(http.getHeaderField("Cache-Control") == "no-store")
            val stream = if (code == 200) http.inputStream else http.errorStream
            val data = stream?.use {
                val buffer = ByteArray(8193)
                var n = 0
                while (n < buffer.size) {
                    val count = it.read(buffer, n, buffer.size - n)
                    if (count < 0) break
                    n += count
                }
                check(n < buffer.size)
                buffer.decodeToString(0, n, throwOnInvalidSequence = true)
            }.orEmpty()
            return code to data
        } finally {
            http.disconnect()
        }
    }

    private fun current(epoch: String): JSONObject {
        val grant = checkNotNull(session)
        check(!closed && grant.getString("epoch") == epoch &&
            grant.getLong("expires") - System.currentTimeMillis() in 1L..900000L)
        return grant
    }
    fun profile(): String {
        if (session == null) {
            val (code, text) = exchange(48786, "/__vx/crm/session", "", "")
            check(code == 200)
            val grant = JSONObject(text)
            check(grant.getString("account") == "alice" && grant.getString("workspace") == "north" &&
                grant.getInt("contact") == 1 && grant.getString("token").matches(Regex("[0-9a-f]{64}")))
            UUID.fromString(grant.getString("epoch"))
            session = grant
        }
        val epoch = checkNotNull(session).getString("epoch")
        val grant = current(epoch)
        return JSONObject().put("epoch",epoch).put("account","alice").put("workspace","north")
            .put("contact",1).put("ttl",grant.getLong("expires") - System.currentTimeMillis()).toString()
    }
    private val file = File(home,"alice.north.1.json")
    private val store = AtomicFile(file)
    fun read(epoch: String): String {
        current(epoch)
        if (!file.exists()) return ""
        check(file.length() in 1L..16384L)
        return store.readFully().decodeToString(throwOnInvalidSequence = true)
    }
    fun replace(epoch: String, before: String, after: String): Boolean = synchronized(Host::class.java) {
        if (read(epoch) != before) return@synchronized false
        val bytes = after.toByteArray()
        check(bytes.size in 1..16384)
        val out = store.startWrite()
        try {
            out.write(bytes)
            current(epoch)
            store.finishWrite(out)
        } catch (error: Throwable) {
            store.failWrite(out)
            throw error
        }
        true
    }
    fun identifier(epoch: String): String {
        current(epoch)
        return UUID.randomUUID().toString()
    }
    fun request(epoch: String, body: String): String {
        val grant = current(epoch)
        val (status,text) = exchange(grant.getInt("port"), "/api/v1/workspaces/north/crm/contacts/1",
            grant.getString("token"), body)
        current(epoch)
        return JSONObject().put("status",status).put("text",text).toString()
    }
}
private fun ExactModuleContext.crm() = service(Host::class.java) {
    Host(checkNotNull(androidContext).noBackupFilesDir)
}
suspend fun profile(context: ExactModuleContext): String = context.crm().onWorker { profile() }
suspend fun read(context: ExactModuleContext, epoch: String): String = context.crm().onWorker { read(epoch) }
suspend fun identifier(context: ExactModuleContext, epoch: String): String = context.crm().onWorker { identifier(epoch) }
suspend fun replace(context: ExactModuleContext, epoch: String, before: String, after: String): Boolean =
    context.crm().onWorker { replace(epoch, before, after) }
suspend fun request(context: ExactModuleContext, epoch: String, body: String): String =
    context.crm().onWorker { request(epoch,body) }
