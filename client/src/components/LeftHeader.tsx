import { useTaskSelection } from "../hooks/useTaskSelection";

/** File upload, the playback slider and the subject / assignment / file pickers. */
export default function LeftHeader({ data, playback, onPlaybackChange }: {
    data: ReturnType<typeof useTaskSelection>;
    playback: number;
    onPlaybackChange: (state: number) => void;
}) {
    return (
        <div className="flex flex-row mb-6 place-content-start">
            <div className="flex flex-col max-w-96 mr-6">
                <label className="inline-block mb-2 text-md font-medium text-gray-900 text-left" htmlFor="file-selector">
                    Data Upload:
                </label>
                <input id="file-selector" type="file" multiple accept=".csv,.sqlite,.db" onChange={e => data.loadFiles([...e.target.files ?? []])}
                    className="block text-sm text-gray-400 rounded-lg cursor-pointer bg-gray-50 focus:outline-none file:mr-2 file:py-2 file:px-2 file:border-0 file:text-sm file:font-semibold" />
                {data.loadError && <p className="mt-2 text-sm text-left text-red-600">{data.loadError}</p>}

                <div className="mt-6">
                    <Slider value={playback} onValueChange={onPlaybackChange} max={Math.max(0, data.codeStates.length - 1)} />
                </div>
            </div>
            <div className="relative space-y-4 w-64">
                <Dropdown label="Subject" options={data.subjectList} chosen={data.subject} onChange={data.setSubject} />
                <Dropdown label="Assignment" options={data.assignmentList} chosen={data.assignment} onChange={data.setAssignment} />
                <Dropdown label="File" options={data.taskList} chosen={data.task} onChange={data.setTask} />
            </div>
        </div>
    );
}

function Dropdown({ label, options, chosen, onChange }: {
    label: string;
    options: string[];
    chosen: string;
    onChange: (value: string) => void;
}) {
    const id = `${label.toLowerCase()}-select`;
    return (
        <div className="flex flex-row place-content-between">
            <label htmlFor={id} className="inline-block mb-2 text-md font-medium text-gray-900"> {label}: </label>
            <select
                id={id}
                className="self-end inline-block bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 w-40 p-1"
                onChange={e => onChange(e.target.value)}
                value={chosen}
            >
                {options.map(option => <option key={option}>{option}</option>)}
            </select>
        </div>
    );
}

function Slider({ value, onValueChange, max }: { value: number; onValueChange: (value: number) => void; max: number }) {
    return (
        <div className="text-left">
            <label htmlFor="slider" className="w-full block"> Playback: ({value} / {max}) </label>
            {/* The page-level hotkeys handle the arrow keys; stop the slider from also moving on them. */}
            <input value={value} type="range" id="slider" name="slider" min="0" max={max}
                onKeyDown={e => e.preventDefault()} onChange={e => onValueChange(Number(e.target.value))} />
        </div>
    );
}
