package keystrokeexplorer

import parser.Node
import java.util.IdentityHashMap

/**
 * Every code state's tree for one task, flattened into primitive arrays.
 *
 * A long session has millions of nodes; as Java [Node] objects (or JSON) that is hundreds of megabytes,
 * so after reconstruction the trees are copied here and the object graph is dropped. Nodes are addressed
 * by *index*; a Java node shared between several states (e.g. the UNCOMPILABLE sentinel) is stored once.
 *
 * [nodeById] reproduces the client's former `tid2Node` map exactly: states are walked in order, each tree
 * post-order, and the last occurrence of an id wins (including which state it is attributed to).
 */
class TreeStore private constructor(
    val key: String,
    val successRate: Double,
    private val roots: IntArray,
    private val ids: IntArray,
    private val nameIndex: IntArray,
    private val names: Array<String>,
    private val textIndex: IntArray,
    private val texts: Array<String>,
    private val starts: IntArray,
    private val lengths: IntArray,
    private val flags: ShortArray,
    private val tparents: IntArray,
    private val dparents: IntArray,
    private val tchilds: IntArray,
    private val dchilds: IntArray,
    private val childStart: IntArray,
    private val childCount: IntArray,
    private val childList: IntArray,
    private val tidIndex: IntArray,
    private val tidState: IntArray,
) {
    val stateCount: Int get() = roots.size
    val nodeCount: Int get() = ids.size

    /** Rough heap footprint, for the session cache's memory budget. */
    val approxBytes: Long =
        ids.size * (4L * 11 + 2) + childList.size * 4L + tidIndex.size * 8L + texts.sumOf { 40L + 2L * it.length }

    fun root(state: Int): Int = roots[state]
    fun id(node: Int): Int = ids[node]
    fun name(node: Int): String = names[nameIndex[node]]
    fun text(node: Int): String? = textIndex[node].let { if (it < 0) null else texts[it] }
    fun start(node: Int): Int = starts[node]
    fun length(node: Int): Int = lengths[node]
    fun has(node: Int, flag: Int): Boolean = flags[node].toInt() and flag != 0
    fun tparent(node: Int): Int? = tparents[node].orNull()
    fun dparent(node: Int): Int? = dparents[node].orNull()
    fun tchild(node: Int): Int? = tchilds[node].orNull()
    fun dchild(node: Int): Int? = dchilds[node].orNull()
    fun childCount(node: Int): Int = childCount[node]
    fun child(node: Int, i: Int): Int = childList[childStart[node] + i]

    /** Node index for a node id, following the client's `tid2Node` semantics; -1 if unknown. */
    fun nodeById(id: Int?): Int = if (id == null || id < 0 || id >= tidIndex.size) -1 else tidIndex[id]

    /** The state attributed to a node id (the last state it occurs in). */
    fun stateOfId(id: Int): Int = tidState[id]

    fun nodeInfo(node: Int): NodeInfo = NodeInfo(
        id = ids[node],
        state = tidState[ids[node]],
        name = name(node),
        startIndex = starts[node],
        length = lengths[node],
        tparent = tparent(node),
        dparent = dparent(node),
        tchild = tchild(node),
        dchild = dchild(node),
    )

    /** The complete tree of [state], in the wire format. */
    fun fullTree(state: Int): TreeNode = toTreeNode(roots[state])

    fun toTreeNode(node: Int, children: List<TreeNode> = (0 until childCount[node]).map { toTreeNode(child(node, it)) }) =
        TreeNode(
            id = ids[node],
            name = name(node),
            startIndex = starts[node],
            length = lengths[node],
            text = text(node),
            tparent = tparent(node),
            dparent = dparent(node),
            tchild = tchild(node),
            dchild = dchild(node),
            newTransient = true.takeIf { has(node, NEW_TRANSIENT) },
            isTransient = true.takeIf { has(node, TRANSIENT) },
            newChanged = true.takeIf { has(node, NEW_CHANGED) },
            changed = true.takeIf { has(node, CHANGED) },
            derived = true.takeIf { has(node, DERIVED) },
            newChildrenChanged = true.takeIf { has(node, NEW_CHILDREN_CHANGED) },
            childrenChanged = true.takeIf { has(node, CHILDREN_CHANGED) },
            children = children,
        )

    companion object {
        // Flags as they appear on the wire (see the previous server's JSON): at most one of each pair is set.
        const val NEW_TRANSIENT = 1
        const val TRANSIENT = 2
        const val NEW_CHANGED = 4
        const val CHANGED = 8
        const val DERIVED = 16
        const val NEW_CHILDREN_CHANGED = 32
        const val CHILDREN_CHANGED = 64

        private fun Int.orNull(): Int? = if (this < 0) null else this

        /** Copies [trees] (one per state) out of the reconstruction's object graph. */
        fun from(key: String, successRate: Double, trees: List<Node>): TreeStore {
            // Assign an index to every distinct node, parents before children.
            val index = IdentityHashMap<Node, Int>()
            val nodes = ArrayList<Node>()
            val stack = ArrayDeque<Node>()
            for (root in trees) {
                if (root in index) continue
                stack.addLast(root)
                while (stack.isNotEmpty()) {
                    val n = stack.removeLast()
                    if (n in index) continue
                    index[n] = nodes.size
                    nodes += n
                    for (i in n.children.indices.reversed()) stack.addLast(n.children[i])
                }
            }

            val count = nodes.size
            val ids = IntArray(count)
            val nameIndex = IntArray(count)
            val textIndex = IntArray(count)
            val starts = IntArray(count)
            val lengths = IntArray(count)
            val flags = ShortArray(count)
            val tparents = IntArray(count)
            val dparents = IntArray(count)
            val tchilds = IntArray(count)
            val dchilds = IntArray(count)
            val childStart = IntArray(count)
            val childCount = IntArray(count)
            val childList = IntArray(nodes.sumOf { it.children.size })
            val nameIds = HashMap<String, Int>()
            val textIds = HashMap<String, Int>()
            var next = 0
            var maxId = 0
            nodes.forEachIndexed { i, n ->
                ids[i] = n.id
                maxId = maxOf(maxId, n.id)
                nameIndex[i] = nameIds.getOrPut(n.label) { nameIds.size }
                textIndex[i] = n.text?.let { textIds.getOrPut(it) { textIds.size } } ?: -1
                starts[i] = n.startIndex
                lengths[i] = n.length
                tparents[i] = n.tparent?.id ?: -1
                dparents[i] = n.dparent?.id ?: -1
                tchilds[i] = n.tchild?.id ?: -1
                dchilds[i] = n.dchild?.id ?: -1
                // Same resolution of paired flags as the previous server's JSON writer.
                var f = 0
                if (n.newTransient) f = f or NEW_TRANSIENT else if (n.isTransient || n.interiorTransient) f = f or TRANSIENT
                if (n.newChanged) f = f or NEW_CHANGED else if (n.changed) f = f or CHANGED
                if (n.derived) f = f or DERIVED
                if (n.newChildrenChanged) f = f or NEW_CHILDREN_CHANGED else if (n.childrenChanged) f = f or CHILDREN_CHANGED
                flags[i] = f.toShort()
                childStart[i] = next
                childCount[i] = n.children.size
                for (c in n.children) childList[next++] = index.getValue(c)
            }

            // tid2Node: states in order, each tree post-order (children before the node), last write wins.
            val tidIndex = IntArray(maxId + 1) { -1 }
            val tidState = IntArray(maxId + 1) { -1 }
            val roots = IntArray(trees.size) { index.getValue(trees[it]) }
            val walk = ArrayDeque<Long>() // node index << 1 | (children already pushed)
            roots.forEachIndexed { state, root ->
                walk.addLast(root.toLong() shl 1)
                while (walk.isNotEmpty()) {
                    val top = walk.removeLast()
                    val node = (top shr 1).toInt()
                    if (top and 1L == 0L) {
                        walk.addLast(top or 1L)
                        for (c in childCount[node] - 1 downTo 0) walk.addLast(childList[childStart[node] + c].toLong() shl 1)
                    } else {
                        tidIndex[ids[node]] = node
                        tidState[ids[node]] = state
                    }
                }
            }

            fun Map<String, Int>.toArray() = Array(size) { "" }.also { arr -> forEach { (k, v) -> arr[v] = k } }
            return TreeStore(
                key, successRate, roots, ids, nameIndex, nameIds.toArray(), textIndex, textIds.toArray(), starts, lengths,
                flags, tparents, dparents, tchilds, dchilds, childStart, childCount, childList, tidIndex, tidState,
            )
        }
    }
}
