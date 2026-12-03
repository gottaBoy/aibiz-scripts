import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import vm from 'node:vm';
import { BASIS, COREJS, DAYJS, DIAGNOSTIC_BASIS, EXACT_UMD, RAF_CLOCK, FROZEN, LIMITS, analyzeRuntime, assertExportParity, assertFrozen, assertPhaseImage, assertPin,
  collectGraph, compareChunkEdges, compareExportSets, controllerArguments, convertChunk, dayjsBridge, emitStyles,
  expectedPublicExports, freshOutput, identityMetadata, installedCjsBridge, installedCjsScopes, cjsScopeFor,
  auditInstalledCjs, inventory, materializedPath, nativeArguments, resolverOracle,
  rewriteResolved, verifyCache, verifyCanonicalMap, writeCheckpoint, readCheckpoint, writeRecordIndex,
  readRecordBatch, readRecords, materializeBatch, finalizeAudit, verifyOwnedCleanup,
  linkedFailurePriority, finalizeCleanupReceipt, discoverGraph, enumeratePublicPhase,
  buildBridgePhase, integrateBridgePlans } from '../build-vue3-components-linked-candidate.mjs';
import { FixtureSystemLoader, canonicalMapOrigin, normalizeMap, providerIds } from '../probe-vue3-linker-parity.mjs';
import { RESOLVE_EXTENSIONS } from '../build-vue3-components-runtime-candidate.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const root = join(workspace, '.artifacts', 'l02-shared-components-linked-candidate-light-' + randomUUID());
fs.mkdirSync(root, { mode: 0o700 });
after(() => fs.rmSync(root, { recursive: true, force: true }));
const previous = JSON.parse(fs.readFileSync(join(workspace, BASIS.cache, 'build-inputs.private.json')));
const manifest = { ...previous, output: root };
const load = name => {
  const row = previous.toolEntries.find(row => row.name === name);
  return createRequire(row.entry)(row.entry);
};
const babel = load('@babel/core'), sha = bytes => createHash('sha256').update(bytes).digest('hex');
function file(path, body) { fs.mkdirSync(dirname(path), { recursive: true }); fs.writeFileSync(path, body); return path; }
function area(name) { const path = join(root, name); fs.mkdirSync(path); return path; }

