import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { chooseEntry, configuredExternal, inventoryPackage, LIMITS, matchLockPackage,
  parseLock, readImmutableSources, safeInput, sourceAnalysis, SOURCE_COMMIT, SOURCE_ENTRY, lockVersionMatches,
  sanitizedClosureSummary, selectSourceRevision, compareSourceInputs, FILTER_COMMIT, FILTER_CHANGED_INPUTS,
  validatePackageIdentity, styleAnalysis } from '../prepare-vue3-components-runtime-candidate.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const local = createRequire(join(workspace, 'ibiz-app-hub/components/ibiz-next-vue3/package.json'));
const ts = local('typescript');
const cli = createRequire(fs.realpathSync(local.resolve('@ibiz-template/cli')));
const yaml = cli('yaml');
const cliCore = createRequire(cli.resolve('@ibiz-template/cli-core'));
const valueParser = cliCore('postcss-value-parser');
const postcssScss = createRequire(join(workspace, 'ibiz-app-hub/package.json'))('postcss-scss');

test('AST import analysis distinguishes explicit and inferred type positions without executing code', () => {
  const result = sourceAnalysis(ts, `
import type { IOne } from '@ibiz/model-core';
import { ITwo } from '@ibiz/model-core';
import * as Monaco from 'monaco-editor';
import { h, VNode } from 'snabbdom';
import 'nprogress/nprogress.css';
export * from './public';
const x: ITwo = {} as IOne;
let editor: Monaco.editor.IStandaloneCodeEditor;
const v: VNode = h('div');
const later = () => import('./lazy');
type Imported = typeof import('monaco-editor');
`, 'entry.ts');
  assert.ok(result.references.some(row => row.specifier === '@ibiz/model-core' && row.kind === 'explicit-type'));
  assert.ok(result.references.some(row => row.specifier === '@ibiz/model-core' && row.kind === 'type-position-only-candidate'));
  assert.ok(result.references.some(row => row.specifier === 'monaco-editor' && row.kind === 'type-position-only-candidate'));
  assert.ok(result.references.some(row => row.specifier === 'snabbdom' && row.kind === 'import'));
  assert.ok(result.references.some(row => row.specifier === 'nprogress/nprogress.css' && row.kind === 'import'));
  assert.ok(result.references.some(row => row.specifier === './lazy' && row.kind === 'dynamic-import'));
  assert.deepEqual(result.publicExports, [{ from: './public', typeOnly: false, names: ['*'] }]);
});

test('nonliteral imports, workers, remote I/O and invalid syntax remain unsupported evidence', () => {
  const analysis = sourceAnalysis(ts, `
const a = import(prefix + name);
const b = require(name);
const worker = new Worker(url);
fetch(url);
document.createElement('script');
`, 'runtime.js');
  assert.equal(analysis.hazards.filter(row => row.kind === 'nonliteral-module-reference').length, 2);
  assert.ok(analysis.hazards.some(row => row.expression === 'Worker'));
  assert.ok(analysis.hazards.some(row => row.expression === 'fetch'));
  assert.ok(analysis.hazards.some(row => row.expression === 'document.createElement'));
  assert.throws(() => sourceAnalysis(ts, 'export const = ;'), /Unsupported syntax/);
});

test('SCSS parser records theme dependencies and URL assets without compiling or accepting dynamic paths', () => {
  const result = styleAnalysis(postcssScss, valueParser,
    `@use './tools/mixin.scss' as *;\n@forward './settings/config';\na { background: url('/assets/image.png'); }`, 'style.scss');
  assert.deepEqual(result.references.map(row => row.specifier), ['./tools/mixin.scss', './settings/config']);
  assert.equal(result.assets[0].specifier, '/assets/image.png');
  assert.equal(result.assets[0].verdict, 'ASSET_BYTES_AND_SERVING_UNPROVEN');
  assert.throws(() => styleAnalysis(postcssScss, valueParser, '@use "#{path}";', 'bad.scss'), /Unsupported dynamic/);
  assert.throws(() => styleAnalysis(postcssScss, valueParser, '@import "one", "two";', 'bad.scss'), /Multiple/);
  assert.throws(() => styleAnalysis(postcssScss, valueParser, 'a { background: url($path); }', 'bad.scss'), /Unsupported dynamic/);
});

test('external configuration is an exact list and does not promote unlisted package subpaths', () => {
  const values = configuredExternal(ts, `export default defineConfig({ external: ['vue', 'dayjs'] });`);
  assert.equal(values.includes('vue'), true);
  assert.equal(values.includes('vue/jsx-runtime'), false);
  assert.equal(values.includes('dayjs/locale/zh-cn'), false);
  assert.throws(() => configuredExternal(ts, `x({ external: ['vue', 'vue'] })`));
  assert.throws(() => configuredExternal(ts, `x({ external: config })`));
});

