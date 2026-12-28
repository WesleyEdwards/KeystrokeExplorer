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
                <div className="pointer-events-none absolute inset-3 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-blue-500 bg-blue-50/90">
                    <p className="text-lg font-medium text-blue-700">Drop to open these logs</p>
                </div>}
        </div>
    );
}

/** Shown before any log is loaded. */
export function EmptyState({ onFiles, error }: { onFiles: (files: File[]) => void; error: string | null }) {
    return (
        <div className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-lg rounded-2xl border-2 border-dashed border-slate-300 bg-white px-8 py-12 text-center">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                    <UploadFileIcon />
                </div>
                <h2 className="text-lg font-semibold text-slate-900">Open a keystroke log</h2>
                <p className="mt-1 text-sm text-slate-500">
                    Drop ProgSnap2 CSV or SQLite logs here, or choose them from your computer. Several files load as one dataset.
                </p>
                <label className="mt-6 inline-flex cursor-pointer items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700 focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-offset-2">
                    Choose files
                    <input type="file" multiple accept={ACCEPTED_FILES} className="sr-only"
                        onChange={e => { onFiles([...e.target.files ?? []]); e.target.value = ""; }} />
                </label>
                {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            </div>
        </div>
    );
}
