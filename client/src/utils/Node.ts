/**
 * A parse tree node as the server sends it (TreeNode in server/.../Models.kt). The boolean flags are only
 * present when true.
 */
export type Node = {
    id: number;
    /** Grammar rule context name (e.g. "Expr_stmtContext"), "Terminal", "UNCOMPILABLE" or "EMPTY". */
    name: string;
    startIndex: number;
    length: number;
    /** Source text; only set for Terminal nodes. */
    text?: string | null;
    tparent?: number;
    dparent?: number;
    tchild?: number;
    dchild?: number;
    children: Node[];

    // How the node changed in this state ("new*": in this very edit).
    transient?: boolean;
    newTransient?: boolean;
    changed?: boolean;
    newChanged?: boolean;
    childrenChanged?: boolean;
    newChildrenChanged?: boolean;
    /** Only on the root: the whole tree was derived from neighbouring states rather than parsed. */
    derived?: boolean;

    // Display flags from auto-prune / auto-combine.
    collapse?: boolean;
    newLCollapse?: boolean;
    newRCollapse?: boolean;
    /** A "..." node standing in for a run of collapsed siblings. */
    combSiblings?: boolean;
};
