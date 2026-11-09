package parser;

/**
 * How far one tree build has got. Written by the building thread and read by others while it runs, so a reader
 * may see a stage with the previous stage's counts for a moment.
 */
public final class BuildProgress {
    /** One of {@code queued}, {@code parsing}, {@code deriving} (bridging trees) and {@code storing}. */
    public volatile String stage = "queued";
    /** States finished in this stage, out of {@link #total}; both are 0 for stages without counts. */
    public volatile int done, total;

    public void start(String stage, int total) {
        this.done = 0;
        this.total = total;
        this.stage = stage;
    }
}
