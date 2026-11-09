import { useEffect, useMemo, useRef, useState } from "react"
import type { MutableRefObject, ReactNode } from "react"
import * as d3 from "d3";
import type { editor } from "monaco-editor";
import CloseIcon from '@mui/icons-material/Close';
import FirstPageIcon from '@mui/icons-material/FirstPage';
import LastPageIcon from '@mui/icons-material/LastPage';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import { IconButton } from "./PlaybackBar";
import '../css/tree.css'
import mapNodeNames from "../utils/mapNodeNames"
import { Node } from "../utils/Node";
import { CodeHighlight } from "../utils/types";
import { BuildProgress, Coverage, DisplayOptions, NodeInfo, StateTree, TreeSessionClient } from "../utils/treeApi";
import TreeSizeChart from "./TreeSizeChart";
import CollapsibleTreeDraw from './CollapsibleTreeDraw'
import Spinner from "./Spinner";

export type TreeProps = {
    /** Whether the tab is showing; while it isn't, trees aren't fetched or drawn. */
    active: boolean;
    treeSession: TreeSessionClient | null;
    derivedStates: boolean[];
    playback: number;
    setPlayback: (state: number) => void;
    codeStates: string[];
    fetchSuccess: boolean;
    /** How far the server has got building this file's trees, while it does. */
    buildProgress: BuildProgress | null;
    treeSizes: (number | null)[];
    treeHeights: (number | null)[];
    setHoverHighlights: (highlights: CodeHighlight[]) => void;
    editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>;
    showPruned: boolean;
    showDerived: boolean;
    showChart: boolean;
    autoPrune: boolean;
    pruneBefore: string;
    pruneAfter: string;
    autoCombine: boolean;
};

/** The node picked in the tree, with the ends of its history across states. */
type Selection = { node: NodeInfo; first: NodeInfo; last: NodeInfo; label: string };

