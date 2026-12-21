import i18n from '../i18n';
import { useQuery } from '@tanstack/react-query';
import { authenticatedFetch, ENDPOINTS } from './api';
import type { UserInfo } from '../types/auth';
import type { PlayerMatchesDto } from '../types/user';

/**
 * Query keys and fetchers for the profile screens' blocking load — the request that decides whether
 * the screen paints at all.
 *
 * These screens used to hold their own `useState` + `fetch` + `isLoading`, so every visit started
 * from a blank screen with a spinner, even when you had just been looking at that exact hub or
 * player. Behind react-query they paint the last snapshot straight away (the persister in App.tsx
 * carries it across cold starts) and refetch underneath. Caching is first-paint only: `staleTime` is
 * 30s at the call sites, so anything older refetches on mount, and the screens invalidate after
 * their own mutations.
 */

export const HUB_KEY = (hubId: string) => ['hub', hubId] as const;
export const PLAYER_PROFILE_KEY = (userId: string) => ['player-profile', userId] as const;

export async function fetchHub(hubId: string): Promise<any> {
    const response = await authenticatedFetch(ENDPOINTS.GET_HUB(hubId));
    if (!response.ok) {
        throw new Error(i18n.t('hub:profile.fetchFailed'));
    }
    const data = await response.json();
    return data.result || data;
}

// Identity and stats refresh independently. A failing stats request must reject so
// React Query retains the last successful values for this player.
export async function fetchPlayerProfile(userId: string) {
    const response = await authenticatedFetch(ENDPOINTS.GET_USER_INFO(userId));
    if (!response.ok) throw new Error(i18n.t('profile:couldNotLoadPlayer'));
    const data = await response.json();
    const d = data.result ?? data;
    const userInfo: UserInfo = {
        ...d,
        id: d.id || d.Id,
        username: d.username || d.Username,
        nickName: d.nickName || d.NickName || d.Nickname || d.nickname,
        avatarUrl: d.avatarUrl || d.AvatarUrl || d.Avatar || d.avatar,
    };
    return { userInfo };
}

export async function fetchPlayerStats(userId: string): Promise<PlayerMatchesDto> {
    const response = await authenticatedFetch(ENDPOINTS.GET_PLAYER_STATS(userId));
    if (!response.ok) throw new Error(i18n.t('profile:refreshStatsFailed'));
    const data = await response.json();
    const payload = data?.result ?? data;
    const stats = payload?.stats ?? payload?.Stats;
    if (typeof (stats?.totalMatches ?? stats?.TotalMatches) !== 'number') {
        throw new Error(i18n.t('profile:refreshStatsFailed'));
    }
    return normalizePlayerMatches(payload);
}

export function useProfileStats(userId: string | undefined, focused: boolean) {
    return useQuery({
        queryKey: ['player-stats', userId],
        enabled: focused && !!userId,
        staleTime: 30_000,
        queryFn: () => fetchPlayerStats(userId!),
    });
}

export function profileCardStats(data: PlayerMatchesDto | undefined) {
    const stats = data?.stats;
    if (!stats) return null;
    return {
        matches: stats.totalMatches,
        winRate: stats.winRate,
        wins: stats.wins,
        draws: stats.draws,
        losses: stats.losses,
        trophies: stats.tournamentsWon,
    };
}

/** The stats endpoint's payload, shared by both profile screens. */
export function normalizePlayerMatches(s: any): PlayerMatchesDto {
    const raw = s.stats || s.Stats;
    return {
        stats: raw ? {
            totalMatches: raw.TotalMatches || raw.totalMatches || 0,
            wins: raw.Wins || raw.wins || 0,
            losses: raw.Losses || raw.losses || 0,
            draws: raw.Draws || raw.draws || 0,
            tournamentsWon: raw.TournamentsWon || raw.tournamentsWon || 0,
            winRate: raw.WinRate || raw.winRate || 0,
            // No `|| 0` here: an API without these fields must read as "unknown", not as zero.
            tournamentsPlayed: raw.tournamentsPlayed ?? raw.TournamentsPlayed,
            longestWinStreak: raw.longestWinStreak ?? raw.LongestWinStreak,
        } : null,
        performance: (s.performance || s.Performance || []).map((m: any) => ({
            outcome: (m.outcome || m.Outcome || 'L') as 'W' | 'L' | 'D',
        })),
    };
}
