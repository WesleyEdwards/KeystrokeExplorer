import { useState } from "react";
import type { DragEvent, ReactNode } from "react";
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { ACCEPTED_FILES } from "./TopBar";

/** Accepts logs dropped anywhere on its area, with an overlay while dragging. */
export function DropTarget({ onFiles, children }: { onFiles: (files: File[]) => void; children: ReactNode }) {
    const [dragging, setDragging] = useState(false);
    const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
    return (
        <div className="relative flex h-screen flex-col bg-slate-100 text-slate-800"
            onDragOver={e => { if (!hasFiles(e)) return; e.preventDefault(); setDragging(true); }}
            onDragLeave={e => { if (e.currentTarget == e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
            onDrop={e => {
                if (!hasFiles(e)) return;
                e.preventDefault();
                setDragging(false);
                onFiles([...e.dataTransfer.files]);
            }}>
            {children}
            {dragging &&
                <div className="pointer-events-none absolute inset-3 z-50 flex items-center justify-center rounded-lg border-2 border-dashed border-accent-500 bg-accent-50/90">
                    <p className="text-lg font-medium text-accent-700">Drop to open these logs</p>
                </div>}
        </div>
    );
}

/**
 * The start screen's drawing: a made-up session as the code process chart shows one. Each column is a character,
 * [typed, deleted] in percent of the session.
 */
const SKETCH = Array.from({ length: 300 }, (_, i): [number, number] => {
    if (i % 83 > 68) return [0, 100]; // starter code
    const typed = i * 0.29 + (i % 107 > 88 ? 12 : 0);
    return [typed, i % 41 > 30 ? typed + 5 + i % 7 : 100];
});

/** Shown before any log is loaded. */
export function EmptyState({ onFiles, error }: { onFiles: (files: File[]) => void; error: string | null }) {
    return (
        <div className="flex min-h-0 flex-1 flex-col bg-white">
            <div className="mx-auto w-full max-w-5xl shrink-0 px-6 py-[8vh]">
                <h2 className="text-4xl font-semibold tracking-tight text-accent-900">Open a keystroke log</h2>
                <p className="mt-3 max-w-xl text-base text-slate-600">
                    Replay how a program was written, edit by edit. Drop ProgSnap2 CSV or SQLite logs anywhere on this page,
                    or choose them from your computer. Several files load as one dataset.
                </p>
                <label className="mt-7 inline-flex cursor-pointer items-center gap-2 rounded-md bg-accent-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-800 focus-within:ring-2 focus-within:ring-accent-500 focus-within:ring-offset-2">
                    <UploadFileIcon fontSize="small" />
                    Choose files
                    <input type="file" multiple accept={ACCEPTED_FILES} className="sr-only"
                        onChange={e => { onFiles([...e.target.files ?? []]); e.target.value = ""; }} />
                </label>
                {error && <p className="mt-5 max-w-xl rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            </div>
            <div aria-hidden className="relative min-h-0 flex-1 border-t border-slate-200 bg-slate-50">
                <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                    {SKETCH.map(([typed, deleted], i) =>
                        <rect key={i} x={i} y={typed} width={0.7} height={deleted - typed} className={deleted < 100 ? "fill-accent-400" : "fill-accent-200"} />)}
                </svg>
                <div className="playhead-run absolute inset-x-0 h-[3px] bg-playhead outline outline-accent-900/70" />
            </div>
        </div>
    );
}
