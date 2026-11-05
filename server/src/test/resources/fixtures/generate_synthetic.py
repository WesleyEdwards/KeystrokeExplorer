import csv, io, json, sys, random
random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
out = sys.argv[1]
state = ""; rows = []
def compilable(src):
    try: compile(src, "<s>", "exec"); return 1
    except Exception: return 0
def edit(loc, ins="", dele=""):
    global state
    assert state[loc:loc+len(dele)] == dele, (loc, dele, state)
    state = state[:loc] + ins + state[loc+len(dele):]
    rows.append(dict(SourceLocation=loc, InsertText=ins, DeleteText=dele, **{"X-Compilable": compilable(state)}))
def type_at(loc, text, typos=True):
    for ch in text:
        if typos and ch.isalpha() and random.random() < 0.06:
            edit(loc, "q"); edit(loc, "", "q")   # typo + backspace
        edit(loc, ch); loc += 1
    return loc
type_at(0, "def area(w, h):\n    return w * h\n")
type_at(len(state), "\nprint(area(3, 4))\n")
# paste a block in the middle
i = state.index("\nprint")
edit(i, "\n\ndef perimeter(w, h):\n    return 2 * (w + h)\n")
# rename a parameter by selecting and retyping
j = state.index("w * h"); edit(j, "", "w"); type_at(j, "width", typos=False)
k = state.index("def area(w"); k += len("def area("); edit(k, "", "w"); type_at(k, "width", typos=False)
# add a loop at the end, char by char, with an indentation change
type_at(len(state), "for n in range(3):\n    if n > 0:\n        print(n, area(n, n))\n")
# delete a whole line (cut)
a = state.index("    if n > 0:\n"); edit(a, "", "    if n > 0:\n")
type_at(a, "    if n:\n")
# f-string
type_at(len(state), 'name = "box"\nprint(f"{name}: {area(2, 5)}")\n')
cols = ["SubjectID","AssignmentID","CodeStateSection","EventType","SourceLocation","InsertText","DeleteText","X-Compilable"]
buf = io.StringIO(); w = csv.DictWriter(buf, cols, lineterminator="\r\n", quoting=csv.QUOTE_ALL); w.writeheader()
for r in rows: w.writerow(dict(SubjectID="Student7", AssignmentID="Assign2", CodeStateSection="task3.py", EventType="File.Edit", **r))
open(out + ".old.json", "w").write(json.dumps({"data": buf.getvalue()}, separators=(",", ":"), ensure_ascii=False))
new = dict(subjectId="Student7", assignmentId="Assign2", codeStateSection="task3.py",
           edits=[dict(location=r["SourceLocation"], insertText=r["InsertText"], deleteText=r["DeleteText"], compilable=bool(r["X-Compilable"])) for r in rows])
open(out + ".new.json", "w").write(json.dumps(new))
print(len(rows), "edits;", sum(r["X-Compilable"] for r in rows), "compilable")
