// Loading ProgSnap2 edit logs and replaying them into code states.
import { parse } from "papaparse";
import { convertSqliteToRows } from "./sqliteToProgSnap2";
import { Edit } from "./types";

/**
 * One ProgSnap2 event, keyed by column name (`SubjectID`, `SourceLocation`, `InsertText`, ...). Columns are as
 * the CSV or SQLite log had them; `InsertText` and `DeleteText` are always strings when present.
 */
export type LogRow = Record<string, any>;

/** subject → assignment → file (CodeStateSection) → that file's edit rows, in log order. Keys are strings, as in the dropdowns. */
export type TaskIndex = Record<string, Record<string, Record<string, LogRow[]>>>;

export const isEditRow = (row: LogRow) => row.EventType == "File.Edit" || row.EventType == "X-FileInit";

/**
 * Returns whether [row] only sets up a file's starting contents rather than being a student's edit: an
 * `X-FileInit` row, or a `File.Edit` with `X-Metadata` `FileInit` (as SQLite logs and their CSV exports mark it).
 * Its timestamp means nothing (usually 0).
 */
export const isSetupRow = (row: LogRow) => row.EventType == "X-FileInit" || row["X-Metadata"] == "FileInit";

/** Returns whether an `X-Compilable` cell says the code compiled, or null if the cell is empty or missing. */
export const parseCompilable = (value: unknown): boolean | null =>
    value == null || value === "" ? null : ["1", "true"].includes(String(value).toLowerCase());

/** SQLite logs don't record the assignment; they all go under this one. */
export const SQLITE_ASSIGNMENT = "assignment";

export const isSqliteFile = (file: File) => /\.(sqlite|db)$/.test(file.name);

/**
 * Reads ProgSnap2 CSVs and/or SQLite edit logs, keeping only the edit rows. A SQLite log holds one student's
 * session and records no IDs, so its subject is the file name (minus the extension).
 */
export async function loadEditsFiles(files: File[]): Promise<LogRow[]> {
    const perFile = await Promise.all(files.map(file => isSqliteFile(file)
        ? convertSqliteToRows(file, SQLITE_ASSIGNMENT, file.name.replace(/\.(sqlite|db)$/, ""))
        : loadCsv(file)));
    return perFile.flat();
}

async function loadCsv(file: File): Promise<LogRow[]> {
    const { data } = parse<LogRow>(await file.text(), {
        delimiter: ",",
        header: true,
        skipEmptyLines: true,
        // Keep edit text as typed (an inserted "1" must stay a string); type every other column.
        dynamicTyping: (header) => header != "DeleteText" && header != "InsertText",
    });
    return data.filter(isEditRow);
}

/** Groups edit rows into tasks, keeping each task's rows in log order. */
export function indexTasks(edits: LogRow[]): TaskIndex {
    const index: TaskIndex = {};
    for (const row of edits) {
        ((index[row.SubjectID] ??= {})[row.AssignmentID] ??= {})[row.CodeStateSection] ??= [];
        index[row.SubjectID][row.AssignmentID][row.CodeStateSection].push(row);
    }
    return index;
}

/** Applies each edit in turn; codeStates[i] is the file's contents after edit i. */
export function reconstructStates(selection: LogRow[]): { codeStates: string[]; edits: Edit[] } {
    const codeStates: string[] = [];
    const edits: Edit[] = [];
    let state = "";
    selection.forEach(row => {
        const location = row.SourceLocation ?? 0; // an empty cell means the start of the file
        const insertText = row.InsertText != null ? String(row.InsertText) : "";
        const deleteText = row.DeleteText != null ? String(row.DeleteText) : "";
        state = state.slice(0, location) + insertText + state.slice(location + deleteText.length);
        codeStates.push(state);
        edits.push(new Edit(location, insertText, deleteText));
    });
    return { codeStates, edits };
}

/** Returns, for each character of the code after edit [state], the index of the edit that inserted it. */
export function insertedBy(edits: Edit[], state: number): number[] {
    let owners: number[] = [];
    for (let i = 0; i <= state; i++) {
        const { location, insertText, deleteText } = edits[i];
        owners = owners.slice(0, location).concat(new Array<number>(insertText.length).fill(i), owners.slice(location + deleteText.length));
    }
    return owners;
}

/**
 * Returns when [row]'s event happened, in ms, or `NaN` if the log doesn't say. Numbers are taken as milliseconds
 * (as the SQLite converter writes them); ProgSnap2's ISO 8601 dates arrive as Dates (Papa's dynamicTyping
 * converts them) or as strings.
 */
export function rowTime(row: LogRow): number {
    const t = row.ClientTimestamp;
    if (typeof t == "number") return t;
    if (t instanceof Date) return t.getTime();
    return typeof t == "string" && t.trim() != "" ? Date.parse(t) : NaN;
}

/** One event on a timeline: which file it edits, its position among that file's events, and whether it [isSetupRow]. */
export type Step = { file: string; local: number; setup: boolean };

/**
 * Interleaves the [files]' edit rows into one timeline, earliest first, keeping each file's rows in their own order.
 *
 * Rows are ordered by [rowTime], or by their position in [logOrder] if any row has no usable timestamp; rows at
 * the same time also go in log order. Returns the merged rows, each one's [Step], and for each file the timeline
 * position of each of its rows.
 */
export function mergeFiles(files: Record<string, LogRow[]>, logOrder: Map<LogRow, number>) {
    const lists = Object.values(files);
    const byTime = lists.every(rows => rows.every(row => Number.isFinite(rowTime(row))));
    const before = (a: LogRow, b: LogRow) => byTime && rowTime(a) != rowTime(b)
        ? rowTime(a) < rowTime(b)
        : logOrder.get(a)! < logOrder.get(b)!;

    const total = lists.reduce((sum, rows) => sum + rows.length, 0);
    const rows: LogRow[] = [];
    const next = lists.map(() => 0); // each file's first row not yet merged
    while (rows.length < total) {
        let earliest = -1;
        lists.forEach((list, f) => {
            if (next[f] < list.length && (earliest < 0 || before(list[next[f]], lists[earliest][next[earliest]]))) earliest = f;
        });
        rows.push(lists[earliest][next[earliest]++]);
    }

    const steps: Step[] = [];
    const at: Record<string, number[]> = {};
    rows.forEach((row, i) => {
        const file = String(row.CodeStateSection);
        steps.push({ file, local: (at[file] ??= []).push(i) - 1, setup: isSetupRow(row) });
    });
    return { rows, steps, at };
}

/** A pause longer than this (ms) between two edits starts a new work session. */
export const SESSION_GAP = 10 * 60 * 1000;

/** A stretch of work: [first] and [last] are row indices, the times are in ms. */
export type WorkSession = { first: number; last: number; startTime: number; endTime: number; edits: number };

/**
 * Splits [rows] into work sessions: runs of edits with no pause longer than [SESSION_GAP].
 *
 * Setup events ([isSetupRow]) belong to no session. Returns an empty list if any edit has no usable timestamp.
 */
export function workSessions(rows: LogRow[]): WorkSession[] {
    const sessions: WorkSession[] = [];
    for (let i = 0; i < rows.length; i++) {
        if (isSetupRow(rows[i])) continue;
        const time = rowTime(rows[i]);
        if (!Number.isFinite(time)) return [];
        const current = sessions.at(-1);
        if (current && time - current.endTime <= SESSION_GAP) {
            current.last = i;
            current.endTime = Math.max(current.endTime, time);
            current.edits++;
        } else {
            sessions.push({ first: i, last: i, startTime: time, endTime: time, edits: 1 });
        }
    }
    return sessions;
}
