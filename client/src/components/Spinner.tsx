/** A spinner card over the nearest positioned ancestor, dimming what's under it, with an optional caption. */
export default function Spinner({ caption }: { caption?: string }) {
    return (
        <div role="status" className="absolute inset-0 z-50 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-5 py-4 shadow-lg">
                <svg aria-hidden="true" className="h-6 w-6 animate-spin text-accent-600" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
                    <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
                <span className="text-sm font-medium text-slate-700">{caption ?? "Loading…"}</span>
            </div>
        </div>
    );
}
