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
 * Replays `rows` and returns every character ever inserted, in document order (deleted ones stay where they were),
 * plus the index of the last event. Each edit costs one splice of the live file rather than one copy per character.
 */
export function buildCodeProcess(rows: EditRow[]): { changes: Change[]; lastEvent: number } {
    // The characters currently in the file, in order; `head` starts the list of every character ever inserted.
    let arr: Change[] = [];
    let head = null as Change | null; // (asserted: TS can't see the assignment inside forEach)

    rows.forEach((row, i) => {
        const deleteText = text(row.DeleteText);
        const insertText = text(row.InsertText);
        const j = Math.min(Number(row.SourceLocation), arr.length);

        if (deleteText.length > 0) {
            for (let k = 0; k < deleteText.length; ++k) arr[j + k].end = i;
            arr.splice(j, deleteText.length);
        }
        if (insertText.length == 0) return;

        const block = insertText.split("").map(s => newChange(s, i)); // UTF-16 units, as Monaco offsets count
        for (let k = 1; k < block.length; ++k) {
            block[k - 1].next = block[k];
            block[k].prev = block[k - 1];
        }
        const first = block[0];
        const last = block[block.length - 1];

        if (!head) {
            head = first;
        } else if (arr.length == 0) {
            // Every character in the file was deleted: append after the last character ever typed.
            let tail = head;
            while (tail.next != null) tail = tail.next;
            tail.next = first;
            first.prev = tail;
        } else if (j == arr.length) {
            // Typing at the end of the file. Note: this replaces `tail.next`, so characters deleted from the end
            // of the file drop out of the chart (see TODO.md).
            const tail = arr[arr.length - 1];
            tail.next = first;
            first.prev = tail;
        } else {
            // Before arr[j], after whatever (possibly deleted) character precedes it. Note: inserting before the
            // first character ever typed doesn't move `head`, so those characters drop out (see TODO.md).
            const next = arr[j];
            const prev = next.prev;
            if (prev) {
                if (prev.next != next) console.error("prev.next != next");
                prev.next = first;
                first.prev = prev;
            }
            last.next = next;
            next.prev = last;
        }
        if (block.length < 10000) arr.splice(j, 0, ...block);
        else arr = arr.slice(0, j).concat(block, arr.slice(j)); // a huge paste would overflow splice's arguments
    });

    const lastEvent = rows.length - 1;
    const changes: Change[] = [];
    for (let c: Change | null = head; c != null; c = c.next) {
        if (c.end == -1) c.end = lastEvent;
        changes.push(c);
    }
    return { changes, lastEvent };
}
