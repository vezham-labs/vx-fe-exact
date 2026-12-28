package exact.android

import android.content.Context

// JVM test double for the two host members used by the providers. Inject only the store and lab transport.
class ExactModuleContext(vararg services: AutoCloseable) : AutoCloseable {
    private val instances = mutableMapOf<Class<*>, AutoCloseable>().apply {
        for (item in services) put(item.javaClass, item)
    }
    private var closed = false
    val androidContext: Context? get() = error("Android driver requires a device")

    @Synchronized fun <T : AutoCloseable> service(type: Class<T>, create: () -> T): T {
        check(!closed)
        return type.cast(instances.getOrPut(type) { create() })
    }

    @Synchronized override fun close() {
        closed = true
        instances.values.forEach { it.close() }
    }
}
