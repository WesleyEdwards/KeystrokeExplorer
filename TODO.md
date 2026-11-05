# TODO

Follow-ups from the server cleanup, roughly in priority order. Run `./gradlew test` (in `server/`) before
and after anything that touches tree building: the golden tests catch any change to the trees produced.

## Research method

- [ ] **States before the first compilable one never get a tree.** The derivation only works forward from
  a compilable state, so when the starter code itself doesn't parse (e.g. stub methods with only comments
  and no `pass`), every state up to the first compilable one stays UNCOMPILABLE. In the blackjack sample
  that is ~1,000 of 1,340 states. Options: derive backwards from the first compilable state (changes the
  method; decide with the advisor), and/or put `pass` in starter-code stubs for future assignments.
- [ ] **`successRate` is misleading.** It only counts states where derivation *failed*, so a log where
  nothing parses reports 100%. Report coverage instead: parsed / derived / no tree.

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
- [ ] `Node.numInserts` / `numDeletes` (computed by `setNumEdits`) are never read outside a debug `toString`.
  Now cheap, but remove them or expose them if they are wanted for analysis.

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
- [ ] **Tree fetching and drawing.** Each step makes up to two requests (state tree + `trackNode`); superseded
  ones are ignored but never aborted, so auto-play queues work on the server. Pass an `AbortSignal`, or skip
  fetching during auto-play until it pauses. `drawTree` clears the SVG and rebuilds every node each state, so
  the d3 join (keyed by index) never reuses elements; key by `data.id` and don't clear first. (The `Table.tsx`
  row copy is fixed.)
- [ ] **Bundle size.** The main chunk is ~460 KB minified (~160 KB gzipped) since Plotly and data-forge were
  removed (from ~4.4 MB); Monaco is a separate lazy chunk. Left: `sql.js` imported statically even for CSV users
  (dynamic `import()`, ~14 KB gz); MUI + emotion for a Drawer, a Popover and 12 icons (~39 KB gz);
  react-router for two routes (~14 KB gz); tabs could be split with `React.lazy`.

## Code process chart correctness

Found while rewriting the chart model; the rewrite reproduces both on purpose, so fixing them changes the chart.
Both are marked with comments in `utils/codeProcessModel.ts`.

- [ ] **Typing before the first character ever typed drops it from the chart.** Inserting at the start of the
  file, ahead of the list's `head`, links the new characters in front of it but never moves `head`, so the
  traversal from `head` never reaches them (e.g. adding an import above existing code).
- [ ] **Characters deleted from the end of the file drop out once more is typed there.** Typing at the end
  sets `tail.next` on the last live character, overwriting the link to any deleted characters after it.

## Robustness / security

- [ ] **Deeply nested code overflows the stack.** ~5,000 nested parentheses (or a 200,000-term `1+1+...`)
  make the recursive parser throw `StackOverflowError`: the request fails with an empty HTTP 500 after a
  few seconds; the server stays up. Run parsing on threads with a larger stack and turn overflow into a
  clean "nested too deeply" result (state treated as uncompilable). Real student code is nowhere near this.
- [ ] **No authentication.** Anyone who can reach the server can make it build trees (CPU and memory).
  CORS only restricts browsers. If it is ever exposed publicly, put it behind the host's rate limiting or a
  login.

## Code cleanup

- [ ] **Dead code in the Java core.** `Reconstruction.java` has ~130 commented-out lines of 1,522, plus
  unused debug helpers (`Trees.checkEqual`, `Trees.outputGraphViz`, `Reconstruction.debug`, file writers,
  `Node.toDot`). Safe to remove with the golden tests in place.
- [ ] **Typed TypeScript client.** Lightning Server can generate a TypeScript SDK from the endpoint
  definitions; it would replace the hand-written `client/src/utils/treeApi.ts` types.
- [ ] Client: `sqliteToProgSnap2.ts` has 2 TypeScript errors and hard-codes `assignment_0` / `student`
  as the assignment and subject; `Data.tsx` starts with a placeholder subject list `['', 'test1', 'test2']`.
- [ ] Client: mixed `.jsx`/`.tsx`; `Data.tsx`, `SimpleData.tsx` and `Tree.tsx` are large and could be split.
- [ ] Pruned tree sizes in the summary are computed before sibling combining; with "auto combine" on, the
  old client counted the combined "..." nodes too. Only matters if those sizes are used for analysis.
