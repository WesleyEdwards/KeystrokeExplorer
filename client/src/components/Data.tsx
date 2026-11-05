import { useMemo, useRef, useState } from "react";
import type { editor } from "monaco-editor";
import { IDataFrame } from "data-forge";

import TopBar from "./TopBar";
import RightOuterLayer from "./RightOuterLayer";
import CodePanel from "./CodePanel";
import Spinner from "./Spinner";
import { DropTarget, EmptyState } from "./DropZone";
import { buildTrees, BuildTreesRequest, TreeSessionClient } from "../utils/treeApi";
import { CodeHighlight } from "../utils/types";
import { useTaskSelection } from "../hooks/useTaskSelection";
import { usePlayback } from "../hooks/usePlayback";

/** Interprets a ProgSnap2 X-Compilable cell; null when the dataset has no value, so the server decides. */
const parseCompilable = (value: unknown): boolean | null => {
    if (value === true || value === 1 || value === "1" || value === "true" || value === "True") return true;
    if (value === false || value === 0 || value === "0" || value === "false" || value === "False") return false;
    return null;
};

/** Reduces a ProgSnap2 edit row to what the server's /buildTrees endpoint needs. */
const toServerEdit = (row: any): BuildTreesRequest["edits"][number] => ({
    location: Number(row.SourceLocation) || 0,
    insertText: row.InsertText != null ? String(row.InsertText) : "",
    deleteText: row.DeleteText != null ? String(row.DeleteText) : "",
    compilable: parseCompilable(row["X-Compilable"]),
});

/** The full explorer: code replay plus the server-built parse trees, edit table and code process chart. */
export default function Data() {
    const [playback, setPlayback] = useState(0);

    // The current task's trees live on the server; this holds the summary and fetches trees on demand.
    // null while building (or before any task is selected).
    const [treeSession, setTreeSession] = useState<TreeSessionClient | null>(null);
    const [fetchSuccess, setFetchSuccess] = useState(true);
    const abortController = useRef(new AbortController());

    const [hoverHighlights, setHoverHighlights] = useState<CodeHighlight[]>([]);
    const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);

    const fetchTrees = async (selection: IDataFrame) => {
        abortController.current.abort();
        abortController.current = new AbortController();
        setFetchSuccess(true);
        setTreeSession(null);
        const startTime = Date.now();
        const first = selection.first();
        const request: BuildTreesRequest = {
            subjectId: String(first.SubjectID ?? ""),
            assignmentId: String(first.AssignmentID ?? ""),
            codeStateSection: String(first.CodeStateSection ?? ""),
            edits: selection.toArray().map(toServerEdit),
        };
        try {
            const summary = await buildTrees(request, abortController.current.signal);
            setTreeSession(new TreeSessionClient(summary, request));
            console.log(`Built ${summary.states.length} trees for ${summary.key} in ${Date.now() - startTime} ms`);
        } catch (error) {
            if ((error as Error)?.name != "AbortError") {
                console.error("Failed to build trees:", error);
                setFetchSuccess(false);
            }
        }
    };

    const data = useTaskSelection(selection => {
        setPlayback(0);
        fetchTrees(selection);
    });

    const states = useMemo(() => treeSession?.summary.states ?? [], [treeSession]);
    const treeSizes = useMemo(() => states.map(s => s.size), [states]);
    const treeHeights = useMemo(() => states.map(s => s.height), [states]);
    const derivedStates = useMemo(() => states.map(s => s.derived), [states]);

    const controls = usePlayback({
        playback, setPlayback, count: data.codeStates.length, selection: data.selection, derivedStates,
    });

    // Before the first load there's nothing to show but the upload prompt. Reloading keeps the panels (and their
    // settings) mounted under the spinner.
    const started = data.codeStates.length > 0 || (data.loading && data.fileNames.length > 0);

    return (
        <DropTarget onFiles={data.loadFiles}>
            <TopBar data={data} />
            {data.loading &&
                <Spinner caption={data.estimatedLoadTime != null ? `Loading logs (about ${data.estimatedLoadTime} s)…` : "Loading logs…"} />}

            {!started
                ? <EmptyState onFiles={data.loadFiles} error={data.loadError} />
                : <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-auto p-4 lg:grid-cols-[minmax(24rem,2fr)_3fr] lg:overflow-hidden">
                    <CodePanel
                        fileName={data.task}
                        codeStates={data.codeStates}
                        edits={data.edits}
                        playback={playback}
                        hoverHighlights={hoverHighlights}
                        editorRef={editorRef}
                        controls={controls}
                    />
                    <RightOuterLayer
                        treeSession={treeSession}
                        derivedStates={derivedStates}
                        selectionDf={data.selection}
                        playback={playback}
                        setPlayback={setPlayback}
                        codeStates={data.codeStates}
                        fetchSuccess={fetchSuccess}
                        treeSizes={treeSizes}
                        treeHeights={treeHeights}
                        setHoverHighlights={setHoverHighlights}
                        editorRef={editorRef}
                        playing={controls.play}
                    />
                </main>}
        </DropTarget>
    );
}
