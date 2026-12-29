package exact.android

import android.content.Context
import android.content.Intent

class ExactActivityResult(val resultCode: Int, val data: Intent?)

// vx-bot/NOTE: JVM test double for the public Exact context API. Android system calls must fail in this process.
class ExactModuleContext(vararg services: AutoCloseable) : AutoCloseable {
    private val instances = mutableMapOf<Class<*>, AutoCloseable>().apply {
        for (item in services) put(item.javaClass, item)
    }
    private var closed = false
    val androidContext: Context? get() = error("Android driver requires a device")

    suspend fun present(intent: Intent): ExactActivityResult = error("No browser in the JVM fixture")

    @Synchronized fun <T : AutoCloseable> service(type: Class<T>, create: () -> T): T {
        check(!closed)
        return type.cast(instances.getOrPut(type) { create() })
    }

    @Synchronized override fun close() {
        closed = true
        instances.values.forEach { it.close() }
    }
}
