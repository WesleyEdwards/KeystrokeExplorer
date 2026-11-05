package parser;

/**
 * For each character of a code state, its index in an earlier state, or -1 if it was inserted since then.
 *
 * <p>Replaces the per-edit {@code List<Integer>} copies the reconstruction used to keep (two per edit, one boxed
 * integer per character). {@link #indexOf} has {@link java.util.List#indexOf} semantics: the first position
 * holding {@code value}, or -1.</p>
 */
public interface IndexMap {
    int get(int index);

    int size();

    int indexOf(int value);

    /**
     * The map for one edit: characters before {@code location} keep their index, the {@code inserted} new
     * characters map to -1, and the rest shift by the difference. Computed rather than stored, so it costs
     * nothing per character, and {@link #indexOf} is constant time.
     */
    record Edit(int location, int inserted, int deleted, int size) implements IndexMap {
        /** The map for inserting {@code inserted} and deleting {@code deleted} characters at {@code location}
         * of a code state {@code previousLength} long. */
        static Edit of(int location, int inserted, int deleted, int previousLength) {
            return new Edit(location, inserted, deleted, previousLength - deleted + inserted);
        }

        @Override
        public int get(int index) {
            if (index < 0 || index >= size) throw new IndexOutOfBoundsException("Index " + index + " out of bounds for length " + size);
            if (index < location) return index;
            if (index < location + inserted) return -1;
            return index - inserted + deleted;
        }

        @Override
        public int indexOf(int value) {
            if (value == -1) return inserted > 0 ? location : -1;
            if (value < 0) return -1;
            if (value < location) return value;
            if (value < location + deleted) return -1; // deleted by this edit
            int index = value - deleted + inserted;
            return index < size ? index : -1;
        }
    }

    /** A stored map, for indices that compose several edits. */
    final class Array implements IndexMap {
        private final int[] indices;

        Array(int[] indices) {
            this.indices = indices;
        }

        @Override
        public int get(int index) {
            return indices[index];
        }

        @Override
        public int size() {
            return indices.length;
        }

        @Override
        public int indexOf(int value) {
            for (int i = 0; i < indices.length; i++) {
                if (indices[i] == value) return i;
            }
            return -1;
        }
    }
}