// Trees are fetched from the server one state at a time (see utils/treeApi.ts). Pruning, auto-collapse,
// sibling combining and node-history walks also run on the server.
export default function Tree({ active, treeSession, derivedStates, playback, setPlayback, codeStates, fetchSuccess, buildProgress, treeSizes, treeHeights, setHoverHighlights, editorRef, showPruned, showDerived, showChart, autoPrune, pruneBefore, pruneAfter, autoCombine }: TreeProps) {
    const loading = !treeSession && fetchSuccess && codeStates.length > 0

    const [selection, setSelection] = useState<Selection | null>(null)
    // Why the current state has no tree on screen, if it doesn't.
    const [blankReason, setBlankReason] = useState<string | null>(null)
    // The selected node's instance in the state on screen (followed as playback moves); read by the drawing code.
    const currNode = useRef<NodeInfo | null>(null)

    const zoom = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
    const lastDrawnState = useRef<number | null>(null);

    // Recently fetched trees (and in-flight requests), so stepping back and forth doesn't refetch.
    const treeCache = useRef(new Map<string, Promise<StateTree>>());
    const drawRequest = useRef(0);

    const options: DisplayOptions = useMemo(() => ({
        pruned: showPruned,
        autoPrune,
        pruneBefore: Number(pruneBefore) || 0,
        pruneAfter: Number(pruneAfter) || 0,
        autoCombine,
    }), [showPruned, autoPrune, pruneBefore, pruneAfter, autoCombine])
    const optionsKey = JSON.stringify(options)

    useEffect(() => {
        zoom.current = d3.zoom<SVGSVGElement, unknown>()
            .scaleExtent([0.8, 4])
            .on("zoom", e => {
                d3.select("g#links").attr("transform", e.transform)
                d3.select("g#nodes").attr("transform", e.transform)
            })
    }, [])

    useEffect(() => {
        clearTree()
        unselectNode()
    }, [treeSession])

    const getStateTree = (session: TreeSessionClient, state: number): Promise<StateTree> => {
        const key = `${session.summary.sessionId}|${state}|${optionsKey}`
        let tree = treeCache.current.get(key)
        if (!tree) {
            tree = session.stateTree(state, options)
            tree.catch(() => treeCache.current.delete(key))
            treeCache.current.set(key, tree)
            if (treeCache.current.size > 60) treeCache.current.delete(treeCache.current.keys().next().value!)
        }
        return tree
    }

    useEffect(() => {
        if (!treeSession || !active) return;
        const request = ++drawRequest.current
        const target = playback
        const run = async () => {
            // Follow the selected node into the new state, as long as its history reaches it.
            const followed = currNode.current
            const tracking = followed && followed.state != target
                ? treeSession.trackNode(followed.id, target)
                : Promise.resolve(null)
            const [tracked, stateTree] = await Promise.all([tracking, getStateTree(treeSession, target)])
            if (request != drawRequest.current) return; // a newer state was requested meanwhile
            if (tracked) currNode.current = tracked
            drawTree(stateTree, target)
            // Prefetch the neighbours so stepping through states stays smooth.
            for (const next of [target + 1, target - 1]) {
                if (next >= 0 && next < treeSession.summary.states.length) getStateTree(treeSession, next).catch(() => {})
            }
        }
        run().catch(error => console.error(`Failed to load the tree for state ${target}:`, error))
    }, [treeSession, playback, showDerived, optionsKey, active])

    const clearTree = () => {
        d3.select("g#links").selectAll("*").remove();
        d3.select("g#nodes").selectAll("*").remove();
    }

    const selectNode = async (node: Node) => {
        if (!treeSession) return;
        const code = codeStates[playback];
        try {
            const history = await treeSession.nodeHistory(node.id)
            currNode.current = history.node
            setSelection({
                node: history.node,
                first: history.first,
                last: history.last,
                label: node.name === "Terminal" ? code.slice(node.startIndex, node.startIndex + node.length) : mapNodeNames(node.name),
            })
        } catch (error) {
            console.error(`Failed to load the history of node ${node.id}:`, error)
        }
    }

    const unselectNode = () => {
        setSelection(null)
        currNode.current = null
    }

    const drawTree = ({ tree, uncollapseLeft, uncollapseRight }: StateTree, state: number) => {
        clearTree()
        const nothingToDraw = tree == null ||
            (tree.name == "EMPTY" && tree.children.length == 0) ||
            tree.name == "UNCOMPILABLE" ||
            (!showDerived && tree.derived)
        setBlankReason(tree == null || tree.name == "UNCOMPILABLE" ? "This state has no parse tree: the code doesn't compile here."
            : tree.name == "EMPTY" && tree.children.length == 0 ? "The file is empty in this state."
            : !showDerived && tree.derived ? "This is a bridging tree, which is hidden (see tree settings)."
            : null)
        if (!nothingToDraw) {
            CollapsibleTreeDraw({
                tree,
                code: codeStates[state],
                state,
                lastState: lastDrawnState.current,
                setHoverHighlights,
                editorRef,
                onSelectNode: selectNode,
                getSelected: () => currNode.current,
                uncollapseLeft,
                uncollapseRight,
            })
            const svg = d3.select<SVGSVGElement, unknown>("svg#tree")
            const size = svg.node()!.getBoundingClientRect()
            zoom.current!.translateExtent([[-200, -100], [size.width + 300, size.height + 100]])
            zoom.current!.scaleTo(svg, 1)
            zoom.current!.translateTo(svg, -50, 0, [0, 0])
            svg.call(zoom.current!);
        }
        lastDrawnState.current = state
    }

    const goTo = (instance: NodeInfo) => {
        setPlayback(instance.state);
        currNode.current = instance
    }

    // Previous/next follow the derived link before the temporal one.
    const goToAdjacent = async (direction: "previous" | "next") => {
        if (!treeSession || !currNode.current) return;
        try {
            const adjacent = (await treeSession.nodeHistory(currNode.current.id))[direction]
            if (adjacent) goTo(adjacent)
        } catch (error) {
            console.error(`Failed to find the ${direction} instance:`, error)
        }
    }

    return (
        <div className="flex h-full w-full flex-col">
            <div className="relative min-h-0 flex-1">
                {!fetchSuccess &&
                    <Notice title="Couldn't build parse trees">
                        The tree server didn't respond. Check that it's running (<code className="font-mono">./gradlew run</code> in <code className="font-mono">server/</code>)
                        and reload the log.
                    </Notice>}
                {loading && <Spinner caption={buildCaption(buildProgress)} />}
                {fetchSuccess && !loading && blankReason && <Notice>{blankReason}</Notice>}

                {selection &&
                    <div className="absolute left-3 top-3 z-10 w-56 rounded-lg border border-slate-200 bg-white/95 text-sm shadow-md backdrop-blur">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 pl-3 pr-1">
                            <span className="truncate font-mono font-semibold text-purple-700" title={selection.label}>{selection.label}</span>
                            <IconButton title="Deselect" onClick={unselectNode}><CloseIcon fontSize="small" /></IconButton>
                        </div>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-3 py-2 text-xs">
                            <dt className="text-slate-500">Characters</dt>
                            <dd className="tabular-nums">{selection.node.startIndex}–{selection.node.startIndex + selection.node.length - 1}</dd>
                            <dt className="text-slate-500">Node id</dt>
                            <dd className="tabular-nums">{selection.node.id}</dd>
                            <dt className="text-slate-500">Lifetime</dt>
                            <dd className="tabular-nums">events {selection.first.state}–{selection.last.state}</dd>
                        </dl>
                        <div className="flex justify-between border-t border-slate-100 px-1 py-1">
                            <IconButton title="First instance" onClick={() => goTo(selection.first)}><FirstPageIcon fontSize="small" /></IconButton>
                            <IconButton title="Previous instance" onClick={() => goToAdjacent("previous")}><ChevronLeftIcon fontSize="small" /></IconButton>
                            <IconButton title="Where it was selected" onClick={() => goTo(selection.node)}><MyLocationIcon fontSize="small" /></IconButton>
                            <IconButton title="Next instance" onClick={() => goToAdjacent("next")}><ChevronRightIcon fontSize="small" /></IconButton>
                            <IconButton title="Last instance" onClick={() => goTo(selection.last)}><LastPageIcon fontSize="small" /></IconButton>
                        </div>
                    </div>}
                <svg id="tree" className="h-full w-full">
                    <g id="links"></g>
                    <g id="nodes"></g>
                </svg>
                {treeSession && <CoverageLine coverage={treeSession.summary.coverage} />}
            </div>
            {showChart &&
                <div className="h-56 border-t border-slate-200">
                    <TreeSizeChart
                        treeSizes={treeSizes}
                        treeHeights={treeHeights}
                        derivedStates={derivedStates}
                        playback={playback}
                        setPlayback={setPlayback}
                    />
                </div>}
        </div>
    )
}

