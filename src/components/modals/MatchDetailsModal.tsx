import { VerificationTarget } from '../../lib/resultVerification';
import { buildVerificationSlots, nextVerificationTarget, verificationBlocksReport } from '../../lib/verificationGames';
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, Modal, ScrollView, TextInput, ActivityIndicator, Alert } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import type { AvailabilityDraft } from '../match/HourlyAvailabilityPicker';
import { HourlyAvailabilityPicker } from '../match/HourlyAvailabilityPicker';
import { MatchTimingStrip } from '../match/MatchTimingStrip';
import { hapticError, hapticSuccess } from '../../lib/haptics';
import { MatchCheckInPanel, type MatchCheckInState } from '../match/MatchCheckInPanel';
import { PlayerIdentity, hasNickname } from '../match/PlayerIdentity';
import { EvidenceSection } from '../match/EvidenceSection';
import { EvidenceThumb } from '../match/EvidenceThumb';
import { EvidencePreviewModal } from '../match/EvidencePreviewModal';
import { PendingEvidenceStrip } from '../match/PendingEvidenceStrip';
import { MatchChatPanel } from '../match/MatchChatPanel';
import { useMatchChatMute } from '../../hooks/useMatchChatMute';
import type { StreamDraft } from '../match/MatchStreamPanel';
import { MatchStreamPanel } from '../match/MatchStreamPanel';
import { MatchInsightsPanel, type MatchInsightPlayer } from '../match/MatchInsightsPanel';
import { AdminHelpSection } from '../match/AdminHelpSection';
import { AdminAvailabilityPanel, type AdminAvailability } from '../match/AdminAvailabilityPanel';
import { ResultVerificationCard } from '../match/ResultVerificationCard';
import { VerifyResultSheet } from '../match/VerifyResultSheet';
import { useResultVerification } from '../../hooks/useResultVerification';
import { ConfirmationModal } from './ConfirmationModal';
import { MatchStream, MatchStreamStatus } from '../../types/stream';
import { Button } from '../ui/Button';
import { PlayerAvatar } from '../ui/PlayerAvatar';
import { authenticatedFetch, ENDPOINTS, API_BASE_URL } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { MAX_FILE_SIZE, formatFileSize } from '../../lib/image';
import {
    EvidenceItem,
    PreparedEvidence,
    normalizeEvidenceItems,
    pickEvidenceAssets,
    prepareEvidenceForUpload,
    isImageWithinLimit,
    MAX_VIDEO_DURATION_SECONDS,
} from '../../lib/evidence';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../../types/navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { cn, parseUtcDate, formatDateTimeShort } from '../../lib/utils';
import { MatchStage } from '../../types/tournament';
import type { SeriesScoreDraft } from '../match/SeriesScoreEntry';
import { ChatWorkspace } from '../../lib/chatWorkspace';
import { appendMatchTabs, matchPresentation, resultVerificationPresentation } from '../../lib/matchPresentation';
import { SeriesScoreEntry } from '../match/SeriesScoreEntry';
import { SeriesBreakdown } from '../match/SeriesBreakdown';
import { ResultBoard } from '../match/ResultBoard';
import { COLORS } from '../../lib/theme';
import { scrollRowIntoView } from '../../lib/scrollIntoView';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import {
    SeriesFormat,
    SeriesGame,
    SeriesOutcome,
    bestOfForSeries,
    normalizeBestOf,
    normalizeCondition,
    seriesGamesFrom,
} from '../../lib/series';
import { dateLocale } from '../../i18n';
import { useModalHandoff, useModalPresence } from '../../lib/modalHandoff';
import { useRequestGate } from '../../hooks/useRequestGate';
import { useLiveMatchRefresh } from '../../hooks/useLiveMatchRefresh';
import { matchView } from '../../lib/matchView';

export type MatchStatus = 'pending_availability' | 'scheduled' | 'ready_phase' | 'completed';

export type MatchModalTab = 'match' | 'insights' | 'chat' | 'stream' | 'schedule';

export interface MatchResultDetailDto {
    /** Backend MatchStatus (1 Pending / 2 Scheduled / 3 Live / 4 Completed / 5 NoShow).
     *  Optional — older backends don't send it; used to detect a settled match (Completed or
     *  NoShow) when the modal was opened from a deep link with no bracket context. */
    status?: number;
    tournamentStatus?: number;
    /** Collapsed display name (nickname when set, username otherwise) — what older backends send. */
    homeUser: string;
    homeUserId: string;
    awayUser: string;
    awayUserId: string;
    /** Username and in-game nickname kept apart so both can be shown and told apart.
     *  Absent on older backends — the render falls back to homeUser/awayUser. */
    homeUsername?: string;
    awayUsername?: string;
    homeNickname?: string | null;
    awayNickname?: string | null;
    homeUserScore: number;
    awayUserScore: number;
    evidences: string[];
    /** Typed evidence. Absent on an older API, in which case `evidences` is read as images. */
    evidenceItems?: EvidenceItem[];
    /** The match had evidence and the server has since removed it (retention). */
    evidenceExpired?: boolean;
    hubOwnerId?: string;
    scheduledTime?: string;
    homeUserAvatarUrl?: string;
    HomeUserAvatarUrl?: string;
    awayUserAvatarUrl?: string;
    AwayUserAvatarUrl?: string;
    /** Flag emoji + country name per side, resolved server-side from the catalog. Absent for a
     *  player who never set a country — there is no region fallback, see homeIdentity. */
    homeUserCountryFlag?: string | null;
    homeUserCountryName?: string | null;
    awayUserCountryFlag?: string | null;
    awayUserCountryName?: string | null;
    requireResultApproval?: boolean;
    proposedHomeScore?: number | null;
    proposedAwayScore?: number | null;
    proposedByUserId?: string | null;
    adminHelpRequested?: boolean;
    adminHelpRequestedByUserId?: string | null;
    /** Series format for this match, already resolved server-side against the tournament default. */
    bestOf?: number;
    tiebreakBestOf?: number | null;
    seriesWinCondition?: number | string | null;
    /** Games played, main series first then any tiebreak replay. */
    games?: SeriesGame[] | null;
    proposedGames?: SeriesGame[] | null;
    /** True only for solo knockout, where a level series is replayed rather than standing as a draw. */
    allowsTieBreak?: boolean;
    /** Ready check: the tournament setting, plus this match's state. The two computed moments
     *  are server-side arithmetic (they are null unless this match actually runs a check). */
    requireMatchCheckIn?: boolean;
    checkInGraceMinutes?: number | null;
    homeCheckedInOn?: string | null;
    awayCheckedInOn?: string | null;
    checkInOpensAt?: string | null;
    checkInDeadline?: string | null;
    /** Tournament setting: a participant verifies the result before reporting it. The records
     *  themselves come from the verification panel, fetched only while this is on. */
    requireResultVerification?: boolean;
    /** This match already carries verification records — kept visible after the setting goes off. */
    hasResultVerifications?: boolean;
    /** Tournament setting: a player's chat stays shut until their side has set availability. Whether
     *  that applies to the viewer is the chat panel's question to the server. */
    requireAvailabilityForChat?: boolean;
    /** True when this match is one game of a team tie (resolved out of the parent team-match DTO).
     *  Drives the team-aware double-walkover copy — a voided game only counts for neither team;
     *  the tie itself is voided only if NO game ends up played. */
    isTeamSub?: boolean;
}

/** Whether one side of a fixture submitted availability, for the Schedule tab's alert dot. */
const sideAnswered = (side?: { slots?: string[] | null; hasSubmitted?: boolean }) =>
    side?.hasSubmitted ?? (side?.slots?.length ?? 0) > 0;

interface MatchDetailsModalProps {
    visible: boolean;
    onClose: () => void;
    matchId: string;
    tournamentId: string;
    tournamentName: string;
    roundName: string;
    opponentName: string;
    status: MatchStatus;
    deadline?: string;
    scheduledTime?: string;
    opponentAvailability?: string[];
    myAvailability?: string[];
    // Optional `freshStructure` argument carries the refreshed bracket the backend now returns
    // inline with matchResult mutations so the parent can update its bracket state without a
    // follow-up GET_TOURNAMENT_STRUCTURE_V3 round-trip. Ignored by legacy call sites.
    onMatchUpdate?: (freshStructure?: any) => void;
    home?: { userId: string; username: string; score: number | null };
    away?: { userId: string; username: string; score: number | null };
    evidences?: string[];
    hubOwnerId?: string;
    canManage?: boolean;
    isRoundLocked?: boolean;
    canRevert?: boolean;
    requireResultApproval?: boolean;
    /** MatchStage of this match (mirrors backend enum). Drives the elimination-only Double Walkover action. */
    stage?: number;
    /** Downstream links — a Double Walkover needs somewhere to advance the surviving opponent into. */
    nextMatchId?: string | null;
    nextMatchLoserBracketId?: string | null;
    /** Backend tournament status (4 = Completed). When completed, the chat tab is hidden for everyone. */
    tournamentStatus?: number;
    /**
     * Which tab to show first when the modal opens. Defaults to "match".
     * The TournamentDetailsScreen passes "chat" when an admin enters from the
     * help-requests inbox so the conversation is one tap away, and the tab the
     * modal was left on when it reopens after a player's profile.
     */
    defaultTab?: MatchModalTab;
    onTabChange?: (tab: MatchModalTab) => void;
    /**
     * Takes a player tap over (open that profile) so the host can bring this modal back, on the
     * same tab, when the viewer returns. Without it the modal closes and pushes the profile
     * itself, and coming back lands on the bare screen.
     */
    onOpenProfile?: (userId: string, fromTab: MatchModalTab) => void;
    /** iOS: the modal has finished animating out — what a host's hand-off (a profile, the team
     *  overview) waits for. See lib/modalHandoff. */
    onDismiss?: () => void;
    /** Opened with nothing but the match id (a push): show one loading state until the match and
     *  the tournament around it are in, rather than tabs and forms drawn from guesses and redrawn. */
    holdUntilReady?: boolean;
    /** The host's tournament (permissions, status) is loaded. Read only while holding. */
    contextReady?: boolean;
}

