import i18n from '../i18n';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HubConnectionBuilder, HubConnection, LogLevel } from '@microsoft/signalr';
import * as SecureStore from 'expo-secure-store';
import { authenticatedFetch, ENDPOINTS } from '../lib/api';
import { canRefreshHome } from '../lib/queryRetry';
import { createCoalescer } from '../lib/coalesce';
import { startSignalRWithRetry } from '../lib/signalR';
import { useAuth } from './AuthContext';
import { BadgeCounts, ApprovalsBreakdown, TournamentApprovalCount, HubApprovalCount } from '../types/social';
import { NOTIFICATIONS_KEY, NOTIFICATION_SUMMARY_KEY, acceptHubSummary } from '../lib/notificationsApi';
import type { NotificationSummary } from '../types/notifications';

const EMPTY_BADGES: BadgeCounts = {
    friendRequests: 0,
    unreadDirectMessages: 0,
    unreadMatchMessages: 0,
    matchesWithUnreadChat: 0,
    matchesToSchedule: 0,
    resultsToConfirm: 0,
    teamJoinRequests: 0,
    hubJoinRequests: 0,
    adminHelpRequests: 0,
    pendingRegistrations: 0,
    pendingResultApprovals: 0,
    socialTotal: 0,
    matchesTotal: 0,
    organizerTotal: 0,
    hubManageTotal: 0,
};

const EMPTY_APPROVALS: ApprovalsBreakdown = { hubs: [], tournaments: [] };

const BADGES_QUERY_KEY = ['me-badges'] as const;
// How stale a match list may get while a busy chat keeps changing its unread counts.
const MATCHES_REFRESH_WINDOW_MS = 1_000;
const APPROVALS_QUERY_KEY = ['me-approvals'] as const;

interface BadgesContextType {
    badges: BadgeCounts;
    /** Force an immediate re-fetch (e.g. right after accepting a request). */
    refresh: () => void;
    /** Re-fetch the counts only — what a chat read changes. The approvals breakdown stays. */
    refreshCounts: () => void;
    /** Refetch the viewer's match lists once the current window closes (see lib/coalesce): badge
     *  pushes and chat reads in the same second share one request. */
    scheduleMatchesRefresh: () => void;
    /** Total pending approvals on a specific hub (0 if none) — drives the hub-card dot. */
    hubApprovals: (hubId: string) => number;
    /** Full per-hub breakdown (count + joinRequests) — lets the hub split its tab dots. */
    hubApprovalDetail: (hubId: string) => HubApprovalCount | undefined;
    /** Pending approvals on a specific tournament — drives the tournament / Requests-tab dot. */
    tournamentApprovals: (tournamentId: string) => TournamentApprovalCount | undefined;
    /** Every tournament with pending approvals in a hub — lets a hub bucket them by status
     *  (Live / Upcoming / Past) to badge its filter tabs. */
    tournamentsForHub: (hubId: string) => TournamentApprovalCount[];
}

const BadgesContext = createContext<BadgesContextType | undefined>(undefined);

async function fetchBadges(): Promise<BadgeCounts> {
    const res = await authenticatedFetch(ENDPOINTS.GET_BADGES);
    if (!res.ok) throw new Error(i18n.t('common:app.loadBadgesFailed'));
    return (await res.json()) as BadgeCounts;
}

async function fetchApprovals(): Promise<ApprovalsBreakdown> {
    const res = await authenticatedFetch(ENDPOINTS.GET_BADGE_APPROVALS);
    if (!res.ok) throw new Error(i18n.t('common:app.loadApprovalsFailed'));
    return (await res.json()) as ApprovalsBreakdown;
}

