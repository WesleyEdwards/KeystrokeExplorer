import MonacoEditor from '@monaco-editor/react';
import type { editor, IRange } from 'monaco-editor';
import { MutableRefObject, useEffect, useRef } from 'react';
import { CodeHighlight, Edit } from '../utils/types';

import "../css/code.css"

const OPTIONS: editor.IStandaloneEditorConstructionOptions = {
    automaticLayout: true,
    readOnly: true,
    minimap: { enabled: false },
    colorDecorators: true,
};

/**
 * The code at the current state, with the edit that produced it highlighted (and any `hoverHighlights`, e.g. the
 * code under the hovered tree node). Monaco itself is loaded by @monaco-editor/react; only its types are imported.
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
    const decorations = useRef<string[]>([]);

    useEffect(() => {
        const ed = editorRef.current;
        const edit = edits[playback];
        if (!ed || !edit) return;
        ed.setValue(code);

        const model = ed.getModel()!;
        const start = model.getPositionAt(edit.location);
        const end = model.getPositionAt(edit.location + edit.insertText.length);
        const range = (startLineNumber: number, startColumn: number, endLineNumber: number, endColumn: number): IRange =>
            ({ startLineNumber, startColumn, endLineNumber, endColumn });

        const editDecoration: editor.IModelDeltaDecoration = edit.insertText.length > 0
            ? { range: range(start.lineNumber, start.column, end.lineNumber, end.column), options: { className: "insert", zIndex: 1 } }
            : { range: range(start.lineNumber, start.column - 1, start.lineNumber, start.column), options: { className: "delete" } };

        const hovered = hoverHighlights[0];
        ed.revealPositionInCenter(hovered
            ? { lineNumber: hovered.startLineNumber, column: hovered.startColumn }
            : start);

        decorations.current = ed.deltaDecorations(decorations.current, [
            ...hoverHighlights.map(h => ({
                range: range(h.startLineNumber, h.startColumn, h.endLineNumber, h.endColumn),
                options: { className: "highlightHovered", zIndex: 2 },
            })),
            {
                range: range(start.lineNumber, 0, start.lineNumber, 0),
                options: { isWholeLine: true, className: "highlightRow", marginClassName: "highlightRow" },
            },
            editDecoration,
        ]);
    }, [code, playback, edits, hoverHighlights]);

    return (
        <div className="block min-w-full h-fit overflow-none border-solid border-2 border-gray-200 rounded-sm p-2 z-40">
            <div className="h-full w-full">
                <MonacoEditor
                    height={height}
                    defaultLanguage='python'
                    value={code}
                    options={OPTIONS}
                    onMount={ed => { editorRef.current = ed; }}
                />
            </div>
        </div>
    )
}
