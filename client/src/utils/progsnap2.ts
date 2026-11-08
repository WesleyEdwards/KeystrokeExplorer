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
        const location = row.SourceLocation;
        const insertText = row.InsertText != null ? String(row.InsertText) : "";
        const deleteText = row.DeleteText != null ? String(row.DeleteText) : "";
        state = state.slice(0, location) + insertText + state.slice(location + deleteText.length);
        codeStates.push(state);
        edits.push(new Edit(location, insertText, deleteText));
    });
    return { codeStates, edits };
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

/**
 * Interleaves the files' edit rows into one timeline, earliest first, keeping each file's rows in their own order.
 *
 * Rows are ordered by [rowTime], or by their position in [logOrder] if any row has no usable timestamp.
 */
export function mergeFiles(files: LogRow[][], logOrder: Map<LogRow, number>): LogRow[] {
    const total = files.reduce((sum, rows) => sum + rows.length, 0);
    const byTime = files.every(rows => rows.every(row => Number.isFinite(rowTime(row))));
    const key = (row: LogRow) => byTime ? rowTime(row) : logOrder.get(row)!;

    const merged: LogRow[] = [];
    const next = files.map(() => 0); // each file's first row not yet merged
    while (merged.length < total) {
        let earliest = -1;
        files.forEach((rows, f) => {
            if (next[f] < rows.length && (earliest < 0 || key(rows[next[f]]) < key(files[earliest][next[earliest]]))) earliest = f;
        });
        merged.push(files[earliest][next[earliest]++]);
    }
    return merged;
}
