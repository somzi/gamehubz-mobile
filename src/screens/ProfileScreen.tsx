import { useProfileLists } from '../hooks/useProfileLists';
import { getTournamentStatus } from '../lib/tournamentStatus';
import { useTranslation } from 'react-i18next';
import React, { useState, useCallback, useRef } from 'react';
import { View, Text, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MatchHistoryCard } from '../components/cards/MatchHistoryCard';
import { ProfileHeaderCard } from '../components/profile/ProfileHeaderCard';
import { ProfileStatsTab } from '../components/profile/ProfileStatsTab';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useNavigation, useFocusEffect, useIsFocused } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { authenticatedFetch, ENDPOINTS } from '../lib/api';
import { useQuery } from '@tanstack/react-query';
import { normalizePlayerMatches } from '../lib/profileQueries';
import { SocialType } from '../types/auth';
import { parseUtcDate, formatDateSafe, getCurrencySymbol } from '../lib/utils';
import { getRegionName } from '../lib/countries';
import { getSocialUrl, withDiscordProfileLink } from '../lib/social';
import { SharePlayerCardModal } from '../components/modals/SharePlayerCardModal';
import { TournamentCard } from '../components/cards/TournamentCard';
import { PremiumTabs, type PremiumTabItem } from '../components/ui/PremiumTabs';
import { EmptyState, LoadFailedState } from '../components/ui/EmptyState';
import { COLORS } from '../lib/theme';


// Module scope: keys, not text — labels are resolved per render in the component.
const TAB_DEFS = [
    { labelKey: 'tabStats', value: 'stats', icon: 'stats-chart' },
    { labelKey: 'tabTournaments', value: 'tournaments', icon: 'trophy-outline' },
    { labelKey: 'tabMatches', value: 'matches', icon: 'game-controller-outline' },
];

