import type { ReactNode } from "react";
import UploadFileIcon from '@mui/icons-material/UploadFile';
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import { useTaskSelection } from "../hooks/useTaskSelection";
import { SQLITE_ASSIGNMENT } from "../utils/progsnap2";
import { IconButton } from "./PlaybackBar";

type TaskSelection = ReturnType<typeof useTaskSelection>;

export const ACCEPTED_FILES = ".csv,.sqlite,.db";

/** The app bar: title, the subject and assignment pickers, and the log upload button. */
export default function TopBar({ data, children }: { data: TaskSelection; children?: ReactNode }) {
    const loaded = data.subjectList.length > 0;
    const subjectIndex = data.subjectList.indexOf(data.subject);
    // SQLite logs have no assignment, only this placeholder.
    const showAssignment = !(data.assignmentList.length == 1 && data.assignmentList[0] == SQLITE_ASSIGNMENT);
    const logs = data.fileNames.length == 1 ? data.fileNames[0] : `${data.fileNames.length} logs`;
    return (
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 bg-white px-5 py-2.5">
            <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 font-mono text-xs font-bold text-white">KE</div>
                <h1 className="text-base font-semibold tracking-tight text-slate-900">Keystroke Explorer</h1>
            </div>

            {loaded &&
                <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-1">
                        <Picker label="Subject" options={data.subjectList} chosen={data.subject} onChange={data.setSubject} />
                        {data.subjectList.length > 1 && <>
                            <IconButton title="Previous subject" disabled={subjectIndex <= 0}
                                onClick={() => data.setSubject(data.subjectList[subjectIndex - 1])}><NavigateBeforeIcon fontSize="small" /></IconButton>
                            <IconButton title="Next subject" disabled={subjectIndex >= data.subjectList.length - 1}
                                onClick={() => data.setSubject(data.subjectList[subjectIndex + 1])}><NavigateNextIcon fontSize="small" /></IconButton>
                            <span className="text-xs tabular-nums text-slate-500">{subjectIndex + 1} of {data.subjectList.length}</span>
                        </>}
                    </div>
                    {showAssignment &&
                        <Picker label="Assignment" options={data.assignmentList} chosen={data.assignment} onChange={data.setAssignment} />}
                </div>}

            <div className="ml-auto flex items-center gap-3">
                {data.fileNames.length > 0 &&
                    <span className="max-w-[16rem] truncate text-xs text-slate-500" title={data.fileNames.join("\n")}>
                        Showing {logs}
                    </span>}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-500">
                    <UploadFileIcon sx={{ fontSize: 18 }} />
                    {loaded ? "Open logs…" : "Open logs"}
                    <input type="file" multiple accept={ACCEPTED_FILES} className="sr-only"
                        onChange={e => { data.loadFiles([...e.target.files ?? []]); e.target.value = ""; }} />
                </label>
                {children}
            </div>
        </header>
    );
}

/** A labelled dropdown, or just the value when there is nothing else to choose. */
function Picker({ label, options, chosen, onChange }: {
    label: string;
    options: string[];
    chosen: string;
    onChange: (value: string) => void;
}) {
    const id = `${label.toLowerCase()}-select`;
    return (
        <div className="flex items-center gap-1.5">
            <label htmlFor={options.length < 2 ? undefined : id} className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</label>
            {options.length < 2
                ? <span className="max-w-[12rem] truncate text-sm text-slate-800" title={chosen}>{chosen}</span>
                : <select
                    id={id}
                    className="max-w-[12rem] rounded-md border border-slate-300 bg-white py-1 pl-2 pr-7 text-sm text-slate-800 shadow-xs focus:border-blue-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                    // Claude: a focused dropdown takes every key, so give the hotkeys back once a choice is made.
                    onChange={e => { onChange(e.target.value); e.target.blur(); }}
                    value={chosen}
                >
                    {options.map(option => <option key={option}>{option}</option>)}
                </select>}
        </div>
    );
}

