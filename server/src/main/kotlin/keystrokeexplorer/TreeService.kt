package keystrokeexplorer

import com.lightningkite.lightningserver.BadRequestException
import com.lightningkite.lightningserver.HttpStatusException
import com.lightningkite.lightningserver.NotFoundException
import com.lightningkite.lightningserver.http.HttpStatus
import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.serialization.json.Json
import parser.BuildProgress
import parser.KeystrokeEdit
import parser.ParseSession
import parser.Reconstruction
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

private val logger = KotlinLogging.logger {}

/** Error slugs this module can return, for clients and the generated API docs. */
object TreeErrors {
    const val INVALID_EDIT = "invalid-edit"
    const val TOO_LARGE = "too-large"
    const val RECONSTRUCTION_FAILED = "reconstruction-failed"
    const val SESSION_EXPIRED = "session-expired"
    const val NO_SUCH_STATE = "no-such-state"
    const val NO_SUCH_NODE = "no-such-node"
    const val BUILD_CANCELLED = "build-cancelled"
}

/** One built task: its trees, plus derived data computed on first use. */
class TreeSession(val id: String, val store: TreeStore) {
    val display = TreeDisplay(store)
    val summary: TreeSessionSummary by lazy {
        TreeSessionSummary(id, store.key, store.coverage, display.summary())
    }
    private val lists = ConcurrentHashMap<DisplayOptions, TreeDisplay.UncollapseLists>()

    /** Auto-prune bookkeeping depends only on the auto-prune settings, so cache per setting combination. */
    fun lists(o: DisplayOptions): TreeDisplay.UncollapseLists =
        lists.computeIfAbsent(o.copy(pruned = true, autoCombine = false)) { display.uncollapseLists(it) }

    fun checkState(state: Int) {
        if (state !in 0 until store.stateCount) {
            throw NotFoundException(detail = TreeErrors.NO_SUCH_STATE, message = "State $state is outside 0..${store.stateCount - 1}.")
        }
    }

    fun node(id: Int): Int = store.nodeById(id).also {
        if (it < 0) throw NotFoundException(detail = TreeErrors.NO_SUCH_NODE, message = "No node with id $id in this session.")
    }
}

/**
 * Builds trees for a task (the Java reconstruction, isolated from concurrent requests) and keeps recent
 * results in memory so the client can browse them one state at a time.
 */
class TreeService(private val limits: BuildLimits) {
    private val permits = Semaphore(
        limits.maxConcurrentBuilds.takeIf { it > 0 } ?: Runtime.getRuntime().availableProcessors()
    )
    private val cacheLock = Mutex()
    private val cache = LinkedHashMap<String, Deferred<TreeSession>>(16, 0.75f, true)
    /** Builds in progress, by session id. */
    private val building = ConcurrentHashMap<String, BuildProgress>()
    /** The session id each client-chosen progress id is waiting for, while its request runs. */
    private val watching = ConcurrentHashMap<String, String>()

    /**
     * Builds (or reuses) the trees for [request]. Identical requests share one session.
     *
     * While this runs, [progress] returns how far the build has got under [progressId], if one is given.
     */
    suspend fun open(request: BuildTreesRequest, progressId: String? = null): TreeSession {
        validate(request, limits)
        val id = sessionId(request)
        if (progressId != null) watching[progressId] = id
        try {
            val (deferred, owner) = cacheLock.withLock {
                cache[id]?.let { return@withLock it to false }
                val created = CompletableDeferred<TreeSession>()
                cache[id] = created
                created to true
            }
            if (owner) {
                val progress = BuildProgress()
                building[id] = progress
                try {
                    (deferred as CompletableDeferred).complete(build(id, request, progress))
                    cacheLock.withLock { evict() }
                } catch (e: Throwable) {
                    cacheLock.withLock { cache.remove(id) }
                    (deferred as CompletableDeferred).completeExceptionally(
                        if (e is CancellationException) HttpStatusException(
                            status = HttpStatus.ServiceUnavailable,
                            detail = TreeErrors.BUILD_CANCELLED,
                            message = "Another request building these trees was cancelled; retry.",
                        ) else e
                    )
                    throw e
                } finally {
                    building.remove(id)
                }
            }
            return deferred.await()
        } finally {
            if (progressId != null) watching.remove(progressId)
        }
    }

    /** How far the build watched under [progressId] has got; null once it has finished, or if there's no such build. */
    fun progress(progressId: String): BuildProgressInfo? =
        watching[progressId]?.let { building[it] }?.let { BuildProgressInfo(it.stage, it.done, it.total) }

    /** A previously built session. Sessions expire when the cache needs room; the client then rebuilds. */
    suspend fun session(id: String): TreeSession {
        val deferred = cacheLock.withLock { cache[id] }
            ?: throw NotFoundException(
                detail = TreeErrors.SESSION_EXPIRED,
                message = "These trees are no longer cached on the server; build them again.",
            )
        return deferred.await()
    }

