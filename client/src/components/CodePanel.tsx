import { useEffect, useRef, type MutableRefObject } from "react";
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

/** The assignment's files as tabs, the code at the current state, what the edit that produced it did, and the playback controls. */
export default function CodePanel({ files, file, onSelectFile, followEdits, onToggleFollowEdits, codeStates, edits, playback, timelinePlayback, hoverHighlights, editorRef, controls }: {
    files: string[];
    file: string;
    onSelectFile: (file: string) => void;
    /** Whether playback runs through every file's edits in time order, switching tabs as it goes. */
    followEdits: boolean;
    onToggleFollowEdits: () => void;
    codeStates: string[];
    edits: Edit[];
    /** The position in this file. */
    playback: number;
    /** The position on the timeline the playback bar moves through, which may span files. */
    timelinePlayback: number;
    hoverHighlights: CodeHighlight[];
    editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>;
    controls: ReturnType<typeof usePlayback>;
}) {
    // Claude: following edits switches tabs on its own, so keep the open one in view.
    const tabs = useRef<HTMLDivElement>(null);
    useEffect(() => {
        tabs.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [file]);

    return (
        <section className="flex min-h-[24rem] flex-1 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex h-11 items-center gap-3 border-b border-slate-200 px-2">
                <div ref={tabs} role="tablist" className="flex min-w-0 shrink gap-1 overflow-x-auto rounded-lg [scrollbar-width:none] bg-slate-100 p-0.5">
                    {files.map(f =>
                        <button key={f} type="button" role="tab" aria-selected={f == file} onClick={() => onSelectFile(f)} title={f}
                            className={`shrink-0 rounded-md px-3 py-1 font-mono text-sm font-medium transition ${f == file
                                ? "bg-white text-slate-900 shadow-sm"
                                : "text-slate-500 hover:text-slate-800"}`}>
                            {f.split("/").pop()}
                        </button>)}
                </div>
                <div className="flex min-w-0 items-center">
                    <EditCaption edit={edits[playback]} />
                </div>
                {files.length > 1 &&
                    <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 pr-2 text-xs text-slate-600"
                        title="Replay every file's edits in the order they happened, switching tabs as it goes">
                        <input type="checkbox" className="h-3.5 w-3.5 accent-blue-600" checked={followEdits} onChange={onToggleFollowEdits} />
                        Follow edits
                    </label>}
            </div>
            <div className="min-h-0 flex-1">
                <Code codeStates={codeStates} playback={playback} edits={edits} hoverHighlights={hoverHighlights} editorRef={editorRef} />
            </div>
            <PlaybackBar playback={timelinePlayback} controls={controls} disabled={codeStates.length == 0} />
        </section>
    );
}
