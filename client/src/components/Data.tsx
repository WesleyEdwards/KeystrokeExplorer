import { useState } from "react";

import TopBar from "./TopBar";
import RightOuterLayer from "./RightOuterLayer";
import CodePanel from "./CodePanel";
import Spinner from "./Spinner";
import { DropTarget, EmptyState } from "./DropZone";
import { useTaskSelection } from "../hooks/useTaskSelection";
import { usePlayback } from "../hooks/usePlayback";

const CODE_WIDTH_KEY = "keystroke-explorer.codeWidth";
/** The code panel's share of the width, in percent, before the divider is dragged (the old 2 : 3 split). */
const DEFAULT_CODE_WIDTH = 40;

function loadCodeWidth() {
    try { return Number(localStorage.getItem(CODE_WIDTH_KEY)) || DEFAULT_CODE_WIDTH; } catch { return DEFAULT_CODE_WIDTH; }
}

/** The full explorer: code replay plus the edit table, code process chart and work schedule. */
export default function Data() {
    const data = useTaskSelection();

    const controls = usePlayback({
        playback: data.playback, setPlayback: data.setPlayback, count: data.timeline.length, selection: data.timeline,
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
                : <main className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-auto bg-slate-200 lg:grid-cols-[minmax(24rem,var(--code-width))_0.5rem_minmax(20rem,1fr)] lg:gap-0 lg:overflow-hidden"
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
                        controls={controls}
                    />
                    <div className="group hidden cursor-col-resize touch-none items-center justify-center transition hover:bg-accent-200 active:bg-accent-300 lg:flex"
                        title="Drag to resize; double-click to reset"
                        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
                        onPointerMove={dragDivider}
                        onDoubleClick={() => setCodeWidth(DEFAULT_CODE_WIDTH)}>
                        <div className="h-8 w-0.5 rounded-full bg-slate-400 group-hover:bg-accent-600" />
                    </div>
                    <RightOuterLayer
                        timeline={data.timeline}
                        playback={data.playback}
                        setPlayback={data.setPlayback}
                        fileRows={data.fileRows}
                        filePlayback={data.filePlayback}
                        setFilePlayback={data.setFilePlayback}
                        sessions={controls.sessions}
                        playing={controls.play}
                    />
                </main>}
        </DropTarget>
    );
}
