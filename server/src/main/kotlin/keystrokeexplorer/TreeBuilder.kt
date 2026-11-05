package keystrokeexplorer

import com.lightningkite.lightningserver.BadRequestException
import com.lightningkite.lightningserver.HttpStatusException
import com.lightningkite.lightningserver.http.HttpStatus
import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import parser.KeystrokeEdit
import parser.Node
import parser.ParseSession
import parser.Reconstruction

private val logger = KotlinLogging.logger {}

/** Error slugs this module can return, for clients and the generated API docs. */
object TreeErrors {
    const val INVALID_EDIT = "invalid-edit"
    const val TOO_LARGE = "too-large"
    const val RECONSTRUCTION_FAILED = "reconstruction-failed"
}

/**
 * Runs the Java reconstruction for one task, isolated from concurrent requests, and converts the
 * result to the wire format.
 */
class TreeBuilder(private val limits: BuildLimits) {
    private val permits = Semaphore(
        limits.maxConcurrentBuilds.takeIf { it > 0 } ?: Runtime.getRuntime().availableProcessors()
    )

    suspend fun build(request: BuildTreesRequest): BuildTreesResponse {
        validate(request, limits)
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
                    val reconstruction = try {
                        Reconstruction(request.key, edits)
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
                    BuildTreesResponse(
                        key = request.key,
                        successRate = reconstruction.successRate,
                        trees = reconstruction.derivedTrees.map { it.toTreeNode() },
                    )
                }
            }
        }
    }

    companion object {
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
    }
}

/** Mirrors the JSON the previous Spring server streamed with Jackson, field for field. */
internal fun Node.toTreeNode(): TreeNode = TreeNode(
    id = id,
    name = label,
    startIndex = startIndex,
    length = length,
    text = text,
    tparent = tparent?.id,
    dparent = dparent?.id,
    tchild = tchild?.id,
    dchild = dchild?.id,
    newTransient = true.takeIf { newTransient },
    isTransient = true.takeIf { !newTransient && (isTransient || interiorTransient) },
    newChanged = true.takeIf { newChanged },
    changed = true.takeIf { !newChanged && changed },
    derived = true.takeIf { derived },
    newChildrenChanged = true.takeIf { newChildrenChanged },
    childrenChanged = true.takeIf { !newChildrenChanged && childrenChanged },
    children = children.map { it.toTreeNode() },
)
