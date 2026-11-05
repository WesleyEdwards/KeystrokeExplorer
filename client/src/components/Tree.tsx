import { useEffect, useMemo, useRef, useState } from "react"
import type { MutableRefObject } from "react"
import * as d3 from "d3";
import type { editor } from "monaco-editor";
import CloseIcon from '@mui/icons-material/Close';
import '../css/tree.css'
import mapNodeNames from "../utils/mapNodeNames"
import { Node } from "../utils/Node";
import { CodeHighlight } from "../utils/types";
import { DisplayOptions, NodeInfo, StateTree, TreeSessionClient } from "../utils/treeApi";
import TreeSizeChart from "./TreeSizeChart";
import CollapsibleTreeDraw from './CollapsibleTreeDraw'
import Spinner from "./Spinner";

export type TreeProps = {
    treeSession: TreeSessionClient | null;
    derivedStates: boolean[];
    playback: number;
    setPlayback: (state: number) => void;
    codeStates: string[];
    fetchSuccess: boolean;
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
export default function Tree({ treeSession, derivedStates, playback, setPlayback, codeStates, fetchSuccess, treeSizes, treeHeights, setHoverHighlights, editorRef, showPruned, showDerived, showChart, autoPrune, pruneBefore, pruneAfter, autoCombine }: TreeProps) {
    const loading = !treeSession && fetchSuccess && codeStates.length > 0

    const [selection, setSelection] = useState<Selection | null>(null)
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
        const size = d3.select<SVGSVGElement, unknown>("svg#tree").node()!.getBoundingClientRect();
        zoom.current = d3.zoom<SVGSVGElement, unknown>()
            .scaleExtent([0.8, 4])
            .translateExtent([[-200, -100], [size.width + 300, size.height + 100]])
            .on("zoom", e => {
                d3.select("g#links").attr("transform", e.transform)
                d3.select("g#nodes").attr("transform", e.transform)
            })
    }, [])

    useEffect(() => {
        clearTree()
        unselectNode()
        treeCache.current.clear()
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
        if (!treeSession) return;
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
    }, [treeSession, playback, showDerived, optionsKey])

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

    const navLink = "font-medium text-blue-600 hover:underline cursor-pointer"

    return (
        <div className="h-full w-full relative">
            <div className="flex flex-col h-full w-full">
                <div className="h-full w-full">
                    {!fetchSuccess && <p>Server failed to build trees</p>}
                    {loading && <Spinner caption="Loading..." top="top-32" captionTop="top-8" />}

                    <div className="w-full h-full">
                        {selection &&
                            <div className="border-solid border-2 border-gray-400 rounded-sm p-2 absolute min-w-[10rem]">
                                <div className="flex flex-row">
                                    <div className="ml-5 flex-initial w-full font-semibold text-lg">
                                        {selection.label.length > 15 ? selection.label.substring(0, 15) + "..." : selection.label}
                                    </div>
                                    <CloseIcon fontSize="small" color="error" className="justify-self-end m-1 cursor-pointer" onClick={unselectNode} />
                                </div>
                                <div className="w-full"> (start,end): ({selection.node.startIndex},{selection.node.startIndex + selection.node.length - 1}) </div>
                                <div className="w-full"> tid: {selection.node.id} </div>
                                <div className="w-full"> first state: {selection.first.state} </div>
                                <div className="w-full"> last state: {selection.last.state} </div>
                                <div className="w-full flex justify-between">
                                    <span title="First instance" onClick={() => goTo(selection.first)} className={navLink}> ⭰ </span>
                                    <span title="Previous instance" onClick={() => goToAdjacent("previous")} className={navLink}> ⭠ </span>
                                    <span title="Where it was selected" onClick={() => goTo(selection.node)} className={navLink}> ● </span>
                                    <span title="Next instance" onClick={() => goToAdjacent("next")} className={navLink}> ⭢ </span>
                                    <span title="Last instance" onClick={() => goTo(selection.last)} className={navLink}> ⭲ </span>
                                </div>
                            </div>}
                        <svg id="tree" className="w-full h-full">
                            <g id="links" className="w-full h-full"></g>
                            <g id="nodes" className="w-full h-full"></g>
                        </svg>
                    </div>
                </div>
                {showChart &&
                    <div className="h-min">
                        <TreeSizeChart
                            treeSizes={treeSizes}
                            treeHeights={treeHeights}
                            derivedStates={derivedStates}
                            playback={playback}
                        />
                    </div>}
            </div>
        </div>
    )
}
