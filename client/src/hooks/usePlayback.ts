import { useEffect, useRef, useState } from "react";
import { IDataFrame } from "data-forge";

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** Whether a key press belongs to a form control (or the editor) rather than to the page's hotkeys. */
function isTypingTarget(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (!el) return false;
    // The read-only editor types nothing, so it only keeps the keys that move its cursor.
    if (el.closest(".monaco-editor")) return ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key);
    if (el.isContentEditable || el.tagName == "TEXTAREA" || el.tagName == "SELECT") return true;
    if (el.tagName == "INPUT") return (el as HTMLInputElement).type != "range";
    // Space and Enter on a focused button press the button; don't also toggle playback.
    return el.tagName == "BUTTON" && (e.key == " " || e.key == "Enter");
}

/**
 * Stepping and auto-replay through a task's states, plus the hotkeys listed in the hotkeys drawer (bound to the
 * window, so they work without focusing anything first).
 * Replay runs at 10x the student's typing speed, between 60 steps a second and one step per `maxDelay` ms.
 */
export function usePlayback({ playback, setPlayback, count, selection, maxDelay, derivedStates }: {
    playback: number;
    setPlayback: (state: number) => void;
    count: number;
    selection: IDataFrame | undefined;
    maxDelay: number;
    /** Enables jumping between bridging (derived) states with r / e. */
    derivedStates?: boolean[];
}) {
    const [play, setPlay] = useState(false);
    const last = Math.max(0, count - 1);

    const seek = (state: number) => setPlayback(clamp(state, 0, last));
    const step = (delta: number) => seek(playback + delta);

    useEffect(() => {
        if (!play || !selection) return;
        if (playback >= last) { setPlay(false); return; }
        const gap = selection.at(playback + 1).ClientTimestamp - selection.at(playback).ClientTimestamp;
        const id = setTimeout(() => setPlayback(playback + 1), clamp(gap / 10, 1000 / 60, maxDelay));
        return () => clearTimeout(id);
    }, [play, playback, last, selection]);

    // A new task stops playback.
    useEffect(() => setPlay(false), [selection]);

    const togglePlay = () => {
        if (count == 0) return;
        if (!play) step(playback >= last ? -last : 1); // replaying from the end starts over
        setPlay(!play);
    };

    const jumpToDerived = (direction: 1 | -1) => {
        if (!derivedStates) return;
        for (let i = playback + direction; i >= 0 && i <= last; i += direction) {
            if (derivedStates[i]) return setPlayback(i);
        }
        setPlayback(direction > 0 ? last : 0);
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
            case "r": if (!derivedStates) return; jumpToDerived(1); break;
            case "e": if (!derivedStates) return; jumpToDerived(-1); break;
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

    return { play, togglePlay, step, seek, last };
}