test('import is inert and all prior deliveries and reviewed policies stay frozen', () => {
  assertFrozen();
  assert.equal(Object.keys(FROZEN).length, 8);
  assert.equal(BASIS.commit, 'fc676e034f83bf680aae79f5d7eed8bbcb6ee41f');
  assert.equal(previous.external.length, 38);
  assert.deepEqual(RESOLVE_EXTENSIONS, ['.cjs', '.mjs', '.js', '.ts', '.tsx']);
  assert.equal(fs.existsSync(join(root, 'controller-command.private.json')), false);
  assert.equal(fs.existsSync(join(root, 'compile-result.private.json')), false);
});
test('fresh paths refuse old attempts, foreign prefixes, escapes and symlinks', () => {
  const good = join(workspace, '.artifacts/l02-shared-components-linked-candidate-never-created');
  assert.equal(freshOutput(good), good);
  assert.throws(() => freshOutput(root), /NOT_FRESH/);
  assert.throws(() => freshOutput(join(root, 'l02-shared-components-linked-candidate-nested')), /direct/);
  assert.throws(() => freshOutput(join(workspace, '.artifacts/l02-linker-parity-foreign')));
});
test('actual selected inputs must be exact sealed files and preserve peer/package identity', () => {
  const path = file(join(area('pins'), 'input.js'), 'export const value=1');
  const pins = new Map([[path, { file: path, sha256: sha(fs.readFileSync(path)) }]]);
  assert.equal(assertPin(path, pins).file, path);
  assert.throws(() => assertPin(path, new Map()), /UNSEALED/);
  fs.writeFileSync(path, 'changed');
  assert.throws(() => assertPin(path, pins), /DRIFT/);
  const out = join(root, 'virtual-output'), source = '/fixture/source';
  assert.equal(materializedPath(out, '/fixture/source/a/b.ts', source, []), join(out, 'materialized/source/a/b.ts'));
  const first = materializedPath(out, '/pnpm/peer-a/pkg/lib/file.js', source, ['/pnpm/peer-a/pkg']);
  const second = materializedPath(out, '/pnpm/peer-b/pkg/lib/file.js', source, ['/pnpm/peer-b/pkg']);
  assert.notEqual(first, second);
  assert.ok(first.endsWith('/lib/file.js'));
  assert.throws(() => materializedPath(out, '/foreign/file.js', source, []), /IDENTITY/);
});
test('measured cache reuse checks immutable source/key/code/map records and rejects index substitution', () => {
  const cache = join(workspace, BASIS.cache);
  const index = fs.readFileSync(join(cache, 'source-cache-index.private.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  const first = index.find(row => row.file === previous.sourceCodeModules[0].file);
  const subset = { ...previous, sourceCodeModules: previous.sourceCodeModules.slice(0, 1) };
  const checked = verifyCache(cache, subset, Buffer.from(JSON.stringify(first)), 1);
  assert.equal(checked.records.length, 1);
  assert.throws(() => verifyCache(cache, subset, Buffer.from(JSON.stringify({ ...first, codeSha256: '0'.repeat(64) })), 1));
  assert.throws(() => verifyCache(cache, subset, Buffer.from(JSON.stringify({ ...first, key: 'substitute' })), 1));
  assert.throws(() => verifyCache(cache, subset, Buffer.from(JSON.stringify({ ...first, sourceSha256: 'drift' })), 1));
});
test('nested package identity metadata is selected from the original ancestor chain only', () => {
  const base = area('metadata'), input = file(join(base, 'helpers/esm/value.js'), 'export const x=1;');
  file(join(base, 'package.json'), '{"sideEffects":false}');
  file(join(base, 'helpers/esm/package.json'), '{"type":"module"}');
  file(join(base, 'unrelated/package.json'), '{"type":"commonjs"}');
  const observed = [], selected = identityMetadata(input, base, path => observed.push(path));
  assert.deepEqual(selected, [join(base, 'helpers/esm/package.json'), join(base, 'package.json')]);
  assert.deepEqual(observed, selected);
});
test('real resolver retains TS precedence, directory lookup, ordered conditions and require branch', async () => {
  const base = area('resolver'), entry = file(join(base, 'entry.ts'), '');
  file(join(base, 'choice.ts'), ''); file(join(base, 'choice.tsx'), '');
  file(join(base, 'directory/index.tsx'), '');
  file(join(base, 'node_modules/ordered/package.json'), JSON.stringify({ name: 'ordered', type: 'module',
    browser: './browser.js', main: './default.js', exports: { '.': {
      production: './production.js', import: './import.js', require: './require.cjs', default: './default.js' } } }));
  for (const name of ['import.js', 'require.cjs', 'default.js', 'production.js', 'browser.js'])
    file(join(base, 'node_modules/ordered', name), '');
  const oracle = resolverOracle(manifest);
  try {
    assert.equal((await oracle.resolve('./choice', entry)).id, join(base, 'choice.ts'));
    assert.equal((await oracle.resolve('./directory', entry)).id, join(base, 'directory/index.tsx'));
    assert.ok((await oracle.resolve('ordered', entry)).id.endsWith('/import.js'));
    assert.ok((await oracle.resolve('ordered', entry, 'require')).id.endsWith('/require.cjs'));
    assert.deepEqual(await oracle.resolve('vue', entry), { id: 'vue', external: true });
    await assert.rejects(oracle.resolve('vue/private-unlisted', entry), /RESOLUTION_REFUSED/);
  } finally { oracle.close(); }
});
test('runtime AST separates static/literal dynamic edges, CJS and lexical window require', () => {
  const value = analyzeRuntime(babel, `import './a'; export * from './b';
    import('./lazy'); function amd(){const require=window.require;require(['vs/editor'],()=>{});}
    function shadow(require){return require('vue');}`, '/fixture/input.js');
  assert.deepEqual(value.edges.map(row => row.kind), ['import', 'export', 'dynamic']);
  assert.deepEqual(value.unsupported, []); assert.deepEqual(value.commonjs, []);
  assert.deepEqual(analyzeRuntime(babel, `require(name)`, '/fixture/a.js').unsupported, ['NONLITERAL_REQUIRE']);
  assert.ok(analyzeRuntime(babel, `import(name)`, '/fixture/a.js').unsupported.includes('NONLITERAL_DYNAMIC_IMPORT'));
  assert.ok(analyzeRuntime(babel, `await Promise.resolve()`, '/fixture/a.mjs').unsupported.includes('TOP_LEVEL_AWAIT'));
  assert.ok(analyzeRuntime(babel, `const copied=require;copied('vue')`, '/fixture/a.js')
    .unsupported.includes('UNBOUND_REQUIRE_REFERENCE'));
  assert.ok(analyzeRuntime(babel, `factory(exports)`, '/fixture/a.js').commonjs.includes('exports'));
});
test('runtime analysis is compact before descendant awaits and does not return a retained AST', () => {
  const result = analyzeRuntime(babel, `import './child.js';export const value='中文';`, '/fixture/parent.js');
  assert.deepEqual(Object.keys(result).sort(), ['commonjs', 'edges', 'runtimeCode', 'unsupported']);
  assert.equal(Object.hasOwn(result, 'ast'), false);
  assert.ok(result.edges.every(edge => typeof edge.source === 'string' && typeof edge.start === 'number'));
  assert.ok(JSON.stringify(result).length < 500);
});
test('actual resolver DFS includes literal-dynamic/shared roots once at lexical order', async () => {
  const base = area('styles');
  const entry = file(join(base, 'entry.js'), `import './early.scss';import('./lazy.js');import './shared.js';import './late.scss';import('vue');`);
  file(join(base, 'lazy.js'), `import './shared.js';import './dynamic.scss';`);
  file(join(base, 'shared.js'), `import './shared.scss';`);
  for (const name of ['early', 'late', 'shared', 'dynamic']) file(join(base, name + '.scss'), '.x{}');
  const oracle = resolverOracle(manifest);
  try {
    const graph = await collectGraph({ babel, entry, readCode: path => fs.readFileSync(path, 'utf8'),
      resolveReference: oracle.resolve, inspect: path => assert.ok(fs.existsSync(path)),
      sourceFile: () => true, requiredStyles: [join(base, 'dynamic.scss')] });
    assert.deepEqual(graph.styles.map(path => path.slice(base.length + 1)), ['early.scss', 'shared.scss', 'dynamic.scss', 'late.scss']);
    assert.equal(graph.dynamicStylesEager, true);
    assert.equal(graph.edges.filter(edge => edge.external).length, 1);
    await assert.rejects(collectGraph({ babel, entry, readCode: path => fs.readFileSync(path, 'utf8'),
      resolveReference: oracle.resolve, inspect() {}, sourceFile: () => true,
      requiredStyles: [join(base, 'missing.scss')] }), /MISSING_REQUIRED_STYLE_ROOT/);
  } finally { oracle.close(); }
});
test('graph refuses unreviewed installed CJS, missing edges and nonliteral style loading', async () => {
  const base = area('graph-refusals'), cjs = file(join(base, 'foreign.js'), `module.exports=require('vue')`);
  await assert.rejects(collectGraph({ babel, entry: cjs, readCode: path => fs.readFileSync(path, 'utf8'),
    inspect() {}, sourceFile: () => false, resolveReference() { throw Error('should not resolve'); } }), /UNREVIEWED_INSTALLED_CJS/);
  const dynamic = file(join(base, 'dynamic.js'), `import(styleName)`);
  await assert.rejects(collectGraph({ babel, entry: dynamic, readCode: path => fs.readFileSync(path, 'utf8'),
    inspect() {}, sourceFile: () => true, resolveReference() {} }), /NONLITERAL_DYNAMIC_IMPORT/);
  const missing = file(join(base, 'missing.js'), `import './missing.scss'`);
  const oracle = resolverOracle(manifest);
  try { await assert.rejects(collectGraph({ babel, entry: missing, readCode: path => fs.readFileSync(path, 'utf8'),
    inspect() {}, sourceFile: () => true, resolveReference: oracle.resolve }), /RESOLUTION_REFUSED/); }
  finally { oracle.close(); }
});
test('reviewed installed CJS is an explicit graph boundary without dropping surrounding eager styles', async () => {
  const base = area('boundary'), input = file(join(base, 'entry.js'), `import './early.scss';import './selected.js';import('./last.js');`);
  const selected = file(join(base, 'selected.js'), `module.exports=require('./untraversed.js');`);
  file(join(base, 'early.scss'), '.early{}'); file(join(base, 'last.js'), `import './late.scss';`);
  file(join(base, 'late.scss'), '.late{}');
  const oracle = resolverOracle(manifest);
  try {
    const graph = await collectGraph({ babel, entry: input, readCode: path => fs.readFileSync(path, 'utf8'),
      inspect() {}, sourceFile: path => path !== selected, resolveReference: oracle.resolve,
      cjsBoundary: path => path === selected });
    assert.equal(graph.nodes.find(row => row.file === selected).cjsBoundary, true);
    assert.deepEqual(graph.styles, [join(base, 'early.scss'), join(base, 'late.scss')]);
    assert.ok(!graph.edges.some(row => row.source === './untraversed.js'));
  } finally { oracle.close(); }
});
test('diagnostic collector reports two unknown CJS boundaries and continues ESM edges while normal compile refuses', async () => {
  const base = area('diagnostic'), entry = file(join(base, 'entry.js'), `import './one.js';import './normal.js';import('./two.js');`);
  const one = file(join(base, 'one.js'), `module.exports=require('not-traversed-one');`);
  const two = file(join(base, 'two.js'), `exports.value=require('not-traversed-two');`);
  file(join(base, 'normal.js'), `export const ok=1;`);
  const oracle = resolverOracle(manifest), findings = [];
  const options = { babel, entry, readCode: path => fs.readFileSync(path, 'utf8'),
    inspect: path => ({ file: path, bytes: fs.statSync(path).size, sha256: sha(fs.readFileSync(path)) }),
    sourceFile: path => ![one, two].includes(path), resolveReference: oracle.resolve };
  try {
    const graph = await collectGraph({ ...options, diagnosticCjs: true,
      onUnreviewedBoundary: finding => findings.push(finding) });
    assert.deepEqual(findings.map(row => row.file), [one, two]);
    assert.ok(findings.every(row => row.sha256.length === 64 && row.traversedClosure === false));
    assert.equal(graph.unreviewedCjs.length, 2); assert.equal(graph.successfulCompilation, false);
    assert.ok(graph.nodes.some(row => row.file === join(base, 'normal.js')));
    assert.ok(!oracle.decisions.some(row => row.specifier.startsWith('not-traversed')));
    await assert.rejects(collectGraph(options), /UNREVIEWED_INSTALLED_CJS/);
    fs.writeFileSync(one, 'module.exports=require(dynamicName)');
    const unsupported = await collectGraph({ ...options, diagnosticCjs: true });
    assert.ok(unsupported.unreviewedCjs[0].unsupported.includes('NONLITERAL_REQUIRE'));
    await assert.rejects(collectGraph(options), /UNSUPPORTED_RUNTIME_MODULE/);
    const invalid = file(join(base, 'invalid.js'), 'export const = ;');
    await assert.rejects(collectGraph({ ...options, entry: invalid, diagnosticCjs: true }), /Unexpected/);
  } finally { oracle.close(); }
});
test('structured rewrite uses only exact provider IDs and resolved original internal targets', async () => {
  const source = `import * as Vue from 'vue';export {value} from './actual.js';
    export const run=()=>import('vue');function amd(){const require=window.require;require(['vs']);}`;
  const analysis = analyzeRuntime(babel, source, '/original/entry.js');
  const edges = analysis.edges.map(edge => ({ ...edge, external: edge.source === 'vue',
    to: edge.source === 'vue' ? 'vue' : '/original/actual.js' }));
  const destination = join(root, 'rewrite/entry.js'), target = join(root, 'rewrite/peer/actual.js');
  const value = await rewriteResolved(babel, source, '/original/entry.js', destination, edges,
    new Map([['/original/actual.js', target]]), ['vue']);
  assert.ok(value.code.includes(providerIds(['vue']).forward.get('vue')));
  assert.ok(value.code.includes('./peer/actual.js'));
  assert.ok(value.code.includes('window.require'));
  assert.equal(resolve(dirname(destination), value.map.sources[0]), '/original/entry.js');
  await assert.rejects(rewriteResolved(babel, `require('vue')`, '/original/a.js', destination,
    [{ ...analyzeRuntime(babel, `require('vue')`, '/original/a.js').edges[0], to: 'vue', external: true }], new Map(), ['vue']),
  /RESIDUAL_UNSHADOWED_REQUIRE/);
  await assert.rejects(rewriteResolved(babel, `export const x='aibiz-parity-provider:collision'`, '/a.js', destination, [], new Map(), ['vue']),
    /SENTINEL_COLLISION/);
});
test('complete public-name enumeration and native/conversion comparison reject drops and unknown stars', () => {
  const sources = new Map([
    ['/a.js', `export * from './b';export {x as renamed} from './b';export const local=1;`],
    ['/b.js', `export const x=2;export function method(){};export default 3;`],
  ]);
  const graph = { entry: '/a.js', nodes: [{ file: '/a.js', edges: [{ source: './b', kind: 'export', to: '/b.js' }] },
    { file: '/b.js', edges: [] }] };
  assert.deepEqual(expectedPublicExports(babel, graph, path => sources.get(path)), ['local', 'method', 'renamed', 'x']);
  const equal = compareExportSets(['x', 'method'], ['method', 'x'], ['x', 'method']);
  assertExportParity(equal);
  assert.throws(() => assertExportParity(compareExportSets(['x', 'method'], ['x'], ['x'])), /missingNative/);
  sources.set('/a.js', `export * from 'vue'`);
  graph.nodes[0].edges = [{ source: 'vue', kind: 'export', to: 'vue', external: true }];
  assert.throws(() => expectedPublicExports(babel, graph, path => sources.get(path)), /PROVIDER_STAR/);
});
test('public names include only outer function/class/destructured-variable bindings and match actual Rollup exports', async () => {
  const base = area('outer-exports'), entry = file(join(base, 'entry.js'), `
    export function calculate(input, {value: renamed}, fallback=1, ...rest) {
      const privateLocal=input; function nested(nestedParam){return nestedParam;}
      return nested(privateLocal)+renamed+fallback+rest.length;
    }
    export async function lookup(id, {selected}={selected:1}) {
      const privateAsyncLocal=selected; return id+privateAsyncLocal;
    }
    export function* iterator(start=0, ...items) {const privateGeneratorLocal=start;yield privateGeneratorLocal+items.length;}
    export async function* asyncIterator({token}, ...remaining) {const privateAsyncGenerator=token;yield privateAsyncGenerator+remaining.length;}
    export class Service {
      constructor(config){this.config=config;} method({key}){const privateMethodLocal=key;return privateMethodLocal;}
    }
    export const {first: publicValue, deep:{nested: publicNested=2}, ...publicRest}=
      {first:1,deep:{nested:2},another:3};
    export let [publicHead,,...publicTail]=[1,2,3];
    export const callback=({privateArrowParam})=>{const privateArrowLocal=privateArrowParam;return privateArrowLocal;}, plain=1;
    export default function secretDefault(defaultParam){const privateDefaultLocal=defaultParam;return privateDefaultLocal;}
    export {plain as renamedPublic, publicValue as aliasValue};
  `);
  const expected = ['Service', 'aliasValue', 'asyncIterator', 'calculate', 'callback', 'default',
    'iterator', 'lookup', 'plain', 'publicHead', 'publicNested', 'publicRest', 'publicTail', 'publicValue', 'renamedPublic'].sort();
  const graph = { entry, nodes: [{ file: entry, edges: [] }] };
  const enumerated = expectedPublicExports(babel, graph, path => fs.readFileSync(path, 'utf8'));
  assert.deepEqual(enumerated, expected);
  const declaration = babel.parseSync(fs.readFileSync(entry, 'utf8')).program.body[0].declaration;
  assert.ok(Object.keys(babel.types.getBindingIdentifiers(declaration)).includes('input'),
    'Regression fixture must expose the old parameter-leaking API');
  assert.deepEqual(Object.keys(babel.types.getOuterBindingIdentifiers(declaration)), ['calculate']);
  const rollup = load('rollup'), bundle = await rollup.rollup({ input: entry });
  try {
    const output = await bundle.generate({ format: 'system' }), chunk = output.output.find(row => row.type === 'chunk');
    assert.deepEqual([...chunk.exports].sort(), expected);
    assertExportParity(compareExportSets(enumerated, chunk.exports, chunk.exports));
    assert.throws(() => assertExportParity(compareExportSets(enumerated, [...chunk.exports, 'input'], chunk.exports)), /extraNative/);
    assert.throws(() => assertExportParity(compareExportSets(enumerated, chunk.exports, [...chunk.exports, 'privateLocal'])), /extraConverted/);
  } finally { await bundle.close(); }
});
test('outer-binding correction preserves default aliases and refuses ambiguous/cyclic/provider stars', () => {
  const sources = new Map([
    ['/entry.js', `export {default as chosen, renamed as publicAlias} from './values';export default function privateDefault(param){};`],
    ['/values.js', `export default class PrivateClass{};export const renamed=1;`],
  ]);
  let graph = { entry: '/entry.js', nodes: [
    { file: '/entry.js', edges: [{ source: './values', kind: 'export', to: '/values.js' }] },
    { file: '/values.js', edges: [] },
  ] };
  assert.deepEqual(expectedPublicExports(babel, graph, path => sources.get(path)), ['chosen', 'default', 'publicAlias']);
  sources.set('/entry.js', `export * from './left';export * from './right';`);
  sources.set('/left.js', 'export const same=1;'); sources.set('/right.js', 'export const same=2;');
  graph = { entry: '/entry.js', nodes: [
    { file: '/entry.js', edges: [{ source: './left', kind: 'export', to: '/left.js' },
      { source: './right', kind: 'export', to: '/right.js' }] },
    { file: '/left.js', edges: [] }, { file: '/right.js', edges: [] },
  ] };
  assert.throws(() => expectedPublicExports(babel, graph, path => sources.get(path)), /STAR_AMBIGUITY/);
  sources.set('/left.js', `export * from './entry';`);
  graph.nodes[1].edges = [{ source: './entry', kind: 'export', to: '/entry.js' }];
  assert.throws(() => expectedPublicExports(babel, graph, path => sources.get(path)), /STAR_CYCLE/);
  sources.set('/entry.js', `export * from 'vue';`);
  graph.nodes[0].edges = [{ source: 'vue', kind: 'export', to: 'vue', external: true }];
  assert.throws(() => expectedPublicExports(babel, graph, path => sources.get(path)), /PROVIDER_STAR/);
});
test('ordered per-chunk import/dynamic topology binds actual native and converted paths', () => {
  const out = join(root, 'edge-comparison'), native = join(out, 'native/chunks/lazy.js');
  const converted = join(out, 'output/chunks/lazy.system.js'), entry = join(out, 'output/index.system.js');
  const ids = providerIds(['vue']);
  const metadata = { imports: [{ path: ids.forward.get('vue'), kind: 'import-statement', external: true },
    { path: 'native/chunks/lazy.js', kind: 'dynamic-import', external: false }] };
  const row = { output: { file: entry }, imports: ['vue'], dynamicImports: ['./chunks/lazy.system.js'] };
  const compared = compareChunkEdges(out, metadata, row, new Set([native]), new Set([entry, converted]), ids);
  assert.deepEqual(compared.actual, compared.expected);
  assert.throws(() => compareChunkEdges(out, { imports: [{ path: 'unknown', kind: 'import-statement', external: true }] },
    row, new Set(), new Set([entry, converted]), ids), /UNKNOWN_NATIVE_PROVIDER/);
});
test('real per-chunk Rollup conversion preserves exports, live update and actual dynamic output edge', async () => {
  const base = area('convert'), native = join(base, 'native'), output = join(base, 'output');
  const entry = file(join(native, 'index.js'), `import * as Vue from '${providerIds(['vue']).forward.get('vue')}';
    export let count=0;export function increment(){count++;}export const run=async()=>({same:Vue.fixtureToken,
    lazy:(await import('./chunks/lazy.js')).text});`);
  const lazy = file(join(native, 'chunks/lazy.js'), `export const text='中文 😀';`);
  for (const path of [entry, lazy]) {
    const body = fs.readFileSync(path, 'utf8');
    file(path + '.map', JSON.stringify({ version: 3, file: path, sources: [path], sourcesContent: [body],
      names: [], mappings: 'AAAA' }));
  }
  const scoped = { ...manifest, output: base }, files = new Set([entry, lazy]), ids = providerIds(['vue']);
  const first = await convertChunk(scoped, entry, files, join(output, 'index.system.js'), ids);
  const second = await convertChunk(scoped, lazy, files, join(output, 'chunks/lazy.system.js'), ids);
  assert.deepEqual(first.exports, ['count', 'increment', 'run']);
  assert.deepEqual(first.imports, ['vue']);
  assert.deepEqual(first.dynamicImports, ['./chunks/lazy.system.js']);
  const loader = new FixtureSystemLoader(new Set([first.output.file, second.output.file]), { vue: { fixtureToken: 'exact' } });
  const namespace = await loader.load(first.output.file); assert.equal(namespace.count, 0);
  namespace.increment(); assert.equal(namespace.count, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(await namespace.run())), { same: 'exact', lazy: '中文 😀' });
  assert.throws(() => assertExportParity(compareExportSets(first.exports, first.exports, ['run'])), /missingConverted/);
});
test('canonical maps bind exact root and contents and reject a same-basename foreign source', () => {
  const base = area('maps'), original = file(join(base, 'original/input.js'), `export const text='中文 😀 é';`);
  const map = file(join(base, 'output/input.js.map'), JSON.stringify({ version: 3, sources: ['../original/input.js'],
    names: [], mappings: 'AAAA', sourcesContent: [fs.readFileSync(original, 'utf8')] }));
  const pins = new Map([[original, { file: original, sha256: sha(fs.readFileSync(original)) }]]);
  assert.equal(verifyCanonicalMap(map, pins).sources[0].file, original);
  const foreign = file(join(base, 'foreign/input.js'), fs.readFileSync(original));
  fs.writeFileSync(map, JSON.stringify({ version: 3, sources: ['../foreign/input.js'],
    names: [], mappings: 'AAAA', sourcesContent: [fs.readFileSync(foreign, 'utf8')] }));
  assert.throws(() => verifyCanonicalMap(map, pins), /UNKNOWN_CANONICAL_MAP_SOURCE/);
});
test('native/controller contracts retain exact externals, one child and unchanged hard bounds', () => {
  const ids = providerIds(previous.external), args = nativeArguments(root, { entry: '/entry.ts', providers: [...ids.reverse] });
  assert.equal(args.filter(value => value.startsWith('--external:')).length, 38);
  assert.ok(args.every(value => !value.startsWith('--external:vue')));
  assert.ok(args.includes('--conditions=module')); assert.ok(!args.some(value => value.includes('module,production')));
  assert.equal(LIMITS.aggregate, LIMITS.controller + LIMITS.compile + LIMITS.launcher);
  assert.equal(LIMITS.childKiB, 256 * 1024); assert.equal(LIMITS.mainHeap, 256); assert.equal(LIMITS.maxChildren, 1);
  const controller = controllerArguments(root, manifest);
  assert.ok(controller.includes('--property=RuntimeMaxSec=590'));
  assert.ok(controller.includes('--property=MemorySwapMax=0'));
  assert.ok(controller.includes('--property=MemoryMax=167772160'));
  assertPhaseImage({ rssKiB: 440000, hwmKiB: 440000 });
  assert.throws(() => assertPhaseImage({ rssKiB: 100000, hwmKiB: 460000 }), /FINAL_PHASE_MEMORY_BOUND/);
  assert.throws(() => assertPhaseImage({ rssKiB: 270000, hwmKiB: 270000 }, true), /FINAL_CHILD_MEMORY_BOUND/);
});
test('phase checkpoints and fixed-size disk records bind input bytes, unique indexes and completeness', () => {
  const base = area('phase-records'), input = file(join(base, 'build-inputs.private.json'), '{"basis":"tiny"}');
  const scoped = { ...manifest, output: base, builderSha256: 'tiny-reviewed-builder' };
  const source = file(join(base, 'source.txt'), 'original-source');
  const pin = { file: source, bytes: fs.statSync(source).size, sha256: sha(fs.readFileSync(source)) };
  const rows = Array.from({ length: 65 }, (_, index) => ({ file: '/original/' + index, value: index }));
  const index = writeRecordIndex(base, 'fixture-nodes', rows);
  assert.deepEqual(index.shards.map(row => row.count), [32, 32, 1]);
  writeCheckpoint(base, scoped, 'discovery', { index }, [pin]);
  const saved = readCheckpoint(base, scoped, 'discovery');
  assert.equal([...readRecords(base, saved.data.index)].length, 65);
  assert.deepEqual(readRecordBatch(base, index, 1).map(row => row.index), Array.from({ length: 32 }, (_, x) => x + 32));
  assert.throws(() => writeRecordIndex(base, 'duplicate-nodes', [rows[0], rows[0]]), /DUPLICATE_RECORD_IDENTITY/);
  assert.throws(() => readRecordBatch(base, { ...index, count: 64 }, 2), /equal/);
  assert.throws(() => readRecordBatch(base, { ...index, name: '../outside' }, 0));
  const checkpoint = fs.readFileSync(join(base, 'checkpoints/discovery.private.json'));
  assert.throws(() => writeCheckpoint(base, scoped, 'discovery', { replacement: true }), /EEXIST/);
  assert.deepEqual(fs.readFileSync(join(base, 'checkpoints/discovery.private.json')), checkpoint);
  fs.writeFileSync(source, 'changed');
  assert.throws(() => readCheckpoint(base, scoped, 'discovery'), /PHASE_INPUT_DRIFT/);
  fs.writeFileSync(source, 'original-source'); fs.writeFileSync(input, '{"basis":"changed"}');
  assert.throws(() => readCheckpoint(base, scoped, 'discovery'), /BASIS_DRIFT/);
});
test('record reader rejects shard/content/index substitution even when supplied envelope hash is refreshed', () => {
  const base = area('record-refusal'), index = writeRecordIndex(base, 'nodes', [{ file: '/a', value: 1 }, { file: '/b', value: 2 }]);
  const path = index.shards[0].file, original = fs.readFileSync(path);
  fs.writeFileSync(path, '[]');
  assert.throws(() => readRecordBatch(base, index, 0), /SHARD_DRIFT/);
  fs.writeFileSync(path, original);
  const changed = JSON.parse(original); changed[0].data.value = 99;
  fs.writeFileSync(path, JSON.stringify(changed));
  const modified = { ...index, shards: [{ ...index.shards[0], sha256: sha(fs.readFileSync(path)) }] };
  assert.throws(() => readRecordBatch(base, modified, 0), /CONTENT_DRIFT/);
  changed[0].sha256 = sha(Buffer.from(JSON.stringify(changed[0].data))); changed[1].index = 0;
  fs.writeFileSync(path, JSON.stringify(changed)); modified.shards[0].sha256 = sha(fs.readFileSync(path));
  assert.throws(() => readRecordBatch(base, modified, 0), /INDEX_SEQUENCE/);
});
test('tiny actual materialization spans immutable 32-record batches and final audit refuses missing or drifting output', async () => {
  const base = area('batch-materialization');
  const scoped = { ...manifest, output: base, builderSha256: 'tiny-batch-builder', sourceRoot: join(base, 'source') };
  file(join(base, 'build-inputs.private.json'), JSON.stringify({ immutable: true }));
  const records = [], mappings = [];
  for (let index = 0; index < 33; index += 1) {
    const source = file(join(base, 'source', `${index}.js`), `export const value${index}='中文 😀';`);
    const destination = join(base, 'materialized', `${index}.js`), pin = {
      file: source, bytes: fs.statSync(source).size, sha256: sha(fs.readFileSync(source)),
    };
    records.push({ file: source, destination, kind: 'module', original: pin, code: pin, map: null, edges: [] });
    mappings.push({ file: source, destination });
  }
  const config = file(join(base, 'source/tsconfig.json'), '{"compilerOptions":{"target":"ES2020"}}');
  const configPin = { file: config, bytes: fs.statSync(config).size, sha256: sha(fs.readFileSync(config)) };
  records.push({ file: config, kind: 'metadata', destination: join(base, 'materialized/tsconfig.json'),
    original: configPin, code: configPin });
  const index = writeRecordIndex(base, 'materialization-plan', records);
  const mapping = writeRecordIndex(base, 'target-mappings', mappings);
  writeCheckpoint(base, scoped, 'integration', { index, mapping, config, entry: mappings[0].destination,
    originalEntry: records[0].file, styles: [], theme: configPin, allRequiredStylesPresent: true });
  writeCheckpoint(base, scoped, 'public-exports', { expectedExports: ['value0'] });
  await materializeBatch(base, scoped, 0);
  const first = readCheckpoint(base, scoped, 'materialized-00000');
  assert.equal(first.data.records.length, 32);
  assert.throws(() => finalizeAudit(base, scoped), /ENOENT/);
  await materializeBatch(base, scoped, 1); finalizeAudit(base, scoped);
  const complete = readCheckpoint(base, scoped, 'audit-complete').data;
  assert.equal(complete.moduleIndex.count, 33); assert.equal(complete.metadataIndex.count, 1);
  assert.equal([...readRecords(base, complete.moduleIndex)].length, 33);
  assert.deepEqual(complete.expectedExports, ['value0']);
  const output = fs.readFileSync(mappings[0].destination);
  assert.ok(output.toString().includes('中文 😀'));
  const pins = new Map(records.map(row => [row.original.file, row.original]));
  verifyCanonicalMap(mappings[0].destination + '.map', pins);
  fs.writeFileSync(mappings[0].destination, 'tampered');
  assert.throws(() => finalizeAudit(base, scoped), /OUTPUT_DRIFT/);
});
test('maintained staged discovery/export/real dayjs bridge/integration/materialization retain exact resolved map topology', async () => {
  const base = area('staged-pipeline'), sourceRoot = join(base, 'source'), component = join(sourceRoot, 'components/ibiz-next-vue3');
  const locale = previous.files.find(row => row.file.endsWith(DAYJS.suffix)).file;
  const entry = file(join(component, 'src/entry.js'), `import required from ${JSON.stringify(locale)};
    import './fixture.scss';export function run(value){return [value,required.name];}`);
  const style = file(join(component, 'src/fixture.scss'), '.fixture{color:red}');
  const pkg = file(join(component, 'package.json'), '{"name":"tiny-component","type":"module"}');
  const config = file(join(component, 'tsconfig.json'), '{"compilerOptions":{"target":"ES2020"}}');
  const pins = [entry, style, pkg, config].map(path => ({
    file: path, bytes: fs.statSync(path).size, sha256: sha(fs.readFileSync(path)),
  }));
  const scoped = { ...manifest, output: base, builderSha256: 'tiny-staged-builder', originalSourceEntry: entry,
    sourceRoot, expectedStyles: [style], theme: config, cacheRecords: [], sources: pins };
  file(join(base, 'build-inputs.private.json'), JSON.stringify({ scopedFixture: true }));
  await discoverGraph(base, scoped); await enumeratePublicPhase(base, scoped);
  const discovery = readCheckpoint(base, scoped, 'discovery').data;
  assert.equal(discovery.bridgeJobs.length, 1); assert.equal(discovery.bridgeJobs[0].name, 'dayjs');
  assert.equal(readCheckpoint(base, scoped, 'public-exports').data.expectedExports.join(','), 'run');
  await buildBridgePhase(base, scoped, 0); await integrateBridgePlans(base, scoped);
  const plan = readCheckpoint(base, scoped, 'integration').data;
  const mapping = new Map([...readRecords(base, plan.mapping)].map(row => [row.data.file, row.data.destination]));
  const bridge = readCheckpoint(base, scoped, 'bridge-00000').data;
  assert.equal(mapping.get(locale), mapping.get(bridge.redirects[0][1]));
  assert.ok([...readRecords(base, plan.index)].every(row => !Object.hasOwn(row.data, 'ast')));
  for (let batch = 0; batch < plan.index.shards.length; batch += 1) await materializeBatch(base, scoped, batch);
  finalizeAudit(base, scoped);
  const audit = readCheckpoint(base, scoped, 'audit-complete').data;
  assert.deepEqual(audit.expectedExports, ['run']); assert.equal(audit.styles[0].sha256, pins[1].sha256);
  assert.ok(fs.readFileSync(audit.entry, 'utf8').includes('run(value)'));
  const selected = new Map([...previous.files, ...pins].map(row => [row.file, row]));
  verifyCanonicalMap(audit.entry + '.map', selected);
  assert.equal(sha(fs.readFileSync(style)), pins[1].sha256);
  assert.equal(fs.readFileSync(mapping.get(style), 'utf8'), '');
  assert.deepEqual(JSON.parse(fs.readFileSync(audit.materializedTsconfig.file)), JSON.parse(fs.readFileSync(config)));
});

function cleanupMock(states, groups, images = []) {
  let round = 0; const calls = [];
  const deps = {
    inspectUnit(unit) { calls.push(['inspect', unit, round]); const value = states[Math.min(round, states.length - 1)];
      if (value instanceof Error) throw value; return value; },
    stopUnit(unit) { calls.push(['stop', unit]); }, unloadUnit(unit) { calls.push(['unload', unit]); },
    groupExists() { return groups[Math.min(round, groups.length - 1)]; }, groupPids() { return []; },
    inspectProcess(pid) { const value = images[Math.min(round, images.length - 1)] ?? null;
      if (value instanceof Error) throw value; return value && { pid, ...value }; },
    async wait() { round += 1; },
  };
  return { deps, calls };
}
const absentUnit = { MainPID: '0', ControlGroup: '', LoadState: 'not-found', ActiveState: 'inactive' };
const exactGroup = '/sys/fs/cgroup/user/task-owned.service';
test('cleanup observes delayed exact unit unload/cgroup removal and preserves a historical missing flag', async () => {
  const mock = cleanupMock([
    { MainPID: '0', ControlGroup: '/user/task-owned.service', LoadState: 'loaded', ActiveState: 'failed' },
    absentUnit, absentUnit,
  ], [true, true, false]);
  const result = await verifyOwnedCleanup({ units: ['task-owned.service'], groups: [exactGroup], images: [],
    historicalCleanup: {} }, mock.deps, 4, 0);
  assert.equal(result.exactUnitsUnloaded, true); assert.equal(result.exactCgroupsAbsent, true);
  assert.equal(result.attempts, 3); assert.equal(result.originalHistoricalCleanupFlagsUsedAsEvidence, false);
  assert.deepEqual(mock.calls.filter(row => row[0] === 'unload'), [['unload', 'task-owned.service']]);
});
test('cleanup stops only an exact active owned unit then verifies process starttime exit', async () => {
  const mock = cleanupMock([
    { MainPID: '17', ControlGroup: '/user/task-owned.service', LoadState: 'loaded', ActiveState: 'active' },
    absentUnit,
  ], [true, false], [{ startTicks: 'original', exe: '/node' }, null]);
  const report = await verifyOwnedCleanup({ units: ['task-owned.service'], groups: [exactGroup],
    images: [{ pid: 17, startTicks: 'original', exe: '/node' }] }, mock.deps, 3, 0);
  assert.equal(report.allRecordedProcessImagesExited, true);
  assert.deepEqual(mock.calls.filter(row => row[0] === 'stop'), [['stop', 'task-owned.service']]);
  const descendant = cleanupMock([
    { MainPID: '0', ControlGroup: '/user/task-owned.service', LoadState: 'loaded', ActiveState: 'failed' },
    absentUnit,
  ], [true, false]);
  descendant.deps.groupPids = () => [18];
  assert.equal((await verifyOwnedCleanup({ units: ['task-owned.service'], groups: [exactGroup], images: [] },
    descendant.deps, 3, 0)).exactCgroupsAbsent, true);
  assert.deepEqual(descendant.calls.filter(row => row[0] === 'stop'), [['stop', 'task-owned.service']]);
});
test('cleanup inspection errors, surviving PID identity and unexpected cgroups never count as exited', async () => {
  const inspection = new Error('inspection unavailable');
  const mocks = [
    cleanupMock([inspection], [false]),
    cleanupMock([absentUnit], [false], [{ startTicks: 'still-live', exe: '/node' }]),
    cleanupMock([{ ...absentUnit, ControlGroup: '/user/unrelated.service' }], [false]),
  ];
  for (const mock of mocks) await assert.rejects(verifyOwnedCleanup({ units: ['task-owned.service'], groups: [exactGroup],
    images: [{ pid: 17, startTicks: 'still-live', exe: '/node' }] }, mock.deps, 2, 0),
  error => error.cleanupEvidence.confirmed === false);
});
test('only an exact disappearing cgroup.procs race is recoverable after confirmed absence', async () => {
  let existsCalls = 0;
  const mock = cleanupMock([absentUnit], [false]);
  mock.deps.groupExists = () => ++existsCalls === 1;
  mock.deps.groupPids = () => { throw Object.assign(new Error('removed'), {
    code: 'ENOENT', path: join(exactGroup, 'cgroup.procs'),
  }); };
  const spec = { units: ['task-owned.service'], groups: [exactGroup], images: [] };
  assert.equal((await verifyOwnedCleanup(spec, mock.deps, 2, 0)).exactCgroupsAbsent, true);
  existsCalls = 0;
  mock.deps.groupPids = () => { throw Object.assign(new Error('unrelated missing input'), {
    code: 'ENOENT', path: '/unrelated/private-file',
  }); };
  await assert.rejects(verifyOwnedCleanup(spec, mock.deps, 2, 0), /unrelated/);
});
test('resource violation stays primary over derivative missing-receipt and cleanup errors without mutating receipt', () => {
  const original = { status: 'CLEANUP_FAILED', monitorFailure: { message: 'Owned process RSS/VmHWM bound: 17' },
    nativeCompileFailure: { code: 'NATIVE_EXIT_WITHOUT_RECEIPT', message: 'missing receipt after forced stop' },
    cleanup: { failure: { message: 'group pending removal' } } };
  const snapshot = JSON.stringify(original); Object.freeze(original);
  const result = linkedFailurePriority(original);
  assert.equal(result.primaryFailure, original.monitorFailure);
  assert.equal(result.originalNativeCompileFailure, original.nativeCompileFailure);
  assert.equal(result.originalCleanupFailure, original.cleanup.failure);
  assert.equal(JSON.stringify(original), snapshot);
});
test('independent final receipt verifies historical missing flag rather than altering original failures and refuses rewrites', async () => {
  const base = area('cleanup-final-receipt');
  const original = { status: 'CLEANUP_FAILED', cleanup: {}, execution: { closeObserved: true, code: 255 },
    monitorFailure: { message: 'Owned process RSS/VmHWM bound: 17' },
    nativeCompileFailure: { code: 'NATIVE_EXIT_WITHOUT_RECEIPT', message: 'stopped during audit' } };
  const originalPath = file(join(base, 'controller-result.private.json'), JSON.stringify(original));
  const snapshot = fs.readFileSync(originalPath), mock = cleanupMock([absentUnit], [false]);
  const spec = { units: ['task-owned.service'], groups: [exactGroup],
    images: [{ pid: 17, startTicks: 'old', exe: '/node' }] };
  const result = await finalizeCleanupReceipt(base, original, spec, mock.deps, () => ({ stable: true }),
    { file: originalPath, sha256: sha(snapshot), bytes: snapshot.length });
  assert.equal(result.allOwnedUnitsProcessesExited, true); assert.equal(result.compileAccepted, false);
  assert.equal(result.compileStatus, 'CLEANUP_FAILED');
  assert.equal(result.primaryFailure.message, original.monitorFailure.message);
  assert.equal(original.cleanup.allObservedOwnedCompileImagesExited, undefined);
  assert.deepEqual(fs.readFileSync(originalPath), snapshot);
  const saved = fs.readFileSync(join(base, 'final.private.json')), count = mock.calls.length;
  await assert.rejects(finalizeCleanupReceipt(base, original, spec, mock.deps, () => ({ stable: true })),
    /FINAL_RECEIPT_IMMUTABLE/);
  assert.equal(mock.calls.length, count); assert.deepEqual(fs.readFileSync(join(base, 'final.private.json')), saved);
});
test('failed final inspection retains a failed receipt and creates no false final success', async () => {
  const base = area('cleanup-final-failure'), mock = cleanupMock([new Error('cannot inspect exact unit')], [false]);
  await assert.rejects(finalizeCleanupReceipt(base, { status: 'FAILED', execution: { closeObserved: true } },
    { units: ['task-owned.service'], groups: [exactGroup], images: [] }, mock.deps, () => ({ stable: true })),
  /cannot inspect exact unit/);
  assert.equal(fs.existsSync(join(base, 'final.private.json')), false);
  const failures = fs.readdirSync(base).filter(name => name.startsWith('finalizer-failure-'));
  assert.equal(failures.length, 1);
  const result = JSON.parse(fs.readFileSync(join(base, failures[0])));
  assert.equal(result.allOwnedUnitsProcessesExited, false); assert.equal(result.compileAccepted, false);
});
test('actual installed dayjs locale prepass matches baseline default identity/errors and original map', async () => {
  const base = area('dayjs'), source = previous.files.find(row => row.file.endsWith(DAYJS.suffix)).file;
  assert.equal(sha(fs.readFileSync(source)), DAYJS.sha256);
  const scoped = { ...manifest, output: base }, bridge = await dayjsBridge(scoped, source, join(base, 'bridge'));
  const rollup = load('rollup'), common = load('@rollup/plugin-commonjs'), resolver = load('@rollup/plugin-node-resolve');
  const baselineFile = join(base, 'baseline.system.js'), alternativeFile = join(base, 'alternative.system.js');
  for (const [input, target, plugins] of [
    [source, baselineFile, [resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }), (common.default ?? common)()]],
    [bridge.entry, alternativeFile, [{ name: 'consume-real-bridge-maps', load(id) {
      assert.ok(bridge.chunks.some(chunk => chunk.file === id));
      return { code: fs.readFileSync(id, 'utf8'), map: normalizeMap(JSON.parse(fs.readFileSync(id + '.map')), id) };
    } }]],
  ]) {
    const bundle = await rollup.rollup({ input, external: ['dayjs'], plugins });
    try { await bundle.write({ format: 'system', file: target, sourcemap: true }); } finally { await bundle.close(); }
  }
  async function run(path, withDefault) {
    const calls = [], provider = { locale() { throw Error('named namespace must not substitute for default'); } };
    if (withDefault) provider.default = { locale(locale, unused, localOnly) { calls.push([locale.name, unused, localOnly]); } };
    const loader = new FixtureSystemLoader(new Set([path]), { dayjs: provider });
    try {
      const value = await loader.load(path);
      return { localeName: value.default.name, calls };
    } catch (error) { return { failure: error.message, calls }; }
  }
  assert.deepEqual(await run(alternativeFile, true), await run(baselineFile, true));
  assert.deepEqual((await run(alternativeFile, true)).calls, [['zh-cn', null, true]]);
  const failed = await run(alternativeFile, false);
  assert.equal(typeof failed.failure, 'string'); assert.deepEqual(failed, await run(baselineFile, false));
  const mapPackage = previous.manifests.find(row => row.name === 'source-map-js');
  const { SourceMapConsumer } = createRequire(mapPackage.file)(mapPackage.root);
  for (const generated of [baselineFile, alternativeFile]) {
    const code = fs.readFileSync(generated, 'utf8'), index = code.indexOf('"zh-cn"');
    assert.ok(index >= 0);
    const before = code.slice(0, index).split('\n'), consumer = new SourceMapConsumer(JSON.parse(fs.readFileSync(generated + '.map')));
    const origin = consumer.originalPositionFor({ line: before.length, column: before.at(-1).length });
    const proof = canonicalMapOrigin(origin, consumer.sourceContentFor(origin.source), source, 1, generated);
    assert.ok(proof.originalSourceMatches && proof.originalLineMatches && proof.originalContentsHashMatches, JSON.stringify(proof));
  }
  assert.equal(bridge.defaultFallback, false);
  assert.ok(inventory(join(base, 'bridge')).length > 1);
});
test('pinned SCSS collector retains declaration order and prefix without changing real source inodes', async () => {
  const base = area('scss'), first = file(join(base, 'first.scss'), '.x{color:red}'), last = file(join(base, 'last.scss'), '.x{color:blue}');
  fs.mkdirSync(join(base, 'output')); const seen = [];
  const rows = [first, last].map(path => ({ file: path, sha256: sha(fs.readFileSync(path)) }));
  const adapter = { renderSync(options) { seen.push(options.data); return { css: Buffer.from(options.data), map: Buffer.from('{}') }; } };
  await emitStyles(base, { ...manifest, theme: '/fixture/theme/global.scss' }, { styles: rows }, adapter);
  assert.ok(seen[0].startsWith('@import "/fixture/theme/global.scss";'));
  assert.ok(seen[0].indexOf('color:red') < seen[0].indexOf('color:blue'));
  assert.equal(fs.readFileSync(first, 'utf8'), '.x{color:red}');
  assert.ok(fs.existsSync(join(base, 'output/index.css')));
});
test('tiny real Sass retains nested imports, theme prefix, CSS order/maps and included-file provenance', async () => {
  const base = area('real-sass'), theme = file(join(base, 'theme.scss'), '$color: red;');
  const inner = file(join(base, '_inner.scss'), '.same{color:$color}');
  const first = file(join(base, 'early.scss'), '@import "inner";');
  const last = file(join(base, 'late.scss'), '.same{color:blue}');
  fs.mkdirSync(join(base, 'output'));
  const rows = [first, last].map(path => ({ file: path, sha256: sha(fs.readFileSync(path)) }));
  const sass = load('sass'); let included;
  await emitStyles(base, { ...manifest, theme }, { styles: rows }, { renderSync(options) {
    const value = sass.renderSync({ ...options, logger: { warn() {}, debug() {} } });
    included = value.stats.includedFiles; return value;
  } });
  const css = fs.readFileSync(join(base, 'output/index.css'), 'utf8');
  assert.ok(css.indexOf('color:red') < css.indexOf('color:blue'));
  assert.ok(included.includes(theme)); assert.ok(included.includes(inner));
  assert.ok(fs.statSync(join(base, 'output/index.css.map')).size > 0);
});

