// Environment configuration
const IS_PROD = !__DEV__;
const PROD_URL = 'https://codespheresolutions.dev';
// For local development on physical devices, use your computer's local IP
const LOCAL_IP = '192.168.1.15';
const LOCAL_PORT = '5057';
const LOCAL_URL = `http://${LOCAL_IP}:${LOCAL_PORT}`;

export const API_BASE_URL = IS_PROD ? PROD_URL : LOCAL_URL;

export const ENDPOINTS = {
    SET_PASSWORD: `${API_BASE_URL}/api/Auth/setPassword`,
    HUBS: `${API_BASE_URL}/api/Hub/getAll`,
    GET_HUB: (id: string) => `${API_BASE_URL}/api/Hub/${id}`,
    GET_TOURNAMENT_STRUCTURE: (id: string) => `${API_BASE_URL}/api/tournament/${id}/structure`,
    GET_TOURNAMENT_STRUCTURE_V2: (id: string) => `${API_BASE_URL}/api/tournament/${id}/structure/v2`,
    // v3: group-stage matches in team tournaments come back as one Team-vs-Team card per team match
    // (v1/v2 return the per-player sub-matches). Carries the same CanManage/approval fields as v2.
    GET_TOURNAMENT_STRUCTURE_V3: (id: string) => `${API_BASE_URL}/api/tournament/${id}/structure/v3`,
    UPDATE_PROFILE: `${API_BASE_URL}/api/user/update`,
    GET_PLAYER_STATS: (id: string) => `${API_BASE_URL}/api/UserProfile/v2/${id}/stats`,
    GET_HEAD_TO_HEAD: (id: string, opponentId: string) => `${API_BASE_URL}/api/UserProfile/${id}/head-to-head/${opponentId}`,
    USER_SOCIAL: `${API_BASE_URL}/api/UserSocial`,
    GET_USER_INFO: (id: string) => `${API_BASE_URL}/api/UserProfile/${id}/info`,
    // Discord bot account link (OAuth runs fully on the backend; the app just opens authorizeUrl).
    // Link status arrives on GET_USER_INFO as discordUsername + discordDmEnabled.
    DISCORD_LINK_START: `${API_BASE_URL}/api/Discord/link/start`,
    DISCORD_UNLINK: `${API_BASE_URL}/api/Discord/link`,
    DISCORD_DM_ENABLED: `${API_BASE_URL}/api/Discord/dm-enabled`,
    DISCORD_SHOW_ON_PROFILE: `${API_BASE_URL}/api/Discord/show-on-profile`,
    GET_USER_HUBS: (userId: string, pageNumber: number = 0, search: string = "") => `${API_BASE_URL}/api/Hub/user/${userId}/joined?pageNumber=${pageNumber}${search ? `&search=${encodeURIComponent(search)}` : ""}`,
    GET_DISCOVERY_HUBS: (userId: string, pageNumber: number = 0, search: string = "") => `${API_BASE_URL}/api/Hub/user/${userId}/discovery?pageNumber=${pageNumber}${search ? `&search=${encodeURIComponent(search)}` : ""}`,
    GET_PROFILE_TOURNAMENTS: (userId: string, pageNumber: number = 0) => `${API_BASE_URL}/api/UserProfile/${userId}/tournaments?pageNumber=${pageNumber}`,
    GET_PROFILE_MATCHES: (userId: string, pageNumber: number = 0) => `${API_BASE_URL}/api/UserProfile/${userId}/matches?pageNumber=${pageNumber}`,
    CREATE_TOURNAMENT: `${API_BASE_URL}/api/tournament`,
    // v2 of the tournaments feed: same payload as v1 plus tournaments waiting for a scheduled
    // registration opening in the "open" tab. They come back as status 0 with registrationOpensAt
    // set and are rendered as "Opens …" with no join — v1 omits them precisely so already-shipped
    // builds can't offer a Join the server rejects, which is why it stays live on the server.
    GET_USER_TOURNAMENTS_V2: (userId: string, status: number, page: number, pageSize: number = 10) =>
        `${API_BASE_URL}/api/User/${userId}/tournaments/v2?Status=${status}&Page=${page}&PageSize=${pageSize}`,
    GET_TOURNAMENT: (id: string) => `${API_BASE_URL}/api/tournament/${id}`,
    GET_TOURNAMENT_OVERVIEW: (id: string) => `${API_BASE_URL}/api/tournament/${id}/overview`,
    GET_TOURNAMENT_OVERVIEW_V2: (id: string) => `${API_BASE_URL}/api/tournament/${id}/overview/v2`,
    // v3: same as v2 plus HasUserRegistered so the client can render the Join / Registered state
    // without firing a second CHECK_REGISTRATION request on open.
    GET_TOURNAMENT_OVERVIEW_V3: (id: string) => `${API_BASE_URL}/api/tournament/${id}/overview/v3`,
    // Private (invite-only) tournaments. POST { code } → the same payload as overview v3, so the
    // join sheet can preview the tournament before sending the player into it. The code rides in
    // the body to keep it out of URLs; the server rate-limits misses per account.
    RESOLVE_JOIN_CODE: `${API_BASE_URL}/api/tournament/join-code`,
    // Managers only: the private tournament's code, and a fresh one when it has leaked.
    GET_TOURNAMENT_JOIN_CODE: (id: string) => `${API_BASE_URL}/api/tournament/${id}/join-code`,
    REGENERATE_TOURNAMENT_JOIN_CODE: (id: string) => `${API_BASE_URL}/api/tournament/${id}/join-code/regenerate`,
    REGISTER_TOURNAMENT: `${API_BASE_URL}/api/tournamentRegistration`,
    REGISTER_TEAM_IN_TOURNAMENT: (tournamentId: string, teamId: string) => `${API_BASE_URL}/api/tournamentRegistration/tournament/${tournamentId}/team/${teamId}/register`,
    GET_PENDING_REGISTRATIONS: (tournamentId: string) => `${API_BASE_URL}/api/tournamentRegistration/tournament/${tournamentId}/pending`,
    APPROVE_REGISTRATION: `${API_BASE_URL}/api/tournamentRegistration/approve`,
    APPROVE_ALL_REGISTRATIONS: `${API_BASE_URL}/api/tournamentRegistration/approveAll`,
    REJECT_REGISTRATION: `${API_BASE_URL}/api/tournamentRegistration/reject`,
    GET_TOURNAMENT_PARTICIPANTS: (tournamentId: string) => `${API_BASE_URL}/api/TournamentParticipant/tournament/${tournamentId}`,
    REMOVE_PARTICIPANT: (tournamentId: string, userId: string) => `${API_BASE_URL}/api/TournamentParticipant/tournament/${tournamentId}/user/${userId}`,
    // Manager-only participant swap: hand one entrant's spot (seed, group and standings) to another
    // hub member; matches the spot already played stay with the player who played them.
    // Eligibility depends on the format — knockout/Swiss allow it only before the player's first
    // match, league/group formats until a configured share of their fixtures is played, which is
    // why the client asks the backend instead of guessing.
    PARTICIPANT_SWAP_ELIGIBILITY: (tournamentId: string, userId: string) =>
        `${API_BASE_URL}/api/TournamentParticipant/tournament/${tournamentId}/user/${userId}/swap-eligibility`,
    PARTICIPANT_SWAP_CANDIDATES: (tournamentId: string, search: string = '', pageNumber: number = 0) =>
        `${API_BASE_URL}/api/TournamentParticipant/tournament/${tournamentId}/swap-candidates?pageNumber=${pageNumber}${search ? `&search=${encodeURIComponent(search)}` : ''}`,
    SWAP_PARTICIPANT: (tournamentId: string) => `${API_BASE_URL}/api/TournamentParticipant/tournament/${tournamentId}/swap`,
    // Swap with consent: offers the spot to the incoming player, who has to accept it (the plain
    // SWAP_PARTICIPANT above swaps at once and stays only for older builds).
    SEND_SWAP_INVITE: (tournamentId: string) => `${API_BASE_URL}/api/TournamentParticipant/tournament/${tournamentId}/swap-invite`,
    // Tournament invites (solo): a manager invites players, they accept or decline in the app.
    TOURNAMENT_INVITE_CANDIDATES: (tournamentId: string, search: string = '', onlyEligible: boolean = false, pageNumber: number = 0) =>
        `${API_BASE_URL}/api/v2/tournaments/${tournamentId}/invite-candidates?pageNumber=${pageNumber}&onlyEligible=${onlyEligible}${search ? `&search=${encodeURIComponent(search)}` : ''}`,
    TOURNAMENT_INVITES: (tournamentId: string) => `${API_BASE_URL}/api/v2/tournaments/${tournamentId}/invites`,
    MY_TOURNAMENT_INVITE: (tournamentId: string) => `${API_BASE_URL}/api/v2/tournaments/${tournamentId}/my-invite`,
    ACCEPT_TOURNAMENT_INVITE: (inviteId: string) => `${API_BASE_URL}/api/v2/tournament-invites/${inviteId}/accept`,
    DECLINE_TOURNAMENT_INVITE: (inviteId: string) => `${API_BASE_URL}/api/v2/tournament-invites/${inviteId}/decline`,
    CANCEL_TOURNAMENT_INVITE: (inviteId: string) => `${API_BASE_URL}/api/v2/tournament-invites/${inviteId}/cancel`,
    CREATE_BRACKET: `${API_BASE_URL}/api/tournament/createBracket`,
    // Manager-only: what the bracket draw has to fill (modes, bracket size / byes, groups, pots)
    // plus the entrants to place. Read before opening the draw picker.
    BRACKET_DRAW_OPTIONS: (id: string) => `${API_BASE_URL}/api/tournament/${id}/draw/options`,
    // Admin-only: tear the knockout bracket back down (group results kept) so a mistake can be fixed,
    // then re-draw it from the standings on demand.
    RESET_BRACKET: (id: string) => `${API_BASE_URL}/api/tournament/${id}/bracket/reset`,
    DRAW_BRACKET: (id: string) => `${API_BASE_URL}/api/tournament/${id}/bracket/draw`,
    // Admin-only: manually swap two first-round teams' bracket positions (re-seed).
    SWAP_BRACKET: (id: string) => `${API_BASE_URL}/api/tournament/${id}/bracket/swap`,
    REPORT_MATCH_RESULT: `${API_BASE_URL}/api/tournament/matchResult`,
    // v2 reports the whole best-of series game by game. The server derives the headline score and
    // the winner from the games, and can park a level knockout series in TieBreakRequired — neither
    // of which v1 can express, so every series match goes through here.
    REPORT_MATCH_SERIES_RESULT: `${API_BASE_URL}/api/tournament/v2/matchResult`,
    APPROVE_MATCH_RESULT: `${API_BASE_URL}/api/tournament/matchResult/approve`,
    REJECT_MATCH_RESULT: `${API_BASE_URL}/api/tournament/matchResult/reject`,
    REVERT_MATCH_RESULT: `${API_BASE_URL}/api/tournament/matchResult/revert`,
    CASCADE_REVERT_PREVIEW: `${API_BASE_URL}/api/tournament/matchResult/cascadePreview`,
    DOUBLE_WALKOVER: `${API_BASE_URL}/api/tournament/matchResult/doubleWalkover`,
    // Bulk sibling of the above: closes every still-unplayed fixture of ONE round (scoped to its
    // stage) as a double walkover, so a passed deadline doesn't have to be cleared match by match.
    ROUND_WALKOVER: `${API_BASE_URL}/api/tournament/matchResult/roundWalkover`,
    GET_HUB_TOURNAMENTS: (hubId: string, status: number, page: number, pageSize: number = 10) =>
        `${API_BASE_URL}/api/Hub/${hubId}/tournaments?Status=${status}&Page=${page}&PageSize=${pageSize}`,
    FOLLOW_HUB: `${API_BASE_URL}/api/userHub`,
    UNFOLLOW_HUB: (userId: string, hubId: string) => `${API_BASE_URL}/api/userHub/unfollow?userId=${userId}&hubId=${hubId}`,
    UPDATE_HUB: `${API_BASE_URL}/api/hub/update`,
    SUBMIT_MATCH_AVAILABILITY: `${API_BASE_URL}/api/match/availability`,
    GET_HUB_MEMBERS: (id: string) => `${API_BASE_URL}/api/Hub/${id}/members`,
    GET_HUB_MEMBERS_PAGED: (id: string, pageNumber: number = 0, search: string = "") => `${API_BASE_URL}/api/Hub/${id}/members/paged?pageNumber=${pageNumber}${search ? `&search=${encodeURIComponent(search)}` : ""}`,
    GET_MATCH_AVAILABILITY: (matchId: string, userId: string) => `${API_BASE_URL}/api/match/${matchId}/availability/user/${userId}`,
    GET_USER_HOME_MATCHES: (userId: string) => `${API_BASE_URL}/api/match/home/${userId}`,
    CHECK_REGISTRATION: (id: string, userId: string) => `${API_BASE_URL}/api/tournament/${id}/user/${userId}/registred`,
    GET_HUB_ACTIVITY_HOME: `${API_BASE_URL}/api/hubActivity/home`,
    CREATE_HUB: `${API_BASE_URL}/api/hub/create`,
    DELETE_USER_SOCIAL: (id: string) => `${API_BASE_URL}/api/UserSocial/${id}`,
    HUB_SOCIAL: `${API_BASE_URL}/api/HubSocial`,
    DELETE_HUB_SOCIAL: (id: string) => `${API_BASE_URL}/api/HubSocial/${id}`,
    UPDATE_TOURNAMENT: `${API_BASE_URL}/api/tournament/update`,
    SET_ROUND_SCHEDULE: (id: string) => `${API_BASE_URL}/api/tournament/${id}/roundSchedule`,
    // Per-round best-of, the format sibling of SET_ROUND_SCHEDULE. Matches already reported keep
    // the format they were played under; the response says how many were skipped for that reason.
    SET_ROUND_BEST_OF: (id: string) => `${API_BASE_URL}/api/tournament/${id}/roundBestOf`,
    CANCEL_TOURNAMENT: (id: string) => `${API_BASE_URL}/api/tournament/${id}/cancel`,
    HARD_DELETE_TOURNAMENT: (id: string) => `${API_BASE_URL}/api/tournament/${id}/hardDelete`,
    OPEN_REGISTRATION: (id: string) => `${API_BASE_URL}/api/tournament/${id}/openRegistration`,
    CLOSE_REGISTRATION: (id: string) => `${API_BASE_URL}/api/tournament/${id}/closeRegistration`,
    KICK_HUB_MEMBER: (hubId: string, userId: string) => `${API_BASE_URL}/api/Hub/${hubId}/user/${userId}/kick`,
    ADD_HUB_MEMBER: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/members`,
    CHANGE_HUB_MEMBER_ROLE: (hubId: string, userId: string) => `${API_BASE_URL}/api/Hub/${hubId}/members/${userId}`,
    REMOVE_HUB_MEMBER: (hubId: string, userId: string) => `${API_BASE_URL}/api/Hub/${hubId}/members/${userId}`,
    BAN_HUB_MEMBER: (hubId: string, userId: string) => `${API_BASE_URL}/api/Hub/${hubId}/members/${userId}/ban`,
    // Owner-only. Body: { userId }. The target becomes Owner, the caller becomes Admin — from then
    // on only the new owner can transfer it back.
    TRANSFER_HUB_OWNERSHIP: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/transferOwnership`,
    GET_HUB_BANS: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/bans`,
    UNBAN_HUB_MEMBER: (hubId: string, userId: string) => `${API_BASE_URL}/api/Hub/${hubId}/bans/${userId}`,
    REQUEST_HUB_VERIFICATION: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/verification-request`,
    GET_HUB_VERIFICATION_REQUEST: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/verification-request`,
    RESPOND_HUB_VERIFICATION: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/verification-response`,
    REQUEST_HUB_JOIN: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/join-request`,
    CANCEL_HUB_JOIN_REQUEST: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/join-request`,
    GET_HUB_JOIN_REQUESTS: (hubId: string) => `${API_BASE_URL}/api/Hub/${hubId}/join-requests`,
    APPROVE_HUB_JOIN_REQUEST: (requestId: string) => `${API_BASE_URL}/api/Hub/join-request/${requestId}/approve`,
    REJECT_HUB_JOIN_REQUEST: (requestId: string) => `${API_BASE_URL}/api/Hub/join-request/${requestId}/reject`,
    UPLOAD_MATCH_EVIDENCE: (id: string) => `${API_BASE_URL}/api/match/${id}/evidence`,
    GET_MATCH_DETAILS: (id: string) => `${API_BASE_URL}/api/match/${id}/details`,
    // One-shot combined payload: match details + streams + caller availability. Lets the
    // match modal open in one round-trip instead of three back-to-back fetches.
    GET_MATCH_DETAILS_FULL: (id: string) => `${API_BASE_URL}/api/match/${id}/details/full`,
    GET_MATCH_COMMENTS: (matchId: string, take?: number, before?: string) => {
        const qs = [
            take != null ? `take=${take}` : '',
            before ? `before=${encodeURIComponent(before)}` : '',
        ].filter(Boolean).join('&');
        return `${API_BASE_URL}/api/MatchChat/${matchId}/history${qs ? `?${qs}` : ''}`;
    },
    POST_MATCH_COMMENT: (matchId: string) => `${API_BASE_URL}/api/MatchChat/${matchId}`,
    MARK_MATCH_CHAT_READ: (matchId: string) => `${API_BASE_URL}/api/MatchChat/${matchId}/read`,
    // Per-thread mute: GET reads the caller's flag, PUT { muted } sets it. Muting stops push,
    // Discord DMs and the aggregate badge for that match; the thread stays in the inbox.
    MATCH_CHAT_MUTED: (matchId: string) => `${API_BASE_URL}/api/MatchChat/${matchId}/mute`,
    // { lockedUntilAvailability } — asked only in tournaments that keep the chat shut until the
    // player's side has offered hours in the availability calendar.
    MATCH_CHAT_ACCESS: (matchId: string) => `${API_BASE_URL}/api/MatchChat/${matchId}/access`,
    // Per-user notification switches and muted hub/tournament ids (GET / PUT).
    NOTIFICATION_SETTINGS: `${API_BASE_URL}/api/userProfile/notification-settings`,
    NOTIFICATION_SOURCES: (kind: 'hubs' | 'tournaments', page: number, search: string) =>
        `${API_BASE_URL}/api/userProfile/notification-sources?kind=${kind}&page=${page}&search=${encodeURIComponent(search)}`,
    UPLOAD_AVATAR: `${API_BASE_URL}/api/userProfile/avatar`,
    UPLOAD_HUB_AVATAR: (id: string) => `${API_BASE_URL}/api/hub/${id}/avatar`,
    DELETE_HUB: (id: string) => `${API_BASE_URL}/api/hub/${id}`,
    REMOVE_TEAM_FROM_TOURNAMENT: (tournamentId: string, teamId: string) => `${API_BASE_URL}/api/tournamentParticipant/tournament/${tournamentId}/team/${teamId}`,
    DELETE_ACCOUNT: `${API_BASE_URL}/api/Auth`,
    FORGOT_PASSWORD: `${API_BASE_URL}/api/Auth/forgotPassword`,
    // v2: backend never returns the OTP in the body (it's emailed) and always reports success,
    // so we always continue to the OTP entry screen regardless of whether the email is registered.
    FORGOT_PASSWORD_V2: `${API_BASE_URL}/api/Auth/v2/forgotPassword`,
    RESET_PASSWORD: `${API_BASE_URL}/api/Auth/resetPassword`,
    GET_ALL_HUB_ACTIVITY: (pageNumber: number) => `${API_BASE_URL}/api/hubActivity/all?pageNumber=${pageNumber}`,
    // includeSchedule=true adds round-by-round fixture/result pages for group-stage & league
    // tournaments. Omitted by default so the URL stays identical to the legacy call.
    EXPORT_BRACKET_PDF: (id: string, includeSchedule = false) =>
        `${API_BASE_URL}/api/tournament/${id}/export/pdf${includeSchedule ? '?includeSchedule=true' : ''}`,
    // Flat CSV for spreadsheets / scripted ingest. 'standings' = the rankings tables,
    // 'matches' = every fixture with its result. One table per file, so the two are
    // separate downloads rather than one mixed-schema file.
    EXPORT_TOURNAMENT_CSV: (id: string, dataset: 'standings' | 'matches') =>
        `${API_BASE_URL}/api/tournament/${id}/export/csv?dataset=${dataset}`,
    PUSH_TOKEN: `${API_BASE_URL}/api/user/push-token`,
    // Signing out on a phone: this device stops getting the account's notifications.
    RELEASE_PUSH_TOKEN: `${API_BASE_URL}/api/user/push-token/release`,
    // Stored on the profile because push notifications and e-mails are written in the
    // RECIPIENT's language, long after the request that triggered them.
    SET_LANGUAGE: `${API_BASE_URL}/api/user/language`,
    SET_MATCH_SCHEDULED: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/schedule`,
    // Organizer-only undo of a confirmed kick-off: clears the time AND both sides' offered
    // hours, so the match goes back to Pending instead of instantly re-confirming the old overlap.
    CLEAR_MATCH_SCHEDULE: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/schedule/clear`,
    // Ready check: "I'm here" for the caller's side of a scheduled match. Idempotent — the server
    // keeps the first stamp — and answers with the whole check-in state of the match.
    MATCH_CHECK_IN: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/checkin`,

    // ─── Result verification ────────────────────────────────────────────
    // Biometric proof from a registered phone + the recording of the final score, bound into one
    // server record (see lib/resultVerification). The device key is returned by REGISTER only.
    VERIFICATION_REGISTER_DEVICE: `${API_BASE_URL}/api/match/verification/device`,
    VERIFICATION_PANEL: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/verification`,
    VERIFICATION_START: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/verification/start`,
    VERIFICATION_BIOMETRIC: (verificationId: string) => `${API_BASE_URL}/api/match/verification/${verificationId}/biometric`,
    VERIFICATION_EVIDENCE: (verificationId: string) => `${API_BASE_URL}/api/match/verification/${verificationId}/evidence`,
    VERIFICATION_PHONE: (tournamentId: string) => `${API_BASE_URL}/api/tournament/${tournamentId}/verification-phone`,
    VERIFICATION_PHONES_PENDING: (tournamentId: string) => `${API_BASE_URL}/api/tournament/${tournamentId}/verification-phones/pending`,
    VERIFICATION_PHONE_DECISION: (tournamentId: string, requestId: string, decision: 'approve' | 'reject') =>
        `${API_BASE_URL}/api/tournament/${tournamentId}/verification-phones/${requestId}/${decision}`,

    // ─── Match streaming ────────────────────────────────────────────────
    GET_MATCH_STREAM: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/stream`,
    GET_MATCH_STREAMS: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/streams`,
    START_MATCH_STREAM: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/stream/start`,
    END_MATCH_STREAM: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/stream/end`,
    SET_MATCH_STREAM_VOD: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/stream/vod`,
    DELETE_MATCH_STREAM: (matchId: string, streamerUserId?: string) =>
        `${API_BASE_URL}/api/match/${matchId}/stream${streamerUserId ? `?streamerUserId=${encodeURIComponent(streamerUserId)}` : ''}`,

    // ─── In-app broadcast to a linked Twitch / Kick channel ─────────────
    // Linking runs fully on the backend (like Discord); the app just opens authorizeUrl.
    STREAM_ACCOUNTS: `${API_BASE_URL}/api/StreamAccount`,
    STREAM_ACCOUNT_LINK_START: (platform: 'twitch' | 'kick') => `${API_BASE_URL}/api/StreamAccount/${platform}/link/start`,
    STREAM_ACCOUNT_UNLINK: (platform: 'twitch' | 'kick') => `${API_BASE_URL}/api/StreamAccount/${platform}`,
    BROADCAST_PREPARE: (matchId: string) => `${API_BASE_URL}/api/Broadcast/match/${matchId}/prepare`,
    BROADCAST_STOP: (matchId: string) => `${API_BASE_URL}/api/Broadcast/match/${matchId}/stop`,
    // Called by the native broadcaster (no JWT; X-Broadcast-Token header). It appends started/heartbeat/stopped.
    BROADCAST_SESSION_BASE: `${API_BASE_URL}/api/Broadcast`,

    // ─── Match admin help ───────────────────────────────────────────────
    REQUEST_MATCH_ADMIN_HELP: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/adminHelp`,
    RESOLVE_MATCH_ADMIN_HELP: (matchId: string) => `${API_BASE_URL}/api/match/${matchId}/adminHelp/resolve`,
    GET_ADMIN_HELP_REQUESTS: (tournamentId: string) => `${API_BASE_URL}/api/match/adminHelp/tournament/${tournamentId}`,
    GET_PENDING_APPROVALS: (tournamentId: string) => `${API_BASE_URL}/api/match/pendingApproval/tournament/${tournamentId}`,

    // ─── Friends / Social ───────────────────────────────────────────────
    GET_FRIENDS: (search: string = "") => `${API_BASE_URL}/api/Friend${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    GET_INCOMING_REQUESTS: (search: string = "") => `${API_BASE_URL}/api/Friend/requests/incoming${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    GET_OUTGOING_REQUESTS: (search: string = "") => `${API_BASE_URL}/api/Friend/requests/outgoing${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    GET_BLOCKED_USERS: (search: string = "") => `${API_BASE_URL}/api/Friend/blocked${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    GET_FRIEND_STATUS: (otherUserId: string) => `${API_BASE_URL}/api/Friend/status/${otherUserId}`,
    SEND_FRIEND_REQUEST: `${API_BASE_URL}/api/Friend/request`,
    ACCEPT_FRIEND_REQUEST: (requestId: string) => `${API_BASE_URL}/api/Friend/requests/${requestId}/accept`,
    REJECT_FRIEND_REQUEST: (requestId: string) => `${API_BASE_URL}/api/Friend/requests/${requestId}/reject`,
    CANCEL_FRIEND_REQUEST: (requestId: string) => `${API_BASE_URL}/api/Friend/requests/${requestId}/cancel`,
    UNFRIEND: (otherUserId: string) => `${API_BASE_URL}/api/Friend/${otherUserId}`,
    BLOCK_USER: `${API_BASE_URL}/api/Friend/block`,
    UNBLOCK_USER: (otherUserId: string) => `${API_BASE_URL}/api/Friend/block/${otherUserId}`,

    // ─── Direct Chat ────────────────────────────────────────────────────
    GET_DIRECT_CHATS: (search: string = "") => `${API_BASE_URL}/api/DirectChat${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    GET_DIRECT_CHAT_BY_ID: (chatId: string) => `${API_BASE_URL}/api/DirectChat/${chatId}`,
    GET_OR_CREATE_DIRECT_CHAT: (otherUserId: string) => `${API_BASE_URL}/api/DirectChat/with/${otherUserId}`,
    GET_DIRECT_CHAT_MESSAGES: (chatId: string, take: number = 100, before?: string) =>
        `${API_BASE_URL}/api/DirectChat/${chatId}/messages?take=${take}${before ? `&before=${encodeURIComponent(before)}` : ""}`,
    SEND_DIRECT_MESSAGE: (chatId: string) => `${API_BASE_URL}/api/DirectChat/${chatId}/messages`,
    MARK_DIRECT_CHAT_READ: (chatId: string) => `${API_BASE_URL}/api/DirectChat/${chatId}/read`,

    // ─── Country catalog ────────────────────────────────────────────────
    GET_COUNTRIES: `${API_BASE_URL}/api/Country`,

    // ─── Notification badges ────────────────────────────────────────────
    GET_BADGES: `${API_BASE_URL}/api/v2/badges`,
    GET_BADGE_APPROVALS: `${API_BASE_URL}/api/v2/badges/approvals`,

    // ─── Notification inbox ─────────────────────────────────────────────
    GET_NOTIFICATIONS: (filter: string, before?: string | null, take: number = 30) =>
        `${API_BASE_URL}/api/v2/notifications?take=${take}${filter !== 'all' ? `&category=${filter}` : ''}${before ? `&before=${encodeURIComponent(before)}` : ''}`,
    GET_NOTIFICATION_SUMMARY: `${API_BASE_URL}/api/v2/notifications/summary`,
    MARK_NOTIFICATIONS_SEEN: `${API_BASE_URL}/api/v2/notifications/seen`,
    MARK_NOTIFICATION_READ: (id: string) => `${API_BASE_URL}/api/v2/notifications/${id}/read`,
    MARK_ALL_NOTIFICATIONS_READ: (filter: string = 'all') =>
        `${API_BASE_URL}/api/v2/notifications/read-all${filter !== 'all' ? `?category=${filter}` : ''}`,

    // ─── Client diagnostics ─────────────────────────────────────────────
    REPORT_EMERGENCY_LAUNCH: `${API_BASE_URL}/api/v2/diagnostics/emergency-launch`,

    // ─── SignalR hub URLs ───────────────────────────────────────────────
    SIGNALR_DM_HUB: `${API_BASE_URL}/hubs/dm`,
    SIGNALR_USER_HUB: `${API_BASE_URL}/hubs/user`,
};

import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import i18n, { getRequestLanguage } from '../i18n';
import { updateServerClockFromDateHeader } from './serverClock';
import { queueAuthStorage } from './authStorage';

// Sent on every request so server-side ErrorLog rows record which app build/platform hit
// the bug — set once at startup.
const APP_VERSION = Constants.expoConfig?.version ?? 'unknown';
const APP_PLATFORM = Platform.OS;

let authToken: string | null = null;
let authSessionVersion = 0;
let explicitlyLoggedOut = false;
export const setAuthToken = (token: string | null) => {
    if (token !== authToken || token === null) authSessionVersion += 1;
    authToken = token;
    explicitlyLoggedOut = token === null;
};

type SessionRequest = { authSessionVersion?: number };
const assertSession = (version: number | undefined) => {
    if (version !== undefined && version !== authSessionVersion) throw new Error('Session ended');
};

let logoutListeners: (() => void)[] = [];
export const subscribeToLogout = (listener: () => void) => {
    logoutListeners.push(listener);
    return () => { logoutListeners = logoutListeners.filter(l => l !== listener); };
};
export const triggerLogout = () => { logoutListeners.forEach(l => l()); };

// 15 second network timeout. On a solid connection every real endpoint responds
// in well under a second; anything past 15s is almost always a hung TLS handshake
// or a stuck server response that used to leave the UI spinner spinning forever.
// Timeouts surface as a normal axios error that our interceptors and callers
// already handle, and react-query will surface the retry-once behaviour on top.
const NETWORK_TIMEOUT_MS = 15_000;
const REFRESH_TIMEOUT_MS = 15_000;

export const apiClient = axios.create({
    baseURL: API_BASE_URL,
    timeout: NETWORK_TIMEOUT_MS,
});

apiClient.interceptors.request.use(async (config) => {
    const sessionRequest = config as typeof config & SessionRequest;
    // Preserve the original session on retries; another account must never inherit its action.
    sessionRequest.authSessionVersion ??= authSessionVersion;
    assertSession(sessionRequest.authSessionVersion);
    (config as typeof config & { serverClockRequestStartedAt?: number }).serverClockRequestStartedAt = Date.now();
    config.headers['X-App-Version'] = APP_VERSION;
    config.headers['X-Platform'] = APP_PLATFORM;
    config.headers['Language'] = getRequestLanguage();
    try {
        // Prefer the in-memory token. It's kept current on bootstrap, login and refresh,
        // so we avoid an encrypted-keystore read (SecureStore) on every single request —
        // that read is several ms of crypto/disk per call on Android. SecureStore is only
        // consulted as a cold-start fallback before AuthContext has populated authToken.
        let token = authToken;
        if (!token && !explicitlyLoggedOut) {
            token = await SecureStore.getItemAsync('access_token');
            assertSession(sessionRequest.authSessionVersion);
            if (token) authToken = token;
        }
        if (token) config.headers.Authorization = `Bearer ${token}`;
    } catch (e) {
        assertSession(sessionRequest.authSessionVersion);
        if (authToken) config.headers.Authorization = `Bearer ${authToken}`;
    }
    return config;
}, (error) => Promise.reject(error));

// One promise is the refresh queue. Axios requests and raw-fetch uploads all await this exact
// operation, so a rotating refresh token can never be submitted by two concurrent 401 handlers.
// Keeping the waiters on the promise itself also removes the old manually-managed failedQueue,
// which could be left pending if a refresh request never settled.
let refreshPromise: Promise<string> | null = null;

/**
 * Perform a single token refresh against the backend and persist the new pair.
 * Updates the in-memory authToken so subsequent requests pick it up immediately.
 * Throws on any failure (caller decides whether to log the user out).
 * Shared by the axios 401 interceptor and the raw-fetch upload path so uploads
 * get the same refresh-and-retry behaviour as JSON requests.
 */
/**
 * The server turned the refresh down, or there is nothing to refresh with: the session is over.
 * Every other failure — no network, a timeout, a 5xx — says nothing about the session, which stays
 * for the next request to try again. Opening the app offline used to log the player out.
 */
class RefreshRejectedError extends Error {}
// What AuthController.RefreshToken answers for a refresh token it will not exchange (BadRequest),
// plus the auth statuses an expired or revoked one can come back with.
const REFRESH_REJECTED_STATUSES = new Set([400, 401, 403]);

async function doRefresh(): Promise<string> {
    const version = authSessionVersion;
    if (explicitlyLoggedOut) throw new Error('Session ended');
    const refreshToken = await SecureStore.getItemAsync('refresh_token');
    const accessToken = await SecureStore.getItemAsync('access_token');
    if (!refreshToken || !accessToken) throw new RefreshRejectedError('Refresh failed');

    const requestStartedAt = Date.now();
    let refreshResponse;
    try {
        refreshResponse = await axios.post(`${API_BASE_URL}/api/Auth/refreshtoken`, {
            AccessToken: accessToken,
            RefreshToken: refreshToken,
        }, {
            // This request deliberately uses the bare axios client so a 401 cannot recurse through the
            // apiClient interceptor. It still needs its own timeout or every original request awaiting
            // the shared refresh promise would remain pending forever.
            timeout: REFRESH_TIMEOUT_MS,
        });
    } catch (error: any) {
        const status = error?.response?.status;
        if (typeof status === 'number' && REFRESH_REJECTED_STATUSES.has(status)) {
            throw new RefreshRejectedError('Refresh rejected');
        }
        throw error;
    }
    updateServerClockFromDateHeader(refreshResponse.headers?.date, requestStartedAt);

    const data = refreshResponse.data;
    const newAccess = data?.accessToken?.token || data?.accessToken || data?.AccessToken;
    const newRefresh = data?.refreshToken || data?.RefreshToken;
    if (!newAccess || !newRefresh) throw new RefreshRejectedError('Refresh failed');
    if (version !== authSessionVersion || explicitlyLoggedOut) throw new Error('Session ended');

    await queueAuthStorage(async () => {
        assertSession(version);
        await SecureStore.setItemAsync('access_token', newAccess);
        await SecureStore.setItemAsync('refresh_token', newRefresh);
        assertSession(version);
    });
    assertSession(version);
    authToken = newAccess;
    return newAccess;
}

/**
 * Returns the one in-flight refresh, creating it only when necessary. Failure cleanup lives here,
 * not in individual callers, so JSON and FormData requests observe the same session-expired result.
 */
function refreshAccessToken(): Promise<string> {
    if (refreshPromise) return refreshPromise;
    const version = authSessionVersion;

    refreshPromise = (async () => {
        try {
            return await doRefresh();
        } catch (error) {
            if (version !== authSessionVersion || explicitlyLoggedOut) throw error;
            // A failure that is not the server's no keeps the session: the request that needed the
            // refresh fails on its own, and the next one tries again.
            if (!(error instanceof RefreshRejectedError)) throw error;
            await queueAuthStorage(async () => {
                assertSession(version);
                authToken = null;
                await Promise.all([
                    SecureStore.deleteItemAsync('access_token').catch(() => { }),
                    SecureStore.deleteItemAsync('refresh_token').catch(() => { }),
                ]);
            });
            assertSession(version);
            triggerLogout();
            throw error;
        } finally {
            // Both resolve and reject release the single-flight slot. Every waiter is attached to
            // this promise, so all of them have already received the same outcome.
            refreshPromise = null;
        }
    })();

    return refreshPromise;
}

const bearerTokenFromHeaders = (headers: any): string | null => {
    const raw = typeof headers?.get === 'function'
        ? headers.get('Authorization')
        : headers?.Authorization ?? headers?.authorization;
    return typeof raw === 'string' && raw.startsWith('Bearer ') ? raw.slice(7) : null;
};

apiClient.interceptors.response.use((response) => {
    assertSession((response.config as typeof response.config & SessionRequest).authSessionVersion);
    const requestStartedAt = (response.config as typeof response.config & {
        serverClockRequestStartedAt?: number;
    }).serverClockRequestStartedAt;
    updateServerClockFromDateHeader(response.headers?.date, requestStartedAt);
    return response;
}, async (error) => {
    const originalRequest = error.config;
    assertSession((originalRequest as SessionRequest | undefined)?.authSessionVersion);

    if (error.response) {
        const requestStartedAt = (originalRequest as typeof originalRequest & {
            serverClockRequestStartedAt?: number;
        } | undefined)?.serverClockRequestStartedAt;
        updateServerClockFromDateHeader(error.response.headers?.date, requestStartedAt);
    }

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
        originalRequest._retry = true;

        try {
            const requestAccess = bearerTokenFromHeaders(originalRequest.headers);
            // A late 401 may arrive after another request has already completed the refresh. Retry
            // with that newer access token instead of rotating the just-issued refresh token again.
            const newAccess = authToken && requestAccess !== authToken
                ? authToken
                : await refreshAccessToken();
            assertSession((originalRequest as SessionRequest).authSessionVersion);
            originalRequest.headers = originalRequest.headers ?? {};
            originalRequest.headers.Authorization = 'Bearer ' + newAccess;
            return apiClient(originalRequest);
        } catch (refreshError) {
            return Promise.reject(refreshError);
        }
    }

    return Promise.reject(error);
});

export const authenticatedFetch = async (url: string, options: RequestInit = {}) => {
    const version = authSessionVersion;
    try {
        const isFormData = options.body instanceof FormData;

        // 1. Priprema zaglavlja (Headers)
        let headers: Record<string, string> = {};
        if (options.headers) {
            if (options.headers instanceof Headers) {
                options.headers.forEach((value, key) => { headers[key] = value; });
            } else {
                headers = { ...(options.headers as any) };
            }
        }

        // 2. SPECIJALNA LOGIKA ZA FORM DATA (Slike/Fajlovi) - Fix za Android
        if (isFormData) {
            const buildFormHeaders = (token: string | null) => {
                const h = { ...headers };
                // KLJUČNO: Brišemo Content-Type da bi fetch sam dodao boundary
                delete h['Content-Type'];
                h['X-App-Version'] = APP_VERSION;
                h['X-Platform'] = APP_PLATFORM;
                // This path bypasses the axios interceptor (raw fetch, for the FormData
                // boundary), so every header the interceptor sets has to be repeated here.
                h['Language'] = getRequestLanguage();
                if (token) h['Authorization'] = `Bearer ${token}`;
                return h;
            };

            // Prefer the in-memory token (same reasoning as the axios interceptor).
            let token = authToken || (explicitlyLoggedOut ? null : await SecureStore.getItemAsync('access_token').catch(() => null));
            assertSession(version);

            // Uploads get a longer timeout than regular JSON calls — 90s covers even a
            // heavy set of match-evidence screenshots on a slow LTE link. Anything past
            // that is almost certainly a stuck connection; the AbortController rejects
            // the fetch with a normal error so the caller can surface it (same code
            // path as the "Upload failed" branch below).
            const uploadTimeout = 90_000;

            const doUpload = async (activeToken: string | null) => {
                assertSession(version);
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), uploadTimeout);
                const requestStartedAt = Date.now();
                try {
                    const response = await fetch(url, {
                        method: options.method || 'POST',
                        headers: buildFormHeaders(activeToken),
                        body: options.body,
                        signal: controller.signal,
                    });
                    assertSession(version);
                    updateServerClockFromDateHeader(response.headers.get('date'), requestStartedAt);
                    return response;
                } finally {
                    clearTimeout(timer);
                }
            };

            let fetchResponse = await doUpload(token);
            assertSession(version);

            // Uploads use raw fetch and so bypass the axios 401→refresh interceptor.
            // Handle the same refresh-and-retry here once, so an expired token mid-upload
            // doesn't silently fail (e.g. avatar / match evidence upload on a stale session).
            if (fetchResponse.status === 401) {
                try {
                    // Same late-401 protection as the axios interceptor: if another request already
                    // refreshed while this upload was in flight, reuse its access token. Otherwise
                    // join the shared refresh promise — never start an upload-specific refresh.
                    const newAccess = authToken && token !== authToken
                        ? authToken
                        : await refreshAccessToken();
                    token = newAccess;
                    fetchResponse = await doUpload(newAccess);
                } catch {
                    assertSession(version);
                    // refreshAccessToken performs the shared logout cleanup.
                }
            }

            // Ako server vrati grešku (npr. 400, 413, 500)
            if (!fetchResponse.ok) {
                const errText = await fetchResponse.text().catch(() => 'Upload failed');
                // Never surface the raw error body (stack trace / JSON) to the UI.
                const friendly = getApiErrorMessage(errText, 'Upload failed');
                return {
                    ok: false,
                    status: fetchResponse.status,
                    statusText: fetchResponse.statusText,
                    json: async () => {
                        try { return JSON.parse(errText); }
                        catch { throw new Error(friendly); }
                    },
                    text: async () => friendly,
                } as unknown as Response;
            }

            // Ako je sve u redu, vraćamo fetch response (koji ima .json() i .text())
            return fetchResponse;
        }

        // 3. LOGIKA ZA STANDARDNE JSON ZAHTEVE (Axios)
        if (!headers['Content-Type'] && (options.method === 'POST' || options.method === 'PUT')) {
            headers['Content-Type'] = 'application/json';
        }

        let routeUrl = url;
        if (routeUrl.startsWith(API_BASE_URL)) {
            routeUrl = routeUrl.replace(API_BASE_URL, '');
        }

        const response = await apiClient({
            ...({ authSessionVersion: version } as SessionRequest),
            method: options.method || 'GET',
            url: routeUrl,
            data: options.body,
            headers: headers,
            signal: options.signal ?? undefined,
        });

        // Pakujemo Axios odgovor da izgleda kao standardni Fetch Response
        return {
            ok: response.status >= 200 && response.status < 300,
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
            json: async () => { assertSession(version); return response.data; },
            text: async () => {
                assertSession(version);
                return typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
            },
        } as unknown as Response;

    } catch (error: any) {
        // 4. ERROR HANDLING (Mreža, Timeout, Axios errori)
        const response = error.response;
        // Surface a clean, human message (+ support reference) — never the raw response
        // body. The backend no longer ships stack traces, and we never dump JSON at the user.
        const friendly = response
            ? getApiErrorMessage(response.data, error.message || 'API Error')
            : (error.message || 'Network error');
        return {
            ok: false,
            // Status 0 distinguishes transport failures from a real server 500.
            status: response?.status ?? (['ERR_NETWORK', 'ETIMEDOUT', 'ECONNABORTED'].includes(error.code) ? 0 : 500),
            statusText: response ? response.statusText : error.message,
            json: async () => { throw new Error(friendly); },
            text: async () => friendly,
        } as unknown as Response;
    }
};
/**
 * Extract a human-readable error message from an API error
 */
