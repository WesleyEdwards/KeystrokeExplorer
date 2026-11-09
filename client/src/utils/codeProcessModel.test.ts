import { describe, expect, it } from "vitest";
import { buildCodeProcess } from "./codeProcessModel";

describe("buildCodeProcess", () => {
    it("tolerates deletes past the end of the file, as real logs have", () => {
        const rows = [
            { SourceLocation: 0, InsertText: "abc", DeleteText: "" },
            { SourceLocation: 2, InsertText: "", DeleteText: "cde" }, // only "c" exists
            { SourceLocation: 2, InsertText: "x", DeleteText: "" },
        ];
        const { changes } = buildCodeProcess(rows);
        expect(changes.map(c => [c.s, c.start, c.end])).toEqual([["a", 0, 2], ["b", 0, 2], ["c", 0, 1], ["x", 2, 2]]);
    });
});
