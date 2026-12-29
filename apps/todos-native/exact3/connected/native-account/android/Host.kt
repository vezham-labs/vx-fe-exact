package exact.local.todo_store

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.system.Os
import app.vezham.pilot.databaseFile
import exact.android.ExactModuleContext
import java.io.File
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

internal const val scheme = "app.vezham.todos.exact3.connected"
internal data class Deployment(val issuer: String, val origin: String, val client: String)

internal interface Host {
    val settings: Deployment
    val root: File
    fun now(): Long
    fun key(create: Boolean): SecretKey
    fun links(file: File): Long
    suspend fun authorize(context: ExactModuleContext, url: String): String
}

private const val provider = "AndroidKeyStore"
private const val alias = "$scheme.session.v1"

internal class AndroidHost(context: ExactModuleContext) : Host {
    private val app = checkNotNull(context.androidContext).applicationContext
    private val guard = checkNotNull(app.getSystemService(KeyguardManager::class.java))
    init { check(app.packageName == scheme) }
    override val settings = deployment
    override val root get() = checkNotNull(databaseFile(app.noBackupFilesDir, "todos.sqlite").parentFile)
    override fun now() = SystemClock.elapsedRealtime()
    override fun links(file: File) = Os.lstat(file.path).st_nlink

    // vx-bot/NOTE: Only a wrapping key survives process exit. Never persist an encrypted session or open a software fallback.
    override fun key(create: Boolean): SecretKey = synchronized(AndroidHost::class.java) {
        check(!guard.isDeviceLocked)
        val store = KeyStore.getInstance(provider).apply { load(null) }
        val existing = store.getKey(alias, null)
        if (existing != null) return@synchronized existing as SecretKey
        check(create)
        val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, provider).run {
            init(spec)
            generateKey()
        }
    }

    override suspend fun authorize(context: ExactModuleContext, url: String): String {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)
            .putExtras(Bundle().apply { putBinder("android.support.customtabs.extra.SESSION", null) })
            .putExtra("androidx.browser.auth.extra.LAUNCH_AUTH_TAB", true)
            .putExtra("androidx.browser.auth.extra.REDIRECT_SCHEME", scheme)
        val result = context.present(intent)
        check(result.resultCode == Activity.RESULT_OK)
        return checkNotNull(result.data?.data).toString()
    }
}
