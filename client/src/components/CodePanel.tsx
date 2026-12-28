import { useEffect, useMemo, useRef, useState } from "react";
import Code from "./Code";
import PlaybackBar, { ModeButton } from "./PlaybackBar";
import { Edit } from "../utils/types";
import { usePlayback } from "../hooks/usePlayback";
import type { Step } from "../utils/progsnap2";

/** Colors for files, in an order that keeps neighbors distinct for color-blind viewers. No orange: that's the playhead's. */
const FILE_COLORS = ["#0080a6", "#b0304a", "#7a5be0", "#e27bab", "#00713a", "#22b493"];
/** The colour of files that don't get one of their own. */
const OTHER_COLOR = "#94a3a8";

/**
 * Returns each of [files]' colour, given out in [files] order. With more files than colours, the most edited
 * (counted over [steps]) get one each, leaving one colour's worth for the rest to share as OTHER_COLOR.
 */
function colorFiles(files: string[], steps: Step[]): Record<string, string> {
    let colored = files;
    if (files.length > FILE_COLORS.length) {
        const count: Record<string, number> = {};
        for (const { file } of steps) count[file] = (count[file] ?? 0) + 1;
        const top = new Set([...files].sort((a, b) => (count[b] ?? 0) - (count[a] ?? 0)).slice(0, FILE_COLORS.length - 1));
        colored = files.filter(f => top.has(f));
    }
    return Object.fromEntries(files.map(f => [f, FILE_COLORS[colored.indexOf(f)] ?? OTHER_COLOR]));
}

/** Returns a CSS gradient of [steps] in up to 300 slices, each in the colour of the file edited most in it. */
function timelineGradient(steps: Step[], colors: Record<string, string>): string {
    const n = Math.min(300, steps.length);
    const sliceColors: string[] = [];
    for (let k = 0; k < n; k++) {
        const count = new Map<string, number>();
        for (let i = Math.floor(k * steps.length / n); i < Math.floor((k + 1) * steps.length / n); i++) {
            const color = colors[steps[i].file];
            count.set(color, (count.get(color) ?? 0) + 1);
        }
        sliceColors.push([...count].reduce((a, b) => b[1] > a[1] ? b : a)[0]);
    }
    // One stop pair per run of slices in the same colour.
    const stops: string[] = [];
    let start = 0;
    sliceColors.forEach((color, k) => {
        if (sliceColors[k + 1] == color) return;
        stops.push(`${color} ${start / n * 100}% ${(k + 1) / n * 100}%`);
        start = k + 1;
    });
    return `linear-gradient(to right, ${stops.join(", ")})`;
}

const LIST_WIDTH_KEY = "keystroke-explorer.fileListWidth";
/** The file list's width in pixels before its edge is dragged. */
const DEFAULT_LIST_WIDTH = 224;

function loadListWidth() {
    try { return Number(localStorage.getItem(LIST_WIDTH_KEY)) || DEFAULT_LIST_WIDTH; } catch { return DEFAULT_LIST_WIDTH; }
}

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
                <span className="truncate rounded-sm bg-red-50 px-1.5 py-0.5 text-red-700" title={edit.deleteText}>− {visible(edit.deleteText)}</span>}
            {edit.insertText.length > 0 &&
                <span className="truncate rounded-sm bg-green-50 px-1.5 py-0.5 text-green-700" title={edit.insertText}>+ {visible(edit.insertText)}</span>}
            <span className="shrink-0 text-slate-400">at {edit.location}</span>
        </span>
    );
}

