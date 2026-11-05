import type { MutableRefObject } from "react";
import type { editor } from "monaco-editor";
import Code from "./Code";
import PlaybackBar from "./PlaybackBar";
import { CodeHighlight, Edit } from "../utils/types";
import { usePlayback } from "../hooks/usePlayback";

/** How an edit's text reads in the caption: whitespace made visible, long text cut short. */
const visible = (text: string) => {
    const shown = text.replace(/\n/g, "↵").replace(/\t/g, "⇥").replace(/ /g, "·");
    return shown.length > 40 ? shown.slice(0, 40) + "…" : shown;
};

/** What the current edit did, e.g. `+ "self.num"  − "("  at 653`. */
function EditCaption({ edit }: { edit: Edit | undefined }) {
    if (!edit) return null;
    return (
        <span className="flex min-w-0 items-center gap-2 font-mono text-xs">
            {edit.deleteText.length > 0 &&
                <span className="truncate rounded bg-red-50 px-1.5 py-0.5 text-red-700" title={edit.deleteText}>− {visible(edit.deleteText)}</span>}
            {edit.insertText.length > 0 &&
                <span className="truncate rounded bg-green-50 px-1.5 py-0.5 text-green-700" title={edit.insertText}>+ {visible(edit.insertText)}</span>}
            <span className="shrink-0 text-slate-400">at {edit.location}</span>
        </span>
    );
}

/** The code at the current state, what the edit that produced it did, and the playback controls. */
export default function CodePanel({ fileName, codeStates, edits, playback, hoverHighlights, editorRef, controls }: {
    fileName: string;
    codeStates: string[];
    edits: Edit[];
    playback: number;
    hoverHighlights: CodeHighlight[];
    editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>;
    controls: ReturnType<typeof usePlayback>;
}) {
    return (
        <section className="flex min-h-[24rem] flex-1 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex h-11 items-center gap-3 border-b border-slate-200 px-4">
                <span className="shrink-0 font-mono text-sm font-medium text-slate-800">{fileName}</span>
                <EditCaption edit={edits[playback]} />
            </div>
            <div className="min-h-0 flex-1">
                <Code codeStates={codeStates} playback={playback} edits={edits} hoverHighlights={hoverHighlights} editorRef={editorRef} />
            </div>
            <PlaybackBar playback={playback} last={controls.last} play={controls.play} togglePlay={controls.togglePlay}
                step={controls.step} seek={controls.seek} disabled={codeStates.length == 0} />
        </section>
    );
}
