package keystrokeexplorer

/** Every state's full tree for a request, as the server stores it. */
class FullTrees(val key: String, val successRate: Double, val trees: List<TreeNode>)

suspend fun fullTrees(request: BuildTreesRequest): FullTrees {
    val store = TreeService(BuildLimits()).open(request).store
    return FullTrees(store.key, store.successRate, (0 until store.stateCount).map { store.fullTree(it) })
}
