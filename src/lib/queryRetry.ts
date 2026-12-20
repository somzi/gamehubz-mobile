/** One extra attempt only for a transport failure or a temporary gateway outage.
 * HTTP 500, business errors, cancellation and expired sessions need no replay. */
export function retryQuery(failures: number, error: unknown): boolean {
    if (failures !== 0 || !(error instanceof Error)) return false;
    const { status, response, code } = error as Error & {
        status?: number; response?: { status?: number }; code?: string;
    };
    const http = response?.status ?? status;
    if (http != null) return [0, 502, 503, 504].includes(http);
    return code === 'ERR_NETWORK' || code === 'ETIMEDOUT' || code === 'ECONNABORTED';
}

// A stale snapshot may still be useful. Only throttle automatic reads of Home,
// leaving manual refresh and invalidation following a saved result available.
export const HOME_ERROR_COOLDOWN = 60_000;
export function canRefreshHome({ state }: { state: { status: string; errorUpdatedAt: number } }) {
    return state.status !== 'error' || Date.now() - state.errorUpdatedAt >= HOME_ERROR_COOLDOWN;
}
