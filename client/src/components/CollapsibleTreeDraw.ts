// Draws one state's parse tree into svg#tree (g#links, g#nodes), adapted from the Observable collapsible tree
// example. Auto-pruned subtrees start collapsed; when stepping between states, subtrees that the server marks as
// newly (un)collapsed animate open or shut so the reader can follow what changed.
import * as d3 from "d3";
import type { MutableRefObject } from "react";
import type { editor } from "monaco-editor";
import mapNodeNames from "../utils/mapNodeNames";
import { Node } from "../utils/Node";
import { NodeInfo } from "../utils/treeApi";
import { CodeHighlight } from "../utils/types";

/** A d3 hierarchy node, with the extra bookkeeping the collapsible layout keeps on it. */
interface DrawNode {
    data: Node;
    parent: DrawNode | null;
    /** Shown children: undefined for a leaf, null while collapsed. */
    children?: DrawNode[] | null;
    /** All children, whether shown or not. */
    _children?: DrawNode[];
    /** Data-join key (the node's index in the hierarchy). */
    key: number;
    x: number;
    y: number;
    /** Position before the last update, for transitions. */
    x0: number;
    y0: number;
    descendants(): DrawNode[];
    links(): { source: DrawNode; target: DrawNode }[];
    eachBefore(callback: (node: DrawNode) => void): void;
}

export type DrawTreeOptions = {
    tree: Node;
    /** The code at this state, for Terminal labels. */
    code: string;
    state: number;
    /** The state drawn before this one (null on the first draw); decides which way subtrees animate. */
    lastState: number | null;
    setHoverHighlights: (highlights: CodeHighlight[]) => void;
    editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>;
    onSelectNode: (node: Node) => void;
    /** The node selected in the tree panel, if any; it and its ancestors are never collapsed. */
    getSelected: () => NodeInfo | null;
    /** Nodes to reopen when stepping backward (collapsed going forward). */
    uncollapseLeft: number[];
    /** Nodes to collapse again when stepping backward (reopened going forward). */
    uncollapseRight: number[];
};

const DURATION = 250;
const PURPLE = "purple";
const BLUE = "#364e74";
const RED = "#FF0000";
const AMBER = "#FFBF00";
const TURQUOISE = "#40E0D0";
const BLACK = "#000000";

