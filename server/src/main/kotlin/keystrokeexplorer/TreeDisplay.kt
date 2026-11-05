package keystrokeexplorer

/**
 * Tree post-processing that used to run in the browser over every state's tree at once (Data.tsx
 * `pruneTrees`, Tree.tsx `findCollapsible` / `findCombineSiblings` and the node-history walks). It is a
 * line-for-line port, quirks included, so the drawing behaves exactly as before; see the JS references
 * in the comments. Only one state's tree is ever materialized at a time.
 */
class TreeDisplay(private val store: TreeStore) {

    /** A mutable per-display copy of a node (the JS code deep-copied each tree before mutating it). */
    class DNode(val node: Int, var children: MutableList<DNode>) {
        var collapse = false
        var newLCollapse = false
        var newRCollapse = false

        /** Set on the synthetic "..." node created by sibling combining. */
        var combined: Combined? = null
    }

    class Combined(val startIndex: Int, val length: Int)

    /** Ids collected by auto-prune across all states, for the drawing's expand-on-step-back logic. */
    class UncollapseLists(val left: Set<Int>, val right: Set<Int>)

    fun copy(state: Int): DNode = copyOf(store.root(state))

    private fun copyOf(node: Int): DNode =
        DNode(node, MutableList(store.childCount(node)) { copyOf(store.child(node, it)) })

    // ---------------------------------------------------------------------------------------------
    // Data.tsx pruneTrees / pruneRecursive: replace single-child chains by the child, unless the
    // intermediate node's children changed.
    // ---------------------------------------------------------------------------------------------
    fun prune(node: DNode) {
        if (node.children.isEmpty()) return
        for (child in node.children) prune(child)
        for (i in node.children.indices) {
            val child = node.children[i]
            if (child.children.size == 1 &&
                !store.has(child.node, TreeStore.CHILDREN_CHANGED) &&
                !store.has(child.node, TreeStore.NEW_CHILDREN_CHANGED)
            ) {
                node.children[i] = child.children[0]
            }
        }
    }

    // ---------------------------------------------------------------------------------------------
    // utils/Node.ts getSize / getHeight
    // ---------------------------------------------------------------------------------------------
    fun size(root: DNode): Int? = when (store.name(root.node)) {
        "EMPTY" -> 0
        "UNCOMPILABLE" -> null
        else -> countNodes(root)
    }

    fun height(root: DNode): Int? = when (store.name(root.node)) {
        "EMPTY" -> 0
        "UNCOMPILABLE" -> null
        else -> depth(root)
    }

    private fun countNodes(n: DNode): Int = 1 + n.children.sumOf { countNodes(it) }
    private fun depth(n: DNode): Int = 1 + (n.children.maxOfOrNull { depth(it) } ?: 0)

    // ---------------------------------------------------------------------------------------------
    // Tree.tsx findCollapsible. `count` is the state; ancestors/descendants are looked up by id as in
    // tid2Node. Returns nothing; marks flags on the DNodes and adds ids to the lists.
    // ---------------------------------------------------------------------------------------------
    fun findCollapsible(node: DNode, count: Int, o: DisplayOptions, left: MutableSet<Int>?, right: MutableSet<Int>?) {
        if (node.children.isEmpty()) return
        val n = node.node
        var changes = false
        var newBefore = false
        var newAfter = false

        // `nodeAncestor` starts as the pruned copy itself, then follows tid2Node entries.
        var anc: Int = n
        var nodeState = count
        while (!changes && (hasParent(anc)) && count - nodeState < o.pruneBefore) {
            anc = store.nodeById(store.dparent(anc) ?: store.tparent(anc))
            if (anc < 0) break
            if (store.length(anc) != store.length(n)) changes = true
            nodeState = store.stateOfId(store.id(anc))
        }
        if (!changes && anc >= 0 && hasParent(anc) && count - nodeState >= o.pruneBefore) {
            val newAnc = store.nodeById(store.dparent(anc) ?: store.tparent(anc))
            if (newAnc >= 0 && store.length(newAnc) != store.length(n)) newBefore = true
        } else if (!changes && anc >= 0 && !hasParent(anc)) {
            if (count - nodeState >= o.pruneBefore) newBefore = true else changes = true
        }

        var child: Int = n
        nodeState = count
        while (!changes && child >= 0 && hasChild(child) && nodeState - count < o.pruneAfter) {
            val lastId = store.id(child)
            child = store.nodeById(store.dchild(child) ?: store.tchild(child))
            if (child < 0 || store.id(child) == lastId) break
            if (store.length(child) != store.length(n)) changes = true
            nodeState = store.stateOfId(store.id(child))
        }
        if (!changes && child >= 0 && hasChild(child) && nodeState - count >= o.pruneAfter) {
            child = store.nodeById(store.dchild(child) ?: store.tchild(child))
            if (child >= 0 && store.length(child) != store.length(n)) newAfter = true
        }

        val newL = newBefore && !changes
        val newR = newAfter && !changes
        val parentId = store.dparent(n) ?: store.tparent(n)
        if (newL) {
            node.newLCollapse = true
            if (parentId != null) left?.add(parentId)
        } else if (newR) {
            node.newRCollapse = true
            if (parentId != null) right?.add(parentId)
        } else if (!changes && store.name(n) != "RootContext") {
            node.collapse = true
        }
        for (c in node.children) findCollapsible(c, count, o, left, right)
    }