async function systemBundle(input, destination, bridges = []) {
  const rollup = load('rollup'), resolver = load('@rollup/plugin-node-resolve'), common = load('@rollup/plugin-commonjs');
  const jp = load('@rollup/plugin-json');
  const generated = new Set(bridges.flatMap(bridge => bridge.chunks.map(row => row.file)));
  const bundle = await rollup.rollup({ input, preserveEntrySignatures: 'strict', maxParallelFileOps: 1,
    plugins: [{ name: 'consume-actual-prepass-map-files', load(id) {
      if (!generated.has(id)) return null;
      return { code: fs.readFileSync(id, 'utf8'), map: normalizeMap(JSON.parse(fs.readFileSync(id + '.map')), id) };
    } }, (jp.default ?? jp)(), resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }), (common.default ?? common)()],
  });
  try { await bundle.write({ format: 'system', file: destination, sourcemap: true }); } finally { await bundle.close(); }
}
function originalMapProof(generated, original, expectedLine) {
  const mapPackage = previous.manifests.find(row => row.name === 'source-map-js');
  const { SourceMapConsumer } = createRequire(mapPackage.file)(mapPackage.root);
  const consumer = new SourceMapConsumer(JSON.parse(fs.readFileSync(generated + '.map')));
  let position;
  consumer.eachMapping(row => {
    if (row.source && resolve(dirname(generated), row.source) === original &&
        (!expectedLine || row.originalLine === expectedLine)) position ??= row;
  });
  assert.ok(position, `Missing exact original map position: ${original}:${expectedLine ?? '*'}`);
  const origin = consumer.originalPositionFor({ line: position.generatedLine, column: position.generatedColumn });
  const proof = canonicalMapOrigin(origin, consumer.sourceContentFor(origin.source), original,
    expectedLine ?? position.originalLine, generated);
  assert.ok(proof.originalSourceMatches && proof.originalLineMatches && proof.originalContentsHashMatches, JSON.stringify(proof));
}
test('real sealed core-js Promise baseline and closure prepass preserve polyfill mutation, order, then and maps', async t => {
  const base = area('core-js'), scoped = { ...manifest, output: base };
  const scope = installedCjsScopes(scoped).find(row => row.name === 'core-js');
  const source = join(scope.root, 'modules/es.promise.js'), beforeHash = sha(fs.readFileSync(source));
  assert.equal(beforeHash, COREJS.promiseSha256);
  const bridge = await installedCjsBridge(scoped, scope, [source], join(base, 'bridge'));
  assert.ok(bridge.audit.inputs.length > 20 && bridge.audit.inputs.length <= COREJS.files);
  assert.ok(bridge.audit.bytes <= COREJS.bytes); assert.equal(bridge.redirects.length, 1);
  assert.ok(bridge.audit.edges.every(edge => edge.conditions.at(-1) === 'require'));
  assert.equal(bridge.sideEffectsFalseInjected, false);
  const baseline = join(base, 'baseline.system.js'), alternative = join(base, 'alternative.system.js');
  for (const [target, entry, bridges] of [[baseline, source, []], [alternative, bridge.redirects[0][1], [bridge]]]) {
    const wrapper = file(target + '.mjs', `import ${JSON.stringify(entry)};
      globalThis.ORDER.push('after-initialize');
      export async function run(){const P=globalThis.Promise;globalThis.ORDER.push('before-then');
        const value=await P.resolve(21).then(n=>{globalThis.ORDER.push('then:'+n);return n*2;});
        return {value,functions:[typeof P,typeof P.resolve,typeof P.all,typeof P.prototype.then],
          hadNative:globalThis.BEFORE!==undefined,replaced:globalThis.BEFORE!==P,
          shared:!!globalThis['__core-js_shared__'],order:globalThis.ORDER};}`);
    await systemBundle(wrapper, target, bridges);
  }
  const originalPromise = globalThis.Promise;
  async function execute(path, missing) {
    const loader = new FixtureSystemLoader(new Set([path]));
    Object.assign(loader.context, { ORDER: ['before-initialize'], queueMicrotask, setTimeout, clearTimeout, setImmediate, clearImmediate });
    vm.runInContext(missing ? 'globalThis.Promise=undefined;globalThis.BEFORE=undefined;'
      : 'globalThis.BEFORE=globalThis.Promise;', loader.context);
    const namespace = await loader.load(path);
    return JSON.parse(JSON.stringify(await namespace.run()));
  }
  for (const missing of [false, true]) {
    const left = await execute(baseline, missing), right = await execute(alternative, missing);
    assert.deepEqual(right, left); assert.equal(right.value, 42);
    assert.deepEqual(right.functions, ['function', 'function', 'function', 'function']);
    assert.equal(right.shared, true);
    assert.deepEqual(right.order, ['before-initialize', 'after-initialize', 'before-then', 'then:21']);
    if (missing) assert.equal(right.replaced, true);
  }
  const implementation = join(scope.root, 'modules/es.promise.constructor.js');
  originalMapProof(baseline, implementation, 27); originalMapProof(alternative, implementation, 27);
  assert.equal(globalThis.Promise, originalPromise);
  assert.equal(sha(fs.readFileSync(source)), beforeHash);
  for (const pin of bridge.audit.inputs) assert.equal(sha(fs.readFileSync(pin.file)), pin.sha256);
  t.diagnostic(JSON.stringify({ coreJsClosureFiles: bridge.audit.inputs.length, coreJsClosureBytes: bridge.audit.bytes,
    realOutputs: bridge.outputs.length, outputBytes: bridge.outputs.reduce((sum, row) => sum + row.bytes, 0),
    literalRequireEdges: bridge.audit.edges.length, cycleEdges: bridge.audit.cycles.length,
    knownGlobalFallbackCalls: bridge.audit.runtimeCode.length, externalProviders: bridge.audit.externalProviders,
    presentAndAbsentPromiseBaselineMatch: true,
    currentTestImageVmHwmKiB: Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^VmHWM:\s+(\d+) kB$/m)[1]) }));
});
test('exact approved local UMD entries match actual baseline exports/default and initialization without invoking browser actions', async t => {
  const base = area('exact-umd'), scoped = { ...manifest, output: base }, scopes = installedCjsScopes(scoped);
  for (const item of EXACT_UMD) {
    const scope = scopes.find(row => row.name === item.name);
    const bridge = await installedCjsBridge(scoped, scope, [scope.exactEntry], join(base, item.name));
    assert.equal(bridge.audit.inputs.length, 1); assert.equal(bridge.audit.edges.length, 0);
    const baseline = join(base, item.name + '-baseline.js'), alternative = join(base, item.name + '-alternative.js');
    await systemBundle(scope.exactEntry, baseline); await systemBundle(bridge.redirects[0][1], alternative, [bridge]);
    async function execute(path) {
      const loader = new FixtureSystemLoader(new Set([path]));
      const window = { navigator: { userAgent: 'controlled-fixture' } }; window.window = window;
      Object.assign(loader.context, { window, self: window, navigator: window.navigator, HTMLAnchorElement: class {} });
      const before = Object.keys(window).sort(), namespace = await loader.load(path), value = namespace.default;
      return { names: Object.keys(namespace).sort(), defaultType: typeof value,
        defaultKeys: Object.keys(value ?? {}).sort(), windowAdded: Object.keys(window).filter(key => !before.includes(key)).sort() };
    }
    assert.deepEqual(await execute(alternative), await execute(baseline));
    assert.equal(sha(fs.readFileSync(scope.exactEntry)), item.sha256);
    const line = item.name === 'nprogress' ? 17 : item.name === 'amap-loader' ? 16 : item.name === 'rgbcolor' ? 6 : 1;
    originalMapProof(baseline, scope.exactEntry, line);
    originalMapProof(alternative, scope.exactEntry, line);
    t.diagnostic(JSON.stringify({ name: item.name, selectedHash: item.sha256, inputs: bridge.audit.inputs.length,
      literalRequires: bridge.audit.edges.length, outputs: bridge.outputs.length, observed: await execute(alternative) }));
  }
});
test('installed CJS closure bounds and exact package/entry identities reject widening', async () => {
  const scopes = installedCjsScopes(manifest), core = scopes[0];
  const source = join(core.root, 'modules/es.promise.js');
  await assert.rejects(auditInstalledCjs(manifest, { ...core, files: 1 }, [source]), /CLOSURE_BOUND/);
  const saver = scopes.find(row => row.name === 'file-saver');
  await assert.rejects(auditInstalledCjs(manifest, saver, [source]), /CLOSURE_ESCAPE/);
  assert.equal(cjsScopeFor('/foreign/core-js/modules/es.promise.js', scopes), undefined);
});
test('same real CJS adapter preserves a small internal cycle, JSON and initializer order and refuses unknown loaders', async () => {
  const base = area('cjs-contract'), source = join(base, 'source');
  const entry = file(join(source, 'a.js'), `exports.value='A';const b=require('./b.js');
    const json=require('./value.json');globalThis.ORDER.push('a');exports.run=()=>[exports.value,b.read(),json.text];`);
  const b = file(join(source, 'b.js'), `const a=require('./a.js');globalThis.ORDER.push('b');exports.read=()=>a.value;`);
  const data = file(join(source, 'value.json'), '{"text":"中文 😀"}');
  const pins = [entry, b, data].map(path => ({ file: path, bytes: fs.statSync(path).size, sha256: sha(fs.readFileSync(path)) }));
  const scoped = { ...manifest, output: base, files: pins }, scope = { name: 'core-js', root: source, files: 8, bytes: 8192 };
  const bridge = await installedCjsBridge(scoped, scope, [entry], join(base, 'bridge'));
  const baseline = join(base, 'baseline.js'), alternative = join(base, 'alternative.js');
  await systemBundle(entry, baseline); await systemBundle(bridge.redirects[0][1], alternative, [bridge]);
  async function run(path) {
    const loader = new FixtureSystemLoader(new Set([path])); loader.context.ORDER = [];
    const namespace = await loader.load(path);
    return JSON.parse(JSON.stringify({ value: namespace.default.run(), order: loader.context.ORDER }));
  }
  assert.deepEqual(await run(alternative), await run(baseline));
  assert.deepEqual(await run(alternative), { value: ['A', 'A', '中文 😀'], order: ['b', 'a'] });
  assert.ok(bridge.audit.cycles.length > 0);
  for (const [name, body, expected] of [
    ['nonliteral', 'module.exports=require(name)', /NONLITERAL_REQUIRE/],
    ['member', 'module.exports=require.resolve("./b.js")', /REQUIRE_MEMBER/],
    ['package', 'module.exports=require("foreign-package")', /NEW_PACKAGE_OR_PROVIDER/],
    ['loader', 'module.exports=Function("return require(name)")()', /RUNTIME_LOADER/],
    ['escape', 'module.exports=require("../outside.js")', /CLOSURE_ESCAPE/],
  ]) {
    file(join(base, 'outside.js'), 'module.exports=1');
    const path = file(join(source, name + '.js'), body);
    const pin = { file: path, bytes: Buffer.byteLength(body), sha256: sha(Buffer.from(body)) };
    await assert.rejects(auditInstalledCjs({ ...scoped, files: [...pins, pin] }, scope, [path]), expected);
  }
});

