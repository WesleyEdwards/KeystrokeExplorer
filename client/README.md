# Keystroke Explorer client

The web app: replay students' code keystroke by keystroke, browse the edit log, and view the parse trees the
[server](../server/README.md) builds for every code state. For what it does and how to use it, see the
[project README](../README.md) and the [user guide](../docs/user-guide.md).

## Running

Requires Node.js 18+.

```sh
npm install
npm run dev         # http://localhost:5173, reloads on save
npm run typecheck   # TypeScript, no emit
npm test            # unit tests (Vitest)
npm run build       # production build in dist/
npm run preview     # serve dist/ locally (http://localhost:4173)
```

For parse trees, run the server too (`cd ../server && ./gradlew run`). Without it, everything except the Tree
tab works; `/simple` is a replay-only view that never calls it.

## Configuration

`VITE_BACKEND_URL` sets the server the app calls:

- `.env.development` (used by `npm run dev`): `http://localhost:8080`, i.e. `../server` running locally.
- `.env.production` (used by `npm run build`): set it to the deployed server's URL. Left empty, the app
  calls the server on its own origin.

Put machine-specific overrides in `.env.development.local` / `.env.production.local` (git-ignored).

The server only accepts requests from origins listed in its `cors.limitToDomains` setting, which by default
covers the dev and preview ports above. Add the deployed client's origin there.

## Deploying

`npm run build` writes a static site to `dist/`; serve it from any static host. It is a single-page app with
client-side routes, so the host must serve `index.html` for unknown paths such as `/simple`.

## Code

[docs/architecture.md](../docs/architecture.md#client) maps the source files and explains how the app and server
split the work. A few things worth knowing before changing it:

- **Playback state** lives in `components/Data.tsx` (and `SimpleData.tsx`); `hooks/usePlayback.ts` owns
  stepping, replay timing and the hotkeys, which are bound to the window.
- **Monaco is bundled**, not loaded from a CDN: `utils/monaco.ts` configures `@monaco-editor/react` with the
  core editor and Python highlighting only, loaded lazily by `components/Code.tsx`. To highlight another
  language, import its `basic-languages/*/…contribution` there.
- **SQLite support** uses sql.js, whose WebAssembly binary is `public/sql-wasm.wasm`. Keep it in step with
  the `sql.js` version in `package.json` when upgrading.
- **The tree view** is drawn imperatively with d3 into `svg#tree` (`components/CollapsibleTreeDraw.ts`), and
  the code process chart onto a canvas (`components/CodeProcess.tsx`); React only owns their containers.
- **The right-hand panel is memoized** (`RightOuterLayer`), so keep its props stable: pass state setters and
  memoized arrays, not new closures or objects each render.

There is no automated test suite for the client yet; run `npm run typecheck` and check changes in the browser.