export function BadgesProvider({ children }: { children: React.ReactNode }) {
    const { isAuthenticated, user } = useAuth();
    const queryClient = useQueryClient();

    const { data } = useQuery({
        queryKey: BADGES_QUERY_KEY,
        queryFn: fetchBadges,
        enabled: isAuthenticated,
        staleTime: 15_000,
        refetchOnWindowFocus: false,
    });

    // Per-hub / per-tournament breakdown that lets the aggregate Hubs-tab dot cascade down to the
    // specific hub card / tournament / Requests tab. Only relevant for users who manage a hub.
    const { data: approvalsData } = useQuery({
        queryKey: APPROVALS_QUERY_KEY,
        queryFn: fetchApprovals,
        enabled: isAuthenticated,
        staleTime: 15_000,
        refetchOnWindowFocus: false,
    });

    const refresh = useCallback(() => {
        queryClient.invalidateQueries({ queryKey: BADGES_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: APPROVALS_QUERY_KEY });
    }, [queryClient]);

    const refreshCounts = useCallback(() => {
        queryClient.invalidateQueries({ queryKey: BADGES_QUERY_KEY });
    }, [queryClient]);

    // One match-list refetch per second at most, for the badge pushes and the chat reads together.
    const matchesRefresh = useMemo(
        () => createCoalescer(() => {
            if (__DEV__) console.debug('[home-matches] badge or chat update');
            void queryClient.invalidateQueries(
                { queryKey: ['home-matches'], predicate: canRefreshHome }, { cancelRefetch: false },
            );
        }, MATCHES_REFRESH_WINDOW_MS),
        [queryClient],
    );
    useEffect(() => () => matchesRefresh.cancel(), [matchesRefresh]);
    const scheduleMatchesRefresh = matchesRefresh.schedule;

    // GUID lookups keyed lowercase so client-side ids match the server's casing.
    const approvals = approvalsData ?? EMPTY_APPROVALS;
    const hubApprovalMap = useMemo(() => {
        const m = new Map<string, HubApprovalCount>();
        for (const h of approvals.hubs) m.set(h.hubId.toLowerCase(), h);
        return m;
    }, [approvals]);
    const tournamentApprovalMap = useMemo(() => {
        const m = new Map<string, TournamentApprovalCount>();
        for (const t of approvals.tournaments) m.set(t.tournamentId.toLowerCase(), t);
        return m;
    }, [approvals]);
    const tournamentsByHubMap = useMemo(() => {
        const m = new Map<string, TournamentApprovalCount[]>();
        for (const t of approvals.tournaments) {
            const key = t.hubId.toLowerCase();
            (m.get(key) ?? m.set(key, []).get(key)!).push(t);
        }
        return m;
    }, [approvals]);

    const hubApprovals = useCallback(
        (hubId: string) => hubApprovalMap.get(hubId?.toLowerCase())?.count ?? 0,
        [hubApprovalMap],
    );
    const hubApprovalDetail = useCallback(
        (hubId: string) => hubApprovalMap.get(hubId?.toLowerCase()),
        [hubApprovalMap],
    );
    const tournamentApprovals = useCallback(
        (tournamentId: string) => tournamentApprovalMap.get(tournamentId?.toLowerCase()),
        [tournamentApprovalMap],
    );
    const tournamentsForHub = useCallback(
        (hubId: string) => tournamentsByHubMap.get(hubId?.toLowerCase()) ?? [],
        [tournamentsByHubMap],
    );

    // ─── Refetch when the app returns to the foreground ──────────────
    const appStateRef = useRef(AppState.currentState);
    useEffect(() => {
        if (!isAuthenticated) return;
        const sub = AppState.addEventListener('change', (next) => {
            if (appStateRef.current.match(/inactive|background/) && next === 'active') {
                refresh();
            }
            appStateRef.current = next;
        });
        return () => sub.remove();
    }, [isAuthenticated, refresh]);

    // ─── Live updates via the per-user SignalR hub ───────────────────
    // The server pushes a fresh BadgeCounts whenever an underlying count changes
    // (new DM / match message / friend request, or a read that clears one).
    useEffect(() => {
        if (!isAuthenticated || !user?.id) return;

        let active = true;
        const connection: HubConnection = new HubConnectionBuilder()
            .withUrl(ENDPOINTS.SIGNALR_USER_HUB, {
                accessTokenFactory: async () =>
                    (await SecureStore.getItemAsync('access_token').catch(() => null)) ?? '',
            })
            .withAutomaticReconnect({
                // The default policy gives up after 4 attempts (~42s), freezing every badge
                // until the app restarts whenever the API restarts or the network blips for
                // longer than that. Retry forever with exponential backoff capped at 30s.
                nextRetryDelayInMilliseconds: (ctx) => Math.min(30_000, 1_000 * Math.pow(2, ctx.previousRetryCount)),
            })
            .configureLogging(LogLevel.Warning)
            .build();

        connection.on('BadgesUpdated', (dto: BadgeCounts) => {
            if (!active || !dto) return;
            const previous = queryClient.getQueryData<BadgeCounts>(BADGES_QUERY_KEY);
            queryClient.setQueryData(BADGES_QUERY_KEY, dto);
            if (!previous || previous.unreadMatchMessages !== dto.unreadMatchMessages
                || previous.matchesWithUnreadChat !== dto.matchesWithUnreadChat
                || previous.matchesToSchedule !== dto.matchesToSchedule
                || previous.resultsToConfirm !== dto.resultsToConfirm) {
                matchesRefresh.schedule();
            }
            // Only refetch the per-entity approvals breakdown when a count that ACTUALLY drives
            // it changed. A pure DM/match-message push used to invalidate approvals every time,
            // costing an extra GET that returned identical data. Compare the fields that feed
            // ApprovalsBreakdown (hub joins + registrations + result approvals + admin help).
            const approvalRelevant =
                previous == null ||
                previous.hubJoinRequests !== dto.hubJoinRequests ||
                previous.pendingRegistrations !== dto.pendingRegistrations ||
                previous.pendingResultApprovals !== dto.pendingResultApprovals ||
                previous.pendingVerificationPhones !== dto.pendingVerificationPhones ||
                previous.adminHelpRequests !== dto.adminHelpRequests;
            if (approvalRelevant) {
                queryClient.invalidateQueries({ queryKey: APPROVALS_QUERY_KEY });
            }
        });

        // Inbox counters ride the same connection — it is the app's only per-user channel.
        connection.on('NotificationsUpdated', (next: NotificationSummary) => {
            if (!active || !next) return;
            // A mark-read / seen from this device is still waiting for its answer: this push may be
            // older than that answer, so it is held and reconciled when the write settles.
            if (!acceptHubSummary(next)) return;
            const previous = queryClient.getQueryData<NotificationSummary>(NOTIFICATION_SUMMARY_KEY);
            queryClient.setQueryData(NOTIFICATION_SUMMARY_KEY, next);
            // Counters that moved without this device moving them mean new rows, or rows read on
            // another device — either way the cached inbox pages are behind. A change this device
            // made was already applied optimistically, so it compares equal and costs no refetch.
            const changed =
                previous == null ||
                previous.unseen !== next.unseen ||
                previous.unreadActions !== next.unreadActions ||
                previous.unreadUpdates !== next.unreadUpdates;
            if (changed) {
                queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
            }
        });

        // Whenever the connection (re)establishes, pull a fresh snapshot so we
        // never miss a push that happened while we were offline.
        connection.onreconnected(() => {
            if (!active) return;
            refresh();
            queryClient.invalidateQueries({ queryKey: NOTIFICATION_SUMMARY_KEY });
            // The pages too, not just the counters: a notification that arrived during the outage
            // would otherwise be counted on the bell but missing from an inbox left open. Only a
            // mounted inbox refetches; cached tabs are just marked stale.
            queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
        });

        const initialConnection = startSignalRWithRetry(connection, {
            onConnected: () => { if (active) refresh(); },
            onError: (err) => console.warn('[Badges] user hub connect error:', err),
        });

        return () => {
            active = false;
            connection.off('BadgesUpdated');
            connection.off('NotificationsUpdated');
            void initialConnection.stop();
        };
    }, [isAuthenticated, user?.id, queryClient, refresh, matchesRefresh]);

    const value = useMemo<BadgesContextType>(
        () => ({
            badges: data ?? EMPTY_BADGES, refresh, refreshCounts, scheduleMatchesRefresh,
            hubApprovals, hubApprovalDetail, tournamentApprovals, tournamentsForHub,
        }),
        [data, refresh, refreshCounts, scheduleMatchesRefresh, hubApprovals, hubApprovalDetail, tournamentApprovals, tournamentsForHub],
    );

    return <BadgesContext.Provider value={value}>{children}</BadgesContext.Provider>;
}

export function useBadges(): BadgesContextType {
    const ctx = useContext(BadgesContext);
    if (ctx === undefined) {
        // Safe fallback so components don't crash if rendered outside the provider.
        return {
            badges: EMPTY_BADGES,
            refresh: () => { },
            refreshCounts: () => { },
            scheduleMatchesRefresh: () => { },
            hubApprovals: () => 0,
            hubApprovalDetail: () => undefined,
            tournamentApprovals: () => undefined,
            tournamentsForHub: () => [],
        };
    }
    return ctx;
}