export function getErrorMessage(error: any): string {
    if (!error) return i18n.t('common:unexpectedError');

    // If it's a string, try to parse it as JSON first
    if (typeof error === 'string') {
        if (error.startsWith('{') || error.startsWith('[')) {
            try {
                const parsed = JSON.parse(error);
                return getErrorMessage(parsed);
            } catch (e) {
                return error;
            }
        }
        return error;
    }

    // Handle Axios Errors
    if (axios.isAxiosError(error)) {
        const data = error.response?.data;

        // Dev only. getErrorMessage runs on EVERY failed request, so unconditionally this dumped
        // the whole response body of every error — sign-in, profile, anything — into the device
        // log, which `adb logcat` reads off any Android build.
        if (__DEV__) {
            console.log('[API Error Debug] Axios error data:', JSON.stringify(data));
        }

        if (data) return getErrorMessage(data);

        return error.message;
    }

    // Handle generic Error objects
    if (error instanceof Error) {
        // If the message is JSON, parse it
        if (error.message.startsWith('{') || error.message.startsWith('[')) {
            try {
                const parsed = JSON.parse(error.message);
                return getErrorMessage(parsed);
            } catch (e) {
                return error.message;
            }
        }
        return error.message;
    }

    // Handle data objects (from axios.response.data or JSON.parse)
    if (typeof error === 'object') {
        const getField = (obj: any, field: string) => obj[field] || obj[field.charAt(0).toUpperCase() + field.slice(1)];

        const detail = getField(error, 'detail');
        if (detail && typeof detail === 'string') return detail;

        const message = getField(error, 'message');
        if (message && typeof message === 'string') return message;

        const err = getField(error, 'error');
        if (err && typeof err === 'string') return err;

        const messages = getField(error, 'messages');
        if (messages) {
            return Array.isArray(messages) ? messages.join(', ') : (typeof messages === 'string' ? messages : JSON.stringify(messages));
        }

        // Specifically handle ASP.NET un-named exceptions that might come as a JSON object with just one message key
        const values = Object.values(error);
        if (values.length === 1 && typeof values[0] === 'string') {
            return values[0] as string;
        }

        // Fallback for objects with many fields - look for anything that looks like a message
        for (const key in error) {
            if (key.toLowerCase().includes('message') && typeof error[key] === 'string') {
                return error[key];
            }
        }

        // If it's just an object we can't digest, stringify it
        return JSON.stringify(error);
    }

    return String(error);
}

/**
 * Pull the ErrorLog reference id (if any) out of an API error payload so users can quote
 * a short code when reporting a problem. Accepts an object or a JSON string.
 */
function extractErrorId(data: any): string | null {
    if (data == null) return null;

    if (typeof data === 'string') {
        const trimmed = data.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try { return extractErrorId(JSON.parse(trimmed)); } catch { return null; }
        }
        return null;
    }

    if (typeof data === 'object') {
        const id = (data as any).errorId ?? (data as any).ErrorId;
        return typeof id === 'string' && id.length > 0 ? id : null;
    }

    return null;
}

/**
 * Build a clean, user-facing error string from an API error payload: the server's human
 * message only — never a stack trace or raw JSON — with the support reference appended
 * when the server provides one.
 */
export function getApiErrorMessage(data: any, fallback?: string): string {
    fallback = fallback ?? i18n.t('common:unexpectedError');
    let message: string;
    try { message = getErrorMessage(data); } catch { message = fallback; }

    if (!message || message.trim() === '' || message === '{}' || message === '[]') {
        message = fallback;
    }

    const errorId = extractErrorId(data);
    if (errorId) {
        const shortRef = errorId.split('-')[0];
        return `${message}\n(Ref: ${shortRef})`;
    }

    return message;
}
