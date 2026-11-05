# Data format

Keystroke Explorer reads ProgSnap2 CSVs and SQLite edit logs. Both are parsed in the browser into the same rows,
which are then grouped into *tasks*: one student's edits to one file of one assignment. Each task is replayed
on its own, in the order its rows appear.

## ProgSnap2 CSV

A [ProgSnap2](https://cssplice.github.io/progsnap2/) main event table, with a header row. Only rows whose
`EventType` is `File.Edit` or `X-FileInit` are used; other events are ignored.

| Column | Required | Use |
|---|---|---|
| `SubjectID` | yes | The student. Groups rows into tasks and fills the **Subject** picker. |
| `AssignmentID` | yes | Groups rows into tasks; the **Assignment** picker. |
| `CodeStateSection` | yes | The file within the assignment; the **File** picker. |
| `EventType` | yes | `File.Edit` or `X-FileInit` rows are replayed. |
| `SourceLocation` | yes | Character offset (UTF-16 code units, from 0) where the edit happens. Empty means the start of the file. |
| `InsertText` | yes | Text inserted at `SourceLocation`. Empty for a pure deletion. |
| `DeleteText` | yes | Text deleted at `SourceLocation`, before inserting. Only its length is used. |
| `ClientTimestamp` | no | When the edit happened, for [real-timing playback](user-guide.md#replay-speed): a number of milliseconds, or an ISO 8601 date-time. Without it, playback uses a fixed rate. |
| `X-Compilable` | no | `1`/`0` (or `true`/`false`): whether the code compiles after this edit. See [below](#x-compilable). |
| `EventID`, `X-Metadata` | no | Shown in the table. |

Each edit applies to the code produced by the previous one, so a task's rows must be in chronological order:
the app doesn't sort them. Rows from one task can be interleaved with other tasks' rows. An edit that reaches
past the end of the code (usually rows out of order, or two tasks sharing ids) makes the server reject the
task with `invalid-edit`; the replay itself carries on.

`InsertText` and `DeleteText` are always read as text, so an inserted `1` stays the string `"1"`. Other
columns are typed automatically: numbers become numbers and ISO dates become dates.

A minimal file, which replays to `def f():` / `    return 1`:

```csv
EventID,SubjectID,AssignmentID,CodeStateSection,EventType,SourceLocation,InsertText,DeleteText,ClientTimestamp
0,s01,hw1,main.py,X-FileInit,0,"def f():
    pass
",,2024-03-01T12:00:00Z
1,s01,hw1,main.py,File.Edit,18,"    return 1
",,2024-03-01T12:00:04.120Z
2,s01,hw1,main.py,File.Edit,9,,"    pass
",2024-03-01T12:00:06.800Z
```

### X-Compilable

`X-Compilable` tells the tree server which states to parse:

- `1` / `true`, or the column missing: the server parses the state with its Python 3 grammar. If that fails,
  the state is treated as not compiling.
- `0` / `false`: the server skips parsing and treats the state as not compiling, so it gets a
  [bridging tree](user-guide.md#tree) if possible.

Precomputing the column is optional, but it saves the server from attempting to parse every broken
intermediate state, and lets the [code process chart](user-guide.md#code-process) show where the code compiled.

[`format_keystrokes.ipynb`](../format_keystrokes.ipynb) computes it: it replays each task and records whether
Python's own `compile()` accepts the code after every edit. To use it, set `fileName` and `outFileName` in its
second cell and run all cells (it can take a while on a large file). It also fills empty `SourceLocation`s with
0 and adds `FileID` and index columns, which the app ignores. Note that `compile()` runs under the notebook's
Python version, while the server's grammar is its own Python 3 grammar, so the two can disagree at the edges.

## SQLite edit logs

`.sqlite` and `.db` files, as recorded by an editor plugin, one student session per file. The subject is the
file name without its extension, and the assignment is always `assignment`.

The app reads three tables:

| Table | Columns read | Becomes |
|---|---|---|
| `ProjectFiles` | the first three columns, in order: id, path, initial content | One `X-FileInit`-style row per file, inserting its initial content at the start, with timestamp 0. The path (without a leading `/`) is the `CodeStateSection`. |
| `Edits` | `id`, `insertText`, `deleteText`, `sourceLocation`, `clientTimestamp`, `projectFile`, `reverted` | `File.Edit` rows for the file `projectFile` refers to. `reverted` goes into `X-Metadata`; reverted edits are still replayed. |
| `UserActions` | `id`, `clientTimestamp`, `name`, `metadata` | `X-UserAction` rows, which replay ignores. |

Edits and actions are sorted by `clientTimestamp` (then `sourceLocation`), which is treated as milliseconds.
The conversion mirrors `convert_sqlite.py`, the script that exports these logs to ProgSnap2 CSV.

SQLite files are read with [sql.js](https://sql.js.org/), whose WebAssembly binary is served from
`client/public/sql-wasm.wasm`.
