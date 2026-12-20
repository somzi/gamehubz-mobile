import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(file, modules) {
    const source = readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    Function('exports', 'require', outputText)(exports, id => modules[id] ?? {});
    return exports;
}

const { RegionType } = load('types/auth.ts', {});
const { ProfileHeaderCard } = load('components/profile/ProfileHeaderCard.tsx', {
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', StyleSheet: { create: styles => styles } },
    '../../types/auth': { RegionType },
    '../../lib/countries': { getRegionName: region => region === RegionType.EUROPE ? 'Europe' : 'Global' },
    '../../lib/theme': { COLORS: {} },
});

function locationRows(props) {
    const rows = [];
    function visit(node) {
        if (Array.isArray(node)) return node.forEach(visit);
        if (!node?.props) return;
        const children = node.props.children;
        if (node.type === 'View' && node.props.className?.includes('flex-row')) {
            const label = [children].flat().find(child => child?.type === 'Text');
            if (label) rows.push({ label: label.props, icon: children[0].props.children.props });
        }
        visit(children);
    }
    visit(ProfileHeaderCard({ username: 'BIH_Mahir', socialLinks: [], ...props }));
    return rows;
}

test('country and region have independent wrapping rows under the nickname', () => {
    const rows = locationRows({ nickname: 'BIH_Mahir', countryFlag: '🇧🇦', countryName: ' Bosnia and Herzegovina ', region: RegionType.EUROPE });
    assert.deepEqual(rows.map(r => r.label.children), ['BIH_Mahir', 'Bosnia and Herzegovina', 'Europe']);
    assert.equal(rows[1].icon.children, '🇧🇦');
    assert.equal(rows[2].icon.name, 'globe-outline');
    for (const row of rows.slice(1)) assert.equal(row.label.numberOfLines, undefined);
});

test('no extra or empty row when the country or specific region is missing', () => {
    const labels = props => locationRows(props).map(r => r.label.children);
    assert.deepEqual(labels({ countryName: 'Serbia', region: RegionType.ALL }), ['Serbia']);
    assert.deepEqual(labels({ countryName: 'Serbia' }), ['Serbia']);
    assert.deepEqual(labels({ countryName: '  ', region: RegionType.EUROPE }), ['Europe']);
    assert.deepEqual(labels({}), ['Global']);
});
