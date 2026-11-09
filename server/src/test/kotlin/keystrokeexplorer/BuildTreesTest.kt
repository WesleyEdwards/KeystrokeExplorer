package keystrokeexplorer

import com.lightningkite.lightningserver.HttpStatusException
import com.lightningkite.lightningserver.runtime.test.testBlocking
import com.lightningkite.lightningserver.typed.test
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Simulates a student typing [code] one character at a time. */
fun typed(code: String, compilable: ((String) -> Boolean?)? = null): BuildTreesRequest {
    val edits = code.indices.map { i ->
        Edit(location = i, insertText = code[i].toString(), compilable = compilable?.invoke(code.substring(0, i + 1)))
    }
    return BuildTreesRequest("Student1", "Assign1", "task1.py", edits)
}

private val program = """
    |def greet(name):
    |    message = f"Hello, {name}!"
    |    print(message)
    |
    |greet("world")
    |""".trimMargin()

class BuildTreesTest {
    @Test
    fun buildReturnsASummaryPerEdit() = Server.testBlocking(settings = {}) {
        val request = typed(program)
        val summary = Server.buildTrees.test(null, request)
        assertEquals("Student1_Assign1_task1.py", summary.key)
        assertEquals(request.edits.size, summary.states.size)
        // The finished program is valid Python 3 (f-string, print function), so the last state parses.
        assertTrue(summary.states.last().size!! > 0)
        assertEquals(false, summary.states.last().derived)
        val (parsed, bridged, noTree) = summary.coverage
        assertEquals(request.edits.size, parsed + bridged + noTree)
        assertTrue(parsed > 0)
    }

    @Test
    fun identicalRequestsShareASession() = Server.testBlocking(settings = {}) {
        val a = Server.buildTrees.test(null, typed(program))
        val b = Server.buildTrees.test(null, typed(program))
        assertEquals(a.sessionId, b.sessionId)
        assertNotEquals(a.sessionId, Server.buildTrees.test(null, typed("x = 1\n")).sessionId)
    }

    @Test
    fun servesOneStateAtATime() = Server.testBlocking(settings = {}) {
        val request = typed(program)
        val summary = Server.buildTrees.test(null, request)
        val last = request.edits.size - 1
        val full = Server.stateTree.test(summary.sessionId, last, null, DisplayOptions(pruned = false))
        assertEquals(fullTrees(request).trees[last], full.tree)
        fun TreeNode.count(): Int = 1 + children.sumOf { it.count() }
        fun TreeNode.depth(): Int = 1 + (children.maxOfOrNull { it.depth() } ?: 0)
        assertEquals(summary.states[last].size, full.tree.count())
        assertEquals(summary.states[last].height, full.tree.depth())
        // Pruning (on by default) collapses single-child chains, so the served tree is smaller.
        val pruned = Server.stateTree.test(summary.sessionId, last, null, DisplayOptions())
        assertTrue(pruned.tree.count() < full.tree.count())
    }

    @Test
    fun unknownSessionsAndStatesAre404() = Server.testBlocking(settings = {}) {
        val missing = assertFailsWith<HttpStatusException> { Server.stateTree.test("nope", 0, null, DisplayOptions()) }
        assertEquals(404, missing.status.code)
        assertEquals(TreeErrors.SESSION_EXPIRED, missing.detail)
        val summary = Server.buildTrees.test(null, typed("x = 1\n"))
        val badState = assertFailsWith<HttpStatusException> { Server.stateTree.test(summary.sessionId, 99, null, DisplayOptions()) }
        assertEquals(TreeErrors.NO_SUCH_STATE, badState.detail)
        val badNode = assertFailsWith<HttpStatusException> { Server.nodeHistory.test(summary.sessionId, 987654321, null, Unit) }
        assertEquals(TreeErrors.NO_SUCH_NODE, badNode.detail)
    }

    @Test
    fun nodeHistoryAndTracking() = Server.testBlocking(settings = {}) {
        val request = typed("x = 1\ny = 2\n")
        val summary = Server.buildTrees.test(null, request)
        val last = request.edits.size - 1
        val tree = Server.stateTree.test(summary.sessionId, last, null, DisplayOptions(pruned = false)).tree
        fun find(n: TreeNode): TreeNode? = if (n.name == "Terminal" && n.text == "x") n else n.children.firstNotNullOfOrNull(::find)
        val x = assertNotNull(find(tree))
        val history = Server.nodeHistory.test(summary.sessionId, x.id, null, Unit)
        assertEquals(last, history.node.state)
        assertEquals(last, history.last.state)
        assertTrue(history.first.state < last, "the 'x' token exists in earlier states")
        assertNotNull(history.previous)
        assertNull(history.next)
        // Tracking back to the first instance lands on it.
        val tracked = Server.trackNode.test(summary.sessionId, x.id, history.first.state, null, Unit)
        assertEquals(history.first.id, tracked?.id)
    }

    @Test
    fun cacheEvictsLeastRecentlyUsed() = runBlocking {
        val service = TreeService(BuildLimits(maxCachedSessions = 2))
        val a = service.open(typed("a = 1\n")).id
        service.open(typed("b = 2\n"))
        service.session(a) // touch a, so b is now least recently used
        val c = service.open(typed("c = 3\n")).id
        service.session(a)
        service.session(c)
        assertEquals(TreeErrors.SESSION_EXPIRED, assertFailsWith<HttpStatusException> { service.session(TreeService.sessionId(typed("b = 2\n"))) }.detail)
    }

