# KeystrokeExplorer client

React + Vite app for exploring ProgSnap2 keystroke logs: replay a student's code, and view the parse trees
the server builds for every code state.

```sh
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
```

`VITE_BACKEND_URL` sets the server the app calls:

- `.env.development` (used by `npm run dev`): `http://localhost:8080`, i.e. `../server` running locally.
- `.env.production` (used by `npm run build`): set it to the deployed server's URL. Left empty, the app
  calls the server on its own origin.

Put machine-specific overrides in `.env.development.local` / `.env.production.local` (git-ignored).
