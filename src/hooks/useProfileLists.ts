import { useEffect, useMemo, useRef } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { authenticatedFetch, ENDPOINTS } from '../lib/api';
import { DETAIL_STALE_MS, uniqueProfileRows } from '../lib/queryPolicy';

// Offsets are valid only within one version of a player's results. Older servers
// omit the header. "initial" can recur after the server's five-minute marker expires.
type HistoryPage = { index: number; version?: string | null; started?: number };
class HistoryChanged extends Error {}

function nextHistoryPage(page: HistoryPage, response: Response, count: number): HistoryPage | undefined {
    const version = response.headers?.get?.('X-Results-Version') ?? null;
    const started = page.started ?? Date.now();
    if (page.index > 0 && (page.version !== version ||
        (version === 'initial' && Date.now() - started >= 300_000))) {
        throw new HistoryChanged();
    }
    return count === 10 ? { index: page.index + 1, version, started } : undefined;
}

function useProfilePages(userId: string | undefined, kind: 'matches' | 'tournaments', enabled: boolean) {
    const query = useInfiniteQuery({
        queryKey: ['profile-' + kind, userId],
        enabled: enabled && !!userId,
        staleTime: DETAIL_STALE_MS,
        // A long scroll should not persist every game on disk or replay all pages on cold start.
        gcTime: 5 * 60_000,
        meta: { persist: false },
        retry: false,
        initialPageParam: { index: 0 } as HistoryPage,
        queryFn: async ({ pageParam }) => {
            const url = kind === 'matches' ? ENDPOINTS.GET_PROFILE_MATCHES : ENDPOINTS.GET_PROFILE_TOURNAMENTS;
            const response = await authenticatedFetch(url(userId!, pageParam.index));
            if (!response.ok) throw new Error('Profile ' + kind + ' ' + response.status);
            const data = await response.json();
            const result = data.result ?? data;
            const items = result.items ?? result.Items ?? result;
            if (!Array.isArray(items)) throw new Error('Invalid profile ' + kind);
            const nextPage = kind === 'matches'
                ? nextHistoryPage(pageParam, response, items.length)
                : items.length === 10 ? { index: pageParam.index + 1 } : undefined;
            return { items, nextPage };
        },
        getNextPageParam: last => last.nextPage,
    });
    // Rebuild the loaded pages from zero and resume the interrupted append even
    // if the bottom of the list stays visible. Do not loop on a second change.
    const { isFetchNextPageError, error, refetch, fetchNextPage } = query;
    const recovering = useRef(false);
    useEffect(() => {
        if (!enabled || !isFetchNextPageError || !(error instanceof HistoryChanged)) return;
        if (recovering.current) {
            recovering.current = false;
            return;
        }
        recovering.current = true;
        void refetch({ cancelRefetch: false }).then(async refreshed => {
            const pages = refreshed.data?.pages;
            if (refreshed.isSuccess && pages?.[pages.length - 1]?.nextPage) {
                const result = await fetchNextPage({ cancelRefetch: false });
                if (result.error instanceof HistoryChanged) return;
            }
            recovering.current = false;
        });
    }, [enabled, isFetchNextPageError, error, refetch, fetchNextPage]);
    const rows = useMemo(() => uniqueProfileRows(query.data?.pages.map(p => p.items) ?? [], kind), [query.data, kind]);
    const more = () => {
        if (query.fetchStatus !== 'idle') return;
        if (!query.data || query.isRefetchError) void query.refetch({ cancelRefetch: false });
        else if (query.hasNextPage) void query.fetchNextPage({ cancelRefetch: false });
    };
    return { rows, more, hasMore: query.hasNextPage || query.isPending, loading: query.isFetching, error: query.isError };
}

export function useProfileLists(userId: string | undefined, activeTab: string, focused: boolean) {
    const matches = useProfilePages(userId, 'matches', focused && activeTab === 'matches');
    const tournaments = useProfilePages(userId, 'tournaments', focused && activeTab === 'tournaments');
    return {
        userMatches: matches.rows, matchesError: matches.error, hasMoreMatches: matches.hasMore,
        isLoadingMoreMatches: matches.loading, loadMoreMatches: matches.more,
        userTournaments: tournaments.rows, tournamentsError: tournaments.error, hasMoreTournaments: tournaments.hasMore,
        isLoadingMoreTournaments: tournaments.loading, loadMoreTournaments: tournaments.more,
    };
}
