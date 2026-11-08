# Keystroke Explorer

Keystroke Explorer replays students' programming sessions keystroke by keystroke, so you can see *how* a
program was written, not just the final submission. Load a [ProgSnap2](https://cssplice.github.io/progsnap2/)
keystroke log (or a SQLite edit log), pick a student and file, and step or play through every edit they made.

Alongside the code it shows:

- **The edit log**: every keystroke event, scrollable, with inserted and deleted text made visible.
- **The parse tree at every state**, including states where the code doesn't compile: those get a *bridging
  tree* derived from the neighbouring states that do. Nodes are coloured by how they changed, and any node can
  be followed forward and backward through the session.
- **A code process chart**: every character ever typed, drawn as a bar spanning its lifetime, so you can see
  at a glance where the student wrote linearly, went back to revise, or deleted and rewrote.

![The explorer: code replay on the left, the edit log on the right](docs/images/explorer-table.png)

It was built for computing-education research on students' programming process. Python 3 is the supported
language (the server's parser is a Python 3 grammar).

## Quick start

You need **Node.js 18+** for the web app and **JDK 17+** for the tree server.

```sh
# 1. The tree server (http://localhost:8080)
cd server
./gradlew run

# 2. The web app, in another terminal (http://localhost:5173)
cd client
npm install
npm run dev
```

Open http://localhost:5173 and drop a log onto the page. The dev build already points at the local server.

Only need replay, the edit log and the code process chart? The server is only used for parse trees: without it,
everything else still works and the Tree tab says the server can't be reached. The `/simple` route
(http://localhost:5173/simple) is a replay-only view that never calls the server.

## Using it

1. **Open logs.** Drop one or more files on the page or use **Open logs**. Several files load as one dataset.
2. **Choose what to watch** with the **Subject**, **Assignment** and **File** pickers in the top bar.
3. **Replay.** The playback bar under the code steps, scrubs and plays; the header above the code says what the
   current edit did (`+ self.num at 653`). Playback either follows the student's real timing (sped up, with
   pauses capped at 3 s) or steps at a fixed rate; choose with the speed button.
4. **Explore** in the right-hand panel: the **Table** (click a row to jump there), the **Tree** (hover a node
   to highlight its code, click it to follow it through time) and the **Code Process** chart (click to jump to
   that moment).

Keyboard shortcuts work anywhere on the page:

| Keys | Action |
|---|---|
| `f` / `→`, `d` / `←` | Next / previous event |
| `F`, `D` | Forward / back 10 events |
| `Home`, `End` | First / last event |
| `Space` | Play / pause |
| `]`, `[` | Replay faster / slower |
| `r`, `e` | Next / previous bridging tree |

The [user guide](docs/user-guide.md) covers every view in detail, including how to read the trees' colours
and shapes and the code process chart.

## Data

The app reads two kinds of log, entirely in the browser:

- **ProgSnap2 CSV**: one row per event. It uses the `File.Edit` and `X-FileInit` rows, grouped by `SubjectID`,
  `AssignmentID` and `CodeStateSection`, and replays their `SourceLocation`, `InsertText` and `DeleteText`.
  `ClientTimestamp` (for real-time playback) and `X-Compilable` are optional.
- **SQLite edit logs** (`.sqlite` / `.db`) with `ProjectFiles` and `Edits` tables. Each file is
  one student's session, named after the file.

See [docs/data-format.md](docs/data-format.md) for the exact columns, and for
[`format_keystrokes.ipynb`](format_keystrokes.ipynb), a notebook that precomputes `X-Compilable` so the server
can skip parsing states that don't compile (worth it for large datasets). To browse a dataset too large to load
at once, split it into one CSV per assignment and student with `python3 scripts/split_logs.py INPUT.csv OUTPUT_DIR`.

**Where data goes:** logs are parsed and replayed in the browser. When you open a file, its edits (with its
subject and assignment ids) are sent to the tree server to build trees. The server keeps the built trees in
memory only, evicting the least recently used, and doesn't store the edits anywhere; its log lines do name the
subject, assignment and file of each build (see [docs/architecture.md](docs/architecture.md)). Consider this
before pointing the app at a server you don't control.

## Project layout

| Path | What |
|---|---|
| [`client/`](client/README.md) | The web app: React, TypeScript, Vite, Tailwind, Monaco, d3. |
| [`server/`](server/README.md) | The tree-building API: Kotlin on [Lightning Server](https://github.com/lightningkite/lightning-server), with the reconstruction algorithm in Java and an ANTLR Python 3 grammar. |
| [`docs/`](docs/) | [User guide](docs/user-guide.md), [data format](docs/data-format.md), [architecture](docs/architecture.md). |
| `format_keystrokes.ipynb` | Adds an `X-Compilable` column to a ProgSnap2 CSV. |
| `scripts/split_logs.py` | Splits a ProgSnap2 CSV into one file per assignment and student, with an index. |
| [`TODO.md`](TODO.md) | Known issues and planned work, in priority order. |

## Development

```sh
cd client && npm run typecheck     # TypeScript, no emit
cd client && npm test              # unit tests (Vitest)
cd client && npm run build         # production build into client/dist
cd server && ./gradlew test        # unit tests plus golden tests of every tree built
```

The server's golden tests hash every state's tree for the logs in `server/src/test/resources/fixtures`, so any
change to tree building shows up as a failing test. See the [server README](server/README.md#tests) for
updating them after an intentional change.

[docs/architecture.md](docs/architecture.md) explains how the client and server divide the work and where
things live in the code.

## Deploying

`./deploy.sh` builds both halves, uploads them to the personal server and restarts the service. The
server-side config it expects (a systemd service and an nginx site that serves the client and proxies `/trees`
on the same origin) is in [deploy/](deploy/), with install steps at the top of each file.

To host it elsewhere:

- **Server:** `./gradlew installDist` builds a self-contained distribution in `server/build/install/server`.
  Run its `bin/server` on any machine with Java 17+, with a `settings.json` that lists the client's origin under
  `cors.limitToDomains`. Details in the [server README](server/README.md#deploying).
- **Client:** set `VITE_BACKEND_URL` in `client/.env.production` to the server's URL, run `npm run build`, and
  serve `client/dist` from any static host. It is a single-page app: route unknown paths (such as `/simple`) to
  `index.html`.
