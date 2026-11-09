import type { editor, IPosition, IRange } from 'monaco-editor';
import { lazy, MutableRefObject, Suspense, useEffect, useRef, useState } from 'react';
import { CodeHighlight, Edit } from '../utils/types';
import { insertedBy } from '../utils/progsnap2';

import "../css/code.css"

// Monaco from the app's own bundle (utils/monaco.ts), in its own chunk.
const MonacoEditor = lazy(() => import("../utils/monaco").then(() => import("@monaco-editor/react")));

const OPTIONS: editor.IStandaloneEditorConstructionOptions = {
    automaticLayout: true,
    readOnly: true,
    domReadOnly: true,
    minimap: { enabled: false },
    colorDecorators: true,
    fontSize: 13,
    lineHeight: 20,
    padding: { top: 8, bottom: 8 },
    scrollBeyondLastLine: false,
    renderLineHighlight: "none",
    overviewRulerBorder: false,
    hideCursorInOverviewRuler: true,
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
};

const Loading = () => <div className="flex h-full items-center justify-center text-sm text-slate-400">Loading editor…</div>;

const range = (startLineNumber: number, startColumn: number, endLineNumber: number, endColumn: number): IRange =>
    ({ startLineNumber, startColumn, endLineNumber, endColumn });

/**
 * The code at the current state, with the edit that produced it highlighted (and any `hoverHighlights`, e.g. the
 * code under the hovered tree node). Monaco itself is loaded by @monaco-editor/react; only its types are imported.
 *
 * Clicking a character (without selecting text) calls [onJump] with the edit that typed it.
 *
 * The editor is uncontrolled: the text is set once per state, and hovering only swaps its own decorations.
 * It fills its parent, which needs a definite height.
 */
export default function Code({ codeStates, playback, edits, hoverHighlights, editorRef, onJump }: {
    codeStates: string[];
    playback: number;
    edits: Edit[];
    hoverHighlights: CodeHighlight[];
    editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>;
    onJump?: (state: number) => void;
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

    useEffect(() => {
        if (!ed || !onJump) return;
        const subscription = ed.onMouseUp(e => {
            // Claude: 6 is MouseTargetType.CONTENT_TEXT; the enum would pull Monaco into the main chunk.
            if (e.target.type != 6 || !ed.getSelection()?.isEmpty()) return;
            // The position is the caret nearest the click: after the character if its right half was clicked.
            const caret = ed.getScrolledVisiblePosition(e.target.position)!;
            const mouseX = e.event.posx - ed.getDomNode()!.getBoundingClientRect().left;
            const offset = ed.getModel()!.getOffsetAt(e.target.position) - (caret.left > mouseX ? 1 : 0);
            const by = insertedBy(edits, playback)[offset];
            if (by != null) onJump(by);
        });
        return () => subscription.dispose();
    }, [ed, onJump, edits, playback]);

    return (
        <div className="relative h-full w-full">
            <div className="absolute inset-0">
                <Suspense fallback={<Loading />}>
                    <MonacoEditor
                        height="100%"
                        defaultLanguage='python'
                        options={OPTIONS}
                        loading={<Loading />}
                        onMount={editor => { editorRef.current = editor; setEd(editor); }}
                    />
                </Suspense>
            </div>
        </div>
    )
}
