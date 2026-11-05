import { memo, useState } from "react"
import type { ReactNode } from "react"
import Drawer from '@mui/material/Drawer';
import Box from '@mui/material/Box';
import SettingsIcon from '@mui/icons-material/Settings';
import InfoIcon from '@mui/icons-material/Info';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { IDataFrame } from "data-forge";
import Tree, { TreeProps } from "./Tree";
import Table from "./Table";
import CodeProcess from "./CodeProcess";

const TABS = [
    { id: "table", label: "Table" },
    { id: "tree", label: "Tree" },
    { id: "codeProcess", label: "Code Process" },
] as const;

const HOTKEYS = [
    ["f / ⇨", "move forward one event"],
    ["d / ⇦", "move backward one event"],
    ["F", "move forward 10 events"],
    ["D", "move backward 10 events"],
    ["r", "jump to the next bridging tree"],
    ["e", "jump to the previous bridging tree"],
    ["space", "play / pause the replay"],
];

type RightOuterLayerProps = Pick<TreeProps, "treeSession" | "derivedStates" | "playback" | "setPlayback" | "codeStates" |
    "fetchSuccess" | "treeSizes" | "treeHeights" | "setHoverHighlights" | "editorRef"> & { selectionDf: IDataFrame | undefined };

/**
 * The tabbed panel (edit table, parse tree, code process chart) with its settings and hotkeys drawers.
 * Memoized: every prop is stable apart from `playback`, so hovering a tree node (which re-renders Data to update
 * the editor) doesn't re-render the panel.
 */
export default memo(function RightOuterLayer({ treeSession, derivedStates, selectionDf, playback, setPlayback, codeStates, fetchSuccess, treeSizes, treeHeights, setHoverHighlights, editorRef }: RightOuterLayerProps) {
    const [tab, setTab] = useState<typeof TABS[number]["id"]>("table")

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
        <div className="flex flex-col h-full w-full space-y-6">
            <div className="w-full text-sm font-medium text-center text-gray-500 border-b border-gray-200 border-b-2">
                <div className="flex flex-row items-center w-full">
                    <ul className="flex flex-wrap items-center w-full -mb-px">
                        {TABS.map(({ id, label }) =>
                            <li key={id} className="mr-2">
                                <a className={`inline-block p-4 border-b-2 rounded-t-lg cursor-pointer ${tab === id ?
                                    'text-blue-600 border-blue-600 active' :
                                    'border-transparent hover:text-gray-600 hover:border-gray-300'}`}
                                    onClick={() => setTab(id)}>
                                    {label}
                                </a>
                            </li>)}
                    </ul>
                    <InfoIcon className="justify-self-end m-3 cursor-pointer" onClick={() => setInfoOpen(true)} />
                    <SettingsIcon className="justify-self-end m-3 cursor-pointer" onClick={() => setSettingsOpen(true)} />
                </div>
            </div>
            <div className="flex-1 h-full border-2">
                <div className="h-full">
                    {tab == "tree" &&
                        <Tree
                            treeSession={treeSession}
                            derivedStates={derivedStates}
                            playback={playback}
                            setPlayback={setPlayback}
                            codeStates={codeStates}
                            fetchSuccess={fetchSuccess}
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
                        />}
                    {tab == "table" && <Table selectionDf={selectionDf} playback={playback} />}
                    {tab == "codeProcess" && <CodeProcess selectionDf={selectionDf} playback={playback} />}
                </div>
            </div>

            <Drawer open={settingsOpen} anchor="right" onClose={() => setSettingsOpen(false)}>
                <DrawerPanel title="Settings" onClose={() => setSettingsOpen(false)}>
                    <p className="text-2xl">Trees</p>
                    <ul>
                        <Checkbox id="prunedCheckbox" label="Show Pruned Trees" checked={showPruned} onChange={() => setShowPruned(!showPruned)} />
                        <Checkbox id="derivedCheckbox" label="Show Bridging Trees" checked={showDerived} onChange={() => setShowDerived(!showDerived)} />
                        <Checkbox id="chartCheckbox" label="Show Chart" checked={showChart} onChange={() => setShowChart(!showChart)} />
                    </ul>
                    <p className="text-2xl">Tree Pruning</p>
                    <ul>
                        <Checkbox id="autoPruneCheckbox" label="Auto Prune Subtrees" checked={autoPrune} onChange={toggleAutoPrune} />
                        <li>
                            <input type="number" id="pruneBeforeInput" min="0" max="200" value={pruneBefore} onChange={e => setPruneBefore(e.target.value)} />
                            <label htmlFor="pruneBeforeInput">check prev states</label>
                        </li>
                        <li>
                            <input type="number" id="pruneAfterInput" min="0" max="200" value={pruneAfter} onChange={e => setPruneAfter(e.target.value)} />
                            <label htmlFor="pruneAfterInput">check next states</label>
                        </li>
                        <Checkbox id="autoCombSiblings" label="Combine Pruned Siblings" checked={autoCombine} disabled={!autoPrune} onChange={() => setAutoCombine(!autoCombine)} />
                    </ul>
                </DrawerPanel>
            </Drawer>
            <Drawer open={infoOpen} anchor="right" onClose={() => setInfoOpen(false)}>
                <DrawerPanel title="Hotkeys" onClose={() => setInfoOpen(false)}>
                    <ul>
                        {HOTKEYS.map(([key, action]) => <li key={key}>{key} - {action}</li>)}
                    </ul>
                </DrawerPanel>
            </Drawer>
        </div>
    )
})

function DrawerPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
    return (
        <Box sx={{ width: 250 }} role="presentation">
            <div className="flex flex-row">
                <ChevronRightIcon className="m-3 cursor-pointer" onClick={onClose} />
                <p className="text-4xl justify-center self-center">{title}</p>
            </div>
            <div className="pl-3">{children}</div>
        </Box>
    )
}

function Checkbox({ id, label, checked, onChange, disabled = false }: {
    id: string; label: string; checked: boolean; onChange: () => void; disabled?: boolean;
}) {
    return (
        <li>
            <input type="checkbox" id={id} checked={checked} disabled={disabled} onChange={onChange} />
            <label htmlFor={id}>{label}</label>
        </li>
    )
}
