import { useState } from "react";
import { IDataFrame } from "data-forge";
import { indexTasks, isSqliteFile, loadEditsFiles, reconstructStates, TaskIndex } from "../utils/progsnap2";
import { Edit } from "../utils/types";

const firstKey = (o: object | undefined) => Object.keys(o ?? {})[0] ?? "";

/**
 * The uploaded log and which subject / assignment / file is selected. Choosing a subject or assignment selects
 * the first item below it, and every new file selection is replayed into code states and reported to
 * `onTaskLoaded`.
 */
export function useTaskSelection(onTaskLoaded?: (selection: IDataFrame) => void) {
    const [index, setIndex] = useState<TaskIndex>({});
    const [subject, setSubject] = useState("");
    const [assignment, setAssignment] = useState("");
    const [task, setTask] = useState("");

    const [selection, setSelection] = useState<IDataFrame>();
    const [codeStates, setCodeStates] = useState<string[]>([]);
    const [edits, setEdits] = useState<Edit[]>([]);

    const [loading, setLoading] = useState(false);
    const [estimatedLoadTime, setEstimatedLoadTime] = useState<number | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [fileNames, setFileNames] = useState<string[]>([]);

    // These take the index explicitly so they work right after a new file is indexed, before a re-render.
    const selectTask = (idx: TaskIndex, s: string, a: string, t: string) => {
        setSubject(s);
        setAssignment(a);
        setTask(t);
        const rows = idx[s]?.[a]?.[t];
        if (!rows) return;
        const selected = rows.resetIndex();
        const replayed = reconstructStates(selected);
        setSelection(selected);
        setCodeStates(replayed.codeStates);
        setEdits(replayed.edits);
        onTaskLoaded?.(selected);
    };
    const selectAssignment = (idx: TaskIndex, s: string, a: string) => selectTask(idx, s, a, firstKey(idx[s]?.[a]));
    const selectSubject = (idx: TaskIndex, s: string) => selectAssignment(idx, s, firstKey(idx[s]));

    /** Loads one or more logs (CSV and/or SQLite) as a single dataset, replacing the current one. */
    const loadFiles = async (files: File[]) => {
        if (files.length == 0) return;
        setIndex({});
        selectTask({}, "", "", "");
        setSelection(undefined);
        setCodeStates([]);
        setEdits([]);
        setLoadError(null);
        setLoading(true);
        const csvBytes = files.filter(f => !isSqliteFile(f)).reduce((sum, f) => sum + f.size, 0);
        setEstimatedLoadTime(csvBytes > 0 ? Math.floor(csvBytes * 1.4 / 10000000) : null);
        const names = files.map(f => f.name).join(", ");
        try {
            const idx = indexTasks(await loadEditsFiles(files));
            if (Object.keys(idx).length == 0) throw new Error("no File.Edit events found");
            setIndex(idx);
            setFileNames(files.map(f => f.name));
            selectSubject(idx, firstKey(idx));
        } catch (error) {
            console.error(`Failed to load ${names}:`, error);
            setFileNames([]);
            setLoadError(`Couldn't read ${names}: ${(error as Error)?.message ?? error}`);
        } finally {
            setLoading(false);
            setEstimatedLoadTime(null);
        }
    };

    return {
        subject, subjectList: Object.keys(index),
        assignment, assignmentList: Object.keys(index[subject] ?? {}),
        task, taskList: Object.keys(index[subject]?.[assignment] ?? {}),
        setSubject: (s: string) => selectSubject(index, s),
        setAssignment: (a: string) => selectAssignment(index, subject, a),
        setTask: (t: string) => selectTask(index, subject, assignment, t),
        selection, codeStates, edits,
        loadFiles, loading, estimatedLoadTime, loadError, fileNames,
    };
}