/** The assignment's files (listed down the side when there are several), the code at the current state, what the edit that produced it did, and the playback controls. */
export default function CodePanel({ files, file, onSelectFile, followEdits, onToggleFollowEdits, steps, codeStates, edits, playback, setPlayback, timelinePlayback, controls }: {
    files: string[];
    file: string;
    onSelectFile: (file: string) => void;
    /** Whether playback runs through every file's edits in time order, switching files as it goes. */
    followEdits: boolean;
    onToggleFollowEdits: () => void;
    /** The timeline the playback bar moves through: which file each event edits. */
    steps: Step[];
    codeStates: string[];
    edits: Edit[];
    /** The position in this file. */
    playback: number;
    setPlayback: (state: number) => void;
    /** The position on the timeline the playback bar moves through, which may span files. */
    timelinePlayback: number;
    controls: ReturnType<typeof usePlayback>;
}) {
    // Claude: following edits switches files on its own, so keep the open one in view.
    const list = useRef<HTMLElement>(null);
    useEffect(() => {
        list.current?.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest" });
    }, [file]);

    // With edits followed across files, the scrubber shows which file was edited when, and the file list is its
    // legend and shows each file's progress.
    const acrossFiles = followEdits && files.length > 1;
    const colors = useMemo(() => acrossFiles ? colorFiles(files, steps) : {}, [acrossFiles, files, steps]);
    const track = useMemo(() => acrossFiles ? timelineGradient(steps, colors) : undefined, [acrossFiles, steps, colors]);

    // Each file's edits' timeline positions (not setup events), to count how many have happened by the current event.
    const positions = useMemo(() => {
        const at: Record<string, number[]> = {};
        if (acrossFiles) steps.forEach(({ file, setup }, i) => { if (!setup) (at[file] ??= []).push(i); });
        return at;
    }, [acrossFiles, steps]);
    const [listWidth, setListWidthState] = useState(loadListWidth);
    const setListWidth = (px: number) => {
        setListWidthState(px);
        try { localStorage.setItem(LIST_WIDTH_KEY, String(px)); } catch { /* not remembered */ }
    };
    const dragListEdge = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const left = list.current!.getBoundingClientRect().left;
        setListWidth(Math.round(Math.min(480, Math.max(120, e.clientX - left))));
    };

    const editsSoFar = (f: string) => (positions[f] ?? []).findLastIndex(i => i <= timelinePlayback) + 1;

    // Files grouped by folder, root files first; `files` is already sorted.
    const folders = new Map<string, string[]>();
    for (const f of files) {
        const folder = f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "";
        folders.set(folder, [...folders.get(folder) ?? [], f]);
    }
    const groups = [...folders].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));

    return (
        <section className="flex min-h-[24rem] flex-1 min-w-0 flex-col overflow-hidden bg-white">
            <div className="flex h-11 items-center gap-3 border-b border-slate-200 px-4">
                {files.length < 2 && <span className="shrink-0 font-mono text-sm font-medium text-slate-800">{file}</span>}
                <div className="flex min-w-0 items-center">
                    <EditCaption edit={edits[playback]} />
                </div>
                {files.length > 1 &&
                    <div role="radiogroup" aria-label="Replay" className="ml-auto flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-0.5">
                        <span className="pl-2 pr-1 text-xs text-slate-500">Replay</span>
                        <ModeButton selected={followEdits} onClick={() => { if (!followEdits) onToggleFollowEdits(); }}
                            title="Replay the edits to every file in the order they happened, switching to each file as it's edited">
                            All files
                        </ModeButton>
                        <ModeButton selected={!followEdits} onClick={() => { if (followEdits) onToggleFollowEdits(); }}
                            title="Replay only the edits to the open file">
                            This file
                        </ModeButton>
                    </div>}
            </div>
            <div className="flex min-h-0 flex-1">
                {files.length > 1 &&
                    <nav ref={list} aria-label="Files" style={{ width: listWidth }} className="shrink-0 overflow-y-auto bg-slate-50 py-1">
                        {groups.map(([folder, names]) =>
                            <div key={folder}>
                                {folder && <div className="truncate px-3 pb-0.5 pt-2 text-xs text-slate-400" title={folder}>{folder}/</div>}
                                {names.map(f => {
                                    const soFar = editsSoFar(f);
                                    return (
                                        <button key={f} type="button" aria-current={f == file} onClick={() => onSelectFile(f)} title={f}
                                            className={`flex w-full items-center gap-1.5 py-0.5 pr-2 text-left font-mono text-xs ${folder ? "pl-5" : "pl-3"} ${f == file
                                                ? "bg-accent-100 font-medium text-accent-900"
                                                : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"} ${acrossFiles && soFar == 0 ? "opacity-40" : ""}`}>
                                            {acrossFiles && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colors[f] }} />}
                                            <span className="min-w-0 flex-1 truncate">{f.split("/").pop()}</span>
                                            {acrossFiles &&
                                                <span className="shrink-0 font-sans tabular-nums text-[10px] text-slate-400"
                                                    title={`${soFar} of ${positions[f]?.length ?? 0} edits so far`}>{soFar}</span>}
                                        </button>
                                    );
                                })}
                            </div>)}
                    </nav>}
                {files.length > 1 &&
                    <div className="w-1 shrink-0 cursor-col-resize touch-none border-r border-slate-200 bg-slate-50 hover:bg-accent-300 active:bg-accent-500"
                        title="Drag to resize; double-click to reset"
                        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
                        onPointerMove={dragListEdge}
                        onDoubleClick={() => setListWidth(DEFAULT_LIST_WIDTH)} />}
                <div className="min-w-0 flex-1">
                    <Code file={file} codeStates={codeStates} playback={playback} edits={edits} onJump={setPlayback} />
                </div>
            </div>
            <PlaybackBar playback={timelinePlayback} controls={controls} disabled={codeStates.length == 0}
                track={track} describeEvent={acrossFiles ? i => `Event ${i}: ${steps[i]?.file ?? ""}` : undefined} />
        </section>
    );
}