    private fun hasParent(node: Int) = store.tparent(node) != null || store.dparent(node) != null
    private fun hasChild(node: Int) = store.tchild(node) != null || store.dchild(node) != null

    // ---------------------------------------------------------------------------------------------
    // Tree.tsx findCombineSiblings. The JS iterates `for (child of node.children)` while splicing the
    // same array, which skips the elements that slide into already-visited positions; an index loop over
    // the mutable list reproduces that exactly.
    // ---------------------------------------------------------------------------------------------
    fun combineSiblings(node: DNode) {
        var combineList = ArrayList<DNode>()
        var count = 0
        var i = 0
        while (i < node.children.size) {
            val child = node.children[i]
            if (child.collapse && !child.newLCollapse && !child.newRCollapse) {
                combineList.add(child)
            } else {
                if (combineList.size > 1) splice(node, count - combineList.size, combineList)
                combineList = ArrayList()
            }
            count++
            i++
        }
        if (combineList.size > 1) splice(node, count - combineList.size, combineList)
        for (c in node.children) if (c.combined == null) combineSiblings(c)
    }

    private fun splice(node: DNode, insertAt: Int, list: List<DNode>) {
        val first = list.first()
        val last = list.last()
        val start = startOf(first)
        val combined = DNode(-1, list.toMutableList()).apply {
            collapse = true
            this.combined = Combined(start, startOf(last) + lengthOf(last) - start)
        }
        // JS splice: a negative start counts from the end.
        val at = if (insertAt < 0) maxOf(0, node.children.size + insertAt) else minOf(insertAt, node.children.size)
        val end = minOf(node.children.size, at + list.size)
        repeat(end - at) { node.children.removeAt(at) }
        node.children.add(at, combined)
    }

    private fun startOf(n: DNode) = n.combined?.startIndex ?: store.start(n.node)
    private fun lengthOf(n: DNode) = n.combined?.length ?: store.length(n.node)

    fun toTreeNode(n: DNode): TreeNode {
        val children = n.children.map { toTreeNode(it) }
        n.combined?.let {
            return TreeNode(
                id = 0, name = "...", startIndex = it.startIndex, length = it.length, text = null,
                children = children, collapse = true, combSiblings = true,
            )
        }
        return store.toTreeNode(n.node, children).copy(
            collapse = true.takeIf { n.collapse },
            newLCollapse = true.takeIf { n.newLCollapse },
            newRCollapse = true.takeIf { n.newRCollapse },
        )
    }

    /** Ids of every node in a display tree (for filtering the uncollapse lists). */
    fun ids(n: DNode, into: MutableSet<Int> = HashSet()): MutableSet<Int> {
        into += if (n.combined != null) 0 else store.id(n.node)
        for (c in n.children) ids(c, into)
        return into
    }

    // ---------------------------------------------------------------------------------------------
    // Node history (Tree.tsx selectNewNode, gotoPreviousTid / gotoNextTid, and the playback effect).
    // ---------------------------------------------------------------------------------------------

