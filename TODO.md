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
