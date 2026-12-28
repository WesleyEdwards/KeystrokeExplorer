import { parseCompilable, type LogRow } from "../utils/progsnap2";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useContainerDimensions } from "../utils/windowDimensions";

const COLUMNS = ["EventID", "CodeStateSection", "EventType", "SourceLocation", "InsertText", "DeleteText", "ClientTimestamp", "X-Compilable", "X-Metadata"];
/** The order columns are hidden in as the table narrows, least important first. */
const DROP_ORDER = ["X-Metadata", "EventType", "EventID", "ClientTimestamp", "X-Compilable", "CodeStateSection", "SourceLocation", "DeleteText", "InsertText"];
/** The narrowest a column gets before the least important one is hidden. */
const MIN_COLUMN_WIDTH = 120;
/** Edit text columns, shown in monospace with whitespace made visible. */
const TEXT_COLUMNS = new Set(["InsertText", "DeleteText"]);
const ROW_HEIGHT = 30;
const HEADER_HEIGHT = 34;
/** Rows rendered beyond each edge of the view, so fast scrolling doesn't show gaps. */
const OVERSCAN = 10;

const visible = (text: string) => text.replace(/\n/g, "↵").replace(/\t/g, "⇥").replace(/ /g, "·");

/**
 * The whole edit log, freely scrollable; only the rows in view are rendered. The current event snaps to the
 * middle when playback starts and stays there while playing. When paused, stepping only scrolls if the current
 * event has left the view. Clicking a row jumps to that event. Less important columns are hidden when the table is
 * too narrow to show them all.
 */
export default function Table({ rows: selection, playback, setPlayback, playing }: {
    rows: LogRow[] | undefined;
    playback: number;
    setPlayback: (state: number) => void;
    playing: boolean;
}) {
    const rows = selection ?? [];
    // The known columns this log has (in any row: CSV rows can be short).
    const logColumns = useMemo(() => {
        const present = new Set<string>();
        for (const row of rows) for (const key in row) present.add(key);
        // Claude: the file only varies when the timeline spans files.
        const files = new Set(rows.map(row => row.CodeStateSection));
        return COLUMNS.filter(c => present.has(c) && (c != "CodeStateSection" || files.size > 1));
    }, [selection]);

    const scroller = useRef<HTMLDivElement>(null);
    const { width, height } = useContainerDimensions(scroller);
    const fit = Math.max(1, Math.floor((width - 48) / MIN_COLUMN_WIDTH)); // 48: the # column
    const dropped = DROP_ORDER.filter(c => logColumns.includes(c)).slice(0, Math.max(0, logColumns.length - fit));
    const columns = logColumns.filter(c => !dropped.includes(c));
    const bodyHeight = Math.max(0, height - HEADER_HEIGHT);
    const [scrollTop, setScrollTop] = useState(0);

    /** Whether row i is entirely inside the view (below the sticky header) at scroll position `top`. */
    const inView = (i: number, top: number) => i * ROW_HEIGHT >= top && (i + 1) * ROW_HEIGHT <= top + bodyHeight;
    const centre = (i: number) => {
        const el = scroller.current;
        if (el) el.scrollTop = i * ROW_HEIGHT - (bodyHeight - ROW_HEIGHT) / 2; // the browser clamps to the ends
    };

    // Before paint, so a step never shows a frame with the current row out of view.
    useLayoutEffect(() => {
        const el = scroller.current;
        if (!el || bodyHeight == 0) return;
        // Claude: hiding the tab (display: none) can reset the scroll position without a scroll event.
        setScrollTop(el.scrollTop);
        if (playing || !inView(playback, el.scrollTop)) centre(playback);
    }, [playback, playing, rows, bodyHeight]);

    const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    const last = Math.min(rows.length, Math.ceil((scrollTop + bodyHeight) / ROW_HEIGHT) + OVERSCAN);
    const lostCurrent = rows.length > 0 && bodyHeight > 0 && !inView(playback, scrollTop);

    return (
        <div className="relative h-full w-full">
            <div ref={scroller} className="h-full w-full overflow-y-auto" onScroll={e => setScrollTop(e.currentTarget.scrollTop)}>
                <table className="w-full table-fixed border-collapse text-left text-sm">
                    <thead>
                        <tr style={{ height: HEADER_HEIGHT }}>
                            <th className="sticky top-0 z-10 w-12 border-b border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-500">#</th>
                            {columns.map(c =>
                                <th key={c} className={`sticky top-0 z-10 truncate border-b border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-500 ${c == "ClientTimestamp" ? "w-44" : ""}`} title={c}>{c}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {first > 0 && <tr aria-hidden style={{ height: first * ROW_HEIGHT }} />}
                        {rows.slice(first, last).map((row, k) => {
                            const i = first + k;
                            const current = i == playback;
                            return (
                                <tr key={i} onClick={() => setPlayback(i)} style={{ height: ROW_HEIGHT }}
                                    className={`cursor-pointer border-b border-slate-100 ${current ? "bg-playhead-soft shadow-[inset_3px_0_0_var(--color-playhead)]" : "hover:bg-slate-50"}`}>
                                    <td className={`px-3 tabular-nums ${current ? "font-semibold text-playhead-ink" : "text-slate-400"}`}>{i}</td>
                                    {columns.map(c => <Cell key={c} column={c} value={row[c]} />)}
                                </tr>
                            );
                        })}
                        {last < rows.length && <tr aria-hidden style={{ height: (rows.length - last) * ROW_HEIGHT }} />}
                    </tbody>
                </table>
            </div>
            {lostCurrent &&
                <button type="button" onClick={() => centre(playback)}
                    className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-accent-700 shadow-md transition hover:bg-accent-50">
                    {playback * ROW_HEIGHT < scrollTop ? "↑" : "↓"} Jump to current event ({playback})
                </button>}
        </div>
    )
}

function Cell({ column, value }: { column: string; value: unknown }) {
    // Papa's dynamicTyping turns ISO timestamps into Dates; show them as written.
    const text = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
    if (TEXT_COLUMNS.has(column)) {
        const color = column == "InsertText" ? "text-green-700" : "text-red-700";
        return <td className={`truncate px-3 font-mono text-xs ${color}`} title={text}>{visible(text)}</td>;
    }
    if (column == "X-Compilable" && text != "") {
        const ok = parseCompilable(value);
        return <td className="px-3"><span className={`inline-block h-2 w-2 rounded-full ${ok ? "bg-green-500" : "bg-red-500"}`} title={ok ? "compiles" : "doesn't compile"} /></td>;
    }
    // Claude: 0 is what setup events have, not a real time.
    if (column == "ClientTimestamp" && (typeof value == "number" && value > 0 || value instanceof Date)) {
        const time = new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
        return <td className="truncate px-3 tabular-nums text-slate-700" title={text}>{time}</td>;
    }
    if (column == "CodeStateSection") {
        return <td className="truncate px-3 font-mono text-xs text-slate-700" title={text}>{text.split("/").pop()}</td>;
    }
    return <td className="truncate px-3 tabular-nums text-slate-700" title={text}>{text}</td>;
}
