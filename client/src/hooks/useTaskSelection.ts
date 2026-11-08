import { useCallback, useMemo, useState } from "react";
import { indexTasks, isSqliteFile, loadEditsFiles, LogRow, mergeFiles, reconstructStates, TaskIndex } from "../utils/progsnap2";

/** The object's keys in natural order ("s2" before "s10"), as the pickers and tabs list them. */
const sortedKeys = (o: object | undefined) => Object.keys(o ?? {}).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
/** Returns [key] if [o] has it, else its first key. */
const keyOrFirst = (o: object | undefined, key: string) => o && key in o ? key : sortedKeys(o)[0] ?? "";
const NO_FILES: Record<string, LogRow[]> = {};

/** One event on the timeline: which file it edits, and its position among that file's events. */
type Step = { file: string; local: number };

/**
 * The uploaded log, which subject / assignment / file is selected, and the playback position.
 *
 * Playback runs over a timeline: the selected file's events, or with [followEdits] every file of the
 * assignment interleaved by time. Either way the code shown is one file's, at its position within that file.
 * Choosing a subject or assignment keeps the assignment and file where the new choice has them (else selects the
 * first), and starts playback over.
 */
export function useTaskSelection() {
    const [loaded, setLoaded] = useState<LogRow[]>([]);
    const [index, setIndex] = useState<TaskIndex>({});
    const [subject, setSubject] = useState("");
    const [assignment, setAssignment] = useState("");
    const [chosenFile, setChosenFile] = useState(""); // the file played without followEdits
    const [followEdits, setFollowEdits] = useState(true);
    const [playback, setPlayback] = useState(0);

    const [loading, setLoading] = useState(false);
    const [estimatedLoadTime, setEstimatedLoadTime] = useState<number | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [fileNames, setFileNames] = useState<string[]>([]);

    const files = index[subject]?.[assignment] ?? NO_FILES;
    const replays = useMemo(() => Object.fromEntries(Object.entries(files).map(([f, rows]) => [f, reconstructStates(rows)])), [files]);

    const logOrder = useMemo(() => new Map(loaded.map((row, i) => [row, i])), [loaded]);
    const project = useMemo(() => {
        const rows = mergeFiles(Object.values(files), logOrder);
        const steps: Step[] = [];
        const at: Record<string, number[]> = {}; // file → the timeline position of each of its events
        rows.forEach((row, i) => {
            const file = String(row.CodeStateSection);
            steps.push({ file, local: (at[file] ??= []).push(i) - 1 });
        });
        return { rows, steps, at };
    }, [files, logOrder]);
    const single = useMemo(() => {
        const rows = files[chosenFile] ?? [];
        return { rows, steps: rows.map((_, local): Step => ({ file: chosenFile, local })) };
    }, [files, chosenFile]);

    const timeline = followEdits ? project : single;
    const { file, local } = timeline.steps[playback] ?? { file: chosenFile, local: 0 };

    const selectAssignment = (s: string, a: string, idx = index) => {
        setSubject(s);
        setAssignment(a);
        setChosenFile(keyOrFirst(idx[s]?.[a], chosenFile));
        setPlayback(0);
    };
    // Claude: keeping the assignment lets you compare students on the same one.
    const selectSubject = (s: string, idx = index) => selectAssignment(s, keyOrFirst(idx[s], assignment), idx);

    /** Shows [f]: on its own from the start, or when following the project, at its latest event so far (else its first). */
    const selectFile = (f: string) => {
        if (!followEdits) {
            setChosenFile(f);
            setPlayback(0);
            return;
        }
        const at = project.at[f] ?? [];
        setPlayback(at.findLast(i => i <= playback) ?? at[0] ?? playback);
    };

    /** Switches timelines, staying on the same event. */
    const toggleFollowEdits = () => {
        if (followEdits) {
            setChosenFile(file);
            setPlayback(local);
        } else {
            setPlayback(project.at[file]?.[local] ?? 0);
        }
        setFollowEdits(!followEdits);
    };

    // Stable between steps within a file, so memoized panels don't re-render on hover.
    const setFilePlayback = useCallback(
        (state: number) => setPlayback(followEdits ? project.at[file]?.[state] ?? 0 : state),
        [followEdits, project, file]);

    /** Loads one or more logs (CSV and/or SQLite) as a single dataset, replacing the current one. */
    const loadFiles = async (newFiles: File[]) => {
        if (newFiles.length == 0) return;
        setLoaded([]);
        setIndex({});
        selectAssignment("", "", {});
        setLoadError(null);
        setLoading(true);
        const csvBytes = newFiles.filter(f => !isSqliteFile(f)).reduce((sum, f) => sum + f.size, 0);
        setEstimatedLoadTime(csvBytes > 0 ? Math.floor(csvBytes * 1.4 / 10000000) : null);
        const names = newFiles.map(f => f.name).join(", ");
        try {
            const rows = await loadEditsFiles(newFiles);
            const idx = indexTasks(rows);
            if (Object.keys(idx).length == 0) throw new Error("no File.Edit events found");
            setLoaded(rows);
            setIndex(idx);
            setFileNames(newFiles.map(f => f.name));
            selectSubject(sortedKeys(idx)[0], idx);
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
        subject, subjectList: sortedKeys(index), setSubject: (s: string) => selectSubject(s),
        assignment, assignmentList: sortedKeys(index[subject]), setAssignment: (a: string) => selectAssignment(subject, a),
        files, fileList: sortedKeys(files), selectFile,
        followEdits, toggleFollowEdits,
        /** The events played through, and the position among them. */
        timeline: timeline.rows, steps: timeline.steps, playback, setPlayback,
        /** The file on screen: its events, its replayed states, and the position among them. */
        file, fileRows: files[file] ?? [], codeStates: replays[file]?.codeStates ?? [], edits: replays[file]?.edits ?? [],
        filePlayback: local, setFilePlayback,
        /** Every edit of the current log, in log order (a new array per load). */
        loaded, loadFiles, loading, estimatedLoadTime, loadError, fileNames,
    };
}
