package keystrokeexplorer

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * One task's keystroke log: every edit event for a single subject / assignment / code-state section,
 * in order. Edit `i` produces code state `i`.
 */
@Serializable
data class BuildTreesRequest(
    val subjectId: String = "",
    val assignmentId: String = "",
    val codeStateSection: String = "",
    val edits: List<Edit>,
) {
    val key: String get() = "${subjectId}_${assignmentId}_${codeStateSection}"
}

/** A ProgSnap2 `File.Edit` / `X-FileInit` row, reduced to the columns tree building needs. */
@Serializable
data class Edit(
    /** ProgSnap2 `SourceLocation`. Missing locations (e.g. `X-FileInit`) mean the start of the file. */
    val location: Int = 0,
    /** ProgSnap2 `InsertText`. */
    val insertText: String = "",
    /** ProgSnap2 `DeleteText`. */
    val deleteText: String = "",
    /**
     * ProgSnap2 `X-Compilable`, if the dataset has it. When null, the server's Python 3 parser decides
     * whether the resulting code state is compilable.
     */
    val compilable: Boolean? = null,
)

/**
 * Result of building a task's trees. The trees themselves stay on the server (a long session has millions
 * of nodes); the client fetches the ones it shows with [sessionId].
 */
@Serializable
data class TreeSessionSummary(
    /** Identifies the built trees in later requests. Derived from the request, so rebuilding is idempotent. */
    val sessionId: String,
    /** `SubjectID_AssignmentID_CodeStateSection`. */
    val key: String,
    /** How many states have a parsed tree, a bridging tree, or no tree. */
    val coverage: Coverage,
    /** One entry per edit, in the same order as [BuildTreesRequest.edits]. */
    val states: List<StateSummary>,
)

/** State counts by kind of tree; they add up to the number of edits. */
@Serializable
data class Coverage(
    /** States whose code parsed. */
    val parsed: Int,
    /** States that don't parse but got a bridging tree from their neighbours. */
    val bridged: Int,
    /** States with no tree. */
    val noTree: Int,
)

@Serializable
data class StateSummary(
    /** The state's tree was derived from neighbouring states rather than parsed. */
    val derived: Boolean,
    /** Node count of the full tree; 0 for an empty file, null when the state has no tree. */
    val size: Int?,
    /** Depth of the full tree, likewise. */
    val height: Int?,
)

/** How far a running build has got. */
@Serializable
data class BuildProgressInfo(
    /** `queued`, `parsing`, `deriving` (bridging trees) or `storing`. */
    val stage: String,
    /** States finished in this stage, out of [total]; both are 0 for `queued` and `storing`. */
    val done: Int,
    val total: Int,
)

/** How to prepare a tree for display; mirrors the client's tree settings. */
@Serializable
data class DisplayOptions(
    /** Collapse single-child chains. */
    val pruned: Boolean = true,
    /** Mark subtrees that have not changed recently as collapsed. */
    val autoPrune: Boolean = true,
    /** How many earlier states auto-prune looks at. */
    val pruneBefore: Int = 5,
    /** How many later states auto-prune looks at. */
    val pruneAfter: Int = 20,
    /** Merge runs of collapsed siblings into one "..." node (requires [autoPrune]). */
    val autoCombine: Boolean = false,
)

@Serializable
data class StateTree(
    val tree: TreeNode,
    /** Ids in [tree] to expand when stepping backwards (auto-prune bookkeeping for the tree drawing). */
    val uncollapseLeft: List<Int>,
    /** Ids in [tree] to expand when stepping forwards. */
    val uncollapseRight: List<Int>,
)

/** A tree node's identity and temporal links, without its subtree. */
@Serializable
data class NodeInfo(
    val id: Int,
    /** The (last) code state this node belongs to. */
    val state: Int,
    val name: String,
    val startIndex: Int,
    val length: Int,
    val tparent: Int? = null,
    val dparent: Int? = null,
    val tchild: Int? = null,
    val dchild: Int? = null,
)

/** A node and where it sits in its history across code states. */
@Serializable
data class NodeHistory(
    val node: NodeInfo,
    /** Earliest ancestor reachable through temporal parents. */
    val first: NodeInfo,
    /** Latest descendant reachable through temporal children. */
    val last: NodeInfo,
    val previous: NodeInfo? = null,
    val next: NodeInfo? = null,
)

/**
 * A node of a (possibly derived) parse tree.
 *
 * Optional flags are omitted entirely when unset rather than sent as `false`/`null`, because the
 * client tests for their presence (`Object.hasOwn`), matching the format of the previous server.
 */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class TreeNode(
    val id: Int,
    /** Grammar rule context name (e.g. `Expr_stmtContext`), `Terminal`, `UNCOMPILABLE` or `EMPTY`. */
    val name: String,
    val startIndex: Int,
    val length: Int,
    /** Source text; only set for `Terminal` nodes. Always present so clients can rely on the key. */
    val text: String?,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val tparent: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val dparent: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val tchild: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val dchild: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val newTransient: Boolean? = null,
    @SerialName("transient") @EncodeDefault(EncodeDefault.Mode.NEVER) val isTransient: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val newChanged: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val changed: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val derived: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val newChildrenChanged: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val childrenChanged: Boolean? = null,
    val children: List<TreeNode> = emptyList(),
    // Display-only flags, set by auto-prune / auto-combine (see TreeDisplay).
    @EncodeDefault(EncodeDefault.Mode.NEVER) val collapse: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val newLCollapse: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val newRCollapse: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val combSiblings: Boolean? = null,
)

/** Operational limits, configurable per deployment in `settings.json` under `"limits"`. */
@Serializable
data class BuildLimits(
    /** Maximum number of edits accepted in one request. */
    val maxEdits: Int = 200_000,
    /** Maximum length, in characters, any intermediate code state may reach. */
    val maxCodeLength: Int = 500_000,
    /** How many tree builds may run at once; extra requests wait. 0 means one per CPU core. */
    val maxConcurrentBuilds: Int = 0,
    /** Built tasks kept in memory for the client to browse. The least recently used is dropped first. */
    val maxCachedSessions: Int = 8,
    /** Approximate memory budget for cached sessions, in MiB. */
    val maxCacheMegabytes: Int = 1024,
)
