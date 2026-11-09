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
import com.lightningkite.lightningserver.typed.route
import com.lightningkite.lightningserver.pathing.arg1
import com.lightningkite.lightningserver.pathing.arg2
import com.lightningkite.lightningserver.pathing.arg3
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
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

    private val trees = Runtime.Cached { TreeService(limits()) }

    val corsInterceptor = install(CorsInterceptor(cors))
    val gzip = install(GzipInterceptor())

    /** Liveness / health check. */
    val health = path.get bind HttpHandler {
        HttpResponse.plainText("OK")
    }

    private val sessionErrors = listOf(
        LSError(http = 404, detail = TreeErrors.SESSION_EXPIRED, message = "The session is no longer cached; build the trees again."),
    )

    val buildTrees = path.path("trees").post bind ApiHttpHandler(
        summary = "Build trees",
        description = "Reconstructs a parse tree for every code state in one task's keystroke log (states that do " +
            "not parse get a tree derived from their neighbours where possible) and keeps them on the server. " +
            "Returns per-state statistics and a session id for fetching individual trees. With the query " +
            "parameter `progress`, a client-chosen id, `GET /trees/progress/{id}` reports how far the build has got.",
        auth = noAuth,
        // Long logs take a while; the default 30 s would cut real requests off.
        timeout = 4.minutes,
        errorCases = listOf(
            LSError(http = 400, detail = TreeErrors.INVALID_EDIT, message = "The edits do not describe a consistent sequence of code states."),
            LSError(http = 413, detail = TreeErrors.TOO_LARGE, message = "The log exceeds the server's configured limits."),
            LSError(http = 500, detail = TreeErrors.RECONSTRUCTION_FAILED, message = "Tree reconstruction failed for this log."),
            LSError(http = 503, detail = TreeErrors.BUILD_CANCELLED, message = "A concurrent build of the same log was cancelled; retry."),
        ),
        implementation = { input: BuildTreesRequest ->
            trees().open(input, request.queryParameters["progress"]).summary
        }
    )

    val buildProgress = path.path("trees").path("progress").arg<String>("progressId").get bind ApiHttpHandler(
        summary = "Get build progress",
        description = "How far the build started by `POST /trees?progress={progressId}` has got. Null when that " +
            "request has finished or hasn't reached the server yet.",
        auth = noAuth,
        implementation = { _: Unit ->
            trees().progress(route.arg1)
        }
    )

    val stateTree = path.path("trees").arg<String>("sessionId").path("states").arg<Int>("state").get bind ApiHttpHandler(
        summary = "Get state tree",
        description = "The tree of one code state, prepared for display (pruning, auto-collapse and sibling " +
            "combining as selected by the query parameters).",
        auth = noAuth,
        timeout = 2.minutes,
        errorCases = sessionErrors + LSError(http = 404, detail = TreeErrors.NO_SUCH_STATE, message = "No such state."),
        implementation = { options: DisplayOptions ->
            TreeService.validate(options)
            val session = trees().session(route.arg1)
            session.checkState(route.arg2)
            withContext(Dispatchers.Default) {
                session.display.stateTree(route.arg2, options, session.lists(options))
            }
        }
    )

    val nodeHistory = path.path("trees").arg<String>("sessionId").path("nodes").arg<Int>("nodeId").get bind ApiHttpHandler(
        summary = "Get node history",
        description = "A node with its first, previous, next and last instances across code states.",
        auth = noAuth,
        errorCases = sessionErrors + LSError(http = 404, detail = TreeErrors.NO_SUCH_NODE, message = "No such node."),
        implementation = { _: Unit ->
            val session = trees().session(route.arg1)
            session.display.history(session.node(route.arg2))
        }
    )

    val trackNode = path.path("trees").arg<String>("sessionId").path("nodes").arg<Int>("nodeId").path("at").arg<Int>("state").get bind ApiHttpHandler(
        summary = "Track node",
        description = "Follows a node through its temporal links to the given state. Null when the chain ends first.",
        auth = noAuth,
        errorCases = sessionErrors + LSError(http = 404, detail = TreeErrors.NO_SUCH_NODE, message = "No such node."),
        implementation = { _: Unit ->
            val session = trees().session(route.arg1)
            session.checkState(route.arg3)
            session.display.track(session.node(route.arg2), route.arg3)?.let { session.store.nodeInfo(it) }
        }
    )
}