    @Test
    fun reportsProgressWhileBuilding() = runBlocking {
        val service = TreeService(BuildLimits())
        val request = typed(program.repeat(10))
        val build = async(Dispatchers.Default) { service.open(request, progressId = "p1") }
        val seen = mutableSetOf<BuildProgressInfo>()
        while (!build.isCompleted) {
            service.progress("p1")?.let { seen += it }
            delay(5)
        }
        build.await()
        assertTrue(seen.any { it.stage == "parsing" && it.total == request.edits.size }, "saw $seen")
        assertTrue(seen.all { it.done <= it.total })
        assertNull(service.progress("p1"))
        assertNull(service.progress("unknown"))
    }

    @Test
    fun finalTreeCoversTheSource() = runBlocking {
        val result = fullTrees(typed(program))
        fun terminals(n: TreeNode): List<String> =
            if (n.name == "Terminal") listOfNotNull(n.text) else n.children.flatMap(::terminals)
        val tokens = terminals(result.trees.last())
        assertEquals(program.filterNot(Char::isWhitespace), tokens.joinToString("").filterNot(Char::isWhitespace))
    }

    @Test
    fun concurrentBuildsAreIsolated() = runBlocking {
        // Node ids and the uncompilable sentinel used to be JVM-global, so concurrent builds got different ids
        // and could inherit flags set by each other. Separate services, so nothing is shared through the cache.
        val request = typed(program)
        val first = fullTrees(request).trees
        val others = coroutineScope { (1..6).map { async { fullTrees(request).trees } }.awaitAll() }
        for (other in others) assertEquals(first, other)
    }

    @Test
    fun respectsProvidedCompilableFlags() = runBlocking {
        // Every state claimed uncompilable: no parse trees are produced at all.
        val result = fullTrees(typed("x = 1\n") { false })
        assertTrue(result.trees.all { it.name == "UNCOMPILABLE" })
        assertEquals(Coverage(parsed = 0, bridged = 0, noTree = 6), result.coverage)
    }

    @Test
    fun printAndExecAreOrdinaryNamesInPython3() = runBlocking {
        // The grammar lexes print/exec as (Python 2) keywords. Using them as names must still parse:
        // starter code with `def print(self)` used to make every state of a log UNCOMPILABLE.
        val code = """
            |class Card:
            |    def print(self, exec=None):
            |        print("card", end="")
            |
            |Card().print(exec=1)
            |""".trimMargin()
        val last = fullTrees(typed(code)).trees.last()
        assertNotEquals("UNCOMPILABLE", last.name)
        assertEquals(null, last.derived, "the final state should be parsed directly, not derived")
    }

    @Test
    fun barePrintCallKeepsItsTreeShape() = runBlocking {
        // A plain print(...) call must still produce atom -> PRINT, as before print was allowed as a name,
        // so trees from existing datasets don't change shape.
        val last = fullTrees(typed("print(1)\n")).trees.last()
        fun parentsOf(text: String, n: TreeNode): List<String> =
            (if (n.children.any { it.name == "Terminal" && it.text == text }) listOf(n.name) else emptyList()) +
                n.children.flatMap { parentsOf(text, it) }
        assertEquals(listOf("AtomContext"), parentsOf("print", last))
    }

    @Test
    fun rejectsEditsOutsideTheCode() = Server.testBlocking(settings = {}) {
        val bad = BuildTreesRequest(edits = listOf(Edit(0, "abc"), Edit(location = 10, insertText = "x")))
        val e = assertFailsWith<HttpStatusException> { Server.buildTrees.test(null, bad) }
        assertEquals(400, e.status.code)
        assertEquals(TreeErrors.INVALID_EDIT, e.detail)
    }

    @Test
    fun rejectsDeletesPastTheEnd() {
        val bad = BuildTreesRequest(edits = listOf(Edit(0, "ab"), Edit(location = 1, deleteText = "bcd")))
        val e = assertFailsWith<HttpStatusException> { TreeService.validate(bad, BuildLimits()) }
        assertEquals(TreeErrors.INVALID_EDIT, e.detail)
    }

    @Test
    fun rejectsEmptyRequests() {
        val e = assertFailsWith<HttpStatusException> { TreeService.validate(BuildTreesRequest(edits = emptyList()), BuildLimits()) }
        assertEquals(400, e.status.code)
    }

    @Test
    fun enforcesLimits() {
        val request = typed("x = 1\n")
        assertEquals(413, assertFailsWith<HttpStatusException> { TreeService.validate(request, BuildLimits(maxEdits = 3)) }.status.code)
        assertEquals(413, assertFailsWith<HttpStatusException> { TreeService.validate(request, BuildLimits(maxCodeLength = 3)) }.status.code)
    }

    @Test
    fun optionalFlagsAreOmittedNotNull() {
        // The client checks Object.hasOwn(node, "childrenChanged"), so unset flags must be absent even
        // with a JSON configuration that encodes defaults.
        val node = TreeNode(id = 1, name = "Terminal", startIndex = 0, length = 1, text = "x")
        val format = Json { encodeDefaults = true }
        val obj = Json.parseToJsonElement(format.encodeToString(TreeNode.serializer(), node)).jsonObject
        assertEquals(setOf("id", "name", "startIndex", "length", "text", "children"), obj.keys)
        val flagged = format.encodeToString(TreeNode.serializer(), node.copy(isTransient = true))
        assertTrue("\"transient\":true" in flagged)
    }
}
