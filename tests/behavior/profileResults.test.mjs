import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { QueryClient, InfiniteQueryObserver } from '@tanstack/react-query';
import { loadApi, reply } from './loadApi.mjs';
import { load } from './loadModules.mjs';

function compile(path, dependencies) {
    const source = readFileSync(new URL('../../src/' + path + '.ts', import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    const exports = {};
    new Function('require', 'exports', outputText)(name => dependencies[name], exports);
    return exports;
}

test('profile and sharing keep 180 matches after a stats failure, distinguish missing data from zero and recover', async t => {
    const api = loadApi();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
    t.after(() => client.clear());
    const profile = compile('lib/profileQueries', {
        './api': api, '../i18n': { default: { t: s => s } },
        '@tanstack/react-query': { useQuery: options => options },
    });
    let total = 180;
    api.apiClient.defaults.adapter = async config => {
        if (config.url.includes('/info')) return reply(config, { id: 'p', username: 'player' });
        if (total === null) return { ...reply(config), status: 500 };
        return reply(config, { result: { Stats: { TotalMatches: total, Wins: 0 } } });
    };
    const stats = id => ({ ...profile.useProfileStats(id, true), staleTime: 0 });
    const key = stats('p').queryKey;
    const share = () => profile.profileCardStats(client.getQueryData(key));
    await client.fetchQuery(stats('p'));
    assert.equal(share().matches, 180);
    total = null;
    assert.equal((await profile.fetchPlayerProfile('p')).userInfo.username, 'player');
    await assert.rejects(client.fetchQuery(stats('p')));
    assert.equal(client.getQueryState(key).status, 'error');
    assert.equal(share().matches, 180);
    await assert.rejects(client.fetchQuery(stats('other')));
    assert.equal(profile.profileCardStats(client.getQueryData(stats('other').queryKey)), null);
    total = undefined;
    await assert.rejects(client.fetchQuery(stats('p')));
    assert.equal(share().matches, 180);
    total = 0;
    await client.fetchQuery(stats('p'));
    assert.equal(share().matches, 0);
});

test('profile append detects a changed version even on an empty page and reloads from zero', async t => {
    const api = loadApi();
    const client = new QueryClient();
    let version = 'a', observer, refresh;
    const calls = [];
    api.apiClient.defaults.adapter = async config => {
        const page = new URL(config.url, 'https://api.invalid').searchParams.get('pageNumber');
        calls.push(page);
        const rows = page === '0' ? Array.from({ length: 10 }, (_, i) => ({ matchId: version + i })) : [];
        return { ...reply(config, rows), headers: { 'x-results-version': version } };
    };
    const { useProfileLists } = compile('hooks/useProfileLists', {
        '../lib/api': api, '../lib/queryPolicy': await load('queryPolicy'),
        react: { useRef: value => ({ current: value }), useMemo: f => f(), useEffect: f => f() },
        '@tanstack/react-query': { useInfiniteQuery(options) {
            if (!options.enabled) return {};
            observer ??= new InfiniteQueryObserver(client, options);
            return { ...observer.getCurrentResult(), refetch: () => (refresh = observer.refetch()) };
        } },
    });
    const render = () => useProfileLists('p', 'matches', true);
    render();
    const unsubscribe = observer.subscribe(() => {});
    t.after(() => { unsubscribe(); client.clear(); });
    await observer.refetch();
    assert.equal(render().userMatches[0].matchId, 'a0');
    version = 'b';
    await observer.fetchNextPage();
    assert.equal(render().userMatches[0].matchId, 'a0');
    await refresh;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(render().userMatches[0].matchId, 'b0');
    assert.deepEqual(calls, ['0', '1', '0', '1']);
});
