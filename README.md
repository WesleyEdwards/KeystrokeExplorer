# KeystrokeExplorer

Explores ProgSnap2-style keystroke logs of student programming sessions, including parse trees for every
intermediate code state (even ones that don't compile).

| Directory | What |
|---|---|
| [`client/`](client/README.md) | React + Vite web app |
| [`server/`](server/README.md) | Tree-building API (Lightning Server / Kotlin, reconstruction in Java) |

`format_keystrokes.ipynb` is a notebook for preparing keystroke data.

To run everything locally: `cd server && ./gradlew run`, then in another terminal
`cd client && npm install && npm run dev` (the dev env already points at `http://localhost:8080`).
