# KeystrokeExplorer server

Builds parse trees for every code state in a ProgSnap2 keystroke log. Code states that do not parse get
a tree derived from their neighbours where possible. Built on [Lightning Server](https://github.com/lightningkite/lightning-server)
(Kotlin, Ktor engine); the reconstruction algorithm itself is Java, in `src/main/java/parser`.

For the project as a whole see the [project README](../README.md); [docs/architecture.md](../docs/architecture.md)
explains how the web app uses this server.

## Layout

| Path | What |
|---|---|
| `src/main/antlr/parser/antlr/*.g4` | Python 3 grammar. The parser is generated into `build/` at compile time; nothing generated is committed. |
| `src/main/java/parser/antlr/` | Hand-written ANTLR support classes the grammar requires. |
| `src/main/java/parser/` | Tree reconstruction (`Reconstruction`, `TemporalHierarchy`, `Node`, `Trees`). |
| `src/main/kotlin/keystrokeexplorer/` | HTTP API (`Server.kt`), request/response models, limits, startup. |

## Running locally

Requires JDK 17+.

```sh
./gradlew run          # serves on http://localhost:8080
./gradlew test
```

Point the client at it with `VITE_BACKEND_URL=http://localhost:8080`.

### Settings

With no `settings.json` the server runs on the defaults declared in `Server.kt` and listens on `$PORT`
(default 8080). To change anything locally (CORS origins, limits, `general.debug` for stack traces in
error responses), use a `settings.json` in the working directory (or set `SETTINGS_FILE`). To get a
complete template, put `{}` in `settings.json` and start the server once: Lightning Server writes every
setting with its default to `settings.suggested.json` and exits. Copy that over `settings.json` and edit it.
Settings files are git-ignored because the generated one contains a random `secretBasis`.

Notable settings:

- `cors.limitToDomains`: origins allowed to call the API. Defaults to the local Vite dev/preview ports;
  add the deployed client's origin wherever the server is hosted.
- `limits.maxEdits`, `limits.maxCodeLength`: requests beyond these get HTTP 413.
- `limits.maxConcurrentBuilds`: concurrent tree builds (default: one per CPU); extra requests queue.
- `ktorRunConfig.reliability.maxBodySize`: maximum request body (default 16 MiB).

## API

A task's trees are built once and kept on the server (a long session has millions of nodes, far too
much to send to a browser); the client then fetches what it displays.

### `POST /trees`: build

Request (JSON):

```json
{
  "subjectId": "Student1",
  "assignmentId": "Assign1",
  "codeStateSection": "task1.py",
  "edits": [
    { "location": 0, "insertText": "x = 1", "deleteText": "", "compilable": true }
  ]
}
```

`edits` are the task's `File.Edit` / `X-FileInit` rows in order. `compilable` is the dataset's
`X-Compilable` column; omit it (or send `null`) to let the server's Python 3 parser decide.

Response: a `sessionId`, `coverage` (how many states have a `parsed` tree, a `bridged` one, or `noTree`), and
one summary per edit (`derived`, and the `size` and `height` of its tree: 0 for an empty file, null when the
state has no tree). The session id is a hash of the request, so building the same log
again is instant while it is cached.

To follow a long build, add a query parameter with an id of your choosing, `POST /trees?progress={id}`, and
poll `GET /trees/progress/{id}` while the request runs. It returns `{ "stage", "done", "total" }`: `stage` is
`queued`, `parsing`, `deriving` (bridging trees) or `storing`, and `done` of `total` counts states in that stage
(both 0 for `queued` and `storing`). It returns `null` before the build reaches the server and after it ends.

### `GET /trees/{sessionId}/states/{state}`: one state's tree

Query parameters mirror the client's tree settings: `pruned` (collapse single-child chains, default true),
`autoPrune`, `pruneBefore`, `pruneAfter`, `autoCombine`. Returns `{ tree, uncollapseLeft, uncollapseRight }`.

Nodes have `id`, `name`, `startIndex`, `length`, `text` (terminals only) and `children`; the flags
`tparent`, `dparent`, `tchild`, `dchild`, `transient`/`newTransient`, `changed`/`newChanged`, `derived`,
`childrenChanged`/`newChildrenChanged` and the display flags `collapse`, `newLCollapse`, `newRCollapse`,
`combSiblings` are present only when set. Node ids are numbered per build, so the same input always gives
the same ids.

### `GET /trees/{sessionId}/nodes/{id}`: node history

The node with its `first`, `previous`, `next` and `last` instances across states.

### `GET /trees/{sessionId}/nodes/{id}/at/{state}`: track a node

The node's instance in another state, or `null` when its history doesn't reach it.

### Errors

Lightning Server's `{ "http", "detail", "message" }` body. `detail` is one of `invalid-edit` (400: edits
that run outside the code, usually rows from different tasks mixed together or out of order), `too-large`
(413), `reconstruction-failed` (500), `session-expired` (404: evicted from the cache; build again),
`no-such-state` / `no-such-node` (404).

Responses are gzip-compressed when the client sends `Accept-Encoding: gzip` (browsers do). `GET /` is a
health check returning `OK`.

### Cache

`limits.maxCachedSessions` (default 8) and `limits.maxCacheMegabytes` (default 1024) bound the built
sessions kept in memory; the least recently used goes first. A 1,340-edit session is about 150 MB.

## Tests

`./gradlew test` includes golden-file tests (`GoldenTreesTest`): every state's tree for the logs in
`src/test/resources/fixtures` is hashed and compared with `src/test/resources/golden`. A failure names the
states whose trees changed. After an intentional change to tree building, run
`./gradlew test -PupdateGolden` and review the golden diff.

## Deploying

`./gradlew installDist` produces a self-contained distribution in `build/install/server` (`bin/server`
plus `lib/`); copy it to any machine with Java 17+ and run `bin/server`, alongside a `settings.json` that
lists the client's origin under `cors.limitToDomains`.
