import { useRef, useState } from "react";
import type { editor } from "monaco-editor";

import LeftHeader from "./LeftHeader";
import ReplayPanel from "./ReplayPanel";
import Code from "./Code";
import Spinner from "./Spinner";
import { useTaskSelection } from "../hooks/useTaskSelection";
import { usePlayback } from "../hooks/usePlayback";
import { CodeHighlight } from "../utils/types";

const NO_HIGHLIGHTS: CodeHighlight[] = [];

/** Code replay only (no server): the /simple route. */
export default function SimpleData() {
    const [playback, setPlayback] = useState(0);
    const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);

    const data = useTaskSelection(() => setPlayback(0));
    const { play, togglePlay, handleKeyDown } = usePlayback({
        playback, setPlayback, count: data.codeStates.length, selection: data.selection, maxDelay: 4000,
    });

    return (
        <div className="flex w-full h-screen space-x-4 absolute left-0 top-0" onKeyDown={handleKeyDown} tabIndex={0}>
            {data.loading &&
                <Spinner caption={data.estimatedLoadTime != null ? `Estimated Load: ${data.estimatedLoadTime} seconds` : undefined} />}

            <div className="flex flex-col pl-8 pt-8 pb-8 h-full md:block w-[40vw] 3xl:max-w-[700px]">
                <LeftHeader data={data} playback={playback} onPlaybackChange={setPlayback} />
                <ReplayPanel play={play} togglePlay={togglePlay} />
            </div>
            <div className="3xl:flex w-full items-start m-4 pr-4 pl-0 h-screen flex-wrap">
                <Code
                    codeStates={data.codeStates}
                    playback={playback}
                    edits={data.edits}
                    hoverHighlights={NO_HIGHLIGHTS}
                    editorRef={editorRef}
                    height="90vh"
                />
            </div>
        </div>
    );
}
