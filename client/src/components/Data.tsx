import { useEffect, useMemo, useRef, useState } from "react";
import type { editor } from "monaco-editor";

import TopBar from "./TopBar";
import RightOuterLayer, { type PanelTab } from "./RightOuterLayer";
import CodePanel from "./CodePanel";
import Spinner from "./Spinner";
import { DropTarget, EmptyState } from "./DropZone";
import { buildTrees, BuildProgress, BuildTreesRequest, TreeSessionClient } from "../utils/treeApi";
import { CodeHighlight } from "../utils/types";
import type { LogRow } from "../utils/progsnap2";
import { useTaskSelection } from "../hooks/useTaskSelection";
import { usePlayback } from "../hooks/usePlayback";

/** Interprets a ProgSnap2 X-Compilable cell; null when the dataset has no value, so the server decides. */
const parseCompilable = (value: unknown): boolean | null => {
    if (value === true || value === 1 || value === "1" || value === "true" || value === "True") return true;
    if (value === false || value === 0 || value === "0" || value === "false" || value === "False") return false;
    return null;
};

/** Reduces a ProgSnap2 edit row to what the server's /buildTrees endpoint needs. */
const toServerEdit = (row: LogRow): BuildTreesRequest["edits"][number] => ({
    location: Number(row.SourceLocation) || 0,
    insertText: row.InsertText != null ? String(row.InsertText) : "",
    deleteText: row.DeleteText != null ? String(row.DeleteText) : "",
    compilable: parseCompilable(row["X-Compilable"]),
});

const CODE_WIDTH_KEY = "keystroke-explorer.codeWidth";
/** The code panel's share of the width, in percent, before the divider is dragged (the old 2 : 3 split). */
const DEFAULT_CODE_WIDTH = 40;

function loadCodeWidth() {
    try { return Number(localStorage.getItem(CODE_WIDTH_KEY)) || DEFAULT_CODE_WIDTH; } catch { return DEFAULT_CODE_WIDTH; }
}