    private suspend fun build(id: String, request: BuildTreesRequest, progress: BuildProgress): TreeSession {
        val edits = request.edits.map {
            // A missing X-Compilable value means "let the parser decide": Reconstruction attempts a parse
            // and falls back to UNCOMPILABLE when it fails.
            KeystrokeEdit(it.location, it.insertText, it.deleteText, it.compilable ?: true)
        }
        return permits.withPermit {
            // The reconstruction is CPU-bound, blocking Java code. runInterruptible interrupts the worker
            // thread if the request is cancelled (timeout, client disconnect), and Reconstruction checks for
            // that between code states.
            runInterruptible(Dispatchers.Default) {
                ParseSession.run {
                    val t0 = System.nanoTime()
                    val reconstruction = try {
                        Reconstruction(request.key, edits, progress)
                    } catch (e: ParseSession.CancelledException) {
                        throw e
                    } catch (e: Exception) {
                        logger.error(e) { "Reconstruction failed for ${request.key}" }
                        throw HttpStatusException(
                            status = HttpStatus.InternalServerError,
                            detail = TreeErrors.RECONSTRUCTION_FAILED,
                            message = "Could not reconstruct trees for ${request.key}: ${e.message ?: e::class.simpleName}",
                        )
                    }
                    val t1 = System.nanoTime()
                    progress.start("storing", 0)
                    val coverage = Coverage(reconstruction.parsedStates, reconstruction.bridgedStates, reconstruction.statesWithoutTree)
                    val store = TreeStore.from(request.key, coverage, reconstruction.derivedTrees)
                    val t2 = System.nanoTime()
                    val session = TreeSession(id, store).also { it.summary }
                    val t3 = System.nanoTime()
                    logger.info {
                        "Built ${request.key}: ${store.stateCount} states, ${store.nodeCount} nodes (~${store.approxBytes / 1_048_576} MiB); " +
                            "reconstruction ${(t1 - t0) / 1_000_000} ms, store ${(t2 - t1) / 1_000_000} ms, summary ${(t3 - t2) / 1_000_000} ms"
                    }
                    session
                }
            }
        }
    }

    /** Drops least recently used sessions beyond the count and memory limits. Call with [cacheLock] held. */
    @OptIn(ExperimentalCoroutinesApi::class)
    private fun evict() {
        val budget = limits.maxCacheMegabytes.toLong() * 1024 * 1024
        fun built() = cache.values.filter { it.isCompleted }.mapNotNull { runCatching { it.getCompleted() }.getOrNull() }
        var live = built()
        val oldestFirst = cache.entries.iterator()
        // Always keep the newest session, even if it alone exceeds the budget.
        while (live.size > 1 && (live.size > limits.maxCachedSessions || live.sumOf { it.store.approxBytes } > budget) && oldestFirst.hasNext()) {
            val entry = oldestFirst.next()
            if (!entry.value.isCompleted) continue
            logger.info { "Evicting cached session ${entry.key}" }
            oldestFirst.remove()
            live = built()
        }
    }

    companion object {
        private val canonical = Json { encodeDefaults = true }

        fun sessionId(request: BuildTreesRequest): String =
            MessageDigest.getInstance("SHA-256")
                .digest(canonical.encodeToString(BuildTreesRequest.serializer(), request).toByteArray())
                .take(16).joinToString("") { "%02x".format(it) }

        /**
         * Replays the edit lengths (without building strings) to reject logs that would otherwise fail deep
         * inside the reconstruction with an index error, and to cap memory use.
         */
        fun validate(request: BuildTreesRequest, limits: BuildLimits) {
            if (request.edits.isEmpty()) {
                throw BadRequestException(detail = TreeErrors.INVALID_EDIT, message = "No edits were provided.")
            }
            if (request.edits.size > limits.maxEdits) {
                throw HttpStatusException(
                    status = HttpStatus.PayloadTooLarge,
                    detail = TreeErrors.TOO_LARGE,
                    message = "${request.edits.size} edits exceeds the limit of ${limits.maxEdits}.",
                )
            }
            var length = 0L
            request.edits.forEachIndexed { index, edit ->
                if (edit.location < 0 || edit.location > length || edit.location + edit.deleteText.length > length) {
                    throw BadRequestException(
                        detail = TreeErrors.INVALID_EDIT,
                        message = "Edit $index (location ${edit.location}, deleting ${edit.deleteText.length} " +
                            "characters) falls outside the code, which is $length characters long at that point. " +
                            "Check that the edits belong to a single task and are in order.",
                    )
                }
                length += edit.insertText.length - edit.deleteText.length
                if (length > limits.maxCodeLength) {
                    throw HttpStatusException(
                        status = HttpStatus.PayloadTooLarge,
                        detail = TreeErrors.TOO_LARGE,
                        message = "The code grows past ${limits.maxCodeLength} characters at edit $index.",
                    )
                }
            }
        }

        fun validate(o: DisplayOptions) {
            if (o.pruneBefore !in 0..10_000 || o.pruneAfter !in 0..10_000) {
                throw BadRequestException(detail = "invalid-options", message = "pruneBefore and pruneAfter must be between 0 and 10000.")
            }
        }
    }
}
