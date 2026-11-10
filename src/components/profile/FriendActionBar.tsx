import { useTranslation } from 'react-i18next';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../../types/navigation';
import { authenticatedFetch, ENDPOINTS, getErrorMessage } from '../../lib/api';
import { fetchFriendRelation } from '../../lib/friendRelation';
import { useAuth } from '../../context/AuthContext';
import { useBadges } from '../../context/BadgesContext';
import { useRequestGate } from '../../hooks/useRequestGate';
import { LoadFailedState } from '../ui/EmptyState';
import { FriendRelationStatus, FriendRelationStatusInfo } from '../../types/social';
import { ConfirmationModal } from '../modals/ConfirmationModal';
import { ActionSheetModal, type ActionSheetAction } from '../modals/ActionSheetModal';
import { PressableScale } from '../ui/PressableScale';
import { PlayerAvatar } from '../ui/PlayerAvatar';

type Nav = StackNavigationProp<RootStackParamList>;

interface Props {
    otherUserId: string;
    otherUsername?: string;
    otherAvatarUrl?: string;
}

type Confirm = {
    title: string;
    message: string;
    confirmText: string;
    action: () => Promise<void>;
} | null;

export function FriendActionBar({ otherUserId, otherUsername, otherAvatarUrl }: Props) {
    const { t } = useTranslation('profile');
    const navigation = useNavigation<Nav>();
    const { user } = useAuth();
    const { badges, refresh: refreshBadges } = useBadges();
    const queryClient = useQueryClient();
    const focused = useIsFocused();
    const requests = useRequestGate(`${user?.id}:${otherUserId}`);
    const [status, setStatus] = useState<FriendRelationStatusInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [confirm, setConfirm] = useState<Confirm>(null);
    const [sheetOpen, setSheetOpen] = useState(false);

    const targetName = otherUsername || t('friend.thisUser');

    const fetchStatus = useCallback(async (quiet = false) => {
        const isCurrent = requests.begin('status');
        if (!quiet) setLoading(true);
        try {
            const relation = await fetchFriendRelation(otherUserId);
            if (!isCurrent()) return null;
            setStatus(relation);
            setLoadFailed(false);
            return relation;
        } catch {
            if (!isCurrent()) return null;
            setStatus(null);
            setLoadFailed(true);
            return null;
        } finally {
            if (isCurrent()) setLoading(false);
        }
    }, [otherUserId, requests]);

    useFocusEffect(useCallback(() => {
        void fetchStatus();
        const subscription = AppState.addEventListener('change', next => {
            if (next === 'active' && !busyRef.current) void fetchStatus();
        });
        // Acceptance/cancellation on the other device does not always move our incoming count.
        const timer = setInterval(() => {
            if (AppState.currentState === 'active' && !busyRef.current) void fetchStatus(true);
        }, 30_000);
        // A mutation may finish while this profile is covered; it still needs to refresh its
        // status. useRequestGate invalidates callbacks when the profile unmounts or changes.
        return () => { subscription.remove(); clearInterval(timer); };
    }, [fetchStatus, requests]));

    const seenRequests = useRef(badges.friendRequests);
    useEffect(() => {
        if (seenRequests.current === badges.friendRequests) return;
        seenRequests.current = badges.friendRequests;
        if (focused && !busyRef.current) void fetchStatus();
    }, [badges.friendRequests, focused, fetchStatus]);

    const run = async (fn: () => Promise<Response | undefined>) => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        setActionError(null);
        const isCurrent = requests.begin('mutation');
        try {
            const response = await fn();
            if (!response) return;
            if (!response.ok) throw new Error(getErrorMessage(await response.text().catch(() => '')));
            for (const key of ['friends', 'friend-requests', 'direct-chats']) {
                void queryClient.invalidateQueries({ queryKey: [key, user?.id] });
            }
            refreshBadges();
            if (isCurrent()) await fetchStatus();
        } catch (error) {
            if (isCurrent()) {
                await fetchStatus();
                if (isCurrent()) setActionError(getErrorMessage(error));
            }
        } finally {
            busyRef.current = false;
            setBusy(false);
        }
    };

    const sendRequest = () => run(async () => {
        // The other player may have sent a request since this button was painted. Show that
        // request for an explicit decision instead of sending another one or silently accepting.
        const latest = await fetchStatus(true);
        if (!latest || latest.status !== FriendRelationStatus.None) return;
        return authenticatedFetch(ENDPOINTS.SEND_FRIEND_REQUEST, {
            method: 'POST',
            body: JSON.stringify({ userId: otherUserId }),
        });
    });

    const cancelRequest = () => run(async () => {
        if (!status?.requestId) return;
        return authenticatedFetch(ENDPOINTS.CANCEL_FRIEND_REQUEST(status.requestId), { method: 'POST' });
    });

    const acceptRequest = () => run(async () => {
        if (!status?.requestId) return;
        return authenticatedFetch(ENDPOINTS.ACCEPT_FRIEND_REQUEST(status.requestId), { method: 'POST' });
    });

    const rejectRequest = () => run(async () => {
        if (!status?.requestId) return;
        return authenticatedFetch(ENDPOINTS.REJECT_FRIEND_REQUEST(status.requestId), { method: 'POST' });
    });

    const unfriend = () => run(async () => {
        return authenticatedFetch(ENDPOINTS.UNFRIEND(otherUserId), { method: 'DELETE' });
    });

    const block = () => run(async () => {
        return authenticatedFetch(ENDPOINTS.BLOCK_USER, {
            method: 'POST',
            body: JSON.stringify({ userId: otherUserId }),
        });
    });

    const unblock = () => run(async () => {
        return authenticatedFetch(ENDPOINTS.UNBLOCK_USER(otherUserId), { method: 'DELETE' });
    });

    const openChat = () => navigation.navigate('DirectChat', {
        otherUserId,
        header: otherUsername ? { otherUserId, otherUsername } : undefined,
    });

    const confirmRemoveFriend = () => setConfirm({
        title: t('friend.removeTitle'),
        message: t('friend.removeMessage', { name: targetName }),
        confirmText: t('friend.remove'),
        action: unfriend,
    });

    const confirmBlock = () => setConfirm({
        title: t('friend.blockTitle', { name: targetName }),
        message: t('friend.blockMessage', { name: targetName }),
        confirmText: t('friend.block'),
        action: block,
    });

    if (loading) {
        return (
            <View className="px-5 mt-3">
                <View className="bg-card rounded-2xl h-12 items-center justify-center border border-white/[0.04]">
                    <ActivityIndicator size="small" color="#10B981" />
                </View>
            </View>
        );
    }

    if (loadFailed) {
        return <View className="px-5 mt-3"><LoadFailedState variant="plain" onRetry={() => fetchStatus()} /></View>;
    }

    if (!status || status.otherUserId.toLowerCase() !== otherUserId.toLowerCase() || status.status === FriendRelationStatus.Self) {
        return null;
    }

    const s = status.status;
    const canBlock =
        s === FriendRelationStatus.None ||
        s === FriendRelationStatus.OutgoingRequest ||
        s === FriendRelationStatus.IncomingRequest ||
        s === FriendRelationStatus.Friends;

    // Rare/destructive actions live in the bottom sheet, not on the profile
    // surface — the row keeps one primary action plus a quiet entry point.
    const sheetActions: ActionSheetAction[] = [];
    if (s === FriendRelationStatus.Friends) {
        sheetActions.push({
            label: t('friend.removeFriend'),
            icon: 'person-remove-outline',
            destructive: true,
            onPress: confirmRemoveFriend,
        });
    }
    if (canBlock) {
        sheetActions.push({
            label: t('friend.blockUser'),
            icon: 'ban-outline',
            destructive: true,
            onPress: confirmBlock,
        });
    }

    const sheetSubtitle =
        s === FriendRelationStatus.Friends ? t('friend.youAreFriends') :
            s === FriendRelationStatus.OutgoingRequest ? t('friend.requestSent') :
                s === FriendRelationStatus.IncomingRequest ? t('friend.sentYouRequest') :
                    t('friend.notFriendsYet');

    return (
        <>
            <View className="px-5 mt-3">
                {s === FriendRelationStatus.IncomingRequest && (
                    <Text className="text-emerald-300 text-xs font-bold mb-2">{t('friend.sentYouRequest')}</Text>
                )}
                {s === FriendRelationStatus.OutgoingRequest && (
                    <Text className="text-slate-400 text-xs font-bold mb-2">{t('friend.requestSent')}</Text>
                )}
                <View className="flex-row" style={{ gap: 8 }}>
                    {/* ── Primary action ─────────────────────────────── */}
                    {s === FriendRelationStatus.None && (
                        <ActionButton icon="person-add" label={t('friend.addFriend')} onPress={sendRequest} variant="primary" busy={busy} />
                    )}
                    {s === FriendRelationStatus.OutgoingRequest && (
                        <ActionButton icon="close" label={t('friend.cancelRequest')} onPress={cancelRequest} variant="secondary" busy={busy} />
                    )}
                    {s === FriendRelationStatus.IncomingRequest && (
                        <ActionButton icon="checkmark" label={t('friend.acceptRequest')} onPress={acceptRequest} variant="primary" busy={busy} />
                    )}
                    {s === FriendRelationStatus.Friends && (
                        <ActionButton icon="chatbubble-ellipses" label={t('friend.message')} onPress={openChat} variant="primary" busy={busy} />
                    )}
                    {s === FriendRelationStatus.BlockedByMe && (
                        <ActionButton icon="lock-open" label={t('friend.unblock')} onPress={unblock} variant="secondary" busy={busy} />
                    )}
                    {s === FriendRelationStatus.BlockedByOther && (
                        <View className="flex-1 bg-white/[0.03] border border-white/[0.04] rounded-2xl h-12 items-center justify-center">
                            <Text className="text-slate-500 text-xs font-bold">{t('friend.notAvailable')}</Text>
                        </View>
                    )}

                    {/* ── Secondary actions ──────────────────────────── */}
                    {s === FriendRelationStatus.IncomingRequest && (
                        <ActionButton icon="close" onPress={rejectRequest} label={t('friend.declineRequest')} variant="secondary" busy={busy} />
                    )}
                    {s === FriendRelationStatus.Friends && (
                        <PressableScale
                            onPress={() => setSheetOpen(true)}
                            disabled={busy}
                            accessibilityRole="button"
                            accessibilityLabel={t('friend.manageFriendship')}
                            className="h-12 px-3.5 rounded-2xl flex-row items-center justify-center bg-emerald-500/10 border border-emerald-500/25 gap-1.5"
                        >
                            <Ionicons name="people" size={15} color="#34D399" />
                            <Text className="text-emerald-300 font-black text-xs">{t('friend.friends')}</Text>
                            <Ionicons name="chevron-down" size={12} color="#34D399" />
                        </PressableScale>
                    )}
                    {canBlock && s !== FriendRelationStatus.Friends && (
                        <IconButton icon="ellipsis-horizontal" onPress={() => setSheetOpen(true)} label={t('friend.moreOptions')} busy={busy} />
                    )}
                </View>
                {actionError && <Text className="text-red-400 text-xs mt-2">{actionError}</Text>}
            </View>

            <ActionSheetModal
                visible={sheetOpen}
                onClose={() => setSheetOpen(false)}
                title={targetName}
                subtitle={sheetSubtitle}
                header={<PlayerAvatar src={otherAvatarUrl} name={targetName} size="md" />}
                actions={sheetActions}
            />

            <ConfirmationModal
                visible={!!confirm}
                onClose={() => setConfirm(null)}
                onConfirm={async () => {
                    const c = confirm;
                    setConfirm(null);
                    if (c) await c.action();
                }}
                title={confirm?.title ?? ''}
                message={confirm?.message ?? ''}
                confirmText={confirm?.confirmText}
                isDestructive
                isLoading={busy}
            />
        </>
    );
}

