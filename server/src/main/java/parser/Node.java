package parser;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * IDs are set depth-first from left to right (in order of children).
 */
public class Node {
    public interface Visitor {
        void visit(Node n);
    }

    private static int nextId() {
        return ParseSession.current().nextId();
    }

    public Node tparent = null;
    public Node tchild = null;

    // dparent and dchild are for temporal relations between derived trees
    public Node dparent = null;
    public Node dchild = null;

    public int id;
    public final String label;
    public int startIndex;
    public int length;
    public final List<Node> children;
    public Node parent = null;

    public boolean isTransient = false;
    public boolean newTransient = false;
    public boolean interiorTransient = false;
    public boolean changed = false;
    public boolean newChanged = false;
    public boolean derived = false;
    public boolean childrenChanged = false;
    public boolean newChildrenChanged = false;
    public boolean moved = false;

    public boolean failure = false;

    public int state;

    private final String text;

    public String getText() {
        return text;
    }

    /**
     * BASE_NODE: copies a node, sets the original node as the temporal parent
     * INSERT_NODE: copies a node, sets the original node as the temporal children
     * EXACT: exact copy of every trait
     */
    public enum CopyType {
        BASE_NODE,
        INSERT_NODE,
        EXACT
    }

    public Node(String label, int startIndex, int length, List<Node> children, String src) {
        this(label, startIndex, length, children, src, 0);
    }

    public Node(String label, int startIndex, int length, List<Node> children, String src, int state) {
        this.id = nextId();
        this.label = label;

        this.state = state;
        this.startIndex = startIndex;
        this.length = length;
        this.children = new ArrayList<>(children);
        String text = null;
        if (Objects.equals(label, "Terminal")) {
            try {
                text = src.substring(startIndex, startIndex+length);
            } catch (Exception e) {
                System.out.println(e);
            }
        }
        this.text = text;

        for (Node child : this.children) {
            child.parent = this;
        }
    }

    public Node(Node copy, CopyType copyType, int charIdx, int state) {
        this.id = copy.id;
        this.label = copy.label;
        this.startIndex = copy.startIndex;
        this.length = copy.length;
        this.children = new ArrayList<>();
        this.text = copy.text;
        this.tparent = copy;
        this.moved = copy.moved;
        this.state = state;

        this.derived = copy.derived;
        if (charIdx > 0) {
            this.childrenChanged = copy.childrenChanged;
            this.newChildrenChanged = copy.newChildrenChanged;
            this.changed = copy.changed;
            this.newChanged = copy.newChanged;
            this.isTransient = copy.isTransient;
            this.newTransient = copy.newTransient;
            this.interiorTransient = copy.interiorTransient;
        } else {
            this.childrenChanged = copy.childrenChanged || copy.newChildrenChanged;
            this.changed = copy.changed || copy.newChanged;
            this.isTransient = copy.isTransient || copy.newTransient;
        }

        if (copyType == CopyType.BASE_NODE) {
            this.dchild = copy.dchild != null ? copy.dchild : copy.tchild;
            this.dparent = copy;
            this.tchild = copy.tchild;
        } else if (copyType == CopyType.INSERT_NODE) {
            this.dchild = copy;
            this.tchild = copy;
            this.dparent = copy.dparent == null ? copy.tparent : copy.dparent;
            this.tparent = copy.tparent;
        } else if (copyType == CopyType.EXACT) {
            this.dchild = copy.dchild;
            this.dparent = copy.dparent;
            this.tparent = copy;
            this.tchild = copy.tchild;
        }


        if (copyType == CopyType.BASE_NODE){
            while (this.tparent != null && this.tparent.state == this.state) {
                this.tparent = this.tparent.tparent;
            }
            while (this.dparent != null && this.dparent.state == this.state) {
                this.dparent = this.dparent.dparent;
            }
            if (this.dparent != null) {
                this.dparent.dchild = this;
            }
        }


        for (Node child : copy.children) {
            Node newChild = new Node(child, copyType, charIdx, state);
            this.children.add(newChild);
            newChild.parent = this;
        }
    }

    /**
     * Post-order traversal
     * @param visitor
     */
    public void postOrder(Visitor visitor) {
        for (Node child:children) {
            child.postOrder(visitor);
        }
        visitor.visit(this);
    }

