import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import { randomUUID, createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { after, test } from 'node:test';
import { BASIS, FROZEN, LIMITS, assertPin, pin, helpers, freshRoot, toolset, extractFacts, resolveFacts,
  compareResolutions, pairFacts, verifyMap, writeIndex, readIndex, readBatch, checkpoint, readCheckpoint,
  extractBatch, finishFacts, rehashLedger, controllerArguments, violationEvidence,
  completeFinalization } from '../audit-vue3-materialized-exports.mjs';

assert.ok(process.execArgv.includes('--test-isolation=none'), 'ONE_PROCESS_REQUIRED');
assert.ok(process.execArgv.includes('--max-old-space-size=192'), 'LIGHT_HEAP192_REQUIRED');
const workspace = resolve(import.meta.dirname, '../..'), originalResolve = Module._resolveFilename;
const globals = Object.getOwnPropertyNames(globalThis), childFile = `/proc/self/task/${process.pid}/children`;
assert.equal(fs.readFileSync(childFile, 'utf8').trim(), '');
const root = freshRoot(join(workspace, '.artifacts/l02-materialized-export-audit-light-' + randomUUID()));
const hash = value => createHash('sha256').update(value).digest('hex');
const prior = JSON.parse(fs.readFileSync(join(workspace,
  '.artifacts/l02-shared-components-build-20261203-attempt-r3/build-inputs.private.json')));
let t, h, sample;
const sampleReceipts = [];
function write(file, code) {
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, code, { flag: 'wx', mode: 0o600 }); return file;
}
function json(file, value) { return write(file, JSON.stringify(value, null, 2) + '\n'); }
function providerMaps(values) {
  const forward = new Map(values.map(value => [value, 'aibiz-parity-provider:' + hash(value)]));
  return { forward, reverse: new Map([...forward].map(([a, b]) => [b, a])) };
}
async function tools() {
  if (!t) { h = await helpers(); t = toolset(prior); }
  return t;
}
async function fixture(name, definitions, entry = 'entry.js') {
  await tools();
  const base = join(root, name), source = join(base, 'source'), materialized = join(base, 'materialized');
  const originalFiles = new Map(Object.entries(definitions).map(([file, code]) => [join(source, file), write(join(source, file), code)]));
  const mapping = new Map([...originalFiles.keys()].map(file => [file, join(materialized, relative(source, file))]));
  const outputs = new Map([...mapping].map(([a, b]) => [b, a])), known = new Map(), jobs = [];
  for (const file of originalFiles.keys()) known.set(file, pin(file));
  for (const file of originalFiles.keys()) {
    const generated = t.babel.transformSync(fs.readFileSync(file, 'utf8'), { filename: file, sourceFileName: file,
      configFile: false, babelrc: false, sourceMaps: true });
    const codeFile = join(base, 'cache', relative(source, file) + '.js'), mapFile = codeFile + '.map';
    write(codeFile, generated.code); json(mapFile, generated.map);
    known.set(codeFile, pin(codeFile)); known.set(mapFile, pin(mapFile));
    const references = h.linked.analyzeRuntime(t.babel, generated.code, file).edges;
    const edges = references.map(edge => ({ ...edge, from: file, to: prior.external.includes(edge.source) ? edge.source :
      resolve(dirname(file), edge.source), external: prior.external.includes(edge.source) }));
    const rewritten = await h.linked.rewriteResolved(t.babel, generated.code, file, mapping.get(file), edges,
      mapping, prior.external, generated.map);
    write(mapping.get(file), rewritten.code); json(mapping.get(file) + '.map', rewritten.map);
    known.set(mapping.get(file), pin(mapping.get(file)));
    jobs.push({ id: file, kind: 'module', original: pin(file), code: pin(codeFile), map: pin(mapFile), edges,
      after: { output: pin(mapping.get(file)), map: pin(mapping.get(file) + '.map') } });
  }
  const pairs = jobs.map(job => pairFacts(t, job, mapping, outputs, providerMaps(prior.external), known));
  const before = pairs.map(row => row.pre), post = pairs.map(row => row.post);
  const expected = resolveFacts(before, join(source, entry), []).barrel.bindings.map(row => row.name);
  const preResolved = resolveFacts(before, join(source, entry), expected), postResolved = resolveFacts(post, join(source, entry), expected);
  const compared = compareResolutions(preResolved, postResolved);
  const result = { base, source, materialized, mapping, outputs, known, jobs, pairs, before, post, expected,
    preResolved, postResolved, compared, entry: join(source, entry) };
  const receipt = json(join(base, 'facts.private.json'), { expected, pairs, preResolved, postResolved, compared });
  sampleReceipts.push(pin(receipt)); return result;
}
after(async () => {
  assert.equal(Module._resolveFilename, originalResolve);
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), globals);
  assert.equal(fs.readFileSync(childFile, 'utf8').trim(), '');
  if (!h) return;
  const image = h.support.parseStatus(fs.readFileSync('/proc/self/status', 'utf8'), fs.readFileSync('/proc/self/stat', 'utf8'),
    fs.readlinkSync('/proc/self/exe'), fs.readFileSync('/proc/self/cmdline', 'utf8'), process.pid);
  assert.ok(image.rssKiB <= LIMITS.mainKiB && image.hwmKiB <= LIMITS.mainKiB);
  const final = { image, initialChildren: '', finalChildren: '', resolverAndGlobalsRestored: true,
    files: sampleReceipts, loadedTools: t.auditLoaded(), fullAuditExecuted: false, namespaceLaunched: false,
    runner: pin(join(workspace, 'scripts/audit-vue3-materialized-exports.mjs')),
    test: pin(join(workspace, 'scripts/tests/audit-vue3-materialized-exports.test.mjs')) };
  json(join(root, 'light-final.private.json'), final);
  console.log(JSON.stringify({ root, final: pin(join(root, 'light-final.private.json')), image }));
});
test('import is inert; frozen helpers and exact retained root/budget contracts stay unchanged', async () => {
  await tools();
  assert.equal(Object.keys(FROZEN).length, 5);
  assert.equal(BASIS.modules, 1401); assert.equal(BASIS.publicNames, 194);
  assert.equal(LIMITS.aggregate, LIMITS.controller + LIMITS.compile + LIMITS.launcher);
  assert.equal(LIMITS.batch, 8);
  assert.equal(fs.existsSync(join(root, 'controller-command.private.json')), false);
  assert.throws(() => freshRoot(root), /OUTPUT_NOT_FRESH/);
});
test('real pre/post materialization preserves defaults, destructured outer declarations and local aliases', async () => {
  sample = await fixture('bindings', {
    'entry.js': `export * from './leaf.js';export {default as Alias} from './leaf.js';export * as space from './leaf.js';
import {value as imported} from './leaf.js';export {imported as indirect};`,
    'leaf.js': `export let value=1;export {value as mutableAlias};export const {a,b:[nested]}={a:2,b:[3]};
export function calc(input,{parameter}={parameter:1},...rest){const local=1;return input+parameter+rest.length+local;}
export default class Named{};`,
  });
  assert.ok(sample.pairs.every(row => row.accepted), JSON.stringify(sample.pairs.map(row => row.post.findings)));
  assert.ok(sample.compared.accepted);
  const names = sample.expected;
  assert.ok(names.includes('calc') && names.includes('a') && names.includes('nested'));
  assert.ok(!names.includes('input') && !names.includes('parameter') && !names.includes('rest') && !names.includes('local'));
  const binding = name => sample.preResolved.barrel.bindings.find(row => row.name === name).origin;
  assert.deepEqual(binding('mutableAlias'), binding('value'));
  assert.deepEqual(binding('indirect'), binding('value'));
  assert.equal(binding('Alias').binding, 'Named');
  assert.equal(binding('space').kind, 'module-namespace');
});
test('copied const values remain distinct while diamonds and cyclic reexports share actual origins', async () => {
  const result = await fixture('cycles', {
    'entry.js': `export * from './left.js';export * from './right.js';export * from './a.js';`,
    'left.js': `export {value} from './shared.js';import {object} from './shared.js';export const copy=object;`,
    'right.js': `export {value} from './shared.js';import {object} from './shared.js';export const copy=object;`,
    'shared.js': `export let value=1;export const object={};`,
    'a.js': `export * from './b.js';export let count=1;export function inc(){count++;}`,
    'b.js': `export * from './a.js';export const b=2;`,
  });
  assert.ok(result.compared.accepted);
  assert.ok(result.preResolved.barrel.ambiguous.includes('copy'));
  assert.ok(!result.expected.includes('copy') && result.expected.includes('value') && result.expected.includes('count'));
  const aliases = result.preResolved.exports.filter(row => /[ab]\.js$/.test(row.id))
    .map(row => row.bindings.find(item => item.name === 'count').origin);
  assert.deepEqual(aliases[0], aliases[1]);
});
test('default expression snapshot differs from live default alias and named default function/class bindings', async () => {
  const result = await fixture('defaults', {
    'entry.js': `export {default as snapshot} from './snapshot.js';export {default as live} from './live.js';
export {default as anonymous} from './anonymous.js';export {default as named} from './named.js';`,
    'snapshot.js': `let value=1;export default value;value=2;`,
    'live.js': `let value=1;export {value as default};value=2;`,
    'anonymous.js': `export default function(){return 1;}`,
    'named.js': `export default function Fn(){return 1;}`,
  });
  assert.ok(result.compared.accepted);
  const origins = Object.fromEntries(result.preResolved.barrel.bindings.map(row => [row.name, row.origin]));
  assert.equal(origins.snapshot.kind, 'default-snapshot'); assert.equal(origins.live.binding, 'value');
  assert.equal(origins.live.kind, 'local'); assert.equal(origins.named.binding, 'Fn');
  assert.equal(origins.anonymous.kind, 'default-snapshot');
});
test('exact expected-name machinery rejects drop, extra and origin substitution even at equal counts', () => {
  assert.ok(sample);
  const wrong = [...sample.expected]; wrong[0] = 'wrongSameCount';
  const result = resolveFacts(sample.before, sample.entry, wrong);
  assert.equal(result.accepted, false);
  assert.equal(result.publicDifference.missing.length, 1);
  assert.equal(result.publicDifference.extra.length, 1);
  const post = structuredClone(sample.postResolved);
  post.exports[0].bindings[0].origin.binding = 'substituted';
  assert.equal(compareResolutions(sample.preResolved, post).accepted, false);
});
test('providers have symbolic unverified origins; provider stars and unresolved internal bindings fail static acceptance', async () => {
  const result = await fixture('providers', {
    'entry.js': `export {ref as externalRef} from 'vue';export * as externalSpace from 'vue';`,
  });
  assert.ok(result.compared.accepted);
  assert.ok(result.preResolved.barrel.bindings.every(row => row.origin.kind === 'provider-unverified'));
  assert.equal(result.compared.providerAccepted, false);
  const providerStar = await fixture('provider-star', { 'entry.js': `export * from 'vue';` });
  assert.equal(providerStar.compared.accepted, false);
  assert.ok(providerStar.preResolved.findings.some(row => row.code === 'PROVIDER_STAR_NAMES_UNVERIFIED'));
  const missing = extractFacts(t.babel, `export {nope} from './not-there.js';`, 'entry', '/fixture.js',
    () => ({ id: 'missing', external: false }));
  const proof = resolveFacts([missing], 'entry', []);
  assert.equal(proof.accepted, false);
});
test('JSON and nonliteral runtime forms record explicit unsupported facts without inventing exports', async () => {
  const file = write(join(root, 'json/input.json'), '{"named":1}'), output = write(join(root, 'json/output.json'), '{"named":1}');
  const row = pairFacts(t, { id: file, kind: 'json', original: pin(file), code: pin(file), edges: [],
    after: { output: pin(output) } }, new Map(), new Map(), providerMaps(prior.external), new Map());
  assert.equal(row.accepted, false); assert.equal(row.pre.explicit.length, 0);
  assert.equal(row.pre.findings[0].code, 'JSON_PLUGIN_SEMANTICS_UNMEASURED');
  const facts = extractFacts(t.babel, `export const run=id=>import(id);`, 'dynamic', '/dynamic.js', () => null);
  assert.ok(facts.findings.some(row => row.code === 'NONLITERAL_DYNAMIC_IMPORT'));
});
test('extracted style inputs remain pinned while their actual empty JS modules have no fabricated exports', () => {
  const source = write(join(root, 'style/source.scss'), '.sample{color:red}');
  const output = write(join(root, 'style/empty.scss'), '');
  const job = { id: source, kind: 'style', original: pin(source), code: pin(source), edges: [],
    after: { output: pin(output) } };
  const result = pairFacts(t, job, new Map(), new Map(), providerMaps(prior.external), new Map());
  assert.equal(result.accepted, true); assert.deepEqual(result.pre.explicit, []);
  const invalid = write(join(root, 'style/invalid.scss'), 'export const unexpected=1');
  assert.throws(() => pairFacts(t, { ...job, after: { output: pin(invalid) } },
    new Map(), new Map(), providerMaps(prior.external), new Map()), /EXTRACTED_STYLE_MODULE_NOT_EMPTY/);
});
test('one-AST compact facts contain no scope/tree or code and real Rollup observes expected public names', async () => {
  assert.ok(sample);
  assert.ok(!JSON.stringify(sample.before).includes('"type":"Program"'));
  assert.ok(sample.before.every(row => !Object.hasOwn(row, 'ast') && !Object.hasOwn(row, 'code')));
  const rollup = t.loadAdditional('rollup'), result = await rollup.rollup({ input: sample.entry });
  try {
    const emitted = await result.generate({ format: 'es' });
    assert.deepEqual(emitted.output.find(row => row.type === 'chunk').exports.sort(), [...sample.expected].sort());
  } finally { await result.close(); }
});
test('actual small installed dayjs prepass facades retain one identity through materialization', async () => {
  for (const name of ['@rollup/plugin-commonjs', '@rollup/plugin-node-resolve', '@rollup/plugin-json'])
    t.loadAdditional(name);
  const source = prior.files.find(row => row.file.endsWith(h.linked.DAYJS.suffix));
  const base = join(root, 'actual-dayjs');
  const bridge = await h.linked.dayjsBridge({ ...prior, output: root }, source.file, join(base, 'bridge'));
  const originals = new Map(bridge.chunks.map(row => [row.file, row]));
  const mapping = new Map(bridge.chunks.map(row => [row.file, join(base, 'materialized', relative(join(base, 'bridge'), row.file))]));
  mapping.set(source.file, mapping.get(bridge.entry));
  const outputs = new Map(bridge.chunks.map(row => [mapping.get(row.file), row.file]));
  const known = new Map([...prior.files, ...prior.sources].map(row => [row.file, row]));
  for (const row of bridge.chunks) known.set(row.file, pin(row.file));
  const pairs = [];
  for (const row of bridge.chunks) {
    const code = fs.readFileSync(row.file, 'utf8'), incoming = JSON.parse(fs.readFileSync(row.file + '.map'));
    const normalized = { ...incoming, sourceRoot: '', sources: incoming.sources.map(source =>
      resolve(dirname(row.file), incoming.sourceRoot ?? '', source)) };
    const edges = h.linked.analyzeRuntime(t.babel, code, row.file).edges.map(edge => ({ ...edge, external: prior.external.includes(edge.source),
      to: prior.external.includes(edge.source) ? edge.source : resolve(dirname(row.file), edge.source) }));
    assert.ok(edges.every(edge => edge.external || originals.has(edge.to)));
    const rewritten = await h.linked.rewriteResolved(t.babel, code, row.file, mapping.get(row.file), edges,
      mapping, prior.external, normalized);
    write(mapping.get(row.file), rewritten.code); json(mapping.get(row.file) + '.map', rewritten.map);
    const job = { id: row.file, kind: 'bridge', original: pin(row.file), code: pin(row.file), map: pin(row.file + '.map'),
      edges, after: { output: pin(mapping.get(row.file)), map: pin(mapping.get(row.file) + '.map') } };
    pairs.push(pairFacts(t, job, mapping, outputs, providerMaps(prior.external), known));
  }
  const wrapper = write(join(base, 'source/wrapper.js'),
    `import locale from ${JSON.stringify(source.file)};export {locale};`);
  const wrapperOutput = join(base, 'materialized/wrapper.js');
  const compiled = t.babel.transformSync(fs.readFileSync(wrapper, 'utf8'), { filename: wrapper, sourceFileName: wrapper,
    configFile: false, babelrc: false, sourceMaps: true });
  const wrapperCode = write(join(base, 'cache/wrapper.js'), compiled.code);
  const wrapperMap = json(wrapperCode + '.map', compiled.map);
  const wrapperEdges = h.linked.analyzeRuntime(t.babel, compiled.code, wrapper).edges.map(edge =>
    ({ ...edge, to: source.file, external: false }));
  mapping.set(wrapper, wrapperOutput); outputs.set(wrapperOutput, wrapper); known.set(wrapper, pin(wrapper));
  const rewritten = await h.linked.rewriteResolved(t.babel, compiled.code, wrapper, wrapperOutput,
    wrapperEdges, mapping, prior.external, compiled.map);
  write(wrapperOutput, rewritten.code); json(wrapperOutput + '.map', rewritten.map);
  pairs.push(pairFacts(t, { id: wrapper, kind: 'module', original: pin(wrapper),
    code: pin(wrapperCode), map: pin(wrapperMap), edges: wrapperEdges,
    after: { output: pin(wrapperOutput), map: pin(wrapperOutput + '.map') } },
  mapping, outputs, providerMaps(prior.external), known));
  const pre = resolveFacts(pairs.map(row => row.pre), bridge.entry, ['default']);
  const post = resolveFacts(pairs.map(row => row.post), bridge.entry, ['default']);
  assert.ok(compareResolutions(pre, post).accepted);
  assert.ok(pairs.every(row => row.accepted), JSON.stringify(pairs.map(row => row.post.findings)));
  assert.equal(mapping.get(source.file), mapping.get(bridge.entry));
  const wrapperPre = resolveFacts(pairs.map(row => row.pre), wrapper, ['locale']);
  const wrapperPost = resolveFacts(pairs.map(row => row.post), wrapper, ['locale']);
  assert.ok(compareResolutions(wrapperPre, wrapperPost).accepted);
  assert.equal(pairs.at(-1).pre.imports[0].target, bridge.entry);
  sampleReceipts.push(pin(json(join(base, 'proof.private.json'), { source, bridge, pairs, pre, post, wrapperPre, wrapperPost })));
});
test('strict shards/checkpoints bind hashes, unique keys, sequence, completeness and manifest identity', () => {
  const base = join(root, 'index-contract'); fs.mkdirSync(base);
  const manifest = { builderSha256: 'fixture' }; json(join(base, 'build-inputs.private.json'), manifest);
  const index = writeIndex(base, 'records', Array.from({ length: 17 }, (_, index) => ({ id: 'id-' + index })));
  assert.equal([...readIndex(base, index)].length, 17);
  checkpoint(base, manifest, 'contract', { index }, index.shards);
  assert.equal(readCheckpoint(base, manifest, 'contract').data.index.count, 17);
  const altered = structuredClone(index); altered.shards[0].start++;
  assert.throws(() => readBatch(base, altered, 0), /SHARD_SEQUENCE/);
  assert.throws(() => readBatch(base, { ...index, count: index.count - 1 }, 2), /INDEX_COMPLETENESS/);
  assert.throws(() => writeIndex(base, 'duplicates', [{ id: 'same' }, { id: 'same' }]), /DUPLICATE_INDEX_KEY/);
  const before = fs.readFileSync(index.shards[0].file), rows = JSON.parse(before);
  rows[0].data.id = 'substituted'; fs.writeFileSync(index.shards[0].file, JSON.stringify(rows));
  assert.throws(() => readBatch(base, index, 0), /INPUT_PIN_DRIFT/);
  const newIndex = structuredClone(index); newIndex.shards[0] = { ...newIndex.shards[0], ...pin(index.shards[0].file) };
  assert.throws(() => readBatch(base, newIndex, 0), /SHARD_RECORD_SUBSTITUTION/);
  fs.writeFileSync(index.shards[0].file, before);
  fs.writeFileSync(join(base, 'build-inputs.private.json'), '{"changed":true}\n');
  assert.throws(() => readCheckpoint(base, manifest, 'contract'), /CHECKPOINT_BASIS_DRIFT/);
});
test('frozen retained 32-record readers and checkpoint bindings reject substitutions on tiny private indexes', () => {
  const base = join(root, 'retained-reader-contract'); fs.mkdirSync(base);
  const manifest = { builderSha256: 'fixture' }; json(join(base, 'build-inputs.private.json'), manifest);
  const index = h.linked.writeRecordIndex(base, 'tiny-retained', [{ file: '/tiny/a' }, { file: '/tiny/b' }]);
  h.linked.writeCheckpoint(base, manifest, 'tiny-proof', { index }, index.shards);
  assert.equal([...h.linked.readRecords(base, index)].length, 2);
  const values = JSON.parse(fs.readFileSync(index.shards[0].file));
  values[0].index = 1;
  fs.writeFileSync(index.shards[0].file, JSON.stringify(values));
  const drift = structuredClone(index); drift.shards[0] = { ...drift.shards[0], ...pin(index.shards[0].file) };
  assert.throws(() => [...h.linked.readRecords(base, drift)], /RECORD_INDEX_SEQUENCE/);
  assert.throws(() => h.linked.readCheckpoint(base, manifest, 'tiny-proof'), /PHASE_INPUT_DRIFT/);
});
test('map, seal, provider and original target substitutions are refused or retained as explicit failures', () => {
  const job = structuredClone(sample.jobs[0]);
  assert.throws(() => assertPin({ ...job.code, sha256: '0'.repeat(64) }), /INPUT_PIN_DRIFT/);
  const post = fs.readFileSync(job.after.output.file), map = JSON.parse(fs.readFileSync(job.after.map.file));
  fs.writeFileSync(job.after.map.file, JSON.stringify({ ...map, sourcesContent: map.sourcesContent.map(() => 'wrong') }));
  assert.throws(() => pairFacts(t, job, sample.mapping, sample.outputs, providerMaps(prior.external), sample.known), /INPUT_PIN_DRIFT/);
  fs.writeFileSync(job.after.map.file, JSON.stringify(map, null, 2) + '\n');
  const foreign = write(join(root, 'foreign/entry.js'), 'same-basename');
  const badMap = json(join(root, 'foreign/map.json'), { version: 3, names: [], mappings: 'AAAA',
    sources: [foreign], sourcesContent: ['same-basename'] });
  assert.throws(() => verifyMap(t, job.code, pin(badMap), sample.known), /UNSEALED_MAP_ORIGIN/);
  const wrongTargets = new Map(sample.mapping); wrongTargets.set(job.edges[0].to, '/unknown/facade');
  const result = pairFacts(t, job, wrongTargets, sample.outputs, providerMaps(prior.external), sample.known);
  assert.equal(result.accepted, false);
  assert.ok(result.pre.findings.some(row => row.code === 'MISSING_EXACT_FACADE_OR_MODULE'));
  assert.ok(post.length > 0);
});
test('unsealed parser entry and substituted source contents fail with scoped resolver restoration', () => {
  const foreign = write(join(root, 'unsealed-parser.js'), 'module.exports={};');
  const manifest = { ...prior, toolEntries: prior.toolEntries.map(row =>
    row.name === '@babel/core' ? { ...row, entry: foreign, entrySha256: pin(foreign).sha256 } : row) };
  assert.throws(() => toolset(manifest), /UNSEALED_OPTIONAL_TOOL/);
  assert.equal(Module._resolveFilename, originalResolve);
  const source = sample.jobs[0].original, mapFile = json(join(root, 'wrong-content-map.json'),
    { version: 3, names: [], mappings: 'AAAA', sources: [source.file], sourcesContent: ['wrong contents'] });
  assert.throws(() => verifyMap(t, source, pin(mapFile), sample.known), /MAP_CONTENT_SUBSTITUTION/);
});
test('maintained compact batch/final result path binds complete facts and remains static-only with false compile acceptance', () => {
  const base = join(root, 'phases'); fs.mkdirSync(base);
  const manifest = { builderSha256: 'fixture' }; json(join(base, 'build-inputs.private.json'), manifest);
  const jobIndex = writeIndex(base, 'jobs', sample.jobs);
  const mappingIndex = writeIndex(base, 'mappings', [...sample.mapping].map(([id, target]) => ({ id, target })));
  const pinsIndex = writeIndex(base, 'pins', [...sample.known.values()], 32, row => row.file);
  const ledgerFile = write(join(base, 'verified-inputs.private.jsonl'), [...sample.known.values()].map(row => JSON.stringify(row)).join('\n') + '\n');
  const verified = { jobIndex, mappingIndex, pinsIndex, providers: prior.external, entry: sample.entry,
    expectedNames: sample.expected, ledger: { pin: pin(ledgerFile), records: sample.known.size } };
  for (let batch = 0; batch < jobIndex.shards.length; batch++) extractBatch(base, manifest, verified, batch, t);
  assert.equal(fs.readdirSync(join(base, 'module-facts')).length, sample.jobs.length);
  const result = finishFacts(base, manifest, verified);
  assert.equal(result.staticProofComplete, true);
  assert.equal(result.compileAccepted, false); assert.equal(result.status, 'STATIC_EXPORT_AUDIT_ONLY');
  assert.equal(result.providerAcceptance, false);
  assert.equal(rehashLedger(base, verified.ledger).records, sample.known.size);
  sampleReceipts.push(pin(join(base, 'static-export-result.private.json')));
});
test('final audit wrapper requires exact cleanup and ledger stability independently of historical compile failure', async () => {
  const base = join(root, 'mock-finalizer'); fs.mkdirSync(base);
  const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false, compileStatus: 'CLEANUP_FAILED' };
  json(join(base, 'final.private.json'), cleanup);
  assert.throws(() => completeFinalization(base, { ...cleanup, allOwnedUnitsProcessesExited: false },
    { stable: true }), /OWNED_CLEANUP_NOT_PROVEN/);
  assert.throws(() => completeFinalization(base, cleanup, { stable: false }), /AUDIT_INPUT_STABILITY_NOT_PROVEN/);
  const report = completeFinalization(base, cleanup, { stable: true, records: 1 });
  assert.equal(report.compileAccepted, false); assert.equal(report.originalCompileStatus, 'CLEANUP_FAILED');
  assert.equal(report.completeStaticResult, null);
  assert.throws(() => completeFinalization(base, cleanup, { stable: true }), /EEXIST/);
  const spec = { units: ['exact.service'], groups: ['/sys/fs/cgroup/exact.service'],
    images: [{ pid: 10, startTicks: 'old', exe: '/node' }] };
  const dependencies = { inspectUnit: async () => ({ MainPID: '0', ActiveState: 'inactive', LoadState: 'not-found', ControlGroup: '' }),
    groupExists: async () => false, groupPids: async () => [], inspectProcess: async () => null,
    stopUnit: async () => { throw Error('no host operation'); }, unloadUnit: async () => { throw Error('no host operation'); },
    wait: async () => {} };
  assert.equal((await h.linked.verifyOwnedCleanup(spec, dependencies, 1, 0)).allRecordedProcessImagesExited, true);
  await assert.rejects(() => h.linked.verifyOwnedCleanup(spec, { ...dependencies,
    inspectProcess: async () => ({ startTicks: 'old' }) }, 1, 0), /OWNED_CLEANUP_NOT_CONFIRMED/);
});
test('launch argument plan keeps exact isolation budgets and native-child-free phase protocol without launch', () => {
  const manifest = { node: prior.node, guard: prior.guard, compileUnit: 'owned.service', controllerUnit: 'controller.service' };
  const args = controllerArguments('/owned', manifest);
  assert.ok(args.includes('--property=RuntimeMaxSec=590'));
  assert.ok(args.includes('--property=MemoryMax=167772160'));
  const compiled = h.support.compileUnitArguments('/owned', manifest);
  assert.ok(compiled.includes('--property=MemoryMax=603979776'));
  assert.ok(compiled.includes('--property=MemorySwapMax=0'));
  assert.ok(compiled.includes('--unshare-all') && compiled.includes('--ro-bind'));
  assert.ok(compiled.includes('--max-old-space-size=256'));
  assert.equal(violationEvidence([{ main: true, rssKiB: LIMITS.mainKiB + 1,
    hwmKiB: LIMITS.mainKiB + 1 }])[0].observedViolatingSample, true);
  const priority = h.linked.linkedFailurePriority({ status: 'CLEANUP_FAILED',
    monitorFailure: { message: 'Owned process RSS/VmHWM bound: fixture' },
    primaryFailure: { code: 'NATIVE_EXIT_WITHOUT_RECEIPT' } });
  assert.ok(priority.resourceViolation); assert.equal(priority.originalControllerStatus, 'CLEANUP_FAILED');
  assert.equal(fs.existsSync(join(root, 'controller-command.private.json')), false);
});
