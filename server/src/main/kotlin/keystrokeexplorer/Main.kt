package keystrokeexplorer

import com.lightningkite.lightningserver.engine.ktor.KtorEngine
import com.lightningkite.lightningserver.engine.ktor.KtorRuntimeSettings
import com.lightningkite.lightningserver.engine.ktor.ktorRunConfig
import com.lightningkite.lightningserver.settings.loadFromFile
import com.lightningkite.services.kfile.KFile
import io.github.oshai.kotlinlogging.KotlinLogging
import io.ktor.server.netty.Netty

private val logger = KotlinLogging.logger {}

/**
 * Starts the server.
 *
 * If `settings.json` (or the file named by `SETTINGS_FILE`) exists it is loaded, as usual for Lightning
 * Server. Otherwise the defaults declared in [Server] are used, so no settings file (with its generated
 * secrets) is needed; the listening port then comes from the `PORT` environment variable, default 8080.
 */
fun main() {
    val built = Server.build()
    KtorEngine(built).apply {
        val file = KFile(System.getenv("SETTINGS_FILE") ?: "settings.json")
        if (file.exists()) {
            logger.info { "Loading settings from $file" }
            settings.loadFromFile(file, internalSerializersModule)
        } else {
            val port = System.getenv("PORT")?.toIntOrNull() ?: 8080
            logger.info { "No settings file at $file; using built-in defaults on port $port" }
            settings.include(
                settings.settings.associateWith { it.default } + (ktorRunConfig to KtorRuntimeSettings(port = port))
            )
        }
        start(Netty)
    }
}
