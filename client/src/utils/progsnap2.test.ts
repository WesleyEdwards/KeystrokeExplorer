import { describe, expect, it } from "vitest";
import { insertedBy, LogRow, mergeFiles, parseCompilable, reconstructStates, SESSION_GAP, workSessions } from "./progsnap2";
import { Edit } from "./types";

/** An edit row of [file] at [time]; [name] only labels it in assertions. */
const row = (file: string, time: unknown, name: string): LogRow => ({ CodeStateSection: file, ClientTimestamp: time, name });

/** Merges the rows of [log] (in log order), grouped into files as indexTasks would. */
function merge(log: LogRow[]) {
    const files: Record<string, LogRow[]> = {};
    for (const r of log) (files[r.CodeStateSection] ??= []).push(r);
    return mergeFiles(files, new Map(log.map((r, i) => [r, i])));
}

const names = (rows: LogRow[]) => rows.map(r => r.name);

describe("mergeFiles", () => {
    it("interleaves files by timestamp", () => {
        // Logged grouped by file, but typed alternately.
        const { rows } = merge([row("a", 1, "a1"), row("a", 3, "a3"), row("b", 2, "b2"), row("b", 4, "b4")]);
        expect(names(rows)).toEqual(["a1", "b2", "a3", "b4"]);
    });

    it("maps each event to its file and position, and back", () => {
        const { steps, at } = merge([row("a", 1, "a1"), row("a", 3, "a3"), row("b", 2, "b2"), row("b", 4, "b4")]);
        expect(steps.map(({ file, local }) => [file, local])).toEqual([["a", 0], ["b", 0], ["a", 1], ["b", 1]]);
        expect(at).toEqual({ a: [0, 2], b: [1, 3] });
    });

    it("keeps a file's own order when its timestamps go backwards", () => {
        const { rows } = merge([row("a", 5, "a5"), row("a", 1, "a1"), row("b", 3, "b3")]);
        expect(names(rows)).toEqual(["b3", "a5", "a1"]);
    });

    it("puts events at the same time in log order", () => {
        // Like a SQLite log's initial file contents, which are all at time 0.
        const { rows } = merge([row("b", 0, "b0"), row("a", 0, "a0"), row("a", 1, "a1"), row("b", 1, "b1")]);
        expect(names(rows)).toEqual(["b0", "a0", "a1", "b1"]);
    });

    it("uses log order when any event has no timestamp", () => {
        const { rows } = merge([row("b", 9, "b9"), row("a", 1, "a1"), row("a", "", "a?"), row("b", 2, "b2")]);
        expect(names(rows)).toEqual(["b9", "a1", "a?", "b2"]);
    });

    it("reads ISO date strings and Dates", () => {
        const { rows } = merge([
            row("a", "2024-01-01T00:00:02Z", "a2"),
            row("b", new Date("2024-01-01T00:00:01Z"), "b1"),
            row("b", "2024-01-01T00:00:03Z", "b3"),
        ]);
        expect(names(rows)).toEqual(["b1", "a2", "b3"]);
    });

    it("marks setup events, whichever way the log writes them", () => {
        const csvInit = { ...row("a", 0, "a0"), EventType: "X-FileInit" };
        const sqliteInit = { ...row("b", 0, "b0"), EventType: "File.Edit", "X-Metadata": "FileInit" };
        const { steps } = merge([csvInit, sqliteInit, row("a", 1, "a1"), row("b", 2, "b2")]);
        expect(steps.map(step => step.setup)).toEqual([true, true, false, false]);
    });

    it("handles no files", () => {
        expect(mergeFiles({}, new Map())).toEqual({ rows: [], steps: [], at: {} });
    });

    it("keeps every file's rows, in order, on random logs", () => {
        let seed = 1;
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let trial = 0; trial < 200; trial++) {
            const log = Array.from({ length: Math.floor(random() * 40) }, (_, i) =>
                row("f" + Math.floor(random() * 4), Math.floor(random() * 20), String(i)));
            const { rows, steps, at } = merge(log);

            expect(rows.length).toBe(log.length);
            for (const file of new Set(log.map(r => r.CodeStateSection))) {
                expect(rows.filter(r => r.CodeStateSection == file)).toEqual(log.filter(r => r.CodeStateSection == file));
            }
            steps.forEach(({ file, local }, i) => expect(at[file][local]).toBe(i));
        }
    });
});

describe("workSessions", () => {
    const minute = 60 * 1000;
    const at = (time: number) => ({ EventType: "File.Edit", ClientTimestamp: time });

    it("starts a new session after a pause longer than SESSION_GAP", () => {
        const sessions = workSessions([at(0), at(minute), at(minute + SESSION_GAP), at(minute + SESSION_GAP + 1 + SESSION_GAP + minute)]);
        expect(sessions).toEqual([
            { first: 0, last: 2, startTime: 0, endTime: minute + SESSION_GAP, edits: 3 },
            { first: 3, last: 3, startTime: 2 * minute + 2 * SESSION_GAP + 1, endTime: 2 * minute + 2 * SESSION_GAP + 1, edits: 1 },
        ]);
    });

    it("leaves setup events out", () => {
        const setup = { EventType: "X-FileInit", ClientTimestamp: 0 };
        expect(workSessions([setup, setup, at(100 * SESSION_GAP), at(100 * SESSION_GAP + minute)]))
            .toEqual([{ first: 2, last: 3, startTime: 100 * SESSION_GAP, endTime: 100 * SESSION_GAP + minute, edits: 2 }]);
    });

    it("measures a pause from the latest time so far, when timestamps go backwards", () => {
        const sessions = workSessions([at(SESSION_GAP), at(0), at(2 * SESSION_GAP)]);
        expect(sessions.map(s => [s.first, s.last])).toEqual([[0, 2]]);
    });

    it("is empty without usable timestamps", () => {
        expect(workSessions([at(0), { EventType: "File.Edit", ClientTimestamp: "" }])).toEqual([]);
        expect(workSessions([])).toEqual([]);
    });
});

describe("parseCompilable", () => {
    it("tells not compiling apart from no value", () => {
        expect([1, "1", true, "True"].map(parseCompilable)).toEqual([true, true, true, true]);
        expect([0, "0", false, "False"].map(parseCompilable)).toEqual([false, false, false, false]);
        expect([null, undefined, ""].map(parseCompilable)).toEqual([null, null, null]);
    });
});

describe("insertedBy", () => {
    const edits = [new Edit(0, "ab", ""), new Edit(1, "XY", ""), new Edit(2, "", "Y"), new Edit(0, "c", "a")];

    it("names the edit that typed each character", () => {
        expect(insertedBy(edits, 1)).toEqual([0, 1, 1, 0]); // aXYb
        expect(insertedBy(edits, 2)).toEqual([0, 1, 0]); // aXb
        expect(insertedBy(edits, 3)).toEqual([3, 1, 0]); // cXb
    });

    it("agrees with the replay that an empty SourceLocation is the start of the file", () => {
        for (const empty of [null, undefined]) {
            const { codeStates, edits } = reconstructStates([
                { SourceLocation: 0, InsertText: "abc" },
                { SourceLocation: empty, InsertText: "X" },
            ]);
            expect(codeStates[1]).toBe("Xabc");
            expect(insertedBy(edits, 1)).toEqual([1, 0, 0, 0]);
        }
    });
});
