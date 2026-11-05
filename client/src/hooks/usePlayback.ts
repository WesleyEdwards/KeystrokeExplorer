import { useEffect, useState } from "react";
import type { KeyboardEvent } from "react";
import { IDataFrame } from "data-forge";

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/**
 * Stepping and auto-replay through a task's states, plus the hotkeys listed in the info drawer.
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

    const step = (delta: number) => setPlayback(clamp(playback + delta, 0, last));

    useEffect(() => {
        if (!play || !selection || playback >= last) return;
        const gap = selection.at(playback + 1).ClientTimestamp - selection.at(playback).ClientTimestamp;
        const id = setTimeout(() => setPlayback(playback + 1), clamp(gap / 10, 1000 / 60, maxDelay));
        return () => clearTimeout(id);
    }, [play, playback, last, selection]);

    const togglePlay = () => {
        if (!play) step(1);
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
        if ((e.target as HTMLElement).tagName == "TEXTAREA") return; // typing in the editor
        switch (e.key) {
            case "f": if (!e.ctrlKey) step(1); break;
            case "ArrowRight": step(1); break;
            case "d": case "ArrowLeft": step(-1); break;
            case "F": if (!e.ctrlKey) step(10); break;
            case "D": step(-10); break;
            case " ": togglePlay(); break;
            case "r": if (derivedStates) jumpToDerived(1); break;
            case "e": if (derivedStates) jumpToDerived(-1); break;
        }
    };

    return { play, togglePlay, handleKeyDown };
}
