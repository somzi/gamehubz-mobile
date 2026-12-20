import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFetcher } from './loadFetcher.mjs';
import { load } from './loadModules.mjs';
import { deferred } from './loadApi.mjs';
const { createSingleFlight } = await load('singleFlight');
const { createRequestGate } = await load('requestGate');

function details(responses) {
    const state = { requests: 0, home: null, loaded: false, status: 'scheduled', settledWhileOpen: { current: false } };
    const bindings = {
        detailsRead: createSingleFlight(), requests: createRequestGate(), matchId: 'match',
        initialStatus: 'scheduled', settledWhileOpen: state.settledWhileOpen,
        setCurrentStatus: status => { state.status = status; },
        setStreams: data => { state.streams = data; },
        setMySlots: data => { state.slots = data; },
        setOpponentSlots: data => { state.opponent = data; },
        setLocalDeadline: data => { state.deadline = data; },
        setModalVisible: visible => { state.visible = visible; },
        tournamentId: 'cup', onMatchUpdate: id => { state.refresh = id; },
        authenticatedFetch: url => { state.url = url; state.requests++; return responses.shift().promise; },
        ENDPOINTS: { GET_MATCH_DETAILS: id => id, GET_MATCH_DETAILS_FULL: id => id + '/details/full' }, normalizeEvidenceItems: () => [],
        normalizeCondition: v => v, seriesGamesFrom: () => [], normalizeBestOf: v => v,
        setDbHomeUserId: id => { state.home = id; }, setDetailsLoaded: v => { state.loaded = v; },
    };
    for (const name of ['AllowScheduleOutsideApp', 'RequireAvailabilityForChat', 'SeriesFormat', 'ReportedGames', 'ProposedGames', 'AllowsTiebreak',
        'CheckInEnabled', 'CheckInGraceMinutes', 'RequireResultVerification', 'HasResultVerifications', 'CheckInState',
        'DbAwayUserId', 'DbHomeUsername', 'DbAwayUsername', 'RequireResultApproval', 'ProposedHomeScore', 'ProposedAwayScore',
        'ProposedByUserId', 'HubOwnerUserId', 'ExistingEvidences', 'AdminHelpRequested', 'AdminHelpRequestedByUserId']) {
        bindings['set' + name] = () => {};
    }
    return { state, read: loadFetcher('src/components/match/MatchScheduleCard.tsx', 'fetchDbHomeUserId', bindings) };
}
const success = homeUserId => ({ ok: true, json: async () => ({ homeUserId, awayUserId: 'away' }) });

test('polling joins the home-player lookup used for submitting a result instead of cancelling it', async () => {
    const response = deferred(), { read, state } = details([response]);
    const submit = read(), poll = read();
    assert.equal(submit, poll); assert.equal(state.requests, 1);
    response.resolve(success('home'));
    assert.equal(await submit, 'home'); assert.equal(await poll, 'home');
    assert.equal(state.home, 'home'); assert.equal(state.loaded, true);
});

test('a successful mutation forces a fresh lookup; an older reply cannot overwrite it', async () => {
    const old = deferred(), fresh = deferred(), { read, state } = details([old, fresh]);
    const before = read(), after = read(true), poll = read();
    assert.notEqual(before, after); assert.equal(after, poll); assert.equal(state.requests, 2);
    fresh.resolve(success('new-home')); assert.equal(await after, 'new-home');
    old.resolve(success('old-home')); assert.equal(await before, null);
    assert.equal(state.home, 'new-home');
});

const reply = body => ({ promise: Promise.resolve({ ok: true, json: async () => body }) });

test('opening reads roles, streams and availability once; polling leaves the calendar alone', async () => {
    const full = reply({ details: { homeUserId: 'home', awayUserId: 'away', status: 2 },
        streams: [{ id: 'live' }], availability: { mySlots: ['10'], opponentSlots: ['11'], matchDeadline: 'date' } });
    const { state, read } = details([full, reply({ homeUserId: 'home', status: 4 })]);
    const opening = read(true, true);
    assert.equal(await read(), 'home');
    assert.equal(await opening, 'home');
    assert.equal(state.url, 'match/details/full');
    assert.equal(state.requests, 1);
    assert.deepEqual(state.streams, [{ id: 'live' }]);
    assert.deepEqual(state.slots, ['10']);
    assert.deepEqual(state.opponent, ['11']);
    assert.equal(state.deadline, 'date');
    await read();
    assert.equal(state.status, 'completed');
    assert.equal(state.url, 'match');
    assert.deepEqual(state.slots, ['10']);
});

test('full response keeps settled team games readable and retires cancelled tournaments', async () => {
    const team = details([reply({ Details: { Status: 2, SubMatches: [
        { MatchId: 'match', Status: 4, HomePlayer: { UserId: 'home' }, AwayPlayer: { UserId: 'away' } },
    ] }, Streams: [] })]);
    assert.equal(await team.read(true, true), 'home');
    assert.equal(team.state.status, 'completed');
    assert.equal(team.state.settledWhileOpen.current, true);
    const cancelled = details([reply({ details: { tournamentStatus: 5 } })]);
    assert.equal(await cancelled.read(true, true), null);
    assert.equal(cancelled.state.visible, false);
    assert.equal(cancelled.state.refresh, 'cup');
});

test('a read that finds the match settled closes the entry form and owes the list a refresh', async () => {
    // The opponent confirmed this user's report: the report is gone from the details, the list row
    // still says "scheduled" — without the status the empty form came back for a finished match.
    const { read, state } = details([reply({ homeUserId: 'home', awayUserId: 'away', status: 4 })]);
    await read();
    assert.equal(state.status, 'completed'); assert.equal(state.settledWhileOpen.current, true);
});

test('an open match stays open; a team game reads its own status, not the tie\'s', async () => {
    const open = details([reply({ homeUserId: 'home', awayUserId: 'away', status: 2 })]);
    await open.read();
    assert.equal(open.state.status, 'scheduled'); assert.equal(open.state.settledWhileOpen.current, false);

    // TeamMatchStatus.Processing is 4 as well — the tie's status must never be read as the game's.
    const team = details([reply({ status: 4, subMatches: [{ matchId: 'match', status: 2,
        homePlayer: { userId: 'home' }, awayPlayer: { userId: 'away' } }] })]);
    assert.equal(await team.read(), 'home');
    assert.equal(team.state.status, 'scheduled'); assert.equal(team.state.settledWhileOpen.current, false);
});
