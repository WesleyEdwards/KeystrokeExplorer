# Architecture

Keystroke Explorer is a browser app plus a small API server. The browser does everything except building parse
trees: a long session's trees have millions of nodes, too many to build or hold in a browser, so the server
builds them once per file and the browser fetches only the trees it displays.

```
 Browser (client/)                                          Server (server/)
 ─────────────────                                          ────────────────
 logs ─▶ parse (Papa Parse / sql.js)
       ─▶ group into tasks (subject / assignment / file)
       ─▶ replay into code states ─▶ editor, table, code process chart

 open a file ───────── POST /trees  {ids, edits} ─────────▶ reconstruct every state's tree
             ◀──────── sessionId + per-state summary ─────── keep the session in an in-memory cache
 show state i ──────── GET /trees/{id}/states/i ──────────▶ prune / collapse for display
             ◀──────── that state's tree ──────────────────
 select node ───────── GET /trees/{id}/nodes/{node} ──────▶ its history across states
```

The API is documented in the [server README](../server/README.md#api).

## Conventions

- A **task** is one student's edits to one file of one assignment (`SubjectID`, `AssignmentID`,
  `CodeStateSection`).
- **State *i*** is the code after the task's edit *i*, counting from 0. The playback position, table rows,
  trees and chart rows all use this numbering.
- A **bridging tree** (`derived` in the code) is the tree given to a state that doesn't parse, derived from
  neighbouring states that do.

## Data flow and privacy

Logs are read and replayed in the browser; the files themselves are never uploaded. Opening a file sends the
server its `SubjectID`, `AssignmentID` and `CodeStateSection`, and for each edit the location, inserted and
deleted text, and `X-Compilable` value. Timestamps and other columns are not sent.

The server keeps the built trees in memory only, in a cache bounded by `limits.maxCachedSessions` (default 8)
and `limits.maxCacheMegabytes` (default 1024), evicting the least recently used; restarting it clears
everything. Its session id is a hash of the request, so opening the same file again reuses a cached session.
Its log lines name the subject, assignment and file of each build. The `/simple` view makes no requests at
all.

## Client

React 18 + TypeScript, built with Vite. Styling is Tailwind; the editor is Monaco, served from the app's own
bundle as a lazily loaded chunk; the tree and the tree size chart are drawn with d3, and the code process chart on a canvas. Log rows are plain
arrays of objects (`LogRow` in `utils/progsnap2.ts`).

| Path (`client/src/`) | What |
|---|---|
| `App.tsx` | Routes: `/` (the full explorer) and `/simple` (replay only). |
| `components/Data.tsx` | The full explorer: owns the playback position and the tree session, and lays out the panels. |
| `components/SimpleData.tsx` | The replay-only view. |
| `hooks/useTaskSelection.ts` | Loading logs and the subject / assignment / file selection; replays the selected file into code states. |
| `hooks/usePlayback.ts` | Stepping, auto-replay timing (real or fixed rate, remembered in `localStorage`) and the window-level hotkeys. |
| `components/TopBar.tsx`, `DropZone.tsx` | The app bar with the pickers and upload button; drag-and-drop and the start screen. |
| `components/CodePanel.tsx`, `Code.tsx`, `PlaybackBar.tsx` | The code panel: Monaco with edit and hover decorations, and the playback controls with the speed popover. |
| `components/RightOuterLayer.tsx` | The tabbed panel and the tree settings and shortcuts drawers. |
| `components/Table.tsx` | The edit log, virtualized: only rows in view are rendered. |
| `components/Tree.tsx`, `CollapsibleTreeDraw.ts` | Fetching state trees (with a cache and neighbour prefetch) and drawing them with d3. |
| `components/TreeSizeChart.tsx` | Tree size over time: an SVG line chart (d3 scales and paths); click to jump. |
| `components/CodeProcess.tsx` | The code process chart, drawn on a canvas; the playbar is a separate element so playback never redraws it. |
| `utils/progsnap2.ts` | CSV loading, task indexing and replaying edits into code states. |
| `utils/sqliteToProgSnap2.ts` | Converts SQLite logs into ProgSnap2 rows. |
| `utils/codeProcessModel.ts` | The data behind the code process chart: every character ever inserted, with its lifetime. |
| `utils/treeApi.ts` | The server client. It rebuilds a session transparently if the server has evicted it. |
| `utils/monaco.ts` | Points `@monaco-editor/react` at the bundled Monaco (core editor and Python only) instead of a CDN. |

The playback position lives in `Data`; every view reads it, and the table, tree, chart and controls set it. The
right-hand panel is memoized, so hovering a tree node (which updates the editor's highlight) doesn't
re-render it.

## Server

Kotlin on [Lightning Server](https://github.com/lightningkite/lightning-server) (Ktor), wrapping the Java
reconstruction algorithm and an ANTLR Python 3 grammar. See the [server README](../server/README.md#layout) for
its layout, settings, API and tests.

In outline: `Reconstruction` replays the edits, parsing each state that may compile and deriving bridging trees
for the rest, and links each node to its instances in the previous and next states (`tparent`/`tchild`, with
`dparent`/`dchild` for the links between derived trees). `TreeStore` packs the result into compact arrays.
`TreeDisplay` produces what the client asks for per state: pruning, auto-collapse, sibling combining and node
histories.

## Performance notes

- Building trees is the slow part: about 6 s for a 1,300-edit session, split roughly evenly between packing the
  store, parsing (two-stage: fast SLL, full LL only on failure) and deriving bridging trees. The client shows the
  build's progress meanwhile (polling `GET /trees/progress/{id}`), and the server queues builds beyond `limits.maxConcurrentBuilds`. Measurements and the
  remaining options are in [TODO.md](../TODO.md#performance).
- The client fetches one state's tree at a time, keeps the last 60, and prefetches the neighbouring states so
  stepping stays smooth.
- Known inefficiencies and their fixes are listed in [TODO.md](../TODO.md#client-performance).
