import React, { useEffect, useMemo, useRef, useState } from "react"
import * as d3 from "d3";
import '../css/tree.css'
import mapNodeNames from "../utils/mapNodeNames"
import TreeSizeChart from "./TreeSizeChart";
import CloseIcon from '@mui/icons-material/Close';
import CollapsibleTreeDraw from './CollapsibleTreeDraw.jsx'
import { DisplayOptions, NodeInfo, StateTree, TreeSessionClient } from "../utils/treeApi";

// Trees are fetched from the server one state at a time (see utils/treeApi.ts). Pruning, auto-collapse,
// sibling combining and node-history walks also run on the server, using the same rules this component
// used to apply to every state's tree in the browser.
export default function Tree({treeSession, derivedStates, playback, setPlayback, codeStates, fetchSuccess, treeSizes, treeHeights, ptreeSizes, ptreeHeights, setHoverHighlights, editorRef, showPruned, showDerived, showChart, autoPrune, pruneBefore, pruneAfter, autoCombine, fetchTrees, autoFetch, selectionDf}: {treeSession: TreeSessionClient | null, [prop: string]: any}) { 
    const loading = autoFetch && !treeSession && fetchSuccess && codeStates.length > 0

    const [ selected, setSelected ] = useState(false)
    const [ selectedNode, setSelectedNode ] = useState<NodeInfo>(null);
    const currNode = useRef<NodeInfo | null>(null)

    const [ nodeName, setNodeName ] = useState("");
    const [ firstInstance, setFirstInstance ] = useState<NodeInfo>(null);
    const [ lastInstance, setLastInstance ] = useState<NodeInfo>(null) 
    const zoom = useRef(null);

    const lastPlayback = useRef(null);
    // Auto-prune bookkeeping read by CollapsibleTreeDraw; the server sends the ids relevant to each state.
    const uncollapseLList = useRef<number[]>([]);
    const uncollapseRList = useRef<number[]>([]);

    // Recently fetched trees (and in-flight requests), so stepping back and forth doesn't refetch.
    const treeCache = useRef(new Map<string, Promise<StateTree>>());
    const drawRequest = useRef(0);

    const options: DisplayOptions = useMemo(() => ({
        pruned: !!showPruned,
        autoPrune: !!autoPrune,
        pruneBefore: Number(pruneBefore) || 0,
        pruneAfter: Number(pruneAfter) || 0,
        autoCombine: !!autoCombine,
    }), [showPruned, autoPrune, pruneBefore, pruneAfter, autoCombine])
    const optionsKey = JSON.stringify(options)

    const handleZoom = (e) => {
        d3.select("g#links")
            .attr("transform", e.transform)
        d3.select("g#nodes")
            .attr("transform", e.transform)
    }

    useEffect(() => {
        let size = (d3.select("svg#tree").node() as HTMLElement).getBoundingClientRect();
        zoom.current = d3.zoom()
            .scaleExtent([0.8,4])
            .translateExtent([[-200,-100], [size.width+300, size.height+100]])
            .on("zoom", handleZoom)
    }, [])

    useEffect(() => {
        clearTree()
        setSelected(false)
        setSelectedNode(null)
        currNode.current = null
        treeCache.current.clear()
    }, [treeSession])

    const getStateTree = (state: number): Promise<StateTree> => {
        const key = `${treeSession.summary.sessionId}|${state}|${optionsKey}`
        let tree = treeCache.current.get(key)
        if (!tree) {
            tree = treeSession.stateTree(state, options)
            tree.catch(() => treeCache.current.delete(key))
            treeCache.current.set(key, tree)
            if (treeCache.current.size > 60) treeCache.current.delete(treeCache.current.keys().next().value)
        }
        return tree
    }

    useEffect(() => {
        if (!treeSession) return;
        const request = ++drawRequest.current
        const target = playback
        const run = async () => {
            // Follow the selected node into the new state, as long as its history reaches it.
            const tracking = selected && currNode.current && currNode.current.state != target
                ? treeSession.trackNode(currNode.current.id, target)
                : Promise.resolve(null)
            const [tracked, stateTree] = await Promise.all([tracking, getStateTree(target)])
            if (request != drawRequest.current) return; // a newer state was requested meanwhile
            if (tracked) currNode.current = tracked
            uncollapseLList.current = stateTree.uncollapseLeft
            uncollapseRList.current = stateTree.uncollapseRight
            buildTree(stateTree.tree, target)
            // Prefetch the neighbours so stepping through states stays smooth.
            for (const next of [target + 1, target - 1]) {
                if (next >= 0 && next < treeSession.summary.states.length) getStateTree(next).catch(() => {})
            }
        }
        run().catch(error => console.error(`Failed to load the tree for state ${target}:`, error))
    }, [treeSession, playback, showDerived, optionsKey])

    const clearTree = () => {
        d3.select("g#tree").selectAll("*").remove();
        d3.select("g#links").selectAll("*").remove();
        d3.select("g#nodes").selectAll("*").remove();
    }

    const selectNewNode = async (node) => {
        const code = codeStates[playback];
        try {
            const history = await treeSession.nodeHistory(node.id)
            setSelected(true);
            setSelectedNode(history.node);
            currNode.current = history.node
            if (node.name === "Terminal") {
                setNodeName(code.slice(node.startIndex, node.startIndex + node.length))
            } else {
                setNodeName(mapNodeNames(node.name));
            }
            setFirstInstance(history.first)
            setLastInstance(history.last)
        } catch (error) {
            console.error(`Failed to load the history of node ${node.id}:`, error)
        }
    }

    const buildTree = (parseTree, state: number) => {
        const code = codeStates[state];

        clearTree()
        
        if (parseTree === null || parseTree === undefined ||
            (parseTree["name"]=="EMPTY" && parseTree["children"].length == 0) || 
            parseTree["name"]=="UNCOMPILABLE" ||
            (!showDerived && Object.hasOwn(parseTree, "derived"))) {
                lastPlayback.current = state;
                return;
            }
            
        CollapsibleTreeDraw(parseTree, code, state, lastPlayback.current, setHoverHighlights, editorRef, selectNewNode, () => {return currNode.current}, uncollapseLList, uncollapseRList)
        
        zoom.current.scaleTo(d3.select("svg#tree"), 1)
        zoom.current.translateTo(d3.select("svg#tree"), -50, 0, [0,0])
        d3.select("svg#tree").call(zoom.current);
        
        lastPlayback.current = state
    }

    const unselectNode = () => {
        setSelected(false)
        setSelectedNode(null)
        currNode.current = null
    }

    const gotoFirstTid = () => {
        if (selected) setPlayback(firstInstance.state);
        currNode.current = firstInstance
    }

    // Previous/next follow the derived link before the temporal one, as before.
    const gotoAdjacentTid = async (direction: "previous" | "next") => {
        if (!selected || !currNode.current) return;
        try {
            const adjacent = (await treeSession.nodeHistory(currNode.current.id))[direction]
            if (adjacent) {
                setPlayback(adjacent.state);
                currNode.current = adjacent;
            }
        } catch (error) {
            console.error(`Failed to find the ${direction} instance:`, error)
        }
    }
    const gotoPreviousTid = () => gotoAdjacentTid("previous")
    const gotoNextTid = () => gotoAdjacentTid("next")

    const gotoInitialTid = () => {
        if (selected) setPlayback(selectedNode.state);
        currNode.current = selectedNode 
    }

    const gotoLastTid = () => {
        if (selected) setPlayback(lastInstance.state);
        currNode.current = lastInstance
    }

    return (
    
        <div className="h-full w-full relative">
            <div className="flex flex-col h-full w-full">
                <div className="h-full w-full">
                    { !fetchSuccess && 
                        <div>
                            <p>Server failed to build trees</p>
                        </div>
                    }
                    { loading &&
                        <div>
                            <div role="status" className="absolute -translate-x-1/2 -translate-y-1/2 top-32 left-1/2">
                                <svg aria-hidden="true" className="content-center w-32 h-32 mr-2 text-gray-200 animate-spin fill-blue-600"
                                    viewBox="0 0 100 101" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <path
                                    d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z"
                                    fill="currentColor" />
                                    <path
                                    d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z"
                                    fill="currentFill" />
                                </svg>
                            </div>
                            <div role="status" className="absolute -translate-x-1/2 -translate-y-2/3 left-1/2 top-8"> 
                                <h2 className="text-4xl font-med"> Loading... </h2>
                            </div>
                        </div>
                    }
                    
                    <div className="w-full h-full">
                        {selected &&
                        <div className="border-solid border-2 border-gray-400 rounded-sm p-2 absolute min-w-[10rem]">
                            <div className="flex flex-row">
                                <div className="ml-5 flex-initial w-full font-semibold text-lg"> { nodeName.length > 15 ? nodeName.substring(0,15)+ "..." : nodeName} </div>
                                <CloseIcon fontSize="small" color="error" className="justify-self-end m-1 cursor-pointer" onClick={unselectNode}></CloseIcon>
                            </div>
                            <div className="w-full"> (start,end): ({selectedNode.startIndex},{selectedNode.startIndex + selectedNode.length - 1}) </div>
                            <div className="w-full"> tid: {selectedNode.id} </div>
                            <div className="w-full"> first state: {firstInstance.state} </div>
                            <div className="w-full"> last state: {lastInstance.state} </div> 
                            <div className="w-full flex justify-between">
                                <span onClick={gotoFirstTid} className="font-medium text-blue-600 hover:underline cursor-pointer"> ⭰ </span>
                                <span onClick={gotoPreviousTid} className="font-medium text-blue-600 hover:underline cursor-pointer"> ⭠ </span>
                                <span onClick={gotoInitialTid} className="font-medium text-blue-600 hover:underline cursor-pointer"> ● </span>
                                <span onClick={gotoNextTid} className="font-medium text-blue-600 hover:underline cursor-pointer"> ⭢ </span> 
                                <span onClick={gotoLastTid} className="font-medium text-blue-600 hover:underline cursor-pointer"> ⭲ </span> 
                            </div>
                        </div> }
                        <svg id="tree" className="w-full h-full">
                        <g id="tree" className="w-full h-full "></g>
                        <g id="links" className="w-full h-full "></g>
                        <g id="nodes" className="w-full h-full "></g>
                        </svg>
                    </div>
                    
                </div>
                {showChart && <div className="h-min">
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