function ActionButton({
    icon, label, onPress, variant, busy,
}: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
    variant: 'primary' | 'secondary';
    busy: boolean;
}) {
    return (
        <PressableScale
            onPress={onPress}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={label}
            // Sizing stays on the animated wrapper — flex-1 on the inner Pressable
            // collapses it to its padding (see Button.tsx).
            containerStyle={{ flex: 1 }}
            className={`flex-row items-center justify-center h-12 rounded-2xl gap-1.5 ${
                variant === 'primary' ? 'bg-emerald-500' : 'bg-white/5 border border-white/10'
            } ${busy ? 'opacity-60' : ''}`}
        >
            {busy ? (
                <ActivityIndicator size="small" color={variant === 'primary' ? '#0F172A' : '#fff'} />
            ) : (
                <>
                    <Ionicons name={icon} size={16} color={variant === 'primary' ? '#0F172A' : '#FAFAFA'} />
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} className={`shrink font-black text-xs ${variant === 'primary' ? 'text-slate-900' : 'text-white'}`}>
                        {label}
                    </Text>
                </>
            )}
        </PressableScale>
    );
}

function IconButton({
    icon, onPress, label, busy,
}: {
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
    label: string;
    busy: boolean;
}) {
    return (
        <PressableScale
            onPress={onPress}
            disabled={busy}
            accessibilityLabel={label}
            accessibilityRole="button"
            className={`w-12 h-12 rounded-2xl items-center justify-center bg-white/5 border border-white/10 ${busy ? 'opacity-60' : ''}`}
        >
            <Ionicons name={icon} size={18} color="#FAFAFA" />
        </PressableScale>
    );
}
