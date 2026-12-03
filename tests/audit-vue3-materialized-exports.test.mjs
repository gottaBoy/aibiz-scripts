import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import { randomUUID, createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { BASIS, FROZEN, LIMITS, assertPin, pin, helpers, freshRoot, toolset, extractFacts, resolveFacts,
  compareResolutions, pairFacts, verifyMap, writeIndex, readIndex, readBatch, checkpoint, readCheckpoint,
  extractBatch, finishFacts, rehashLedger, controllerArguments, violationEvidence,
  completeFinalization, verifyStyleContract, VERIFIED_SCHEMA, planPinPartitions, writePinPartitions,
  readVerifiedPins, auditReadInspector, finalizeAuditInputs, advanceBatch, runLargeStage, LARGE_ROUTE,
  extractionRoute, semanticRevision, proveSemanticContract, inspectReuseSource, reuseVerifiedPrefix, REUSE_R2, recordToolSet,
  reserveRegularOutput, phaseReceiptPlan, recordPhaseAttempt, validatePhaseChain, inspectPhaseHistory,
  beginPhaseAttempt, executeAuditAttempt, serializeReceipt, storeModuleFact, readModuleFact, setOutputBudget
} from '../audit-vue3-materialized-exports.mjs';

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
function partitionFixture(name, count = 7, groupSize = 3) {
  const base = join(root, 'pin-partitions', name);
  const values = Array.from({ length: count }, (_, i) =>
    pin(write(join(base, 'inputs', i + '.js'), `export const value${i}=${i};`)));
  const ledgerFile = write(join(base, 'verified-inputs.private.jsonl'), values.map(row => JSON.stringify(row) + '\n').join(''));
  const ledger = { pin: pin(ledgerFile), records: values.length };
  const pinPartitions = writePinPartitions(base, values, ledger, groupSize);
  return { base, values, ledger, pinPartitions,
    verified: { schema: VERIFIED_SCHEMA, pinPartitions, ledger } };
}
function phaseFixture(name, data, builderSha256 = 'fixture', extraManifest = {}) {
  const base = join(root, name); fs.mkdirSync(base, { recursive: true });
  const manifest = { builderSha256, ...extraManifest }; json(join(base, 'build-inputs.private.json'), manifest);
  const jobIndex = writeIndex(base, 'jobs', data.jobs);
  const mappingIndex = writeIndex(base, 'mappings', [...data.mapping].map(([id, target]) => ({ id, target })));
  const known = new Map(data.known);
  for (const job of data.jobs) for (const row of [job.original, job.code, job.map, job.after.output, job.after.map].filter(Boolean))
    known.set(row.file, pin(row.file));
  const ledgerFile = write(join(base, 'verified-inputs.private.jsonl'), [...known.values()].map(row => JSON.stringify(row) + '\n').join(''));
  const ledger = { pin: pin(ledgerFile), records: known.size }, pinPartitions = writePinPartitions(base, [...known.values()], ledger, 3);
  const verified = { schema: VERIFIED_SCHEMA, jobIndex, mappingIndex, pinPartitions, ledger, providers: prior.external,
    entry: data.entry, expectedNames: data.expected };
  checkpoint(base, manifest, 'verified', verified, [ledger.pin, ...pinPartitions.groups.map(row => row.header)]);
  return { base, manifest, verified, known, data };
}
let legacy;
async function legacyProgram() {
  const file = join(REUSE_R2.root, 'executor.private.mjs');
  assertPin({ file, sha256: REUSE_R2.pins['executor.private.mjs'] });
  if (!legacy) legacy = await import(pathToFileURL(file));
  return { file, module: legacy };
}
async function reuseFixture(name, prefix, data = sample) {
  const old = await legacyProgram();
  const f = phaseFixture(name, data, pin(old.file).sha256, { files: t.auditLoaded() });
  write(join(f.base, 'executor.private.mjs'), fs.readFileSync(old.file));
  const jobs = readBatch(f.base, f.verified.jobIndex, 0), rows = [], progress = [], inputs = [];
  for (const envelope of jobs.slice(0, prefix)) {
    const facts = old.module.pairFacts(t, envelope.data, data.mapping, data.outputs, providerMaps(prior.external), f.known);
    const file = json(join(f.base, 'module-facts', String(envelope.index).padStart(5, '0') + '.json'),
      { binding: { builder: f.manifest.builderSha256, manifest: pin(join(f.base, 'build-inputs.private.json')).sha256 },
        jobIndex: envelope.index, jobSha256: envelope.sha256, facts });
    rows.push(facts); inputs.push(pin(file));
    progress.push({ index: envelope.index, batch: 0, id: envelope.data.id, accepted: facts.accepted, receipt: pin(file) });
  }
  write(join(f.base, 'fact-progress.private.jsonl'), progress.map(row => JSON.stringify(row) + '\n').join(''));
  const batchReceipts = [];
  if (prefix === jobs.length) {
    const index = writeIndex(f.base, 'facts-00000', rows);
    checkpoint(f.base, f.manifest, 'facts-00000', { index, batch: 0 }, [f.verified.jobIndex.shards[0], ...index.shards, ...inputs]);
    const phase = json(join(f.base, 'receipts/extract-00000.json'), { phase: 'extract-00000', ok: true,
      binding: { builder: f.manifest.builderSha256, manifest: pin(join(f.base, 'build-inputs.private.json')).sha256 },
      loadedToolFiles: t.auditLoaded() });
    batchReceipts.push(pin(phase).sha256);
  }
  const files = ['executor.private.mjs', 'build-inputs.private.json', 'checkpoints/verified.json', 'fact-progress.private.jsonl'];
  const spec = { root: f.base, count: prefix, batchReceipts,
    pins: Object.fromEntries(files.map(file => [file, pin(join(f.base, file)).sha256])) };
  return { ...f, spec };
}
function styleFixture(name) {
  const base = join(root, 'style-contract', name);
  const source = ['static.scss', ...Array.from({ length: 5 }, (_, i) => `dynamic-${i}.scss`)]
    .map((name, i) => write(join(base, 'source', name), `.s${i}{color:red}`));
  const dependency = write(join(base, 'dependency/progress.css'), '.progress{height:2px}');
  const theme = { ...pin(write(join(base, 'theme.scss'), '$color:red;')), origin: 'IMMUTABLE_GIT_BLOB' };
  const styles = [...source, dependency].map(file => ({ ...pin(file),
    origin: file === dependency ? 'PINNED_R11_PACKAGE_SCOPE_BYTES' : 'IMMUTABLE_GIT_BLOB' }));
  const audit = { styles, theme, stylesEager: true, allRequired263SourceRootsPresent: true };
  const integration = { styles: structuredClone(styles), theme: { ...theme }, allRequiredStylesPresent: true };
  const seal = new Map([...styles, theme].map(row => [row.file, row])), tracked = [];
  function track(row) {
    assert.deepEqual(row, seal.get(row.file), 'SEALED_STYLE_PIN_SUBSTITUTION');
    const actual = assertPin(row); tracked.push(actual); return actual;
  }
  return { source, dependency, audit, integration, seal, tracked, track,
    counts: { sourceRoots: source.length, actualRoots: styles.length } };
}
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
test('string expected styles and ordered pinned objects preserve every source, five dynamic roots, dependency and theme', () => {
  const f = styleFixture('valid');
  const result = verifyStyleContract(f.source, f.audit, f.integration, f.track, f.counts);
  assert.deepEqual(result, { sourceRoots: 6, actualRoots: 7, dependencyRoots: [f.dependency], trackedPins: 8 });
  assert.deepEqual(f.tracked.map(row => row.file), [...f.audit.styles.map(row => row.file), f.audit.theme.file]);
  assert.equal(f.source.filter(file => file.includes('/dynamic-')).length, 5);
  assert.ok(f.source.every(file => f.tracked.some(row => row.file === file)));
  assert.ok(f.tracked.some(row => row.file === f.dependency));
  assert.throws(() => verifyStyleContract(f.source, f.audit, f.integration, f.track), /STYLE_EXPECTED_ROOT_COUNT/);
  sampleReceipts.push(pin(json(join(root, 'style-contract/valid/contract.private.json'),
    { expectedStyles: f.source, audit: f.audit, integration: f.integration, result, tracked: f.tracked })));
});
test('expected styles refuse object fallback, empty/relative/noncanonical paths, duplicates and wrong source count before tracking', () => {
  const f = styleFixture('expected-refusals'), failures = [];
  for (const [name, expected, code] of [
    ['objects', f.source.map(file => ({ file })), 'STYLE_EXPECTED_STRING_SCHEMA'],
    ['empty', ['', ...f.source.slice(1)], 'STYLE_EXPECTED_STRING_SCHEMA'],
    ['relative', ['relative.scss', ...f.source.slice(1)], 'STYLE_EXPECTED_STRING_SCHEMA'],
    ['noncanonical', [dirname(f.source[0]) + '/./static.scss', ...f.source.slice(1)], 'STYLE_EXPECTED_STRING_SCHEMA'],
    ['duplicate', [f.source[0], ...f.source.slice(0, -1)], 'STYLE_EXPECTED_DUPLICATE'],
    ['missing', f.source.slice(1), 'STYLE_EXPECTED_ROOT_COUNT'],
  ]) {
    assert.throws(() => verifyStyleContract(expected, f.audit, f.integration, f.track, f.counts),
      error => { failures.push({ name, code: error.code }); return error.code === code; });
  }
  assert.deepEqual(f.tracked, []);
  sampleReceipts.push(pin(json(join(root, 'style-contract/expected-refusals/refusals.private.json'), failures)));
});
test('actual style schema, unique roots, exact completeness and flags refuse substitutions before tracking', () => {
  const f = styleFixture('actual-refusals'), failures = [];
  const cases = [
    ['strings', audit => { audit.styles = audit.styles.map(row => row.file); }, 'STYLE_ACTUAL_PIN_SCHEMA'],
    ['unpinned', audit => { delete audit.styles.at(-1).sha256; }, 'STYLE_ACTUAL_PIN_SCHEMA'],
    ['bad-bytes', audit => { audit.styles.at(-1).bytes = -1; }, 'STYLE_ACTUAL_PIN_SCHEMA'],
    ['duplicate', audit => { audit.styles[1] = audit.styles[0]; }, 'STYLE_ACTUAL_DUPLICATE'],
    ['missing-source', audit => { audit.styles.shift(); }, 'STYLE_POLICY_COMPLETENESS'],
    ['missing-dependency', audit => { audit.styles.pop(); }, 'STYLE_POLICY_COMPLETENESS'],
    ['substituted-source', audit => { audit.styles[0].file = join(root, 'other.scss'); }, 'STYLE_POLICY_COMPLETENESS'],
    ['not-eager', audit => { audit.stylesEager = false; }, 'STYLE_POLICY_FLAGS'],
    ['truthy-eager', audit => { audit.stylesEager = 'true'; }, 'STYLE_POLICY_FLAGS'],
    ['not-complete', audit => { audit.allRequired263SourceRootsPresent = false; }, 'STYLE_POLICY_FLAGS'],
  ];
  for (const [name, change, code] of cases) {
    const audit = structuredClone(f.audit); change(audit);
    assert.throws(() => verifyStyleContract(f.source, audit, f.integration, f.track, f.counts),
      error => { failures.push({ name, code: error.code }); return error.code === code; });
  }
  const integration = { ...f.integration, allRequiredStylesPresent: false };
  assert.throws(() => verifyStyleContract(f.source, f.audit, integration, f.track, f.counts), /STYLE_POLICY_FLAGS/);
  assert.deepEqual(f.tracked, []);
  sampleReceipts.push(pin(json(join(root, 'style-contract/actual-refusals/refusals.private.json'), failures)));
});
test('authenticated integration ordering, root and theme pins remain exact rather than set-only matches', () => {
  const f = styleFixture('policy-refusals'), failures = [];
  for (const [name, change] of [
    ['order', integration => { integration.styles.reverse(); }],
    ['dependency-pin', integration => { integration.styles.at(-1).sha256 = '0'.repeat(64); }],
    ['theme-pin', integration => { integration.theme.sha256 = '0'.repeat(64); }],
    ['theme-path', integration => { integration.theme.file = f.dependency; }],
  ]) {
    const integration = structuredClone(f.integration); change(integration);
    assert.throws(() => verifyStyleContract(f.source, f.audit, integration, f.track, f.counts),
      error => { failures.push({ name, code: error.code }); return error.code === 'STYLE_THEME_SUBSTITUTION'; });
  }
  const reordered = { ...f.audit, styles: [...f.audit.styles].reverse() };
  assert.throws(() => verifyStyleContract(f.source, reordered, f.integration, f.track, f.counts), /STYLE_THEME_SUBSTITUTION/);
  assert.deepEqual(f.tracked, []);
  sampleReceipts.push(pin(json(join(root, 'style-contract/policy-refusals/refusals.private.json'), failures)));
});
test('dependency CSS requires existing sealed tracking even when both manifests agree on a substituted pin', () => {
  const f = styleFixture('dependency-pins'), audit = structuredClone(f.audit), integration = structuredClone(f.integration);
  audit.styles.at(-1).sha256 = integration.styles.at(-1).sha256 = '0'.repeat(64);
  assert.throws(() => verifyStyleContract(f.source, audit, integration, f.track, f.counts), /SEALED_STYLE_PIN_SUBSTITUTION/);
  assert.equal(f.tracked.length, f.source.length);
  assert.throws(() => verifyStyleContract(f.source, f.audit, f.integration, undefined, f.counts), /STYLE_PIN_TRACKER_REQUIRED/);
  assert.throws(() => verifyStyleContract(f.source, f.audit, f.integration, () => undefined, f.counts), /STYLE_TRACKED_PIN_DIFFERENCE/);
  fs.appendFileSync(f.dependency, '\n/* drift */');
  assert.throws(() => verifyStyleContract(f.source, f.audit, f.integration, f.track, f.counts), /INPUT_PIN_DRIFT/);
  sampleReceipts.push(pin(json(join(root, 'style-contract/dependency-pins/refusals.private.json'),
    { originalDependency: f.audit.styles.at(-1), actualDependency: pin(f.dependency),
      sealedSubstitutionRefused: true, actualByteDriftRefused: true, trackerRequired: true })));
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
test('verified pins use numbered hashed groups without raising the16000-index or50000-ledger bounds', () => {
  assert.equal(LIMITS.records, 16000);
  assert.deepEqual(planPinPartitions(24305).map(row => [row.start, row.count]), [[0, 16000], [16000, 8305]]);
  assert.deepEqual(planPinPartitions(50000).map(row => row.count), [16000, 16000, 16000, 2000]);
  assert.throws(() => planPinPartitions(50001), /PIN_PARTITION_BOUND/);
  assert.throws(() => planPinPartitions(7, 16001), /PIN_PARTITION_BOUND/);
  const untouched = join(root, 'over-index-bound');
  assert.throws(() => writeIndex(untouched, 'too-many', Array(16001)), /INDEX_BOUND/);
  assert.throws(() => readBatch(untouched, { name: 'too-many', count: 16001, batchSize: 32 }, 0), /INVALID_INDEX/);
  assert.equal(fs.existsSync(untouched), false);
  const f = partitionFixture('complete');
  assert.deepEqual(f.pinPartitions.groups.map(row => row.count), [3, 3, 1]);
  assert.equal(f.pinPartitions.maxRecordsPerIndex, 16000);
  assert.deepEqual([...readVerifiedPins(f.base, f.verified).values()], f.values);
  assert.equal(f.pinPartitions.recordsSha256, f.ledger.pin.sha256);
  for (const descriptor of f.pinPartitions.groups) {
    const header = JSON.parse(fs.readFileSync(descriptor.header.file));
    assert.equal(header.index.batchSize, 32); assert.ok(header.index.count <= LIMITS.records);
    assert.equal(header.index.name, descriptor.label); assertPin(descriptor.header);
  }
  sampleReceipts.push(pin(json(join(f.base, 'proof.private.json'), { verified: f.verified,
    inputPins: f.values, production24305Plan: planPinPartitions(24305) })));
});
test('missing duplicate reordered substituted pin groups and legacy checkpoint schemas fail before extraction', () => {
  const f = partitionFixture('descriptor-refusals'), failures = [];
  for (const [name, change, code] of [
    ['missing', catalog => { catalog.groups.pop(); }, 'PIN_PARTITION_COMPLETENESS'],
    ['reordered', catalog => { catalog.groups.reverse(); }, 'PIN_GROUP_SEQUENCE'],
    ['duplicate', catalog => { catalog.groups[1] = catalog.groups[0]; }, 'PIN_GROUP_SEQUENCE'],
    ['wrong-count', catalog => { catalog.groups[1].count++; }, 'PIN_GROUP_SEQUENCE'],
    ['header-hash', catalog => { catalog.groups[1].header.sha256 = '0'.repeat(64); }, 'INPUT_PIN_DRIFT'],
    ['header-path', catalog => { catalog.groups[1].header.file = catalog.groups[0].header.file; }, 'PIN_GROUP_PATH'],
    ['ledger-count', catalog => { catalog.ledger.records--; }, 'PIN_PARTITION_LEDGER_BINDING'],
    ['raised-index-bound', catalog => { catalog.maxRecordsPerIndex++; }, 'PIN_PARTITION_SCHEMA'],
  ]) {
    const catalog = structuredClone(f.pinPartitions); change(catalog);
    assert.throws(() => readVerifiedPins(f.base, { ...f.verified, pinPartitions: catalog }),
      error => { failures.push({ name, code: error.code }); return error.code === code; });
  }
  assert.throws(() => readVerifiedPins(f.base, { ...f.verified, schema: 'old' }), /VERIFIED_PIN_SCHEMA/);
  assert.throws(() => readVerifiedPins(f.base, { ...f.verified, pinsIndex: {} }), /VERIFIED_PIN_SCHEMA/);
  assert.equal(fs.existsSync(join(f.base, 'module-facts')), false);
  sampleReceipts.push(pin(json(join(f.base, 'refusals.private.json'), failures)));
});
test('fully resealed duplicate conflicting or substituted later-group records cannot bypass the authoritative ledger', () => {
  const failures = [];
  for (const [name, code] of [['duplicate', 'DUPLICATE_PARTITION_PIN'], ['conflict', 'CONFLICTING_PARTITION_PIN'],
    ['substitution', 'PIN_PARTITION_LEDGER_DIGEST'], ['key', 'PIN_RECORD_KEY_SUBSTITUTION']]) {
    const f = partitionFixture('records-' + name, 3, 2), descriptor = f.pinPartitions.groups.at(-1);
    const header = JSON.parse(fs.readFileSync(descriptor.header.file)), shard = header.index.shards[0];
    const rows = JSON.parse(fs.readFileSync(shard.file)), row = rows[0];
    if (name === 'duplicate' || name === 'conflict') row.data = { ...f.values[0] };
    if (name === 'conflict') row.data.sha256 = '0'.repeat(64);
    if (name === 'substitution') row.data.file = join(f.base, 'inputs/substituted.js');
    row.key = name === 'key' ? 'wrong-key' : row.data.file; row.sha256 = hash(JSON.stringify(row.data));
    fs.writeFileSync(shard.file, JSON.stringify(rows));
    header.index.shards[0] = { ...shard, ...pin(shard.file) };
    header.recordsSha256 = hash(rows.map(item => JSON.stringify(item.data) + '\n').join(''));
    fs.writeFileSync(descriptor.header.file, JSON.stringify(header, null, 2) + '\n');
    descriptor.header = pin(descriptor.header.file);
    assert.throws(() => readVerifiedPins(f.base, f.verified),
      error => { failures.push({ name, code: error.code, verified: f.verified }); return error.code === code; });
    assert.equal(fs.existsSync(join(f.base, 'module-facts')), false);
  }
  const f = partitionFixture('writer-refusals', 2, 1), unwritten = join(root, 'pin-partitions/unwritten');
  assert.throws(() => writePinPartitions(unwritten, [f.values[0], f.values[0]], f.ledger, 1), /DUPLICATE_PARTITION_PIN/);
  assert.throws(() => writePinPartitions(unwritten, [f.values[0], { ...f.values[0], sha256: '0'.repeat(64) }],
    f.ledger, 1), /CONFLICTING_PARTITION_PIN/);
  assert.throws(() => writePinPartitions(unwritten, f.values, f.ledger, 1), /PIN_PARTITION_LEDGER_BINDING/);
  assert.equal(fs.existsSync(unwritten), false);
  sampleReceipts.push(pin(json(join(root, 'pin-partitions/record-refusals.private.json'), failures)));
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
test('large routing is deterministic from pinned code/map sizes and small semantic facts match the frozen r2 program', async () => {
  const old = await legacyProgram(), contract = proveSemanticContract(t, old.file);
  assert.equal(contract.unchangedFunctions.length, 9); assert.equal(contract.revision, semanticRevision());
  assert.deepEqual(LARGE_ROUTE, { code: 65536, map: 262144 });
  const job = structuredClone(sample.jobs[0]);
  assert.equal(extractionRoute(job).large, false);
  job.code.bytes = LARGE_ROUTE.code; assert.equal(extractionRoute(job).large, true);
  job.code.bytes = 1; job.after.map.bytes = LARGE_ROUTE.map; assert.equal(extractionRoute(job).large, true);
  assert.throws(() => extractionRoute(job, { code: 0, map: 1 }), /ROUTE_THRESHOLD/);
  for (const original of sample.jobs)
    assert.deepEqual(pairFacts(t, original, sample.mapping, sample.outputs, providerMaps(prior.external), sample.known),
      old.module.pairFacts(t, original, sample.mapping, sample.outputs, providerMaps(prior.external), sample.known));
  sampleReceipts.push(pin(json(join(root, 'semantic-equivalence.private.json'), contract)));
});
test('phase tool sets preserve all actual sealed pins once and refuse substituted shared contents', () => {
  const base = join(root, 'tool-set-contract');
  const first = recordToolSet(base, t), second = recordToolSet(base, t);
  assert.deepEqual(first, second);
  assert.deepEqual(JSON.parse(fs.readFileSync(first.manifest.file)), t.auditLoaded());
  assert.equal(fs.readdirSync(join(base, 'tool-sets')).length, 1);
  const rows = JSON.parse(fs.readFileSync(first.manifest.file)); rows[0].sha256 = '0'.repeat(64);
  fs.writeFileSync(first.manifest.file, JSON.stringify(rows));
  assert.throws(() => recordToolSet(base, t), /TOOL_SET_SUBSTITUTION/);
  sampleReceipts.push(pin(json(join(base, 'proof.private.json'), {
    originalManifest: first, substitutedManifest: pin(first.manifest.file), refused: true })));
});
test('first regular-output reservation failure remains primary under the unchanged48MiB cap', () => {
  const budget = { bytes: LIMITS.output - 1 }, failures = [];
  assert.equal(LIMITS.output, 48 * 1024 ** 2);
  assert.throws(() => reserveRegularOutput(budget, '/first', 2, row => failures.push({ ...row })), /TOTAL_OUTPUT_BYTE_BOUND/);
  assert.throws(() => reserveRegularOutput(budget, '/second', 3, row => failures.push({ ...row })), /TOTAL_OUTPUT_BYTE_BOUND/);
  assert.equal(failures.length, 1); assert.equal(budget.firstFailure.file, '/first');
  assert.equal(budget.firstFailure.requested, 2); assert.equal(budget.bytes, LIMITS.output - 1);
  reserveRegularOutput(budget, '/small-final-receipt', 1);
  assert.equal(budget.bytes, LIMITS.output); assert.equal(budget.firstFailure.file, '/first');
  sampleReceipts.push(pin(json(join(root, 'output-bound-proof.private.json'), { budget, failures, largeDiskWritePerformed: false })));
});
test('new batch shards authenticate references without repeating or dropping immutable fact payloads', () => {
  const f = phaseFixture('fact-reference-contract', sample);
  extractBatch(f.base, f.manifest, f.verified, 0, t);
  const file = join(f.base, 'checkpoints/facts-00000.json'), saved = JSON.parse(fs.readFileSync(file));
  assert.equal(saved.data.schema, 'module-fact-references-v1');
  const shard = saved.data.index.shards[0], rows = JSON.parse(fs.readFileSync(shard.file));
  assert.ok(rows.every(row => row.data.receipt && row.data.factsSha256 && !row.data.pre && !row.data.post));
  for (const row of rows) assertPin(row.data.receipt);
  rows[0].data.receipt.sha256 = '0'.repeat(64); rows[0].sha256 = hash(JSON.stringify(rows[0].data));
  fs.writeFileSync(shard.file, JSON.stringify(rows));
  saved.data.index.shards[0] = { ...shard, ...pin(shard.file) };
  saved.inputs = saved.inputs.map(row => row.file === shard.file ? pin(shard.file) : row);
  fs.writeFileSync(file, JSON.stringify(saved));
  assert.throws(() => finishFacts(f.base, f.manifest, f.verified), /FACT_RECEIPT_DIFFERENCE/);
  assert.equal(fs.existsSync(join(f.base, 'static-export-result.private.json')), false);
  sampleReceipts.push(pin(json(join(f.base, 'proof.private.json'), {
    retainedModuleReceipts: rows.map(row => row.data.receipt.file), referenceSubstitutionRefused: true })));
});
test('real staged parser/maps match unchanged pairs and every ordered job is required before batch completion', async () => {
  const f = phaseFixture('large-stages', sample), observations = [], calls = [], phasePins = [];
  let sequence = 0, previous = null;
  function journal(phase, next) {
    previous = recordPhaseAttempt(f.base, f.manifest, phase, { sequence, previous }, { ok: true }, next);
    phasePins.push(previous); sequence++; return previous;
  }
  journal('verify', 'extract-00000');
  let active;
  const monitored = { ...t, babel: new Proxy(t.babel, { get(target, key) {
    if (key === 'parseSync') return (...args) => { calls.push({ side: active, file: args[1].filename }); return target.parseSync(...args); };
    return Reflect.get(target, key);
  } }) };
  for (let index = 0; index < sample.jobs.length; index++) {
    const pending = advanceBatch(f.base, f.manifest, f.verified, 0, monitored, { code: 1, map: 1 });
    assert.equal(pending.next, `large-${String(index).padStart(5, '0')}-pre`);
    journal('extract-00000', pending.next);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/facts-00000.json')), false);
    for (const side of ['pre', 'post', 'pre-map', 'post-map', 'pair']) {
      active = side;
      const before = calls.length;
      const result = runLargeStage(f.base, f.manifest, f.verified, index, side, monitored, event => {
        const image = h.support.parseStatus(fs.readFileSync('/proc/self/status', 'utf8'), fs.readFileSync('/proc/self/stat', 'utf8'),
          fs.readlinkSync('/proc/self/exe'), fs.readFileSync('/proc/self/cmdline', 'utf8'), process.pid);
        assert.ok(image.hwmKiB <= LIMITS.mainKiB); observations.push({ ...event, image });
      });
      journal(`large-${String(index).padStart(5, '0')}-${side}`, result.next);
      assert.equal(calls.length - before, side === 'pre' || side === 'post' ? 1 : 0);
      if (side === 'pair') {
        assert.equal(result.next, 'extract-00000');
        assert.deepEqual(result.facts, pairFacts(t, sample.jobs[index], sample.mapping, sample.outputs,
          providerMaps(prior.external), f.known));
      }
    }
  }
  assert.equal(advanceBatch(f.base, f.manifest, f.verified, 0, t).next, null);
  journal('extract-00000', 'resolve');
  assert.equal(phasePins.length, 14);
  assert.equal(new Set(phasePins.map(row => row.file)).size, 14);
  assert.equal(phasePins.filter(row => row.file.endsWith('-extract-00000.json')).length, 3);
  for (let i = 0; i < phasePins.length; i++) {
    const row = JSON.parse(fs.readFileSync(phasePins[i].file));
    assert.equal(row.sequence, i); assert.deepEqual(row.previous, i ? phasePins[i - 1] : null);
    assertPin(phasePins[i]);
  }
  assert.throws(() => phaseReceiptPlan(f.base, f.manifest, 'resolve', sequence + 1, previous), /PHASE_PREDECESSOR_BINDING/);
  assert.throws(() => phaseReceiptPlan(f.base, f.manifest, 'resolve', sequence, { ...previous, sha256: '0'.repeat(64) }),
    /INPUT_PIN_DRIFT/);
  assert.throws(() => recordPhaseAttempt(f.base, f.manifest, 'extract-00000',
    { sequence: sequence - 1, previous: phasePins.at(-2) }, { ok: true }, 'resolve'), /EEXIST/);
  const result = finishFacts(f.base, f.manifest, f.verified);
  assert.equal(result.staticProofComplete, true); assert.equal(result.compileAccepted, false);
  sampleReceipts.push(pin(json(join(f.base, 'stages-proof.private.json'), { observations, calls, phasePins, result: pin(join(f.base,
    'static-export-result.private.json')), freshImageMemoryBenefitMeasured: false })));
});
test('non-immediate missing corrupt foreign or stale ancestors refuse before any later phase output', async () => {
  const failures = [];
  for (const mode of ['missing', 'corrupt', 'foreign', 'stale']) {
    const f = phaseFixture('ancestor-' + mode, sample), chain = [];
    for (const [phase, next] of [['verify', 'extract-00000'], ['extract-00000', 'large-00000-pre'],
      ['large-00000-pre', 'large-00000-post']])
      chain.push(recordPhaseAttempt(f.base, f.manifest, phase, { sequence: chain.length, previous: chain.at(-1) ?? null },
        { ok: true }, next));
    let basisReads = 0;
    const counted = { get builderSha256() { basisReads++; return f.manifest.builderSha256; } };
    assert.equal(validatePhaseChain(f.base, counted, chain[2]).count, 3);
    assert.equal(basisReads, 1);
    const before = fs.readFileSync(chain[1].file); write(join(f.base, 'negative-originals/ancestor.json'), before);
    if (mode === 'missing') fs.unlinkSync(chain[1].file);
    else if (mode === 'corrupt') fs.writeFileSync(chain[1].file, '{');
    else {
      const row = JSON.parse(before);
      if (mode === 'foreign') row.binding.manifest = '0'.repeat(64); else row.sequence = 0;
      fs.writeFileSync(chain[1].file, JSON.stringify(row));
    }
    assertPin(chain[2]);
    let dispatched = false;
    await assert.rejects(() => executeAuditAttempt(f.base, f.manifest, 'large-00000-post',
      { sequence: 3, previous: chain[2] }, f.verified, t, { stage() { dispatched = true; throw Error('unreachable'); } }),
    /ENOENT|INPUT_PIN_DRIFT/);
    assert.equal(dispatched, false);
    assert.equal(fs.existsSync(join(f.base, 'phase-starts/start-000003-large-00000-post.json')), false);
    assert.equal(fs.existsSync(join(f.base, 'compile-result.private.json')), false);
    const history = inspectPhaseHistory(f.base, f.manifest);
    assert.equal(history.integrity, false); assert.equal(history.complete, false);
    json(join(f.base, 'final.private.json'), { fixtureCleanup: true });
    const final = completeFinalization(f.base, { allOwnedUnitsProcessesExited: true, compileAccepted: false,
      compileStatus: 'FAILED' }, { stable: true });
    assert.equal(final.phaseHistory.integrity, false); assert.equal(final.staticProofComplete, false);
    assertPin(chain[2]); failures.push({ mode, immediateReceipt: chain[2], history, final: pin(join(f.base, 'audit-final.private.json')) });
  }
  sampleReceipts.push(pin(json(join(root, 'ancestor-refusals.private.json'), failures)));
});
test('interrupted and failed terminal histories stay explicit and a failed phase cannot continue', async () => {
  for (const mode of ['interrupted', 'failed']) {
    const f = phaseFixture('history-' + mode, sample);
    const previous = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
      { ok: true }, 'extract-00000');
    let terminal;
    if (mode === 'interrupted') beginPhaseAttempt(f.base, f.manifest, 'extract-00000', { sequence: 1, previous });
    else terminal = recordPhaseAttempt(f.base, f.manifest, 'extract-00000', { sequence: 1, previous },
      { ok: false, failure: { code: 'FIXTURE_STAGE_FAILED', message: 'retained original failure' } });
    const history = inspectPhaseHistory(f.base, f.manifest);
    assert.equal(history.integrity, true); assert.equal(history.successfulTerminal, false);
    assert.equal(history.complete, mode === 'failed');
    assert.equal(history.reason, mode === 'failed' ? 'FAILED_TERMINAL' : 'INTERRUPTED_UNREPORTED_PHASE');
    if (terminal) {
      assert.throws(() => phaseReceiptPlan(f.base, f.manifest, 'resolve', 2, terminal), /PHASE_PREDECESSOR_BINDING/);
      assertPin(terminal);
      assert.equal(JSON.parse(fs.readFileSync(terminal.file)).failure.code, 'FIXTURE_STAGE_FAILED');
    }
    json(join(f.base, 'final.private.json'), { fixtureCleanup: true });
    const result = completeFinalization(f.base, { allOwnedUnitsProcessesExited: true, compileAccepted: false,
      compileStatus: 'FAILED' }, { stable: true });
    assert.equal(result.staticProofComplete, false);
    sampleReceipts.push(pin(json(join(f.base, 'history-proof.private.json'), { history, result })));
  }
});
test('exact serialized near-limit real binding facts are readable and oversized facts publish neither file nor progress', async () => {
  const results = [];
  for (const count of [2300, 2600]) {
    const code = 'export const ' + Array.from({ length: count }, (_, i) => `v${i}=${i}`).join(',') + ';';
    const data = await fixture('serialized-input-' + count, { 'entry.js': code });
    const f = phaseFixture('serialized-output-' + count, data), envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
    const facts = data.pairs[0], file = join(f.base, 'module-facts/00000.json');
    if (count === 2300) {
      storeModuleFact(f.base, f.manifest, f.verified, envelope, facts);
      const saved = readModuleFact(f.base, f.manifest, f.verified, envelope), raw = fs.readFileSync(file);
      assert.equal(raw.length, saved.pin.bytes); assert.ok(raw.length > LIMITS.facts * 0.85 && raw.length <= LIMITS.facts);
      assert.deepEqual(saved.facts, facts);
      assert.equal(saved.facts.pre.explicit.length, count);
      const row = JSON.parse(raw);
      assert.ok(Buffer.byteLength(JSON.stringify(row, null, 2) + '\n') > LIMITS.facts);
      assert.equal(serializeReceipt(row, LIMITS.facts), raw.toString());
      const stage = checkpoint(f.base, f.manifest, 'boundary-stage', { payload: facts }, [], LIMITS.facts);
      assert.deepEqual(readCheckpoint(f.base, f.manifest, 'boundary-stage', LIMITS.facts).data.payload, facts);
      results.push({ count, acceptedBytes: raw.length, receipt: saved.pin, stage });
    } else {
      assert.throws(() => storeModuleFact(f.base, f.manifest, f.verified, envelope, facts), /COMPACT_FACT_BYTE_BOUND/);
      assert.equal(extractionRoute(data.jobs[0]).large, false);
      assert.throws(() => advanceBatch(f.base, f.manifest, f.verified, 0, t), /COMPACT_FACT_BYTE_BOUND/);
      assert.throws(() => checkpoint(f.base, f.manifest, 'boundary-stage', { payload: facts }, [], LIMITS.facts),
        /CHECKPOINT_BYTE_BOUND/);
      assert.equal(fs.existsSync(file), false);
      assert.equal(fs.existsSync(join(f.base, 'checkpoints/boundary-stage.json')), false);
      assert.equal(fs.existsSync(join(f.base, 'fact-progress.private.jsonl')), false);
      results.push({ count, refusedBeforeFactOrProgress: true });
    }
  }
  sampleReceipts.push(pin(json(join(root, 'serialized-boundary-proof.private.json'), results)));
});
test('maintained dispatcher writes diagnostic84 success and refusal with no continuation and never full static acceptance', async () => {
  for (const mode of ['accepted', 'unsupported']) {
    const data = mode === 'accepted' ? sample :
      await fixture('dispatcher-unsupported-input', { 'entry.js': `export * from 'vue';` });
    const f = phaseFixture('dispatcher-' + mode, data, 'fixture', { diagnosticIndex: 84 });
    for (const side of ['pre', 'post', 'pre-map', 'post-map']) runLargeStage(f.base, f.manifest, f.verified, 0, side, t);
    const previous = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
      { ok: true }, 'large-00084-pair');
    let requested;
    const result = await executeAuditAttempt(f.base, f.manifest, 'large-00084-pair', { sequence: 1, previous },
      f.verified, t, { stage(output, manifest, verified, index, side, tools, observe) {
        requested = index;
        return runLargeStage(output, manifest, verified, 0, side, tools, observe);
      } });
    assert.equal(requested, 84); assert.equal(result.next, null);
    assert.equal(result.exitCode, mode === 'accepted' ? 0 : 1);
    const receipt = JSON.parse(fs.readFileSync(join(f.base, 'compile-result.private.json')));
    assert.equal(receipt.diagnostic, true); assert.equal(receipt.index, 84);
    assert.equal(receipt.staticProofComplete, false); assert.equal(receipt.compileAccepted, false);
    const history = inspectPhaseHistory(f.base, f.manifest);
    assert.equal(history.integrity, true); assert.equal(history.complete, true);
    assert.equal(history.successfulTerminal, mode === 'accepted'); assert.equal(history.diagnostic, true);
    json(join(f.base, 'static-export-result.private.json'), { staticProofComplete: true, fixtureStalePositiveControl: true });
    json(join(f.base, 'final.private.json'), { fixtureCleanup: true });
    const final = completeFinalization(f.base, { allOwnedUnitsProcessesExited: true, compileAccepted: false,
      compileStatus: 'STATIC_EXPORT_AUDIT_ONLY' }, { stable: true });
    assert.equal(final.staticProofComplete, false);
    sampleReceipts.push(pin(json(join(f.base, 'dispatcher-proof.private.json'),
      { tinyStageIndex: 0, requestedDiagnosticIndex: 84, result, history, final })));
  }
});
test('maintained dispatcher records failed stages and exhausted output without continuation or primary-error replacement', async () => {
  for (const mode of ['stage-failure', 'output-bound']) {
    const f = phaseFixture('dispatcher-failure-' + mode, sample, 'fixture', { diagnosticIndex: 84 });
    if (mode === 'output-bound')
      for (const side of ['pre', 'post', 'pre-map', 'post-map']) runLargeStage(f.base, f.manifest, f.verified, 0, side, t);
    const previous = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
      { ok: true }, 'large-00084-pair');
    if (mode === 'output-bound') write(join(f.base, 'output-usage.private.jsonl'),
      JSON.stringify({ file: 'fixture-virtual-existing-writes', bytes: LIMITS.output }) + '\n');
    let restore = () => {};
    let result;
    try {
      result = await executeAuditAttempt(f.base, f.manifest, 'large-00084-pair', { sequence: 1, previous },
        f.verified, t, { observe(event) {
          if (mode === 'output-bound' && event.event === 'start' && !event.stage) restore = setOutputBudget(f.base);
        }, stage(output, manifest, verified, index, side, tools, observe) {
          assert.equal(index, 84); return runLargeStage(output, manifest, verified, 0, side, tools, observe);
        } });
    } finally { restore(); }
    assert.equal(result.next, null); assert.equal(result.exitCode, 1); assert.equal(result.report.ok, false);
    assert.equal(result.report.failure.code, mode === 'output-bound' ? 'TOTAL_OUTPUT_BYTE_BOUND' : 'ENOENT');
    if (mode === 'output-bound') {
      const progress = fs.readFileSync(join(f.base, 'phase-progress.private.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
      assert.equal(progress.length, 1); assert.equal(progress[0].event, 'first-output-bound');
      assert.ok(progress[0].failure.file.endsWith('large-00000-pair.json'));
      assert.equal(result.receipt, null);
      assert.equal(inspectPhaseHistory(f.base, f.manifest).complete, false);
    } else {
      assertPin(result.receipt);
      assert.throws(() => phaseReceiptPlan(f.base, f.manifest, 'resolve', 2, result.receipt), /PHASE_PREDECESSOR_BINDING/);
      assert.equal(JSON.parse(fs.readFileSync(result.receipt.file)).failure.code, 'ENOENT');
    }
    sampleReceipts.push(pin(json(join(f.base, 'failure-proof.private.json'), result)));
  }
});
test('maintained extraction and resolution dispatchers finish a tiny authenticated full chain before static finalization', async () => {
  const f = phaseFixture('dispatcher-full-chain', sample);
  const origin = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
    { ok: true }, 'extract-00000');
  const extracted = await executeAuditAttempt(f.base, f.manifest, 'extract-00000', { sequence: 1, previous: origin },
    f.verified, t);
  assert.equal(extracted.next, 'resolve'); assert.equal(extracted.exitCode, 0);
  const resolved = await executeAuditAttempt(f.base, f.manifest, 'resolve', { sequence: 2, previous: extracted.receipt },
    f.verified, null);
  assert.equal(resolved.next, null); assert.equal(resolved.exitCode, 0);
  assert.equal(validatePhaseChain(f.base, f.manifest, resolved.receipt).count, 3);
  json(join(f.base, 'final.private.json'), { fixtureCleanup: true });
  const final = completeFinalization(f.base, { allOwnedUnitsProcessesExited: true, compileAccepted: false,
    compileStatus: 'STATIC_EXPORT_AUDIT_ONLY' }, { stable: true });
  assert.equal(final.phaseHistory.complete, true); assert.equal(final.staticProofComplete, true);
  assert.equal(final.compileAccepted, false);
  sampleReceipts.push(pin(json(join(f.base, 'full-chain-proof.private.json'), final)));
});
test('large-stage ordering duplicate basis payload and code substitutions fail without publishing a pair', async () => {
  const definitions = { 'entry.js': 'export const value=1;' }, failures = [];
  for (const mode of ['missing', 'duplicate', 'basis', 'payload', 'source', 'map']) {
    const data = await fixture('stage-input-' + mode, definitions), f = phaseFixture('stage-failure-' + mode, data);
    if (mode === 'missing') {
      assert.throws(() => runLargeStage(f.base, f.manifest, f.verified, 0, 'post', t), /ENOENT/);
    } else {
      runLargeStage(f.base, f.manifest, f.verified, 0, 'pre', t);
      if (mode === 'duplicate') assert.throws(() => runLargeStage(f.base, f.manifest, f.verified, 0, 'pre', t), /DUPLICATE_LARGE_STAGE/);
      if (mode === 'basis' || mode === 'payload') {
        const file = join(f.base, 'checkpoints/large-00000-pre.json'), row = JSON.parse(fs.readFileSync(file));
        if (mode === 'basis') row.data.context.jobSha256 = '0'.repeat(64); else row.data.payload.id = 'foreign';
        fs.writeFileSync(file, JSON.stringify(row));
        assert.throws(() => runLargeStage(f.base, f.manifest, f.verified, 0, 'post', t), /LARGE_STAGE_BINDING/);
      }
      if (mode === 'source') {
        fs.appendFileSync(data.jobs[0].code.file, '\n/* changed */');
        assert.throws(() => runLargeStage(f.base, f.manifest, f.verified, 0, 'post', t), /INPUT_PIN_DRIFT/);
      }
      if (mode === 'map') {
        fs.appendFileSync(data.jobs[0].after.map.file, '\n');
        assert.throws(() => runLargeStage(f.base, f.manifest, f.verified, 0, 'post', t), /INPUT_PIN_DRIFT/);
      }
    }
    assert.equal(fs.existsSync(join(f.base, 'module-facts/00000.json')), false); failures.push({ mode, pairPublished: false });
  }
  sampleReceipts.push(pin(json(join(root, 'large-stage-refusals.private.json'), failures)));
});
test('authenticated complete and partial legacy prefixes retain byte-exact facts and cannot promote unfinished batches', async () => {
  for (const prefix of [1, 2]) {
    const source = await reuseFixture('reuse-source-' + prefix, prefix), target = phaseFixture('reuse-target-' + prefix, sample);
    const original = inspectReuseSource(source.spec);
    const result = reuseVerifiedPrefix(target.base, target.manifest, target.verified, t, source.spec);
    assert.equal(result.count, prefix); assert.equal(result.completedSourceBatches, prefix === 2 ? 1 : 0);
    assert.equal(fs.existsSync(join(target.base, 'checkpoints/facts-00000.json')), false);
    for (let i = 0; i < prefix; i++) {
      const copy = JSON.parse(fs.readFileSync(join(target.base, 'module-facts', String(i).padStart(5, '0') + '.json')));
      assert.deepEqual(copy.facts, original.facts[i].facts);
      assert.equal(copy.provenance.originallyCompleteBatch, prefix === 2);
    }
    assert.equal(advanceBatch(target.base, target.manifest, target.verified, 0, t).next, null);
    assert.equal(finishFacts(target.base, target.manifest, target.verified).staticProofComplete, true);
    for (const [file, sha256] of Object.entries(source.spec.pins)) assert.equal(pin(join(source.base, file)).sha256, sha256);
    assert.throws(() => reuseVerifiedPrefix(target.base, target.manifest, target.verified, t, source.spec), /EEXIST/);
    sampleReceipts.push(pin(json(join(target.base, 'reuse-proof.private.json'), result)));
  }
});
test('reused unsupported facts and missing completed phase receipts retain refusal instead of becoming accepted', async () => {
  const data = await fixture('unsupported-reuse-data', { 'entry.js': `export * from 'vue';` });
  const source = await reuseFixture('unsupported-reuse-source', 1, data), target = phaseFixture('unsupported-reuse-target', data);
  const missing = structuredClone(source.spec); missing.batchReceipts = [];
  assert.throws(() => reuseVerifiedPrefix(target.base, target.manifest, target.verified, t, missing), /REUSE_PHASE_RECEIPT_MISSING/);
  assert.equal(fs.existsSync(join(target.base, 'module-facts')), false);
  reuseVerifiedPrefix(target.base, target.manifest, target.verified, t, source.spec);
  const row = JSON.parse(fs.readFileSync(join(target.base, 'module-facts/00000.json')));
  assert.equal(row.facts.accepted, false);
  assert.ok(row.facts.pre.findings.some(item => item.code === 'PROVIDER_STAR_NAMES_UNVERIFIED'));
  advanceBatch(target.base, target.manifest, target.verified, 0, t);
  const result = finishFacts(target.base, target.manifest, target.verified);
  assert.equal(result.staticProofComplete, false); assert.equal(result.compileAccepted, false);
  sampleReceipts.push(pin(json(join(target.base, 'unsupported-proof.private.json'), {
    originalFailurePreserved: row.facts, result: pin(join(target.base, 'static-export-result.private.json')) })));
});
test('reuse refuses missing or duplicate progress stale facts job substitutions and semantic drift before copying', async () => {
  for (const mode of ['missing', 'duplicate', 'stale', 'job']) {
    const source = await reuseFixture('bad-reuse-source-' + mode, 1), target = phaseFixture('bad-reuse-target-' + mode, sample);
    if (mode === 'missing') source.spec.pins['fact-progress.private.jsonl'] = '0'.repeat(64);
    if (mode === 'duplicate') {
      const file = join(source.base, 'fact-progress.private.jsonl'), row = JSON.parse(fs.readFileSync(file, 'utf8').trim());
      fs.appendFileSync(file, JSON.stringify(row) + '\n'); source.spec.pins['fact-progress.private.jsonl'] = pin(file).sha256;
    }
    if (mode === 'stale') {
      const file = join(source.base, 'module-facts/00000.json'), row = JSON.parse(fs.readFileSync(file));
      row.jobSha256 = '0'.repeat(64); fs.writeFileSync(file, JSON.stringify(row));
      const progressFile = join(source.base, 'fact-progress.private.jsonl');
      const progress = JSON.parse(fs.readFileSync(progressFile, 'utf8').trim()); progress.receipt = pin(file);
      fs.writeFileSync(progressFile, JSON.stringify(progress) + '\n');
      source.spec.pins['fact-progress.private.jsonl'] = pin(progressFile).sha256;
    }
    if (mode === 'job') {
      const shard = target.verified.jobIndex.shards[0], rows = JSON.parse(fs.readFileSync(shard.file));
      rows[0].data.edges = []; rows[0].sha256 = hash(JSON.stringify(rows[0].data));
      fs.writeFileSync(shard.file, JSON.stringify(rows));
      target.verified.jobIndex.shards[0] = { ...shard, ...pin(shard.file) };
    }
    assert.throws(() => reuseVerifiedPrefix(target.base, target.manifest, target.verified, t, source.spec),
      /INPUT_PIN_DRIFT|REUSE_PREFIX_COUNT|REUSE_FACT_BINDING|REUSE_JOB_SUBSTITUTION/);
    assert.equal(fs.existsSync(join(target.base, 'module-facts')), false);
  }
  const old = await legacyProgram(), ast = t.babel.parseSync(fs.readFileSync(old.file, 'utf8'), { sourceType: 'module' });
  const definition = ast.program.body.find(node => node.declaration?.id?.name === 'extractFacts').declaration;
  definition.body.body.unshift(t.babel.types.expressionStatement(t.babel.types.stringLiteral('semantic drift')));
  const changed = write(join(root, 'semantic-drift.mjs'), t.babel.transformFromAstSync(ast, undefined,
    { configFile: false, babelrc: false }).code);
  assert.throws(() => proveSemanticContract(t, changed), /EXTRACTOR_SEMANTIC_DRIFT/);
  sampleReceipts.push(pin(json(join(root, 'reuse-refusals.private.json'), {
    modes: ['missing', 'duplicate', 'stale', 'job', 'semantic'], beforeModuleOutput: true })));
});
test('maintained compact batch/final result path binds complete facts and remains static-only with false compile acceptance', () => {
  const base = join(root, 'phases'); fs.mkdirSync(base);
  const manifest = { builderSha256: 'fixture' }; json(join(base, 'build-inputs.private.json'), manifest);
  const jobIndex = writeIndex(base, 'jobs', sample.jobs);
  const mappingIndex = writeIndex(base, 'mappings', [...sample.mapping].map(([id, target]) => ({ id, target })));
  const lateSource = sample.jobs.at(-1), pins = [...sample.known.values()].filter(row => row.file !== lateSource.original.file);
  pins.push(sample.known.get(lateSource.original.file));
  const ledgerFile = write(join(base, 'verified-inputs.private.jsonl'), pins.map(row => JSON.stringify(row)).join('\n') + '\n');
  const ledger = { pin: pin(ledgerFile), records: sample.known.size };
  const pinPartitions = writePinPartitions(base, pins, ledger, 2);
  const verified = { schema: VERIFIED_SCHEMA, jobIndex, mappingIndex, pinPartitions, providers: prior.external,
    entry: sample.entry, expectedNames: sample.expected, ledger };
  checkpoint(base, manifest, 'verified', verified, [ledger.pin, ...pinPartitions.groups.map(row => row.header)]);
  assert.deepEqual(readCheckpoint(base, manifest, 'verified').data, verified);
  const known = readVerifiedPins(base, verified);
  assert.ok(pinPartitions.groups.length >= 3);
  assert.equal([...known.keys()].at(-1), lateSource.original.file);
  const guardManifest = { output: base, files: [], sources: [], node: prior.node, guard: prior.guard };
  assert.throws(() => auditReadInspector(guardManifest, pins.slice(0, -1))(lateSource.original.file), /UNSEALED_AUDIT_READ/);
  auditReadInspector(guardManifest, [...known.values()])(lateSource.original.file);
  assert.throws(() => auditReadInspector(guardManifest, [...known.values(),
    { ...lateSource.original, sha256: '0'.repeat(64) }]), /AUDIT_GUARD_PIN_CONFLICT/);
  assert.throws(() => verifyMap(t, lateSource.code, lateSource.map, new Map(pins.slice(0, -1).map(row => [row.file, row]))),
    /UNSEALED_MAP_ORIGIN/);
  assert.equal(verifyMap(t, lateSource.code, lateSource.map, known).sources[0].file, lateSource.original.file);
  const incomplete = structuredClone(verified); incomplete.pinPartitions.groups.pop();
  assert.throws(() => extractBatch(base, manifest, incomplete, 0, t), /PIN_PARTITION_COMPLETENESS/);
  assert.equal(fs.existsSync(join(base, 'module-facts')), false);
  for (let batch = 0; batch < jobIndex.shards.length; batch++) extractBatch(base, manifest, verified, batch, t);
  assert.equal(fs.readdirSync(join(base, 'module-facts')).length, sample.jobs.length);
  assert.throws(() => finishFacts(base, manifest, incomplete), /PIN_PARTITION_COMPLETENESS/);
  assert.throws(() => finalizeAuditInputs(base, incomplete), /PIN_PARTITION_COMPLETENESS/);
  const result = finishFacts(base, manifest, verified);
  assert.equal(result.staticProofComplete, true);
  assert.equal(result.compileAccepted, false); assert.equal(result.status, 'STATIC_EXPORT_AUDIT_ONLY');
  assert.equal(result.providerAcceptance, false);
  assert.equal(rehashLedger(base, verified.ledger).records, sample.known.size);
  assert.equal(result.originPins.records, sample.known.size);
  assert.equal(result.originPins.groups.length, pinPartitions.groups.length);
  const final = finalizeAuditInputs(base, verified);
  assert.equal(final.stability.records, sample.known.size); assert.equal(final.stability.verifiedSetComplete, true);
  assert.equal(final.originPins.recordsSha256, ledger.pin.sha256);
  json(join(base, 'final.private.json'), { compileAccepted: false, allOwnedUnitsProcessesExited: true });
  const cleanup = completeFinalization(base, { compileAccepted: false, allOwnedUnitsProcessesExited: true,
    compileStatus: 'STATIC_EXPORT_AUDIT_ONLY' }, final.stability, final.originPins);
  assert.equal(cleanup.originPins.groups.length, pinPartitions.groups.length);
  sampleReceipts.push(pin(json(join(base, 'partition-pipeline.private.json'), { verified, originPins: result.originPins,
    laterSource: lateSource.original, final, guardAndMapRequireLaterPartition: true })));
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