function buildCaption(progress: BuildProgress | null) {
    const count = progress && `${progress.done.toLocaleString()} of ${progress.total.toLocaleString()}`;
    switch (progress?.stage) {
        case "queued": return "Waiting for other builds to finish…";
        case "parsing": return `Building parse trees: parsing state ${count}…`;
        case "deriving": return `Building parse trees: bridging state ${count}…`;
        case "storing": return "Building parse trees: storing them…";
        default: return "Building parse trees…";
    }
}

/** How many of the task's states have a parsed tree, a bridging tree, or none. */
function CoverageLine({ coverage: { parsed, bridged, noTree } }: { coverage: Coverage }) {
    const total = parsed + bridged + noTree;
    const part = (n: number, label: string) => `${n.toLocaleString()} ${label} (${Math.round(100 * n / total)}%)`;
    return (
        <p className="pointer-events-none absolute bottom-2 left-3 text-xs tabular-nums text-slate-500">
            {total.toLocaleString()} states: {part(parsed, "parsed")} · {part(bridged, "bridged")} · {part(noTree, "no tree")}
        </p>
    )
}

/** A short message centred over the tree area. */
function Notice({ title, children }: { title?: string; children: ReactNode }) {
    return (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-sm text-center text-sm text-slate-500">
                {title && <p className="mb-1 font-medium text-slate-800">{title}</p>}
                <p>{children}</p>
            </div>
        </div>
    )
}
