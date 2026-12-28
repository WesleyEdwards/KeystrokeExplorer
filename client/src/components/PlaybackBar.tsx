import { useState } from 'react';
import type { ReactNode } from 'react';
import Popover from '@mui/material/Popover';
import SpeedIcon from '@mui/icons-material/Speed';
import FirstPageIcon from '@mui/icons-material/FirstPage';
import LastPageIcon from '@mui/icons-material/LastPage';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { FIXED_RATES, MAX_REALTIME_DELAY, REALTIME_SPEEDS, usePlayback } from '../hooks/usePlayback';

type Controls = ReturnType<typeof usePlayback>;

/**
 * Transport controls, a scrubber for stepping through a task's states, and the replay speed.
 *
 * [track] replaces the scrubber track's colours (a CSS background, drawn under the fading of the part not yet
 * played), and [describeEvent] names the event under the pointer when hovering the scrubber.
 */
export default function PlaybackBar({ playback, controls, disabled, track, describeEvent }: {
    playback: number;
    controls: Controls;
    disabled: boolean;
    track?: string;
    describeEvent?: (event: number) => string;
}) {
    const { last, play, togglePlay, step, seek } = controls;
    const progress = last == 0 ? 0 : (playback / last) * 100;
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex items-center">
                <IconButton title="First event (Home)" onClick={() => seek(0)} disabled={disabled}><FirstPageIcon fontSize="small" /></IconButton>
                <IconButton title="Previous event (d / ←, D for 10)" onClick={() => step(-1)} disabled={disabled}><ChevronLeftIcon fontSize="small" /></IconButton>
                <button type="button" title={play ? "Pause (space)" : "Play (space)"} onClick={togglePlay} disabled={disabled}
                    className="mx-1 flex h-9 w-9 items-center justify-center rounded-full bg-playhead text-accent-900 transition hover:brightness-95 disabled:bg-slate-300 disabled:text-white">
                    {play ? <PauseIcon fontSize="small" /> : <PlayArrowIcon fontSize="small" />}
                </button>
                <IconButton title="Next event (f / →, F for 10)" onClick={() => step(1)} disabled={disabled}><ChevronRightIcon fontSize="small" /></IconButton>
                <IconButton title="Last event (End)" onClick={() => seek(last)} disabled={disabled}><LastPageIcon fontSize="small" /></IconButton>
            </div>
            {/* The window-level hotkeys handle the arrow keys; stop the slider from also moving on them. */}
            <input type="range" aria-label="Playback position" className={`scrubber min-w-10 flex-1 ${track ? "scrubber-tracked" : ""}`}
                min={0} max={last} value={playback} disabled={disabled}
                style={{ ["--progress" as string]: `${progress}%`, ["--track" as string]: track }}
                onKeyDown={e => e.preventDefault()} onChange={e => seek(Number(e.target.value))}
                onMouseMove={e => {
                    if (!describeEvent) return;
                    const box = e.currentTarget.getBoundingClientRect();
                    // Claude: set directly, so hovering doesn't re-render the panel on every mouse move.
                    e.currentTarget.title = describeEvent(Math.round((e.clientX - box.left) / box.width * last));
                }} />
            <div className="ml-auto flex items-center gap-3">
                <div className="min-w-[6.5rem] text-right tabular-nums leading-tight">
                    <div className="text-sm text-slate-600"><span className="font-semibold text-slate-900">{playback}</span> / {last}</div>
                    {controls.hasTimestamps && <EventTime controls={controls} />}
                </div>
                <SpeedControl controls={controls} />
            </div>
        </div>
    );
}

/** When the current event happened, and which work session it's in. */
function EventTime({ controls }: { controls: Controls }) {
    const { time, session, sessions } = controls;
    const sessionCount = sessions.length;
    if (time == null) return <div className="text-[11px] text-slate-400">starting contents</div>;
    const date = new Date(time);
    const short = date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    return (
        <div className="whitespace-nowrap text-[11px] text-slate-400"
            title={`${date.toLocaleString(undefined, { dateStyle: "full", timeStyle: "medium" })}\nWork session ${session} of ${sessionCount} (n / p to jump)`}>
            {short} · session {session}/{sessionCount}
        </div>
    );
}

