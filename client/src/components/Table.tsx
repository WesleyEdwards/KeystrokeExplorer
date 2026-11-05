import { IDataFrame } from "data-forge";
import { useMemo, useRef } from "react";
import { useContainerDimensions } from "../utils/windowDimensions";

const COLUMNS = ["EventID", "EventType", "SourceLocation", "InsertText", "DeleteText", "ClientTimestamp", "X-Compilable", "X-Metadata"];
/** Edit text columns, shown in monospace with whitespace made visible. */
const TEXT_COLUMNS = new Set(["InsertText", "DeleteText"]);
const ROW_HEIGHT = 30;
const HEADER_HEIGHT = 34;

const visible = (text: string) => text.replace(/\n/g, "↵").replace(/\t/g, "⇥").replace(/ /g, "·");

/**
 * The edit log around the current event: as many rows as fit, centred on it where possible. Clicking a row jumps
 * to that event.
 */
export default function Table({ selectionDf, playback, setPlayback }: {
    selectionDf: IDataFrame | undefined;
    playback: number;
    setPlayback: (state: number) => void;
}) {
    const rows = useMemo(() => selectionDf?.toArray() ?? [], [selectionDf]);
    const columns = useMemo(() => {
        const present = new Set(selectionDf?.getColumnNames() ?? []);
        return COLUMNS.filter(c => present.has(c));
    }, [selectionDf]);

    const container = useRef<HTMLDivElement>(null);
    const { height } = useContainerDimensions(container);
    const fit = Math.max(5, Math.floor((height - HEADER_HEIGHT) / ROW_HEIGHT));
    const start = Math.max(0, Math.min(playback - Math.floor(fit / 2), rows.length - fit));
    const shown = rows.slice(start, start + fit);

    return (
        <div ref={container} className="h-full w-full overflow-hidden">
            <table className="w-full table-fixed border-collapse text-left text-sm">
                <thead>
                    <tr className="border-b border-slate-200 bg-slate-50" style={{ height: HEADER_HEIGHT }}>
                        <th className="w-12 px-3 text-xs font-semibold text-slate-500">#</th>
                        {columns.map(c => <th key={c} className="truncate px-3 text-xs font-semibold text-slate-500" title={c}>{c}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {shown.map((row, k) => {
                        const i = start + k;
                        const current = i == playback;
                        return (
                            <tr key={i} onClick={() => setPlayback(i)} style={{ height: ROW_HEIGHT }}
                                className={`cursor-pointer border-b border-slate-100 ${current ? "bg-blue-50 shadow-[inset_3px_0_0_rgb(37,99,235)]" : "hover:bg-slate-50"}`}>
                                <td className={`px-3 tabular-nums ${current ? "font-semibold text-blue-700" : "text-slate-400"}`}>{i}</td>
                                {columns.map(c => <Cell key={c} column={c} value={row[c]} />)}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    )
}

function Cell({ column, value }: { column: string; value: unknown }) {
    const text = value == null ? "" : String(value);
    if (TEXT_COLUMNS.has(column)) {
        const color = column == "InsertText" ? "text-green-700" : "text-red-700";
        return <td className={`truncate px-3 font-mono text-xs ${color}`} title={text}>{visible(text)}</td>;
    }
    if (column == "X-Compilable" && text != "") {
        const ok = text == "1" || text.toLowerCase() == "true";
        return <td className="px-3"><span className={`inline-block h-2 w-2 rounded-full ${ok ? "bg-green-500" : "bg-red-500"}`} title={ok ? "compiles" : "doesn't compile"} /></td>;
    }
    return <td className="truncate px-3 tabular-nums text-slate-700" title={text}>{text}</td>;
}
