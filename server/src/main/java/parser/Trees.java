package parser;

public class Trees {
    public static final String NODE_TYPE_UNCOMPILABLE = "UNCOMPILABLE";
    public static final String NODE_TYPE_EMPTY = "EMPTY";

    /** The shared "uncompilable" sentinel for the current {@link ParseSession}; compared by identity. */
    public static Node uncompilable() {
        return ParseSession.current().uncompilable();
    }
}
