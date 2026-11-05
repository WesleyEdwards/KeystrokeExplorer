# KeystrokeExplorer server

Builds parse trees for every code state in a ProgSnap2 keystroke log. Code states that do not parse get
a tree derived from their neighbours where possible. Built on [Lightning Server](https://github.com/lightningkite/lightning-server)
(Kotlin, Ktor engine); the reconstruction algorithm itself is Java, in `src/main/java/parser`.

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

### `POST /buildTrees`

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

Response:

```json
{ "key": "Student1_Assign1_task1.py", "successRate": 100.0, "trees": [ { "id": 0, "name": "RootContext", ... } ] }
```

One tree per edit. Each node has `id`, `name`, `startIndex`, `length`, `text` (terminals only) and
`children`; the flags `tparent`, `dparent`, `tchild`, `dchild`, `transient`/`newTransient`,
`changed`/`newChanged`, `derived` and `childrenChanged`/`newChildrenChanged` are present only when set.
Node ids are numbered from 0 per request, so the same input always gives the same output.

Errors use Lightning Server's `{ "http", "detail", "message" }` body. `detail` is one of `invalid-edit`
(400: edits that run outside the code, usually rows from different tasks mixed together or out of order),
`too-large` (413), or `reconstruction-failed` (500).

Responses are gzip-compressed when the client sends `Accept-Encoding: gzip` (browsers do).

### `GET /`

Health check; returns `OK`.

## Deploying

`./gradlew installDist` produces a self-contained distribution in `build/install/server` (`bin/server`
plus `lib/`); copy it to any machine with Java 17+ and run `bin/server`, alongside a `settings.json` that
lists the client's origin under `cors.limitToDomains`.
