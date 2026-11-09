// Client for the server's tree endpoints (see server/README.md).
//
// Building a task's trees returns a small summary and a session id; the trees themselves stay on the server
// and are fetched one state at a time. If the server has dropped the session from its cache, requests are
// retried once after rebuilding (identical requests map to the same session id).
import { Node } from "./Node";

const BASE = import.meta.env.VITE_BACKEND_URL ?? "";

export type BuildTreesRequest = {
    subjectId: string;
    assignmentId: string;
    codeStateSection: string;
    edits: { location: number; insertText: string; deleteText: string; compilable: boolean | null }[];
};

export type StateSummary = {
    derived: boolean;
    size: number | null;
    height: number | null;
};

/** State counts by kind of tree; they add up to the number of states. */
export type Coverage = { parsed: number; bridged: number; noTree: number };

export type TreeSessionSummary = {
    sessionId: string;
    key: string;
    coverage: Coverage;
    states: StateSummary[];
};

export type DisplayOptions = {
    pruned: boolean;
    autoPrune: boolean;
    pruneBefore: number;
    pruneAfter: number;
    autoCombine: boolean;
};

export type StateTree = { tree: Node; uncollapseLeft: number[]; uncollapseRight: number[] };

export type NodeInfo = {
    id: number;
    state: number;
    name: string;
    startIndex: number;
    length: number;
    tparent?: number | null;
    dparent?: number | null;
    tchild?: number | null;
    dchild?: number | null;
};

export type NodeHistory = { node: NodeInfo; first: NodeInfo; last: NodeInfo; previous?: NodeInfo | null; next?: NodeInfo | null };

/** An error response from the server: Lightning Server's { http, detail, message } body. */
export class ServerError extends Error {
    constructor(readonly status: number, readonly detail: string, message: string) {
        super(message || detail || `Server responded ${status}`);
    }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${BASE}${path}`, {
        ...init,
        headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
    const text = await response.text();
    if (!response.ok) {
        const error = (() => { try { return JSON.parse(text); } catch { return null; } })();
        throw new ServerError(response.status, error?.detail ?? "", error?.message ?? "");
    }
    return (text ? JSON.parse(text) : null) as T;
}

/** How far a running build has got: `done` of `total` states in this stage (both 0 for `queued` and `storing`). */
export type BuildProgress = { stage: "queued" | "parsing" | "deriving" | "storing"; done: number; total: number };

/** Builds the trees for [request], calling [onProgress] about twice a second while the server works. */
export async function buildTrees(request: BuildTreesRequest, signal?: AbortSignal, onProgress?: (progress: BuildProgress) => void): Promise<TreeSessionSummary> {
    const progressId = Math.random().toString(36).slice(2);
    const build = call<TreeSessionSummary>(`/trees?progress=${progressId}`, { method: "POST", body: JSON.stringify(request), signal });
    if (!onProgress) return build;
    let finished = false;
    build.catch(() => {}).finally(() => { finished = true; });
    (async () => {
        while (!finished && !signal?.aborted) {
            await new Promise(resolve => setTimeout(resolve, 500));
            const progress = await call<BuildProgress | null>(`/trees/progress/${progressId}`, { signal }).catch(() => null);
            if (progress && !finished) onProgress(progress);
        }
    })();
    return build;
}

/** A handle on one built task. Remembers the request so an expired session can be rebuilt transparently. */
export class TreeSessionClient {
    private rebuilding: Promise<unknown> | null = null;

    constructor(readonly summary: TreeSessionSummary, private readonly request: BuildTreesRequest) {}

    private async withSession<T>(path: string, signal?: AbortSignal): Promise<T> {
        const url = `/trees/${this.summary.sessionId}${path}`;
        try {
            return await call<T>(url, { signal });
        } catch (e) {
            if (!(e instanceof ServerError && e.detail === "session-expired")) throw e;
            this.rebuilding ??= buildTrees(this.request).finally(() => { this.rebuilding = null; });
            await this.rebuilding;
            return call<T>(url, { signal });
        }
    }

    stateTree(state: number, options: DisplayOptions, signal?: AbortSignal): Promise<StateTree> {
        const query = new URLSearchParams(Object.entries(options).map(([k, v]) => [k, String(v)]));
        return this.withSession(`/states/${state}?${query}`, signal);
    }

    nodeHistory(nodeId: number, signal?: AbortSignal): Promise<NodeHistory> {
        return this.withSession(`/nodes/${nodeId}`, signal);
    }

    /** The node's instance in `state`, or null if its history doesn't reach that state. */
    trackNode(nodeId: number, state: number, signal?: AbortSignal): Promise<NodeInfo | null> {
        return this.withSession(`/nodes/${nodeId}/at/${state}`, signal);
    }
}
