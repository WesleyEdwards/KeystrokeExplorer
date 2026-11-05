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

- [ ] **Parsing is slow.** Reconstruction takes ~21 s for the 1,340-edit blackjack log (store + summary add
  ~2.7 s). Try ANTLR two-stage parsing (SLL prediction with `BailErrorStrategy`, falling back to LL only on
  failure), which is commonly several times faster; the golden tests verify nothing changes.
- [ ] Building the `TreeStore` takes ~2.4 s for 2.2M nodes; could be trimmed if it matters.

## Client performance

- [x] **Every playback step and hover re-rendered the whole app.** `RightOuterLayer` is now memoized (all its
  props are stable apart from `playback`), so hovering a tree node only re-renders `Data`, `LeftHeader` and
  `Code`; `TreeSizeChart` memoizes its traces and min/max (no more `Math.min(...sizes)`, which overflows the
  stack on long logs). Still open: `LeftHeader` re-renders on hover because `useTaskSelection` returns a new
  object each render (cheap today), and each step still makes Plotly relayout to move its playbar line.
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
- [ ] **Loading blocks the main thread.** `file.text()` + synchronous Papa `parse` + `groupBy` indexing all run
  on the UI thread, freezing the spinner. Use Papa's `worker: true` or do the load and index in a Web Worker.
  The `where(isEditRow)` frame is lazy and refilters on every pass; `.bake()` it once.
- [ ] **Tree fetching and drawing.** Each step makes up to two requests (state tree + `trackNode`); superseded
  ones are ignored but never aborted, so auto-play queues work on the server. Pass an `AbortSignal`, or skip
  fetching during auto-play until it pauses. `drawTree` clears the SVG and rebuilds every node each state, so
  the d3 join (keyed by index) never reuses elements; key by `data.id` and don't clear first. `Table.tsx` copies
  every row (`withSeries(...).toArray()`) just to add an index column.
- [ ] **Bundle size** (~4.4 MB minified, one chunk). All of `plotly.js` for one line chart (use
  `plotly.js-basic-dist` or a small d3 line); `sql.js` + wasm imported statically even for CSV users (dynamic
  `import()`); MUI for one Drawer and four icons; tabs could be split with `React.lazy`.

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
