# Keystroke Explorer client

The web app: replay students' code keystroke by keystroke, browse the edit log, and see how and when it was
written. It runs entirely in the browser. For what it does and how to use it, see the [project README](../README.md) and the [user guide](../docs/user-guide.md).

## Running

Requires Node.js 22.12+.

```sh
npm install
npm run dev         # http://localhost:5173, reloads on save
npm run typecheck   # TypeScript, no emit
npm test            # unit tests (Vitest)
npm run build       # production build in dist/
npm run preview     # serve dist/ locally (http://localhost:4173)
```

## Deploying

`npm run build` writes a static site to `dist/`; serve it from any static host. It is a single-page app with
client-side routes, so the host must serve `index.html` for unknown paths such as `/simple`.

## Code

[docs/architecture.md](../docs/architecture.md#client) maps the source files and explains how the app works.
A few things worth knowing before changing it:

- **Playback state** lives in `components/Data.tsx` (and `SimpleData.tsx`); `hooks/usePlayback.ts` owns
  stepping, replay timing and the hotkeys, which are bound to the window.
- **Monaco is bundled**, not loaded from a CDN: `utils/monaco.ts` configures `@monaco-editor/react` with the
  core editor and highlighting for Python, Java and C only, loaded lazily by `components/Code.tsx`. To highlight another
  language, import its `languages/definitions/*/register` there
  and add its file extension in `components/Code.tsx`.
- **SQLite support** uses sql.js, whose WebAssembly binary `utils/sqliteToProgSnap2.ts` imports from the package.
- **The code process chart** is drawn onto a canvas (`components/CodeProcess.tsx`); React only owns its container.

The tests cover the log and chart models in `utils/`, not the components; check those in the browser.
