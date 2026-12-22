// Signing out on a phone: with the tokens the phone holds now, and without the account's
// notifications arriving here afterwards. Run: npm run test:frontend
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadFetcher } from './loadFetcher.mjs';
import { loadApi, deferred, flush } from './loadApi.mjs';

const ts = createRequire(new URL('../../package.json', import.meta.url))('typescript');
const { outputText } = ts.transpileModule(readFileSync(new URL('../../src/lib/endServerSession.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

/** The real module against a server that accepts `valid` and exchanges `refresh` for a new pair. */
function server({ valid = 'access', refresh = 'refresh', down = () => false } = {}) {
    const calls = [];
    const reply = (status, body = '') => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
    const fetchTextWithTimeout = async (url, { headers, body }) => {
        const path = url.replace('https://test.invalid', ''), sent = JSON.parse(body);
        calls.push([path, headers.Authorization ?? null, sent]);
        if (down(path)) throw new TypeError('Network request failed');
        if (path === '/api/Auth/refreshtoken') {
            if (sent.RefreshToken !== refresh) return reply(400);
            valid = 'access-2'; refresh = 'refresh-2';
            return reply(200, { accessToken: { token: valid }, refreshToken: refresh });
        }
        return reply(headers.Authorization === `Bearer ${valid}` ? 200 : 401);
    };
    const exports = {};
    new Function('require', 'exports', 'console', outputText)(name => ({
        './api': { API_BASE_URL: 'https://test.invalid', ENDPOINTS: { RELEASE_PUSH_TOKEN: 'https://test.invalid/release' } },
        './fetchWithTimeout': { fetchTextWithTimeout },
    })[name], exports, { warn() {} });
    return { ...exports, calls };
}

test('signing out releases the push token and revokes the refresh token', async () => {
    const s = server();
    await s.endServerSession({ accessToken: 'access', refreshToken: 'refresh', pushToken: 'phone' });
    assert.deepEqual(s.calls, [
        ['/release', 'Bearer access', { token: 'phone' }],
        ['/api/Auth/logout', 'Bearer access', 'refresh'],
    ]);
});

test('with an expired access token it renews once and still does both', async () => {
    const s = server({ valid: 'something newer' });
    await s.endServerSession({ accessToken: 'access', refreshToken: 'refresh', pushToken: 'phone' });
    assert.deepEqual(s.calls.map(([path]) => path), ['/release', '/api/Auth/refreshtoken', '/release', '/api/Auth/logout']);
    assert.deepEqual(s.calls.at(-2), ['/release', 'Bearer access-2', { token: 'phone' }]);
    assert.deepEqual(s.calls.at(-1), ['/api/Auth/logout', 'Bearer access-2', 'refresh-2']);
});

test('a failed push release does not stop the sign-out, and an unreachable server never throws', async () => {
    const one = server({ down: path => path === '/release' });
    await one.endServerSession({ accessToken: 'access', refreshToken: 'refresh', pushToken: 'phone' });
    assert.equal(one.calls.at(-1)[0], '/api/Auth/logout');
    const none = server({ down: () => true });
    await none.endServerSession({ accessToken: 'access', refreshToken: 'refresh', pushToken: 'phone' });
    const signedOut = server();
    await signedOut.endServerSession({ accessToken: null, refreshToken: null, pushToken: null });
    assert.equal(signedOut.calls.length, 0);
});

test('logout uses the tokens in storage, not the ones from sign-in, and leaves nothing behind', async () => {
    const stored = new Map([['access_token', 'renewed'], ['refresh_token', 'renewed-refresh'], ['push_last_synced_token', 'phone'], ['user_meta', '{}']]);
    const { queueAuthStorage } = loadApi();
    const ended = deferred();
    let memoryToken = 'from sign-in';
    const logout = loadFetcher('src/context/AuthContext.tsx', 'logout', {
        useCallback: fn => fn, sessionVersion: { current: 0 }, queueAuthStorage, console,
        SecureStore: { getItemAsync: async key => stored.get(key) ?? null },
        STORAGE_KEY_LAST_SYNCED_TOKEN: 'push_last_synced_token',
        endServerSession: async session => { ended.resolve(session); await new Promise(() => {}); },
        setAuthToken: token => { memoryToken = token; }, setUser() {}, setToken() {},
        clearStoredSession: () => queueAuthStorage(async () => { stored.clear(); }),
        wipeSessionCache: async () => {},
    });
    // The server never answers; signing out on the phone still finishes.
    await logout();
    assert.deepEqual(await ended.promise, { accessToken: 'renewed', refreshToken: 'renewed-refresh', pushToken: 'phone' });
    assert.equal(memoryToken, null);
    assert.equal(stored.size, 0);
});

test('signing in again waits with its push token until the previous sign-out is through', async () => {
    const previous = deferred(), posts = [];
    const sync = loadFetcher('src/hooks/usePushNotifications.ts', 'syncTokenWithServer', {
        serverSessionEnded: () => previous.promise, ENDPOINTS: { PUSH_TOKEN: '/push' }, Platform: { OS: 'test' },
        apiClient: { post: async url => { posts.push(url); } }, SecureStore: { setItemAsync: async () => {} },
        STORAGE_KEY_LAST_SYNCED_TOKEN: 'push_last_synced_token', console: { log() {}, warn() {} },
    });
    const syncing = sync('phone');
    await flush();
    assert.equal(posts.length, 0);
    previous.resolve();
    await syncing;
    assert.deepEqual(posts, ['/push']);
});