export default function CollapsibleTreeDraw({ tree: data, code, state, lastState, setHoverHighlights, editorRef, onSelectNode, getSelected, uncollapseLeft, uncollapseRight }: DrawTreeOptions) {
    const forward = (lastState ?? 0) < state;
    const backward = (lastState ?? 0) > state;

    const svg = d3.select<SVGSVGElement, unknown>("svg#tree");
    const size = svg.node()!.getBoundingClientRect();
    const layout = d3.tree<Node>().size([size.height, size.width * 0.8]);
    const diagonal = d3.linkHorizontal<unknown, { x: number; y: number }>().x(d => d.y).y(d => d.x);

    const root = d3.hierarchy(data) as unknown as DrawNode;
    root.x0 = 10;
    root.y0 = 10;
    root.descendants().forEach((d, i) => {
        d.key = i;
        d._children = d.children ?? undefined;
    });

    const gLink = d3.select<SVGGElement, unknown>("g#links").attr("transform", "translate(75, 0)");
    const gNode = d3.select<SVGGElement, unknown>("g#nodes")
        .attr("cursor", "pointer")
        .attr("pointer-events", "all")
        .attr("transform", "translate(75, 0)");

    const isSelected = (d: DrawNode) => d.data.id == getSelected()?.id;

    const symbolOfSize = (area: number) => d3.symbol<DrawNode>().size(area).type(({ data: n }) => {
        if (n.combSiblings) return d3.symbolDiamond;
        if (n.transient) return d3.symbolCircle;
        if (n.changed || n.newChanged) return d3.symbolSquare;
        if (n.childrenChanged || n.newChildrenChanged) return d3.symbolTriangle;
        return d3.symbolCircle;
    });

    // Filled: changed in this edit. Hollow: changed earlier. The stroke says how.
    const fill = (d: DrawNode) => {
        const n = d.data;
        if (isSelected(d)) return PURPLE;
        if (n.combSiblings) return BLACK;
        if (n.newChanged) return RED;
        if (n.newChildrenChanged) return AMBER;
        if (n.newTransient) return TURQUOISE;
        if (n.transient || n.changed || n.childrenChanged) return "#FFFFFF";
        return BLUE;
    };
    const stroke = (d: DrawNode) => {
        const n = d.data;
        if (isSelected(d)) return PURPLE;
        if (n.combSiblings) return BLACK;
        if (n.transient || n.newTransient) return TURQUOISE;
        if (n.changed || n.newChanged) return RED;
        if (n.childrenChanged || n.newChildrenChanged) return AMBER;
        return BLUE;
    };

    /** Whether the selected node is `node` or one of its shown descendants. */
    const containsSelected = (node: DrawNode): boolean => {
        const selected = getSelected();
        if (selected == null) return false;
        const search = (n: DrawNode): boolean => n.data.id == selected.id || (n.children ?? []).some(search);
        return search(node);
    };

    // Collapses the subtrees that should start collapsed in this state, bottom up, before the first render.
    function collapse(node: DrawNode) {
        if (!node.children || node.children.length == 0) return;
        node.children.forEach(collapse);
        const n = node.data;
        if ((n.collapse && !(n.newLCollapse && forward)) ||
            (n.newRCollapse && forward) ||
            (n.newLCollapse && backward) ||
            (uncollapseLeft.includes(n.id) && backward)
        ) {
            if (containsSelected(node)) return;
            node.children = null;
        }
        if (uncollapseRight.includes(n.id) && backward) {
            node.children = node._children;
        }
    }

    // After the first render, animates the subtrees that open or close on this step.
    function animateCollapses(node: DrawNode) {
        const n = node.data;
        if ((n.newLCollapse && forward) || (uncollapseRight.includes(n.id) && backward)) {
            if (containsSelected(node)) return;
            node.children = null;
            update(node, false);
            return;
        }
        if ((uncollapseLeft.includes(n.id) && backward) || (n.newRCollapse && forward)) {
            node.children = node._children;
            update(node, false);
        }
        node.children?.forEach(animateCollapses);
    }

    const isCollapsed = (d: DrawNode) => d.children === null && (d._children?.length ?? 0) > 0;

    /** Re-lays out the tree; on a `newRender` nodes appear in place, otherwise they grow from / shrink into `source`. */
    function update(source: DrawNode, newRender: boolean) {
        const nodes = root.descendants().reverse();
        const links = root.links();
        layout(root as unknown as d3.HierarchyNode<Node>);
        // Typed loosely so node and link transitions (different element types) can both follow it.
        const transition = svg.transition().duration(DURATION) as unknown as d3.Transition<d3.BaseType, unknown, null, undefined>;

        const node = gNode.selectAll<SVGGElement, DrawNode>("g").data(nodes, d => d.key);

        const nodeEnter = node.enter().append("g")
            .attr("transform", d => newRender ? `translate(${d.y},${d.x})` : `translate(${source.y0},${source.x0})`)
            .attr("fill-opacity", newRender ? 1 : 0)
            .attr("stroke-opacity", newRender ? 1 : 0);

        nodeEnter.append("path")
            .style("stroke-width", 3)
            .attr("fill", fill)
            .attr("d", symbolOfSize(50))
            .attr("id", d => `tid-${d.data.id}`)
            .attr("stroke", stroke)
            .on("mouseover", function (_event, d) {
                d3.select(this).transition().duration(2).attr("d", symbolOfSize(200)(d)).attr("fill", PURPLE);

                // Highlight the node's code in the editor.
                const model = editorRef.current?.getModel();
                if (model) {
                    const start = model.getPositionAt(d.data.startIndex);
                    const end = model.getPositionAt(d.data.startIndex + d.data.length);
                    setHoverHighlights([{
                        startLineNumber: start.lineNumber,
                        startColumn: start.column,
                        endLineNumber: end.lineNumber,
                        endColumn: end.column,
                    }]);
                }

                // Enlarge its ancestors.
                for (let parent = d.parent; parent; parent = parent.parent) {
                    d3.select<SVGPathElement, DrawNode>(`#tid-${parent.data.id}`)
                        .attr("d", symbolOfSize(130))
                        .attr("fill", PURPLE)
                        .classed("highlighted-parent", true);
                }
            })
            .on("mouseout", function (_event, d) {
                d3.select(this).transition().duration(2).attr("d", symbolOfSize(50)(d)).attr("fill", fill(d));
                setHoverHighlights([]);
                d3.selectAll<SVGPathElement, DrawNode>(".highlighted-parent")
                    .attr("d", symbolOfSize(50))
                    .attr("fill", fill)
                    .classed("highlighted-parent", false);
            })
            .on("click", (event: MouseEvent, d) => {
                if (event.altKey) { // alt-click toggles a subtree by hand
                    d.children = d.children ? null : d._children;
                    update(d, false);
                } else if (!d.data.combSiblings) {
                    onSelectNode(d.data);
                }
            });

        // Leaves are labelled to the right of the node, inner nodes above-left; bold labels are collapsed subtrees.
        nodeEnter.append("text")
            .attr("x", d => d._children ? -6 : 6)
            .text(d => d.data.name == "Terminal"
                ? code.slice(d.data.startIndex, d.data.startIndex + d.data.length)
                : mapNodeNames(d.data.name))
            .attr("class", "text")
            .attr("font-weight", d => isCollapsed(d) ? 700 : 400)
            .attr("text-anchor", d => d.children === undefined ? "start" : "end")
            .style("font-size", "14px")
            .attr("dx", d => d.children === undefined ? 5 : -5)
            .attr("dy", d => d.children === undefined ? 5 : -10)
            .clone(true).lower()
            .attr("stroke-linejoin", "round")
            .attr("stroke-width", 3)
            .attr("stroke", "white");

        const nodeUpdate = node.merge(nodeEnter).transition()
            .attr("fill-opacity", 1)
            .attr("stroke-opacity", 1);
        if (!newRender) nodeUpdate.attr("transform", d => `translate(${d.y},${d.x})`);

        node.selectAll<SVGTextElement, DrawNode>("text").transition()
            .attr("font-weight", d => isCollapsed(d) ? 700 : 400);

        node.exit<DrawNode>().transition(transition).remove()
            .attr("transform", `translate(${source.y},${source.x})`)
            .attr("fill-opacity", 0)
            .attr("stroke-opacity", 0);

        const link = gLink.selectAll<SVGPathElement, { source: DrawNode; target: DrawNode }>("path")
            .data(links, d => d.target.key);

        const linkEnter = link.enter().append("path").attr("class", "link");
        if (newRender) {
            linkEnter.attr("d", diagonal);
        } else {
            const from = { x: source.x0, y: source.y0 };
            linkEnter.attr("d", () => diagonal({ source: from, target: from }));
        }
        link.merge(linkEnter).transition(transition).attr("d", diagonal);

        link.exit().transition(transition).remove()
            .attr("d", () => {
                const to = { x: source.x, y: source.y };
                return diagonal({ source: to, target: to });
            });

        root.eachBefore(d => {
            d.x0 = d.x;
            d.y0 = d.y;
        });
    }

    collapse(root);
    update(root, true);
    animateCollapses(root);
}
