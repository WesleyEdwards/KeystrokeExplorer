// The data behind the code process chart (components/CodeProcess.tsx): every character ever typed, in document
// order, with the span of events it existed for. Kept free of DOM code so it can be tested on its own.

/** One inserted character: the event that inserted it, and the one that deleted it (-1 while it survives). */
export type Change = {
    s: string;
    start: number;
    end: number;
    prev: Change | null;
    next: Change | null;
};

export type EditRow = { SourceLocation?: unknown; InsertText?: unknown; DeleteText?: unknown };

const text = (value: unknown) => typeof value == "string" ? value : "";
const newChange = (s: string, start: number): Change => ({ s, start, end: -1, prev: null, next: null });

/**
 * Replays `rows` and returns every character ever inserted, in document order, plus the index of the last event.
 *
 * Deleted characters stay where they were. New text goes directly before the live character that follows it (or
 * at the very end), so it lands after any deleted characters at that point. Each edit costs one splice of the
 * live file rather than one copy per character.
 */
export function buildCodeProcess(rows: EditRow[]): { changes: Change[]; lastEvent: number } {
    // Every character ever inserted, as a list between two sentinels; `arr` holds the live ones, in order.
    const first = newChange("", -1);
    const last = newChange("", -1);
    first.next = last;
    last.prev = first;
    let arr: Change[] = [];

    rows.forEach((row, i) => {
        const deleteText = text(row.DeleteText);
        const insertText = text(row.InsertText);
        const j = Math.min(Number(row.SourceLocation ?? 0), arr.length);

        // Claude: logs sometimes delete past the end of the file; like the replay, delete only what exists.
        const deleted = arr.splice(j, deleteText.length);
        for (const c of deleted) c.end = i;
        if (insertText.length == 0) return;

        const block = insertText.split("").map(s => newChange(s, i)); // UTF-16 units, as Monaco offsets count
        const next = arr[j] ?? last;
        let prev = next.prev!;
        for (const c of block) {
            prev.next = c;
            c.prev = prev;
            prev = c;
        }
        prev.next = next;
        next.prev = prev;

        if (block.length < 10000) arr.splice(j, 0, ...block);
        else arr = arr.slice(0, j).concat(block, arr.slice(j)); // a huge paste would overflow splice's arguments
    });

    const lastEvent = rows.length - 1;
    const changes: Change[] = [];
    for (let c = first.next!; c != last; c = c.next!) {
        if (c.end == -1) c.end = lastEvent;
        changes.push(c);
    }
    return { changes, lastEvent };
}
