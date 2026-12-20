import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFetcher, loadJsxProp } from './loadFetcher.mjs';

const details = 'src/components/modals/MatchDetailsModal.tsx';
const card = 'src/components/match/MatchScheduleCard.tsx';

for (const path of [details, card]) {
    test(`${path}: only the requester or an organizer gets the post-result help prompt`, () => {
        for (const role of ['requester', 'organizer', 'opponent']) {
            for (const open of [false, true]) {
                let prompt = false, closed = false, refreshed = false;
                const finish = loadFetcher(path, 'finishAfterSettle', {
                    adminHelpRequested: open, adminHelpRequestedByMe: role === 'requester',
                    isPrivileged: role === 'organizer', canManageHelp: role === 'organizer',
                    closeMatchAfterHelpPrompt: { current: true }, setSettleSummary() {},
                    setShowResolveHelpPrompt: value => { prompt = value; },
                    onClose: () => { closed = true; }, setModalVisible: value => { closed = !value; },
                    onMatchUpdate: () => { refreshed = true; }, tournamentId: 'tournament',
                });
                finish('Result saved');
                const expected = open && role !== 'opponent';
                assert.equal(prompt, expected);
                assert.equal(closed, !expected);
                // The list refresh can unmount a completed card; it must wait for the answer.
                if (path === card) assert.equal(refreshed, !expected);
            }
        }
    });

    test(`${path}: declining help resolution leaves a pending result visible and sends no request`, () => {
        let prompt = false, closed = false;
        const closeMatchAfterHelpPrompt = { current: true };
        const bindings = {
            adminHelpRequested: true, adminHelpRequestedByMe: true, isPrivileged: false, canManageHelp: false,
            closeMatchAfterHelpPrompt, setSettleSummary() {}, isResolvingHelp: false,
            setShowResolveHelpPrompt: value => { prompt = value; },
            onClose: () => { closed = true; }, setModalVisible: value => { closed = !value; },
            promptHandoff: { after: callback => callback() }, onMatchUpdate() {}, tournamentId: 'tournament',
        };
        loadFetcher(path, 'finishAfterSettle', bindings)('Result saved', false);
        assert.equal(prompt, true);
        loadFetcher(path, path === card ? 'closeAfterHelpPrompt' : 'closeAfterPrompt', bindings)();
        assert.equal(prompt, false);
        assert.equal(closed, false);
    });

    test(`${path}: resolving help calls only the help endpoint; failure keeps the match open`, async () => {
        for (const ok of [true, false]) {
            const calls = [];
            let error = null, closed = false, refreshed = false;
            const run = loadFetcher(path, 'confirmResolveHelp', {
                matchId: 'match', isResolvingHelp: false, isPrivileged: false,
                adminHelpRequestedByMe: true, canManageHelp: false,
                ENDPOINTS: { RESOLVE_MATCH_ADMIN_HELP: id => `/help/${id}` },
                authenticatedFetch: async (url, options) => { calls.push([url, options.method]); return { ok, text: async () => 'failed' }; },
                setIsResolvingHelp() {}, setAdminHelpRequested() {}, setAdminHelpRequestedByUserId() {},
                refreshBadges() {}, onMatchUpdate() {}, tournamentId: 'tournament', setShowResolveHelpPrompt() {},
                fetchMatchDetails: async () => { refreshed = true; }, fetchDbHomeUserId: async () => { refreshed = true; },
                closeAfterPrompt: () => { closed = true; }, closeAfterHelpPrompt: () => { closed = true; },
                settleSummary: 'Result saved', setError: value => { error = value; }, t: key => key, console: { error() {} },
            });
            await run();
            assert.deepEqual(calls, [['/help/match', 'POST']]);
            assert.equal(closed, ok);
            assert.equal(error, ok ? null : 'details.helpNotClosed');
            if (!ok) assert.equal(refreshed, true);
        }
    });
}

test('completed matches keep the composer available only while help remains open on both screens', () => {
    for (const open of [true, false]) {
        assert.equal(loadFetcher(details, 'isChatReadOnly', {
            effectiveStatus: 'completed', isNoShow: false, adminHelpRequested: open,
        }), !open);
        assert.equal(loadJsxProp(card, 'MatchChatPanel', 'readOnly', {
            currentStatus: 'completed', adminHelpRequested: open,
        }), !open);
    }
});

test('an open help request keeps chat accessible after the tournament ends without admitting spectators', () => {
    for (const role of ['participant', 'organizer', 'spectator']) {
        const bindings = { isCancelled: false, isTournamentCompleted: true, adminHelpRequested: true,
            isParticipant: role === 'participant', isPrivileged: role === 'organizer' };
        assert.equal(loadFetcher(details, 'showChatTab', bindings), role !== 'spectator');
        assert.equal(loadFetcher(details, 'showChatTab', { ...bindings, isCancelled: true }), false);
        assert.equal(loadFetcher(details, 'showChatTab', { ...bindings, adminHelpRequested: false }), false);
    }
});

test('the manual resolve action allows the requester, but refuses the opponent before making a request', async () => {
    for (const requester of [true, false]) {
        let requests = 0;
        const resolve = loadFetcher('src/components/match/AdminHelpSection.tsx', 'handleResolve', {
            matchId: 'match', isResolving: false, canResolve: false, localByMe: requester,
            setIsResolving() {}, setError() {}, setLocalRequested() {}, setLocalByMe() {}, onChanged() {},
            ENDPOINTS: { RESOLVE_MATCH_ADMIN_HELP: id => id },
            authenticatedFetch: async () => { requests++; return { ok: true }; },
        });
        await resolve();
        assert.equal(requests, requester ? 1 : 0);
    }
});
