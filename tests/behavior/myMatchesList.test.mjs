import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { load } from './loadModules.mjs';

const { ChatWorkspace } = await load('chatWorkspace');
const { matchView } = await load('matchView');
const source = readFileSync(new URL('../../src/screens/MyMatchesScreen.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

// Exercise the screen's actual list props and selection callbacks without a native renderer.
function screen(matches) {
    let cursor, owner = 'player';
    const state = [];
    const React = {
        createElement: (type, props, ...children) => ({ type, props, children }),
        useState(initial) {
            const i = cursor++;
            if (!(i in state)) state[i] = initial;
            return [state[i], value => { state[i] = value; }];
        },
        useMemo(fn, deps) {
            const i = cursor++;
            if (!state[i] || deps.some((d, j) => d !== state[i].deps[j])) state[i] = { value: fn(), deps };
            return state[i].value;
        },
        useCallback: fn => fn, memo: fn => fn,
    };
    const modules = {
        react: { default: React, ...React },
        'react-native': { FlatList: 'list' },
        'react-i18next': { useTranslation: () => ({ t: key => key }) },
        '@tanstack/react-query': { useQueryClient: () => ({
            setQueryData: (key, fn) => { assert.equal(key[1], owner); matches = fn(matches); },
        }) },
        '../components/match/MatchScheduleCard': { MatchScheduleCard: 'sheet', MatchScheduleFace: 'face' },
        '../context/AuthContext': { useAuth: () => ({ user: { id: owner } }) },
        '../lib/chatWorkspace': { ChatWorkspace },
        '../lib/homeMatches': { useHomeMatches: () => ({ data: matches }), HOME_MATCHES_KEY: id => ['home-matches', id] },
        '../lib/matchView': { matchView },
        '../lib/theme': { COLORS: {} },
    };
    const exports = {};
    Function('require', 'exports', outputText)(id => modules[id] ?? {}, exports);
    return {
        render() {
            cursor = 0;
            const { children } = exports.default();
            const list = children.find(child => child?.type === 'list').props;
            const sheets = children.filter(child => child?.type === 'sheet');
            assert.ok(sheets.length <= 1);
            return { list, sheet: sheets[0]?.props, row(index) {
                const row = list.renderItem({ item: list.data[index] });
                const face = row.type(row.props);
                assert.equal(face.type, 'face');
                return face.props;
            } };
        },
        dropFirst() { matches = matches.slice(1); },
        changeAccount() { owner = 'other'; },
    };
}

for (const size of [10, 50, 100]) {
    test('My Matches: ' + size + ' rows share a sheet and preserve drafts, check-in and settled selection', () => {
        const page = screen(Array.from({ length: size }, (_, i) => ({
            matchId: String(i), status: 1, unreadMessages: 2, checkIn: { enabled: true },
        })));
        const { list, sheet, row } = page.render();
        assert.equal(sheet, undefined);
        assert.equal(list.data.length, size);
        assert.equal(list.initialNumToRender, 6);
        assert.equal(new Set(list.data.map(list.keyExtractor)).size, size);
        assert.equal(row(0).unreadMessages, 2);
        row(0).onCheckedIn({ homeCheckedInOn: 'now' });
        assert.equal(page.render().row(0).checkIn.homeCheckedInOn, 'now');
        row(0).onPress();
        const first = page.render().sheet;
        first.sheetRequest.workspace.setDraft('keep');
        row(size - 1).onPress();
        assert.equal(page.render().sheet.matchId, String(size - 1));
        assert.equal(page.render().sheet.sheetRequest.workspace.getSnapshot().draft, '');
        page.render().row(0).onPress();
        assert.equal(page.render().sheet.sheetRequest.workspace.getSnapshot().draft, 'keep');
        page.dropFirst();
        assert.equal(page.render().sheet.matchId, '0');
        page.changeAccount();
        assert.equal(page.render().sheet, undefined);
    });
}
