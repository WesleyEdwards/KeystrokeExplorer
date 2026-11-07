package keystrokeexplorer

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import java.io.File
import java.security.MessageDigest
import kotlin.test.Test
import kotlin.test.fail

/**
 * Golden-file tests for tree reconstruction.
 *
 * Each fixture in `src/test/resources/fixtures` is a keystroke log; its golden file records, for every code
 * state, the root node name, node count and a hash of the full tree (ids, links, flags, text and shape).
 * Any change to the trees the server produces, intended or not, fails this test and names the first states
 * that changed.
 *
 * After an intentional change, regenerate with `./gradlew test -PupdateGolden` and review the diff.
 *
 * The synthetic fixtures were produced by `fixtures/generate_synthetic.py` and verified to match the
 * original Spring server's output exactly; `blackjack.json` is a real IDE-plugin session.
 */
class GoldenTreesTest {
    private val fixtures = File("src/test/resources/fixtures")
    private val goldenDir = File("src/test/resources/golden")
    private val update = System.getProperty("updateGolden") == "true"
    private val json = Json

    @Test fun synthetic1() = check("synthetic-1")
    @Test fun synthetic2() = check("synthetic-2")
    @Test fun synthetic3() = check("synthetic-3")
    @Test fun blackjack() = check("blackjack")

    private fun check(name: String) {
        val request = json.decodeFromString(BuildTreesRequest.serializer(), File(fixtures, "$name.json").readText())
        val actual = digest(request)
        val goldenFile = File(goldenDir, "$name.golden")
        if (update || !goldenFile.exists()) {
            goldenDir.mkdirs()
            goldenFile.writeText(actual.joinToString("\n", postfix = "\n"))
            if (!update) fail("Golden file $goldenFile did not exist; wrote it. Review and commit it, then rerun.")
            return
        }
        val expected = goldenFile.readLines().filter { it.isNotEmpty() }
        if (expected != actual) {
            val header = if (expected.firstOrNull() != actual.firstOrNull()) "\n  expected ${expected.firstOrNull()}\n  actual   ${actual.firstOrNull()}" else ""
            val changed = expected.indices.filter { it < actual.size && it > 0 && expected[it] != actual[it] }
            fail(
                "$name: trees differ from $goldenFile.$header\n" +
                    "  states: expected ${expected.size - 1}, actual ${actual.size - 1}\n" +
                    "  first changed states: ${changed.take(10).map { expected[it].substringBefore('\t') }}\n" +
                    "If the change is intended, run ./gradlew test -PupdateGolden and review the diff."
            )
        }
    }

    /** Header line, then one line per state: index, root name, node count, tree hash. */
    private fun digest(request: BuildTreesRequest): List<String> = runBlocking {
        val result = fullTrees(request)
        val sha = MessageDigest.getInstance("SHA-256")
        val (parsed, bridged, noTree) = result.coverage
        listOf("# key=${result.key} parsed=$parsed bridged=$bridged noTree=$noTree states=${result.trees.size}") +
            result.trees.mapIndexed { i, tree ->
                val hash = sha.digest(json.encodeToString(TreeNode.serializer(), tree).toByteArray())
                    .take(12).joinToString("") { "%02x".format(it) }
                "$i\t${tree.name}\t${tree.count()}\t$hash"
            }
    }

    private fun TreeNode.count(): Int = 1 + children.sumOf { it.count() }
}
