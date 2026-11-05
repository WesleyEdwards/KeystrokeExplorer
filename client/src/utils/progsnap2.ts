// Loading ProgSnap2 edit logs and replaying them into code states.
import { DataFrame, IDataFrame } from "data-forge";
import { parse } from "papaparse";
import { convertSqliteToDataFrame } from "./sqliteToProgSnap2";
import { Edit } from "./types";

/** subject → assignment → file (CodeStateSection) → that file's edit rows. Keys are strings, as in the dropdowns. */
export type TaskIndex = Record<string, Record<string, Record<string, IDataFrame>>>;

const isEditRow = (row: any) => row.EventType == "File.Edit" || row.EventType == "X-FileInit";

/** SQLite logs don't record the assignment; they all go under this one. */
export const SQLITE_ASSIGNMENT = "assignment";

export const isSqliteFile = (file: File) => /\.(sqlite|db)$/.test(file.name);

/**
 * Reads ProgSnap2 CSVs and/or SQLite edit logs, keeping only the edit rows. A SQLite log holds one student's
 * session and records no IDs, so its subject is the file name (minus the extension).
 */
export async function loadEditsFiles(files: File[]): Promise<IDataFrame> {
    const frames = await Promise.all(files.map(file => isSqliteFile(file)
        ? convertSqliteToDataFrame(file, SQLITE_ASSIGNMENT, file.name.replace(/\.(sqlite|db)$/, ""))
        : loadCsv(file)));
    return frames.length == 1 ? frames[0] : DataFrame.concat(frames).resetIndex();
}

async function loadCsv(file: File): Promise<IDataFrame> {
    const { data } = parse(await file.text(), {
        delimiter: ",",
        header: true,
        skipEmptyLines: true,
        // Keep edit text as typed (an inserted "1" must stay a string); type every other column.
        dynamicTyping: (header) => header != "DeleteText" && header != "InsertText",
    });
    return new DataFrame(data).where(isEditRow);
}

export function indexTasks(edits: IDataFrame): TaskIndex {
    const index: TaskIndex = {};
    edits.groupBy(row => row.SubjectID).forEach(subject =>
        subject.groupBy(row => row.AssignmentID).forEach(assignment =>
            assignment.groupBy(row => row.CodeStateSection).forEach(task => {
                const { SubjectID, AssignmentID, CodeStateSection } = task.first();
                ((index[SubjectID] ??= {})[AssignmentID] ??= {})[CodeStateSection] = task;
            })));
    return index;
}

/** Applies each edit in turn; codeStates[i] is the file's contents after edit i. */
export function reconstructStates(selection: IDataFrame): { codeStates: string[]; edits: Edit[] } {
    const codeStates: string[] = [];
    const edits: Edit[] = [];
    let state = "";
    selection.forEach((row: any) => {
        const location = row.SourceLocation;
        const insertText = row.InsertText != null ? String(row.InsertText) : "";
        const deleteText = row.DeleteText != null ? String(row.DeleteText) : "";
        state = state.slice(0, location) + insertText + state.slice(location + deleteText.length);
        codeStates.push(state);
        edits.push(new Edit(location, insertText, deleteText));
    });
    return { codeStates, edits };
}
