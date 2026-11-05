import { useRef, useState } from "react";
import type { editor } from "monaco-editor";

import TopBar from "./TopBar";
import CodePanel from "./CodePanel";
import Spinner from "./Spinner";
import { DropTarget, EmptyState } from "./DropZone";
import { useTaskSelection } from "../hooks/useTaskSelection";
import { usePlayback } from "../hooks/usePlayback";
import { CodeHighlight } from "../utils/types";

const NO_HIGHLIGHTS: CodeHighlight[] = [];

/** Code replay only (no server): the /simple route. */
export default function SimpleData() {
    const [playback, setPlayback] = useState(0);
    const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);

    const data = useTaskSelection(() => setPlayback(0));
    const controls = usePlayback({
        playback, setPlayback, count: data.codeStates.length, selection: data.selection, maxDelay: 4000,
    });
    const started = data.codeStates.length > 0 || (data.loading && data.fileNames.length > 0);

    return (
        <DropTarget onFiles={data.loadFiles}>
            <TopBar data={data} />
            {data.loading &&
                <Spinner caption={data.estimatedLoadTime != null ? `Loading logs (about ${data.estimatedLoadTime} s)…` : "Loading logs…"} />}

            {!started
                ? <EmptyState onFiles={data.loadFiles} error={data.loadError} />
                : <main className="flex min-h-0 flex-1 flex-col p-4">
                    <CodePanel
                        fileName={data.task}
                        codeStates={data.codeStates}
                        edits={data.edits}
                        playback={playback}
                        hoverHighlights={NO_HIGHLIGHTS}
                        editorRef={editorRef}
                        controls={controls}
                    />
                </main>}
        </DropTarget>
    );
}
