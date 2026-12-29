package exact.local.todo_store

import app.vezham.pilot.Sql
import app.vezham.pilot.Store
import app.vezham.pilot.empty
import app.vezham.pilot.layout
import java.io.File
import java.nio.file.Files
import java.nio.file.Paths
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.attribute.PosixFilePermissions

private const val layout = "id:TEXT:1:0:1,body:TEXT:0:0:1,scope_key:TEXT:0:2:0"
private val directoryMode = PosixFilePermissions.fromString("rwx------")
private val fileMode = PosixFilePermissions.fromString("rw-------")

internal class Database(private val host: Host, account: String, workspace: String) {
    val key = "[\"$account\",\"$workspace\"]"
    val scope = with(host.settings) { listOf(issuer, origin, client, account, workspace).joinToString("\n") }
    private val id = digest(scope).joinToString("") { "%02x".format(it) }
    private var opened = false

    private fun verify(db: Sql) {
        db.layout("snapshots", "2", application.toString(), layout)
        check(db.text("SELECT sql FROM sqlite_schema WHERE name='snapshots'") == schema)
        check(db.text("SELECT count(*) FROM snapshots WHERE id IS NOT ? OR id IS NOT scope_key", key) == "0")
    }

    // vx-bot/NOTE: Publish the new directory only after a complete, validated transaction. Never initialize an existing location.
    private fun initialize(folder: File) {
        val staging = Files.createTempDirectory(Paths.get(folder.parent), ".create-",
            PosixFilePermissions.asFileAttribute(directoryMode))
        val path = staging.resolve("todos.sqlite")
        try {
            Files.createFile(path, PosixFilePermissions.asFileAttribute(fileMode))
            Store(path.toFile()).transaction { db ->
                check(db.empty())
                db.run(schema)
                db.run("PRAGMA application_id=$application")
                db.run("PRAGMA user_version=2")
                verify(db)
            }
            try {
                Files.move(staging, Paths.get(folder.path), ATOMIC_MOVE)
            } catch (failure: java.io.IOException) {
                // vx-bot/NOTE: A concurrent process may have published first. Validate its store below before any read.
                if (!folder.isDirectory) throw failure
            }
        } finally {
            Files.deleteIfExists(path)
            Files.deleteIfExists(staging)
        }
    }

    fun <T> transaction(action: (Sql) -> T): T {
        val folder = File(host.root, id)
        if (!opened && Files.notExists(Paths.get(folder.path), NOFOLLOW_LINKS)) initialize(folder)
        check(folder.isDirectory && folder.canonicalFile == folder)
        check(Files.getPosixFilePermissions(Paths.get(folder.path), NOFOLLOW_LINKS) == directoryMode)
        val file = File(folder, "todos.sqlite")
        check(file.isFile && file.canonicalFile == file && file.length() > 0 && host.links(file) == 1L)
        check(Files.getPosixFilePermissions(Paths.get(file.path), NOFOLLOW_LINKS) == fileMode)
        for (suffix in listOf("-journal", "-wal", "-shm")) {
            val sidecar = File(folder, file.name + suffix)
            if (!Files.notExists(Paths.get(sidecar.path), NOFOLLOW_LINKS)) {
                check(sidecar.isFile && sidecar.canonicalFile == sidecar && host.links(sidecar) == 1L)
                check(Files.getPosixFilePermissions(Paths.get(sidecar.path), NOFOLLOW_LINKS) == fileMode)
            }
        }
        opened = true
        return Store(file).transaction { db ->
            verify(db)
            action(db)
        }
    }
}
