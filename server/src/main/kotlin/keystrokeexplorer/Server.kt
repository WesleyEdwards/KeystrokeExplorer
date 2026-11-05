package keystrokeexplorer

import com.lightningkite.lightningserver.LSError
import com.lightningkite.lightningserver.plainText
import com.lightningkite.lightningserver.auth.noAuth
import com.lightningkite.lightningserver.compression.GzipInterceptor
import com.lightningkite.lightningserver.cors.CorsInterceptor
import com.lightningkite.lightningserver.cors.CorsSettings
import com.lightningkite.lightningserver.definition.Runtime
import com.lightningkite.lightningserver.definition.builder.ServerBuilder
import com.lightningkite.lightningserver.http.HttpHandler
import com.lightningkite.lightningserver.http.HttpResponse
import com.lightningkite.lightningserver.http.get
import com.lightningkite.lightningserver.http.post
import com.lightningkite.lightningserver.serialization.registerBasicMediaTypeCoders
import com.lightningkite.lightningserver.typed.ApiHttpHandler
import kotlin.time.Duration.Companion.minutes

object Server : ServerBuilder() {
    init {
        registerBasicMediaTypeCoders()
    }

    val cors = setting(
        "cors",
        CorsSettings(
            // Local Vite dev and preview servers. Add the deployed client's origin in settings.json.
            limitToDomains = listOf(
                "http://localhost:5173",
                "http://localhost:4173",
            ),
            limitToHeaders = listOf("*"),
            limitToMethods = listOf("GET", "POST"),
            cacheLength = 10.minutes,
        ),
        instructions = "Origins allowed to call the API. Add the deployed client's origin here."
    )

    val limits = setting("limits", BuildLimits(), instructions = "Request size and concurrency limits for tree building.")

    private val treeBuilder = Runtime.Cached { TreeBuilder(limits()) }

    val corsInterceptor = install(CorsInterceptor(cors))
    val gzip = install(GzipInterceptor())

    /** Liveness / health check. */
    val health = path.get bind HttpHandler {
        HttpResponse.plainText("OK")
    }

    val buildTrees = path.path("buildTrees").post bind ApiHttpHandler(
        summary = "Build trees",
        description = "Reconstructs a parse tree for every code state in one task's keystroke log. Code states " +
            "that do not parse get a tree derived from their neighbours where possible.",
        auth = noAuth,
        // Long logs take a while; the default 30 s would cut real requests off.
        timeout = 4.minutes,
        errorCases = listOf(
            LSError(http = 400, detail = TreeErrors.INVALID_EDIT, message = "The edits do not describe a consistent sequence of code states."),
            LSError(http = 413, detail = TreeErrors.TOO_LARGE, message = "The log exceeds the server's configured limits."),
            LSError(http = 500, detail = TreeErrors.RECONSTRUCTION_FAILED, message = "Tree reconstruction failed for this log."),
        ),
        implementation = { input: BuildTreesRequest ->
            treeBuilder().build(input)
        }
    )
}