test('structured pnpm lock parser rejects unsupported schemas and duplicate mappings; peer variants remain ambiguous', () => {
  const lock = parseLock(yaml, Buffer.from(`
lockfileVersion: '6.0'
importers: {}
packages:
  /demo@1.2.3(peer@1.0.0):
    resolution: {integrity: sha512-one}
  /demo@1.2.3(peer@2.0.0):
    resolution: {integrity: sha512-two}
`));
  assert.equal(matchLockPackage(lock, 'demo', '1.2.3').length, 2);
  assert.equal(matchLockPackage(lock, 'demo', '1.2.4').length, 0);
  assert.throws(() => parseLock(yaml, Buffer.from(`lockfileVersion: '9.0'\nimporters: {}\npackages: {}\n`)), /Unsupported/);
  assert.throws(() => parseLock(yaml, Buffer.from(`lockfileVersion: '6.0'\nimporters: {}\npackages: {}\npackages: {}\n`)), /duplicate/);
});

test('package entry selection preserves conditional order and exposes browser alternatives and unsupported export arrays', () => {
  const legacy = { name: 'demo', module: './esm.js', main: './node.js', browser: './browser.js' };
  assert.equal(chooseEntry(legacy, 'demo').target, './esm.js');
  assert.equal(chooseEntry(legacy, 'demo', 'browser').target, './browser.js');
  const conditional = { name: 'demo', exports: { '.': { types: './types.d.ts', import: './esm.js', require: './cjs.js' } } };
  assert.equal(chooseEntry(conditional, 'demo').target, './esm.js');
  assert.equal(chooseEntry(conditional, 'demo/private').unsupported, 'unmatched-package-exports-subpath');
  assert.equal(chooseEntry({ name: 'demo', exports: ['./one.js', './two.js'] }, 'demo').unsupported,
    'unsupported-package-export-target');
  assert.equal(chooseEntry({ name: 'demo', exports: '../escape.js' }, 'demo').unsupported,
    'unsupported-package-export-target');
});

test('lock binding requires the installed exact version and preserves explicit aliased package identity', () => {
  assert.equal(lockVersionMatches('1.2.3(peer@4.0.0)', 'demo', '1.2.3'), true);
  assert.equal(lockVersionMatches('@sxzz/popperjs-es@1.3.1', '@sxzz/popperjs-es', '1.3.1'), true);
  assert.equal(lockVersionMatches('/@sxzz/popperjs-es@1.3.1', '@sxzz/popperjs-es', '1.3.1'), true);
  assert.equal(lockVersionMatches('1.2.4', 'demo', '1.2.3'), false);
  assert.equal(lockVersionMatches('^1.2.3', 'demo', '1.2.3'), false);
  assert.equal(lockVersionMatches(null, 'demo', '1.2.3'), false);
  validatePackageIdentity('@popperjs/core', { name: '@sxzz/popperjs-es', version: '1.3.1' },
    'npm:@sxzz/popperjs-es@1.3.1');
  assert.throws(() => validatePackageIdentity('@popperjs/core', { name: '@sxzz/popperjs-es', version: '1.3.1' }),
    /Unproven package alias/);
  assert.throws(() => validatePackageIdentity('@popperjs/core', { name: '@sxzz/popperjs-es', version: '1.3.1' },
    'npm:another-package@1.3.1'), /Unproven package alias/);
});
test('bounded input and package inventory reject escapes, symlinks and oversized files', t => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-components-closure-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const owned = join(root, 'owned'), outside = join(root, 'outside');
  fs.mkdirSync(owned); fs.mkdirSync(outside);
  fs.writeFileSync(join(outside, 'secret'), 'outside');
  fs.writeFileSync(join(owned, 'LICENSE'), 'fixture only');
  fs.writeFileSync(join(owned, 'package.json'), '{"name":"fixture","license":"MIT"}');
  const baseline = inventoryPackage(owned, [owned], { files: 0, bytes: 0 });
  assert.equal(baseline.files.length, 2);
  assert.equal(safeInput(join(owned, 'LICENSE'), [owned]).size, 12);
  assert.throws(() => safeInput(join(owned, 'LICENSE'), [owned], 3), /size/);
  fs.symlinkSync(join(outside, 'secret'), join(owned, 'escape'));
  assert.throws(() => safeInput(join(owned, 'escape'), [owned]), /escapes/);
  assert.throws(() => inventoryPackage(owned, [owned], { files: 0, bytes: 0 }), /Symlink/);
  assert.throws(() => safeInput(join(outside, 'secret'), [owned]), /outside/);
});

