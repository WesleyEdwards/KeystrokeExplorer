#!/usr/bin/env python3
"""Split a large ProgSnap2 CSV into one CSV per assignment and student.

    python3 scripts/split_logs.py INPUT.csv OUTPUT_DIR [--all-rows]

Writes OUTPUT_DIR/<AssignmentID>/<SubjectID>.csv, plus OUTPUT_DIR/index.csv listing every output file with its
code files, edit count and time span. Each output keeps the input's columns and its row order (the order
KeystrokeExplorer replays in). By default only the rows KeystrokeExplorer reads are kept (File.Edit and
X-FileInit); --all-rows keeps every event (runs, keystrokes, pastes, ...).

OUTPUT_DIR must not exist yet, so the input is never overwritten and a rerun never mixes old and new output.
Needs only the Python standard library.
"""
import argparse
import collections
import csv
import os
import re
import sys

EDIT_EVENTS = {"File.Edit", "X-FileInit"}
MAX_OPEN_FILES = 256


def safe_name(value: str) -> str:
    """A path component for an ID: keeps letters, digits, '.', '_' and '-'."""
    name = re.sub(r"[^\w.-]", "_", value).strip("._") or "_"
    return name


class Writers:
    """CSV writers per output path, keeping at most MAX_OPEN_FILES open (least recently used closed first)."""

    def __init__(self, header):
        self.header = header
        self.open = collections.OrderedDict()
        self.created = set()

    def write(self, path, row):
        entry = self.open.get(path)
        if entry is None:
            if len(self.open) >= MAX_OPEN_FILES:
                _, (f, _) = self.open.popitem(last=False)
                f.close()
            new = path not in self.created
            if new:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                self.created.add(path)
            f = open(path, "w" if new else "a", newline="", encoding="utf-8")
            w = csv.writer(f, lineterminator="\n")
            if new:
                w.writerow(self.header)
            entry = self.open[path] = (f, w)
        else:
            self.open.move_to_end(path)
        entry[1].writerow(row)

    def close(self):
        for f, _ in self.open.values():
            f.close()
        self.open.clear()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input")
    ap.add_argument("output_dir")
    ap.add_argument("--all-rows", action="store_true", help="keep every event, not just edits")
    args = ap.parse_args()

    if os.path.exists(args.output_dir):
        sys.exit(f"{args.output_dir} already exists; remove it or choose another directory")
    csv.field_size_limit(1 << 30)

    stats = {}  # path -> {assignment, subject, files: Counter, edits, rows, first, last}
    with open(args.input, newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        header = next(reader)
        col = {name: i for i, name in enumerate(header)}
        for needed in ("SubjectID", "AssignmentID", "EventType"):
            if needed not in col:
                sys.exit(f"{args.input} has no {needed} column")
        section, ts = col.get("CodeStateSection"), col.get("ClientTimestamp")
        writers = Writers(header)
        kept = skipped = 0
        for row in reader:
            if len(row) != len(header):
                sys.exit(f"row {reader.line_num} has {len(row)} fields, expected {len(header)}")
            is_edit = row[col["EventType"]] in EDIT_EVENTS
            if not (is_edit or args.all_rows):
                skipped += 1
                continue
            subject, assignment = row[col["SubjectID"]], row[col["AssignmentID"]]
            path = os.path.join(args.output_dir, safe_name(assignment), safe_name(subject) + ".csv")
            writers.write(path, row)
            kept += 1

            s = stats.get(path)
            if s is None:
                s = stats[path] = dict(assignment=assignment, subject=subject, files=collections.Counter(),
                                       edits=0, rows=0, first=None, last=None)
            s["rows"] += 1
            if is_edit:
                s["edits"] += 1
                if section is not None:
                    s["files"][row[section]] += 1
            if ts is not None:
                try:
                    t = int(float(row[ts]))
                except ValueError:
                    t = 0
                if t > 0:  # X-FileInit rows carry timestamp 0
                    s["first"] = t if s["first"] is None else min(s["first"], t)
                    s["last"] = t if s["last"] is None else max(s["last"], t)
        writers.close()

    names = [os.path.relpath(p, args.output_dir) for p in stats]
    if len(set(n.lower() for n in names)) != len(names):
        print("warning: some output paths differ only in case", file=sys.stderr)

    with open(os.path.join(args.output_dir, "index.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["path", "AssignmentID", "SubjectID", "edits", "rows", "files", "first_timestamp",
                    "last_timestamp", "span_minutes"])
        for path, s in sorted(stats.items(), key=lambda kv: (kv[1]["assignment"], kv[1]["subject"])):
            span = round((s["last"] - s["first"]) / 60000, 1) if s["first"] is not None else ""
            files = ";".join(f"{name} ({n})" for name, n in s["files"].most_common())
            w.writerow([os.path.relpath(path, args.output_dir), s["assignment"], s["subject"], s["edits"],
                        s["rows"], files, s["first"] or "", s["last"] or "", span])

    print(f"{args.input}: {kept} rows into {len(stats)} files under {args.output_dir}"
          f" ({skipped} non-edit rows skipped)")


if __name__ == "__main__":
    main()