    /** Earliest instance: prefer tparent, then dparent; stop at a missing link or a self-loop. */
    fun first(start: Int): Int {
        var curr = start
        var last = curr
        while (store.tparent(curr) != null || store.dparent(curr) != null) {
            val t = store.nodeById(store.tparent(curr))
            val d = store.nodeById(store.dparent(curr))
            if (store.tparent(curr) != null && t >= 0) curr = t
            else if (store.dparent(curr) != null && d >= 0) curr = d
            if (store.id(curr) == store.id(last)) break
            last = curr
        }
        return curr
    }

    /** Latest instance: prefer tchild, then dchild. */
    fun last(start: Int): Int {
        var curr = start
        var last = curr
        while (store.tchild(curr) != null || store.dchild(curr) != null) {
            val t = store.nodeById(store.tchild(curr))
            val d = store.nodeById(store.dchild(curr))
            if (store.tchild(curr) != null && t >= 0) curr = t
            else if (store.dchild(curr) != null && d >= 0) curr = d
            if (store.id(curr) == store.id(last)) break
            last = curr
        }
        return curr
    }

    /** Previous instance: prefer dparent, then tparent (note: the opposite preference to [first]). */
    fun previous(node: Int): Int? {
        store.nodeById(store.dparent(node)).let { if (store.dparent(node) != null && it >= 0) return it }
        store.nodeById(store.tparent(node)).let { if (store.tparent(node) != null && it >= 0) return it }
        return null
    }

    fun next(node: Int): Int? {
        store.nodeById(store.dchild(node)).let { if (store.dchild(node) != null && it >= 0) return it }
        store.nodeById(store.tchild(node)).let { if (store.tchild(node) != null && it >= 0) return it }
        return null
    }

    /**
     * Follows a selected node to [target]'s tree as playback moves. Returns the node in that state, or
     * null if the chain stops first (the JS then kept the old selection).
     */
    fun track(start: Int, target: Int): Int? {
        var node = start
        var state = store.stateOfId(store.id(start))
        while (state != target) {
            if (state < target) {
                if (store.dchild(start) == null && store.tchild(start) == null) break
                val childId = store.dchild(node) ?: store.tchild(node) ?: break
                if (childId == store.id(node)) break
                node = store.nodeById(childId)
                if (node < 0) break
                state = store.stateOfId(childId)
            } else {
                if (store.dparent(start) == null && store.tparent(start) == null) break
                val parentId = store.dparent(node) ?: store.tparent(node) ?: break
                if (parentId == store.id(node)) break
                node = store.nodeById(parentId)
                if (node < 0) break
                state = store.stateOfId(parentId)
            }
        }
        return if (state == target && node >= 0) node else null
    }

    // ---------------------------------------------------------------------------------------------
    // Assembled operations
    // ---------------------------------------------------------------------------------------------

    fun summary(): List<StateSummary> = (0 until store.stateCount).map { state ->
        val full = copy(state)
        val pruned = copy(state).also { prune(it) }
        StateSummary(
            derived = store.has(store.root(state), TreeStore.DERIVED),
            size = size(full),
            height = height(full),
            prunedSize = size(pruned),
            prunedHeight = height(pruned),
        )
    }

    /** Runs auto-prune over every state's pruned tree (as the client did on load) to collect the lists. */
    fun uncollapseLists(o: DisplayOptions): UncollapseLists {
        val left = HashSet<Int>()
        val right = HashSet<Int>()
        if (o.autoPrune) {
            for (state in 0 until store.stateCount) {
                findCollapsible(copy(state).also { prune(it) }, state, o, left, right)
            }
        }
        return UncollapseLists(left, right)
    }

    fun stateTree(state: Int, o: DisplayOptions, lists: UncollapseLists): StateTree {
        val tree = copy(state)
        if (o.pruned) {
            prune(tree)
            // Auto-prune flags were only ever computed on the pruned trees.
            if (o.autoPrune) {
                findCollapsible(tree, state, o, null, null)
                if (o.autoCombine) combineSiblings(tree)
            }
        }
        val present = ids(tree)
        return StateTree(
            tree = toTreeNode(tree),
            uncollapseLeft = lists.left.filter { it in present }.sorted(),
            uncollapseRight = lists.right.filter { it in present }.sorted(),
        )
    }

    fun history(node: Int): NodeHistory = NodeHistory(
        node = store.nodeInfo(node),
        first = store.nodeInfo(first(node)),
        last = store.nodeInfo(last(node)),
        previous = previous(node)?.let { store.nodeInfo(it) },
        next = next(node)?.let { store.nodeInfo(it) },
    )
}