test('immutable source export binds exact Git blobs and leaves dirty filter files outside input selection', () => {
  const repo = join(workspace, 'ibiz-app-hub');
  const sources = readImmutableSources(repo);
  assert.equal(sources.commit, SOURCE_COMMIT);
  assert.ok(sources.contents.has(SOURCE_ENTRY));
  assert.ok(sources.contents.has('packages/theme/style/global.scss'));
  const entry = sources.rows.find(row => row.path === SOURCE_ENTRY);
  const original = execFileSync('git', ['--no-pager', '-C', repo, 'show', `${SOURCE_COMMIT}:${SOURCE_ENTRY}`]);
  assert.equal(sources.contents.get(SOURCE_ENTRY), original.toString());
  assert.equal(entry.bytes, original.length);
  assert.ok(sources.rows.length <= LIMITS.sourceFiles);
  assert.ok(sources.rows.every(row => row.mode === '100644' && /^[a-f0-9]{64}$/.test(row.sha256)));
  assert.throws(() => readImmutableSources(repo, 'HEAD'), /match/);
  assert.throws(() => readImmutableSources(repo, '0'.repeat(40)), /not an approved/);
});

test('named revision selection defaults to original and rejects mutable, arbitrary and inherited names', () => {
  assert.deepEqual(selectSourceRevision(), { name: 'pagination', commit: SOURCE_COMMIT });
  assert.deepEqual(selectSourceRevision('pagination-filter'), { name: 'pagination-filter', commit: FILTER_COMMIT });
  for (const name of ['HEAD', SOURCE_COMMIT, 'latest', '__proto__', 'toString', ''])
    assert.throws(() => selectSourceRevision(name), /Unknown source revision/);
});

test('filter revision binds both exact changed blobs including SCSS and preserves entry/config/packages/lock', () => {
  const repo = join(workspace, 'ibiz-app-hub'), baseline = readImmutableSources(repo);
  const filter = readImmutableSources(repo, FILTER_COMMIT);
  const changes = compareSourceInputs(baseline.rows, filter.rows, FILTER_CHANGED_INPUTS);
  assert.deepEqual(changes.map(row => row.path), FILTER_CHANGED_INPUTS);
  assert.ok(changes.every(row => row.before.sha256 !== row.after.sha256 && row.before.gitOid !== row.after.gitOid));
  assert.ok(changes.some(row => row.path.endsWith('.scss')));
  assert.equal(filter.contents.get(SOURCE_ENTRY), baseline.contents.get(SOURCE_ENTRY));
  assert.ok(filter.contents.get(FILTER_CHANGED_INPUTS[1]).includes("from '@floating-ui/dom'"));
  assert.equal(configuredExternal(ts, filter.contents.get('components/ibiz-next-vue3/ibiz.config.ts'))
    .includes('@floating-ui/dom'), true);
  assert.throws(() => compareSourceInputs(baseline.rows, filter.rows, [FILTER_CHANGED_INPUTS[1]]), /unexpected/);
  assert.throws(() => compareSourceInputs(baseline.rows, filter.rows.slice(1), FILTER_CHANGED_INPUTS), /adds or removes/);
  const duplicate = [...baseline.rows.slice(1), baseline.rows[1]];
  assert.throws(() => compareSourceInputs(baseline.rows, duplicate), /Duplicate selected/);
});

test('public summary omits raw package paths and cannot authorize compilation or parent closure', () => {
  const summary = sanitizedClosureSummary({
    contract: 'fixture', sourceCommit: SOURCE_COMMIT, sourceEntry: SOURCE_ENTRY,
    source: { inputs: [], fingerprint: 'hash', runtimeCandidateGraph: [], directStyles: [] },
    externalPolicy: { values: [] }, namedPackages: [], packages: [],
    dependencyGraph: { inputs: [], bytes: 0 }, tools: [], blockers: [{ code: 'UNRESOLVED', file: '/private/path' }],
    verification: { packageInventoryFingerprint: 'hash', currentNodePeakRssKiB: 1 },
    budget: { inventory: { files: 0, bytes: 0 }, build: { aggregateRssCapMiB: 768 } },
  });
  assert.equal(summary.buildExecuted, false);
  assert.equal(summary.compileAuthorized, false);
  assert.equal(summary.parentGateClosed, false);
  assert.ok(!JSON.stringify(summary).includes('/private/path'));
});
