import { useEffect, useMemo, useRef, useState } from "react";
import { isSetupRow, rowTime, workSessions, type LogRow } from "../utils/progsnap2";

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/**
 * How auto-replay paces itself. "realtime" waits as long as the student did between edits, divided by
 * `realtimeSpeed` (long pauses are capped); "fixed" steps at `fixedRate` events a second regardless of timestamps.
 */
export type PlaybackMode = "realtime" | "fixed";
export type PlaybackSettings = { mode: PlaybackMode; realtimeSpeed: number; fixedRate: number };

/** Speed-up factors for real timing, and events per second for a fixed rate; [ and ] step through them. */
export const REALTIME_SPEEDS = [1, 2, 5, 10, 20, 50, 100];
export const FIXED_RATES = [1, 2, 5, 10, 20, 30, 60];
const DEFAULTS: PlaybackSettings = { mode: "realtime", realtimeSpeed: 10, fixedRate: 10 };
const STORAGE_KEY = "keystroke-explorer.playback";
/** In real timing, the longest wait between two events (ms), however long the student paused. */
export const MAX_REALTIME_DELAY = 3000;

function loadSettings(): PlaybackSettings {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
        if (saved && (saved.mode == "realtime" || saved.mode == "fixed") &&
            REALTIME_SPEEDS.includes(saved.realtimeSpeed) && FIXED_RATES.includes(saved.fixedRate)) return saved;
    } catch { /* storage unavailable: use the defaults */ }
    return DEFAULTS;
}

/** Each event's time in ms, or null if the log has no usable timestamps. */
function eventTimes(selection: LogRow[] | undefined): number[] | null {
    if (!selection) return null;
    const times = selection.map(rowTime);
    return times.length > 1 && times.every(Number.isFinite) ? times : null;
}

/** Whether a key press belongs to a form control (or the editor) rather than to the page's hotkeys. */
function isTypingTarget(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (!el) return false;
    // The read-only editor types nothing, so it only keeps the keys that move its cursor.
    if (el.closest(".monaco-editor")) return ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key);
    if (el.tagName == "SELECT") return true;
    // Space and Enter on a focused button or checkbox press it; don't also toggle playback.
    return (e.key == " " || e.key == "Enter") && el.matches("button, input:not([type=range])");
}

/**
 * Stepping and auto-replay through a task's states, plus the hotkeys listed in the hotkeys drawer (bound to the
 * window, so they work without focusing anything first). Replay is paced by `settings` (remembered in this
 * browser), never faster than 60 steps a second; in real timing, no wait is longer than `MAX_REALTIME_DELAY`.
 */
export function usePlayback({ playback, setPlayback, count, selection }: {
    playback: number;
    setPlayback: (state: number) => void;
    count: number;
    selection: LogRow[] | undefined;
}) {
    const [play, setPlay] = useState(false);
    const [settings, setSettingsState] = useState(loadSettings);
    const last = Math.max(0, count - 1);

    const times = useMemo(() => eventTimes(selection), [selection]);
    const sessions = useMemo(() => workSessions(selection ?? []), [selection]);
    /** The number of the work session the current event is in (from 1), or 0 before the first. */
    const session = sessions.filter(s => s.first <= playback).length;
    /** When the current event happened (ms), or null if the log doesn't say or it's a setup event. */
    const time = times && selection && !isSetupRow(selection[playback] ?? {}) ? times[playback] ?? null : null;
    const hasTimestamps = times != null;
    // Without timestamps, real timing falls back to the fixed rate.
    const mode: PlaybackMode = hasTimestamps ? settings.mode : "fixed";

    const setSettings = (change: Partial<PlaybackSettings>) => {
        const next = { ...settings, ...change };
        setSettingsState(next);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* not remembered */ }
    };

    /** Moves the current mode's speed one preset up or down. */
    const changeSpeed = (direction: 1 | -1) => {
        const [presets, key] = mode == "realtime" ? [REALTIME_SPEEDS, "realtimeSpeed" as const] : [FIXED_RATES, "fixedRate" as const];
        const i = presets.indexOf(settings[key]);
        setSettings({ [key]: presets[clamp(i + direction, 0, presets.length - 1)] });
    };

    const seek = (state: number) => setPlayback(clamp(state, 0, last));
    const step = (delta: number) => seek(playback + delta);

    useEffect(() => {
        if (!play || !selection) return;
        if (playback >= last) { setPlay(false); return; }
        const delay = mode == "realtime" && times
            ? clamp((times[playback + 1] - times[playback]) / settings.realtimeSpeed, 1000 / 60, MAX_REALTIME_DELAY)
            : 1000 / settings.fixedRate;
        const id = setTimeout(() => setPlayback(playback + 1), delay);
        return () => clearTimeout(id);
    }, [play, playback, last, selection, times, mode, settings]);

    // A new task stops playback.
    useEffect(() => setPlay(false), [selection]);

    const togglePlay = () => {
        if (count == 0) return;
        if (!play) step(playback >= last ? -last : 1); // replaying from the end starts over
        setPlay(!play);
    };

    /** Goes to the start of the next session, or of the current one (the previous one if already there). */
    const jumpToSession = (direction: 1 | -1) => {
        const target = direction > 0
            ? sessions.find(s => s.first > playback)?.first ?? last
            : sessions.findLast(s => s.first < playback)?.first ?? 0;
        seek(target);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e)) return;
        switch (e.key) {
            case "f": case "ArrowRight": step(1); break;
            case "d": case "ArrowLeft": step(-1); break;
            case "F": step(10); break;
            case "D": step(-10); break;
            case "Home": seek(0); break;
            case "End": seek(last); break;
            case " ": togglePlay(); break;
            case "n": if (sessions.length == 0) return; jumpToSession(1); break;
            case "p": if (sessions.length == 0) return; jumpToSession(-1); break;
            case "]": changeSpeed(1); break;
            case "[": changeSpeed(-1); break;
            default: return;
        }
        e.preventDefault(); // e.g. space scrolling the page
    };

    // The listener reads the latest handler through a ref, so it is bound once.
    const handler = useRef(handleKeyDown);
    handler.current = handleKeyDown;
    useEffect(() => {
        const listener = (e: KeyboardEvent) => handler.current(e);
        window.addEventListener("keydown", listener);
        return () => window.removeEventListener("keydown", listener);
    }, []);

    // Claude: a clicked button or checkbox keeps the focus, so Space would press it again instead of playing. Let go
    // of it after a mouse click (`detail` is 0 when pressed from the keyboard); a label focuses its checkbox only
    // once the click is over, hence the timeout.
    useEffect(() => {
        const releaseFocus = (e: MouseEvent) => {
            if (e.detail == 0) return;
            setTimeout(() => {
                const focused = document.activeElement as HTMLElement | null;
                if (focused?.matches("button, input")) focused.blur();
            });
        };
        window.addEventListener("click", releaseFocus);
        return () => window.removeEventListener("click", releaseFocus);
    }, []);

    return { play, togglePlay, step, seek, last, settings, setSettings, mode, hasTimestamps, time, sessions, session };
}
