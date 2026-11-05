plugins {
    kotlin("jvm") version "2.4.20"
    kotlin("plugin.serialization") version "2.4.20"
    antlr
    application
}

group = "keystrokeexplorer"

val lightningServerVersion = "5.3.0"

repositories {
    // Lightning Server releases are published to Lightning Kite's own repository.
    maven("https://lightningkite-maven.s3.us-west-2.amazonaws.com")
    mavenCentral()
}

dependencies {
    antlr("org.antlr:antlr4:4.13.2")
    implementation("org.antlr:antlr4-runtime:4.13.2")

    implementation("com.lightningkite.lightningserver:core:$lightningServerVersion")
    implementation("com.lightningkite.lightningserver:typed:$lightningServerVersion")
    implementation("com.lightningkite.lightningserver:engine-ktor:$lightningServerVersion")

    testImplementation(kotlin("test"))
    testImplementation("com.lightningkite.lightningserver:engine-local:$lightningServerVersion")
}

kotlin {
    jvmToolchain(17)
    compilerOptions {
        optIn.add("kotlin.time.ExperimentalTime")
        optIn.add("kotlin.uuid.ExperimentalUuidApi")
    }
}

// The ANTLR tool must not leak onto the runtime classpath; only antlr4-runtime is needed there.
configurations.api {
    setExtendsFrom(extendsFrom.filter { it.name != "antlr" })
}

tasks.generateGrammarSource {
    maxHeapSize = "512m"
    // The parser grammar imports the lexer's token vocabulary, which ANTLR writes next to the generated sources.
    val vocabDir = outputDirectory.resolve("parser/antlr")
    arguments = arguments + listOf("-visitor", "-no-listener", "-long-messages", "-lib", vocabDir.path)
    doFirst { vocabDir.mkdirs() }
}
// Kotlin sources reference the generated parser, so generate it first.
tasks.compileKotlin { dependsOn(tasks.generateGrammarSource) }
tasks.compileTestKotlin { dependsOn(tasks.generateTestGrammarSource) }

application {
    mainClass.set("keystrokeexplorer.MainKt")
    applicationName = "server"
}

tasks.test {
    useJUnitPlatform()
    // The blackjack golden fixture holds ~2 million tree nodes.
    maxHeapSize = "4g"
    // ./gradlew test -PupdateGolden rewrites the golden files (see GoldenTreesTest).
    systemProperty("updateGolden", project.hasProperty("updateGolden").toString())
    inputs.dir("src/test/resources")
}