const speedLabel = (controls: Controls) => controls.mode == "realtime"
    ? `${controls.settings.realtimeSpeed}× real time`
    : `${controls.settings.fixedRate} event${controls.settings.fixedRate == 1 ? "" : "s"}/s`;

/** A button showing the replay pace, opening the mode and speed choices. */
function SpeedControl({ controls }: { controls: Controls }) {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const { settings, setSettings, mode, hasTimestamps } = controls;
    const realtime = mode == "realtime";

    return (
        <>
            <button type="button" title="Replay speed ([ slower, ] faster)" onClick={e => setAnchor(e.currentTarget)}
                className="flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium tabular-nums text-slate-700 transition hover:border-slate-400">
                <SpeedIcon sx={{ fontSize: 16 }} className="text-slate-500" />
                {speedLabel(controls)}
            </button>
            {/* Not returning focus to the button keeps Space for play / pause after closing. */}
            <Popover open={anchor != null} anchorEl={anchor} onClose={() => setAnchor(null)} disableRestoreFocus
                anchorOrigin={{ vertical: "top", horizontal: "right" }} transformOrigin={{ vertical: "bottom", horizontal: "right" }}
                slotProps={{ paper: { sx: { borderRadius: "12px", mt: -1 } } }}>
                <div className="w-80 p-4 text-sm text-slate-700">
                    <h3 className="mb-2 text-xs font-semibold text-slate-500">Replay timing</h3>
                    <div role="radiogroup" className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5">
                        <ModeButton selected={realtime} disabled={!hasTimestamps} onClick={() => setSettings({ mode: "realtime" })}>
                            Real timing
                        </ModeButton>
                        <ModeButton selected={!realtime} onClick={() => setSettings({ mode: "fixed" })}>
                            Fixed rate
                        </ModeButton>
                    </div>
                    <p className="mb-3 text-xs leading-relaxed text-slate-500">
                        {!hasTimestamps
                            ? "This log has no usable timestamps, so events play at a fixed rate."
                            : realtime
                                ? `Waits as long as the student did between edits, sped up. Pauses longer than ${MAX_REALTIME_DELAY / 1000} s are shortened to that.`
                                : "The same wait between every event, whatever the timestamps say."}
                    </p>
                    <h3 className="mb-2 text-xs font-semibold text-slate-500">{realtime ? "Speed-up" : "Events per second"}</h3>
                    <div className="grid grid-cols-7 gap-1">
                        {(realtime ? REALTIME_SPEEDS : FIXED_RATES).map(value => {
                            const selected = value == (realtime ? settings.realtimeSpeed : settings.fixedRate);
                            return (
                                <button key={value} type="button" aria-pressed={selected}
                                    onClick={() => setSettings(realtime ? { realtimeSpeed: value } : { fixedRate: value })}
                                    className={`rounded-md border py-1 text-xs font-medium tabular-nums transition ${selected
                                        ? "border-accent-600 bg-accent-600 text-white"
                                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                                    {realtime ? `${value}×` : value}
                                </button>
                            );
                        })}
                    </div>
                    <p className="mt-3 text-xs text-slate-400">
                        <Kbd>[</Kbd> slower · <Kbd>]</Kbd> faster. Remembered in this browser.
                    </p>
                </div>
            </Popover>
        </>
    );
}

/** One option of a two-way switch. */
export function ModeButton({ selected, disabled, title, onClick, children }: { selected: boolean; disabled?: boolean; title?: string; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" role="radio" aria-checked={selected} disabled={disabled} title={title} onClick={onClick}
            className={`rounded-md px-2 py-1 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${selected
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"}`}>
            {children}
        </button>
    );
}

const Kbd = ({ children }: { children: ReactNode }) =>
    <kbd className="rounded-sm border border-slate-300 bg-slate-50 px-1 font-mono text-[11px] text-slate-600">{children}</kbd>;

/** A square icon button in the color of the text around it. */
export function IconButton({ title, onClick, disabled, children }: {
    title: string;
    onClick: () => void;
    disabled?: boolean;
    children: ReactNode;
}) {
    return (
        <button type="button" title={title} aria-label={title} onClick={onClick} disabled={disabled}
            className="flex h-8 w-8 items-center justify-center rounded-md opacity-75 transition enabled:hover:bg-current/10 enabled:hover:opacity-100 disabled:opacity-30">
            {children}
        </button>
    );
}
