import { parseCompilable, type LogRow } from "../utils/progsnap2";
import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { buildCodeProcess } from "../utils/codeProcessModel";

import "../css/codeProcess.css"

const BAR = "#0080a6";
const MARK = "#d1344b";
const COMPILES = "#4fb87f";
const PLAYBAR = "var(--color-playhead)";

type ChartData = ReturnType<typeof buildCodeProcess> & { compilable: (boolean | null)[] | null };

/** Pixels per event on the y axis. */
const scale = (data: ChartData, height: number) => height / (data.lastEvent == 0 ? 1 : data.lastEvent);

/**
 * Draws the chart: one column per character ever typed (x, document order), spanning the events it existed for
 * (y, first event at the top), with red ticks where it was typed and deleted, and whether each state compiled
 * down the left edge. Sizes match the old SVG version, whose 1px strokes widened every mark.
 */
function draw(canvas: HTMLCanvasElement, data: ChartData, width: number, height: number) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const { changes } = data;
    if (changes.length == 0) return;
    const w = width / changes.length;
    const f = scale(data, height);

    ctx.fillStyle = BAR;
    for (let i = 0; i < changes.length; ++i) {
        const c = changes[i];
        ctx.fillRect(i * w - 0.5, c.start * f - 0.5, w + 1, (c.end - c.start) * f + 1);
    }
    ctx.fillStyle = MARK;
    for (let i = 0; i < changes.length; ++i) {
        const c = changes[i];
        ctx.fillRect(i * w - 0.25, c.start * f - 0.75, w + 0.5, 1);
        ctx.fillRect(i * w - 0.25, c.end * f - 0.75, w + 0.5, 1);
    }
    if (data.compilable) {
        data.compilable.forEach((ok, i) => {
            if (ok == null) return;
            ctx.fillStyle = ok ? COMPILES : MARK;
            ctx.fillRect(0, i * f - 2.25, 2.25, 4);
        });
    }
}

/**
 * The code process chart, drawn once per task (and on resize) into a canvas. The playbar is a separate element
 * moved with a CSS transform, so playback never redraws the chart.
 */
export default function CodeProcess({ rows, playback, setPlayback }: {
    rows: LogRow[] | undefined;
    playback: number;
    setPlayback: (state: number) => void;
}) {
    const container = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });

    const data = useMemo<ChartData | null>(() => {
        if (rows == null || rows.length == 0) return null;
        const compilable = rows.map(row => parseCompilable(row["X-Compilable"]));
        return {
            ...buildCodeProcess(rows),
            compilable: compilable.some(ok => ok != null) ? compilable : null,
        };
    }, [rows]);

    useEffect(() => {
        const element = container.current!;
        const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!canvas.current || size.width == 0) return;
        if (data) draw(canvas.current, data, size.width, size.height);
        else canvas.current.getContext("2d")!.clearRect(0, 0, canvas.current.width, canvas.current.height);
    }, [data, size]);

    const playbarY = data ? playback * scale(data, size.height) - 2 : 0;

    /** Goes to the event at the pointer's height, while the chart is pressed. */
    const seekTo = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!data || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
        setPlayback(Math.max(0, Math.min(data.lastEvent, Math.round(y / scale(data, size.height)))));
    };

    return (
        <div className="flex h-full flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
                <Legend swatch={<span className="h-3 w-3 rounded-xs" style={{ background: BAR }} />}>a character, from typed to deleted</Legend>
                <Legend swatch={<span className="h-0.5 w-3" style={{ background: MARK }} />}>typed / deleted</Legend>
                {data?.compilable && <Legend swatch={<span className="flex h-3 w-1"><span className="flex-1" style={{ background: COMPILES }} /><span className="flex-1" style={{ background: MARK }} /></span>}>compiles (left edge)</Legend>}
                <Legend swatch={<span className="h-0.5 w-3" style={{ background: PLAYBAR }} />}>current event</Legend>
                <span className="ml-auto">click or drag to move through time</span>
            </div>
            <div className="flex min-h-0 flex-1 gap-2 p-3 pl-1">
                <div className="flex w-5 items-center justify-center">
                    <span className="rotate-90 whitespace-nowrap text-[11px] text-slate-400">time →</span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                    <div id="chart" ref={container} className={`touch-none ${data ? "cursor-crosshair" : ""}`}
                        onPointerDown={e => {
                            if (e.button != 0) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            seekTo(e);
                        }}
                        onPointerMove={seekTo}>
                        <canvas ref={canvas} style={{ width: size.width, height: size.height }} />
                        {data && <div className="playbar" style={{ background: PLAYBAR, transform: `translateY(${playbarY}px)` }} />}
                    </div>
                    <span className="pt-1 text-center text-[11px] text-slate-400">every character ever typed, in document order →</span>
                </div>
            </div>
        </div>
    )
}

function Legend({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
    return <span className="flex items-center gap-1.5">{swatch}{children}</span>;
}
