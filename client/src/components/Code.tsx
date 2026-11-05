import MonacoEditor from '@monaco-editor/react';
import type { editor, IPosition, IRange } from 'monaco-editor';
import { MutableRefObject, useEffect, useRef, useState } from 'react';
import { CodeHighlight, Edit } from '../utils/types';

import "../css/code.css"

const OPTIONS: editor.IStandaloneEditorConstructionOptions = {
    automaticLayout: true,
    readOnly: true,
    minimap: { enabled: false },
    colorDecorators: true,
};

const range = (startLineNumber: number, startColumn: number, endLineNumber: number, endColumn: number): IRange =>
    ({ startLineNumber, startColumn, endLineNumber, endColumn });

/**
 * The code at the current state, with the edit that produced it highlighted (and any `hoverHighlights`, e.g. the
 * code under the hovered tree node). Monaco itself is loaded by @monaco-editor/react; only its types are imported.
 *
 * The editor is uncontrolled: the text is set once per state, and hovering only swaps its own decorations.
 */
export default function Code({ codeStates, playback, edits, hoverHighlights, editorRef, height = "65vh" }: {
    codeStates: string[];
    playback: number;
    edits: Edit[];
    hoverHighlights: CodeHighlight[];
    editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>;
    height?: string;
}) {
    const code = codeStates[playback] ?? "";
    const edit = edits[playback];
    // Held in state as well as the ref so the effects run once Monaco has mounted.
    const [ed, setEd] = useState<editor.IStandaloneCodeEditor | null>(null);
    const editDecorations = useRef<editor.IEditorDecorationsCollection | null>(null);
    const hoverDecorations = useRef<editor.IEditorDecorationsCollection | null>(null);
    const hover = useRef(hoverHighlights);
    hover.current = hoverHighlights;

    /** Where the current edit starts, or null with no edit. */
    const editStart = (): IPosition | null => edit && ed ? ed.getModel()!.getPositionAt(edit.location) : null;

    const applyHover = () => {
        hoverDecorations.current?.set(hover.current.map(h => ({
            range: range(h.startLineNumber, h.startColumn, h.endLineNumber, h.endColumn),
            options: { className: "highlightHovered", zIndex: 2 },
        })));
    };

    /** Scrolls to the hovered code, or else to the current edit. */
    const reveal = () => {
        const hovered = hover.current[0];
        const position = hovered ? { lineNumber: hovered.startLineNumber, column: hovered.startColumn } : editStart();
        if (position) ed!.revealPositionInCenter(position);
    };

    // A new state: replace the text and mark the edit that produced it.
    useEffect(() => {
        if (!ed) return;
        ed.setValue(code);
        editDecorations.current ??= ed.createDecorationsCollection();
        hoverDecorations.current ??= ed.createDecorationsCollection();
        if (!edit) {
            editDecorations.current.clear();
            hoverDecorations.current.clear();
            return;
        }

        const model = ed.getModel()!;
        const start = model.getPositionAt(edit.location);
        const end = model.getPositionAt(edit.location + edit.insertText.length);
        const editDecoration: editor.IModelDeltaDecoration = edit.insertText.length > 0
            ? { range: range(start.lineNumber, start.column, end.lineNumber, end.column), options: { className: "insert", zIndex: 1 } }
            : { range: range(start.lineNumber, start.column - 1, start.lineNumber, start.column), options: { className: "delete" } };
        editDecorations.current.set([
            {
                range: range(start.lineNumber, 0, start.lineNumber, 0),
                options: { isWholeLine: true, className: "highlightRow", marginClassName: "highlightRow" },
            },
            editDecoration,
        ]);
        applyHover(); // setValue drops decorations on the old text
        reveal();
    }, [ed, code, edit]);

    // Hovering a tree node: only the hover decorations and scroll position change.
    useEffect(() => {
        if (!ed || !edit) return;
        applyHover();
        reveal();
    }, [hoverHighlights]);

    return (
        <div className="block min-w-full h-fit overflow-none border-solid border-2 border-gray-200 rounded-sm p-2 z-40">
            <div className="h-full w-full">
                <MonacoEditor
                    height={height}
                    defaultLanguage='python'
                    options={OPTIONS}
                    onMount={editor => { editorRef.current = editor; setEd(editor); }}
                />
            </div>
        </div>
    )
}
