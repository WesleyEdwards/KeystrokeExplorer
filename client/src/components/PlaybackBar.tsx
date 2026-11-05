import type { ReactNode } from 'react';
import FirstPageIcon from '@mui/icons-material/FirstPage';
import LastPageIcon from '@mui/icons-material/LastPage';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';

/** Transport controls and a scrubber for stepping through a task's states. */
export default function PlaybackBar({ playback, last, play, togglePlay, step, seek, disabled }: {
    playback: number;
    last: number;
    play: boolean;
    togglePlay: () => void;
    step: (delta: number) => void;
    seek: (state: number) => void;
    disabled: boolean;
}) {
    const progress = last == 0 ? 0 : (playback / last) * 100;
    return (
        <div className="flex items-center gap-3 border-t border-slate-200 bg-slate-50/80 px-3 py-2">
            <div className="flex items-center">
                <IconButton title="First event (Home)" onClick={() => seek(0)} disabled={disabled}><FirstPageIcon fontSize="small" /></IconButton>
                <IconButton title="Previous event (d / ←, D for 10)" onClick={() => step(-1)} disabled={disabled}><ChevronLeftIcon fontSize="small" /></IconButton>
                <button type="button" title={play ? "Pause (space)" : "Play (space)"} onClick={togglePlay} disabled={disabled}
                    className="mx-1 flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm transition hover:bg-blue-700 disabled:bg-slate-300">
                    {play ? <PauseIcon fontSize="small" /> : <PlayArrowIcon fontSize="small" />}
                </button>
                <IconButton title="Next event (f / →, F for 10)" onClick={() => step(1)} disabled={disabled}><ChevronRightIcon fontSize="small" /></IconButton>
                <IconButton title="Last event (End)" onClick={() => seek(last)} disabled={disabled}><LastPageIcon fontSize="small" /></IconButton>
            </div>
            {/* The window-level hotkeys handle the arrow keys; stop the slider from also moving on them. */}
            <input type="range" aria-label="Playback position" className="scrubber flex-1" min={0} max={last} value={playback}
                disabled={disabled} style={{ ["--progress" as string]: `${progress}%` }}
                onKeyDown={e => e.preventDefault()} onChange={e => seek(Number(e.target.value))} />
            <span className="min-w-[6.5rem] text-right text-sm tabular-nums text-slate-600">
                <span className="font-semibold text-slate-900">{playback}</span> / {last}
            </span>
        </div>
    );
}

export function IconButton({ title, onClick, disabled, active, children }: {
    title: string;
    onClick: () => void;
    disabled?: boolean;
    active?: boolean;
    children: ReactNode;
}) {
    return (
        <button type="button" title={title} aria-label={title} onClick={onClick} disabled={disabled}
            className={`flex h-8 w-8 items-center justify-center rounded-md transition disabled:opacity-40 ${active ? "bg-slate-200 text-slate-900" : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"}`}>
            {children}
        </button>
    );
}
