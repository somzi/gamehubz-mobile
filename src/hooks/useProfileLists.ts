import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { authenticatedFetch, ENDPOINTS } from '../lib/api';
import { DETAIL_STALE_MS, uniqueProfileRows } from '../lib/queryPolicy';

function useProfilePages(userId: string | undefined, kind: 'matches' | 'tournaments', enabled: boolean) {
    const query = useInfiniteQuery({
        queryKey: ['profile-' + kind, userId],
        enabled: enabled && !!userId,
        staleTime: DETAIL_STALE_MS,
        // A long scroll should not persist every game on disk or replay all pages on cold start.
        gcTime: 5 * 60_000,
        meta: { persist: false },
        initialPageParam: 0,
        queryFn: async ({ pageParam }) => {
            const url = kind === 'matches' ? ENDPOINTS.GET_PROFILE_MATCHES : ENDPOINTS.GET_PROFILE_TOURNAMENTS;
            const response = await authenticatedFetch(url(userId!, pageParam));
            if (!response.ok) throw new Error('Profile ' + kind + ' ' + response.status);
            const data = await response.json();
            const result = data.result ?? data;
            const items = result.items ?? result.Items ?? result;
            if (!Array.isArray(items)) throw new Error('Invalid profile ' + kind);
            return items;
        },
        getNextPageParam: (last, pages) => last.length === 10 ? pages.length : undefined,
    });
    // Keep the visible rows while re-reading the loaded pages in order, including an empty page 0.
    const rows = useMemo(() => uniqueProfileRows(query.data?.pages ?? [], kind), [query.data, kind]);
    const more = () => {
        if (query.isFetching) return;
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
