import { memo, useState } from "react"
import type { ReactNode } from "react"
import Drawer from '@mui/material/Drawer';
import Box from '@mui/material/Box';
import TuneIcon from '@mui/icons-material/Tune';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import CloseIcon from '@mui/icons-material/Close';
import type { LogRow, WorkSession } from "../utils/progsnap2";
import Tree, { TreeProps } from "./Tree";
import Table from "./Table";
import CodeProcess from "./CodeProcess";
import Schedule from "./Schedule";
import { IconButton } from "./PlaybackBar";

const TABS = [
    { id: "table", label: "Table" },
    { id: "tree", label: "Tree" },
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
    [["r"], "Next bridging tree"],
    [["e"], "Previous bridging tree"],
    [["n"], "Next work session"],
    [["p"], "Start of this / previous work session"],
];

export type PanelTab = typeof TABS[number]["id"];

type RightOuterLayerProps = Pick<TreeProps, "treeSession" | "derivedStates" | "codeStates" |
    "fetchSuccess" | "buildProgress" | "treeSizes" | "treeHeights" | "setHoverHighlights" | "editorRef"> & {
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
    tab: PanelTab;
    setTab: (tab: PanelTab) => void;
    /** Whether auto-replay is running (the table follows the current event while it is). */
    playing: boolean;
};

/**
 * The tabbed panel (edit table, parse tree, code process chart, work schedule) with its settings and hotkeys drawers.
 * The Table and Schedule follow the whole timeline; the Tree and Code Process chart show the file on screen.
 * Every tab stays mounted while hidden, so switching back doesn't rebuild the chart or refetch trees.
 * Memoized: every prop is stable apart from the playback positions, so hovering a tree node (which re-renders Data to update
 * the editor) doesn't re-render the panel.
 */
