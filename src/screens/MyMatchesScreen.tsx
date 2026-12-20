import { useTranslation } from 'react-i18next';
import React, { useState, useCallback } from 'react';
import { View, FlatList, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatWorkspace } from '../lib/chatWorkspace';
import type { MatchCheckInState } from '../components/match/MatchCheckInPanel';
import { MatchScheduleCard, MatchScheduleFace } from '../components/match/MatchScheduleCard';
import { MatchCardSkeleton } from '../components/match/MatchCardSkeleton';
import { PageHeader } from '../components/layout/PageHeader';
import { useAuth } from '../context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { matchView } from '../lib/matchView';
import { invalidateMatchViews, invalidateTournamentData } from '../lib/queryPolicy';
import { HOME_MATCHES_KEY, useHomeMatches, type MatchOverviewDto } from '../lib/homeMatches';
import { PremiumTabs, type PremiumTabItem } from '../components/ui/PremiumTabs';
import { EmptyState, LoadFailedState } from '../components/ui/EmptyState';
import { RefreshFailedBanner } from '../components/ui/RefreshFailedBanner';
import { COLORS } from '../lib/theme';
import { parseUtcDate } from '../lib/utils';
import { dateLocale } from '../i18n';

const EMPTY_MATCHES: MatchOverviewDto[] = [];

const matchKey = (match: MatchOverviewDto) => match.id || match.matchId || '';

function cardProps(match: MatchOverviewDto) {
    return {
        matchId: matchKey(match),
        tournamentId: match.tournamentId || '',
        tournamentName: match.tournamentName,
        roundName: match.hubName,
        opponentName: match.opponentName,
        opponentAvatarUrl: match.opponentAvatarUrl,
        opponentNickname: match.opponentNickname,
        userNickname: match.userNickname,
        status: matchView(match.status, match.scheduledTime ? 'scheduled' : 'pending_availability'),
        scheduledTime: match.scheduledTime ? parseUtcDate(match.scheduledTime).toLocaleString(dateLocale()) : undefined,
        scheduledTimeIso: match.scheduledTime,
        deadline: match.roundDeadline ?? undefined,
        isRoundLocked: match.isRoundLocked,
        unreadMessages: match.unreadMessages,
        bestOf: match.bestOf,
        checkIn: match.checkIn,
    };
}

const MatchRow = React.memo(function MatchRow({ match, open, update }: {
    match: MatchOverviewDto;
    open: (match: MatchOverviewDto) => void;
    update: (id: string, state: MatchCheckInState) => void;
}) {
    useTranslation('match');
    return (
        <MatchScheduleFace {...cardProps(match)}
            onPress={() => open(match)} onCheckedIn={next => update(matchKey(match), next)} />
    );
});

