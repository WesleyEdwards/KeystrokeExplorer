import type { ReactNode } from "react";
import UploadFileIcon from '@mui/icons-material/UploadFile';
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import logo from "../assets/logo.svg";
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
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-accent-900 px-4 py-2 text-white scheme-dark">
            <div className="flex items-center gap-2.5">
                <img src={logo} alt="" className="h-7 w-7" />
                <h1 className="text-base font-semibold">Keystroke Explorer</h1>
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
                            <span className="text-xs tabular-nums text-accent-200">{subjectIndex + 1} of {data.subjectList.length}</span>
                        </>}
                    </div>
                    {showAssignment &&
                        <Picker label="Assignment" options={data.assignmentList} chosen={data.assignment} onChange={data.setAssignment} />}
                </div>}

            <div className="ml-auto flex items-center gap-3">
                {data.fileNames.length > 0 &&
                    <span className="max-w-[16rem] truncate text-xs text-accent-200" title={data.fileNames.join("\n")}>
                        Showing {logs}
                    </span>}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-accent-600 px-3 py-1 text-sm font-medium transition hover:border-accent-400 hover:bg-accent-800 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-300">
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
            <label htmlFor={options.length < 2 ? undefined : id} className="text-xs text-accent-200">{label}</label>
            {options.length < 2
                ? <span className="max-w-[12rem] truncate text-sm font-medium" title={chosen}>{chosen}</span>
                : <select
                    id={id}
                    className="max-w-[12rem] rounded-md border border-accent-600 bg-accent-800 py-1 pl-2 pr-7 text-sm font-medium focus:border-accent-300 focus:outline-hidden focus:ring-1 focus:ring-accent-300"
                    // Claude: a focused dropdown takes every key, so give the hotkeys back once a choice is made.
                    onChange={e => { onChange(e.target.value); e.target.blur(); }}
                    value={chosen}
                >
                    {options.map(option => <option key={option}>{option}</option>)}
                </select>}
        </div>
    );
}

