import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDeclaredFunction, loadFetcher, loadHookCallback } from './loadFetcher.mjs';
import { load } from './loadModules.mjs';
import { deferred, flush } from './loadApi.mjs';

const path = 'src/components/profile/FriendActionBar.tsx';
const FriendRelationStatus = { None: 0, Friends: 1, OutgoingRequest: 2, IncomingRequest: 3, BlockedByMe: 4, BlockedByOther: 5, Self: 6 };
const { createRequestGate } = await load('requestGate');
const useCallback = callback => callback;
const incoming = { otherUserId: 'other', status: 3, requestId: 'request' };
const parse = loadDeclaredFunction('src/lib/friendRelation.ts', 'parseFriendRelation', { FriendRelationStatus });

test('incoming and outgoing statuses keep the existing request id; unknown data never becomes Add Friend', () => {
    assert.deepEqual(parse(incoming, 'other'), incoming);
    assert.deepEqual(parse({ OtherUserId: 'OTHER', Status: 2, RequestId: 'r' }, 'other'),
        { otherUserId: 'OTHER', status: 2, requestId: 'r' });
    for (const data of [null, {}, { ...incoming, status: 99 }, { ...incoming, otherUserId: 'someone-else' },
        { ...incoming, requestId: null }, { otherUserId: 'other' },
        { otherUserId: 'other', Status: null }, { otherUserId: 'other', status: false }]) {
        assert.throws(() => parse(data, 'other'));
    }
});

function statusHarness(read) {
    const state = { relation: null, loading: false, failed: false };
    const requests = createRequestGate();
    const fetchStatus = loadFetcher(path, 'fetchStatus', {
        useCallback, otherUserId: 'other', requests, fetchFriendRelation: read,
        setStatus: value => { state.relation = value; }, setLoading: value => { state.loading = value; },
        setLoadFailed: value => { state.failed = value; },
    });
    return { state, requests, fetchStatus };
}

test('a newer incoming status wins over an older no-relation reply', async () => {
    const old = deferred(), fresh = deferred();
    const replies = [old, fresh];
    const h = statusHarness(() => replies.shift().promise);
    const a = h.fetchStatus(), b = h.fetchStatus();
    fresh.resolve(incoming); await b;
    old.resolve({ otherUserId: 'other', status: 0 }); await a;
    assert.deepEqual(h.state.relation, incoming);
});

test('a failed status read removes actionable stale data and supports retry', async () => {
    let fail = true;
    const h = statusHarness(async () => { if (fail) throw Error('offline'); return incoming; });
    assert.equal(await h.fetchStatus(), null);
    assert.equal(h.state.relation, null);
    assert.equal(h.state.failed, true);
    fail = false;
    await h.fetchStatus();
    assert.deepEqual(h.state.relation, incoming);
    assert.equal(h.state.failed, false);
});

test('focus, foreground and a received-request badge change refresh the profile relationship', () => {
    let foreground, timer, removed = false, cleared = false;
    const reads = [];
    const fetchStatus = quiet => { reads.push(quiet); };
    const cleanup = loadHookCallback(path, 'useFocusEffect', {
        useCallback, fetchStatus, requests: { clear: () => { cleared = true; } }, busyRef: { current: false },
        AppState: { currentState: 'active', addEventListener: (_, callback) => {
            foreground = callback; return { remove: () => { removed = true; } };
        } },
        setInterval: callback => { timer = callback; return 1; }, clearInterval() {},
    })();
    foreground('active'); timer();
    loadHookCallback(path, 'useEffect', {
        seenRequests: { current: 0 }, badges: { friendRequests: 1 }, focused: true, busyRef: { current: false }, fetchStatus,
    })();
    assert.equal(reads.length, 4);
    cleanup();
    assert.equal(removed, true);
    assert.equal(cleared, false, 'covering a profile must not discard an in-flight mutation refresh');
});

test('stale Add Friend only reveals the existing incoming request and never sends or accepts it', async () => {
    for (const status of [0, 1, 2, 3, 4, 5]) {
        const calls = [];
        const send = loadFetcher(path, 'sendRequest', {
            run: fn => fn(), fetchStatus: async () => ({ ...incoming, status }), FriendRelationStatus,
            otherUserId: 'other', ENDPOINTS: { SEND_FRIEND_REQUEST: 'send' },
            authenticatedFetch: async (url, options) => { calls.push([url, JSON.parse(options.body)]); },
        });
        await send();
        assert.deepEqual(calls, status === 0 ? [['send', { userId: 'other' }]] : []);
    }
});

test('accept, decline and cancel act on the existing request, never on the create endpoint', async () => {
    for (const [name, key] of [['acceptRequest', 'ACCEPT_FRIEND_REQUEST'], ['rejectRequest', 'REJECT_FRIEND_REQUEST'], ['cancelRequest', 'CANCEL_FRIEND_REQUEST']]) {
        const calls = [];
        const act = loadFetcher(path, name, {
            run: fn => fn(), status: incoming, ENDPOINTS: { [key]: id => `${key}/${id}` },
            authenticatedFetch: async (url, options) => { calls.push([url, options.method]); },
        });
        await act();
        assert.deepEqual(calls, [[`${key}/request`, 'POST']]);
    }
});

function mutationHarness() {
    const state = { busy: false, error: null, invalidated: [], refreshed: 0, badges: 0 };
    const run = loadFetcher(path, 'run', {
        busyRef: { current: false }, requests: createRequestGate(), user: { id: 'me' },
        setBusy: value => { state.busy = value; }, setActionError: value => { state.error = value; },
        queryClient: { invalidateQueries: ({ queryKey }) => { state.invalidated.push(queryKey); } },
        refreshBadges: () => { state.badges++; }, fetchStatus: async () => { state.refreshed++; },
        getErrorMessage: value => value instanceof Error ? value.message : value,
    });
    return { state, run };
}

test('rapid duplicate taps produce one mutation and refresh profile, social lists and badge on success', async () => {
    const h = mutationHarness(), response = deferred();
    let calls = 0;
    const act = () => { calls++; return response.promise; };
    const first = h.run(act), second = h.run(act);
    await flush();
    assert.equal(calls, 1);
    response.resolve({ ok: true });
    await Promise.all([first, second]);
    assert.equal(h.state.refreshed, 1); assert.equal(h.state.badges, 1);
    assert.deepEqual(h.state.invalidated, [['friends', 'me'], ['friend-requests', 'me'], ['direct-chats', 'me']]);
    assert.equal(h.state.busy, false);
});

test('an HTTP failure is shown and reloads status without pretending the request was accepted', async () => {
    const h = mutationHarness();
    await h.run(async () => ({ ok: false, text: async () => 'Request was cancelled' }));
    assert.equal(h.state.error, 'Request was cancelled');
    assert.equal(h.state.refreshed, 1); assert.equal(h.state.badges, 0);
    assert.deepEqual(h.state.invalidated, []);
    assert.equal(h.state.busy, false);
});
