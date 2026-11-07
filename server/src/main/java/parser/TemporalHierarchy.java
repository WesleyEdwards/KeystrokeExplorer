package parser;

import java.util.ArrayList;
import java.util.List;

public class TemporalHierarchy {

    // idxInLastSnapshot[i] contains the index in the last snapshot (last edit)
    // for the character currently at index i. -1 if the character was just
    // inserted.
    public IndexMap idxInLastSnapshot = IndexMap.Edit.of(0, 0, 0, 0);
    public List<IndexMap> allIdxInLastSnapshot = new ArrayList<>();

    // idxInLastCompilable[i] contains the index in the last compilable snapshot
    // for the character currently at index i. -1 if the character was inserted
    // since the last compilable event.
    public List<IndexMap> allIdxInLastCompilable = new ArrayList<>();

    // The parse trees of the compilable states so far.
    public List<Node> trees = new ArrayList<>();
    // Whether each code state was compilable.
    public List<Boolean> allCompilable = new ArrayList<>();

    public void temporalCorrespondence(int i, String insertText, String deleteText) {
        // The characters before the edit keep their index, the inserted ones are new (-1), and the rest
        // shift. This is computed from the edit, not stored per character.
        final IndexMap.Edit edit = IndexMap.Edit.of(i, insertText.length(), deleteText.length(), this.idxInLastSnapshot.size());
        this.idxInLastSnapshot = edit;
        this.allIdxInLastSnapshot.add(edit);

        // If the last tree was compilable, the last compilable state is the last state.
        if (this.allCompilable.size() > 1 && (this.allCompilable.get(this.allCompilable.size() - 2))) {
            this.allIdxInLastCompilable.add(edit);
            return;
        }

        // Otherwise send each character that wasn't just inserted through the previous state's map.
        final int length = edit.size();
        final int[] composed = new int[length];
        for (int k = 0; k < length; ++k) {
            int previousK = edit.get(k);
            composed[k] = previousK == -1
                    ? -1
                    : this.allIdxInLastCompilable.get(allIdxInLastCompilable.size() - 1).get(previousK);
        }
        this.allIdxInLastCompilable.add(new IndexMap.Array(composed));
    }

    public void temporalHierarchy(Node tree, List<String> codeStates) {
        if (!trees.isEmpty()) {
            this.setTparentImpl(tree, codeStates);
        }
        this.trees.add(tree);
    }

    /**
     * Sets the tparent for cur and all cur's descendants.
     *
     * @param cur
     * @param codeStates
     */
    private void setTparentImpl(Node cur, List<String> codeStates) {
        // Get the start and end indices in the code as it was
        // when the previous ast was created
        int ll = -2;
        while (ll >= -allCompilable.size() && !allCompilable.get(allCompilable.size()+ll)) ll--;
        int[] indices = prev_start_end(cur.startIndex, cur.startIndex + cur.length,
                this.allIdxInLastCompilable.get(this.allIdxInLastCompilable.size() - 1), codeStates.get(codeStates.size()+ll));
        int curStartInPrevCoords = indices[0];
        int curEndInPrevCoords = indices[1];

        // traverses through prev looking for a tparent for cur
        set_cur_tparent(this.trees.get(this.trees.size()-1), cur, curStartInPrevCoords, curEndInPrevCoords);

        // If no tparent was set but it has previous coordinates then it is likely commented out
        // in the previous tree. Iterate back until we either end up with -1 coordinates or find
        // a tparent.
        // As we go backwards in time, k and l both refer to previous compilable snapshots. k is
        // the index into the trees list, which has entries only for compilable snapshots, and l
        // is the index into the allIdxInLastCompilable list, which has entries for every snapshot.
        int k = -1;
        int l = -1;
        while (trees.size() >= -k && cur.tparent == null && !cur.label.equals("RootContext") && curStartInPrevCoords > -1) {
            if (curEndInPrevCoords == -1) {
                throw new RuntimeException("Unexpected -1 prev coords");
            }
            k -= 1;
            l -= 1;
            while (l >= -allCompilable.size() && !allCompilable.get(allCompilable.size()+l)) {
                l -= 1;
            }
            int lll = l-1;
            while (lll >= -allCompilable.size() && !allCompilable.get(allCompilable.size()+lll)) {
                lll -= 1;
            }
            String lastCompilableSrc = codeStates.get(codeStates.size()+lll);
            indices = prev_start_end(curStartInPrevCoords, curEndInPrevCoords,
                    allIdxInLastCompilable.get(allIdxInLastCompilable.size()+l),
                    lastCompilableSrc);
            curStartInPrevCoords = indices[0];
            curEndInPrevCoords = indices[1];
            if (trees.size() >= -k) {
                set_cur_tparent(trees.get(trees.size() + k), cur, curStartInPrevCoords, curEndInPrevCoords);
            }
        }

        // Make recursive call for all of cur's children
        for (Node n:cur.children) {
            setTparentImpl(n, codeStates);
        }
    }

    private void set_cur_tparent(Node prev, Node cur, int curStartInPrevCoords, int curEndInPrevCoords) {
        final int pstarti = prev.startIndex;
        final int pendi = prev.startIndex + prev.length;
        final boolean contains = (pstarti <= curStartInPrevCoords && pendi >= curEndInPrevCoords);
        if (contains) {
            // Only set the parent if the types are the same.
            // Identifiers leaf nodes are always "Terminal" labels, so even though the identifier changes,
            // the label doesn't.
            if (prev.label.equals(cur.label) && prev.tchild == null) {
                if (cur.tparent != null) {
                    cur.tparent.tchild = null;
                }
                cur.tparent = prev;
                prev.tchild = cur;
            }
        }
        // Go deeper if the current node is smaller then the prev node to see if there
        // is a better fit.
        if (contains) {
            for (Node n:prev.children) {
                set_cur_tparent(n, cur, curStartInPrevCoords, curEndInPrevCoords);
            }
        }
    }

    /* Return a tuple of (start, end) */
    private int[] prev_start_end(int start, int end, IndexMap idxInLastSnapshot, String codeState) {
        int i = start;
        // end inclusive
        int j = end - 1;
        // Iterate past newly-added characters to the beginning then the end of the node
        while (idxInLastSnapshot.get(i) == -1 && i < j) {
            i += 1;
        }
        while (idxInLastSnapshot.get(j) == -1 && i < j) {
            j -= 1;
        }

        int prev_start = idxInLastSnapshot.get(i);
        int prev_end_minus_one = idxInLastSnapshot.get(j);

        if (prev_start == prev_end_minus_one) {
            if (prev_start == -1) {
                return new int[] {-1, -1};
            }
            return new int[] {prev_start, prev_end_minus_one + 1};
        } else {
            if (prev_start == -1 || prev_end_minus_one == -1) {
                // Either both indices must be -1 (a new node) or they must both point to valid character
                throw new RuntimeException("Illegal previous indices");
            }
            // It is possible that the text from start to end includes whitespace which won't be
            // represented in the start/end of the previous node.
            while (Character.isWhitespace(codeState.charAt(prev_start)) && prev_start < prev_end_minus_one) {
                prev_start++;
            }
            if (prev_end_minus_one >= codeState.length()) {
                throw new RuntimeException("prev_end_minus_one is outside bounds");
            }
            while (Character.isWhitespace(codeState.charAt(prev_end_minus_one)) && prev_start < prev_end_minus_one) {
                prev_end_minus_one--;
            }

            return new int[] {prev_start, prev_end_minus_one + 1};
        }
    }
}