export default memo(function RightOuterLayer({ treeSession, derivedStates, timeline, playback, setPlayback, fileRows, filePlayback, setFilePlayback, codeStates, fetchSuccess, buildProgress, treeSizes, treeHeights, setHoverHighlights, editorRef, sessions, tab, setTab, playing }: RightOuterLayerProps) {

    // Settings
    const [showPruned, setShowPruned] = useState(true)
    const [showDerived, setShowDerived] = useState(true)
    const [showChart, setShowChart] = useState(false)
    const [autoPrune, setAutoPrune] = useState(true);
    const [pruneBefore, setPruneBefore] = useState("5");
    const [pruneAfter, setPruneAfter] = useState("20");
    const [autoCombine, setAutoCombine] = useState(false);

    const [settingsOpen, setSettingsOpen] = useState(false);
    const [infoOpen, setInfoOpen] = useState(false);

    const toggleAutoPrune = () => {
        if (autoPrune) setAutoCombine(false) // combining only applies to auto-pruned subtrees
        setAutoPrune(!autoPrune)
    }

    return (
        <section className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex h-11 items-center gap-2 border-b border-slate-200 px-2">
                <div role="tablist" className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
                    {TABS.map(({ id, label }) =>
                        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                            className={`rounded-md px-3 py-1 text-sm font-medium transition ${tab === id
                                ? "bg-white text-slate-900 shadow-sm"
                                : "text-slate-500 hover:text-slate-800"}`}>
                            {label}
                        </button>)}
                </div>
                <div className="ml-auto flex items-center">
                    <IconButton title="Keyboard shortcuts" onClick={() => setInfoOpen(true)}><KeyboardIcon fontSize="small" /></IconButton>
                    <IconButton title="Tree settings" onClick={() => setSettingsOpen(true)}><TuneIcon fontSize="small" /></IconButton>
                </div>
            </div>
            <div className="relative min-h-0 flex-1">
                <div className={tab == "tree" ? "h-full" : "hidden"}>
                    <Tree
                        active={tab == "tree"}
                        treeSession={treeSession}
                        derivedStates={derivedStates}
                        playback={filePlayback}
                        setPlayback={setFilePlayback}
                        codeStates={codeStates}
                        fetchSuccess={fetchSuccess}
                        buildProgress={buildProgress}
                        treeSizes={treeSizes}
                        treeHeights={treeHeights}
                        setHoverHighlights={setHoverHighlights}
                        editorRef={editorRef}
                        showPruned={showPruned}
                        showDerived={showDerived}
                        showChart={showChart}
                        autoPrune={autoPrune}
                        pruneBefore={pruneBefore}
                        pruneAfter={pruneAfter}
                        autoCombine={autoCombine}
                    />
                </div>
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

            <Drawer open={settingsOpen} anchor="right" onClose={() => setSettingsOpen(false)}>
                <DrawerPanel title="Tree settings" onClose={() => setSettingsOpen(false)}>
                    <SettingsGroup title="Show">
                        <Checkbox id="prunedCheckbox" label="Pruned trees" checked={showPruned} onChange={() => setShowPruned(!showPruned)} />
                        <Checkbox id="derivedCheckbox" label="Bridging trees" checked={showDerived} onChange={() => setShowDerived(!showDerived)} />
                        <Checkbox id="chartCheckbox" label="Tree size chart" checked={showChart} onChange={() => setShowChart(!showChart)} />
                    </SettingsGroup>
                    <SettingsGroup title="Pruning">
                        <Checkbox id="autoPruneCheckbox" label="Auto-prune unchanged subtrees" checked={autoPrune} onChange={toggleAutoPrune} />
                        <NumberField id="pruneBeforeInput" label="States to check before" value={pruneBefore} onChange={setPruneBefore} disabled={!autoPrune} />
                        <NumberField id="pruneAfterInput" label="States to check after" value={pruneAfter} onChange={setPruneAfter} disabled={!autoPrune} />
                        <Checkbox id="autoCombSiblings" label="Combine pruned siblings" checked={autoCombine} disabled={!autoPrune} onChange={() => setAutoCombine(!autoCombine)} />
                    </SettingsGroup>
                </DrawerPanel>
            </Drawer>
            <Drawer open={infoOpen} anchor="right" onClose={() => setInfoOpen(false)}>
                <DrawerPanel title="Keyboard shortcuts" onClose={() => setInfoOpen(false)}>
                    <table className="w-full text-sm">
                        <tbody>
                            {HOTKEYS.map(([keys, action]) =>
                                <tr key={action} className="border-b border-slate-100 last:border-0">
                                    <td className="py-2 pr-3 text-slate-700">{action}</td>
                                    <td className="py-2 text-right">
                                        {keys.map(key => <kbd key={key} className="ml-1 inline-block min-w-[1.5rem] rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-center font-mono text-xs text-slate-700 shadow-[0_1px_0_rgb(203,213,225)]">{key}</kbd>)}
                                    </td>
                                </tr>)}
                        </tbody>
                    </table>
                    <p className="mt-4 text-xs text-slate-500">Shortcuts work anywhere on the page, except while a dropdown or text field has focus.</p>
                </DrawerPanel>
            </Drawer>
        </section>
    )
})

function DrawerPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
    return (
        <Box sx={{ width: 320 }} role="presentation" className="flex h-full flex-col text-slate-800">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
                <h2 className="text-base font-semibold">{title}</h2>
                <IconButton title="Close" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </Box>
    )
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
    return (
        <fieldset className="mb-6">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</legend>
            <div className="space-y-2.5">{children}</div>
        </fieldset>
    )
}

function Checkbox({ id, label, checked, onChange, disabled = false }: {
    id: string; label: string; checked: boolean; onChange: () => void; disabled?: boolean;
}) {
    return (
        <label htmlFor={id} className={`flex items-center gap-2.5 text-sm ${disabled ? "text-slate-400" : "cursor-pointer text-slate-700"}`}>
            <input type="checkbox" id={id} checked={checked} disabled={disabled} onChange={onChange}
                className="h-4 w-4 rounded border-slate-300 accent-blue-600" />
            {label}
        </label>
    )
}

function NumberField({ id, label, value, onChange, disabled }: {
    id: string; label: string; value: string; onChange: (value: string) => void; disabled: boolean;
}) {
    return (
        <label htmlFor={id} className={`flex items-center justify-between gap-3 text-sm ${disabled ? "text-slate-400" : "text-slate-700"}`}>
            {label}
            <input type="number" id={id} min="0" max="200" value={value} disabled={disabled} onChange={e => onChange(e.target.value)}
                className="w-20 rounded-md border border-slate-300 px-2 py-1 text-right tabular-nums focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-50" />
        </label>
    )
}
