import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm-browser.wasm?url";
import { LogRow } from "./progsnap2";

/**
 * Reads a SQLite edit log into ProgSnap2 edit rows, as the CSV loader produces them: one row per file inserting
 * its initial content, then every edit ordered by timestamp. The conversion follows `convert_sqlite.py`.
 */
export async function convertSqliteToRows(file: File, assignmentId: string, subjectId: string): Promise<LogRow[]> {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const db = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
    const query = (sql: string) => db.exec(sql)[0]?.values ?? [];

    const paths = new Map<number, string>();
    const rows: LogRow[] = [];
    const files = query("SELECT * FROM ProjectFiles") as [number, string, string | null][];
    files.sort((a, b) => a[0] - b[0]);
    for (const [id, path, initialContent] of files) {
        const section = path.replace(/^\//, "");
        paths.set(id, section);
        rows.push({
            EventID: id, SubjectID: subjectId, AssignmentID: assignmentId, CodeStateSection: section,
            EventType: "File.Edit", SourceLocation: 0, InsertText: initialContent ?? "", DeleteText: "",
            "X-Metadata": "FileInit", ClientTimestamp: 0,
        });
    }

    const edits = query("SELECT id, insertText, deleteText, sourceLocation, clientTimestamp, projectFile, reverted FROM Edits") as
        [number, string | null, string | null, number, number, number, number][];
    edits.sort((a, b) => a[4] !== b[4] ? a[4] - b[4] : a[3] - b[3]);
    for (const [id, insertText, deleteText, sourceLocation, clientTimestamp, projectFile, reverted] of edits) {
        rows.push({
            EventID: id, SubjectID: subjectId, AssignmentID: assignmentId, CodeStateSection: paths.get(projectFile) ?? "",
            EventType: "File.Edit", SourceLocation: sourceLocation, InsertText: insertText ?? "", DeleteText: deleteText ?? "",
            "X-Metadata": `reverted: ${reverted}`, ClientTimestamp: clientTimestamp,
        });
    }

    db.close();
    return rows;
}
