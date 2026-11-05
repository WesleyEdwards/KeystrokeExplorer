import { useMemo, useRef } from 'react';
import type { MouseEvent } from 'react';
import { line, scaleLinear } from 'd3';
import { useContainerDimensions } from '../utils/windowDimensions';

const MARGIN = { left: 44, right: 12, top: 28, bottom: 24 };
const PARSED = "#228B22";
const BRIDGED = "#dc2626";
const PLAYBAR = "#EDBB99";

/**
 * Parse tree size over time: green for parsed states, red for bridging (derived) ones, with the current event
 * marked. Click to jump to an event.
 */
export default function TreeSizeChart({ treeSizes, treeHeights, derivedStates, playback, setPlayback }: {
    treeSizes: (number | null)[];
    treeHeights: (number | null)[];
    derivedStates: boolean[];
    playback: number;
    setPlayback: (state: number) => void;
}) {
    const containerRef = useRef<HTMLDivElement>(null);
    const { width, height } = useContainerDimensions(containerRef);
    const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
    const plotHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);

    const maxSize = useMemo(() => treeSizes.reduce<number>((max, size) => size != null && size > max ? size : max, 0), [treeSizes]);
    const x = useMemo(() => scaleLinear().domain([0, Math.max(1, treeSizes.length - 1)]).range([0, plotWidth]), [treeSizes, plotWidth]);
    const y = useMemo(() => scaleLinear().domain([0, Math.max(1, maxSize)]).nice().range([plotHeight, 0]), [maxSize, plotHeight]);

    // Recomputed only for a new task or size; each series also takes the state just before a switch, so the
    // two lines join up.
    const paths = useMemo(() => {
        const series = (derived: boolean) => treeSizes.map((size, i) =>
            derivedStates[i] == derived || (i + 1 < derivedStates.length && derivedStates[i + 1] == derived) ? size : null);
        const path = line<number | null>().defined(size => size != null).x((_, i) => x(i)).y(size => y(size!));
        return { parsed: path(series(false)) ?? "", bridged: path(series(true)) ?? "" };
    }, [treeSizes, derivedStates, x, y]);

    const seek = (e: MouseEvent<SVGRectElement>) => {
        const left = e.clientX - e.currentTarget.getBoundingClientRect().left;
        setPlayback(Math.max(0, Math.min(treeSizes.length - 1, Math.round(x.invert(left)))));
    };

    return (
        <div className="flex h-full w-full">
            <div ref={containerRef} className="relative min-w-0 flex-1">
                <div className="absolute left-3 top-1.5 flex items-center gap-3 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">Parse tree size over time</span>
                    <span className="flex items-center gap-1"><span className="h-0.5 w-3" style={{ background: PARSED }} />parsed</span>
                    <span className="flex items-center gap-1"><span className="h-0.5 w-3" style={{ background: BRIDGED }} />bridging</span>
                </div>
                {width > 0 &&
                    <svg width={width} height={height} className="block text-[10px] text-slate-400">
                        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
                            {y.ticks(4).map(tick =>
                                <g key={tick} transform={`translate(0,${y(tick)})`}>
                                    <line x2={plotWidth} stroke="currentColor" strokeOpacity={0.25} />
                                    <text x={-6} dy="0.32em" textAnchor="end" fill="currentColor">{tick}</text>
                                </g>)}
                            {x.ticks(6).filter(Number.isInteger).map(tick =>
                                <text key={tick} x={x(tick)} y={plotHeight + 16} textAnchor="middle" fill="currentColor">{tick}</text>)}
                            <path d={paths.parsed} fill="none" stroke={PARSED} strokeWidth={2} />
                            <path d={paths.bridged} fill="none" stroke={BRIDGED} strokeWidth={2} />
                            <line x1={x(playback)} x2={x(playback)} y2={plotHeight} stroke={PLAYBAR} strokeWidth={2.5} />
                            <rect width={plotWidth} height={plotHeight} fill="transparent" className="cursor-crosshair" onClick={seek} />
                        </g>
                    </svg>}
            </div>
            <dl className="flex w-36 flex-col justify-center gap-0.5 border-l border-slate-100 px-4 text-sm">
                <dt className="text-xs uppercase tracking-wide text-slate-500">Tree {playback}</dt>
                <dd className="tabular-nums"><span className="text-slate-500">Size</span> {treeSizes[playback] ?? "–"}</dd>
                <dd className="tabular-nums"><span className="text-slate-500">Height</span> {treeHeights[playback] ?? "–"}</dd>
            </dl>
        </div>
    )
}
