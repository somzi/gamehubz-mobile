import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient, InfiniteQueryObserver } from '@tanstack/react-query';
import { load } from './loadModules.mjs';
import { loadFetcher } from './loadFetcher.mjs';

const { invalidateMatchViews, uniqueProfileRows } = await load('queryPolicy');
const { matchView } = await load('matchView');
const { getTournamentStatus } = await load('tournamentStatus');

test('tournament cancellation and match no-show are distinct, live is never completed', () => {
    assert.equal(getTournamentStatus(5), 'cancelled');
    assert.equal(getTournamentStatus(4), 'completed');
    assert.equal(getTournamentStatus(3), 'live');
    assert.equal(matchView(3, 'completed'), 'ready_phase');
    assert.equal(matchView(4, 'scheduled'), 'completed');
    assert.equal(matchView(5, 'scheduled'), 'completed');
    assert.equal(matchView(6, 'scheduled'), 'ready_phase');
});

test('cancelled tournaments do not offer privileged editing, submission or check-in', () => {
    const file = 'src/components/modals/MatchDetailsModal.tsx';
    const bindings = { isCancelled: true, effectiveStatus: 'completed', isEditMode: false, canRevert: true,
        isParticipant: true, isHubOwner: true, canManage: true, effectiveHome: {}, effectiveAway: {},
        matchDetails: { requireMatchCheckIn: true }, checkInState: { checkInDeadline: 'tomorrow' } };
    for (const key of ['canEditResult', 'canSubmit', 'checkInLive']) assert.equal(loadFetcher(file, key, bindings), false);
    assert.equal(loadFetcher(file, 'canEditResult', { ...bindings, isCancelled: false }), true);
});

test('pagination deduplicates only known match IDs and preserves identical games with missing IDs', () => {
    const rows = [{ matchId: 'a', score: 1 }, { matchId: 'b', score: 1 }, { score: 1 }, { score: 1 }];
    assert.deepEqual(uniqueProfileRows([rows, [{ MatchId: 'b' }]], 'matches'), rows);
});

test('cached tournament state cannot override a cancelled match response', () => {
    const file = 'src/components/modals/MatchDetailsModal.tsx';
    assert.equal(loadFetcher(file, 'isCancelled', { tournamentStatus: 3, matchDetails: { tournamentStatus: 5 } }), true);
    assert.equal(loadFetcher(file, 'isCancelled', { tournamentStatus: 5, matchDetails: null }), true);
    assert.equal(loadFetcher(file, 'isCancelled', { tournamentStatus: 3, matchDetails: { status: 5 } }), false);
});

test('a saved result refreshes both directions of a still-fresh head-to-head query', async t => {
    const client = new QueryClient();
    t.after(() => client.clear());
    let total = 4;
    const read = (a, b) => client.fetchQuery({
        queryKey: ['match-insights', a, b], staleTime: 60_000,
        queryFn: async () => ({ totalMatches: total }),
    });
    for (const [a, b] of [['a', 'b'], ['b', 'a']]) assert.equal((await read(a, b)).totalMatches, 4);
    total = 5;
    await invalidateMatchViews(client);
    for (const [a, b] of [['a', 'b'], ['b', 'a']]) assert.equal((await read(a, b)).totalMatches, 5);
});

test('a result refreshes a mounted but hidden empty history on return without a badge change', async t => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const key = ['profile-matches', 'viewer'];
    const otherKeys = ['home-matches', 'player-profile', 'player-stats', 'profile-tournaments'];
    for (const name of otherKeys) client.setQueryData([name, 'viewer'], []);
    let rows = [];
    const options = { queryKey: key, staleTime: 30000, initialPageParam: 0,
        queryFn: async () => rows, getNextPageParam: () => undefined };
    await client.fetchInfiniteQuery(options);
    const observer = new InfiniteQueryObserver(client, { ...options, enabled: false });
    const unsubscribe = observer.subscribe(() => {});
    t.after(() => { unsubscribe(); client.clear(); });
    rows = [{ matchId: 'won' }];
    await invalidateMatchViews(client);
    for (const name of otherKeys) assert.equal(client.getQueryState([name, 'viewer']).isInvalidated, true);
    assert.deepEqual(client.getQueryData(key).pages, [[]]);
    observer.setOptions({ ...options, enabled: true });
    await client.fetchInfiniteQuery(options);
    assert.deepEqual(client.getQueryData(key).pages, [rows]);
});
