package exact.android

import android.os.Build
import android.os.Process
import android.util.Base64
import org.json.JSONObject
import java.io.PrintWriter
import java.security.MessageDigest
import java.util.UUID

internal class VxGeneration(
    val project: String = "notes",
    val generation: Int = 0,
    val digest: String = "",
    val plan: ByteArray? = null,
    val ibc: ByteArray? = null,
)

// vx-bot/NOTE: Emulator diagnostics only. DUMP is a privileged shell operation. No Android
// component, socket, broadcast, file or deep link accepts preview data.
internal object VxPreview {
    private val session = UUID.randomUUID().toString()
    private var projects = setOf("todos", "notes")
    private var registered = false

    // vx-bot/NOTE: Only the privileged emulator observer can bind the catalog, once per process.
    private fun register(raw: String, expectedSession: String): Boolean {
        if (registered || current.generation != 0 || expectedSession != session || raw.length > 8192) return false
        val names = raw.split(',')
        val pattern = Regex("[a-z][a-z0-9]*(?:-[a-z0-9]+)*")
        val reserved = setOf("inventory", "constructor", "prototype", "compiled", "quit", "retry")
        if (names.size !in 1..128 || names.toSet().size != names.size || "notes" !in names ||
            names.any { it.length > 63 || !pattern.matches(it) || it.endsWith("-native") || it in reserved }) return false
        projects = names.toSet()
        registered = true
        return true
    }
    var current = VxGeneration()
        private set

    fun checkHost(host: ExactActivity) {
        check(host.packageName == "app.vezham.native.go.exact3")
        check(Build.HARDWARE == "ranchu" || Build.HARDWARE == "goldfish")
        check(Build.SUPPORTED_ABIS.contains("arm64-v8a"))
    }

    private fun payload(packet: JSONObject, name: String, header: String): ByteArray {
        val bytes = Base64.decode(packet.getString(name), Base64.NO_WRAP)
        require(bytes.size in 32..32768 && String(bytes, 0, 4, Charsets.US_ASCII) == header)
        return bytes
    }

    private fun parse(digest: String, data: String): VxGeneration {
        require(digest.length == 64 && data.length in 64..65536)
        val body = Base64.decode(data, Base64.NO_WRAP)
        val hash = MessageDigest.getInstance("SHA-256").digest(body).joinToString("") { "%02x".format(it) }
        require(hash == digest)
        val packet = JSONObject(String(body, Charsets.UTF_8))
        require(packet.length() == 8 && packet.get("version") == 3)
        require(packet.get("engine") == "c4ad19469dad4a860ec2389223e894a86c683187")
        require(packet.get("target") == "aarch64-linux-android" && packet.get("session") == session)
        val project = packet.getString("project")
        require(project in projects)
        val generation = current.generation + 1
        require(packet.get("generation") == generation)
        return VxGeneration(project, generation, digest, payload(packet, "plan", "EXPL"), payload(packet, "ibc", "IBC0"))
    }

    fun inspect(host: ExactActivity, writer: PrintWriter, args: Array<String>?, shown: Boolean): Boolean {
        if (args == null) return false
        val at = args.indexOf("vx-preview-3")
        if (at < 0) return false
        checkHost(host)
        val ready = shown && !host.isFinishing && !host.isDestroyed && host.vxRelease === current
        var state = if (ready) "ready" else "loading"
        if (ready && args.size == at + 4 && args[at+1] == "register") {
            state = if (register(args[at+3], args[at+2])) "registered" else "rejected"
        } else if (ready && args.size != at + 1) {
            val next = try {
                require(args.size == at + 3)
                parse(args[at+1], args[at+2])
            } catch (_: Exception) { null }
            if (next == null) {
                state = "rejected"
            } else {
                current = next
                state = "loading"
                host.window.decorView.post { host.recreate() }
            }
        }
        val result = JSONObject().put("version", 3).put("pid", Process.myPid())
            .put("session", session).put("generation", current.generation)
            .put("project", current.project).put("digest", current.digest).put("state", state)
        writer.println("VxPreview=$result")
        return true
    }
}
