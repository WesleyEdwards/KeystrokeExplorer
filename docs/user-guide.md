# User guide

How to load data into Keystroke Explorer and read each of its views. For running the app, see the
[README](../README.md#quick-start); for the file formats, see [data-format.md](data-format.md).

- [Loading logs](#loading-logs)
- [The code panel and playback](#the-code-panel-and-playback)
- [Table](#table)
- [Code Process](#code-process)
- [Schedule](#schedule)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [The replay-only view](#the-replay-only-view)

## Loading logs

![The start screen](images/open-logs.png)

Drop one or more logs anywhere on the page, or use **Choose files** / **Open logs**. ProgSnap2 CSVs and
SQLite logs (`.sqlite`, `.db`) can be mixed; everything you open at once becomes one dataset, replacing the
previous one. Loading happens in the browser, and a large CSV can take a few seconds.

Once loaded, the top bar has two pickers, sorted naturally (`s2` before `s10`):

- **Subject**: the student (`SubjectID`; for a SQLite log, the file name). The arrows beside it step to the
  previous or next student, and the count shows where you are.
- **Assignment**: `AssignmentID`. Hidden for SQLite logs, which record no assignment.

A picker with only one choice shows just its value. Changing the subject keeps the same assignment (and file)
if the new student has it, so you can compare students on one assignment. The text beside **Open logs** says
which logs are loaded; hover it for their names.

When an assignment has several files (`CodeStateSection`), they're listed to the left of the code, grouped by
folder (hover a name for the full path). Drag the list's right edge to widen it (remembered in this browser);
double-click the edge to reset it. With **Replay: All files** (at the right of the code panel's header; the
default) playback runs through every file's
edits in the order they happened (by `ClientTimestamp`, or log order if any edit has no timestamp), and the code
panel switches to whichever file was just edited. The playback bar's track is then coloured
by the file edited at each point (the dots in the file list are the key; with more than 6 files the 5 most
edited get colours and the rest are grey), and hovering it names the event and its file. The file list also shows how many edits each file has had so
far, and greys out files not edited yet. Clicking a file jumps
to that file's latest edit so far (or
its first, if it hasn't been edited yet). With **This file**, only the open file's edits are
replayed. Switching between the two stays on the same edit.

Changing the subject, assignment or file (with **This file** chosen) resets playback to the start.

With **All files** chosen, the [Table](#table) lists every file's events (with a `CodeStateSection` column), while
the [Code Process](#code-process) tab shows the file on screen at its own position.

If a file can't be read, or has no `File.Edit` events, the start screen shows why.

The address bar keeps the subject, assignment, file, event and **Replay** choice
(`?subject=…&assignment=…&file=…&event=…&follow=…`), so you can bookmark a moment or send it to a colleague.
Logs aren't stored anywhere, so opening the link shows the start screen; once the same log is loaded, it opens at
that moment. The link contains the `SubjectID`, so treat it like the data when sharing it.

## The code panel and playback

The left panel shows the file as it was after the current event. On a wide screen, drag the divider between
the two panels to resize them (remembered in this browser); double-click it to go back to the default split.

- The header says what the current edit did (and, for a single-file assignment, names the file): `− (` for a deletion, `+ self.num` for an
  insertion, then the character offset where it happened. Spaces show as `·` and newlines as `↵`.
- In the code, the line of the current edit has a pale green band, inserted text is green, and a red bar marks
  where text was deleted.
- **Click a character** to jump to the edit that typed it. Selecting text doesn't jump.

The **playback bar** underneath has buttons for first event, previous, play/pause, next and last event, a
scrubber, and the position as `event / last event`. Events are numbered from 0, in timeline order. If the log
has timestamps, the line under the position gives the event's date and time and which **work session** it is
in: a new session starts after a pause of more than 10 minutes, and `n` / `p` jump between sessions.

Some logs start each file with a setup event that only loads its starting contents (`X-FileInit`, or a SQLite
log's `FileInit` rows). Playback starts after them, at the first real edit; `Home` still goes back to event 0.
They aren't counted as edits in the file list, and they show "starting contents" instead of a time.

### Replay speed

The speed button at the right end of the playback bar (it reads e.g. `10× real time`) chooses how auto-replay is
paced:

- **Real timing** waits as long as the student did between edits, divided by the speed-up (1× to 100×). Pauses
  are capped at 3 s of replay time, so long breaks don't stall playback, and replay never goes faster than 60
  events a second. It needs `ClientTimestamp`; logs without usable timestamps always use a fixed rate.
- **Fixed rate** steps at the same pace whatever the timestamps say, from 1 to 60 events a second.

`]` and `[` speed up and slow down within the current mode, even while playing. Your choice is remembered in
this browser. Replay stops at the last event; pressing play there starts again from the beginning.

## Table

![The table next to the code](images/explorer-table.png)

The table lists every event of the file (with **All files**, of every file, and a `CodeStateSection` column
showing each file's name; hover it for the full path): its position (`#`), and the log's `EventID`, `EventType`,
`SourceLocation`, `InsertText`, `DeleteText`, `ClientTimestamp`, `X-Compilable` and `X-Metadata` columns (those
that exist in the data). Inserted text is green and deleted text red, with whitespace made visible;
`X-Compilable` shows as a green or red dot, and `ClientTimestamp` as a time in your browser's time zone
(hover it for the value in the log). Hover a cut-off cell to see all of it. When the panel is too narrow
for every column, the least important are hidden first: `X-Metadata`, `EventType`, `EventID`,
`ClientTimestamp`, `X-Compilable`, `CodeStateSection`, then `SourceLocation`.

- **Click a row** to jump to that event.
- **Scroll freely** to look around. If the current event scrolls out of view, a **Jump to current event**
  button brings it back.
- **When playback starts** the current event snaps to the middle and stays there while playing. When paused,
  stepping only scrolls the table if the current event would otherwise be off-screen.

## Code Process

![The code process chart](images/explorer-code-process.png)

The Code Process tab draws the whole session at once:

- **Across** (left to right): every character ever typed, in document order, *including* characters that were
  later deleted, which keep their place.
- **Down**: time, as event number, from the first event at the top to the last at the bottom.
- **Each blue bar** is one character, spanning the events during which it existed. **Red ticks** mark where it
  was typed and where it was deleted.
- **The left edge** shows whether the code compiled at each event (green or red), when the log has
  `X-Compilable`.
- **The amber line** is the current event. Click anywhere on the chart to jump to that event, or drag up and
  down to run through the edits, with the code following along.

Reading it:

- Bars that reach the bottom are code that survived into the final version; short bars are text typed and then
  deleted.
- A diagonal staircase means the code was written top to bottom; new columns appearing in the middle late in
  the session mean the student went back and edited earlier code.
- Clusters of short bars show rework: typing, deleting and retyping in the same place.

Where text is typed next to deleted characters, it goes after them: new text sits directly before the
character that follows it in the file (or at the far right, when typed at the end).

## Schedule

The Schedule tab shows when the student worked, using the same work sessions as `n` / `p` (a pause of more
than 10 minutes starts a new one). With **All files** chosen it covers the whole assignment, otherwise the open file.

- **Totals:** time worked (the sessions' lengths added up), the number of sessions, and how many of the days
  from the first session to the last had any work.
- **The chart** has a row per day worked and runs across the hours of the day that any work falls in. Each bar
  is a session (one running past midnight continues on the next day's row). The darker bar is the session of
  the current event, and an amber line marks the current event's time.
- **The session list** gives each session's day, start and end time, length and number of edits.

Click the chart to jump to the edit at that time, or drag across it to run through the edits, with the code
following along; moving up or down goes to another day. Where there was no work, it stays on the last edit before
the gap. Click a row of the session list to jump to that session's first event.

Hover a bar or a row to describe that session. Times are in your browser's time zone, and setup events aren't
part of any session. Logs without timestamps have no schedule.

## Keyboard shortcuts

They work anywhere on the page, except while a dropdown has focus. In the editor, the arrow keys,
`Home` and `End` move the editor's cursor instead.

| Keys | Action |
|---|---|
| `f` or `→` | Next event |
| `d` or `←` | Previous event |
| `F` / `D` | Forward / back 10 events |
| `Home` / `End` | First / last event |
| `Space` | Play / pause |
| `]` / `[` | Replay faster / slower |
| `n` / `p` | Next work session / start of this (or the previous) one |

The keyboard icon at the top right of the panel lists them too.

## The replay-only view

`/simple` (e.g. http://localhost:5173/simple) shows just the code panel and playback, full width, for
example to skim through sessions quickly.
