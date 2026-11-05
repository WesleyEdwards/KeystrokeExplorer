package keystrokeexplorer

import com.lightningkite.lightningserver.HttpStatusException
import com.lightningkite.lightningserver.runtime.test.testBlocking
import com.lightningkite.lightningserver.typed.test
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotEquals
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
    fun buildsOneTreePerEdit() = Server.testBlocking(settings = {}) {
        val request = typed(program)
        val result = Server.buildTrees.test(null, request)
        assertEquals("Student1_Assign1_task1.py", result.key)
        assertEquals(request.edits.size, result.trees.size)
        // The finished program is valid Python 3 (f-string, print function), so the last state must parse.
        assertNotEquals("UNCOMPILABLE", result.trees.last().name)
        assertTrue(result.successRate > 0.0)
    }

    @Test
    fun finalTreeCoversTheSource() = Server.testBlocking(settings = {}) {
        val result = Server.buildTrees.test(null, typed(program))
        fun terminals(n: TreeNode): List<String> =
            if (n.name == "Terminal") listOfNotNull(n.text) else n.children.flatMap(::terminals)
        val tokens = terminals(result.trees.last())
        assertEquals(program.filterNot(Char::isWhitespace), tokens.joinToString("").filterNot(Char::isWhitespace))
    }

    @Test
    fun repeatedAndConcurrentRequestsAreIdentical() = Server.testBlocking(settings = {}) {
        // Node ids and the uncompilable sentinel used to be JVM-global, so a second (or concurrent)
        // request got different ids and could inherit flags set by an earlier one.
        val request = typed(program)
        val first = Server.buildTrees.test(null, request)
        val others = coroutineScope {
            (1..6).map { async { Server.buildTrees.test(null, request) } }.awaitAll()
        }
        for (other in others) assertEquals(first, other)
    }

    @Test
    fun printAndExecAreOrdinaryNamesInPython3() = Server.testBlocking(settings = {}) {
        // The grammar lexes print/exec as (Python 2) keywords. Using them as names must still parse:
        // starter code with `def print(self)` used to make every state of a log UNCOMPILABLE.
        val code = """
            |class Card:
            |    def print(self, exec=None):
            |        print("card", end="")
            |
            |Card().print(exec=1)
            |""".trimMargin()
        val result = Server.buildTrees.test(null, typed(code))
        val last = result.trees.last()
        assertNotEquals("UNCOMPILABLE", last.name)
        assertEquals(null, last.derived, "the final state should be parsed directly, not derived")
    }

    @Test
    fun barePrintCallKeepsItsTreeShape() = Server.testBlocking(settings = {}) {
        // A plain print(...) call must still produce atom -> PRINT, as before print was allowed as a name,
        // so trees from existing datasets don't change shape.
        val result = Server.buildTrees.test(null, typed("print(1)\n"))
        fun parentsOf(text: String, n: TreeNode): List<String> =
            (if (n.children.any { it.name == "Terminal" && it.text == text }) listOf(n.name) else emptyList()) +
                n.children.flatMap { parentsOf(text, it) }
        assertEquals(listOf("AtomContext"), parentsOf("print", result.trees.last()))
    }

    @Test
    fun respectsProvidedCompilableFlags() = Server.testBlocking(settings = {}) {
        // Every state claimed uncompilable: no parse trees are produced at all.
        val result = Server.buildTrees.test(null, typed("x = 1\n") { false })
        assertTrue(result.trees.all { it.name == "UNCOMPILABLE" })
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
        val e = assertFailsWith<HttpStatusException> { TreeBuilder.validate(bad, BuildLimits()) }
        assertEquals(TreeErrors.INVALID_EDIT, e.detail)
    }

    @Test
    fun rejectsEmptyRequests() {
        val e = assertFailsWith<HttpStatusException> { TreeBuilder.validate(BuildTreesRequest(edits = emptyList()), BuildLimits()) }
        assertEquals(400, e.status.code)
    }

    @Test
    fun enforcesLimits() {
        val request = typed("x = 1\n")
        assertEquals(413, assertFailsWith<HttpStatusException> { TreeBuilder.validate(request, BuildLimits(maxEdits = 3)) }.status.code)
        assertEquals(413, assertFailsWith<HttpStatusException> { TreeBuilder.validate(request, BuildLimits(maxCodeLength = 3)) }.status.code)
    }

    @Test
    fun optionalFlagsAreOmittedNotNull() {
        // The client checks Object.hasOwn(node, "childrenChanged"), so unset flags must be absent even
        // with a JSON configuration that encodes defaults.
        val node = TreeNode(id = 1, name = "Terminal", startIndex = 0, length = 1, text = "x")
        val format = Json { encodeDefaults = true }
        val json = format.encodeToString(TreeNode.serializer(), node)
        val obj = Json.parseToJsonElement(json).jsonObject
        assertEquals(setOf("id", "name", "startIndex", "length", "text", "children"), obj.keys)
        val flagged = format.encodeToString(TreeNode.serializer(), node.copy(isTransient = true))
        assertTrue("\"transient\":true" in flagged)
    }
}
