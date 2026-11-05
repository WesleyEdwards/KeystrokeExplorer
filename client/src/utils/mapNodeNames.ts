// ANTLR rule-context class names (e.g. "Expr_stmtContext") as shown in the tree: without the "Context" suffix,
// and with a few historically capitalised differently.
const RENAMES: Record<string, string> = {
    File_input: "File_Input",
    For_stmt: "For_Stmt",
    Comp_for: "Comp_For",
    Testlist_comp: "Testlist_Comp",
    Comp_iter: "Comp_Iter",
    From_stmt: "From_Stmt",
    Dotted_name: "Dotted_Name",
    If_stmt: "If_Stmt",
    Else_clause: "Else_Clause",
    While_stmt: "While_Stmt",
    Elif_clause: "Elif_Clause",
    Def_parameters: "Def_Parameters",
    Import_stmt: "Import_Stmt",
    Return_stmt: "Return_Stmt",
    Class_or_func_def_stmt: "Class_or_Func_Def_Stmt",
    Print_stmt: "Print_Stmt",
    Classdef: "ClassDef",
};

export default function mapNodeNames(name: string): string {
    if (!name.endsWith("Context")) return name;
    const rule = name.slice(0, -"Context".length);
    return RENAMES[rule] ?? rule;
}