export function MatchDetailsModal({
    visible,
    onClose,
    matchId,
    tournamentId,
    tournamentName,
    roundName,
    opponentName,
    status,
    deadline = 'TBD',
    scheduledTime,
    opponentAvailability = [],
    myAvailability = [],
    onMatchUpdate,
    home,
    away,
    evidences,
    hubOwnerId,
    canManage = false,
    isRoundLocked = false,
    canRevert = false,
    requireResultApproval = false,
    stage,
    nextMatchId,
    nextMatchLoserBracketId,
    tournamentStatus,
    defaultTab = 'match',
    onTabChange,
    onOpenProfile,
    onDismiss,
    holdUntilReady = false,
    contextReady = true,
}: MatchDetailsModalProps) {
    const { user } = useAuth();
    const { t } = useTranslation('match');
    const { t: tCommon } = useTranslation('common');
    const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
    // Hidden, the window stays until it has animated out on iOS, so onDismiss can report it.
    const presence = useModalPresence(visible, onDismiss);
    const insets = useSafeAreaInsets();
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Availability state
    const [mySlots, setMySlots] = useState<string[]>(myAvailability);
    const [opponentSlots, setOpponentSlots] = useState<string[]>(opponentAvailability);
    // Both sides named, sent only to a caller who can manage the tournament. Distinct from the
    // pair above, which is relative to whoever is asking and says nothing to a non-participant.
    const [adminAvailability, setAdminAvailability] = useState<AdminAvailability | null>(null);
    const [isLoadingAvailability, setIsLoadingAvailability] = useState(false);
    const [confirmedTime, setConfirmedTime] = useState<string | undefined>(scheduledTime);
    // Raw backend timestamp behind confirmedTime — the timing strip formats it itself
    // (clock + date on separate lines), which a pre-localized string can't be split back into.
    const [confirmedTimeIso, setConfirmedTimeIso] = useState<string | undefined>(undefined);
    const [currentStatus, setCurrentStatus] = useState<MatchStatus>(status);
    const [localDeadline, setLocalDeadline] = useState<string>(deadline);

    // Reporting state
    const [homeScore, setHomeScore] = useState('');
    const [awayScore, setAwayScore] = useState('');

    // The viewer's own check-in, before the next details fetch catches up. Null = nothing to
    // override, so the payload's state is what renders.
    const [checkInOverride, setCheckInOverride] = useState<MatchCheckInState | null>(null);

    // Series entry state. This modal renders in DB home/away order (unlike MatchScheduleCard,
    // which centres the logged-in player), so no side-flipping is needed here.
    const [seriesGames, setSeriesGames] = useState<SeriesGame[]>([]);
    const [seriesOutcome, setSeriesOutcome] = useState<SeriesOutcome | null>(null);
    const [isSeriesComplete, setIsSeriesComplete] = useState(false);
    // False while a just-opened tiebreak is empty: the level series in front of it is already reported.
    const [seriesHasNewGames, setSeriesHasNewGames] = useState(true);
    const [error, setError] = useState<string | null>(null);
    // Holds files that are already upload-ready: clips are transcoded at pick time, not at
    // send time, so the pending strip shows what will actually be sent and the upload itself
    // is a plain POST with no surprise minute of encoding in the middle.
    const [selectedImages, setSelectedImages] = useState<PreparedEvidence[]>([]);
    const [isPreparingMedia, setIsPreparingMedia] = useState(false);
    // Transcoding a 40s screen recording takes tens of seconds. A bare spinner for that long
    // reads as a hang, so the encoder's own progress is surfaced instead.
    const [compressionProgress, setCompressionProgress] = useState(0);

    // Details for completed matches
    const [matchDetails, setMatchDetails] = useState<MatchResultDetailDto | null>(null);
    const matchDetailsRef = useRef(matchDetails);
    matchDetailsRef.current = matchDetails;
    // Starts true: the details fetch is kicked off by an effect, which runs after the first render.
    // Defaulting to false let that first frame draw with no details at all — which for a best-of
    // match meant the single-score form appeared and was then replaced.
    const mainScrollViewRef = useRef<ScrollView>(null);
    // Live scroll offset, kept in a ref so tracking it costs no re-renders.
    const mainScrollY = useRef(0);

    const [isLoadingDetails, setIsLoadingDetails] = useState(true);
    // The modal is reused across matches, so the details on hand may be the previous one's. This
    // is the match whose load last finished (with or without data) — what the push hold waits for.
    const [detailsSettledFor, setDetailsSettledFor] = useState<string | null>(null);
    // Read inside fetchMatchDetails after its await: an answer for a match no longer shown is dropped.
    const requests = useRequestGate(matchId);

    // Backend MatchStatus.NoShow (5): a fixture an admin closed as a double walkover. Terminal
    // like Completed — and reversible — so it shares the completed rendering path, with its own
    // framing (no score, no winner) and relabelled actions.
    // The parent can still hold a pre-cancellation overview when a fresh match is opened.
    const isCancelled = Number(tournamentStatus) === 5 || Number(matchDetails?.tournamentStatus) === 5;
    const isNoShow = matchDetails?.status === 5;

    // MatchStatus.TieBreakRequired (6): the series was reported but finished level, so the match is
    // played-but-undecided and still owes a tiebreak. Not terminal — it stays reportable.
    const isTieBreakPending = matchDetails?.status === 6;

    // Series format for this match, resolved server-side. A backend without the feature (or a plain
    // single-game match) reports Bo1 with no games, which keeps the original two-input form.
    // Memoised because it is handed straight to SeriesScoreEntry: a fresh object every render made
    // the entry form's derived state churn, and the state it pushes back up re-rendered this
    // component, which produced the next fresh object.
    const seriesFormat: SeriesFormat = React.useMemo(() => ({
        bestOf: normalizeBestOf(matchDetails?.bestOf),
        tiebreakBestOf: matchDetails?.tiebreakBestOf ?? null,
        condition: normalizeCondition(matchDetails?.seriesWinCondition),
    }), [matchDetails?.bestOf, matchDetails?.tiebreakBestOf, matchDetails?.seriesWinCondition]);
    const reportedGames = React.useMemo(() => matchDetails?.games ?? [], [matchDetails?.games]);
    // Games behind a result that is still awaiting approval. They live apart from `games` until the
    // proposal is approved, so the proposal card and the edit form have to read them from here.
    const proposedGames = React.useMemo(() => matchDetails?.proposedGames ?? [], [matchDetails?.proposedGames]);
    const isSeriesMatch = seriesFormat.bestOf > 1 || reportedGames.length > 0 || proposedGames.length > 0;
    // What the entry form opens with. Editing a pending proposal has nothing in `games` yet — it
    // used to open blank and silently drop every game the reporter had entered.
    const entrySeedGames = reportedGames.length > 0 ? reportedGames : proposedGames;

    // Image preview state
    const [previewItem, setPreviewItem] = useState<EvidenceItem | null>(null);

    // The tournament setting alone must not offer verification before the pair agrees a time.
    // Existing records remain readable even after a schedule or the setting is removed.
    const verificationPresentation = resultVerificationPresentation({
        required: !!matchDetails?.requireResultVerification,
        hasRecords: !!matchDetails?.hasResultVerifications,
        scheduled: currentStatus !== 'pending_availability'
            && !!(confirmedTimeIso || matchDetails?.scheduledTime || confirmedTime),
        completed: isCancelled || matchView(matchDetails?.status, status) === 'completed',
    });
    const showVerification = verificationPresentation.show;
    const verification = useResultVerification(matchId, visible && showVerification, !isCancelled);
    const [showVerifySheet, setShowVerifySheet] = useState(false);
    const [verificationTarget, setVerificationTarget] = useState<VerificationTarget>({ seriesNumber: 1, gameNumber: 1 });

    // Edit mode state
    const [isEditMode, setIsEditMode] = useState(false);

    // Evidence collapse state
    const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);

    // Approval flow state
    const [isApproving, setIsApproving] = useState(false);
    const [isRejecting, setIsRejecting] = useState(false);
    const [isEditingProposal, setIsEditingProposal] = useState(false);
    const seriesDraft = React.useMemo(() => ({ current: null as SeriesScoreDraft | null }), [matchId, isEditMode, isEditingProposal]);
    const chatWorkspace = React.useMemo(() => new ChatWorkspace(), [matchId]);
    const streamDraft = React.useMemo(() => ({ current: null as StreamDraft | null }), [matchId]);
    const availabilityDraft = React.useMemo(() => ({ current: null as AvailabilityDraft | null }), [matchId]);
    /** The locked chat's "Open calendar": the slot editor opens as soon as the picker is on screen. */
    const [calendarRequested, setCalendarRequested] = useState(false);
    // A request the picker never got to (closed while loading) must not pop the editor next time.
    useEffect(() => { if (!visible) setCalendarRequested(false); }, [visible]);

    // Delete-result (revert) state — reopens a completed match as Scheduled.
    const [isDeletingResult, setIsDeletingResult] = useState(false);

    // Double-walkover state — admin closes an unplayed match with no winner so the opponent advances.
    const [isApplyingWalkover, setIsApplyingWalkover] = useState(false);

    // Clear-schedule state — admin cancels a confirmed kick-off and sends the pair back to the scheduler.
    const [isClearingSchedule, setIsClearingSchedule] = useState(false);

    // Requesters and organizers can close an open help request independently of the result.
    const [showResolveHelpPrompt, setShowResolveHelpPrompt] = useState(false);
    const closeMatchAfterHelpPrompt = useRef(true);
    const [isResolvingHelp, setIsResolvingHelp] = useState(false);
    // What was saved, so the prompt opens with an accurate confirmation of it.
    // Stored without trailing punctuation — the copy below supplies it.
    const [settleSummary, setSettleSummary] = useState(() => t('details.resultSaved'));

    // Match / Chat tab state — initial value mirrors defaultTab; the effects below
    // re-apply it whenever the modal opens or the match changes so reopening on the
    // same matchId still honors the host's intent.
    const [activeTab, setActiveTab] = useState<MatchModalTab>(defaultTab);

    // The match a player tap just left for that player's profile, while the host has the modal
    // hidden. Coming back on the same match is a return, not a fresh open — see the fetch effect.
    const profileTripMatchIdRef = useRef<string | null>(null);

    // Streams for this match — drives the Stream tab (live POVs + replays) and its LIVE dot.
    const [streams, setStreams] = useState<MatchStream[]>([]);

    // The modal root already clears this much at the bottom (safe-area inset, 20px floor),
    // so the chat composer only has to be lifted by whatever keyboard is left below it.
    const modalBottomPadding = Math.max(insets.bottom, 20);
    const chatKeyboardInset = useKeyboardInset(modalBottomPadding, visible && activeTab === 'chat');

    // Mute lives in the header, opposite the close button: it is a property of the conversation,
    // not a row inside it. Only fetched while the chat tab is actually open.
    const chatMute = useMatchChatMute(matchId, visible && activeTab === 'chat');

    // Streams + availability now arrive with the details response via /details/full, so this
    // effect only handles the standalone fallback where /details/full wasn't reachable. In the
    // normal path setStreams / setMySlots are populated from the combo response inside
    // fetchMatchDetails below and this effect stays inert.

    const formatAvatarUrl = (url?: string) => {
        if (!url) return '';
        if (url.startsWith('http')) return url;
        const baseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
        const path = url.startsWith('/') ? url : `/${url}`;
        return `${baseUrl}${path}`;
    };

    // Reset per-match input state when the admin switches to a different match
    // (the parent keeps the modal mounted and just swaps matchId).
    useEffect(() => {
        setHomeScore('');
        setAwayScore('');
        setSelectedImages([]);
        setError(null);
        setIsEditMode(false);
        setIsEditingProposal(false);
        setShowResolveHelpPrompt(false);
        setShowVerifySheet(false);
        // Timing is per-match too — without this the previous match's deadline stayed on
        // screen until (and unless) the new one's details came back with its own.
        setLocalDeadline(deadline);
        setConfirmedTimeIso(undefined);
    }, [matchId]);
    useEffect(() => { setLocalDeadline(deadline); }, [deadline]);

    // Another match in the same modal: drop the previous one's details instead of showing them under
    // the new match's header until its own arrive. Not keyed on anything else — a reopen of the same
    // match (back from a profile) keeps what is on screen.
    useEffect(() => {
        setMatchDetails(null);
        setDetailsSettledFor(null);
        setStreams([]);
        setAdminAvailability(null);
        setMySlots(myAvailability);
        setOpponentSlots(opponentAvailability);
        // fetchMatchDetails only ever SETS the agreed time, so an unscheduled match opened after a
        // scheduled one kept that match's kick-off in the Match Time tile.
        setConfirmedTime(scheduledTime);
    }, [matchId]);

    // Apply the host-requested starting tab whenever the modal opens or the match
    // changes — covers reopens on the same matchId (e.g. admin closes from chat,
    // reopens via the help-requests inbox and expects chat again).
    useEffect(() => {
        if (visible) setActiveTab(defaultTab);
    }, [matchId, visible, defaultTab]);

    useEffect(() => { if (visible) onTabChange?.(activeTab); }, [visible, activeTab, onTabChange]);

    // A verification never outlives the modal it was started from: reopening the same match must not
    // bring the sheet straight back up (the per-match reset above only runs when the match changes).
    useEffect(() => {
        if (!visible || !verificationPresentation.canStart) setShowVerifySheet(false);
    }, [visible, verificationPresentation.canStart]);

    useEffect(() => {
        if (visible && matchId) {
            // Back from a player's profile opened from this match: what is on screen is what the
            // viewer just left, so it refreshes underneath (silently) instead of behind a loader.
            const returning = !!matchDetailsRef.current;
            profileTripMatchIdRef.current = null;
            // fetchMatchDetails hits /details/full which returns details + streams + the caller's
            // availability in a single round-trip. It handles setting all three; the legacy
            // fetchAvailability / streams effect only runs as a fallback.
            fetchMatchDetails(returning);
        } else if (!profileTripMatchIdRef.current) {
            // Closed: re-arm for the next open. matchDetails deliberately survives the close
            // (reopening the same match is instant), but it must not be rendered as if it were
            // already refreshed. Open with no matchId is the opposite case — nothing will ever
            // arrive, so the form must not sit behind the loading gate forever. Hidden for a
            // profile trip is neither: the modal comes back on this match as it was.
            setIsLoadingDetails(!visible);
        }
    }, [visible, status, matchId, evidences, home, away]);

    // Picks our sub-match out of a parent team-match DTO and reshapes it into the
    // MatchResultDetailDto the solo modal renders (players, score, evidence, proposal &
    // admin-help flag). Mirrors the backend TeamSubMatchDto field names (camel/Pascal).
    const mapSubMatchDetails = (data: any, subMatches: any[]): MatchResultDetailDto => {
        const sub = subMatches.find(
            (s: any) => (s.matchId || s.MatchId || '').toLowerCase() === (matchId || '').toLowerCase()
        );
        const hp = sub?.homePlayer || sub?.HomePlayer;
        const ap = sub?.awayPlayer || sub?.AwayPlayer;
        return {
            status: sub?.status ?? sub?.Status,
            tournamentStatus: data.tournamentStatus ?? data.TournamentStatus,
            homeUser: hp?.username || hp?.Username || '',
            homeUserId: hp?.userId || hp?.UserId || '',
            awayUser: ap?.username || ap?.Username || '',
            awayUserId: ap?.userId || ap?.UserId || '',
            // TeamMemberDto already carries the username plainly; the nickname rides alongside it.
            homeUsername: hp?.username || hp?.Username || '',
            awayUsername: ap?.username || ap?.Username || '',
            homeNickname: hp?.nickname ?? hp?.Nickname ?? null,
            awayNickname: ap?.nickname ?? ap?.Nickname ?? null,
            homeUserScore: sub?.homeScore ?? sub?.HomeScore ?? 0,
            awayUserScore: sub?.awayScore ?? sub?.AwayScore ?? 0,
            evidences: sub?.evidences || sub?.Evidences || [],
            evidenceItems: normalizeEvidenceItems(
                sub?.evidenceItems || sub?.EvidenceItems,
                sub?.evidences || sub?.Evidences,
            ),
            evidenceExpired: !!(sub?.evidenceExpired ?? sub?.EvidenceExpired),
            // The individual game carries its own agreed time; the tie has none of its own.
            scheduledTime: sub?.scheduledStartTime || sub?.ScheduledStartTime
                || data.scheduledTime || data.ScheduledTime,
            homeUserAvatarUrl: formatAvatarUrl(hp?.avatarUrl || hp?.AvatarUrl),
            awayUserAvatarUrl: formatAvatarUrl(ap?.avatarUrl || ap?.AvatarUrl),
            // The two players of THIS game, not the teams: a tie is played pairing by pairing and
            // the ping that matters is between the two people actually connecting.
            homeUserCountryFlag: hp?.countryFlag ?? hp?.CountryFlag ?? null,
            homeUserCountryName: hp?.countryName ?? hp?.CountryName ?? null,
            awayUserCountryFlag: ap?.countryFlag ?? ap?.CountryFlag ?? null,
            awayUserCountryName: ap?.countryName ?? ap?.CountryName ?? null,
            requireResultApproval: data.requireResultApproval ?? data.RequireResultApproval ?? false,
            proposedHomeScore: sub?.proposedHomeScore ?? sub?.ProposedHomeScore ?? null,
            proposedAwayScore: sub?.proposedAwayScore ?? sub?.ProposedAwayScore ?? null,
            proposedByUserId: sub?.proposedByUserId ?? sub?.ProposedByUserId ?? null,
            adminHelpRequested: sub?.adminHelpRequested ?? sub?.AdminHelpRequested ?? false,
            adminHelpRequestedByUserId: sub?.adminHelpRequestedByUserId ?? sub?.AdminHelpRequestedByUserId ?? null,
            // Series format lives on the sub-match; the criterion is tournament-wide and sits on
            // the parent DTO. A level sub-match is never replayed — the tie decides it.
            bestOf: normalizeBestOf(sub?.bestOf ?? sub?.BestOf),
            tiebreakBestOf: sub?.tiebreakBestOf ?? sub?.TiebreakBestOf ?? null,
            seriesWinCondition: data.seriesWinCondition ?? data.SeriesWinCondition ?? 0,
            games: seriesGamesFrom(sub),
            proposedGames: seriesGamesFrom({ games: sub?.proposedGames ?? sub?.ProposedGames }),
            allowsTieBreak: false,
            // Ready check: the setting is tournament-wide, the state belongs to THIS game of the
            // tie — each pairing agrees its own kick-off and each player answers for himself.
            requireMatchCheckIn: data.requireMatchCheckIn ?? data.RequireMatchCheckIn ?? false,
            checkInGraceMinutes: data.checkInGraceMinutes ?? data.CheckInGraceMinutes ?? null,
            homeCheckedInOn: sub?.homeCheckedInOn ?? sub?.HomeCheckedInOn ?? null,
            awayCheckedInOn: sub?.awayCheckedInOn ?? sub?.AwayCheckedInOn ?? null,
            checkInOpensAt: sub?.checkInOpensAt ?? sub?.CheckInOpensAt ?? null,
            checkInDeadline: sub?.checkInDeadline ?? sub?.CheckInDeadline ?? null,
            // Tournament-wide, like the ready check; the nominated player of THIS game verifies it.
            requireResultVerification: data.requireResultVerification ?? data.RequireResultVerification ?? false,
            hasResultVerifications: Boolean(sub?.hasResultVerifications ?? sub?.HasResultVerifications ?? false),
            // Tournament-wide, so it sits on the parent DTO like the ready check.
            requireAvailabilityForChat: Boolean(data.requireAvailabilityForChat ?? data.RequireAvailabilityForChat ?? false),
            isTeamSub: true,
        };
    };

    /**
     * `silent` refreshes the payload underneath a screen the user is already using: no spinner, no
     * error banner, and — critically — no exit from edit mode. The ready-check poll runs this way;
     * without it, a 20-second tick would collapse a half-typed score into a loading state.
     */
    const fetchMatchDetails = async (silent = false) => {
        if (!matchId) return;
        const requestedId = matchId;
        const isCurrent = requests.begin('details');
        const showLoadError = !silent || !matchDetailsRef.current;
        if (!silent) {
            setIsLoadingDetails(true);
            setError(null);
        }
        try {
            // Combo endpoint: details + streams + availability in one round-trip.
            const response = await authenticatedFetch(ENDPOINTS.GET_MATCH_DETAILS_FULL(matchId));
            // Match A's late answer must not land on match B (closed A, opened B from a push).
            if (!isCurrent()) return;
            if (response.ok) {
                const envelope = await response.json();
                if (!isCurrent()) return;
                // /details/full response shape: { details, streams, availability? }. Older /details
                // returned the details DTO at the top level, so fall back to that when either the
                // envelope shape is missing or a proxy/older server is in the mix.
                const data = envelope?.details ?? envelope?.Details ?? envelope;
                const inlineStreams = envelope?.streams ?? envelope?.Streams;
                if (Array.isArray(inlineStreams)) setStreams(inlineStreams);
                // Assigned unconditionally: the modal is reused across matches, and a stale
                // organizer panel from the previous fixture would be worse than none.
                setAdminAvailability(envelope?.adminAvailability ?? envelope?.AdminAvailability ?? null);
                const inlineAvailability = envelope?.availability ?? envelope?.Availability;
                if (inlineAvailability) {
                    if (inlineAvailability.mySlots) setMySlots(inlineAvailability.mySlots);
                    if (inlineAvailability.opponentSlots) setOpponentSlots(inlineAvailability.opponentSlots);
                    if (inlineAvailability.matchDeadline) setLocalDeadline(inlineAvailability.matchDeadline);
                    if (inlineAvailability.confirmedTime) {
                        const confirmedDate = parseUtcDate(inlineAvailability.confirmedTime);
                        setConfirmedTime(confirmedDate.toLocaleString(dateLocale()));
                        setConfirmedTimeIso(inlineAvailability.confirmedTime);
                        setCurrentStatus('scheduled');
                    }
                }
                // For a team-tournament sub-match, GET_MATCH_DETAILS returns the parent
                // team-match DTO (no top-level home/away — the individual players, scores and
                // help-request flag live on the matching sub-match). Resolve our sub-match so
                // the solo modal renders the real pairing & result instead of an empty 0:0.
                // Fresh server state supersedes the optimistic copy we kept after our own
                // check-in — otherwise the poll below could never show the opponent arriving.
                setCheckInOverride(null);

                const subMatches = data.subMatches || data.SubMatches;
                const normalizedData: MatchResultDetailDto = Array.isArray(subMatches)
                    ? mapSubMatchDetails(data, subMatches)
                    : {
                        ...data,
                        status: data.status ?? data.Status,
                        tournamentStatus: data.tournamentStatus ?? data.TournamentStatus,
                        homeUser: data.homeUser || data.HomeUser || '',
                        homeUserId: data.homeUserId || data.HomeUserId || '',
                        awayUser: data.awayUser || data.AwayUser || '',
                        awayUserId: data.awayUserId || data.AwayUserId || '',
                        homeUsername: data.homeUsername || data.HomeUsername || '',
                        awayUsername: data.awayUsername || data.AwayUsername || '',
                        homeNickname: data.homeNickname ?? data.HomeNickname ?? null,
                        awayNickname: data.awayNickname ?? data.AwayNickname ?? null,
                        homeUserScore: data.homeUserScore ?? data.HomeUserScore ?? 0,
                        awayUserScore: data.awayUserScore ?? data.AwayUserScore ?? 0,
                        evidences: data.evidences || data.Evidences || [],
                        evidenceItems: normalizeEvidenceItems(
                            data.evidenceItems || data.EvidenceItems,
                            data.evidences || data.Evidences,
                        ),
                        evidenceExpired: !!(data.evidenceExpired ?? data.EvidenceExpired),
                        scheduledTime: data.scheduledTime || data.ScheduledTime,
                        homeUserAvatarUrl: formatAvatarUrl(data.homeUserAvatarUrl || data.HomeUserAvatarUrl),
                        awayUserAvatarUrl: formatAvatarUrl(data.awayUserAvatarUrl || data.AwayUserAvatarUrl),
                        homeUserCountryFlag: data.homeUserCountryFlag ?? data.HomeUserCountryFlag ?? null,
                        homeUserCountryName: data.homeUserCountryName ?? data.HomeUserCountryName ?? null,
                        awayUserCountryFlag: data.awayUserCountryFlag ?? data.AwayUserCountryFlag ?? null,
                        awayUserCountryName: data.awayUserCountryName ?? data.AwayUserCountryName ?? null,
                        requireResultApproval: data.requireResultApproval ?? data.RequireResultApproval ?? false,
                        proposedHomeScore: data.proposedHomeScore ?? data.ProposedHomeScore ?? null,
                        proposedAwayScore: data.proposedAwayScore ?? data.ProposedAwayScore ?? null,
                        proposedByUserId: data.proposedByUserId ?? data.ProposedByUserId ?? null,
                        adminHelpRequested: data.adminHelpRequested ?? data.AdminHelpRequested ?? false,
                        adminHelpRequestedByUserId: data.adminHelpRequestedByUserId ?? data.AdminHelpRequestedByUserId ?? null,
                        bestOf: normalizeBestOf(data.bestOf ?? data.BestOf),
                        tiebreakBestOf: data.tiebreakBestOf ?? data.TiebreakBestOf ?? null,
                        seriesWinCondition: data.seriesWinCondition ?? data.SeriesWinCondition ?? 0,
                        games: seriesGamesFrom(data),
                        proposedGames: seriesGamesFrom({ games: data.proposedGames ?? data.ProposedGames }),
                        allowsTieBreak: Boolean(data.allowsTieBreak ?? data.AllowsTieBreak ?? false),
                        requireResultVerification: Boolean(data.requireResultVerification ?? data.RequireResultVerification ?? false),
                        hasResultVerifications: Boolean(data.hasResultVerifications ?? data.HasResultVerifications ?? false),
                        requireAvailabilityForChat: Boolean(data.requireAvailabilityForChat ?? data.RequireAvailabilityForChat ?? false),
                    };
                setMatchDetails(normalizedData);
                if (normalizedData.scheduledTime) {
                    setConfirmedTimeIso(normalizedData.scheduledTime);
                    // Clock stacked under the date — the tile is too narrow for one line.
                    setConfirmedTime(formatDateTimeShort(normalizedData.scheduledTime, '\n'));
                }
            } else if (showLoadError) {
                setError(t('details.loadResultsFailed'));
            }
        } catch (err) {
            console.error('Error fetching match details:', err);
            if (showLoadError && isCurrent()) setError(t('details.loadResultsError'));
        } finally {
            if (isCurrent()) {
                setDetailsSettledFor(requestedId);
                // A quiet request may supersede the request that started the loader.
                setIsLoadingDetails(false);
                if (!silent) {
                    setIsEditMode(false);
                }
            }
        }
    };

    const fetchAvailability = async () => {
        if (!user?.id || !matchId) return;
        const isCurrent = requests.begin('availability');
        setIsLoadingAvailability(true);
        try {
            const response = await authenticatedFetch(ENDPOINTS.GET_MATCH_AVAILABILITY(matchId, user.id));
            if (response.ok) {
                const data = await response.json();
                if (!isCurrent()) return;
                if (data.mySlots) setMySlots(data.mySlots);
                if (data.opponentSlots) setOpponentSlots(data.opponentSlots);
                if (data.matchDeadline) {
                    setLocalDeadline(data.matchDeadline);
                }
                if (data.confirmedTime) {
                    const confirmedDate = parseUtcDate(data.confirmedTime);
                    setConfirmedTime(confirmedDate.toLocaleString(dateLocale()));
                    setConfirmedTimeIso(data.confirmedTime);
                    setCurrentStatus('scheduled');
                }
            }
        } catch (error) {
            console.error('Error fetching availability:', error);
        } finally {
            if (isCurrent()) setIsLoadingAvailability(false);
        }
    };

    const pickImages = async () => {
        try {
            const { status: pStatus } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (pStatus !== 'granted') {
                setError(t('details.cameraRollPermission'));
                return;
            }

            const assets = await pickEvidenceAssets();
            if (!assets) return;

            // Stills are gated on their own size; clips are not, because compression is about to
            // shrink them by an order of magnitude and judging them at picked size would reject
            // files that end up perfectly fine.
            const oversized = assets.filter(asset => !isImageWithinLimit(asset));
            const usable = assets.filter(asset => isImageWithinLimit(asset));

            if (oversized.length > 0) {
                const oversizedNames = oversized.map(a => a.fileName || t('details.imageFallbackName')).join(', ');
                setError(t('details.imagesTooLarge', { names: oversizedNames, max: formatFileSize(MAX_FILE_SIZE) }));
            }

            if (usable.length === 0) return;

            const hasVideo = usable.some(a => a.type === 'video');
            if (hasVideo) {
                setCompressionProgress(0);
                setIsPreparingMedia(true);
            }

            try {
                const { prepared, rejected } = await prepareEvidenceForUpload(
                    usable,
                    (_index, progress) => setCompressionProgress(progress),
                );

                if (rejected.length > 0) {
                    // One message covering the batch: listing every clip separately turns a
                    // two-file mistake into a paragraph. Ordered by how actionable the reason is,
                    // so a fixable problem is what the user is told about.
                    const tooLong = rejected.filter(r => r.reason === 'tooLong');
                    const unsupported = rejected.filter(r => r.reason === 'unsupported');
                    setError(
                        tooLong.length > 0
                            ? t('details.videoTooLong', {
                                names: tooLong.map(r => r.name).join(', '),
                                seconds: MAX_VIDEO_DURATION_SECONDS,
                            })
                            : unsupported.length > 0
                                ? t('details.videoNotSupportedHere')
                                : t('details.videoPrepareFailed', {
                                    names: rejected.map(r => r.name).join(', '),
                                }));
                }

                if (prepared.length > 0) {
                    setSelectedImages(prev => [...prev, ...prepared]);
                }
            } finally {
                setIsPreparingMedia(false);
            }
        } catch (err) {
            console.error('Error picking evidence:', err);
            setError(t('details.pickImagesFailed'));
        }
    };

    const removeImage = (uri: string) => {
        setSelectedImages(prev => prev.filter(img => img.uri !== uri));
    };

    const [isUploadingEvidence, setIsUploadingEvidence] = useState(false);

    const handleUploadOnly = async () => {
        if (!matchId || selectedImages.length === 0) return;

        setIsUploadingEvidence(true);
        setError(null);

        try {
            const formData = new FormData();
            selectedImages.forEach(file => {
                // The content type has to be honest: the server whitelists on it to tell a
                // screenshot from a clip, and routes the upload accordingly.
                // @ts-ignore
                formData.append('files', { uri: file.uri, name: file.name, type: file.type });
            });

            const response = await authenticatedFetch(ENDPOINTS.UPLOAD_MATCH_EVIDENCE(matchId), {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                const text = await response.text();
                throw new Error(text || t('details.uploadImagesFailed'));
            }

            setSelectedImages([]);
            if (onMatchUpdate) onMatchUpdate();
            fetchMatchDetails();

        } catch (err: any) {
            console.error('Upload evidence error:', err);
            setError(err.message || t('details.uploadEvidenceError'));
        } finally {
            setIsUploadingEvidence(false);
        }
    };

    // Ask after a successful report, approval or organizer action. A pending proposal stays
    // visible after answering: closing help neither confirms nor changes the reported score.
    const finishAfterSettle = (summary: string, closeMatch = true) => {
        if ((isPrivileged || adminHelpRequestedByMe) && adminHelpRequested) {
            closeMatchAfterHelpPrompt.current = closeMatch;
            setSettleSummary(summary);
            setShowResolveHelpPrompt(true);
            return;
        }
        if (closeMatch) onClose();
    };

    // Hide the nested confirm first and close the match modal once it is gone — dismissing a parent
    // Modal while its child is still presented glitches on iOS.
    const promptHandoff = useModalHandoff();
    const closeAfterPrompt = () => {
        if (isResolvingHelp) return;
        setShowResolveHelpPrompt(false);
        if (closeMatchAfterHelpPrompt.current) promptHandoff.after(onClose);
    };

    const confirmResolveHelp = async () => {
        if (isResolvingHelp || !(isPrivileged || adminHelpRequestedByMe)) return;
        if (!matchId) {
            closeAfterPrompt();
            return;
        }
        setIsResolvingHelp(true);
        try {
            const response = await authenticatedFetch(ENDPOINTS.RESOLVE_MATCH_ADMIN_HELP(matchId), {
                method: 'POST',
            });
            if (!response.ok) {
                const text = await response.text().catch(() => '');
                throw new Error(text || t('details.resolveHelpFailed'));
            }
            if (onMatchUpdate) onMatchUpdate();
            await fetchMatchDetails();
            closeAfterPrompt();
        } catch (err: any) {
            console.error('Resolve admin help error:', err);
            // The result itself is already saved, so don't lose it behind an error toast — keep the
            // modal open with the message and the AdminHelpSection's "Mark Resolved" button for a retry.
            // Refetch first: fetchMatchDetails clears `error` on entry and would wipe the message.
            setShowResolveHelpPrompt(false);
            await fetchMatchDetails();
            setError(t('details.helpNotClosed', { summary: settleSummary }));
        } finally {
            setIsResolvingHelp(false);
        }
    };

    const handleSubmitResult = async (cascade: boolean = false) => {
        if (!matchId || !tournamentId) return;

        if (isSeriesMatch) {
            if (seriesGames.length === 0) {
                setError(t('details.enterAtLeastOneGame'));
                return;
            }
            // A tiebreak opened after a reported level series asks for its games: resending the series
            // as it stands would change nothing.
            if (!isSeriesComplete || !seriesHasNewGames) {
                setError(t('details.enterRemainingGames'));
                return;
            }
        } else if (homeScore === '' || awayScore === '') {
            setError(t('details.enterBothScores'));
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            // A series goes through v2, which takes the games and derives the result; v1 can only
            // carry one score line and cannot express a tiebreak-pending match.
            const endpoint = isSeriesMatch ? ENDPOINTS.REPORT_MATCH_SERIES_RESULT : ENDPOINTS.REPORT_MATCH_RESULT;

            const payload = isSeriesMatch
                ? {
                    MatchId: matchId,
                    TournamentId: tournamentId,
                    Cascade: cascade,
                    // The bracket is the organizer's screen: here they enter even their own match
                    // as the organizer, outside result verification. The server checks the rights.
                    AsOrganizer: isHubOwner || canManage,
                    Games: seriesGames.map(g => ({
                        HomeScore: g.homeScore,
                        AwayScore: g.awayScore,
                        SeriesNumber: g.seriesNumber,
                    })),
                }
                : {
                    MatchId: matchId,
                    HomeScore: parseInt(homeScore, 10),
                    AwayScore: parseInt(awayScore, 10),
                    TournamentId: tournamentId,
                    Cascade: cascade,
                    AsOrganizer: isHubOwner || canManage,
                };

            const response = await authenticatedFetch(endpoint, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            if (!response.ok) {
                const text = await response.text();
                // A refusal usually means the match moved on under this form — the opponent
                // reported first, the result was confirmed. Show what the server has, next to
                // its reason, instead of leaving the form that can no longer be sent.
                void fetchMatchDetails(true);
                throw new Error(text || t('details.reportResultFailed'));
            }

            // Backend returns the freshly computed bracket structure inline so the parent
            // can update state directly without an extra GET. Body may be empty on very old
            // servers — the ?? undefined keeps that fallback path clean for the parent.
            let freshStructure: any = undefined;
            try {
                const body = await response.json();
                freshStructure = body?.structure ?? body?.Structure ?? undefined;
            } catch { /* legacy servers return an empty body — parent will refetch */ }

            if (selectedImages.length > 0) {
                await handleUploadOnly();
            }

            // When approval is required and the submitter is a regular participant, the result
            // becomes a pending proposal — keep the modal open so they immediately see the
            // "Awaiting approval" state instead of getting bounced back to the bracket.
            const willCreateProposal = approvalRequired && !(isHubOwner || canManage) && status !== 'completed';

            // A level knockout series is recorded but undecided — stay put and refetch so the
            // reporter lands on the tiebreak state instead of being bounced back to the bracket.
            const awaitingTiebreak = isSeriesMatch
                && !!matchDetails?.allowsTieBreak
                && !!seriesOutcome?.isLevel;

            // Reporting a result is the one thing in the app that settles a match. Fires for the
            // proposal branch too — from the reporter's side the submission landed either way.
            hapticSuccess();

            if (onMatchUpdate) onMatchUpdate(freshStructure);

            if (willCreateProposal || awaitingTiebreak) {
                setHomeScore('');
                setAwayScore('');
                setSelectedImages([]);
                setIsEditMode(false);
                await fetchMatchDetails();
                // The tiebreak it now waits for is a series the panel did not list yet.
                void verification.refresh();
                if (!awaitingTiebreak) finishAfterSettle(t('details.resultSaved'), false);
            } else {
                finishAfterSettle(isEditMode ? t('details.resultUpdated') : t('details.resultSaved'));
            }
        } catch (err: any) {
            console.error('Report result error:', err);
            hapticError();
            setError(err.message || t('details.reportResultError'));
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleApproveProposal = async () => {
        if (!matchId) return;
        setIsApproving(true);
        setError(null);
        try {
            const response = await authenticatedFetch(ENDPOINTS.APPROVE_MATCH_RESULT, {
                method: 'POST',
                body: JSON.stringify({ MatchId: matchId }),
            });
            if (!response.ok) {
                const text = await response.text();
                // The report on screen is no longer the one on record (amended, withdrawn, settled).
                void fetchMatchDetails(true);
                throw new Error(text || t('details.approveResultFailed'));
            }
            if (onMatchUpdate) onMatchUpdate();
            finishAfterSettle(t('details.resultApproved'));
        } catch (err: any) {
            console.error('Approve result error:', err);
            setError(err.message || t('details.approveResultError'));
        } finally {
            setIsApproving(false);
        }
    };

    const handleRejectProposal = async () => {
        if (!matchId) return;
        setIsRejecting(true);
        setError(null);
        try {
            const response = await authenticatedFetch(ENDPOINTS.REJECT_MATCH_RESULT, {
                method: 'POST',
                body: JSON.stringify({ MatchId: matchId }),
            });
            if (!response.ok) {
                const text = await response.text();
                void fetchMatchDetails(true);
                throw new Error(text || t('details.rejectResultFailed'));
            }
            if (onMatchUpdate) onMatchUpdate();
            await fetchMatchDetails();
        } catch (err: any) {
            console.error('Reject result error:', err);
            setError(err.message || t('details.rejectResultError'));
        } finally {
            setIsRejecting(false);
        }
    };

    const navigateToProfile = (userId?: string) => {
        if (!userId) return;
        if (onOpenProfile) {
            profileTripMatchIdRef.current = matchId;
            onOpenProfile(userId, activeTab);
            return;
        }
        onClose();
        navigation.navigate('PlayerProfile', { id: userId });
    };

    const handleEditResult = () => {
        if (!matchDetails) return;
        // A no-show carries no score (the DTO reports 0:0 for its nulls) — start the inputs empty
        // so the admin types the real result rather than editing a phantom 0:0.
        setHomeScore(isNoShow ? '' : matchDetails.homeUserScore.toString());
        setAwayScore(isNoShow ? '' : matchDetails.awayUserScore.toString());
        setIsEditMode(true);
    };

    const submitDeleteResult = async (cascade: boolean = false) => {
        if (!matchId) return;
        setIsDeletingResult(true);
        setError(null);
        try {
            const response = await authenticatedFetch(ENDPOINTS.REVERT_MATCH_RESULT, {
                method: 'POST',
                body: JSON.stringify({ MatchId: matchId, Cascade: cascade }),
            });
            if (!response.ok) {
                const text = await response.text();
                throw new Error(text || t('details.deleteResultFailed'));
            }
            if (onMatchUpdate) onMatchUpdate();
            onClose();
        } catch (err: any) {
            console.error('Delete result error:', err);
            setError(err.message || t('details.deleteResultError'));
        } finally {
            setIsDeletingResult(false);
        }
    };

    // Builds a short human label for a downstream match the cascade would reopen.
    const describeAffected = (a: any): string => {
        const round = a.round ?? a.Round ?? 0;
        const isUpper = a.isUpperBracket ?? a.IsUpperBracket ?? true;
        const hs = a.homeScore ?? a.HomeScore ?? 0;
        const as = a.awayScore ?? a.AwayScore ?? 0;
        const side = isUpper ? t('details.roundLabel', { round }) : t('details.losersRoundLabel', { round });
        return `${side}  ·  ${hs}–${as}`;
    };

    // Fetches the list of already-played downstream matches this action would reopen, then routes to
    // the right confirmation: a plain confirm when nothing downstream is affected, or a cascade confirm
    // listing the collateral when there is. `onConfirm(cascade)` runs the actual mutation.
    const confirmWithCascade = async (
        mode: 'delete' | 'edit',
        onConfirm: (cascade: boolean) => void,
    ) => {
        if (!matchId) return;
        let affected: any[] = [];
        try {
            const res = await authenticatedFetch(ENDPOINTS.CASCADE_REVERT_PREVIEW, {
                method: 'POST',
                body: JSON.stringify({ MatchId: matchId }),
            });
            if (res.ok) {
                affected = await res.json();
            }
            // A non-OK preview (e.g. not privileged) just falls through to the plain confirm; the
            // backend stays the source of truth and will reject if the action really isn't allowed.
        } catch {
            // A network hiccup on the preview shouldn't block the action — fall back to plain confirm.
        }

        const count = Array.isArray(affected) ? affected.length : 0;

        if (count === 0) {
            if (mode === 'delete') {
                // Undoing a no-show isn't deleting a played result — it just reopens a fixture
                // nobody played, so it gets its own, non-alarming copy.
                Alert.alert(
                    isNoShow ? t('details.undoNoShowTitle') : t('details.deleteResultTitle'),
                    isNoShow
                        ? t('details.undoNoShowBody')
                        : t('details.deleteResultBody'),
                    [
                        { text: tCommon('cancel'), style: 'cancel' },
                        { text: isNoShow ? t('details.undo') : tCommon('delete'), style: 'destructive', onPress: () => onConfirm(false) },
                    ],
                );
            } else {
                Alert.alert(
                    t('details.saveChangesTitle'),
                    isNoShow
                        ? t('details.replaceNoShowBody')
                        : t('details.changeWinnerBody'),
                    [
                        { text: tCommon('cancel'), style: 'cancel' },
                        { text: tCommon('save'), onPress: () => onConfirm(false) },
                    ],
                );
            }
            return;
        }

        const list = affected.map((a) => `•  ${describeAffected(a)}`).join('\n');
        Alert.alert(
            t('details.linkedReopenTitle', { count }),
            t(mode === 'delete' ? 'details.linkedReopenBodyDelete' : 'details.linkedReopenBodyChange', { count, list }),
            [
                { text: tCommon('cancel'), style: 'cancel' },
                {
                    text: mode === 'delete' ? t('details.deleteAll') : t('details.changeAndReopen'),
                    style: 'destructive',
                    onPress: () => onConfirm(true),
                },
            ],
        );
    };

    // Deleting a result is destructive (clears the score/winner and reopens the match), so confirm
    // first — and, in a double-elimination bracket, surface any already-played downstream matches the
    // delete would also reopen. Backend re-checks permissions and the downstream lock.
    const handleDeleteResult = () => {
        confirmWithCascade('delete', (cascade) => submitDeleteResult(cascade));
    };

    // Editing an existing (completed) result. Always confirms. When only the score changes but the
    // winner stays the same the bracket is untouched (backend applies it in place); when the winner
    // flips we may need to reopen downstream matches, so route through the cascade confirmation.
    const handleSubmitEdit = () => {
        if (isSeriesMatch) {
            if (!isSeriesComplete) {
                setError(t('details.enterRemainingGames'));
                return;
            }
        } else if (homeScore === '' || awayScore === '') {
            setError(t('details.enterBothScores'));
            return;
        }

        // For a series the headline score is the deciding series' tally, which is exactly what the
        // outcome reports — so the winner-change check below reads the same numbers either way.
        const newHome = isSeriesMatch ? (seriesOutcome?.homeHeadline ?? 0) : parseInt(homeScore, 10);
        const newAway = isSeriesMatch ? (seriesOutcome?.awayHeadline ?? 0) : parseInt(awayScore, 10);
        const oldHome = matchDetails?.homeUserScore ?? 0;
        const oldAway = matchDetails?.awayUserScore ?? 0;

        // Same scores (e.g. only adding evidence) or a score change that keeps the same winner: the
        // bracket below is untouched, so just confirm and save — the backend applies it in place.
        const scoresUnchanged = newHome === oldHome && newAway === oldAway;
        const winnerUnchanged =
            scoresUnchanged ||
            (oldHome > oldAway && newHome > newAway) ||
            (oldAway > oldHome && newAway > newHome);

        if (winnerUnchanged) {
            Alert.alert(
                t('details.saveChangesTitle'),
                t('details.updatesResultBody'),
                [
                    { text: tCommon('cancel'), style: 'cancel' },
                    { text: tCommon('save'), onPress: () => handleSubmitResult(false) },
                ],
            );
            return;
        }

        confirmWithCascade('edit', (cascade) => handleSubmitResult(cascade));
    };

    const submitDoubleWalkover = async () => {
        if (!matchId) return;
        setIsApplyingWalkover(true);
        setError(null);
        try {
            const response = await authenticatedFetch(ENDPOINTS.DOUBLE_WALKOVER, {
                method: 'POST',
                body: JSON.stringify({ MatchId: matchId }),
            });
            if (!response.ok) {
                const text = await response.text();
                throw new Error(text || t('details.doubleWalkoverFailed'));
            }
            if (onMatchUpdate) onMatchUpdate();
            finishAfterSettle(t('details.doubleWalkoverApplied'));
        } catch (err: any) {
            console.error('Double walkover error:', err);
            setError(err.message || t('details.doubleWalkoverError'));
        } finally {
            setIsApplyingWalkover(false);
        }
    };

    // Destructive, so confirm first — with format-specific consequences: elimination walkovers
    // eliminate both players and advance their opponent; league/group/Swiss walkovers close the
    // fixture as a no-show double forfeit (no points for either player — deliberately not a draw);
    // a team-tie game closes as a no-show counting for neither team, and if no game of the tie
    // ends up played the whole tie is voided. Backend re-checks the manage permission and state.
    const handleDoubleWalkover = () => {
        const homeName = home?.username || matchDetails?.homeUser || t('details.player1');
        const awayName = away?.username || matchDetails?.awayUser || t('details.player2');
        const message = matchDetails?.isTeamSub
            ? t('details.dwGameBody', { home: homeName, away: awayName })
            : isEliminationMatch
                ? t('details.dwEliminationBody', { home: homeName, away: awayName })
                : t('details.dwDefaultBody', { home: homeName, away: awayName });
        Alert.alert(
            t('details.doubleWalkoverTitle'),
            message,
            [
                { text: tCommon('cancel'), style: 'cancel' },
                { text: t('details.doubleWalkover'), style: 'destructive', onPress: submitDoubleWalkover },
            ],
        );
    };

    const submitClearSchedule = async () => {
        if (!matchId) return;
        setIsClearingSchedule(true);
        setError(null);
        try {
            const response = await authenticatedFetch(ENDPOINTS.CLEAR_MATCH_SCHEDULE(matchId), { method: 'POST' });
            if (!response.ok) {
                const text = await response.text();
                throw new Error(text || t('adminAvailability.clearScheduleFailed'));
            }

            // Cleared locally first: fetchMatchDetails only ever SETS a confirmed time (it has no
            // "and otherwise forget it" branch), so without this the hero would keep showing the
            // kick-off that no longer exists.
            setConfirmedTime(undefined);
            setConfirmedTimeIso(undefined);
            setCurrentStatus('pending_availability');
            setMySlots([]);
            setOpponentSlots([]);

            await fetchMatchDetails();
            if (onMatchUpdate) onMatchUpdate();
        } catch (err: any) {
            console.error('Clear schedule error:', err);
            setError(err.message || t('adminAvailability.clearScheduleFailed'));
        } finally {
            setIsClearingSchedule(false);
        }
    };

    // Destructive for the players (their offered hours go with the time), so it is confirmed and
    // spells out the consequence. Backend re-checks the manage permission and that the match is
    // still Scheduled.
    const handleClearSchedule = () => {
        const homeName = home?.username || matchDetails?.homeUser || t('details.player1');
        const awayName = away?.username || matchDetails?.awayUser || t('details.player2');
        Alert.alert(
            t('adminAvailability.clearScheduleTitle'),
            t('adminAvailability.clearScheduleBody', { home: homeName, away: awayName }),
            [
                { text: tCommon('cancel'), style: 'cancel' },
                {
                    text: t('adminAvailability.clearScheduleConfirm'),
                    style: 'destructive',
                    onPress: submitClearSchedule,
                },
            ],
        );
    };

    const handleCancelEdit = () => {
        setIsEditMode(false);
        setHomeScore('');
        setAwayScore('');
        setSelectedImages([]);
        setError(null);
    };

    // Permission check
    // canManage covers hub owner, hub admin and platform admin (resolved by the v2 structure endpoint).
    const isHubOwner = !!(hubOwnerId && user?.id && hubOwnerId.toLowerCase() === user.id.toLowerCase());

    const isHome = (home?.userId || matchDetails?.homeUserId)?.toLowerCase() === user?.id?.toLowerCase();
    const isAway = (away?.userId || matchDetails?.awayUserId)?.toLowerCase() === user?.id?.toLowerCase();
    const isParticipant = !!(isHome || isAway);

    // Deep links (push notifications) open this modal with only a matchId — the parent passes a
    // bare { id } shell, so the status/home/away props are missing. The /details/full payload is
    // then the only source of truth: trust its Status when it says Completed (4) or NoShow (5) so
    // a settled match never renders the empty submit form, and fall back to its pairing for the
    // names the shell can't provide. Props win when present — bracket taps keep today's behavior.
    const effectiveStatus: MatchStatus = matchView(matchDetails?.status, status);
    const effectiveHome = home ?? (matchDetails?.homeUser
        ? { userId: matchDetails.homeUserId, username: matchDetails.homeUser, score: null }
        : undefined);
    const effectiveAway = away ?? (matchDetails?.awayUser
        ? { userId: matchDetails.awayUserId, username: matchDetails.awayUser, score: null }
        : undefined);

    // What PlayerIdentity prints for each side: the account username on the main line, the in-game
    // nickname on the gamepad line below it. Older backends only send the collapsed `homeUser`
    // (nickname-or-username) and no `homeNickname` — those fall back to exactly today's single line.
    //
    // The flag rides along here so every PlayerIdentity in this modal gets it from one place. It
    // is absent for a player who never set a country — and deliberately has NO region fallback:
    // region is derived from the country and from nothing else, so the players with no flag are
    // exactly the players whose region is the meaningless GLOBAL default.
    const homeIdentity = {
        username: matchDetails?.homeUsername || matchDetails?.homeUser || '',
        nickname: matchDetails?.homeNickname || null,
        countryFlag: matchDetails?.homeUserCountryFlag || null,
        countryName: matchDetails?.homeUserCountryName || null,
    };
    const awayIdentity = {
        username: matchDetails?.awayUsername || matchDetails?.awayUser || '',
        nickname: matchDetails?.awayNickname || null,
        countryFlag: matchDetails?.awayUserCountryFlag || null,
        countryName: matchDetails?.awayUserCountryName || null,
    };
    // One player having a nickname makes their column taller — reserve the line on both sides so
    // the pairing (and the winner chip under it) stays level.
    const pairingHasNickname =
        hasNickname(homeIdentity.nickname) || hasNickname(awayIdentity.nickname);

    // Participants only get Edit/Delete when the result is cleanly revertable (canRevert). Owners/admins
    // also get them when the bracket has progressed downstream — they can cascade-reopen the collateral
    // (handled with a listing confirmation). Byes (a missing side) carry no result to edit.
    const canEditResult = !isCancelled && effectiveStatus === 'completed' && !isEditMode
        && (canRevert || ((isHubOwner || canManage) && !!effectiveHome && !!effectiveAway));

    // Ready check. checkInDeadline is only computed for a match that actually runs one (check on,
    // kick-off agreed, nothing decided yet), so its presence is the cleanest "is this live" test.
    // Memoized: the panel syncs its own copy off this prop, and a fresh object on every render of
    // a modal that re-renders on every keystroke in the score form would churn that sync pointlessly.
    const checkInState: MatchCheckInState = React.useMemo(() => checkInOverride ?? {
        homeCheckedInOn: matchDetails?.homeCheckedInOn ?? null,
        awayCheckedInOn: matchDetails?.awayCheckedInOn ?? null,
        checkInOpensAt: matchDetails?.checkInOpensAt ?? null,
        checkInDeadline: matchDetails?.checkInDeadline ?? null,
    }, [
        checkInOverride,
        matchDetails?.homeCheckedInOn,
        matchDetails?.awayCheckedInOn,
        matchDetails?.checkInOpensAt,
        matchDetails?.checkInDeadline,
    ]);
    const checkInLive = !isCancelled && !!matchDetails?.requireMatchCheckIn && !!checkInState.checkInDeadline;
    const bothCheckedIn = !!checkInState.homeCheckedInOn && !!checkInState.awayCheckedInOn;

    const canSubmit = !isCancelled && (isParticipant || isHubOwner || canManage);

    // Approval-flow derived state.
    // The tournament setting reaches us either from the parent (bracket structure) or the match details payload.
    const approvalRequired = !!(requireResultApproval || matchDetails?.requireResultApproval);
    const proposedByUserId = matchDetails?.proposedByUserId || null;
    const hasPendingProposal = approvalRequired && !!proposedByUserId && effectiveStatus !== 'completed';
    const isProposer = hasPendingProposal && !!user?.id && proposedByUserId?.toLowerCase() === user.id.toLowerCase();
    const isPrivileged = !isCancelled && (isHubOwner || canManage);
    // One player's word is not a result while the ready check is still open — either the missing
    // side turns up, or it forfeits. Organizers stay outside it: they are the escape hatch when
    // the pair played anyway. Mirrors the server-side refusal, so the button never promises
    // something the API will reject.
    const checkInBlocksReport = checkInLive && !bothCheckedIn && !isPrivileged;
    // Result verification: the server's gate, run on the score being typed — a proof of every game in
    // it, except a parked tiebreak's level series, which is on record already. The panel says who is
    // exempt (organizers), which this screen cannot always tell. Here an organizer is exempt in their
    // own match too: the bracket enters it as the organizer (AsOrganizer), the match sheet as a player.
    const verificationBlocks = !isPrivileged && verificationBlocksReport(
        verification.panel,
        seriesFormat,
        seriesGames.length > 0 ? seriesGames : proposedGames,
        reportedGames,
    );
    // What the card shows each game as: the completed view reviews the result on record; the open one
    // reads the score being typed, else a pending proposal, else the parked tiebreak's level series.
    const verificationReview = effectiveStatus === 'completed';
    const verificationSlots = verification.panel
        ? buildVerificationSlots(
            verification.panel,
            seriesFormat,
            verificationReview ? reportedGames
                : seriesGames.length > 0 ? seriesGames : proposedGames.length > 0 ? proposedGames : reportedGames,
            verificationReview || (seriesGames.length > 0 ? isSeriesComplete : reportedGames.length > 0 || proposedGames.length > 0),
            verificationReview ? [] : reportedGames,
        )
        : null;
    // Opponent (or any privileged user) can confirm; the proposer cannot self-approve.
    const canDecideOnProposal = hasPendingProposal && !isProposer && (isParticipant || isPrivileged);

    // Edit mode belongs to a report this user may amend. It outlives the window (only another
    // match resets it), so left on from an earlier report — edit opened, window closed, that report
    // since rejected and replaced by the opponent's — it kept the opponent's report, and the
    // Approve button on it, hidden behind an edit form.
    useEffect(() => {
        if (isEditingProposal && hasPendingProposal && !isProposer && !isPrivileged) setIsEditingProposal(false);
    }, [isEditingProposal, hasPendingProposal, isProposer, isPrivileged]);

    // Double walkover: admin/owner only, on an unplayed match with both players set. Elimination
    // matches additionally need somewhere to advance the surviving opponent into (this also hides
    // the action on play-in matches, whose slots must always produce a qualifier — backend rejects
    // them outright). Group/league/Swiss matches close as a NoShow double forfeit instead — no
    // downstream needed, no points for either player. Team-tie games never need a downstream:
    // they advance through the team-match aggregation, not the Next* links. Backend re-validates.
    const isEliminationMatch = !matchDetails?.isTeamSub
        && stage !== undefined && stage !== null && Number(stage) !== MatchStage.GroupStage;
    const hasDownstream = !!nextMatchId || !!nextMatchLoserBracketId;
    const bothPlayersSet = !!(home?.username || matchDetails?.homeUserId) && !!(away?.username || matchDetails?.awayUserId);
    // An already-closed no-show must not offer the action again.
    const canDoubleWalkover = isPrivileged && effectiveStatus !== 'completed' && effectiveStatus !== 'pending_availability'
        && !isNoShow && bothPlayersSet
        && (!isEliminationMatch || hasDownstream);

    const adminHelpRequested = !!matchDetails?.adminHelpRequested;
    // Chat & admin-help visibility:
    //  - an open help request keeps chat available even after the tournament ends
    //  - participants see it for their own matches
    //  - privileged users (hub owner/admin) can read the chat at any time while the tournament runs
    //    (not only when a help request is open) — they moderate / step in whenever needed
    //  - spectators tapping a bracket match keep the read-only match view
    const isTournamentCompleted = Number(tournamentStatus) === 4;
    const showChatTab = !isCancelled && (!isTournamentCompleted || adminHelpRequested) && (isParticipant || isPrivileged);
    // Matchup form is for the two players only — spectators and organizers don't get the tab.
    // It also needs both sides known; the left side is always "you".
    const showInsightsTab = isParticipant && !!effectiveHome?.userId && !!effectiveAway?.userId
        && effectiveHome.userId.toLowerCase() !== effectiveAway.userId.toLowerCase();
    // Streaming is relevant once a match is scheduled (live POVs) or done (replay). Visible to
    // everyone viewing the match — spectators can watch; the panel gates the streamer-only controls.
    const showStreamTab = isCancelled ? effectiveStatus === 'completed' : effectiveStatus !== 'pending_availability';
    // Organizer-only tab: who answered the scheduler and when the pair agreed to play. Stays after
    // the match is played (read-only then), so an organizer can still answer "when did you agree?".
    // The payload itself only reaches a caller who can manage the tournament.
    const showScheduleTab = isPrivileged && !!adminAvailability;
    // Dot on the tab for the one case an organizer has to act on — one side answered and the
    // other never did. "Both answered, no shared hour" is not an alert: nobody is at fault, and
    // flagging it would train organizers to punish it. Slots are what say a side answered; the
    // timestamp is absent on matches older than the column.
    const scheduleNeedsAttention = !!adminAvailability
        && effectiveStatus !== 'completed'
        && !adminAvailability.confirmedTime
        && sideAnswered(adminAvailability.home) !== sideAnswered(adminAvailability.away);

    const availableTabs: MatchModalTab[] = ['match'];
    if (showInsightsTab) availableTabs.push('insights');
    if (showChatTab) availableTabs.push('chat');
    if (showStreamTab) availableTabs.push('stream');
    if (showScheduleTab) availableTabs.push('schedule');
    const [tabOrder, setTabOrder] = useState<MatchModalTab[]>(['match']);
    const orderedTabs = appendMatchTabs(tabOrder, availableTabs);
    if (orderedTabs !== tabOrder) setTabOrder(orderedTabs);
    const tabLabels: Record<MatchModalTab, string> = {
        match: t('tournament:details.match'), insights: t('insights.tab'), chat: t('match:chat.chat'),
        stream: t('common:stream'), schedule: t('match:adminAvailability.tab'),
    };

    const insightHome: MatchInsightPlayer = {
        id: effectiveHome?.userId || '',
        name: matchDetails?.homeUsername || effectiveHome?.username || t('details.homeSide'),
        avatarUrl: matchDetails?.homeUserAvatarUrl || matchDetails?.HomeUserAvatarUrl || null,
    };
    const insightAway: MatchInsightPlayer = {
        id: effectiveAway?.userId || '',
        name: matchDetails?.awayUsername || effectiveAway?.username || t('details.awaySide'),
        avatarUrl: matchDetails?.awayUserAvatarUrl || matchDetails?.AwayUserAvatarUrl || null,
    };
    const insightPrimary = isAway ? insightAway : insightHome;
    const insightOpponent = isAway ? insightHome : insightAway;

    // The Schedule tab is gated on a payload that arrives after the modal opens and can go away
    // again (a refetch that settles the match). Leaving it selected would render nothing.
    useEffect(() => {
        if ((activeTab === 'schedule' && !showScheduleTab)
            || (activeTab === 'chat' && !showChatTab)
            || (activeTab === 'insights' && !showInsightsTab)) setActiveTab('match');
    }, [activeTab, showScheduleTab, showInsightsTab, showChatTab]);

    // What the other side does reaches this window without this user touching anything: a result
    // reported and waiting to be confirmed, this user's own report confirmed or rejected, the
    // ready-check answer that unlocks the form. Loaded once on opening, none of it ever showed —
    // the opponent reported, and the player still on this screen had nothing to confirm. Quiet, so
    // a half-typed score survives it; only while a result can still arrive.
    useLiveMatchRefresh(
        visible && !isCancelled && !!matchId && (effectiveStatus === 'scheduled' || effectiveStatus === 'ready_phase' || adminHelpRequested),
        () => { void fetchMatchDetails(true); },
    );

    const hasLiveStream = streams.some(s => s.status === MatchStreamStatus.Live);
    // Open help keeps completed matches writable. No-shows retain their existing writable chat.
    const isChatReadOnly = effectiveStatus === 'completed' && !isNoShow && !adminHelpRequested;
    const adminHelpRequestedByMe = !!user?.id &&
        matchDetails?.adminHelpRequestedByUserId?.toLowerCase() === user.id.toLowerCase();

    // Who raised the open request — names the player in the "close it too?" prompt so the admin
    // knows whose problem they're about to sign off on. Falls back to neutral copy when the
    // requester isn't one of the two listed players (older payloads, reshaped team sub-matches).
    const adminHelpRequesterId = matchDetails?.adminHelpRequestedByUserId?.toLowerCase() || null;
    const adminHelpRequesterName = !adminHelpRequesterId
        ? null
        : matchDetails?.homeUserId?.toLowerCase() === adminHelpRequesterId
            ? matchDetails?.homeUser || null
            : matchDetails?.awayUserId?.toLowerCase() === adminHelpRequesterId
                ? matchDetails?.awayUser || null
                : null;

    const chatAvatars: Record<string, string | undefined> = {};
    if (matchDetails?.homeUserId) chatAvatars[matchDetails.homeUserId.toLowerCase()] = matchDetails.homeUserAvatarUrl || undefined;
    if (matchDetails?.awayUserId) chatAvatars[matchDetails.awayUserId.toLowerCase()] = matchDetails.awayUserAvatarUrl || undefined;

    // Determine winner for completed matches. A no-show has no winner at all — its scores come
    // back as 0:0 (the DTO coalesces the nulls), which would otherwise read as a legitimate draw.
    const getWinnerSide = () => {
        if (!matchDetails || isNoShow) return null;
        if (matchDetails.homeUserScore > matchDetails.awayUserScore) return 'home';
        if (matchDetails.awayUserScore > matchDetails.homeUserScore) return 'away';
        return 'draw';
    };

    const renderCompletedMatch = () => {
        if (isLoadingDetails) {
            return (
                <View className="flex-1 items-center justify-center py-20">
                    <ActivityIndicator size="large" color="#10B981" />
                    <Text className="text-slate-500 mt-4 font-bold uppercase tracking-widest text-[10px] w-full text-center" numberOfLines={1}>{t('details.loadingMatchData')}</Text>
                </View>
            );
        }

        if (!matchDetails) {
            return (
                <View className="py-20 items-center">
                    <Ionicons name="alert-circle-outline" size={48} color="#71717A" />
                    <Text className="text-muted-foreground mt-2">{error || t('details.noDetailsAvailable')}</Text>
                </View>
            );
        }

        if (isEditMode && !isCancelled) {
            return renderEditMode();
        }

        const winner = getWinnerSide();
        const homeAvatar = matchDetails.homeUserAvatarUrl || matchDetails.HomeUserAvatarUrl || '';
        const awayAvatar = matchDetails.awayUserAvatarUrl || matchDetails.AwayUserAvatarUrl || '';

        return (
            <View>
                <ResultBoard
                    className="mx-5 mt-4 mb-5"
                    home={{ ...homeIdentity, userId: matchDetails.homeUserId, avatarUrl: homeAvatar }}
                    away={{ ...awayIdentity, userId: matchDetails.awayUserId, avatarUrl: awayAvatar }}
                    // A no-show has no score to show — the DTO reports 0:0 (see getWinnerSide).
                    homeScore={isNoShow ? null : matchDetails.homeUserScore}
                    awayScore={isNoShow ? null : matchDetails.awayUserScore}
                    winner={winner}
                    tone={isNoShow ? 'noShow' : 'final'}
                    label={isNoShow ? t('details.noShowHeading') : t('details.finalScore')}
                    note={isNoShow ? t('details.nobodyPlayed') : null}
                    reserveNicknameSpace={pairingHasNickname}
                    onPressSide={navigateToProfile}
                >
                    {/* The big number is the deciding series' tally — without the games behind it,
                        "2 : 1" says nothing about what was played. */}
                    <SeriesBreakdown className="mt-5" games={reportedGames} format={seriesFormat} />
                </ResultBoard>

                {/* What the result was verified with — the record an organizer reviews after the fact. */}
                {showVerification && (
                    <ResultVerificationCard
                        className="mx-5 mb-5"
                        panel={verification.panel}
                        isLoading={verification.isLoading}
                        currentUserId={user?.id}
                        allowVerify={verificationPresentation.canStart}
                        slots={verificationSlots}
                        onVerify={target => { setVerificationTarget(target); setShowVerifySheet(true); }}
                        onOpenEvidence={setPreviewItem}
                        onOpenProfile={navigateToProfile}
                    />
                )}

                {/* Evidence Gallery — same collapsed row as the reporting view; with nothing attached it
                    just says so. */}
                <EvidenceSection
                    className="mx-5 mb-5"
                    uploadedCount={matchDetails.evidenceItems?.length ?? 0}
                    expired={matchDetails.evidenceExpired}
                    open={isEvidenceOpen}
                    onToggle={setIsEvidenceOpen}
                >
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        {(matchDetails.evidenceItems ?? []).map((item, idx) => (
                            <EvidenceThumb
                                key={idx}
                                item={item}
                                width={144}
                                height={192}
                                className="mr-3"
                                onPress={() => setPreviewItem(item)}
                            />
                        ))}
                    </ScrollView>
                </EvidenceSection>

                {/* Edit / Delete Result */}
                {canEditResult && (
                    <View className="mx-5 mb-6">
                        {error && (
                            <View className="bg-red-500/10 p-3 rounded-2xl border border-red-500/20 mb-3">
                                <Text className="text-red-400 text-sm text-center font-medium">{error}</Text>
                            </View>
                        )}
                        <View className="flex-row" style={{ gap: 10 }}>
                            <Pressable
                                onPress={handleEditResult}
                                accessibilityRole="button"
                                className="flex-1 h-12 flex-row items-center justify-center gap-2 px-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.08] active:opacity-70"
                            >
                                <Ionicons name="create-outline" size={17} color={COLORS.primaryBright} />
                                <Text className="shrink text-[14px] font-bold text-emerald-300" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                                    {isNoShow ? t('details.enterResult') : t('details.editResult')}
                                </Text>
                            </Pressable>
                            <Pressable
                                onPress={handleDeleteResult}
                                disabled={isDeletingResult}
                                accessibilityRole="button"
                                className="flex-1 h-12 flex-row items-center justify-center gap-2 px-3 rounded-2xl border border-red-500/25 bg-red-500/[0.07] active:opacity-70"
                            >
                                {isDeletingResult ? (
                                    <ActivityIndicator size="small" color="#F87171" />
                                ) : (
                                    <>
                                        <Ionicons name={isNoShow ? 'arrow-undo-outline' : 'trash-outline'} size={17} color="#F87171" />
                                        <Text className="shrink text-[14px] font-bold text-red-400" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                                            {isNoShow ? t('details.undoNoShow') : t('details.deleteResultBtn')}
                                        </Text>
                                    </>
                                )}
                            </Pressable>
                        </View>
                    </View>
                )}
            </View>
        );
    };

    const renderEditMode = () => {
        if (!matchDetails) return null;

        const homeAvatar = matchDetails.homeUserAvatarUrl || matchDetails.HomeUserAvatarUrl || '';
        const awayAvatar = matchDetails.awayUserAvatarUrl || matchDetails.AwayUserAvatarUrl || '';

        return (
            <View className="mx-5 mt-4">
                {/* Edit Header */}
                <View className="items-center mb-5">
                    <View className="bg-warning/10 px-4 py-1.5 rounded-full border border-warning/20">
                        <Text className="text-[9px] font-black text-warning uppercase tracking-[3px]">
                            {isNoShow ? t('details.enteringResult') : t('details.editingResult')}
                        </Text>
                    </View>
                    <Text className="text-[10px] text-slate-500 mt-2 font-bold">
                        {isNoShow ? t('details.replacesTheNoShow') : isHubOwner ? t('details.hubOwnerPrivileges') : t('details.fixYourScore')}
                    </Text>
                </View>

                {error && (
                    <View className="bg-red-500/10 p-4 rounded-2xl mb-4 border border-red-500/20">
                        <Text className="text-red-400 text-sm text-center font-medium">{error}</Text>
                    </View>
                )}

                {/* Score Input Card — a series is entered game by game, a single game keeps the
                    original two-input layout. */}
                {isSeriesMatch ? (
                    <View className="mb-5">
                        <SeriesScoreEntry
                            key={`edit-${matchId}-${entrySeedGames.length}-${seriesFormat.bestOf}`}
                            leftName={homeIdentity.username}
                            leftNickname={homeIdentity.nickname}
                            leftAvatarUrl={homeAvatar}
                            rightName={awayIdentity.username}
                            rightNickname={awayIdentity.nickname}
                            rightAvatarUrl={awayAvatar}
                            format={seriesFormat}
                            allowTiebreak={!!matchDetails.allowsTieBreak}
                            initialGames={entrySeedGames}
                            draftRef={seriesDraft}
                            onFocusInput={row => scrollRowIntoView(mainScrollViewRef.current, row, mainScrollY.current)}
                            onChange={(games, outcome, complete) => {
                                setSeriesGames(games);
                                setSeriesOutcome(outcome);
                                setIsSeriesComplete(complete);
                            }}
                        />
                    </View>
                ) : (
                <View className="bg-[#111827]/60 rounded-[28px] border border-white/[0.06] p-5 mb-5">
                    <View className="flex-row items-center justify-center gap-4">
                        <View className="flex-1 items-center gap-3">
                            <PlayerAvatar src={homeAvatar} name={homeIdentity.username} size="lg" className="rounded-2xl border-0" />
                            <PlayerIdentity
                                username={homeIdentity.username}
                                nickname={homeIdentity.nickname}
                                countryFlag={homeIdentity.countryFlag}
                                countryName={homeIdentity.countryName}
                                tone="home"
                                reserveNicknameSpace={pairingHasNickname}
                            />
                            <TextInput
                                className="bg-white/5 w-20 h-14 rounded-2xl text-center text-2xl font-black text-white border border-white/10"
                                placeholder="0"
                                placeholderTextColor="#334155"
                                keyboardType="numeric"
                                value={homeScore}
                                onChangeText={(val) => setHomeScore(val.replace(/[^0-9]/g, ''))}
                            />
                        </View>
                        {/* Bottom-anchored so the chip centers on the score inputs (h-14), not on the whole column */}
                        <View className="w-10 items-center justify-end self-stretch">
                            <View className="h-14 justify-center">
                                <View className="bg-white/5 py-1 px-2.5 rounded-lg border border-white/10">
                                    <Text className="text-[8px] text-slate-500 font-black uppercase tracking-widest">VS</Text>
                                </View>
                            </View>
                        </View>
                        <View className="flex-1 items-center gap-3">
                            <PlayerAvatar src={awayAvatar} name={awayIdentity.username} size="lg" className="rounded-2xl border-0" />
                            <PlayerIdentity
                                username={awayIdentity.username}
                                nickname={awayIdentity.nickname}
                                countryFlag={awayIdentity.countryFlag}
                                countryName={awayIdentity.countryName}
                                tone="away"
                                reserveNicknameSpace={pairingHasNickname}
                            />
                            <TextInput
                                className="bg-white/5 w-20 h-14 rounded-2xl text-center text-2xl font-black text-white border border-white/10"
                                placeholder="0"
                                placeholderTextColor="#334155"
                                keyboardType="numeric"
                                value={awayScore}
                                onChangeText={(val) => setAwayScore(val.replace(/[^0-9]/g, ''))}
                            />
                        </View>
                    </View>
                </View>
                )}

                {/* Evidence Section */}
                <View className="mb-5">
                    <View className="flex-row items-center justify-between mb-3">
                        <View className="flex-row items-center gap-2">
                            <View className="w-7 h-7 rounded-xl bg-indigo-500/10 items-center justify-center">
                                <Ionicons name="images-outline" size={14} color="#818CF8" />
                            </View>
                            <Text className="text-[11px] font-black text-white uppercase tracking-[2px]">{t('details.evidence')}</Text>
                        </View>
                        <Pressable onPress={pickImages} className="flex-row items-center bg-primary/10 px-3 py-2 rounded-xl border border-primary/20 active:opacity-70">
                            <Ionicons name="add" size={14} color="#10B981" />
                            <Text className="text-[10px] font-black text-primary ml-1.5 uppercase tracking-wider" numberOfLines={1}>{t('details.addEvidence')}</Text>
                        </Pressable>
                    </View>
                    {isPreparingMedia ? (
                        <View className="h-20 border border-dashed border-white/10 rounded-2xl items-center justify-center bg-white/[0.02]">
                            <ActivityIndicator size="small" color="#818CF8" />
                            <Text className="text-[10px] text-slate-500 mt-1.5 font-bold">
                                {t('details.compressingVideoProgress', { percent: Math.round(compressionProgress * 100) })}
                            </Text>
                        </View>
                    ) : selectedImages.length > 0 ? (
                        <PendingEvidenceStrip files={selectedImages} onRemove={removeImage} />
                    ) : (
                        <Pressable onPress={pickImages} className="h-20 border border-dashed border-white/10 rounded-2xl items-center justify-center bg-white/[0.02]">
                            <Ionicons name="images-outline" size={22} color="#334155" />
                            <Text className="text-[10px] text-slate-600 mt-1 font-bold">{t('details.noPhotosSelected')}</Text>
                        </Pressable>
                    )}
                </View>

                {/* Action Buttons */}
                <View className="flex-row gap-3 mb-6">
                    <Pressable
                        onPress={handleCancelEdit}
                        className="flex-1 bg-white/5 rounded-2xl py-4 items-center border border-white/[0.06] active:opacity-70"
                    >
                        <Text className="text-sm font-black text-slate-400 uppercase tracking-wider w-full text-center" numberOfLines={1}>{tCommon('cancel')}</Text>
                    </Pressable>
                    <Pressable
                        onPress={handleSubmitEdit}
                        className="flex-1 bg-primary rounded-2xl py-4 items-center active:opacity-80"
                    >
                        {isSubmitting ? (
                            <ActivityIndicator size="small" color="#0F172A" />
                        ) : (
                            <Text className="text-sm font-black text-primary-foreground uppercase tracking-wider w-full text-center" numberOfLines={1}>{tCommon('save')}</Text>
                        )}
                    </Pressable>
                </View>
            </View>
        );
    };

    const renderPendingProposalCard = () => {
        if (!matchDetails) return null;
        const homeAvatar = matchDetails.homeUserAvatarUrl || matchDetails.HomeUserAvatarUrl || '';
        const awayAvatar = matchDetails.awayUserAvatarUrl || matchDetails.AwayUserAvatarUrl || '';
        const phs = matchDetails.proposedHomeScore ?? 0;
        const pas = matchDetails.proposedAwayScore ?? 0;

        // Whose name to display as "reported by" — fall back to the side label so the screen
        // is never blank if the proposer profile didn't load.
        const proposerIsHome = proposedByUserId?.toLowerCase() === matchDetails.homeUserId?.toLowerCase();
        // Username, matching the primary line of the pairing right below this sentence.
        const proposerName = proposerIsHome
            ? homeIdentity.username
            : awayIdentity.username;

        const showEdit = (isProposer || isPrivileged) && !isEditingProposal;

        return (
            <View className="mb-5">
                {error && (
                    <View className="bg-red-500/10 p-3 rounded-2xl mb-3 border border-red-500/20">
                        <Text className="text-red-400 text-sm text-center font-medium">{error}</Text>
                    </View>
                )}
                <ResultBoard
                    home={{ ...homeIdentity, userId: matchDetails.homeUserId, avatarUrl: homeAvatar }}
                    away={{ ...awayIdentity, userId: matchDetails.awayUserId, avatarUrl: awayAvatar }}
                    homeScore={phs}
                    awayScore={pas}
                    winner={null}
                    tone="proposed"
                    label={isProposer ? t('details.awaitingApprovalHeading') : t('details.resultReported')}
                    note={isProposer ? t('details.opponentMustConfirm') : t('details.proposerReported', { name: proposerName })}
                    reserveNicknameSpace={pairingHasNickname}
                    onPressSide={navigateToProfile}
                >
                    {/* The games behind the proposed headline. Approving is a judgement on what was
                        played, so the same breakdown the settled result gets belongs here too —
                        otherwise the decision is made on a single number. */}
                    <SeriesBreakdown className="mt-5" games={proposedGames} format={seriesFormat} tone="proposed" />

                    {(canDecideOnProposal || showEdit) && (
                        <View className="flex-row mt-5" style={{ gap: 10 }}>
                            {canDecideOnProposal && (
                                <Pressable
                                    onPress={handleRejectProposal}
                                    disabled={isRejecting || isApproving}
                                    accessibilityRole="button"
                                    className="flex-1 h-12 rounded-2xl items-center justify-center px-2 border border-red-500/25 bg-red-500/[0.08] active:opacity-70"
                                >
                                    {isRejecting ? (
                                        <ActivityIndicator size="small" color="#F87171" />
                                    ) : (
                                        <Text className="text-[14px] font-bold text-red-400" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('details.reject')}</Text>
                                    )}
                                </Pressable>
                            )}
                            {showEdit && (
                                <Pressable
                                    onPress={() => {
                                        setHomeScore(String(phs ?? ''));
                                        setAwayScore(String(pas ?? ''));
                                        setIsEditingProposal(true);
                                    }}
                                    accessibilityRole="button"
                                    className="flex-1 h-12 rounded-2xl items-center justify-center px-2 border border-amber-400/30 bg-amber-500/[0.08] active:opacity-70"
                                >
                                    <Text className="text-[14px] font-bold text-amber-300" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{tCommon('edit')}</Text>
                                </Pressable>
                            )}
                            {canDecideOnProposal && (
                                <Pressable
                                    onPress={handleApproveProposal}
                                    disabled={isApproving || isRejecting}
                                    accessibilityRole="button"
                                    className="flex-1 h-12 rounded-2xl items-center justify-center px-2 bg-primary active:opacity-80"
                                >
                                    {isApproving ? (
                                        <ActivityIndicator size="small" color="#0F172A" />
                                    ) : (
                                        <Text className="text-[14px] font-black text-primary-foreground" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('details.approve')}</Text>
                                    )}
                                </Pressable>
                            )}
                        </View>
                    )}
                </ResultBoard>
            </View>
        );
    };

    const renderScheduledMatch = () => {
        const homeAvatar = matchDetails?.homeUserAvatarUrl || matchDetails?.HomeUserAvatarUrl || '';
        const awayAvatar = matchDetails?.awayUserAvatarUrl || matchDetails?.AwayUserAvatarUrl || '';

        // Spectators still get the evidence section (read-only) — only the pickers are gated.
        const canAttachEvidence = isParticipant || isPrivileged;
        const uploadedEvidence = matchDetails?.evidenceItems ?? [];
        const uploadedEvidenceCount = uploadedEvidence.length;

        // While a proposal is pending we hide the manual submit form so the proposal card alone
        // drives the decision. Anyone with the right to act (proposer, opponent, admin/owner)
        // can open the form via the "Edit" button on the card.
        const submitFormSuppressed = hasPendingProposal && !isEditingProposal;

        return (
            <View className="mx-5 mt-4">
                {/* Kick-off + round deadline. Outside the submit form on purpose — a pending
                    proposal hides the form, but "when is this due" still has to be readable. */}
                <MatchTimingStrip
                    className="mb-5"
                    matchTimeIso={confirmedTimeIso || matchDetails?.scheduledTime}
                    matchTimeText={confirmedTime || scheduledTime}
                    deadline={localDeadline}
                    // Until the details land we genuinely don't know the deadline — say so
                    // instead of flashing "Not set" on every open.
                    isLoading={isLoadingDetails || !matchDetails}
                />

                {/* Ready check — who has turned up, and how long the missing side has left. Sits under
                    the kick-off so the two times are read together. */}
                {checkInLive && (
                    <MatchCheckInPanel
                        className="mb-5"
                        matchId={matchId}
                        enabled
                        scheduledTimeIso={confirmedTimeIso || matchDetails?.scheduledTime}
                        state={checkInState}
                        graceMinutes={matchDetails?.checkInGraceMinutes}
                        isHome={isHome ? true : isAway ? false : null}
                        homeLabel={homeIdentity.username || t('checkIn.homeSide')}
                        awayLabel={awayIdentity.username || t('checkIn.awaySide')}
                        onCheckedIn={setCheckInOverride}
                    />
                )}

                {/* Result verification — above the result it gates, and above a pending proposal too:
                    whether the reported score is backed by a verified recording is part of deciding it. */}
                {showVerification && (
                    <ResultVerificationCard
                        className="mb-5"
                        panel={verification.panel}
                        isLoading={verification.isLoading}
                        currentUserId={user?.id}
                        allowVerify={verificationPresentation.canStart}
                        slots={verificationSlots}
                        onVerify={target => { setVerificationTarget(target); setShowVerifySheet(true); }}
                        onOpenEvidence={setPreviewItem}
                        onOpenProfile={navigateToProfile}
                    />
                )}

                {/* Pending proposal card — hidden while the user is editing so the edit form gets the full stage. */}
                {hasPendingProposal && !isEditingProposal && renderPendingProposalCard()}

                {submitFormSuppressed ? null : (
                <>
                {/* Edit-mode banner */}
                {isEditingProposal && (
                    <View className="mb-5">
                        <View className="bg-warning/[0.08] rounded-[24px] border border-warning/20 p-4 flex-row items-center gap-3">
                            <View className="w-10 h-10 rounded-2xl bg-warning/15 items-center justify-center">
                                <Ionicons name="create-outline" size={18} color="#F59E0B" />
                            </View>
                            <View className="flex-1">
                                <Text className="text-[10px] font-black text-warning uppercase tracking-[2px]">
                                    {isPrivileged && !isProposer ? t('details.editAndFinalize') : t('details.editingYourReport')}
                                </Text>
                                <Text className="text-[11px] text-slate-400 mt-0.5">
                                    {isPrivileged && !isProposer
                                        ? t('details.overwriteProposal')
                                        : t('details.updateAndNotify')}
                                </Text>
                            </View>
                        </View>
                    </View>
                )}

                {/* Score reporting */}
                <View className="bg-[#111827]/60 rounded-[28px] border border-white/[0.06] p-5 mb-5">
                    {error && !hasPendingProposal && (
                        <View className="bg-red-500/10 p-3 rounded-2xl mb-4 border border-red-500/20">
                            <Text className="text-red-400 text-sm text-center font-medium">{error}</Text>
                        </View>
                    )}

                    {/* A tiebreak-pending match already has its main series in — say why more games
                        are being asked for before the form does. */}
                    {isTieBreakPending && (
                        <View className="flex-row items-center gap-3 mb-4 p-3.5 rounded-2xl bg-warning/[0.08] border border-warning/20">
                            <Ionicons name="flash" size={16} color="#F59E0B" />
                            <View className="flex-1">
                                <Text className="text-[10px] font-black text-warning uppercase tracking-[2px]">{t('details.tiebreakNeeded')}</Text>
                                <Text className="text-[11px] text-slate-400 mt-0.5">
                                    {t('details.tiebreakNeededBody')}
                                </Text>
                            </View>
                        </View>
                    )}

                    {/* Players & Score Input — game by game for a series, one line for a single game.
                        Held back until the details arrive: the format is what decides which of the
                        two forms is correct, and swapping one for the other mid-view reads as the
                        modal reopening itself. */}
                    {isLoadingDetails ? (
                        <View className="py-10 items-center justify-center">
                            <ActivityIndicator size="small" color="#10B981" />
                        </View>
                    ) : isSeriesMatch ? (
                        <SeriesScoreEntry
                            key={`report-${matchId}-${entrySeedGames.length}-${seriesFormat.bestOf}`}
                            leftName={effectiveHome?.username || t('details.homeSide')}
                            leftNickname={homeIdentity.nickname}
                            leftAvatarUrl={homeAvatar}
                            rightName={effectiveAway?.username || opponentName || t('details.awaySide')}
                            rightNickname={awayIdentity.nickname}
                            rightAvatarUrl={awayAvatar}
                            format={seriesFormat}
                            allowTiebreak={!!matchDetails?.allowsTieBreak}
                            initialGames={entrySeedGames}
                            editable={canSubmit}
                            // Only from the result on record, never from a pending proposal's games.
                            openTiebreak={reportedGames.length > 0}
                            onFocusInput={row => scrollRowIntoView(mainScrollViewRef.current, row, mainScrollY.current)}
                            onChange={(games, outcome, complete, isNew) => {
                                setSeriesGames(games);
                                setSeriesOutcome(outcome);
                                setIsSeriesComplete(complete);
                                setSeriesHasNewGames(isNew);
                            }}
                        />
                    ) : (
                    <View className="flex-row items-center justify-center gap-4">
                        <View className="flex-1 items-center gap-3">
                            <PlayerAvatar src={homeAvatar} name={effectiveHome?.username || t('details.homeSide')} size="lg" className="rounded-2xl border-0" />
                            <PlayerIdentity
                                username={effectiveHome?.username || t('details.homeSide')}
                                nickname={homeIdentity.nickname}
                                countryFlag={homeIdentity.countryFlag}
                                countryName={homeIdentity.countryName}
                                tone="home"
                                reserveNicknameSpace={pairingHasNickname}
                            />
                            <TextInput
                                className={cn("bg-white/5 w-20 h-14 rounded-2xl text-center text-2xl font-black text-white border border-white/10", !canSubmit && "opacity-40")}
                                placeholder="0"
                                placeholderTextColor="#334155"
                                keyboardType="numeric"
                                value={homeScore}
                                onChangeText={(val) => setHomeScore(val.replace(/[^0-9]/g, ''))}
                                editable={canSubmit}
                            />
                        </View>
                        {/* Bottom-anchored so the chip centers on the score inputs (h-14), not on the whole column */}
                        <View className="w-10 items-center justify-end self-stretch">
                            <View className="h-14 justify-center">
                                <View className="bg-white/5 py-1 px-2.5 rounded-lg border border-white/10">
                                    <Text className="text-[8px] text-slate-500 font-black uppercase tracking-widest">VS</Text>
                                </View>
                            </View>
                        </View>
                        <View className="flex-1 items-center gap-3">
                            <PlayerAvatar src={awayAvatar} name={effectiveAway?.username || opponentName || t('details.awaySide')} size="lg" className="rounded-2xl border-0" />
                            <PlayerIdentity
                                username={effectiveAway?.username || opponentName || t('details.awaySide')}
                                nickname={awayIdentity.nickname}
                                countryFlag={awayIdentity.countryFlag}
                                countryName={awayIdentity.countryName}
                                tone="away"
                                reserveNicknameSpace={pairingHasNickname}
                            />
                            <TextInput
                                className={cn("bg-white/5 w-20 h-14 rounded-2xl text-center text-2xl font-black text-white border border-white/10", !canSubmit && "opacity-40")}
                                placeholder="0"
                                placeholderTextColor="#334155"
                                keyboardType="numeric"
                                value={awayScore}
                                onChangeText={(val) => setAwayScore(val.replace(/[^0-9]/g, ''))}
                                editable={canSubmit}
                            />
                        </View>
                    </View>
                    )}
                </View>

                {/* Action Buttons */}
                <View className="flex-row gap-3 mb-4">
                    {isEditingProposal ? (
                        <Pressable
                            onPress={() => { setIsEditingProposal(false); setHomeScore(''); setAwayScore(''); setError(null); }}
                            className="flex-1 bg-white/5 rounded-2xl py-4 items-center border border-white/[0.06] active:opacity-70"
                        >
                            <Text className="text-sm font-black text-slate-400 uppercase tracking-wider w-full text-center" numberOfLines={1}>{tCommon('cancel')}</Text>
                        </Pressable>
                    ) : (
                        <Pressable
                            onPress={() => { setHomeScore(''); setAwayScore(''); setError(null); setSelectedImages([]); }}
                            className="flex-1 bg-white/5 rounded-2xl py-4 items-center border border-white/[0.06] active:opacity-70"
                        >
                            <Text className="text-sm font-black text-slate-400 uppercase tracking-wider w-full text-center" numberOfLines={1}>{t('details.clear')}</Text>
                        </Pressable>
                    )}
                    <Pressable
                        onPress={async () => { await handleSubmitResult(); setIsEditingProposal(false); }}
                        disabled={(isRoundLocked && !isHubOwner) || !canSubmit || checkInBlocksReport || verificationBlocks}
                        className={cn(
                            "flex-1 rounded-2xl py-4 items-center active:opacity-80",
                            ((isRoundLocked && !isHubOwner) || !canSubmit || checkInBlocksReport || verificationBlocks) ? "bg-white/5 border border-white/[0.06]" : "bg-primary"
                        )}
                    >
                        {isSubmitting ? (
                            <ActivityIndicator size="small" color={canSubmit ? "#0F172A" : "#71717A"} />
                        ) : (
                            <Text numberOfLines={1} className={cn(
                                "text-sm font-black uppercase tracking-wider w-full text-center",
                                ((isRoundLocked && !isHubOwner) || !canSubmit || checkInBlocksReport || verificationBlocks) ? "text-slate-500" : "text-primary-foreground"
                            )}>
                                {(isRoundLocked && !isHubOwner)
                                    ? t('details.locked')
                                    : !canSubmit
                                        ? t('details.viewOnly')
                                        : checkInBlocksReport
                                            ? t('checkIn.blockedShort')
                                            : verificationBlocks
                                            ? t('verification.blockedShort')
                                            : isEditingProposal
                                                ? t('details.updateReport')
                                                : (approvalRequired && !isPrivileged ? t('details.report') : t('details.submit'))}
                            </Text>
                        )}
                    </Pressable>
                </View>

                </>
                )}

                {/* Double Walkover — admin/owner only. Both players no-showed: elimination matches
                    close with no winner and their opponent advances; group/league/Swiss fixtures
                    close as a no-show double forfeit (no points either way). The subtitle doubles
                    as the in-place tooltip (no hover on mobile). */}
                {canDoubleWalkover && (
                    <View className="mb-5">
                        <View className="h-px bg-white/[0.08] mb-4" />
                        <Pressable
                            onPress={handleDoubleWalkover}
                            disabled={isApplyingWalkover}
                            className="bg-warning/10 border border-warning/25 rounded-2xl py-3.5 items-center flex-row justify-center gap-2 active:opacity-70"
                        >
                            {isApplyingWalkover ? (
                                <ActivityIndicator size="small" color="#F59E0B" />
                            ) : (
                                <>
                                    <Ionicons name="play-skip-forward-outline" size={16} color="#F59E0B" />
                                    <Text className="text-sm font-black text-warning uppercase tracking-wider" numberOfLines={1}>{t('details.doubleWalkoverBtn')}</Text>
                                </>
                            )}
                        </Pressable>
                        <Text className="text-[11px] text-slate-500 mt-2 text-center px-2 leading-4">
                            {matchDetails?.isTeamSub
                                ? t('details.dwHintGame')
                                : isEliminationMatch
                                    ? t('details.dwHintElimination')
                                    : t('details.dwHintDefault')}
                        </Text>
                    </View>
                )}

                {/* Evidence — one collapsed row holding both what's already attached (either side can
                    verify a proposal from it) and the picker. Open it costs ~200px, which used to
                    push the admin-help card off screen. */}
                {(canAttachEvidence || uploadedEvidenceCount > 0) && (
                    <EvidenceSection
                        className="mb-5"
                        uploadedCount={uploadedEvidenceCount}
                        pendingCount={selectedImages.length}
                        onAdd={canAttachEvidence ? pickImages : undefined}
                        open={isEvidenceOpen}
                        onToggle={setIsEvidenceOpen}
                    >
                        {uploadedEvidenceCount > 0 && (
                            <View className={cn(canAttachEvidence && "mb-4")}>
                                <Text className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">{t('details.uploaded')}</Text>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                                    {uploadedEvidence.map((item, idx) => (
                                        <EvidenceThumb
                                            key={idx}
                                            item={item}
                                            className="mr-3"
                                            onPress={() => setPreviewItem(item)}
                                        />
                                    ))}
                                </ScrollView>
                            </View>
                        )}

                        {canAttachEvidence && (isPreparingMedia ? (
                            <View className="h-20 border border-dashed border-white/10 rounded-2xl items-center justify-center bg-white/[0.02]">
                                <ActivityIndicator size="small" color="#818CF8" />
                                <Text className="text-[10px] text-slate-500 mt-1.5 font-bold">
                                    {t('details.compressingVideoProgress', { percent: Math.round(compressionProgress * 100) })}
                                </Text>
                            </View>
                        ) : selectedImages.length > 0 ? (
                            <PendingEvidenceStrip files={selectedImages} onRemove={removeImage} onAdd={pickImages} />
                        ) : (
                            <Pressable onPress={pickImages} className="h-20 border border-dashed border-white/10 rounded-2xl items-center justify-center bg-white/[0.02]">
                                <Ionicons name="images-outline" size={22} color="#334155" />
                                <Text className="text-[10px] text-slate-600 mt-1 font-bold">{t('details.tapToAddScreenshots')}</Text>
                            </Pressable>
                        ))}

                        {canAttachEvidence && selectedImages.length > 0 && submitFormSuppressed && (
                            <Pressable
                                onPress={handleUploadOnly}
                                className="mt-3 bg-indigo-500/10 rounded-2xl py-3 items-center border border-indigo-500/20 flex-row justify-center gap-2 active:opacity-70"
                            >
                                {isUploadingEvidence ? (
                                    <ActivityIndicator size="small" color="#818CF8" />
                                ) : (
                                    <>
                                        <Ionicons name="cloud-upload-outline" size={14} color="#818CF8" />
                                        <Text className="text-xs font-black text-indigo-400 uppercase tracking-wider" numberOfLines={1}>{t('details.uploadEvidence')}</Text>
                                    </>
                                )}
                            </Pressable>
                        )}
                    </EvidenceSection>
                )}
            </View>
        );
    };

    // Reset before committing a frame for another match, while keeping the native Modal instance.
    // An effect alone runs after paint and can expose the previous game's actions under new names.
    const [stateMatchId, setStateMatchId] = useState(matchId);
    if (stateMatchId !== matchId) {
        setStateMatchId(matchId);
        setMatchDetails(null); setDetailsSettledFor(null); setIsLoadingDetails(true);
        setHomeScore(''); setAwayScore(''); setSelectedImages([]); setError(null);
        setIsEditMode(false); setIsEditingProposal(false); setCheckInOverride(null);
        setSeriesGames([]); setSeriesOutcome(null); setIsSeriesComplete(false); setSeriesHasNewGames(true);
        setShowResolveHelpPrompt(false); setShowVerifySheet(false);
        setStreams([]); setAdminAvailability(null);
        setMySlots(myAvailability); setOpponentSlots(opponentAvailability);
        setConfirmedTime(scheduledTime); setConfirmedTimeIso(undefined); setLocalDeadline(deadline);
        setCurrentStatus(status); setActiveTab(defaultTab); setTabOrder(['match']);
        setCalendarRequested(false);
    }
    const seeded = !!home?.username || !!away?.username;
    const { holding, preview } = matchPresentation({
        seeded, hasDetails: !!matchDetails, settled: detailsSettledFor === matchId,
        loading: isLoadingDetails, contextReady: !holdUntilReady || contextReady,
    });

    if (!presence.rendered) return null;

    return (
        <Modal
            animationType="slide"
            transparent={false}
            visible={visible}
            onDismiss={presence.onDismiss}
            onRequestClose={() => {
                // The Verify Result sheet is an overlay inside this window, not a Modal of its own, so
                // Android's back key arrives here — it closes the sheet, not the match under it.
                if (showVerifySheet) {
                    setShowVerifySheet(false);
                    return;
                }
                onClose();
            }}
        >
            <View
                className="flex-1 bg-background-deep"
                style={{
                    paddingTop: Math.max(insets.top, 50),
                    paddingBottom: modalBottomPadding,
                }}
            >
                {/* Header — the tournament's violet-and-gold tile, as on the Home match window */}
                <View className="flex-row items-center px-5 pb-4">
                    <LinearGradient
                        colors={['#4C1D95', '#312E81']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                            width: 48,
                            height: 48,
                            borderRadius: 16,
                            marginRight: 14,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderWidth: 1,
                            borderColor: 'rgba(251,191,36,0.35)',
                        }}
                    >
                        <Ionicons name="trophy" size={21} color="#FBBF24" />
                    </LinearGradient>
                    <View className="flex-1 mr-3">
                        <Text
                            className="text-white font-black tracking-tight"
                            style={{ fontSize: 20, lineHeight: 24 }}
                            numberOfLines={2}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                        >
                            {tournamentName}
                        </Text>
                        {!!roundName && (
                            <Text className="text-[12.5px] font-semibold text-slate-400 mt-0.5" numberOfLines={1}>
                                {roundName}
                            </Text>
                        )}
                    </View>
                    {activeTab === 'chat' && showChatTab && chatMute.isMuted !== null && (
                        <Pressable
                            onPress={chatMute.toggle}
                            disabled={chatMute.isSaving}
                            hitSlop={6}
                            accessibilityRole="button"
                            className={cn(
                                'w-10 h-10 rounded-2xl items-center justify-center border mr-2 active:opacity-60',
                                chatMute.isMuted
                                    ? 'bg-warning/10 border-warning/30'
                                    : 'bg-white/[0.05] border-white/10',
                                chatMute.isSaving && 'opacity-50',
                            )}
                        >
                            <Ionicons
                                name={chatMute.isMuted ? 'notifications-off' : 'notifications-outline'}
                                size={18}
                                color={chatMute.isMuted ? '#F59E0B' : '#94A3B8'}
                            />
                        </Pressable>
                    )}
                    <Pressable
                        onPress={onClose}
                        accessibilityRole="button"
                        className="w-10 h-10 rounded-2xl items-center justify-center bg-white/[0.05] border border-white/10 active:opacity-60"
                    >
                        <Ionicons name="close" size={18} color="#94A3B8" />
                    </Pressable>
                </View>

                {/* Hairline under the header, fading out at both ends */}
                <LinearGradient
                    pointerEvents="none"
                    colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ height: 1 }}
                />

                {holding ? (
                    <View className="flex-1 items-center justify-center" accessibilityRole="progressbar">
                        <ActivityIndicator size="large" color="#10B981" />
                    </View>
                ) : error && !matchDetails && !seeded ? (
                    <View className="flex-1 items-center justify-center px-6">
                        <Text className="text-red-400 text-center">{error}</Text>
                        <Button className="mt-6" onPress={() => fetchMatchDetails()} loading={isLoadingDetails}>
                            {t('common:retry')}
                        </Button>
                    </View>
                ) : (
                <>
                <View
                    className="flex-row mx-5 mt-4 mb-2 rounded-2xl p-1"
                    style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)', gap: 4 }}
                >
                    {orderedTabs.map(tab => {
                        const enabled = availableTabs.includes(tab) && (!preview || tab === 'match');
                        const active = activeTab === tab;
                        // Stats wears indigo, as on the Home match window; the rest emerald.
                        const tint = tab === 'insights'
                            ? { glow: '#818CF8', from: 'rgba(129,140,248,0.28)', to: 'rgba(129,140,248,0.10)', text: 'text-indigo-300', icon: '#A5B4FC' }
                            : { glow: '#10B981', from: 'rgba(16,185,129,0.28)', to: 'rgba(16,185,129,0.10)', text: 'text-emerald-300', icon: '#34D399' };
                        return (
                            <Pressable
                                key={tab}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: active, disabled: !enabled }}
                                disabled={!enabled}
                                onPress={() => setActiveTab(tab)}
                                className="flex-1 py-2.5 px-1 items-center justify-center rounded-xl overflow-hidden"
                                style={[
                                    { opacity: enabled ? 1 : 0.4 },
                                    active && { shadowColor: tint.glow, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
                                ]}
                            >
                                {active && (
                                    <LinearGradient
                                        colors={[tint.from, tint.to]}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 0, y: 1 }}
                                        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
                                    />
                                )}
                                <View className="flex-row items-center gap-1.5 max-w-full">
                                    {(tab === 'chat' || tab === 'insights') && (
                                        <Ionicons
                                            name={tab === 'chat' ? 'chatbubbles-outline' : 'pulse'}
                                            size={12}
                                            color={active ? tint.icon : COLORS.slate500}
                                        />
                                    )}
                                    <Text
                                        numberOfLines={1}
                                        adjustsFontSizeToFit
                                        minimumFontScale={0.8}
                                        className={cn(
                                            'shrink font-black uppercase',
                                            orderedTabs.length >= 4 ? 'text-[10px] tracking-wider' : 'text-xs tracking-widest',
                                            active ? tint.text : 'text-slate-500',
                                        )}
                                    >
                                        {tabLabels[tab]}
                                    </Text>
                                    {((tab === 'chat' && adminHelpRequested) || (tab === 'schedule' && scheduleNeedsAttention)) && (
                                        <View className="w-1.5 h-1.5 rounded-full bg-warning" />
                                    )}
                                    {tab === 'stream' && hasLiveStream && (
                                        <View className="flex-row items-center gap-1 bg-red-500/15 px-1.5 py-0.5 rounded-md">
                                            <View className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                            <Text className="text-[8px] text-red-400 font-black">{t('details.liveBadge')}</Text>
                                        </View>
                                    )}
                                </View>
                            </Pressable>
                        );
                    })}
                </View>

                {preview ? (
                    <View className="flex-1 px-5 pt-5">
                        <View className="flex-row items-center justify-between gap-4 rounded-3xl bg-white/5 p-5">
                            {[home, away].map((player, index) => <Pressable key={index} className="flex-1 items-center gap-3"
                                disabled={!player?.userId} onPress={() => player?.userId && navigateToProfile(player.userId)}>
                                <PlayerAvatar name={player?.username || t(index === 0 ? 'details.homeSide' : 'details.awaySide')} size="lg" />
                                <Text className="text-white font-bold text-center">{player?.username || t(index === 0 ? 'details.homeSide' : 'details.awaySide')}</Text>
                            </Pressable>)}
                        </View>
                        {!!scheduledTime && <Text className="text-slate-400 text-center mt-4">{scheduledTime}</Text>}
                        {!!deadline && deadline !== 'TBD' && <Text className="text-slate-400 text-center mt-2">{t('timing.deadline')}: {formatDateTimeShort(deadline)}</Text>}
                        {error ? <View className="items-center mt-6">
                            <Text className="text-red-400 text-center">{error}</Text>
                            <Button className="mt-4" onPress={() => fetchMatchDetails()} loading={isLoadingDetails}>{t('common:retry')}</Button>
                        </View> : <View className="items-center py-8" accessibilityRole="progressbar"><ActivityIndicator size="small" color="#10B981" /></View>}
                    </View>
                ) : (
                <>
                {activeTab === 'insights' && showInsightsTab ? (
                    <View className="flex-1 px-5 pt-2">
                        <MatchInsightsPanel
                            active={visible && activeTab === 'insights'}
                            primary={insightPrimary}
                            opponent={insightOpponent}
                            viewerIsPrimary={isParticipant}
                            onPlayerPress={navigateToProfile}
                        />
                    </View>
                ) : activeTab === 'schedule' && showScheduleTab && adminAvailability ? (
                    <ScrollView
                        keyboardShouldPersistTaps="handled"
                        className="flex-1 px-5 pt-2"
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ paddingBottom: 32 }}
                    >
                        {/* Every other error banner lives in the result tab, which is not on screen
                            here — a failed cancel would otherwise fail silently. */}
                        {error && (
                            <View className="bg-red-500/10 p-3 rounded-2xl mb-3 border border-red-500/20">
                                <Text className="text-red-400 text-sm text-center font-medium">{error}</Text>
                            </View>
                        )}
                        <AdminAvailabilityPanel
                            availability={adminAvailability}
                            // A played match has nothing left to reschedule — read-only.
                            onClearSchedule={effectiveStatus === 'completed' ? undefined : handleClearSchedule}
                            isClearingSchedule={isClearingSchedule}
                        />
                    </ScrollView>
                ) : activeTab === 'stream' && showStreamTab ? (
                    <View className="flex-1 px-5 pt-2">
                        <MatchStreamPanel
                            matchId={matchId}
                            isParticipant={isParticipant}
                            isCompleted={effectiveStatus === 'completed'}
                            currentUserId={user?.id}
                            initialStreams={streams}
                            draftRef={streamDraft}
                            onStreamsChange={setStreams}
                        />
                    </View>
                ) : activeTab === 'chat' && showChatTab ? null : (
                <ScrollView
                    keyboardShouldPersistTaps="handled"
                    ref={mainScrollViewRef}
                    onScroll={e => { mainScrollY.current = e.nativeEvent.contentOffset.y; }}
                    scrollEventThrottle={16}
                    className="flex-1"
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{ paddingBottom: 40 }}
                >
                    {isCancelled && effectiveStatus !== 'completed' ? (
                        <Text className="text-center text-slate-400 py-6">{tCommon('status.cancelled')}</Text>
                    ) : effectiveStatus === 'completed' ? (
                        renderCompletedMatch()
                    ) : (effectiveStatus === 'scheduled' || effectiveStatus === 'ready_phase') ? (
                        renderScheduledMatch()
                    ) : (
                        <View className="flex-1">
                            {currentStatus === 'pending_availability' ? (
                                <View className="flex-1 px-2">
                                    <HourlyAvailabilityPicker
                                        matchId={matchId}
                                        deadline={localDeadline}
                                        opponentName={opponentName}
                                        opponentAvailability={opponentSlots}
                                        initialSlots={mySlots}
                                        draftRef={availabilityDraft}
                                        active={visible}
                                        openRequested={calendarRequested}
                                        onOpenRequestHandled={() => setCalendarRequested(false)}
                                        onSubmit={async (slots: string[], dateTimeSlots: string[]) => {
                                            try {
                                                setIsSubmitting(true);
                                                const payload = {
                                                    matchId: matchId,
                                                    selectedSlots: dateTimeSlots,
                                                };
                                                const response = await authenticatedFetch(ENDPOINTS.SUBMIT_MATCH_AVAILABILITY, {
                                                    method: 'POST',
                                                    body: JSON.stringify(payload),
                                                });
                                                // A rejected submit has to reach the picker so it can
                                                // undo its optimistic state — swallowing it left the
                                                // player sure they had answered when nothing was saved.
                                                if (!response.ok) {
                                                    const text = await response.text().catch(() => '');
                                                    throw new Error(text || t('match:schedule.submitFailed'));
                                                }
                                                if (response.ok) {
                                                    const result = await response.json();
                                                    if (result.data?.confirmedTime) {
                                                        // parseUtcDate, not new Date(): the backend serializes without a
                                                        // Z suffix, so raw parsing reads UTC as local and shifts the time.
                                                        const confirmedDate = parseUtcDate(result.data.confirmedTime);
                                                        setConfirmedTime(confirmedDate.toLocaleString(dateLocale()));
                                                        setConfirmedTimeIso(result.data.confirmedTime);
                                                        setCurrentStatus('scheduled');
                                                    }
                                                    if (onMatchUpdate) onMatchUpdate();
                                                }
                                            } catch (error) {
                                                console.error('Error submitting availability:', error);
                                                throw error;
                                            } finally {
                                                setIsSubmitting(false);
                                            }
                                        }}
                                    />
                                </View>
                            ) : (
                                <View className="py-10 items-center justify-center">
                                    <Text className="text-muted-foreground italic">{t('details.schedulingNotSupported')}</Text>
                                </View>
                            )}
                        </View>
                    )}

                    {/* Admin-help escalation — resolve by its requester or an organizer. */}
                    {(isParticipant || isPrivileged) && matchDetails && (
                        <View className="mx-5 mt-2 mb-6">
                            <AdminHelpSection
                                matchId={matchId}
                                requested={adminHelpRequested}
                                requestedByMe={adminHelpRequestedByMe}
                                isParticipant={isParticipant}
                                canResolve={isPrivileged}
                                onChanged={() => {
                                    fetchMatchDetails();
                                    if (onMatchUpdate) onMatchUpdate();
                                }}
                            />
                        </View>
                    )}
                </ScrollView>
                )}
                <View style={{ flex: 1, paddingBottom: chatKeyboardInset, display: activeTab === 'chat' && showChatTab ? 'flex' : 'none' }}>
                        <MatchChatPanel
                            key={matchId}
                            matchId={matchId}
                            workspace={chatWorkspace}
                            active={visible && activeTab === 'chat' && showChatTab}
                            participantIds={[home?.userId, away?.userId, matchDetails?.homeUserId, matchDetails?.awayUserId]}
                            avatarsByUserId={chatAvatars}
                            readOnly={isChatReadOnly}
                            // Details kept from an earlier opening may predate an organizer switching
                            // the lock, so the chat waits (null) until this opening's load settles.
                            // The server answers the rest: the viewer's side, organizers who are not
                            // playing, and matches that already have a time.
                            requireAvailability={isLoadingDetails
                                ? null
                                : !!matchDetails?.requireAvailabilityForChat && effectiveStatus !== 'completed'}
                            // The calendar is the Match tab's own content while a time is pending;
                            // the slot editor opens straight away.
                            onOpenAvailability={() => { setCalendarRequested(true); setActiveTab('match'); }}
                        />
                    </View>
                </>
                )}
                </>
                )}
            </View>

            {/* Result saved; offer a separate, optional resolution of the help request. */}
            <ConfirmationModal
                visible={showResolveHelpPrompt}
                onDismiss={promptHandoff.onDismiss}
                onClose={closeAfterPrompt}
                onConfirm={confirmResolveHelp}
                title={t(adminHelpRequestedByMe ? 'adminHelp.stillNeedHelpTitle' : 'details.closeHelpTitle')}
                message={adminHelpRequestedByMe
                    ? t('adminHelp.afterResultMessage', { summary: settleSummary })
                    : t('details.closeHelpMessage', { summary: settleSummary, name: adminHelpRequesterName || t('details.aPlayer') })}
                confirmText={t(adminHelpRequestedByMe ? 'adminHelp.problemResolved' : 'details.markResolved')}
                cancelText={t(adminHelpRequestedByMe ? 'adminHelp.stillNeedHelp' : 'details.keepItOpen')}
                isDestructive={false}
                isLoading={isResolvingHelp}
                stacked
            />

            {/* Verify Result: biometric proof, then the recording. An overlay over this window —
                not a Modal of its own, which is what failed on iOS (see VerifyResultSheet). */}
            {!!user?.id && (
                <VerifyResultSheet
                    visible={showVerifySheet && verificationPresentation.canStart}
                    target={verificationTarget}
                    // A server from before per-game proofs takes one for the whole match: no game to name.
                    bestOf={verification.panel?.games.length ? bestOfForSeries(verificationTarget.seriesNumber, seriesFormat) : 1}
                    nextTarget={nextVerificationTarget(verificationSlots)}
                    onContinue={setVerificationTarget}
                    onClose={() => { setShowVerifySheet(false); verification.refresh(); }}
                    matchId={matchId}
                    userId={user.id}
                    opponentName={isAway ? homeIdentity.username : awayIdentity.username}
                    onVerified={record => {
                        verification.recordVerified(record);
                        verification.refresh();
                        // The clip is ordinary evidence as well, so the gallery count moves with it.
                        fetchMatchDetails(true);
                    }}
                />
            )}

            {/* Fullscreen evidence preview — image or clip. */}
            <EvidencePreviewModal item={previewItem} onClose={() => setPreviewItem(null)} />
        </Modal>
    );
}
