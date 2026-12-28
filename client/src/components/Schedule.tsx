import { useMemo, useState } from "react";
import { isSetupRow, rowTime, SESSION_GAP, type LogRow, type WorkSession } from "../utils/progsnap2";

const HOUR = 60 * 60 * 1000;

/** A session's stretch within one day: [from] and [to] are ms since that day's midnight. */
type Segment = { session: number; from: number; to: number };

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);
const nextDay = (dayStart: number) => { const d = new Date(dayStart); d.setDate(d.getDate() + 1); return d.getTime(); };

const clock = (time: number) => new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const day = (time: number) => new Date(time).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const hourLabel = (hour: number) => new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: "numeric" });

function duration(ms: number) {
    const minutes = Math.round(ms / 60000);
    if (minutes < 1) return "<1 min";
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/**
 * When the student worked: each day's work sessions laid out over the hours of the day, totals, and a list of
 * the sessions. Pressing or dragging on the chart goes to the edit at that time; clicking a session in the list
 * jumps to its first event. Times are in this browser's time zone.
 */
export default function Schedule({ sessions, rows, playback, setPlayback }: {
    sessions: WorkSession[];
    rows: LogRow[];
    playback: number;
    setPlayback: (state: number) => void;
}) {
    const [hovered, setHovered] = useState<number | null>(null);

    // Each day worked, with its sessions split at midnight, and the hours of the day that any work falls in.
    const { days, firstHour, lastHour } = useMemo(() => {
        const days = new Map<number, Segment[]>();
        sessions.forEach(({ startTime, endTime }, session) => {
            for (let dayStart = startOfDay(startTime); dayStart <= endTime; dayStart = nextDay(dayStart)) {
                const from = Math.max(startTime, dayStart) - dayStart;
                const to = Math.min(endTime, nextDay(dayStart) - 1) - dayStart;
                days.set(dayStart, [...days.get(dayStart) ?? [], { session, from, to }]);
            }
        });
        const segments = [...days.values()].flat();
        const firstHour = Math.floor(Math.min(...segments.map(s => s.from)) / HOUR);
        const lastHour = Math.max(firstHour + 1, Math.ceil(Math.max(...segments.map(s => s.to)) / HOUR));
        return { days, firstHour, lastHour };
    }, [sessions]);

    if (sessions.length == 0) {
        return <div className="flex h-full items-center justify-center p-6 text-sm text-slate-500">This log has no usable timestamps, so there's no schedule to show.</div>;
    }

    const current = sessions.findLastIndex(s => s.first <= playback);
    const now = rows[playback] ? rowTime(rows[playback]) : NaN;
    const span = (lastHour - firstHour) * HOUR;
    const x = (msIntoDay: number) => (msIntoDay - firstHour * HOUR) / span * 100;
    const step = lastHour - firstHour <= 8 ? 1 : lastHour - firstHour <= 16 ? 2 : 3;
    const ticks = Array.from({ length: Math.floor((lastHour - firstHour) / step) + 1 }, (_, k) => firstHour + k * step);

    const worked = sessions.reduce((sum, s) => sum + s.endTime - s.startTime, 0);
    const spanDays = Math.round((startOfDay(sessions.at(-1)!.endTime) - startOfDay(sessions[0].startTime)) / (24 * HOUR)) + 1;
    const shown = hovered ?? (current >= 0 ? current : null);

    /** Goes to the latest edit at the pointer's time, on the day it's level with, while the chart is pressed. */
    const seekTo = (e: React.PointerEvent<HTMLDivElement>) => {
        const chart = e.currentTarget;
        if (!chart.hasPointerCapture(e.pointerId)) return;
        const { top, height } = chart.getBoundingClientRect();
        const level = Math.floor((e.clientY - top) / height * days.size);
        const [dayStart, segments] = [...days][Math.max(0, Math.min(days.size - 1, level))];
        const track = chart.querySelector("[data-track]")!.getBoundingClientRect();
        const msIntoDay = firstHour * HOUR + (e.clientX - track.left) / track.width * span;
        // Claude: left of the day's first edit there's nothing earlier that day, so stay on that edit.
        const time = dayStart + Math.max(msIntoDay, segments[0].from);
        setPlayback(rows.findLastIndex(row => !isSetupRow(row) && rowTime(row) <= time));
    };

    return (
        <div className="h-full overflow-y-auto p-4 text-sm text-slate-700">
            <div className="mb-5 flex flex-wrap gap-x-10 gap-y-3 border-b border-slate-200 pb-4">
                <Stat label="Time worked" value={duration(worked)} />
                <Stat label="Sessions" value={String(sessions.length)} />
                <Stat label="Days worked" value={`${days.size} of ${spanDays}`} />
            </div>

            <div className="mb-2 flex h-5 gap-4 text-xs text-slate-500">
                <p className="truncate">
                    {shown != null
                        ? <SessionSummary session={sessions[shown]} number={shown + 1} />
                        : "Hover a session to see it."}
                </p>
                <span className="ml-auto shrink-0">click or drag to move through time</span>
            </div>

            <div className="mb-1 ml-28 mr-5 flex text-[11px] text-slate-400">
                <div className="relative h-4 flex-1">
                    {ticks.map(hour =>
                        <span key={hour} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(hour * HOUR)}%` }}>{hourLabel(hour)}</span>)}
                </div>
            </div>
            <div className="mb-6 mr-5 cursor-crosshair touch-pan-y select-none"
                onPointerDown={e => {
                    if (e.button != 0) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    seekTo(e);
                }}
                onPointerMove={seekTo}>
                {[...days].map(([dayStart, segments]) =>
                    <div key={dayStart} className="flex h-7 items-center">
                        <div className="w-28 shrink-0 pr-3 text-right text-xs text-slate-500">{day(dayStart)}</div>
                        <div data-track className="relative h-full flex-1 border-b border-slate-100">
                            {ticks.map(hour =>
                                <div key={hour} className="absolute inset-y-0 border-l border-slate-100" style={{ left: `${x(hour * HOUR)}%` }} />)}
                            {segments.map(({ session, from, to }) =>
                                // Claude: a hit area taller than the bar, so short sessions are easy to point at.
                                <div key={`${session}-${from}`}
                                    className="group absolute inset-y-0 flex items-center"
                                    style={{ left: `${x(from)}%`, width: `max(4px, ${(to - from) / span * 100}%)` }}
                                    onMouseEnter={() => setHovered(session)} onMouseLeave={() => setHovered(null)}>
                                    <span className={`h-3 w-full rounded-xs ${session == current ? "bg-accent-700" : "bg-accent-300 group-hover:bg-accent-400"}`} />
                                </div>)}
                            {Number.isFinite(now) && startOfDay(now) == dayStart &&
                                <div className="pointer-events-none absolute inset-y-0 z-10 w-[3px] -translate-x-1/2 bg-playhead outline outline-accent-900/70" style={{ left: `${x(now - dayStart)}%` }} title="Current event" />}
                        </div>
                    </div>)}
            </div>

            <h3 className="mb-2 text-xs font-semibold text-slate-500">Sessions</h3>
            <p className="mb-2 text-xs text-slate-400">A pause of more than {SESSION_GAP / 60000} minutes starts a new session. n / p jump between them.</p>
            <table className="w-full text-left text-xs">
                <thead className="text-slate-500">
                    <tr className="border-b border-slate-200">
                        <th className="py-1.5 pr-3 font-medium">#</th>
                        <th className="py-1.5 pr-3 font-medium">Day</th>
                        <th className="py-1.5 pr-3 font-medium">Time</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Length</th>
                        <th className="py-1.5 text-right font-medium">Edits</th>
                    </tr>
                </thead>
                <tbody className="tabular-nums">
                    {sessions.map((s, i) =>
                        <tr key={s.first} onClick={() => setPlayback(s.first)}
                            onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)}
                            className={`cursor-pointer border-b border-slate-100 ${i == current ? "bg-playhead-soft font-medium text-slate-900" : "hover:bg-slate-50"}`}>
                            <td className="py-1 pr-3 text-slate-400">{i + 1}</td>
                            <td className="py-1 pr-3">{day(s.startTime)}</td>
                            <td className="py-1 pr-3">{clock(s.startTime)} – {clock(s.endTime)}</td>
                            <td className="py-1 pr-3 text-right">{duration(s.endTime - s.startTime)}</td>
                            <td className="py-1 text-right">{s.edits}</td>
                        </tr>)}
                </tbody>
            </table>
        </div>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <div className="text-xs text-slate-500">{label}</div>
            <div className="font-mono text-2xl text-accent-800">{value}</div>
        </div>
    );
}

function SessionSummary({ session, number }: { session: WorkSession; number: number }) {
    return <>
        <span className="font-medium text-slate-700">Session {number}</span>
        {" · "}{day(session.startTime)}, {clock(session.startTime)} – {clock(session.endTime)}
        {" · "}{duration(session.endTime - session.startTime)} · {session.edits} edit{session.edits == 1 ? "" : "s"}
    </>;
}