/** The full explorer: code replay plus the server-built parse trees, edit table and code process chart. */
export default function Data() {
    const data = useTaskSelection();

    const [tab, setTab] = useState<PanelTab>("table");

    // Each file's trees live on the server; this holds each file's summary (to fetch trees on demand), keyed by
    // its rows, once built. A file is built the first time it's shown with the Tree tab open (so following edits
    // across many files doesn't build them all), and kept until another log is loaded.
    const [trees, setTrees] = useState(new Map<LogRow[], TreeSessionClient | "failed">());
    // How far each file's build has got while it runs.
    const [progress, setProgress] = useState(new Map<LogRow[], BuildProgress>());
    const requested = useRef(new Set<LogRow[]>());
    const abortController = useRef(new AbortController());

    const [hoverHighlights, setHoverHighlights] = useState<CodeHighlight[]>([]);
    const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);

    const fetchTrees = async (rows: LogRow[], signal: AbortSignal) => {
        const startTime = Date.now();
        const first = rows[0];
        const request: BuildTreesRequest = {
            subjectId: String(first.SubjectID ?? ""),
            assignmentId: String(first.AssignmentID ?? ""),
            codeStateSection: String(first.CodeStateSection ?? ""),
            edits: rows.map(toServerEdit),
        };
        try {
            const summary = await buildTrees(request, signal, p => setProgress(m => new Map(m).set(rows, p)));
            setTrees(t => new Map(t).set(rows, new TreeSessionClient(summary, request)));
            console.log(`Built ${summary.states.length} trees for ${summary.key} in ${Date.now() - startTime} ms`);
        } catch (error) {
            if ((error as Error)?.name != "AbortError") {
                console.error("Failed to build trees:", error);
                setTrees(t => new Map(t).set(rows, "failed"));
            }
        }
    };

    // A new log: drop the old one's trees and stop building them.
    useEffect(() => {
        abortController.current.abort();
        abortController.current = new AbortController();
        requested.current.clear();
        setTrees(new Map());
        setProgress(new Map());
    }, [data.loaded]);

    useEffect(() => {
        if (tab != "tree" || data.fileRows.length == 0 || requested.current.has(data.fileRows)) return;
        requested.current.add(data.fileRows);
        fetchTrees(data.fileRows, abortController.current.signal);
    }, [data.fileRows, tab]);

    const fileTrees = trees.get(data.fileRows);
    const treeSession = fileTrees instanceof TreeSessionClient ? fileTrees : null;
    const states = useMemo(() => treeSession?.summary.states ?? [], [treeSession]);
    const treeSizes = useMemo(() => states.map(s => s.size), [states]);
    const treeHeights = useMemo(() => states.map(s => s.height), [states]);
    const derivedStates = useMemo(() => states.map(s => s.derived), [states]);

    // Whether each event of the timeline (which may span files) has a bridging tree, for jumping between them.
    const timelineDerived = useMemo(() => data.steps.map(({ file, local }) => {
        const session = trees.get(data.files[file]);
        return session instanceof TreeSessionClient && session.summary.states[local]?.derived;
    }), [data.steps, data.files, trees]);

    const controls = usePlayback({
        playback: data.playback, setPlayback: data.setPlayback, count: data.timeline.length, selection: data.timeline,
        derivedStates: timelineDerived,
    });

    const [codeWidth, setCodeWidthState] = useState(loadCodeWidth);
    const setCodeWidth = (percent: number) => {
        setCodeWidthState(percent);
        try { localStorage.setItem(CODE_WIDTH_KEY, String(percent)); } catch { /* not remembered */ }
    };
    const dragDivider = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const main = e.currentTarget.parentElement!.getBoundingClientRect();
        setCodeWidth(Math.min(80, Math.max(20, (e.clientX - main.left) / main.width * 100)));
    };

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
                : <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-auto p-4 lg:grid-cols-[minmax(24rem,var(--code-width))_1rem_minmax(20rem,1fr)] lg:gap-0 lg:overflow-hidden"
                    style={{ "--code-width": `${codeWidth}%` } as React.CSSProperties}>
                    <CodePanel
                        files={data.fileList}
                        file={data.file}
                        onSelectFile={data.selectFile}
                        followEdits={data.followEdits}
                        onToggleFollowEdits={data.toggleFollowEdits}
                        steps={data.steps}
                        codeStates={data.codeStates}
                        edits={data.edits}
                        playback={data.filePlayback}
                        setPlayback={data.setFilePlayback}
                        timelinePlayback={data.playback}
                        hoverHighlights={hoverHighlights}
                        editorRef={editorRef}
                        controls={controls}
                    />
                    <div className="group hidden cursor-col-resize touch-none justify-center lg:flex"
                        title="Drag to resize; double-click to reset"
                        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
                        onPointerMove={dragDivider}
                        onDoubleClick={() => setCodeWidth(DEFAULT_CODE_WIDTH)}>
                        <div className="w-1 rounded-full group-hover:bg-blue-300 group-active:bg-blue-500" />
                    </div>
                    <RightOuterLayer
                        treeSession={treeSession}
                        derivedStates={derivedStates}
                        timeline={data.timeline}
                        playback={data.playback}
                        setPlayback={data.setPlayback}
                        fileRows={data.fileRows}
                        filePlayback={data.filePlayback}
                        setFilePlayback={data.setFilePlayback}
                        codeStates={data.codeStates}
                        fetchSuccess={fileTrees != "failed"}
                        buildProgress={progress.get(data.fileRows) ?? null}
                        treeSizes={treeSizes}
                        treeHeights={treeHeights}
                        setHoverHighlights={setHoverHighlights}
                        editorRef={editorRef}
                        sessions={controls.sessions}
                        tab={tab}
                        setTab={setTab}
                        playing={controls.play}
                    />
                </main>}
        </DropTarget>
    );
}
