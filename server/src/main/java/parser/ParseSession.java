package parser;

import java.util.ArrayList;
import java.util.function.Supplier;

/**
 * Per-reconstruction state that used to live in static fields.
 *
 * <p>Node ids and the shared "uncompilable" sentinel node were JVM-wide statics, so concurrent
 * requests raced on the id counter (producing duplicate ids) and mutated each other's sentinel
 * (leaking {@code derived}/{@code failure} flags and temporal links between requests). A session is
 * bound to the current thread for the duration of one reconstruction, giving every request the
 * same isolated state a freshly started JVM would have.</p>
 */
public final class ParseSession {
    private static final ThreadLocal<ParseSession> CURRENT = new ThreadLocal<>();

    private int nextId = 0;
    private final Node uncompilable;

    private ParseSession() {
        // Must be bound before constructing the sentinel, since Node's constructor asks for an id.
        CURRENT.set(this);
        this.uncompilable = new Node(Trees.NODE_TYPE_UNCOMPILABLE, -1, -1, new ArrayList<>(), null, -1);
    }

    /** Runs {@code work} with a fresh session bound to the calling thread. Sessions do not nest. */
    public static <T> T run(Supplier<T> work) {
        if (CURRENT.get() != null) {
            throw new IllegalStateException("ParseSession.run must not be nested");
        }
        try {
            new ParseSession();
            return work.get();
        } finally {
            CURRENT.remove();
        }
    }

    static ParseSession current() {
        ParseSession session = CURRENT.get();
        if (session == null) {
            throw new IllegalStateException("Nodes may only be created inside ParseSession.run");
        }
        return session;
    }

    /**
     * Thrown between code states when the worker thread has been interrupted (request timed out or the
     * client went away), so a long reconstruction stops instead of running to completion unobserved.
     */
    public static final class CancelledException extends RuntimeException {
        CancelledException() {
            super("Reconstruction cancelled");
        }
    }

    /** Call at points where abandoning the reconstruction is safe; never inside a catch-all. */
    static void checkCancelled() {
        if (Thread.currentThread().isInterrupted()) {
            throw new CancelledException();
        }
    }

    int nextId() {
        return nextId++;
    }

    void setNextId(int next) {
        nextId = next;
    }

    Node uncompilable() {
        return uncompilable;
    }
}