export default function MyMatchesScreen() {
    const { t } = useTranslation('match');
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'scheduled'>('all');

    // The list Home shows, from the same query: "See all" opens on the cards Home already holds
    // and refetches underneath once they are older than 30s.
    const matchesQuery = useHomeMatches(user?.id);
    const matches = matchesQuery.data ?? EMPTY_MATCHES;

    // Invalidating the shared key refreshes Home's cards as well.
    const refreshMatches = useCallback(async (tournamentId?: string) => {
        await Promise.all([
            invalidateMatchViews(queryClient),
            // Retry is also a Pressable handler and may supply its native event.
            typeof tournamentId === 'string' && tournamentId ? invalidateTournamentData(queryClient, tournamentId) : undefined,
        ]);
    }, [queryClient]);

    // The spinner follows the pull only — a background refetch (a card's own update) must not
    // drop the list down by the control's height on iOS.
    const [isPulling, setIsPulling] = useState(false);
    const onRefresh = useCallback(async () => {
        setIsPulling(true);
        try {
            await queryClient.invalidateQueries({ queryKey: ['home-matches'] });
        } finally {
            setIsPulling(false);
        }
    }, [queryClient]);

    const filteredMatches = React.useMemo(() => matches.filter(m => {
        if (activeTab === 'all') return true;
        const status = matchView(m.status, m.scheduledTime ? 'scheduled' : 'pending_availability');
        return activeTab === 'pending' ? status === 'pending_availability'
            : status === 'ready_phase' || status === 'scheduled';
    }), [matches, activeTab]);

    // Drafts survive row recycling and switching between matches. A snapshot keeps an
    // already open result readable even if the server removes the row from Home.
    const workspaces = React.useMemo(() => new Map<string, ChatWorkspace>(), [user?.id]);
    const [selection, select] = useState<{
        owner?: string; match: MatchOverviewDto; workspace: ChatWorkspace;
    }>();
    const open = useCallback((match: MatchOverviewDto) => {
        const id = matchKey(match);
        const workspace = workspaces.get(id) ?? new ChatWorkspace();
        workspaces.set(id, workspace);
        select({ owner: user?.id, match, workspace });
    }, [user?.id, workspaces]);
    const selected = selection && selection.owner === user?.id
        ? matches.find(m => matchKey(m) === matchKey(selection.match)) ?? selection.match : undefined;
    const update = useCallback((id: string, next: MatchCheckInState) => {
        queryClient.setQueryData<MatchOverviewDto[]>(HOME_MATCHES_KEY(user?.id), rows =>
            rows?.map(m => matchKey(m) === id && m.checkIn ? { ...m, checkIn: { ...m.checkIn, ...next } } : m));
    }, [queryClient, user?.id]);
    const renderItem = useCallback(({ item }: { item: MatchOverviewDto }) => (
        <MatchRow match={item} open={open} update={update} />
    ), [open, update]);

    const pendingCount = matches.filter(m => matchView(m.status, m.scheduledTime ? 'scheduled' : 'pending_availability') === 'pending_availability').length;

    const tabs: PremiumTabItem[] = [
        { value: 'all', label: t('myMatches.tabAll'), icon: 'apps' },
        { value: 'pending', label: t('myMatches.tabPending'), icon: 'time', badge: pendingCount > 0 ? pendingCount : undefined },
        { value: 'scheduled', label: t('myMatches.tabScheduled'), icon: 'calendar' },
    ];

    return (
        <SafeAreaView className="flex-1 bg-background">
            <PageHeader
                title={t('myMatches.title')}
                showBack={true}
            />

            <View className="px-4 pb-3">
                <PremiumTabs
                    tabs={tabs}
                    activeTab={activeTab}
                    onTabChange={(value) => setActiveTab(value as typeof activeTab)}
                />
            </View>

            <FlatList
                className="flex-1"
                data={filteredMatches}
                keyExtractor={matchKey}
                renderItem={renderItem}
                initialNumToRender={6}
                maxToRenderPerBatch={6}
                windowSize={5}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={isPulling} onRefresh={onRefresh} tintColor={COLORS.primary} />}
                contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }}
                ListHeaderComponent={matchesQuery.isError && matches.length > 0
                    ? <RefreshFailedBanner onRetry={refreshMatches} retrying={matchesQuery.isFetching} /> : null}
                ListEmptyComponent={matchesQuery.isPending ? (
                    <View className="gap-3">
                        <MatchCardSkeleton />
                        <MatchCardSkeleton />
                        <MatchCardSkeleton />
                    </View>
                ) : matchesQuery.isError && matches.length === 0 ? (
                    <LoadFailedState onRetry={refreshMatches} retrying={matchesQuery.isFetching} />
                ) : (
                    <EmptyState
                        icon="game-controller-outline"
                        title={t('myMatches.noneFound')}
                        description={t('myMatches.noneFoundHint')}
                    />
                )}
            />
            {selected && (
                <MatchScheduleCard
                    key={matchKey(selected)}
                    {...cardProps(selected)}
                    sheetRequest={selection}
                    onCheckInChange={next => update(matchKey(selected), next)}
                    onMatchUpdate={refreshMatches}
                />
            )}
        </SafeAreaView>
    );
}