export default function ProfileScreen() {
    const { t } = useTranslation('profile');
    const { t: tCommon } = useTranslation('common');
    const tabs: PremiumTabItem[] = TAB_DEFS.map(d => ({ ...d, label: t(d.labelKey) })) as PremiumTabItem[];
    const { user, refreshUser } = useAuth();
    const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
    const [activeTab, setActiveTab] = useState('stats');
    const focused = useIsFocused();
    const {
        userTournaments, tournamentsError, hasMoreTournaments, isLoadingMoreTournaments, loadMoreTournaments,
        userMatches, matchesError, hasMoreMatches, isLoadingMoreMatches, loadMoreMatches,
    } = useProfileLists(user?.id, activeTab, focused);

    const stats = useQuery({
        queryKey: ['player-stats', user?.id],
        enabled: focused && !!user?.id,
        staleTime: 30_000,
        queryFn: async () => {
            const res = await authenticatedFetch(ENDPOINTS.GET_PLAYER_STATS(user!.id));
            if (!res.ok) throw new Error(t('refreshStatsFailed'));
            const data = await res.json();
            return normalizePlayerMatches(data.result ?? data);
        },
    });
    const playerMatches = stats.data ?? null;
    const refreshedAt = useRef(0);
    useFocusEffect(useCallback(() => {
        if (!user?.id || Date.now() - refreshedAt.current < 30_000) return;
        refreshedAt.current = Date.now();
        void refreshUser();
    }, [user?.id, refreshUser]));
    const [shareCardVisible, setShareCardVisible] = useState(false);

    // Stable so the memoized TournamentCard doesn't invalidate on every parent
    // re-render (tab-flip, badge tick, pagination). Note: the map below still
    // creates a fresh `() => openTournament(row.id)` per row, so memo bails on
    // that lambda alone — collapsing that fully would require either changing
    // TournamentCard's onClick signature to accept an id or lifting each row
    // into its own memoized child, both of which are out of scope here.
    const openTournament = useCallback(
        (id: string) => navigation.navigate('TournamentDetails', { id }),
        [navigation],
    );

    const displayData = {
        username: user?.username || t('guest'),
        totalMatches: playerMatches?.stats?.totalMatches || 0,
        winPercentage: playerMatches?.stats?.winRate || 0,
        wins: playerMatches?.stats?.wins || 0,
        losses: playerMatches?.stats?.losses || 0,
        draws: playerMatches?.stats?.draws || 0,
        tournamentsWon: playerMatches?.stats?.tournamentsWon || 0,
        socials: user?.userSocials || []
    };

    const mapSocialsToLinks = (socials: any[]) => {
        return socials.flatMap(s => {
            const type = s.socialType !== undefined ? s.socialType : s.type;
            let platform: any = null;

            switch (type) {
                case SocialType.Instagram: platform = 'instagram'; break;
                case SocialType.X: platform = 'twitter'; break;
                case SocialType.Facebook: platform = 'facebook'; break;
                case SocialType.TikTok: platform = 'tiktok'; break;
                case SocialType.YouTube: platform = 'youtube'; break;
                case SocialType.Discord: platform = 'discord'; break;
                case SocialType.Telegram: platform = 'telegram'; break;
                case SocialType.Twitch: platform = 'twitch'; break;
                case SocialType.Kick: platform = 'kick'; break;
            }

            if (!platform) return [];
            const url = s.url && s.url !== '#' ? s.url : getSocialUrl(platform, s.username);
            return [{ platform, username: s.username, url }];
        });
    };

    const handleScroll = (event: any) => {
        const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
        const paddingToBottom = 50;
        if (layoutMeasurement.height + contentOffset.y >= contentSize.height - paddingToBottom) {
            if (activeTab === 'tournaments' && hasMoreTournaments && !isLoadingMoreTournaments && !tournamentsError) {
                loadMoreTournaments();
            } else if (activeTab === 'matches' && hasMoreMatches && !isLoadingMoreMatches && !matchesError) {
                loadMoreMatches();
            }
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-background" edges={['top']}>
            {/* Top Bar */}
            <View className="flex-row justify-between items-center px-6 py-2">
                <Text className="text-lg font-black text-white tracking-tight">{t('common:nav.profile')}</Text>
                <View className="flex-row items-center gap-2">
                    <Pressable
                        onPress={() => { if (user?.id) setShareCardVisible(true); }}
                        className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white/5 border border-white/10 active:opacity-60"
                        accessibilityLabel={t('shareProfile')}
                    >
                        <Ionicons name="share-outline" size={20} color="#FAFAFA" />
                    </Pressable>
                    <Pressable
                        onPress={() => navigation.navigate('Settings')}
                        className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white/5 border border-white/10"
                    >
                        <Ionicons name="settings-outline" size={20} color="#FAFAFA" />
                    </Pressable>
                </View>
            </View>

            <ScrollView
                className="flex-1"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 24 }}
                onScroll={handleScroll}
                scrollEventThrottle={16}
            >
                {/* ─── Profile Card ─── */}
                <ProfileHeaderCard
                    className="mx-5 mt-3"
                    avatarUrl={user?.avatarUrl}
                    username={displayData.username}
                    nickname={user?.nickName}
                    countryFlag={user?.countryFlag}
                    countryName={user?.countryName}
                    region={user?.region}
                    socialLinks={withDiscordProfileLink(
                        mapSocialsToLinks(displayData.socials),
                        user?.discordUserId,
                        user?.discordUsername,
                    )}
                />

                {/* ─── Tabs ─── */}
                <View className="mt-2">
                    <View className="px-5 mb-3">
                        <PremiumTabs
                            tabs={tabs}
                            activeTab={activeTab}
                            onTabChange={setActiveTab}
                        />
                    </View>

                    <View className="px-5 pb-12">
                        {activeTab === 'stats' && <ProfileStatsTab playerMatches={playerMatches} />}

                        {activeTab === 'tournaments' && (
                            <View className="gap-3">
                                {userTournaments.length > 0 ? (
                                    <>
                                        {userTournaments.map((row) => (
                                            <TournamentCard
                                                key={row.id}
                                                name={row.name || row.title}
                                                status={getTournamentStatus(row.status ?? row.Status)}
                                                date={formatDateSafe(row.startDate, tCommon('app.notAvailableShort'))}
                                                dateIso={row.startDate}
                                                region={getRegionName(row.region ?? row.Region)}
                                                prizePool={`${getCurrencySymbol(row.prizeCurrency)}${row.prize}`}
                                                players={new Array(row.numberOfParticipants || 0).fill({})}
                                                onClick={() => openTournament(row.id)}
                                                hubName={row.hubName || row.HubName}
                                                hubAvatarUrl={row.hubAvatarUrl || row.HubAvatarUrl}
                                                isPrivate={!!(row.isPrivate ?? row.IsPrivate)}
                                                isInviteOnly={!!(row.isInviteOnly ?? row.IsInviteOnly)}
                                            />
                                        ))}
                                        {tournamentsError && <LoadFailedState onRetry={loadMoreTournaments} retrying={isLoadingMoreTournaments} />}
                                        {hasMoreTournaments && isLoadingMoreTournaments && (
                                            <View className="mt-4 py-4 items-center justify-center">
                                                <ActivityIndicator size="small" color="#10B981" />
                                            </View>
                                        )}
                                    </>
                                ) : tournamentsError ? (
                                    <LoadFailedState onRetry={loadMoreTournaments} />
                                ) : hasMoreTournaments || isLoadingMoreTournaments ? (
                                    // The first page is still on its way — not "no tournaments" yet.
                                    <View className="py-10 items-center justify-center">
                                        <ActivityIndicator size="small" color="#10B981" />
                                    </View>
                                ) : (
                                    <EmptyState icon="trophy-outline" color={COLORS.warning} title={t('noTournamentsFound')} />
                                )}
                            </View>
                        )}

                        {activeTab === 'matches' && (
                            <View className="gap-3">
                                {userMatches.length > 0 ? (
                                    <>
                                        {userMatches.map((match, idx) => (
                                            <MatchHistoryCard
                                                key={match.matchId ?? match.MatchId ?? idx}
                                                tournamentName={match.tournamentName || match.TournamentName || t('matchWord')}
                                                hubName={match.hubName || match.HubName || match.hub || match.Hub}
                                                userName={match.username || match.userName || match.Username || match.UserName || displayData.username}
                                                userAvatarUrl={match.userAvatarUrl || match.userAvatar || match.UserAvatarUrl || match.UserAvatar || user?.avatarUrl}
                                                opponentName={match.opponentName || match.OpponentName || t('opponent')}
                                                opponentAvatarUrl={match.opponentAvatarUrl || match.opponentAvatar || match.OpponentAvatarUrl || match.OpponentAvatar}
                                                result={(
                                                    (match.userScore ?? match.UserScore) !== null &&
                                                    (match.userScore ?? match.UserScore) !== undefined &&
                                                    (match.opponentScore ?? match.OpponentScore) !== null &&
                                                    (match.opponentScore ?? match.OpponentScore) !== undefined &&
                                                    (match.userScore ?? match.UserScore) === (match.opponentScore ?? match.OpponentScore)
                                                ) ? 'draw' : (match.isWin === true || match.IsWin === true ? 'win' : (match.isWin === false || match.IsWin === false ? 'loss' : 'draw'))}
                                                userScore={match.userScore ?? match.UserScore ?? undefined}
                                                opponentScore={match.opponentScore ?? match.OpponentScore ?? undefined}
                                                date={formatDateSafe(match.scheduledTime || match.ScheduledTime, tCommon('app.notAvailableShort'))}
                                            />
                                        ))}
                                        {matchesError && <LoadFailedState onRetry={loadMoreMatches} retrying={isLoadingMoreMatches} />}
                                        {hasMoreMatches && isLoadingMoreMatches && (
                                            <View className="mt-4 py-4 items-center justify-center">
                                                <ActivityIndicator size="small" color="#10B981" />
                                            </View>
                                        )}
                                    </>
                                ) : matchesError ? (
                                    <LoadFailedState onRetry={loadMoreMatches} />
                                ) : hasMoreMatches || isLoadingMoreMatches ? (
                                    <View className="py-10 items-center justify-center">
                                        <ActivityIndicator size="small" color="#10B981" />
                                    </View>
                                ) : (
                                    <EmptyState icon="game-controller-outline" color={COLORS.primary} title={t('noMatchHistory')} />
                                )}
                            </View>
                        )}
                    </View>
                </View>
            </ScrollView>

            {user?.id && (
                <SharePlayerCardModal
                    visible={shareCardVisible}
                    onClose={() => setShareCardVisible(false)}
                    playerId={user.id}
                    name={user.nickName || user.username || tCommon('player')}
                    avatarUrl={user.avatarUrl}
                    stats={{
                        matches: displayData.totalMatches,
                        winRate: displayData.winPercentage,
                        wins: displayData.wins,
                        draws: displayData.draws,
                        losses: displayData.losses,
                        trophies: displayData.tournamentsWon,
                    }}
                />
            )}
        </SafeAreaView>
    );
}