test('actual raf and performance-now exact two-package bridge preserves fast/fallback/cancel/error/polyfill and clocks', async t => {
  const base = area('raf-clock'), scoped = { ...manifest, output: base };
  const scope = installedCjsScopes(scoped).find(row => row.name === 'raf-clock');
  const rafSource = scope.approvedBareEdge.from, clockSource = scope.approvedBareEdge.to;
  const bridge = await installedCjsBridge(scoped, scope, [rafSource, clockSource], join(base, 'bridge'));
  assert.equal(bridge.audit.inputs.length, 2); assert.equal(bridge.audit.edges.length, 1);
  assert.deepEqual(bridge.audit.edges.map(row => [row.from, row.source, row.to]), [[rafSource, 'performance-now', clockSource]]);
  assert.equal(bridge.audit.edges[0].conditions.at(-1), 'require');
  const redirects = new Map(bridge.redirects), systems = {};
  for (const [name, source] of [['raf', rafSource], ['clock', clockSource]]) {
    systems[name] = [join(base, name + '-baseline.js'), join(base, name + '-alternative.js')];
    await systemBundle(source, systems[name][0]);
    await systemBundle(redirects.get(source), systems[name][1], [bridge]);
  }
  const host = { raf: globalThis.requestAnimationFrame, now: globalThis.performance, date: globalThis.Date, timer: globalThis.setTimeout };
  async function rafCase(path, native) {
    const loader = new FixtureSystemLoader(new Set([path]));
    vm.runInContext(`globalThis.window={};globalThis.LOG=[];globalThis.TIMERS=[];globalThis.NATIVE=[];
      globalThis.CLOCK=100;globalThis.ID=0;globalThis.performance={now:()=>CLOCK};
      globalThis.setTimeout=(callback,delay)=>{TIMERS.push({id:++ID,callback,due:CLOCK+delay});return ID;};
      globalThis.clearTimeout=()=>{};
      globalThis.drain=()=>{let count=0;while(TIMERS.length){if(++count>10)throw Error('timer bound');
        TIMERS.sort((a,b)=>a.due-b.due||a.id-b.id);const task=TIMERS.shift();CLOCK=task.due;
        try{task.callback();}catch(error){LOG.push('error:'+error.message);}}};`, loader.context);
    if (native) vm.runInContext(`window.requestAnimationFrame=function(callback){LOG.push('schedule-this:'+(this===window));
      NATIVE.push({callback,id:NATIVE.length+1});return NATIVE.length;};
      window.cancelAnimationFrame=function(id){LOG.push('cancel-this:'+(this===window));NATIVE[id-1].cancelled=true;};`, loader.context);
    const beforeKeys = vm.runInContext('Object.keys(window).sort().join(",")', loader.context);
    const namespace = await loader.load(path); loader.context.RAF = namespace.default;
    const afterKeys = vm.runInContext('Object.keys(window).sort().join(",")', loader.context);
    assert.equal(afterKeys, beforeKeys, 'Initialization must not automatically install the polyfill');
    const result = vm.runInContext(native ? `(()=>{RAF(()=>LOG.push('first'));
      const id=RAF(()=>LOG.push('cancelled'));RAF.cancel(id);
      NATIVE.forEach(item=>{if(!item.cancelled)item.callback(123);});
      const target={};RAF.polyfill(target);return {log:LOG,timers:TIMERS.length,
      targetKeys:Object.keys(target).sort(),rootUnchanged:Object.keys(window).sort().join(",")===${JSON.stringify(beforeKeys)}};})()`
      : `(()=>{RAF(()=>{LOG.push('first');RAF(()=>LOG.push('nested'));});
      const id=RAF(()=>LOG.push('cancelled'));RAF.cancel(id);RAF(()=>{LOG.push('throws');throw Error('callback-fixture');});
      const queuedBefore=TIMERS.length;drain();const rootBefore=Object.keys(window).length;
      const target={};RAF.polyfill(target);const rootAfterTarget=Object.keys(window).length;RAF.polyfill();
      return {log:LOG,queuedBefore,queuedAfter:TIMERS.length,targetKeys:Object.keys(target).sort(),
      rootBefore,rootAfterTarget,rootAfter:Object.keys(window).sort()};})()`, loader.context);
    return JSON.parse(JSON.stringify(result));
  }
  for (const native of [true, false]) {
    const baseline = await rafCase(systems.raf[0], native), alternative = await rafCase(systems.raf[1], native);
    assert.deepEqual(alternative, baseline);
    if (native) {
      assert.equal(alternative.timers, 0); assert.equal(alternative.rootUnchanged, true);
      assert.deepEqual(alternative.log, ['schedule-this:true', 'schedule-this:true', 'cancel-this:true', 'first']);
    } else {
      assert.deepEqual(alternative.log, ['first', 'throws', 'error:callback-fixture', 'nested']);
      assert.equal(alternative.queuedBefore, 1); assert.equal(alternative.queuedAfter, 0);
      assert.equal(alternative.rootBefore, 0); assert.equal(alternative.rootAfterTarget, 0);
    }
  }
  async function clockCase(path, mode) {
    const loader = new FixtureSystemLoader(new Set([path]));
    vm.runInContext(`globalThis.WALL=10000;globalThis.NANO=5000000000;globalThis.PERF=1234;
      globalThis.performance=undefined;globalThis.process=undefined;
      globalThis.Date=function(){this.getTime=()=>WALL;};Date.now=()=>WALL;`, loader.context);
    if (mode === 'performance') vm.runInContext('globalThis.performance={now:()=>PERF};', loader.context);
    if (mode === 'hrtime') vm.runInContext(`globalThis.process={hrtime:()=>[Math.floor(NANO/1e9),NANO%1e9],uptime:()=>1.25};`, loader.context);
    if (mode === 'legacy-date') vm.runInContext('Date.now=undefined;', loader.context);
    const namespace = await loader.load(path); loader.context.NOW = namespace.default;
    return JSON.parse(JSON.stringify(vm.runInContext(`(()=>{const first=NOW();WALL+=27;NANO+=500000000;PERF=2345;
      return [first,NOW()];})()`, loader.context)));
  }
  const expected = { performance: [1234, 2345], hrtime: [1250, 1750], date: [0, 27], 'legacy-date': [0, 27] };
  for (const mode of Object.keys(expected)) {
    assert.deepEqual(await clockCase(systems.clock[0], mode), expected[mode]);
    assert.deepEqual(await clockCase(systems.clock[1], mode), expected[mode]);
  }
  originalMapProof(systems.raf[0], rafSource, 60); originalMapProof(systems.raf[1], rafSource, 60);
  originalMapProof(systems.clock[0], clockSource, 7); originalMapProof(systems.clock[1], clockSource, 7);
  assert.equal(globalThis.requestAnimationFrame, host.raf); assert.equal(globalThis.performance, host.now);
  assert.equal(globalThis.Date, host.date); assert.equal(globalThis.setTimeout, host.timer);
  assert.equal(sha(fs.readFileSync(rafSource)), RAF_CLOCK.raf.sha256);
  assert.equal(sha(fs.readFileSync(clockSource)), RAF_CLOCK.clock.sha256);
  t.diagnostic(JSON.stringify({ rafClockFiles: bridge.audit.inputs.length, bytes: bridge.audit.bytes,
    literalRequireEdges: bridge.audit.edges.length, clockModes: Object.keys(expected),
    fastFallbackCancelErrorAndOptInPolyfillMatch: true, hostGlobalsUnchanged: true }));
});