    public Node find(int id) {
        List<Node> nodes = new ArrayList<>();
        postOrder((Node n) -> {
           if (n.id == id) {
               nodes.add(n);
           }
        });
        if (nodes.isEmpty()) return null;
        if (nodes.size() == 1) {
            return nodes.get(0);
        }
        throw new RuntimeException("Multiple nodes with id " + id);
    }

    public int getEndInclusiveIndex() {
        return this.startIndex + this.length - 1;
    }

    public void resetIds() {
        int id = nextId();
        id = resetIdsImpl(id);
        ParseSession.current().setNextId(id + 1);
    }

    private int resetIdsImpl(int id) {
        for (Node child : children) {
            id = child.resetIdsImpl(id);
        }
        this.id = id;
        return id + 1;
    }

    public void replace(Node replacement) {
        if (replacement.getTparentId() == id) {
            throw new RuntimeException("Unexpectedly trying to replace the root.");
        }
        replaceImpl(replacement, null);
    }

    private class ReplacementResult {
        /**
         * How much the start index changed for the node being replaced.
         */
        public final int startOffset;
        /**
         * How much the length changed for the node being replaced.
         */
        public final int lengthOffset;
        /**
         * How much subsequent nodes need to update their start offset by.
         */
        public final int offset;
        public ReplacementResult(int startOffset, int lengthOffset) {
            this.startOffset = startOffset;
            this.lengthOffset = lengthOffset;
            this.offset = startOffset + lengthOffset;
        }
    }

    private ReplacementResult replaceImpl(Node replacement, ReplacementResult result) {
        if (result != null) {
            // A node ahead of this changed. Update the offset.
            this.startIndex += result.offset;
            for (Node child:children) {
                child.replaceImpl(replacement, result);
            }
        } else {
            boolean firstChild = false;
            for (int i = 0; i < children.size(); ++i) {
                Node child = children.get(i);
                if (replacement.getTparentId() == child.id) {
                    // We found the node to replace. Do the replacement.
                    children.set(i, replacement);
                    replacement.parent = this;

                    result = new ReplacementResult(replacement.startIndex - child.startIndex,
                            replacement.length - child.length);
                } else {
                    result = child.replaceImpl(replacement, result);
                }
                if (result != null && i == 0) {
                    firstChild = true;
                }
            }
            // Changes from unrolling
            if (result != null) {
                if (firstChild && result.startOffset != 0) {
                    // If the start offset of our first child changed then update our start offset.
                    this.startIndex += result.startOffset;
                    this.length += result.lengthOffset;
                } else {
                    this.length += result.offset;
                    result = new ReplacementResult(0, result.offset);
                }
            }
        }
        return result;
    }

    public void editLength(Node editNode, int changeBy) {
        editLengthImpl(editNode, changeBy, null);
    }

    private ReplacementResult editLengthImpl(Node editNode, int changeBy, ReplacementResult result) {
        if (result != null) {
            this.startIndex += result.offset;
            for (Node child: children) {
                child.editLengthImpl(editNode, changeBy, result);
            }
        } else {
            boolean firstChild = false;
            for (int i = 0; i < children.size(); i++) {
                Node child = children.get(i);
                if (editNode.id == child.id) {
                    // We found the node to edit,
                    child.length += changeBy;

                    result = new ReplacementResult(editNode.startIndex - child.startIndex,
                            editNode.length - child.length + changeBy);
                } else {
                    result = child.editLengthImpl(editNode, changeBy, result);
                }
                if (result != null && i == 0) {
                    firstChild = true;
                }
            }
            if (result != null) {
                if (firstChild && result.startOffset != 0) {
                    // If the start offset of our first child changed then update our start offset.
                    this.startIndex += result.startOffset;
                    this.length += result.lengthOffset;
                } else {
                    this.length += result.offset;
                    result = new ReplacementResult(0, result.offset);
                }
            }
        }
        return result;
    }

    public void editStartIndex(Node editNode, int changeBy) {
        editStartIndexImpl(editNode, changeBy, null);
    }

