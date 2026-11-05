import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';

export default function ReplayPanel({ play, togglePlay }: { play: boolean; togglePlay: () => void }) {
    const Icon = play ? PauseIcon : PlayArrowIcon;
    return (
        <div>
            <Icon className="justify-self-end m-3 cursor-pointer" onClick={togglePlay} />
        </div>
    );
}
