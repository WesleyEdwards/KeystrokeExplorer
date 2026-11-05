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

@Serializable
data class BuildTreesResponse(
    /** `SubjectID_AssignmentID_CodeStateSection`. */
    val key: String,
    /** Percentage (0–100) of code states for which a tree could be produced. */
    val successRate: Double,
    /** One tree per edit, in the same order as [BuildTreesRequest.edits]. */
    val trees: List<TreeNode>,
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
)