    private ReplacementResult editStartIndexImpl(Node editNode, int changeBy, ReplacementResult result) {
        if (result != null) {
            this.startIndex += result.offset;
            for (Node child: children) {
                child.editStartIndexImpl(editNode, changeBy, result);
            }
        } else {
            boolean firstChild = false;
            for (int i = 0; i < children.size(); i++) {
                Node child = children.get(i);
                if (editNode.id == child.id) {
                    // We found the node to edit,
                    child.startIndex += changeBy;

                    result = new ReplacementResult(editNode.startIndex - child.startIndex + changeBy,
                            editNode.length - child.length);
                } else {
                    result = child.editStartIndexImpl(editNode, changeBy, result);
                }
                if (result != null && i == 0) {
                    firstChild = true;
                }
            }
            if (result != null) {
                if (firstChild && result.startOffset != 0) {
                    // If the start offset of our first child changed then update our start offset.
                    this.startIndex += result.startOffset;
                    this.length += result.lengthOffset;
                } else {
                    this.length += result.offset;
                    result = new ReplacementResult(0, result.offset);
                }
            }
        }
        return result;
    }

    public Node getNext() {
        if (parent == null) {
            return null;
        }
        final int i = parent.children.indexOf(this);
        if (i < parent.children.size()-1) {
            return parent.children.get(i+1);
        }
        return parent.getNext();
    }

    public int getId() {
        return id;
    }

    public int getMinId() {
        if (this.children.isEmpty()) {
            return this.getId();
        } else {
            return this.children.get(0).getMinId();
        }
    }

    public int getTparentId() {
        return (tparent != null) ? tparent.getId() : -1;
    }

    public boolean getTransient() {
        return this.isTransient || this.newTransient;
    }

    public void traverse(Visitor visitor) {
        visitor.visit(this);
        for (Node child : this.children) {
            child.traverse(visitor);
        }
    }

    public void traversePostOrder(Visitor visitor) {
        for (Node child : this.children) {
            child.traverse(visitor);
        }
        visitor.visit(this);
    }

    public void setNewChanged() {
        Visitor warningVisiter = n -> {
            if (n.dparent == null || n.dparent.length != n.length) {
                n.newChanged = true;
            }
            if (n.dparent != null && (n.dparent.newChanged || n.dparent.changed)) {
                n.changed = true;
            }
            if (n.dparent != null && (n.dparent.childrenChanged || n.dparent.newChildrenChanged)) {
                n.childrenChanged = true;
            }
        };
        this.traverse(warningVisiter);
    }

    public void deleteEmpty() {
        Visitor deleteVisitor = n -> {
            List<Node> toRemove = new ArrayList<Node>();
            for (Node child : n.children) {
                if (child.length <= 0) {
                    toRemove.add(child);
                    if (child.dparent != null) {
                        child.dparent.dchild = null;
                    }
                }
            }
            if (!toRemove.isEmpty()) {
                n.children.removeAll(toRemove);
                n.childrenChanged = true;
            }
        };
        traverse(deleteVisitor);
    }

    public void updateIndices() {
        Visitor updateVisitor = n -> {
            if (n.children.isEmpty()) return;

            n.startIndex = n.children.get(0).startIndex;
            Node lastChild = n.children.get(n.children.size() - 1);
            n.length = (lastChild.startIndex + lastChild.length) - n.children.get(0).startIndex;
        };
        traversePostOrder(updateVisitor);
    }

    public void setDParents() {
        Visitor dParentVisitor = n -> {
            if (n.dchild != null){
                n.dchild.dparent = n;
            }
        };
        this.traverse(dParentVisitor);
    }

    public void setDChildren() {
        Visitor dChildrenVisitor = n -> {
            if (n.dparent != null){
                n.dparent.dchild = n;
            }
        };
        this.traverse(dChildrenVisitor);
    }

    public void removeDChildren() {
        Visitor dChildrenVisitor = n -> {
            n.dchild = null;
        };
        this.traverse(dChildrenVisitor);
    }

    public void setStates(int state) {
        Visitor stateVisitor = n -> {
            n.state = state;
        };
        this.traverse(stateVisitor);

    }

    public String toString() {
        return this.text != null ? this.text : this.label;
    }
}
