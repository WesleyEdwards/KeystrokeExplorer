import { useState } from "react"
import Drawer from '@mui/material/Drawer';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import CloseIcon from '@mui/icons-material/Close';
import type { LogRow, WorkSession } from "../utils/progsnap2";
import Table from "./Table";
import CodeProcess from "./CodeProcess";
import Schedule from "./Schedule";
import { IconButton } from "./PlaybackBar";

const TABS = [
    { id: "table", label: "Table" },
    { id: "codeProcess", label: "Code Process" },
    { id: "schedule", label: "Schedule" },
] as const;

const HOTKEYS: [string[], string][] = [
    [["f", "→"], "Next event"],
    [["d", "←"], "Previous event"],
    [["F"], "Forward 10 events"],
    [["D"], "Back 10 events"],
    [["Home"], "First event"],
    [["End"], "Last event"],
    [["Space"], "Play / pause"],
    [["]"], "Replay faster"],
    [["["], "Replay slower"],
    [["n"], "Next work session"],
    [["p"], "Start of this / previous work session"],
];

type PanelTab = typeof TABS[number]["id"];

type RightOuterLayerProps = {
    /** The events played through (one file's, or the whole assignment's), and the position among them. */
    timeline: LogRow[];
    playback: number;
    setPlayback: (state: number) => void;
    /** The file on screen: its events and the position among them. */
    fileRows: LogRow[];
    filePlayback: number;
    setFilePlayback: (state: number) => void;
    /** The timeline's work sessions. */
    sessions: WorkSession[];
    /** Whether auto-replay is running (the table follows the current event while it is). */
    playing: boolean;
};

/**
 * The tabbed panel (edit table, code process chart, work schedule) with its hotkeys drawer.
 * The Table and Schedule follow the whole timeline; the Code Process chart shows the file on screen.
 * Every tab stays mounted while hidden, so switching back doesn't rebuild the chart.
 */
export default function RightOuterLayer({ timeline, playback, setPlayback, fileRows, filePlayback, setFilePlayback, sessions, playing }: RightOuterLayerProps) {
    const [tab, setTab] = useState<PanelTab>("table");
    const [infoOpen, setInfoOpen] = useState(false);

    return (
        <section className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden bg-white">
            <div className="flex h-11 items-center gap-2 border-b border-slate-200 pl-4 pr-2">
                <div role="tablist" className="flex h-full gap-5">
                    {TABS.map(({ id, label }) =>
                        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                            className={`-mb-px border-b-2 pt-0.5 text-sm font-medium transition ${tab === id
                                ? "border-accent-600 text-accent-800"
                                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"}`}>
                            {label}
                        </button>)}
                </div>
                <div className="ml-auto flex items-center">
                    <IconButton title="Keyboard shortcuts" onClick={() => setInfoOpen(true)}><KeyboardIcon fontSize="small" /></IconButton>
                </div>
            </div>
            <div className="relative min-h-0 flex-1">
                <div className={tab == "table" ? "h-full" : "hidden"}>
                    <Table rows={timeline} playback={playback} setPlayback={setPlayback} playing={playing} />
                </div>
                <div className={tab == "codeProcess" ? "h-full" : "hidden"}>
                    <CodeProcess rows={fileRows} playback={filePlayback} setPlayback={setFilePlayback} />
                </div>
                <div className={tab == "schedule" ? "h-full" : "hidden"}>
                    <Schedule sessions={sessions} rows={timeline} playback={playback} setPlayback={setPlayback} />
                </div>
            </div>

            {/* Not returning focus to the button keeps Space for play / pause after closing. */}
            <Drawer open={infoOpen} anchor="right" disableRestoreFocus onClose={() => setInfoOpen(false)}>
                <div className="flex h-full w-80 flex-col text-slate-800">
                    <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
                        <h2 className="text-base font-semibold">Keyboard shortcuts</h2>
                        <IconButton title="Close" onClick={() => setInfoOpen(false)}><CloseIcon fontSize="small" /></IconButton>
                    </div>
                    <div className="flex-1 overflow-y-auto px-5 py-4">
                        <table className="w-full text-sm">
                            <tbody>
                                {HOTKEYS.map(([keys, action]) =>
                                    <tr key={action} className="border-b border-slate-100 last:border-0">
                                        <td className="py-2 pr-3 text-slate-700">{action}</td>
                                        <td className="whitespace-nowrap py-2 text-right">
                                            {keys.map(key => <kbd key={key} className="ml-1 inline-block min-w-[1.5rem] rounded-sm border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-center font-mono text-xs text-slate-700 shadow-[0_1px_0_var(--color-slate-300)]">{key}</kbd>)}
                                        </td>
                                    </tr>)}
                            </tbody>
                        </table>
                        <p className="mt-4 text-xs text-slate-500">Shortcuts work anywhere on the page, except while a dropdown has focus.</p>
                    </div>
                </div>
            </Drawer>
        </section>
    )
}
