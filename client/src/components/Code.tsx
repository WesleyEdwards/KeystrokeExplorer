import type { editor, IRange } from 'monaco-editor';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Edit } from '../utils/types';
import { insertedBy } from '../utils/progsnap2';

import "../css/code.css"

const FONT_FAMILY = "'IBM Plex Mono', monospace";

// Monaco from the app's own bundle (utils/monaco.ts), in its own chunk.
// Claude: Monaco measures its font once, on mounting, so the font has to be there first or clicks land on the wrong character.
const MonacoEditor = lazy(async () => {
    await Promise.all([import("../utils/monaco"), document.fonts.load(`13px ${FONT_FAMILY}`)]);
    return import("@monaco-editor/react");
});

const OPTIONS: editor.IStandaloneEditorConstructionOptions = {
    automaticLayout: true,
    readOnly: true,
    domReadOnly: true,
    minimap: { enabled: false },
    colorDecorators: true,
    fontFamily: FONT_FAMILY,
    fontSize: 13,
    lineHeight: 20,
    padding: { top: 8, bottom: 8 },
    scrollBeyondLastLine: false,
    renderLineHighlight: "none",
    overviewRulerBorder: false,
    hideCursorInOverviewRuler: true,
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
};

/** Highlighting by file extension; each language must also be registered in utils/monaco.ts. */
const LANGUAGES: Record<string, string> = { py: "python", java: "java", c: "c", h: "c" };

const Loading = () => <div className="flex h-full items-center justify-center text-sm text-slate-400">Loading editor…</div>;

const range = (startLineNumber: number, startColumn: number, endLineNumber: number, endColumn: number): IRange =>
    ({ startLineNumber, startColumn, endLineNumber, endColumn });

/**
 * The code at the current state, with the edit that produced it highlighted. Monaco itself is loaded by
 * @monaco-editor/react; only its types are imported.
 *
 * Clicking a character (without selecting text) calls [onJump] with the edit that typed it.
 *
 * The editor is uncontrolled: the text is set once per state. It fills its parent, which needs a definite height.
 */
export default function Code({ file, codeStates, playback, edits, onJump }: {
    file: string;
    codeStates: string[];
    playback: number;
    edits: Edit[];
    onJump?: (state: number) => void;
}) {
    const code = codeStates[playback] ?? "";
    const edit = edits[playback];
    // Held in state so the effects run once Monaco has mounted.
    const [ed, setEd] = useState<editor.IStandaloneCodeEditor | null>(null);
    const editDecorations = useRef<editor.IEditorDecorationsCollection | null>(null);

    // A new state: replace the text and mark the edit that produced it.
    useEffect(() => {
        if (!ed) return;
        ed.setValue(code);
        editDecorations.current ??= ed.createDecorationsCollection();
        if (!edit) {
            editDecorations.current.clear();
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
        ed.revealPositionInCenter(start);
    }, [ed, code, edit]);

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
                        language={LANGUAGES[file.split(".").pop()!] ?? "plaintext"}
                        options={OPTIONS}
                        loading={<Loading />}
                        onMount={setEd}
                    />
                </Suspense>
            </div>
        </div>
    )
}
