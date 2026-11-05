import { useMemo, useRef } from 'react';
import Plot from 'react-plotly.js';
import { useContainerDimensions } from '../utils/windowDimensions';

/** Parse tree size over time: green for parsed states, red for bridging (derived) ones. */
export default function TreeSizeChart({ treeSizes, treeHeights, derivedStates, playback }: {
    treeSizes: (number | null)[];
    treeHeights: (number | null)[];
    derivedStates: boolean[];
    playback: number;
}) {
    const containerRef = useRef<HTMLDivElement>(null);
    const container = useContainerDimensions(containerRef);
    const textRef = useRef<HTMLDivElement>(null);
    const text = useContainerDimensions(textRef);

    // Recomputed only for a new task; on a playback step Plotly gets the same traces and only moves the line.
    const traces = useMemo(() => {
        const x = [...treeSizes.keys()];
        // Each series also takes the state just before a switch, so the two lines join up.
        const series = (derived: boolean) =>
            x.map(i => derivedStates[i] == derived || (i + 1 < derivedStates.length && derivedStates[i + 1] == derived) ? treeSizes[i] : null);
        return [
            { x, y: series(false), type: 'scatter' as const, mode: 'lines' as const, line: { color: "#228B22", width: 2.5 } },
            { x, y: series(true), type: 'scatter' as const, mode: 'lines' as const, line: { color: "red", width: 2.5 } },
        ];
    }, [treeSizes, derivedStates]);

    // A loop rather than Math.min(...sizes), which overflows the stack on very long logs.
    const [minSize, maxSize] = useMemo(() => {
        let min = Infinity, max = -Infinity;
        for (const size of treeSizes) {
            if (size == null) continue;
            if (size > 0 && size < min) min = size;
            if (size > max) max = size;
        }
        return [min, max];
    }, [treeSizes]);

    return (
        <div className='flex flex-row h-full min-h-52 w-full' ref={containerRef}>
            <Plot
                className='w-full'
                data={traces}
                layout={{
                    width: container.width - text.width,
                    height: container.height * .92,
                    title: { text: 'Parse Tree Size over Time' },
                    margin: { l: 40, r: 40, b: 50, t: 60, pad: 4 },
                    showlegend: false,
                    shapes: [{
                        type: 'line',
                        x0: playback,
                        y0: minSize,
                        x1: playback,
                        y1: maxSize,
                        line: { color: '#EDBB99', width: 3 },
                    }],
                }}
                config={{ staticPlot: true }}
            />
            <div className="flex flex-col w-fit h-full text-nowrap justify-center" ref={textRef}>
                <p className="text-2xl font-bold px-4">Tree {playback}:</p>
                <p className="text-xl px-4">Size: {treeSizes[playback]}</p>
                <p className="text-xl pb-4 px-4">Height: {treeHeights[playback]}</p>
            </div>
        </div>
    )
}
