# TODO

Follow-ups from the server cleanup, roughly in priority order. Run `./gradlew test` (in `server/`) before
and after anything that touches tree building: the golden tests catch any change to the trees produced.

## Research method

- [ ] **States before the first compilable one never get a tree.** The derivation only works forward from
  a compilable state, so when the starter code itself doesn't parse (e.g. stub methods with only comments
  and no `pass`), every state up to the first compilable one stays UNCOMPILABLE. In the blackjack sample
  that is 1,032 of 1,340 states. Options: derive backwards from the first compilable state (changes the
  method; decide with the advisor), and/or put `pass` in starter-code stubs for future assignments.
- [x] **`successRate` was misleading** (a log where nothing parses could report 100%). The server now
  reports `coverage`: states parsed / bridged / with no tree, shown at the bottom of the Tree tab. The blackjack
  sample: 121 parsed, 187 bridged, 1,032 no tree.

## Performance

Measured on the 1,340-edit blackjack fixture after JIT warm-up (a cold first build is roughly 1.5x slower).
A whole `POST /trees` build went from ~24 s to ~6 s, with the golden tests unchanged:

- [x] **Reconstruction was ~21 s; now ~3-4 s.** Profiling showed parsing was only ~11% of it: ~60% was
  `TemporalHierarchy.setNumEdits` doing linear `List.indexOf` scans over a boxed per-character index map that
  was copied twice per edit. Those maps are now `IndexMap`: the per-edit map is computed from the edit itself
  (constant-time `get`/`indexOf`, no storage) and the "index in last compilable state" map is an `int[]`, only
  when it differs. Heap held during reconstruction fell from ~680 MB to ~415 MB. Parsing is now two-stage (SLL
  with bail-out, full LL only if that fails), 2.5-4x faster on its own.
- [x] **The summary copied and pruned every state's tree** for `prunedSize`/`prunedHeight`, which nothing read.
  Those fields are gone and `size`/`height` are counted in the store (~200 ms to ~20 ms).
- [ ] **`TreeStore.from` is now the largest single cost** (~2.5 s for 2.2M nodes, ~30% of a build), followed by
  parsing (~28%) and bridging-tree derivation (~26%).
- [ ] **Pastes in non-compiling states are derived one character at a time.** `deriveTree` loops over every
  character of a multi-character edit, and each step copies the whole previous tree and the next compilable
  tree, then renumbers the result (`resetIds`). That loop was all of derivation's time (~24% of a build, half
  of it copying). Doing a paste in one step was considered and not done: each step's renumbering consumes
  session node ids and the per-character flags feed the next step, so a one-step version changes node ids in
  every later state and probably the bridging trees themselves. It needs a decision on whether the trees may
  change (then regenerate the golden files and check the result), not just a refactor. Note that the large
  pastes in the blackjack fixture (states 139, 662, 663) end up with no tree anyway: `checkForErrors` rejects
  the derived tree after it is built.
- [ ] **Builds give no progress and block for the whole build.** `POST /trees` returns only when every state is
  done (timeout 4 minutes), so the client can only show a spinner. Options, cheapest first: (a) a progress
  endpoint the client polls while the build runs (`GET /trees/{sessionId}/progress` reporting states parsed /
  derived, needing the session id before the build finishes, e.g. returned by a non-blocking `POST`); (b) stream
  the summary as states finish (server-sent events or chunked JSON); (c) make early states browsable before the
  build ends. (c) is hardest: bridging trees need the *next* compilable state and the temporal links are built
  in order, so a state is only final once the next compilable state after it has been processed.
- [ ] **Every state stores a complete tree.** ~2.2M nodes for 1,340 states (~1,600 per state), ~150 MB per
  cached session, though most edits change one token. Sharing unchanged subtrees between consecutive states
  (structural sharing / a persistent tree) would cut memory several-fold and shrink `TreeStore.from`, letting
  the server cache more sessions. It is the riskiest change: `Node` objects carry per-state fields (`state`,
  flags such as `newChanged`, `tparent`/`tchild` links) that would have to move out of shared nodes, and
  `Reconstruction`, `TreeStore` and `TreeDisplay` all assume one tree per state. Do it after the golden tests
  cover display output (pruning, collapse lists) as well as the raw trees.

## Client performance

- [x] **Every playback step and hover re-rendered the whole app.** `RightOuterLayer` is now memoized (all its
  props are stable apart from `playback`), so hovering a tree node only re-renders `Data`, `TopBar` and
  `Code`; `TreeSizeChart` memoizes its paths and max (no more `Math.min(...sizes)`, which overflows the
  stack on long logs). Still open: `TopBar` re-renders on hover because `useTaskSelection` returns a new
  object each render (cheap today).
- [x] **Monaco replaced the whole document twice per step, and again on every hover.** `Code.tsx` is now
  uncontrolled: one `setValue` per state, and hovering only updates its own decoration collection.
- [x] **The code process chart build was quadratic.** `df.count()` in the loop condition, plus a full copy of
  the live file for every character typed. The model is now `utils/codeProcessModel.ts` (one splice per edit,
  output identical to the old code on 3,000 random logs, ~30x faster on 20k edits), drawn to a `<canvas>`
  instead of thousands of SVG rects rasterized through `save-svg-as-png` (removed). The playbar is a separate
  element moved with a CSS transform, so playback never redraws the chart.