test('actual rgbcolor constructor baseline/prepass preserves parsing, clamps, methods and unchanged host globals', async t => {
  const base = area('rgbcolor-parser'), scoped = { ...manifest, output: base };
  const scope = installedCjsScopes(scoped).find(row => row.name === 'rgbcolor');
  const bridge = await installedCjsBridge(scoped, scope, [scope.exactEntry], join(base, 'bridge'));
  assert.equal(bridge.audit.inputs.length, 1); assert.equal(bridge.audit.edges.length, 0);
  const baseline = join(base, 'baseline.js'), alternative = join(base, 'alternative.js');
  await systemBundle(scope.exactEntry, baseline); await systemBundle(bridge.redirects[0][1], alternative, [bridge]);
  const cases = ['red', 'AliceBlue', '#abc', 'a1b2c3', '#00ff7f', 'rgb(12, 34, 56)',
    'rgba(123,234,45,0.8)', 'invalid-color', 'rgb(999,888,777)', 'rgba(999,234,45,9)',
    'rgba(1,2,3,-1)', 'rgba(1,2,3,1.5)'];
  const before = { keys: Object.keys(globalThis).sort(), rgb: globalThis.RGBColor };
  async function execute(path) {
    const loader = new FixtureSystemLoader(new Set([path]));
    const initialKeys = vm.runInContext('Object.keys(globalThis).sort().join(",")', loader.context);
    const namespace = await loader.load(path), Constructor = namespace.default;
    assert.equal(typeof Constructor, 'function');
    const rows = cases.map(input => {
      const instance = new Constructor(input);
      return { input, ok: instance.ok, r: instance.r, g: instance.g, b: instance.b, alpha: instance.alpha,
        rgb: instance.toRGB(), rgba: instance.toRGBA(), hex: instance.toHex(),
        helpType: typeof instance.getHelpXML };
    });
    return { exports: Object.keys(namespace).sort(), defaultType: typeof Constructor, rows,
      globalKeysBefore: initialKeys,
      globalKeysAfter: vm.runInContext('Object.keys(globalThis).sort().join(",")', loader.context) };
  }
  const left = await execute(baseline), right = await execute(alternative);
  assert.deepEqual(right, left);
  assert.equal(right.rows[0].hex, '#ff0000'); assert.equal(right.rows[2].hex, '#aabbcc');
  assert.equal(right.rows[6].alpha, 0.8); assert.equal(right.rows[7].ok, false);
  assert.deepEqual([right.rows[8].r, right.rows[8].g, right.rows[8].b], [255, 255, 255]);
  assert.equal(right.rows[9].alpha, 1);
  assert.equal(right.rows[10].ok, false); assert.equal(right.rows[11].ok, true);
  assert.equal(right.rows[11].alpha, 1);
  // The controlled loader installs System; the module itself publishes no new VM globals.
  assert.equal(right.globalKeysAfter, right.globalKeysBefore.split(',').concat('System').sort().join(','));
  assert.deepEqual(Object.keys(globalThis).sort(), before.keys); assert.equal(globalThis.RGBColor, before.rgb);
  originalMapProof(baseline, scope.exactEntry, 6); originalMapProof(alternative, scope.exactEntry, 6);
  assert.equal(sha(fs.readFileSync(scope.exactEntry)), bridge.audit.inputs[0].sha256);
  t.diagnostic(JSON.stringify({ rgbcolorCases: cases.length, actualRequireEdges: 0,
    names: right.exports, defaultType: right.defaultType, domHelpInvoked: false, hostGlobalsUnchanged: true }));
});

