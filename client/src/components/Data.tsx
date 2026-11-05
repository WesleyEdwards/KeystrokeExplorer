import { useMemo, useRef, useState } from "react";
import type { editor } from "monaco-editor";
import { IDataFrame } from "data-forge";

import LeftHeader from "./LeftHeader";
import RightOuterLayer from "./RightOuterLayer";
import Code from "./Code";
import Spinner from "./Spinner";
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

    const { handleKeyDown } = usePlayback({
        playback, setPlayback, count: data.codeStates.length, selection: data.selection, maxDelay: 5000, derivedStates,
    });

    return (
        <div className="flex w-full h-screen space-x-4 absolute left-0 top-0" onKeyDown={handleKeyDown} tabIndex={0}>
            {data.loading &&
                <Spinner caption={data.estimatedLoadTime != null ? `Estimated Load: ${data.estimatedLoadTime} seconds` : undefined} />}

            <div className="flex flex-col p-8 h-full md:block w-[40vw] 3xl:max-w-[700px]">
                <LeftHeader data={data} playback={playback} onPlaybackChange={setPlayback} />
                <Code
                    codeStates={data.codeStates}
                    playback={playback}
                    edits={data.edits}
                    hoverHighlights={hoverHighlights}
                    editorRef={editorRef}
                />
            </div>
            <div className="3xl:flex w-full items-start p-4 pr-8 pl-0 h-screen flex-wrap">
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
                />
            </div>
        </div>
    );
}
