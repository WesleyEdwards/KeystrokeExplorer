export type Node = {
    id: number;
    startIndex: number;
    length: number;
    name: string;
    tparent?: number;
    dparent?: number;
    tchild?: number;
    dchild?: number;
    derived: boolean;
    children: Node[];
    state?: number;
    collapse?: boolean;
    newLCollapse?: boolean;
    newRCollapse?: boolean;
    combSiblings?: boolean;
    _children?: Node[];
}
