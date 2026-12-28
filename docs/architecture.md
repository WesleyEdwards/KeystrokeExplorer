# Architecture

Keystroke Explorer is a browser app: it reads the logs, replays them and draws every view without a server.

```
 logs ─▶ parse (Papa Parse / sql.js)
      ─▶ group into tasks (subject / assignment / file)
      ─▶ replay into code states ─▶ editor, table, code process chart, schedule
```

The repository also has a server that builds parse trees, which the app doesn't use at the moment; see
[Server](#server).

## Conventions

- A **task** is one student's edits to one file of one assignment (`SubjectID`, `AssignmentID`,
  `CodeStateSection`).
- **State *i*** is the code after the task's edit *i*, counting from 0. The playback position, table rows
  and chart rows all use this numbering.

## Data flow and privacy

Logs are read and replayed in the browser, and nothing in them is ever uploaded. The address bar holds the
current `SubjectID`, assignment and file, so a copied link contains them.

## Client

React 19 + TypeScript, built with Vite. Styling is Tailwind; the editor is Monaco, served from the app's own
bundle as a lazily loaded chunk; the code process chart is drawn on a canvas. Log rows are plain objects (`LogRow` in `utils/progsnap2.ts`).

| Path (`client/src/`) | What |
|---|---|
| `App.tsx` | Routes: `/` (the full explorer) and `/simple` (replay only). |
| `components/Data.tsx` | The full explorer: lays out the code panel and the tabbed panel. |
| `components/SimpleData.tsx` | The replay-only view. |
| `hooks/useTaskSelection.ts` | Loading logs, the subject / assignment / file selection and the playback position; replays the selected file into code states. |
| `hooks/usePlayback.ts` | Stepping, auto-replay timing (real or fixed rate, remembered in `localStorage`) and the window-level hotkeys. |
| `components/TopBar.tsx`, `DropZone.tsx` | The app bar with the pickers and upload button; drag-and-drop and the start screen. |
| `components/CodePanel.tsx`, `Code.tsx`, `PlaybackBar.tsx` | The code panel: Monaco with the current edit marked, and the playback controls with the speed popover. |
| `components/RightOuterLayer.tsx` | The tabbed panel and the shortcuts drawer. |
| `components/Table.tsx` | The edit log, virtualized: only rows in view are rendered. |
| `components/Schedule.tsx` | When the student worked: a chart and list of the work sessions. |
| `components/CodeProcess.tsx` | The code process chart, drawn on a canvas; the playbar is a separate element so playback never redraws it. |
| `utils/progsnap2.ts` | CSV loading, task indexing and replaying edits into code states. |
| `utils/sqliteToProgSnap2.ts` | Converts SQLite logs into ProgSnap2 rows. |
| `utils/codeProcessModel.ts` | The data behind the code process chart: every character ever inserted, with its lifetime. |
| `utils/monaco.ts` | Points `@monaco-editor/react` at the bundled Monaco (core editor and Python, Java and C highlighting only) instead of a CDN. |

The playback position lives in `useTaskSelection`; every view reads it, and the table, chart, schedule and
controls set it.

## Server

**The web app doesn't use the server at the moment.** Its Tree tab was removed in December 2026 to focus on the other
views; the server was left as it was. To bring the tab back, start from commit `c77a5d2`, the last one with the
tree view (`client/src/components/Tree.tsx`, `client/src/utils/treeApi.ts` and what they use).

Kotlin on [Lightning Server](https://github.com/lightningkite/lightning-server) (Ktor), wrapping the Java
reconstruction algorithm and an ANTLR Python 3 grammar. See the [server README](../server/README.md#layout) for
its layout, settings, API and tests.

In outline: `Reconstruction` replays the edits, parsing each state that may compile and deriving bridging trees
for the rest, and links each node to its instances in the previous and next states (`tparent`/`tchild`, with
`dparent`/`dchild` for the links between derived trees). `TreeStore` packs the result into compact arrays.
`TreeDisplay` produces what a client asks for per state: pruning, auto-collapse, sibling combining and node
histories.

## Performance notes

Known inefficiencies and their fixes are listed in [TODO.md](../TODO.md#client-performance).