test('actual diagnostic 14-entry core-js combined baseline/prepass preserves polyfills and shared initialization', async t => {
  const base = area('core-js-fourteen'), scoped = { ...manifest, output: base };
  const diagnosticBytes = fs.readFileSync(join(workspace, DIAGNOSTIC_BASIS.path));
  assert.equal(sha(diagnosticBytes), DIAGNOSTIC_BASIS.sha256);
  const diagnostic = JSON.parse(diagnosticBytes), recorded = diagnostic.knownClosures.find(row => row.scope === 'core-js');
  assert.equal(recorded.entries.length, 14); assert.equal(recorded.inputs.length, 163);
  const pinMap = new Map(previous.files.map(row => [row.file, row]));
  for (const pin of recorded.inputs) {
    assert.equal(pinMap.get(pin.file)?.sha256, pin.sha256);
    assert.equal(sha(fs.readFileSync(pin.file)), pin.sha256);
  }
  const scope = installedCjsScopes(scoped).find(row => row.name === 'core-js');
  const bridge = await installedCjsBridge(scoped, scope, recorded.entries, join(base, 'bridge'));
  assert.equal(bridge.redirects.length, 14); assert.equal(bridge.audit.inputs.length, 163);
  assert.equal(bridge.audit.bytes, 140942); assert.equal(bridge.audit.edges.length, 539);
  assert.deepEqual(bridge.audit.inputs.map(row => [row.file, row.sha256]),
    recorded.inputs.map(row => [row.file, row.sha256]));
  const redirects = new Map(bridge.redirects), baseline = join(base, 'baseline.js'), alternative = join(base, 'alternative.js');
  for (const [target, transformed] of [[baseline, false], [alternative, true]]) {
    const entries = recorded.entries.map(path => transformed ? redirects.get(path) : path);
    const wrapper = file(target + '.mjs', entries.flatMap(path => [`import ${JSON.stringify(path)};`,
      `import ${JSON.stringify(path)};`]).join('\n') + `
      globalThis.ORDER.push('initialized');
      export async function run(){
        const collection=new NodeList();collection[0]='first';collection[1]='second';collection.length=2;
        const answer=await Promise.resolve(21).then(value=>{ORDER.push('then');return value*2;});
        return {answer,match:'abc'.match(/b/)[0],replace:'abc'.replace(/b/,'X'),
          starts:'abc'.startsWith('a'),ends:'abc'.endsWith('c'),split:'a,b'.split(','),
          trim:'  a  '.trim(),includes:'abc'.includes('b'),regexp:String(/abc/),
          iterator:Array.from([1,2].values()),reduce:[1,2,3].reduce((a,b)=>a+b,0),
          index:[1,2,3].indexOf(2),reverse:[1,2,3].reverse(),
          collection:Array.from(collection),collectionIterator:typeof collection[Symbol.iterator],
          sharedVersions:globalThis['__core-js_shared__'].versions.map(row=>row.version+':'+row.mode),
          order:ORDER};
      }`);
    await systemBundle(wrapper, target, transformed ? [bridge] : []);
  }
  const original = { Promise: globalThis.Promise, match: String.prototype.match,
    reduce: Array.prototype.reduce, iterator: Array.prototype[Symbol.iterator] };
  async function execute(path, missing) {
    // This single real bundle has no dependencies. Avoid requiring a VM Array iterator in the fixture loader
    // before the bundle has installed the iterator polyfill under test.
    const context = vm.createContext({ ORDER: [], queueMicrotask, setTimeout, clearTimeout, setImmediate, clearImmediate });
    const namespace = Object.create(null);
    let registration, done = false;
    context.System = { register(dependencies, declare) {
      assert.equal(registration, undefined); assert.equal(dependencies.length, 0);
      registration = declare;
    } };
    vm.runInContext(`globalThis.NodeList=function NodeList(){};
      globalThis.BEFORE=Promise;globalThis.MATCH=String.prototype.match;`, context);
    if (missing) vm.runInContext(`globalThis.Promise=undefined;
      delete String.prototype.startsWith;
      delete String.prototype.endsWith;delete String.prototype.trim;
      delete String.prototype.includes;delete RegExp.prototype.toString;
      delete Array.prototype.reduce;delete Array.prototype.indexOf;
      delete Array.prototype[Symbol.iterator];`, context);
    if (missing === 'missing-bootstrap-split')
      vm.runInContext('delete String.prototype.split;', context);
    if (missing === 'missing-bootstrap-replace')
      vm.runInContext('delete String.prototype.replace;', context);
    if (missing === 'missing-bootstrap-reverse')
      vm.runInContext('delete Array.prototype.reverse;', context);
    if (missing === 'missing-bootstrap-match')
      vm.runInContext('delete String.prototype.match;', context);
    async function loadRealBundle() {
      if (done) return namespace;
      vm.runInContext(fs.readFileSync(path, 'utf8'), context, { filename: path, timeout: 1000 });
      assert.equal(typeof registration, 'function');
      const declaration = registration((name, value) => {
        if (typeof name === 'object') Object.assign(namespace, name);
        else namespace[name] = value;
        return value;
      }, { meta: { url: path }, import() { throw Error('Unexpected dynamic dependency in combined fixture'); } });
      assert.equal(declaration.setters?.length ?? 0, 0);
      await declaration.execute(); done = true;
      return namespace;
    }
    try { assert.equal(await loadRealBundle(), namespace); }
    catch (error) {
      if (typeof missing === 'string' && missing.startsWith('missing-bootstrap-'))
        return { failure: { name: error.name, message: error.message } };
      throw error;
    }
    const firstVersions = vm.runInContext(`globalThis['__core-js_shared__'].versions.length`, context);
    assert.equal(await loadRealBundle(), namespace);
    const secondVersions = vm.runInContext(`globalThis['__core-js_shared__'].versions.length`, context);
    assert.equal(secondVersions, firstVersions, 'Repeated module load must not reinitialize shared effects');
    try {
      const result = JSON.parse(JSON.stringify(await namespace.run()));
      return { result, firstVersions, secondVersions };
    } catch (error) {
      if (typeof missing === 'string' && missing.startsWith('missing-bootstrap-'))
        return { failure: { name: error.name, message: error.message } };
      throw error;
    }
  }
  const initializationCounts = [];
  for (const missing of [false, true]) {
    const left = await execute(baseline, missing), right = await execute(alternative, missing);
    assert.deepEqual(right, left);
    assert.equal(right.result.answer, 42); assert.equal(right.result.match, 'b');
    assert.equal(right.result.replace, 'aXc'); assert.equal(right.result.starts, true); assert.equal(right.result.ends, true);
    assert.deepEqual(right.result.split, ['a', 'b']); assert.equal(right.result.trim, 'a'); assert.equal(right.result.includes, true);
    assert.equal(right.result.regexp, '/abc/'); assert.equal(right.result.reduce, 6); assert.equal(right.result.index, 1);
    assert.deepEqual(right.result.reverse, [3, 2, 1]); assert.deepEqual(right.result.iterator, [1, 2]);
    assert.deepEqual(right.result.collection, ['first', 'second']); assert.equal(right.result.collectionIterator, 'function');
    assert.deepEqual(right.result.order, ['initialized', 'then']);
    assert.equal(right.firstVersions, 1, 'Combined entries must share one core-js initialization record');
    initializationCounts.push({ missing, first: right.firstVersions, second: right.secondVersions });
  }
  for (const method of ['split', 'replace', 'reverse']) {
    const missingBaseline = await execute(baseline, 'missing-bootstrap-' + method);
    assert.deepEqual(await execute(alternative, 'missing-bootstrap-' + method), missingBaseline);
    assert.equal(missingBaseline.failure.name, 'TypeError');
    assert.ok(missingBaseline.failure.message.includes(method + ' is not a function'));
  }
  const matchFailures = [await execute(baseline, 'missing-bootstrap-match'), await execute(alternative, 'missing-bootstrap-match')];
  assert.ok(matchFailures.every(row => row.failure.name === 'TypeError'));
  assert.equal(globalThis.Promise, original.Promise); assert.equal(String.prototype.match, original.match);
  assert.equal(Array.prototype.reduce, original.reduce); assert.equal(Array.prototype[Symbol.iterator], original.iterator);
  originalMapProof(baseline, join(scope.root, 'modules/es.promise.constructor.js'), 27);
  originalMapProof(alternative, join(scope.root, 'modules/es.promise.constructor.js'), 27);
  for (const pin of recorded.inputs) assert.equal(sha(fs.readFileSync(pin.file)), pin.sha256);
  t.diagnostic(JSON.stringify({ combinedCoreEntries: 14, actualFiles: bridge.audit.inputs.length,
    bytes: bridge.audit.bytes, requireEdges: bridge.audit.edges.length, facadeMappings: bridge.redirects.length,
    missingAndPresentBuiltinsMatch: true, duplicateInitialization: false,
    controlledNodeListIteratorOnly: true, realPlatformDomBranchesAccepted: false,
    missingBootstrapSplitReplaceAndReverseFailBothWithoutSourceChanges: true,
    missingMatchRawFailures: matchFailures.map(row => row.failure),
    initializationCounts,
    currentTestImageVmHwmKiB: Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^VmHWM:\s+(\d+) kB$/m)[1]) }));
});
