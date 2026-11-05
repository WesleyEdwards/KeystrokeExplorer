export class Edit {
    constructor(public location: number, public insertText: string, public deleteText: string) {}
}

/** A range of code to highlight, in Monaco's 1-based line/column coordinates. */
export type CodeHighlight = {
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
};
