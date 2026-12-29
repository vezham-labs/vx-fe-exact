package exact.local.todo_store

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.CookieHandler
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec

private const val redirect = "$scheme:/oauth"
private val random = SecureRandom()
private fun encode(bytes: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
private fun nonce() = encode(ByteArray(32).also(random::nextBytes))
internal fun digest(value: String): ByteArray = MessageDigest.getInstance("SHA-256").digest(value.toByteArray())
private fun form(vararg fields: Pair<String, String>) =
    fields.joinToString("&") { it.first + "=" + URLEncoder.encode(it.second, "UTF-8") }

internal class Credential(host: Host, private val binding: String, value: String) {
    private val iv: ByteArray
    private val encrypted: ByteArray
    init {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, host.key(true))
        cipher.updateAAD(binding.toByteArray())
        encrypted = cipher.doFinal(value.toByteArray())
        iv = cipher.iv
        try {
            check(iv.size == 12 && read(host) == value)
        } catch (failure: Exception) {
            clear()
            throw failure
        }
    }

    fun read(host: Host): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, host.key(false), GCMParameterSpec(128, iv))
        cipher.updateAAD(binding.toByteArray())
        return cipher.doFinal(encrypted).decodeToString(throwOnInvalidSequence = true)
    }

    fun clear() = encrypted.fill(0)
}

internal class Authorization(private val settings: Deployment) {
    private val state = nonce()
    private val verifier = nonce()
    private val client = "client_id" to settings.client
    private val resource = "resource" to settings.origin + "/api/v1"
    private val callback = "redirect_uri" to redirect
    private val pending = mutableSetOf<HttpURLConnection>()
    private var canceled = false

    fun start() = settings.issuer + "/authorize?" + form(
        client, callback, resource, "state" to state, "response_type" to "code",
        "scope" to "todos.read todos.write", "code_challenge_method" to "S256",
        "code_challenge" to encode(digest(verifier))
    )

    private fun code(url: String): String {
        require(url.length <= 8192 && url.substringBefore('?') == redirect && '#' !in url)
        fun decode(value: String) = URLDecoder.decode(value, "UTF-8")
        val fields = mutableMapOf<String, String>()
        for (part in URI(url).rawQuery.split('&')) {
            val key = decode(part.substringBefore('='))
            require('=' in part && fields.put(key, decode(part.substringAfter('='))) == null)
        }
        require(fields.keys == setOf("code", "state", "iss"))
        require(fields["state"] == state && fields["iss"] == settings.issuer)
        return fields.getValue("code").also { require(it.matches(Regex("[!-~]{1,2048}"))) }
    }

    fun redeem(url: String, accept: (String, Int) -> String): String {
        val body = form(client, callback, resource, "grant_type" to "authorization_code",
            "code" to code(url), "code_verifier" to verifier)
        val (status, response) = request(settings.issuer + "/token", body)
        check(status == 200)
        val grant = JSONObject(response)
        val token = grant.get("access_token") as String
        check(token.length in 1..8192 && token.matches(Regex("[A-Za-z0-9._~+/-]+=*")))
        try {
            check(!grant.has("refresh_token") && (grant.get("token_type") as String).equals("Bearer", true))
            val lifetime = grant.get("expires_in")
            check(lifetime is Int && lifetime in 1..900)
            return accept(token, lifetime)
        } catch (failure: Exception) {
            revoke(token)
            throw failure
        }
    }

    fun revoke(token: String): Boolean = runCatching {
        val body = form(client, "token" to token, "token_type_hint" to "access_token")
        request(settings.issuer + "/revoke", body, revoking = true).first == 200
    }.getOrDefault(false)

    fun api(path: String, body: String, token: String, account: String? = null) =
        request(settings.origin + path, body, token, account)

    fun cancel() {
        val work = synchronized(pending) {
            canceled = true
            pending.toList()
        }
        work.forEach { runCatching { it.disconnect() } }
    }

    private fun request(
        url: String, body: String, token: String? = null, account: String? = null, revoking: Boolean = false
    ): Pair<Int, String> {
        check(CookieHandler.getDefault() == null)
        val connection = URL(url).openConnection() as HttpURLConnection
        synchronized(pending) {
            check(!canceled || revoking)
            pending.add(connection)
        }
        try {
            connection.connectTimeout = 8000
            connection.readTimeout = 8000
            connection.useCaches = false
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Cache-Control", "no-store")
            if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
            if (account != null) {
                connection.setRequestProperty("X-Vx-Account", account)
                connection.setRequestProperty("X-Vx-Role", "editor")
            }
            if (body.isNotEmpty()) {
                val bytes = body.toByteArray()
                val type = if (token == null) "application/x-www-form-urlencoded" else "application/json"
                connection.doOutput = true
                connection.requestMethod = "POST"
                connection.setFixedLengthStreamingMode(bytes.size)
                connection.setRequestProperty("Content-Type", type)
                connection.outputStream.use { it.write(bytes) }
            }
            val status = connection.responseCode
            check(status in 200..299 || status in 400..599)
            if (status == 401 || status == 403) return status to "{}"
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val limit = if (account == null) 65536 else 4 * 1024 * 1024
            val out = ByteArrayOutputStream()
            stream?.use {
                val chunk = ByteArray(8192)
                while (true) {
                    val size = it.read(chunk)
                    if (size == -1) break
                    check(size + out.size() <= limit)
                    out.write(chunk, 0, size)
                }
            }
            return status to out.toByteArray().decodeToString(throwOnInvalidSequence = true)
        } finally {
            synchronized(pending) { pending.remove(connection) }
            connection.disconnect()
        }
    }
}