- [ ] **Switching tabs throws work away.** `RightOuterLayer` mounts tabs with `tab == "..." &&`, so every
  switch rebuilds the code process chart and remounts `Tree`, dropping its `treeCache` (trees are refetched).
  Keep tabs mounted and hide inactive ones, or lift the cache into `Data`.
- [ ] **Every code state is stored as a full string.** `reconstructStates` (`utils/progsnap2.ts`) keeps one copy
  of the file per event: memory is events x file size (50k events of a 5 KB file is ~250 MB). Store a
  checkpoint every ~100 events and replay forward from the nearest one.
- [ ] **Loading blocks the main thread.** `file.text()` + synchronous Papa `parse` + task indexing all run
  on the UI thread, freezing the spinner. Use Papa's `worker: true` or do the load and index in a Web Worker.
  The 3.4 MB compilers-class SQLite log (`datasets/compilers_class_assignments`) froze the page long enough for
  a 30 s screenshot to time out; SQLite conversion (sql.js) needs the worker too, not just CSV parsing.
- [ ] **Tree fetching and drawing.** Each step makes up to two requests (state tree + `trackNode`); superseded
  ones are ignored but never aborted, so auto-play queues work on the server. Pass an `AbortSignal`, or skip
  fetching during auto-play until it pauses. `drawTree` clears the SVG and rebuilds every node each state, so
  the d3 join (keyed by index) never reuses elements; key by `data.id` and don't clear first. (The `Table.tsx`
  row copy is fixed.)
- [ ] **Bundle size.** The main chunk is ~460 KB minified (~160 KB gzipped) since Plotly and data-forge were
  removed (from ~4.4 MB); Monaco is a separate lazy chunk. Left: `sql.js` imported statically even for CSV users
  (dynamic `import()`, ~14 KB gz); MUI + emotion for a Drawer, a Popover and 12 icons (~39 KB gz);
  react-router for two routes (~14 KB gz); tabs could be split with `React.lazy`.

## Explorer UX

Ideas from reviewing the multi-file ("Follow edits") work, roughly in priority order.

- [x] **Show where each file was worked on in the playback scrubber.** With Follow edits on, the track is
  coloured by file (300 slices, each the file edited most in it), the file list shows each file's colour, and
  hovering the track names the event's file. Up to 8 files get a colour each; with more, the 7 most edited
  do and the rest share grey.
- [x] **Show activity in the file list.** With Follow edits on, files with no edits yet at the current event
  are greyed out and each shows its edits so far (hover for the total; setup events don't count). Not shown
  with Follow edits off, where the timeline is one file.
- [x] **Skip the file-setup events at the start.** Setup rows (`X-FileInit`, or SQLite's `File.Edit` with
  `X-Metadata` `FileInit`) stay on the timeline, so never-edited files can still be opened, but playback starts
  at the first real edit and the file list doesn't count them. `Home` still goes to event 0.
- [x] **Show work sessions and real time.** The playback bar shows the event's date and time and its work
  session (a pause over 10 minutes starts one); `n` / `p` jump between sessions. Possible follow-up: mark the
  session starts on the scrubber.
- [ ] **Click code to see when it was typed.** Clicking a character in the editor jumps to the edit that
  inserted it. `utils/codeProcessModel.ts` may already track which edit inserted each character.
- [ ] **Put the selection in the URL.** Subject, assignment, file and event in the address, so a moment can be
  bookmarked or sent to a colleague (who still needs the same log loaded: logs aren't stored anywhere).
- [ ] **Show `CodeStateSection` as file names in the Table.** With Follow edits on, full paths are cut off
  (`submit/MIPSR…`); show the file name with the path on hover, as the file list does.
- [ ] **The file list is narrow.** At 11rem, long names (`RegisterAllocator.java`, `ExpressionStatement.java`)
  are cut off. Widen it, or make it draggable like the divider between the panels.

## Code process chart correctness

- [x] **Characters dropped from the chart.** Text typed before the first character ever typed, and characters
  deleted from the end of the file once more was typed there, never appeared. The model in
  `utils/codeProcessModel.ts` now keeps sentinels at both ends of its list, so every insert goes the same way:
  directly before the next live character (after any deleted ones there), or at the very end. It matches a
  brute-force reference on 3,000 random logs; the blackjack fixture never hit either bug, so its chart is unchanged.

## Robustness / security

- [ ] **Deeply nested code overflows the stack.** ~5,000 nested parentheses (or a 200,000-term `1+1+...`)
  make the recursive parser throw `StackOverflowError`: the request fails with an empty HTTP 500 after a
  few seconds; the server stays up. Run parsing on threads with a larger stack and turn overflow into a
  clean "nested too deeply" result (state treated as uncompilable). Real student code is nowhere near this.
- [ ] **No authentication.** Anyone who can reach the server can make it build trees (CPU and memory).
  CORS only restricts browsers. If it is ever exposed publicly, put it behind the host's rate limiting or a
  login.

## Code cleanup

- [x] **Dead code in the Java core.** Commented-out code, unused fields and debug helpers (GraphViz output,
  `Trees` pruning, `Node.numInserts`/`numDeletes` and `setNumEdits`, which nothing read) are gone; the trees
  are unchanged (every node, link and flag on all four fixtures). Visibility is now private where possible.
- [x] **SQLite conversion.** `sqliteToProgSnap2.ts` builds only the edit rows the app keeps (it used to build
  `UserActions` rows and unused columns, then discard them).
- [ ] **Typed TypeScript client.** Lightning Server can generate a TypeScript SDK from the endpoint
  definitions; it would replace the hand-written `client/src/utils/treeApi.ts` types.
