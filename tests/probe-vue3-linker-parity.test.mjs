import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { BUDGET, FROZEN, FixtureSystemLoader, compareRoutes, exactImportPolicy,
  fixtures, normalizeMap, sandboxArgs, selectInputs } from '../probe-vue3-linker-parity.mjs';
import { PROVIDER_PREFIX, adaptProviderSpecifiers, canonicalMapOrigin, materializationMap,
  ownedOutputSet, providerIds, writeDerivativeStyle, orderedStyleCollector,
  pinnedNodeResolver, staticStyleSourceOrder, traceStyleTransforms, assertOwnedCjsSyntax,
  buildOwnedCjsBridge } from '../probe-vue3-linker-parity.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const requireHash = bytes => createHash('sha256').update(bytes).digest('hex');
const directory = join(workspace, '.artifacts', `l02-linker-parity-test-${randomUUID()}`);
fs.mkdirSync(directory, { mode: 0o700 });
after(() => fs.rmSync(directory, { recursive: true, force: true }));
function area(name) { const path = join(directory, name); fs.mkdirSync(path); return path; }
test('fixture scope is tiny, explicit and covers required comparisons without importing an application', () => {
  const values = fixtures(), paths = values.flatMap(row => Object.entries(row.files));
  assert.equal(new Set(values.map(row => row.name)).size, values.length);
  assert.ok(paths.length < BUDGET.fixtureFiles);
  assert.ok(paths.reduce((sum, [, code]) => sum + Buffer.byteLength(code), 0) < BUDGET.sourceBytes);
  assert.ok(values.some(row => row.name === 'conditions'));
  assert.ok(values.some(row => row.marker && row.entry.endsWith('.tsx')));
  assert.ok(values.some(row => row.styles?.includes('real-filter.scss')));
  assert.ok(values.some(row => row.multipleChunks));
  const metadata = JSON.parse(values.find(row => row.name === 'conditions').files['node_modules/fixture-ordered/package.json']);
  assert.deepEqual(Object.keys(metadata.exports['.']), ['production', 'import', 'require', 'default']);
  assert.ok(values.some(row => row.dependency === '@babel/runtime'));
});
test('necessary tool inputs are a bounded subset of the immutable prior seal', () => {
  const prior = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
  const plan = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json')));
  const selected = selectInputs(prior, plan), known = new Map(prior.files.map(row => [row.file, row.sha256]));
  assert.ok(selected.files.length < prior.files.length);
  assert.ok(selected.files.every(row => known.get(row.file) === row.sha256));
  assert.ok(!selected.packages.some(row => ['monaco-editor', 'typescript', '@ibiz-template/cli'].includes(row.name)));
  for (const name of ['sass', 'rollup', '@rollup/plugin-node-resolve', '@babel/core', 'source-map-js'])
    assert.ok(selected.packages.some(row => row.name === name), name);
});
test('final import policy admits only exact providers and real owned output paths', () => {
  const root = area('imports'), entry = join(root, 'entry.system.js'), chunk = join(root, 'chunk.system.js');
  const files = new Set([entry, chunk]);
  assert.deepEqual(exactImportPolicy('vue', entry, files, ['vue']), { kind: 'provider', id: 'vue' });
  assert.deepEqual(exactImportPolicy('./chunk.system.js', entry, files, ['vue']), { kind: 'owned', id: chunk });
  assert.deepEqual(exactImportPolicy('chunk.system.js', entry, files, ['vue']), { kind: 'owned', id: chunk });
  assert.deepEqual(exactImportPolicy(chunk, entry, files, ['vue']), { kind: 'owned', id: chunk });
  assert.throws(() => exactImportPolicy('vue/private', entry, files, ['vue']), /UNAPPROVED_PROVIDER_IMPORT/);
  assert.throws(() => exactImportPolicy('./missing.js', entry, files, ['vue']), /MISSING_OWNED_CHUNK/);
  assert.throws(() => exactImportPolicy('../escape.js', entry, files, ['vue']), /MISSING_OWNED_CHUNK/);
});
test('owned metadata paths require exact real files, uniqueness, containment and no symlink escapes', () => {
  const root = area('owned-paths'), first = join(root, 'chunk.js'), outside = join(directory, 'outside.js');
  fs.writeFileSync(first, 'owned'); fs.writeFileSync(outside, 'outside');
  assert.equal(ownedOutputSet(root, [first]).has(first), true);
  assert.throws(() => ownedOutputSet(root, [first, first]), /Duplicate/);
  assert.throws(() => ownedOutputSet(root, [outside]), /escapes/);
  const link = join(root, 'link.js'); fs.symlinkSync(outside, link);
  assert.throws(() => ownedOutputSet(root, [link]), /symlink/);
});
test('real Babel AST adapter changes only exact known module specifiers and respects require bindings', () => {
  const previous = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
  const entry = previous.toolEntries.find(row => row.name === '@babel/core').entry;
  const babel = createRequire(entry)(entry), ids = providerIds(['vue', 'dayjs']);
  const result = adaptProviderSpecifiers(babel, `
import * as Namespace from 'vue';
export { value } from 'vue'; export * from 'vue';
const dynamic=import('vue'); const globalRequired=require('vue');
function local(require){return require('vue');}
function hoisted(){var require;return require('vue');}
const subpath=require('vue/private'); const unknown=import('unknown-provider');
`, '/fixture/source.js', ids);
  assert.deepEqual(result.events.map(row => row.kind).sort(),
    ['export', 'export-all', 'import', 'literal-dynamic', 'unshadowed-require'].sort());
  assert.ok(result.events.every(row => row.source === 'vue' && row.target === ids.forward.get('vue')));
  assert.ok(result.code.includes('vue/private') && result.code.includes('unknown-provider'));
  const parsed = babel.parseSync(result.code), shadowed = [];
  babel.traverse(parsed, { CallExpression(path) {
    if (path.node.callee.name === 'require' && path.scope.getBinding('require'))
      shadowed.push(path.node.arguments[0].value);
  } });
  assert.deepEqual(shadowed, ['vue', 'vue']);
  assert.equal(ids.reverse.get(ids.forward.get('vue')), 'vue');
  const comments = adaptProviderSpecifiers(babel,
    `export const text="//# sourceMappingURL=literal-string";\n//# sourceMappingURL=old.map`,
    '/fixture/comments.js', ids);
  assert.ok(comments.code.includes('sourceMappingURL=literal-string'));
  assert.ok(!comments.code.includes('sourceMappingURL=old.map'));
  assert.throws(() => providerIds(['vue', 'vue']));
  assert.throws(() => adaptProviderSpecifiers(babel,
    `export const collision='${PROVIDER_PREFIX}collision';`, '/fixture/collision.js', ids), /SENTINEL_COLLISION/);
});
test('controlled System.register loader executes real setters, cycles, mutation and dynamic owned modules', async () => {
  const root = area('loader'), a = join(root, 'a.js'), b = join(root, 'b.js'), lazy = join(root, 'lazy.js');
  fs.writeFileSync(a, `System.register(['./b.js','vue'], function (publish, context) {
    let peer, provider, n=0; return {setters:[value=>peer=value,value=>provider=value],execute(){
      publish('n',n); publish('increment',()=>publish('n',++n));
      publish('run',async()=>({peer:peer.value,provider:provider===globalThis.fixtureProvider,lazy:(await context.import('./lazy.js')).value}));
    }}; });`);
  fs.writeFileSync(b, `System.register(['./a.js'],function(publish){let a;return{setters:[value=>a=value],execute(){publish('value','cycle-linked');}};});`);
  fs.writeFileSync(lazy, `System.register([],function(publish){return{execute(){globalThis.TRACE.push('lazy');publish('value','dynamic');}};});`);
  const provider = { identity: 'fixture-only' }, loader = new FixtureSystemLoader(new Set([a, b, lazy]), { vue: provider });
  const namespace = await loader.load(a);
  assert.equal(namespace.n, 0); namespace.increment(); assert.equal(namespace.n, 1);
  const result = JSON.parse(JSON.stringify(await namespace.run()));
  assert.deepEqual(result, { peer: 'cycle-linked', provider: true, lazy: 'dynamic' });
  assert.deepEqual([...loader.trace], ['lazy']);
});
test('loader rejects missing modules and multiple registrations rather than inventing namespaces', async () => {
  const root = area('refusal'), missing = join(root, 'missing.js'), doubled = join(root, 'doubled.js');
  fs.writeFileSync(missing, `System.register(['./no.js'],()=>({setters:[()=>{}],execute(){}}));`);
  fs.writeFileSync(doubled, `System.register([],()=>({execute(){}}));System.register([],()=>({execute(){}}));`);
  await assert.rejects(new FixtureSystemLoader(new Set([missing])).load(missing), /MISSING_OWNED_CHUNK/);
  await assert.rejects(new FixtureSystemLoader(new Set([doubled])).load(doubled), /Multiple/);
});
test('map materialization preserves source origins and contents rather than only a URL comment', () => {
  const root = area('map'), map = { version: 3, sourceRoot: '../source', sources: ['entry.tsx'],
    sourcesContent: ['export const label="中文 😀";'], mappings: 'AAAA' };
  const normalized = normalizeMap(map, join(root, 'cache/code.js'));
  assert.equal(normalized.sources[0], join(root, 'source/entry.tsx'));
  assert.deepEqual(normalized.sourcesContent, map.sourcesContent);
  assert.equal(normalized.mappings, map.mappings);
  assert.equal(materializationMap(normalized, join(root, 'materialized/entry.tsx')).sources[0], '../source/entry.tsx');
  assert.throws(() => normalizeMap({ ...map, sources: ['https://not-allowed/source'] }, join(root, 'file.js')), /Unexpected/);
});
test('canonical map proof rejects same basename under a wrong root, changed contents or wrong line', () => {
  const root = area('canonical-map');
  for (const path of ['source', 'wrong', 'generated']) fs.mkdirSync(join(root, path));
  const original = join(root, 'source/entry.tsx'), code = 'export const marker="MAP_MARKER_中文";\n';
  fs.writeFileSync(original, code); fs.writeFileSync(join(root, 'wrong/entry.tsx'), code);
  const generated = join(root, 'generated/index.js'), origin = { source: '../source/entry.tsx', line: 1, column: 0 };
  const good = canonicalMapOrigin(origin, code, original, 1, generated);
  assert.ok(good.originalSourceMatches && good.originalLineMatches && good.originalContentsHashMatches);
  const wrong = canonicalMapOrigin({ ...origin, source: '../wrong/entry.tsx' }, code, original, 1, generated);
  assert.equal(wrong.originalSourceMatches, false); assert.equal(wrong.originalContentsHashMatches, true);
  assert.equal(canonicalMapOrigin(origin, code + 'changed', original, 1, generated).originalContentsHashMatches, false);
  assert.equal(canonicalMapOrigin({ ...origin, line: 2 }, code, original, 1, generated).originalLineMatches, false);
});
test('writable SCSS extraction affects only the independent owned derivative', () => {
  const root = area('style-derivative'), mirror = join(root, 'materialized');
  fs.mkdirSync(mirror);
  const original = join(root, 'original.scss'), derivative = join(mirror, 'style.scss');
  fs.writeFileSync(original, '.source{}', { mode: 0o400 }); fs.copyFileSync(original, derivative);
  writeDerivativeStyle(mirror, derivative, '', original);
  assert.equal(fs.readFileSync(original, 'utf8'), '.source{}');
  assert.equal(fs.statSync(original).mode & 0o777, 0o400);
  assert.equal(fs.statSync(derivative).mode & 0o777, 0o600);
  const link = join(mirror, 'hardlink.scss'); fs.linkSync(original, link);
  assert.throws(() => writeDerivativeStyle(mirror, link, '', original), /aliases original/);
  assert.throws(() => writeDerivativeStyle(mirror, original, '', original), /escapes/);
});
test('new conflict fixture preserves same-specificity layer/media and nested-Sass order with explicit require/package gates', () => {
  const values = fixtures(), item = values.find(row => row.name === 'cascade-order-nested');
  assert.deepEqual(item.styles, ['early.scss', 'late.scss']);
  assert.equal(item.compareReversedStyle, true);
  for (const [file, color, nested] of [['early.scss', 'red', 'early'], ['late.scss', 'blue', 'late']]) {
    assert.ok(item.files[file].includes(`.parity-cascade { color: ${color}; }`));
    assert.ok(item.files[file].includes('@layer parity'));
    assert.ok(item.files[file].includes('@media (min-width:1px)'));
    assert.ok(item.files[file].includes(`@import './nested/${nested}-inner'`));
    assert.ok(item.files[`nested/_${nested}-inner.scss`]);
  }
  assert.ok(values.find(row => row.name === 'external-cjs-provider').files['external.cjs'].includes("require('vue')"));
  assert.ok(values.find(row => row.name === 'transitive-package-provider')
    .files['node_modules/fixture-transitive-two/index.js'].includes("from 'vue'"));
});
test('owned CJS input syntax rejects nonliteral/member/runtime-code while preserving lexical shadowing and emitted refusal', () => {
  const previous = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
  const entry = previous.toolEntries.find(row => row.name === '@babel/core').entry, babel = createRequire(entry)(entry);
  const references = assertOwnedCjsSyntax(babel,
    `exports.run=flag=>flag?require('vue').value:'not-called'; function local(require){return require('unknown');}`,
    '/fixture/owned.cjs', 'input', ['vue']);
  assert.deepEqual(references, [{ source: 'vue', conditional: true }]);
  for (const [code, failure] of [
    [`require(name)`, /NONLITERAL/], [`require.resolve('vue')`, /REQUIRE_MEMBER/],
    [`require('unknown')`, /REQUIRE_SCOPE/], [`import('./owned.cjs')`, /DYNAMIC_IMPORT/],
    [`eval('require("vue")')`, /RUNTIME_CODE/],
  ]) assert.throws(() => assertOwnedCjsSyntax(babel, code, '/fixture/a.cjs', 'input', ['vue']), failure);
  assert.throws(() => assertOwnedCjsSyntax(babel, `require('vue')`, '/fixture/emitted.mjs', 'emitted', ['vue']),
    /RESIDUAL_REQUIRE/);
  assert.doesNotThrow(() => assertOwnedCjsSyntax(babel,
    `export function local(require){return require('vue')}`, '/fixture/emitted.mjs', 'emitted', ['vue']));
});
test('actual pinned CommonJS owned prepass emits mapped real ESM with baseline default binding and preserves lazy calls/cycle', async () => {
  const base = area('owned-cjs-bridge'), source = join(base, 'source'), emitted = join(base, 'bridge');
  fs.mkdirSync(source);
  const fixture = fixtures().find(row => row.name === 'cjs-distinct-actual-default');
  fs.writeFileSync(join(source, 'owned.cjs'), fixture.files['owned.cjs']);
  fs.writeFileSync(join(source, 'a.cjs'), `exports.value='A';const b=require('./b.cjs');exports.run=()=>[exports.value,b.read()];`);
  fs.writeFileSync(join(source, 'b.cjs'), `const a=require('./a.cjs');exports.read=()=>a.value;`);
  const prior = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
  const manifest = { output: base, tools: prior.toolEntries, external: ['vue'] };
  const before = requireHash(fs.readFileSync(join(source, 'owned.cjs')));
  const bridge = await buildOwnedCjsBridge(manifest, source, emitted);
  assert.equal(bridge.redirects.size, 3);
  assert.equal(requireHash(fs.readFileSync(join(source, 'owned.cjs'))), before);
  assert.ok(bridge.chunks.every(row => fs.existsSync(row.file) && fs.existsSync(row.file + '.map')));
  const babelEntry = prior.toolEntries.find(row => row.name === '@babel/core').entry;
  const babel = createRequire(babelEntry)(babelEntry);
  const imports = [];
  for (const chunk of bridge.chunks) {
    const ast = babel.parseSync(fs.readFileSync(chunk.file, 'utf8'));
    for (const statement of ast.program.body)
      if (statement.type === 'ImportDeclaration' && statement.source.value === 'vue') imports.push(statement);
  }
  assert.ok(imports.length > 0);
  assert.ok(imports.every(statement => statement.specifiers.some(specifier => specifier.type === 'ImportDefaultSpecifier')));
  const ownedFacade = bridge.redirects.get(join(source, 'owned.cjs')), rollupEntry = prior.toolEntries.find(row => row.name === 'rollup').entry;
  const rollup = createRequire(rollupEntry)(rollupEntry), destination = join(base, 'owned.system.js');
  const bundle = await rollup.rollup({ input: ownedFacade, external: ['vue'] });
  try { await bundle.write({ format: 'system', file: destination, sourcemap: true }); } finally { await bundle.close(); }
  let reads = 0;
  const actualDefault = { get fixtureToken() { reads += 1; throw new Error('explicit provider getter'); } };
  const provider = { fixtureToken: 'named-identity', default: actualDefault };
  const namespace = await new FixtureSystemLoader(new Set([destination]), { vue: provider }).load(destination);
  const owned = namespace.default;
  assert.equal(owned.when(false), 'not-called'); assert.equal(reads, 0);
  assert.equal(owned.same(actualDefault), true); assert.equal(reads, 0);
  assert.equal(owned.shadow(value => 'shadow:' + value), 'shadow:vue');
  assert.throws(() => owned.when(true), /explicit provider getter/); assert.equal(reads, 1);
  assert.equal(owned.marker(), 'CJS_MAP_中文 😀');
  const noDefault = await new FixtureSystemLoader(new Set([destination]), { vue: { fixtureToken: 'named-only' } }).load(destination);
  assert.throws(() => noDefault.default.readToken(), /Cannot read properties of undefined/);
  const cycleOutput = join(base, 'cycle.system.js');
  const cycleBundle = await rollup.rollup({ input: bridge.redirects.get(join(source, 'a.cjs')) });
  try { await cycleBundle.write({ format: 'system', file: cycleOutput }); } finally { await cycleBundle.close(); }
  const cycle = await new FixtureSystemLoader(new Set([cycleOutput])).load(cycleOutput);
  assert.deepEqual(JSON.parse(JSON.stringify(cycle.default.run())), ['A', 'A']);
  const withMarker = bridge.chunks.find(row => fs.readFileSync(row.file, 'utf8').includes('CJS_MAP_'));
  const code = fs.readFileSync(withMarker.file, 'utf8'), offset = code.indexOf('CJS_MAP_'), prefix = code.slice(0, offset).split('\n');
  const sourceMapPackage = prior.manifests.find(row => row.name === 'source-map-js');
  const { SourceMapConsumer } = createRequire(sourceMapPackage.file)(sourceMapPackage.root);
  const consumer = new SourceMapConsumer(JSON.parse(fs.readFileSync(withMarker.file + '.map')));
  const origin = consumer.originalPositionFor({ line: prefix.length, column: prefix.at(-1).length });
  const canonical = canonicalMapOrigin(origin, consumer.sourceContentFor(origin.source), join(source, 'owned.cjs'), 5, withMarker.file);
  assert.ok(canonical.originalSourceMatches && canonical.originalLineMatches && canonical.originalContentsHashMatches);
  const redirected = adaptProviderSpecifiers(babel, `import owned from './owned.cjs';`, join(source, 'entry.js'),
    providerIds(['vue']), undefined, { files: bridge.redirects, materializedFilename: join(base, 'materialized/entry.js') });
  assert.equal(redirected.events[0].target, ownedFacade);
  assert.throws(() => adaptProviderSpecifiers(babel, `import x from './missing.cjs';`, join(source, 'entry.js'),
    providerIds(['vue']), undefined, { files: bridge.redirects, materializedFilename: join(base, 'materialized/entry.js') }),
  /REDIRECT_MISSING/);
});
test('owned CJS prepass refuses try-retained requires and escaped closures without fallback modules', async () => {
  const prior = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
  const base = area('cjs-refusals');
  for (const [name, code, expected] of [
    ['try', `exports.read=()=>{try{return require('vue').fixtureToken}catch(error){return error.message}};`, /RESIDUAL_REQUIRE/],
    ['escape', `module.exports=require('../foreign.cjs');`, /CLOSURE_ESCAPE/],
  ]) {
    const root = join(base, name); fs.mkdirSync(root);
    fs.writeFileSync(join(root, 'owned.cjs'), code);
    fs.writeFileSync(join(base, 'foreign.cjs'), 'module.exports="outside";');
    await assert.rejects(buildOwnedCjsBridge({ output: base, tools: prior.toolEntries, external: ['vue'] },
      root, join(base, name + '-bridge')), expected);
  }
});
test('source-order manifest uses the pinned resolver independently of legacy hook timing and deduplicates file identity', async () => {
  const root = area('source-style-order'), fixture = fixtures().find(row => row.name === 'cascade-order-nested');
  for (const [path, body] of Object.entries(fixture.files)) {
    const target = join(root, path); fs.mkdirSync(resolve(target, '..'), { recursive: true }); fs.writeFileSync(target, body);
  }
  const previous = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
  const entry = previous.toolEntries.find(row => row.name === '@babel/core').entry, babel = createRequire(entry)(entry);
  const oracle = pinnedNodeResolver({ tools: previous.toolEntries, external: ['vue'] });
  try {
    const manifest = await staticStyleSourceOrder(babel, join(root, 'entry.ts'), path => fs.readFileSync(path, 'utf8'),
      (source, importer) => oracle.resolve(source, importer));
    assert.deepEqual(manifest.roots, [join(root, 'early.scss'), join(root, 'late.scss')]);
    assert.ok(oracle.decisions.some(row => row.source === './branch' && row.id === join(root, 'branch.ts')));
    assert.equal(manifest.usedToOverrideLegacyBaseline, false);
    assert.equal(manifest.nestedScssOrder, 'DEFER_TO_PINNED_SASS_DIRECTIVES');
    fs.writeFileSync(join(root, 'repeat.ts'), `import './early.scss'; import './branch'; import './early.scss';`);
    const repeated = await staticStyleSourceOrder(babel, join(root, 'repeat.ts'), path => fs.readFileSync(path, 'utf8'),
      (source, importer) => oracle.resolve(source, importer));
    assert.deepEqual(repeated.roots, manifest.roots);
    for (const [name, code, expected] of [
      ['dynamic.ts', `import('./early.scss');`, /DYNAMIC_REFERENCE_UNSUPPORTED/],
      ['required.ts', `const value=require('./early.scss');`, /REQUIRE_REFERENCE_UNSUPPORTED/],
      ['missing.ts', `import './absent.scss';`, /STYLE_SOURCE_RESOLUTION_FAILED/],
    ]) {
      fs.writeFileSync(join(root, name), code);
      await assert.rejects(staticStyleSourceOrder(babel, join(root, name), path => fs.readFileSync(path, 'utf8'),
        (source, importer) => oracle.resolve(source, importer)), expected);
    }
  } finally { oracle.close(); }
});
test('legacy transform tracing is pass-through and records actual arrival/completion without source-order claims', async () => {
  const trace = [], calls = [], waits = {};
  const wrapped = traceStyleTransforms({ name: 'controlled', transform(code, id) {
    calls.push({ code, id, context: this.tag });
    return new Promise(done => { waits[id] = () => done('result:' + code); });
  } }, trace);
  const later = wrapped.transform.call({ tag: 'original' }, 'blue', '/source/late.scss');
  const early = wrapped.transform.call({ tag: 'original' }, 'red', '/source/early.scss');
  waits['/source/early.scss'](); waits['/source/late.scss']();
  assert.equal(await early, 'result:red'); assert.equal(await later, 'result:blue');
  assert.deepEqual(calls.map(row => row.id), ['/source/late.scss', '/source/early.scss']);
  assert.deepEqual(trace.filter(row => row.event === 'arrival').map(row => row.id), calls.map(row => row.id));
  assert.ok(calls.every(row => row.context === 'original'));
  assert.deepEqual(trace.filter(row => row.event === 'completion').map(row => row.id),
    ['/source/early.scss', '/source/late.scss']);
});
test('ordered collection neutralizes timing only in separate configured reference and preserves reverse-order differences', async () => {
  const root = area('ordered-collector'), early = join(root, 'early.scss'), late = join(root, 'late.scss');
  fs.writeFileSync(early, '.same{color:red}'); fs.writeFileSync(late, '.same{color:blue}');
  const previous = JSON.parse(fs.readFileSync(join(workspace, '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
  const entry = previous.toolEntries.find(row => row.name === 'rollup-plugin-scss').entry;
  const createScss = createRequire(entry)(entry), pins = [early, late].map(path => ({ file: path,
    sha256: requireHash(fs.readFileSync(path)) }));
  async function capture(order, arrivals) {
    let captured;
    const actual = (createScss.default ?? createScss)({ sass: { renderSync(options) {
      captured = options.data; return { css: Buffer.from(options.data), map: Buffer.alloc(0) };
    } }, failOnError: true, output: () => {} });
    const trace = [], configured = orderedStyleCollector(actual, { roots: order }, trace);
    for (const path of arrivals) await configured.transform(fs.readFileSync(path, 'utf8'), path);
    await configured.generateBundle.call({}, {}, {});
    return { captured, trace };
  }
  const configured = await capture(pins, [late, early]);
  assert.equal(configured.captured, '.same{color:red}.same{color:blue}');
  const reversed = await capture([...pins].reverse(), [early, late]);
  assert.equal(reversed.captured, '.same{color:blue}.same{color:red}');
  assert.notEqual(configured.captured, reversed.captured);
  assert.deepEqual(configured.trace.filter(row => row.event === 'deterministic-emission').map(row => row.id), [early, late]);
  const missing = orderedStyleCollector({ transform() {}, generateBundle() {} }, { roots: pins }, []);
  await missing.transform(fs.readFileSync(early, 'utf8'), early);
  await assert.rejects(missing.generateBundle.call({}, {}, {}), /Missing ordered/);
  await assert.rejects(missing.transform('tampered', late), /bytes differ/);
  await assert.rejects(missing.transform(fs.readFileSync(early, 'utf8'), early), /DUPLICATE/);
  // This test invokes the pinned accumulation plugin with a controlled Sass adapter.
  // It proves ordered text delivery, not CSS rendering or native Sass parity.
});
test('route comparison preserves export/value/trace/map failures as measured mismatches', () => {
  const left = { exports: ['run'], outcome: { value: 1 }, trace: ['first'] };
  assert.deepEqual(compareRoutes(left, left), []);
  assert.equal(compareRoutes(left, { ...left, outcome: { value: 2 } })[0].field, 'outcome');
  assert.equal(compareRoutes(left, { ...left, exports: [] })[0].field, 'exports');
  assert.equal(compareRoutes(left, { ...left, trace: [] })[0].field, 'trace');
  assert.equal(compareRoutes(left, { ...left, marker: { originalSourceMatches: true,
    originalLineMatches: false, originalContentsContainMarker: true } })[0].field, 'alternative-map-origin');
});
test('namespace and hard budgets retain the proven mechanism while shortening the batch deadline', () => {
  const args = sandboxArgs('/private', { guard: { file: '/guard' }, node: { file: '/node' } });
  assert.equal(BUDGET.controller + BUDGET.compile + BUDGET.launcher, BUDGET.aggregate);
  assert.equal(BUDGET.batchMs, 150000);
  assert.ok(args.includes('--unshare-all') && args.includes('--clearenv'));
  assert.deepEqual(args.slice(args.indexOf('--ro-bind'), args.indexOf('--ro-bind') + 3), ['--ro-bind', '/', '/']);
  assert.ok(args.includes('/guard') && args.includes('--max-old-space-size=256'));
  assert.equal(Object.keys(FROZEN).length, 4);
  const source = fs.readFileSync(join(workspace, 'scripts/probe-vue3-linker-parity.mjs'), 'utf8');
  assert.ok(source.includes("'--conditions=module'"));
  assert.ok(!source.includes('--conditions=module,production'));
  assert.ok(source.includes('--platform=neutral'));
  assert.ok(source.includes('browser: false, extensions: RESOLVE_EXTENSIONS'));
  assert.ok(source.includes('UNAPPROVED_PROVIDER_IMPORT'));
  assert.ok(source.includes('ids.reverse.keys()'));
  assert.ok(!source.includes('manifest.external.map(name => `--external:'));
  assert.ok(!source.includes('879-module'));
});
