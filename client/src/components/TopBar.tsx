import type { ReactNode } from "react";
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { useTaskSelection } from "../hooks/useTaskSelection";

type TaskSelection = ReturnType<typeof useTaskSelection>;

export const ACCEPTED_FILES = ".csv,.sqlite,.db";

/** The app bar: title, the subject and assignment pickers, the all-files toggle, and the log upload button. */
export default function TopBar({ data, children }: { data: TaskSelection; children?: ReactNode }) {
    const loaded = data.subjectList.length > 0;
    return (
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 bg-white px-5 py-2.5">
            <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 font-mono text-xs font-bold text-white">KE</div>
                <h1 className="text-base font-semibold tracking-tight text-slate-900">Keystroke Explorer</h1>
            </div>

            {loaded &&
                <div className="flex flex-wrap items-center gap-3">
                    <Dropdown label="Subject" options={data.subjectList} chosen={data.subject} onChange={data.setSubject} />
                    <Dropdown label="Assignment" options={data.assignmentList} chosen={data.assignment} onChange={data.setAssignment} />
                    <label className="flex items-center gap-1.5 text-sm text-slate-700 has-[:disabled]:opacity-60"
                        title="Replay every file of the assignment in the order it was edited">
                        <input type="checkbox" className="h-4 w-4 rounded border-slate-300 accent-blue-600" checked={data.followProject}
                            onChange={data.toggleFollowProject} disabled={data.fileList.length < 2} />
                        All files
                    </label>
                </div>}

            <div className="ml-auto flex items-center gap-3">
                {data.fileNames.length > 0 &&
                    <span className="max-w-[16rem] truncate text-xs text-slate-500" title={data.fileNames.join(", ")}>
                        {data.fileNames.join(", ")}
                    </span>}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 focus-within:ring-2 focus-within:ring-blue-500">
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

function Dropdown({ label, options, chosen, onChange }: {
    label: string;
    options: string[];
    chosen: string;
    onChange: (value: string) => void;
}) {
    const id = `${label.toLowerCase()}-select`;
    return (
        <div className="flex items-center gap-1.5">
            <label htmlFor={id} className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</label>
            <select
                id={id}
                className="max-w-[12rem] rounded-md border border-slate-300 bg-white py-1 pl-2 pr-7 text-sm text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                onChange={e => onChange(e.target.value)}
                value={chosen}
                disabled={options.length < 2}
            >
                {options.map(option => <option key={option}>{option}</option>)}
            </select>
        </div>
    );
}
