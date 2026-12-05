import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module,{createRequire,syncBuiltinESMExports} from 'node:module';
import childProcess from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import vm from 'node:vm';
import * as currentAuditor from '../audit-vue3-materialized-exports.mjs';
import { BASIS, FROZEN, LIMITS, assertPin, pin, helpers, freshRoot, toolset, extractFacts, resolveFacts,
  compareResolutions, pairFacts, verifyMap, writeIndex, readIndex, readBatch, checkpoint, readCheckpoint,
  extractBatch, finishFacts, rehashLedger, controllerArguments, violationEvidence,
  completeFinalization, verifyStyleContract, VERIFIED_SCHEMA, planPinPartitions, writePinPartitions,
  readVerifiedPins, auditReadInspector, installAuditGuards, finalizeAuditInputs, advanceBatch, runLargeStage, LARGE_ROUTE,
  extractionRoute, semanticRevision, proveSemanticContract, inspectReuseSource, reuseVerifiedPrefix, REUSE_R2, recordToolSet,
  reserveRegularOutput, phaseReceiptPlan, recordPhaseAttempt, validatePhaseChain, inspectPhaseHistory,
  beginPhaseAttempt, executeAuditAttempt, serializeReceipt, storeModuleFact, readModuleFact, setOutputBudget,
  AST_FORENSIC, writeStructuralTrace, compareStructuralTraces, extractSide, runAstForensicStage, authenticateForensicBasis,
  AST_REFINEMENT, structuralSnapshot, chooseStructuralRefinement, runStructuralRefinement, refinementRetainedBytes,
  CANONICAL_PAGES, canonicalWork, normalizedForensicAst, initialCanonicalCursor, emitCanonicalPage,
  canonicalRetainedBytes, assembleCanonicalPages, runPagedCanonicalStage,
  IF_BLOCK_RULE, IF_LABEL_RULE, ifBlockRuleBinding, ifBlockComparisonDigest, extractComparisonSide,
  validateIfComparison, pairComparisonFacts, normalizePhaseAttempt, phaseArguments, parseAuditArguments,
  phaseAttemptFromArguments, COMPARISON_VIEW_REFERENCE, comparisonViewBinding, createComparisonView,
  initialComparisonCursor, emitComparisonPage, authenticateComparisonViewBasis, runComparisonViewStage,
  ORDERED_AND_RULE, orderedAndRuleBinding, extractOrderedAndSide, validateOrderedAndProof,
  compareOrderedAndPair, runOrderedAndStage, validateOrderedAndOptions,
  orderedReferenceProtocolBinding, prepareOrderedReference, runPreparedOrderedStage, validateOrderedReferenceOptions,
  V3_STREAM_REFERENCE, v3StreamBinding, authenticateV3StreamBasis, prepareV3Tokens,
  reconstructV3Stream, overlayV3Buffers, mapV3Offset, runV3StreamStage, validateV3StreamOptions,
  V3_STREAM_PHASES, validateV3StreamPhase, ORDINARY_AND_RULE, ordinaryAndBinding, ordinaryAndDigest,
  validateOrdinaryProof, extractOrdinarySide, compareOrdinaryPair, authenticateOrdinaryReference,
  prepareOrdinaryReference, ordinaryStage, readOrdinaryFact, storeOrdinaryFact, executeOrdinaryAttempt,
  ordinaryInputStability, ordinaryGuardInputs, parseOrdinaryArguments, validateOrdinaryOptions,
  finalizeOrdinary, CONTINUATION_REFERENCE, continuationBinding, planContinuation, continuationSeal,
  continuationAdmission, continuationExpectedReference, continuationPreparationReference, continuationReadFact, continuationResolve, executeContinuationAttempt,
  continuationRehash, finalizeContinuation, validateContinuationOptions, parseContinuationArguments,
  validateContinuationRuntime, continuationReconstruct, continuationResume, prepareContinuation,
  CONTINUATION_PREDECESSOR, continuationPredecessorClosure, loadContinuationPredecessor,
  CONTINUATION_IF94, continuationIf94Binding
} from '../audit-vue3-materialized-exports.mjs';

assert.ok(process.execArgv.includes('--test-isolation=none'), 'ONE_PROCESS_REQUIRED');
assert.ok(process.execArgv.includes('--max-old-space-size=192'), 'LIGHT_HEAP192_REQUIRED');
const workspace = resolve(import.meta.dirname, '../..'), originalResolve = Module._resolveFilename;
const globals = Object.getOwnPropertyNames(globalThis), childFile = `/proc/self/task/${process.pid}/children`;
const originalFileHooks = Object.fromEntries(['readFileSync', 'openSync', 'readSync', 'writeFileSync', 'fstatSync']
  .map(key => [key, fs[key]]));
const originalChildHooks = Object.fromEntries(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']
  .map(key => [key, childProcess[key]]));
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
let archivedV5MetadataReader;
async function archivedV5Metadata() {
  const expected = assertPin({ file: join(CONTINUATION_PREDECESSOR.root, 'executor.private.mjs'),
    sha256: CONTINUATION_PREDECESSOR.pins['executor.private.mjs'] });
  archivedV5MetadataReader ??= await import(pathToFileURL(expected.file).href + '?metadata-only-v5');
  return archivedV5MetadataReader;
}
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
function comparisonFixture(name, data, extra = {}) {
  const f = phaseFixture(name, data, 'fixture', { comparisonRule: ifBlockRuleBinding(), ...extra });
  const verify = recordPhaseAttempt(f.base, f.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'reuse');
  const previous = recordPhaseAttempt(f.base, f.manifest, 'reuse',
    { sequence: 1, previous: verify }, { ok: true, exitCode: 0 }, 'large-00000-pre');
  return { ...f, previous };
}
async function comparisonStages(f) {
  let previous = f.previous, sequence = 2; const stages = [];
  for (const side of ['pre', 'post', 'pre-map', 'post-map', 'pair']) {
    const result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-' + side,
      { sequence: sequence++, previous }, f.verified, t);
    assert.equal(result.exitCode, 0, result.report.failure?.message);
    previous = result.receipt; stages.push(result);
  }
  return { stages, previous, sequence };
}
async function comparisonReuse(name, source, data, rule = ifBlockRuleBinding()) {
  const f = phaseFixture(name, data, 'fixture', { comparisonRule: rule,
    reuseAudit: source.spec.root, diagnosticIndex: 0 });
  const verify = recordPhaseAttempt(f.base, f.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'reuse');
  const reused = await executeAuditAttempt(f.base, f.manifest, 'reuse', { sequence: 1, previous: verify },
    f.verified, t, { reuseStage: (...args) => reuseVerifiedPrefix(...args, source.spec) });
  assert.equal(reused.exitCode, 0, reused.report.failure?.message);
  const saved = [];
  const stopped = await executeAuditAttempt(f.base, f.manifest, 'large-00000-pre',
    { sequence: 2, previous: reused.receipt }, f.verified, t, { stage() {
      for (const envelope of readBatch(f.base, f.verified.jobIndex, 0).slice(0, source.spec.count))
        saved.push(readModuleFact(f.base, f.manifest, f.verified, envelope));
      throw Object.assign(new Error('tiny reuse fixture stops before any new parser'), { code: 'FIXTURE_REUSE_STOP' });
    } });
  assert.equal(stopped.report.failure.code, 'FIXTURE_REUSE_STOP');
  assert.equal(inspectPhaseHistory(f.base, f.manifest).reason, 'FAILED_TERMINAL');
  return { ...f, reused, stopped, saved };
}
async function tools() {
  if (!t) { h = await helpers(); t = toolset(prior); }
  return t;
}
async function forensicFixture(name, beforeCode, afterCode = beforeCode) {
  await tools();
  const base = join(root, name), source = join(base, 'source.js'), destination = join(base, 'materialized.js');
  write(source, beforeCode);
  const inputMap = { version: 3, sources: [source], sourcesContent: [beforeCode], names: [], mappings: 'AAAA' };
  const converted = await h.linked.rewriteResolved(t.babel, afterCode, source, destination, [],
    new Map([[source, destination]]), prior.external, inputMap);
  write(destination, converted.code); json(destination + '.map', converted.map);
  const mapping = new Map([[source, destination]]), outputs = new Map([[destination, source]]);
  const job = { id: source, kind: 'module', original: pin(source), code: pin(source), map: null, edges: [],
    after: { output: pin(destination), map: pin(destination + '.map') } };
  const known = new Map([[source, pin(source)], [destination, pin(destination)]]);
  return { base, jobs: [job], mapping, outputs, known, entry: source, expected: ['value'] };
}
function traceFixture(base, side, job, data) {
  let ast;
  const babel = { ...t.babel, parseSync(...args) { ast = t.babel.parseSync(...args); return ast; } };
  const facts = extractSide({ ...t, babel }, job, side, data.mapping, data.outputs, providerMaps(prior.external));
  return { facts, trace: writeStructuralTrace(base, side, ast, facts.astHash) };
}
function captureFixtureAst(data, side) {
  let ast;
  const babel = { ...t.babel, parseSync(...args) { ast = t.babel.parseSync(...args); return ast; } };
  const facts = extractSide({ ...t, babel }, data.jobs[0], side, data.mapping, data.outputs, providerMaps(prior.external));
  return { ast, facts };
}
const strictIfSource = `function exercise(outer,inner){
  if(mark("outer-test",outer))
    if(mark("inner-test",inner))return mark("then",10);
    else{var saved=mark("inner-else",20);return saved}
  else return mark("outer-else",30)
}`;
function strictObservation(code, outer, inner, throwAt = null) {
  const trace = [];
  const globals = { outer, inner, mark(label, value) {
    trace.push(label); if (label === throwAt) throw new Error('fixture:' + label); return value;
  } };
  try { return { value: vm.runInNewContext('"use strict";\n' + code + '\nexercise(outer,inner)', globals,
    { timeout: 1000 }), trace, thrown: null }; }
  catch (error) { return { value: null, trace, thrown: error.message }; }
}
test('strict consequent comparison keeps raw mismatch and one parse while actual frozen rewrite and VM observations agree', async () => {
  const data = await forensicFixture('if-rule-positive', strictIfSource);
  const job = data.jobs[0], raw = pairFacts(t, job, data.mapping, data.outputs, providerMaps(prior.external), data.known);
  assert.equal(raw.accepted, false); assert.equal(raw.post.findings[0].code, 'NON_SPECIFIER_AST_DIFFERENCE');
  let parses = 0;
  const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
  const candidate = pairComparisonFacts(counted, job, data.mapping, data.outputs, providerMaps(prior.external), data.known);
  assert.equal(parses, 2); assert.equal(candidate.accepted, true);
  assert.equal(candidate.rawControl.accepted, false);
  assert.equal(candidate.rawControl.postFindings[0].code, 'NON_SPECIFIER_AST_DIFFERENCE');
  assert.equal(candidate.pre.astHash, raw.pre.astHash); assert.equal(candidate.post.astHash, raw.post.astHash);
  assert.equal(candidate.pre.ifComparisonExecution.parseCalls, 1);
  assert.equal(candidate.post.ifComparisonExecution.parseCalls, 1);
  assert.equal(candidate.post.ifComparisonExecution.rawTraversalCalls, 2);
  assert.equal(candidate.pre.ifComparison.wrapperCount, 0); assert.equal(candidate.post.ifComparison.wrapperCount, 1);
  const wrapper = candidate.post.ifComparison.wrappers[0];
  assert.equal(wrapper.checks.ownedBlockScope, true); assert.deepEqual(wrapper.checks.ownBindings, []);
  assert.equal(wrapper.checks.strictPath, true); assert.equal(wrapper.actualPath.at(-1), 'consequent');
  validateIfComparison(candidate.pre); validateIfComparison(candidate.post);
  const generated = fs.readFileSync(job.after.output.file, 'utf8'), observations = [];
  for (const outer of [false, true]) for (const inner of [false, true])
    for (const throwAt of [null, 'outer-test', 'inner-test', 'then', 'inner-else', 'outer-else']) {
      const before = strictObservation(strictIfSource, outer, inner, throwAt);
      const after = strictObservation(generated, outer, inner, throwAt);
      assert.deepEqual(after, before); observations.push({ outer, inner, throwAt, before, after });
    }
  const serialized = JSON.stringify(candidate);
  assert(!serialized.includes('"parentPath":')); assert(!serialized.includes('"scope":'));
  sampleReceipts.push(pin(json(join(data.base, 'comparison-proof.private.json'), { raw, candidate, observations,
    programBytesUnchanged: { before: pin(job.code.file), after: pin(job.after.output.file) } })));
});
test('bounded actual r3 spans prove the first added block contains the same complete IfStatement', async () => {
  await tools();
  const proofPin = assertPin({ file: join(workspace,
    '.artifacts/l02-materialized-export-audit-20261203-job84-ast-r3/checkpoints/page-proof.json'),
  sha256: '5f921300633c73178ab8297c655bf1937653df8025aa477f31ddbd1084868b7c' });
  const proof = JSON.parse(fs.readFileSync(proofPin.file, 'utf8')).data.proof;
  function selected(event) {
    const start = event.location.start.index, end = event.location.end.index;
    assert(end <= 8192 && end - start <= 512 && start >= 0);
    assertPin(event.source.pin, LIMITS.perCode);
    const buffer = Buffer.alloc(32768), fd = fs.openSync(event.source.pin.file, 'r');
    let n; try { n = fs.readSync(fd, buffer, 0, buffer.length, 0); } finally { fs.closeSync(fd); }
    const text = buffer.subarray(0, n).toString('utf8').slice(start, end);
    assert.equal(text.length, end - start);
    return { text, start, end, sha256: hash(text), pin: event.source.pin };
  }
  const before = selected(proof.before), after = selected(proof.after);
  const beforeAst = t.babel.parseSync(before.text, { configFile: false, babelrc: false, sourceType: 'module' });
  const afterAst = t.babel.parseSync(after.text, { configFile: false, babelrc: false, sourceType: 'module' });
  assert.equal(beforeAst.program.body[0].type, 'IfStatement');
  const block = afterAst.program.body[0]; assert.equal(block.type, 'BlockStatement');
  assert.equal(block.body.length, 1); assert.equal(block.body[0].type, 'IfStatement');
  assert.equal(block.directives.length, 0);
  function subtree(code, ast, path) {
    const facts = extractFacts(t.babel, code, 'bounded-statement', 'bounded-statement.js', () => null);
    let selector = { path: [], range: null }, digest = facts.astHash;
    let snapshot = structuralSnapshot(ast, selector, digest);
    for (const key of path) {
      digest = snapshot.children.find(row => row.field === key).sha256;
      selector = { path: [...selector.path, key], range: null };
      snapshot = structuralSnapshot(ast, selector, digest, snapshot.wholeWork);
    }
    return snapshot.sha256;
  }
  const oldChild = subtree(before.text, beforeAst, ['body', 0]);
  const newChild = subtree(after.text, afterAst, ['body', 0, 'body', 0]);
  assert.equal(oldChild, newChild);
  const wrappedBefore = 'function exercise(e,r,n){if(outer)' + before.text + 'else fallback()}';
  const wrappedAfter = 'function exercise(e,r,n){if(outer)' + after.text + 'else fallback()}';
  const data = await forensicFixture('if-rule-actual-bounded-spans', wrappedBefore, wrappedAfter);
  const comparison = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known);
  assert.equal(comparison.accepted, true); assert.equal(comparison.rawControl.accepted, false);
  assert.equal(comparison.post.ifComparison.wrapperCount, 1);
  sampleReceipts.push(pin(json(join(data.base, 'actual-first-block-proof.private.json'), {
    proof: proofPin, before, after, identicalIfSubtreeSha256: oldChild, comparison,
    actualLargeModuleGrammarDigestComputed: false, completeLargeDifferenceSetClaimed: false,
  })));
});
test('whole-tree candidate retains condition branch literal operator return throw order and default/copy distinctions', async () => {
  const variants = [
    strictIfSource.replace('outer-test",outer', 'outer-test",!outer'),
    strictIfSource.replace('inner-test",inner', 'inner-test",!inner'),
    strictIfSource.replace('"then",10', '"changed",10'),
    strictIfSource.replace('"inner-else",20', '"inner-else",21'),
    strictIfSource.replace('return mark("then",10)', 'throw mark("then",10)'),
    strictIfSource.replace('return mark("then",10)', 'return (mark("extra",0),mark("then",10))'),
    strictIfSource.replace('"then",10', '"then",10+1'),
    'function exercise(outer,inner){if(mark("outer-test",outer)){if(mark("inner-test",inner))return mark("then",10)}else return mark("outer-else",30)}',
  ];
  const results = [];
  for (const [index, changed] of variants.entries()) {
    const data = await forensicFixture('if-rule-changed-' + index, strictIfSource, changed);
    const pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known);
    assert.equal(pair.accepted, false); assert.notEqual(pair.pre.ifComparison.digest, pair.post.ifComparison.digest);
    assert.equal(pair.rawControl.accepted, false); results.push(pair);
  }
  const before = 'let live=1;export {live as value};export default live;export const copied=live;';
  for (const [index, changed] of [
    'let live=1;export {live as value,live as default};export const copied=live;',
    'let live=1;export {live as value,live as copied};export default live;',
    'let changed=1;export {changed as value};export default changed;export const copied=changed;',
  ].entries()) {
    const data = await forensicFixture('if-rule-bindings-' + index, before, changed);
    const pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known);
    assert.equal(pair.accepted, false);
    assert.equal(pair.pre.explicit.length, pair.post.explicit.length); results.push(pair);
  }
  const identities = await fixture('if-rule-namespace', {
    'entry.js': 'export * as ns from "./leaf.js"; export {value as alias} from "./leaf.js";',
    'leaf.js': 'export let value=1;export function update(){value++;}',
  });
  for (const job of identities.jobs) assert.equal(pairComparisonFacts(t, job, identities.mapping, identities.outputs,
    providerMaps(prior.external), identities.known).accepted, true);
  for (const [index, [beforeCode, afterCode]] of [
    ['"use strict";' + strictIfSource, '"changed directive";' + strictIfSource],
    [strictIfSource + ';const re=/left/g;', strictIfSource + ';const re=/right/g;'],
    [strictIfSource + ';label: while(false){break label}', strictIfSource + ';other: while(false){break other}'],
  ].entries()) {
    const data = await forensicFixture('if-rule-extra-negative-' + index, beforeCode, afterCode);
    const pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known);
    assert.equal(pair.accepted, false); assert.notEqual(pair.pre.ifComparison.digest, pair.post.ifComparison.digest);
    results.push(pair);
  }
  sampleReceipts.push(pin(json(join(root, 'if-rule-semantic-refusals.private.json'), results)));
});
test('strict scope eligibility refuses eval, scripts, AnnexB, labels and declaration/directive/multiple boundaries', async () => {
  await tools(); const observations = [];
  for (const [index, code] of [
    'function value(o,i){if(o){let local=1;if(i)use(local);else other()}else fallback()}',
    'function value(o,i){if(o){class Local{};if(i)use(Local);else other()}else fallback()}',
    'function value(o,i){if(o){function local(){};if(i)use(local);else other()}else fallback()}',
    'function value(o,i){if(o){"use strict";if(i)use();else other()}else fallback()}',
    'function value(o,i){if(o){effect();if(i)use();else other()}else fallback()}',
    'function value(o,i){done:if(o){if(i)break done;else other()}else fallback()}',
    'function value(o,i){label:{if(i)use();else other()}}',
    'function value(o,i){if(o){if(i){let inner=1;use(inner)}else other()}else fallback()}',
    'function value(o,i){if(o){if(i){function inner(){};use(inner)}else other()}else fallback()}',
    'function value(o,i){if(o)fallback();else{if(i)use();else other()}}',
  ].entries()) {
    const data = await forensicFixture('if-rule-boundary-' + index, code);
    const pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known);
    assert.equal(pair.pre.ifComparison.wrapperCount, 0);
    assert.equal(pair.post.ifComparison.wrapperCount, 0);
    assert(pair.post.ifComparison.observations.some(row => row.reasons.length)); observations.push(pair);
  }
  for (const [index, code] of [
    'function value(o,i){if(o)if(i)eval("value");else other();else fallback()}',
    'const dynamic=eval;function value(o,i){if(o)if(i)dynamic("value");else other();else fallback()}',
  ].entries()) {
    const data = await forensicFixture('if-rule-eval-' + index, code);
    const pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known);
    assert.equal(pair.accepted, false); assert.equal(pair.pre.ifComparison.applicable, false);
    assert.equal(pair.post.ifComparison.digest, null);
    assert(pair.post.ifComparison.refusals.some(row => row.code === 'UNSHADOWED_EVAL_REFERENCE')); observations.push(pair);
  }
  for (const code of ['if(o){if(i)use();else other()}', 'with(obj){if(o){if(i)use();else other()}}',
    'if(o)function annex(){}']) {
    const ast = t.babel.parseSync(code, { configFile: false, babelrc: false, sourceType: 'script' });
    const result = ifBlockComparisonDigest(t.babel, ast, null, 'sloppy.fixture.js');
    assert.equal(result.applicable, false); assert.equal(result.digest, null); assert.equal(result.wrapperCount, 0);
    observations.push(result);
  }
  const directiveAst = t.babel.parseSync('if(o){if(i)use();else other()}', { configFile: false, babelrc: false, sourceType: 'module' });
  directiveAst.program.body[0].consequent.directives = [t.babel.types.directive(t.babel.types.directiveLiteral('use strict'))];
  const directed = ifBlockComparisonDigest(t.babel, directiveAst, null, 'directives.fixture.js');
  assert.equal(directed.wrapperCount, 0);
  assert(directed.observations.some(row => row.reasons.includes('BLOCK_DIRECTIVES')));
  const extraAst = t.babel.parseSync('if(o){if(i)use();else other()}', { configFile: false, babelrc: false, sourceType: 'module' });
  extraAst.program.body[0].consequent.unprovedSemanticField = 'retained';
  const extra = ifBlockComparisonDigest(t.babel, extraAst, null, 'extra.fixture.js');
  assert.equal(extra.wrapperCount, 0); assert(extra.observations.some(row => row.reasons.includes('EXTRA_BLOCK_FIELDS')));
  assert.throws(() => t.babel.parseSync('function exercise(outer,inner,eval){if(outer)if(inner)eval();else other();else fallback()}',
    { configFile: false, babelrc: false, sourceType: 'module' }), /strict mode|Binding 'eval'/);
  sampleReceipts.push(pin(json(join(root, 'if-rule-boundaries.private.json'), {
    observations, directed, extra, strictEvalBindingRejectedByParser: true })));
});
test('candidate rule proof and staged producer seals refuse eligibility digest rule and path substitutions before output', async () => {
  const data = await forensicFixture('if-rule-seals', strictIfSource);
  const pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known);
  function changed(change, reseal = false) {
    const fact = structuredClone(pair.post); change(fact.ifComparison);
    if (reseal) {
      const { proofSha256, ...payload } = fact.ifComparison;
      fact.ifComparison.proofSha256 = hash(JSON.stringify(payload));
    }
    return fact;
  }
  assert.throws(() => validateIfComparison(changed(p => { p.rule.version = 'foreign-rule'; })), /IF_COMPARISON_BINDING/);
  assert.throws(() => validateIfComparison(changed(p => { p.digest = '0'.repeat(64); })), /IF_COMPARISON_PROOF_HASH/);
  assert.throws(() => validateIfComparison(changed(p => { p.wrappers[0].checks.ownBindingsMeasured = false; }, true)),
    /IF_COMPARISON_ELIGIBILITY/);
  assert.throws(() => validateIfComparison(changed(p => { p.wrappers[0].comparisonPath = ['foreign']; }, true)),
    /IF_COMPARISON_LOGICAL_PATH/);
  assert.throws(() => validateIfComparison(changed(p => { p.wrapperCount = 0; }, true)), /IF_COMPARISON_BOUND/);
  assert.throws(() => validateIfComparison(changed(p => { p.metrics.work = IF_BLOCK_RULE.work + 1; }, true)),
    /IF_COMPARISON_BOUND/);
  function setup(name) {
    const fixture = phaseFixture(name, data, 'fixture', { comparisonRule: ifBlockRuleBinding(), diagnosticIndex: 0 });
    const verify = recordPhaseAttempt(fixture.base, fixture.manifest, 'verify',
      { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'reuse');
    const reuse = recordPhaseAttempt(fixture.base, fixture.manifest, 'reuse',
      { sequence: 1, previous: verify }, { ok: true, exitCode: 0 }, 'large-00000-pre');
    return { ...fixture, previous: reuse };
  }
  const staged = setup('if-rule-staged');
  let previous = staged.previous, sequence = 2;
  const stages = [];
  for (const side of ['pre', 'post', 'pre-map', 'post-map', 'pair']) {
    const result = await executeAuditAttempt(staged.base, staged.manifest, 'large-00000-' + side,
      { sequence: sequence++, previous }, staged.verified, t);
    assert.equal(result.exitCode, 0, result.report.failure?.message); previous = result.receipt; stages.push(result);
  }
  const envelope = readBatch(staged.base, staged.verified.jobIndex, 0)[0];
  const saved = readModuleFact(staged.base, staged.manifest, staged.verified, envelope);
  assert.equal(saved.facts.accepted, true); assert.equal(saved.facts.rawControl.accepted, false);
  assert.deepEqual(saved.facts.pre.ifComparison.rule, staged.manifest.comparisonRule);
  assert.deepEqual(JSON.parse(fs.readFileSync(saved.pin.file)).context.comparisonRule, ifBlockRuleBinding());
  const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false, compileStatus: 'STATIC_EXPORT_AUDIT_ONLY' };
  json(join(staged.base, 'final.private.json'), cleanup);
  const final = completeFinalization(staged.base, cleanup, rehashLedger(staged.base));
  assert.equal(final.staticProofComplete, false); assert.equal(final.compileAccepted, false);
  assert.equal(final.phaseHistory.diagnostic, true); assert.equal(final.phaseHistory.successfulTerminal, true);
  const originalModuleBytes = fs.readFileSync(saved.pin.file);
  const originalModulePin = pin(write(join(staged.base, 'preserved-original-module.private.json'), originalModuleBytes));
  const resealedModule = JSON.parse(originalModuleBytes);
  for (const side of ['pre', 'post']) {
    const evidence = resealedModule.facts[side].ifComparison;
    evidence.digest = '1'.repeat(64);
    const { proofSha256, ...rest } = evidence; evidence.proofSha256 = hash(JSON.stringify(rest));
    resealedModule.facts.comparisonDecision[side + 'Digest'] = evidence.digest;
  }
  resealedModule.factsSha256 = hash(JSON.stringify(resealedModule.facts));
  const substitutedModuleBytes = JSON.stringify(resealedModule) + '\n';
  const substitutedModule = pin(write(join(staged.base, 'substituted-module.private.json'), substitutedModuleBytes));
  fs.writeFileSync(saved.pin.file, substitutedModuleBytes);
  assert.throws(() => readModuleFact(staged.base, staged.manifest, staged.verified, envelope),
    /IF_COMPARISON_PAIRED_FACT_SUBSTITUTION/);
  fs.writeFileSync(saved.pin.file, originalModuleBytes);
  const tampered = setup('if-rule-resealed-side-control');
  const pre = await executeAuditAttempt(tampered.base, tampered.manifest, 'large-00000-pre',
    { sequence: 2, previous: tampered.previous }, tampered.verified, t);
  assert.equal(pre.exitCode, 0);
  const preFile = join(tampered.base, 'checkpoints/large-00000-pre.json');
  const original = fs.readFileSync(preFile);
  write(join(tampered.base, 'preserved-original-pre.private.json'), original);
  const row = JSON.parse(original), proof = row.data.payload.ifComparison;
  proof.digest = '0'.repeat(64);
  const { proofSha256, ...payload } = proof; proof.proofSha256 = hash(JSON.stringify(payload));
  row.data.payloadSha256 = hash(JSON.stringify(row.data.payload));
  fs.writeFileSync(preFile, JSON.stringify(row) + '\n');
  let parses = 0;
  const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
  const refused = await executeAuditAttempt(tampered.base, tampered.manifest, 'large-00000-post',
    { sequence: 3, previous: pre.receipt }, tampered.verified, counted);
  assert.equal(refused.exitCode, 1); assert.equal(refused.next, null);
  assert.equal(refused.report.failure.code, 'IF_COMPARISON_STAGE_SEAL'); assert.equal(parses, 0);
  assert.equal(fs.existsSync(join(tampered.base, 'checkpoints/large-00000-post.json')), false);
  const wrongRule = { ...staged.manifest, comparisonRule: { ...ifBlockRuleBinding(), version: 'substituted' } };
  assert.throws(() => storeModuleFact(staged.base, wrongRule, staged.verified, envelope, pair), /IF_COMPARISON_RULE_SUBSTITUTION/);
  const rawDropped = structuredClone(pair); rawDropped.rawControl.postFindings = [];
  const target = phaseFixture('if-rule-dropped-raw-control', data, 'fixture', { comparisonRule: ifBlockRuleBinding() });
  assert.throws(() => storeModuleFact(target.base, target.manifest, target.verified,
    readBatch(target.base, target.verified.jobIndex, 0)[0], rawDropped), /IF_COMPARISON_PAIR_DECISION/);
  assert.equal(fs.existsSync(join(target.base, 'fact-progress.private.jsonl')), false);
  sampleReceipts.push(pin(json(join(staged.base, 'stage-proof.private.json'), { stages, facts: saved, final, refused,
    preservedPre: pin(join(tampered.base, 'preserved-original-pre.private.json')), originalModulePin, substitutedModule })));
});
test('new rule context reuses authenticated raw-equal legacy facts without inventing comparison digests', async () => {
  const data = await fixture('if-rule-legacy-input', {
    'entry.js': 'export {value} from "./leaf.js";', 'leaf.js': 'export const value=1;',
  });
  const source = await reuseFixture('if-rule-legacy-source', 1, data);
  const target = await comparisonReuse('if-rule-legacy-target', source, data);
  const sourceFact = JSON.parse(fs.readFileSync(join(source.base, 'module-facts/00000.json'))).facts;
  const result = target.reused.report.reuse;
  assert.equal(result.count, 1); assert.equal(result.partialSourceBatchIsNotPromoted, true);
  const envelope = readBatch(target.base, target.verified.jobIndex, 0)[0];
  const saved = readModuleFact(target.base, target.manifest, target.verified, envelope);
  assert.deepEqual(saved.facts, sourceFact);
  assert.equal(saved.facts.pre.ifComparison, undefined); assert.equal(saved.facts.post.ifComparison, undefined);
  assert.equal(saved.provenance.comparisonReuse.mode, 'LEGACY_RAW_EQUAL_ONLY');
  assert.equal(saved.provenance.comparisonReuse.newDigestComputed, false);
  assert.equal(saved.facts.pre.astHash, saved.facts.post.astHash);
  assert.deepEqual(JSON.parse(fs.readFileSync(saved.pin.file)).context.comparisonRule, ifBlockRuleBinding());
  sampleReceipts.push(pin(json(join(target.base, 'legacy-proof.private.json'), { result, originalFactsSha256: hash(JSON.stringify(sourceFact)), saved })));
});
test('redirected stage producer900 outside the unchanged incoming chain refuses before parsing or publication', async () => {
  const data = await forensicFixture('if-producer-input', strictIfSource), controls = [];
  for (const mode of ['minimal-no-start', 'well-shaped-unlinked', 'foreign-basis', 'stale-failed']) {
    const f = comparisonFixture('if-producer-' + mode, data);
    const pre = await executeAuditAttempt(f.base, f.manifest, 'large-00000-pre',
      { sequence: 2, previous: f.previous }, f.verified, t);
    assert.equal(pre.exitCode, 0);
    const genuine = pin(pre.receipt.file), originalReport = fs.readFileSync(pre.receipt.file);
    const file = join(f.base, 'checkpoints/large-00000-pre.json'), row = JSON.parse(fs.readFileSync(file));
    write(join(f.base, 'preserved-original-pre.private.json'), fs.readFileSync(file));
    const proof = row.data.payload.ifComparison;
    proof.digest = '2'.repeat(64);
    const { proofSha256, ...payload } = proof; proof.proofSha256 = hash(JSON.stringify(payload));
    row.data.payloadSha256 = hash(JSON.stringify(row.data.payload)); row.data.producer.sequence = 900;
    const genuineReport = JSON.parse(originalReport), fake = mode === 'minimal-no-start' ?
      { ok: true, exitCode: 0, binding: row.binding } :
      { ...genuineReport, sequence: 900, ok: true, exitCode: 0 };
    if (mode !== 'minimal-no-start') {
      const startFile = join(f.base, 'phase-starts/start-000900-large-00000-pre.json');
      const start = JSON.parse(fs.readFileSync(genuineReport.start.file));
      start.sequence = 900;
      fake.start = pin(json(startFile, start)); row.data.producer.start = fake.start;
    }
    if (mode === 'foreign-basis') fake.binding = { ...fake.binding, builder: 'foreign' };
    if (mode === 'stale-failed') { fake.ok = false; fake.exitCode = 1; fake.nextPhase = null; }
    fs.writeFileSync(file, JSON.stringify(row) + '\n'); fake.result = pin(file);
    const unlinked = pin(json(join(f.base, 'receipts/phase-000900-large-00000-pre.json'), fake));
    let parses = 0;
    const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
    const refused = await executeAuditAttempt(f.base, f.manifest, 'large-00000-post',
      { sequence: 3, previous: pre.receipt }, f.verified, counted);
    assert.equal(refused.exitCode, 1); assert.equal(refused.next, null);
    assert.equal(refused.report.failure.code, 'IF_COMPARISON_STAGE_SEAL'); assert.equal(parses, 0);
    assert.deepEqual(fs.readFileSync(genuine.file), originalReport); assertPin(genuine);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/large-00000-post.json')), false);
    assert.equal(fs.existsSync(join(f.base, 'module-facts/00000.json')), false);
    controls.push({ mode, genuine, unlinked, refused, parses });
  }
  sampleReceipts.push(pin(json(join(root, 'if-producer-attack-proof.private.json'), controls)));
});
test('paired module reads anchor the successful producer and every prior stage to the active incoming chain', async () => {
  const data = await forensicFixture('if-pair-producer-input', strictIfSource), controls = [];
  for (const target of ['pair', 'pre']) {
    const f = comparisonFixture('if-pair-producer-' + target, data), run = await comparisonStages(f);
    const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
    const genuine = pin(run.previous.file), originalReport = fs.readFileSync(genuine.file);
    const factFile = join(f.base, 'module-facts/00000.json'), fact = JSON.parse(fs.readFileSync(factFile));
    const stageFile = join(f.base, 'checkpoints/large-00000-' + target + '.json');
    const row = JSON.parse(fs.readFileSync(stageFile)); row.data.producer.sequence = 900;
    write(join(f.base, 'preserved-original-stage.private.json'), fs.readFileSync(stageFile));
    fs.writeFileSync(stageFile, JSON.stringify(row) + '\n');
    const changedPin = pin(stageFile);
    if (target === 'pre') {
      // Re-seal every downstream checkpoint link, leaving all genuine phase reports untouched.
      const previous = [changedPin];
      for (const side of ['post', 'pre-map', 'post-map', 'pair']) {
        const file = join(f.base, 'checkpoints/large-00000-' + side + '.json');
        const saved = JSON.parse(fs.readFileSync(file));
        saved.data.previous = [...previous];
        saved.inputs = saved.inputs.map(input => previous.find(p => p.file === input.file) ?? input);
        fs.writeFileSync(file, JSON.stringify(saved) + '\n'); previous.push(pin(file));
      }
      fact.inputs = previous;
    } else fact.inputs = fact.inputs.map(input => input.file === stageFile ? changedPin : input);
    fs.writeFileSync(factFile, JSON.stringify(fact) + '\n');
    const unlinked = pin(json(join(f.base, 'receipts/phase-000900-large-00000-' + target + '.json'),
      { ok: true, exitCode: 0, binding: row.binding, result: changedPin }));
    let parses = 0;
    const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
    const refused = await executeAuditAttempt(f.base, f.manifest, 'extract-00000',
      { sequence: run.sequence, previous: run.previous }, f.verified, counted);
    assert.equal(refused.exitCode, 1); assert.equal(refused.next, null);
    assert.equal(refused.report.failure.code, 'IF_COMPARISON_STAGE_SEAL'); assert.equal(parses, 0);
    assert.deepEqual(fs.readFileSync(genuine.file), originalReport); assertPin(genuine);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/facts-00000.json')), false);
    controls.push({ target, genuine, unlinked, refused, parses });
  }
  sampleReceipts.push(pin(json(join(root, 'if-pair-producer-attack-proof.private.json'), controls)));
});
test('new candidate facts cannot downgrade into legacy by stripping both proofs and resealing accepted raw hashes', async () => {
  const data = await forensicFixture('if-downgrade-input', strictIfSource);
  const f = comparisonFixture('if-downgrade-staged', data, { diagnosticIndex: 0 });
  await comparisonStages(f);
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0], file = join(f.base, 'module-facts/00000.json');
  const original = fs.readFileSync(file), valid = JSON.parse(original), controls = [];
  for (const mode of ['both-proofs', 'one-proof', 'fabricated-legacy', 'empty-legacy', 'index84', 'stripped-rule']) {
    const row = structuredClone(valid);
    delete row.facts.pre.ifComparison;
    if (mode !== 'one-proof') delete row.facts.post.ifComparison;
    delete row.facts.rawControl; delete row.facts.comparisonDecision;
    row.facts.post.astHash = row.facts.pre.astHash; row.facts.accepted = true;
    row.factsSha256 = hash(JSON.stringify(row.facts)); row.inputs = [];
    row.provenance = mode === 'fabricated-legacy' ? { reused: true,
      comparisonReuse: { rule: ifBlockRuleBinding(), mode: 'LEGACY_RAW_EQUAL_ONLY', newDigestComputed: false } } :
      mode === 'empty-legacy' ? { reused: true, comparisonReuse: {} } : null;
    let target = envelope;
    if (mode === 'index84') { target = { ...envelope, index: 84 }; row.context.jobIndex = 84; }
    if (mode === 'stripped-rule') delete row.context.comparisonRule;
    const destination = join(f.base, 'module-facts', String(target.index).padStart(5, '0') + '.json');
    if (destination !== file) write(destination, JSON.stringify(row) + '\n');
    else fs.writeFileSync(destination, JSON.stringify(row) + '\n');
    assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, target),
      /IF_COMPARISON_(?:AUTHENTICATED_LEGACY_REQUIRED|PROOFS_REQUIRED|LEGACY_PREFIX)|MODULE_FACT_BINDING/);
    const before = pin(join(f.base, 'fact-progress.private.jsonl'));
    assert.throws(() => storeModuleFact(f.base, f.manifest, f.verified, target,
      row.facts, row.inputs, row.provenance),
    /IF_COMPARISON_(?:AUTHENTICATED_LEGACY_REQUIRED|PROOFS_REQUIRED|LEGACY_PREFIX)/);
    assertPin(before);
    controls.push({ mode, index: target.index, refusedReadAndStore: true, progress: before });
  }
  fs.writeFileSync(file, original);
  const missingRule = { ...f.manifest }; delete missingRule.comparisonRule;
  assert.throws(() => storeModuleFact(f.base, missingRule, f.verified, envelope, valid.facts),
    /IF_COMPARISON_RULE_SUBSTITUTION/);
  assert.throws(() => readModuleFact(f.base, missingRule, f.verified, envelope), /IF_COMPARISON_RULE_SUBSTITUTION/);
  assert.equal(readModuleFact(f.base, f.manifest, f.verified, envelope).facts.accepted, true);
  sampleReceipts.push(pin(json(join(root, 'if-downgrade-attack-proof.private.json'), controls)));
});
test('active pair writer retains genuine diagnostic refusal and failed terminal cannot authorize subsequent consumption', async () => {
  const data = await forensicFixture('if-provenance-refusal-input', strictIfSource, strictIfSource.replace('10', '11'));
  const f = comparisonFixture('if-provenance-refusal', data, { diagnosticIndex: 0 });
  let previous = f.previous, sequence = 2, result;
  for (const side of ['pre', 'post', 'pre-map', 'post-map', 'pair']) {
    result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-' + side,
      { sequence: sequence++, previous }, f.verified, t);
    assert.equal(result.exitCode, side === 'pair' ? 1 : 0); previous = result.receipt;
  }
  assert.equal(result.next, null); assert.equal(result.report.failure.code, 'DIAGNOSTIC_FACTS_REFUSED');
  const row = JSON.parse(fs.readFileSync(join(f.base, 'module-facts/00000.json')));
  assert.equal(row.facts.accepted, false); assert(row.facts.pre.ifComparison && row.facts.post.ifComparison);
  assert(row.facts.rawControl && row.facts.comparisonDecision);
  assert.equal(row.provenance.staged, true);
  const compiled = JSON.parse(fs.readFileSync(join(f.base, 'compile-result.private.json')));
  for (const key of ['staticProofComplete', 'compileAccepted', 'successfulCompilation', 'providerAcceptance', 'browserAcceptance'])
    assert.equal(compiled[key], false);
  assert.equal(inspectPhaseHistory(f.base, f.manifest).reason, 'FAILED_TERMINAL');
  assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, readBatch(f.base, f.verified.jobIndex, 0)[0]),
    /IF_COMPARISON_STAGE_SEAL/);
  assert.throws(() => phaseReceiptPlan(f.base, f.manifest, 'extract-00000', sequence, previous),
    /PHASE_PREDECESSOR_BINDING/);
  sampleReceipts.push(pin(json(join(f.base, 'refusal-proof.private.json'), { result, compiled,
    fact: pin(join(f.base, 'module-facts/00000.json')), history: inspectPhaseHistory(f.base, f.manifest) })));
});
test('comparison legacy reuse authenticates complete partial and unaccepted originals and refuses altered source evidence', async () => {
  const data = await fixture('if-legacy-controls-input', {
    'entry.js': 'export {value} from "./leaf.js";', 'leaf.js': 'export const value=1;',
  });
  const controls = [];
  for (const prefix of [1, 2]) {
    const source = await reuseFixture('if-legacy-controls-source-' + prefix, prefix, data);
    const f = await comparisonReuse('if-legacy-controls-target-' + prefix, source, data);
    assert.equal(f.reused.report.reuse.completedSourceBatches, prefix === 2 ? 1 : 0);
    for (const envelope of readBatch(f.base, f.verified.jobIndex, 0).slice(0, prefix)) {
      const saved = readModuleFact(f.base, f.manifest, f.verified, envelope);
      const original = JSON.parse(fs.readFileSync(join(source.base, 'module-facts',
        String(envelope.index).padStart(5, '0') + '.json'))).facts;
      assert.deepEqual(saved.facts, original); assert.equal(saved.provenance.comparisonReuse.newDigestComputed, false);
    }
    const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0], file = join(f.base, 'module-facts/00000.json');
    const original = fs.readFileSync(file), baseRow = JSON.parse(original);
    for (const mode of ['missing-receipt', 'wrong-receipt', 'accepted', 'hash', 'finding', 'provenance', 'empty-inputs']) {
      const row = structuredClone(baseRow);
      if (mode === 'missing-receipt' || mode === 'empty-inputs') row.inputs = [];
      if (mode === 'wrong-receipt') row.inputs[0] = pin(join(source.base, 'build-inputs.private.json'));
      if (mode === 'accepted') row.facts.accepted = !row.facts.accepted;
      if (mode === 'hash') row.facts.post.astHash = '0'.repeat(64);
      if (mode === 'finding') row.facts.post.findings.push({ code: 'fabricated' });
      if (mode === 'provenance') row.provenance.comparisonReuse.sourceIndex = 80;
      row.factsSha256 = hash(JSON.stringify(row.facts)); fs.writeFileSync(file, JSON.stringify(row) + '\n');
      assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope),
        /IF_COMPARISON_LEGACY_(?:INPUTS|PAYLOAD|PROVENANCE)|IF_COMPARISON_AUTHENTICATED_LEGACY_REQUIRED/);
      controls.push({ prefix, mode, refused: true });
    }
    fs.writeFileSync(file, original);
    const oldFile = join(source.base, 'module-facts/00000.json'), oldBytes = fs.readFileSync(oldFile);
    const preserved = join(source.base, 'preserved-original-fact.private.json');
    fs.renameSync(oldFile, preserved);
    assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope), /ENOENT/);
    fs.renameSync(preserved, oldFile);
    const old = JSON.parse(oldBytes); old.facts.accepted = false;
    fs.writeFileSync(oldFile, JSON.stringify(old) + '\n');
    assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope), /INPUT_PIN_DRIFT/);
    const changed = JSON.parse(original); changed.inputs[0] = pin(oldFile);
    changed.provenance.comparisonReuse.sourceReceipt = changed.inputs[0];
    fs.writeFileSync(file, JSON.stringify(changed) + '\n');
    assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope),
      /INPUT_PIN_DRIFT|IF_COMPARISON_LEGACY_PROVENANCE/);
    fs.writeFileSync(oldFile, oldBytes); fs.writeFileSync(file, original);
    assert.equal(readModuleFact(f.base, f.manifest, f.verified, envelope).facts.accepted, true);
    controls.push({ prefix, genuineAfterRestore: true, source: source.spec,
      reuseReceipt: f.reused.receipt, failedFixtureTerminal: f.stopped.receipt });
  }
  const unsupported = await fixture('if-legacy-unaccepted-input', { 'entry.js': 'export * from "vue";' });
  const source = await reuseFixture('if-legacy-unaccepted-source', 1, unsupported);
  const f = await comparisonReuse('if-legacy-unaccepted-target', source, unsupported), saved = f.saved[0];
  assert.equal(saved.facts.accepted, false); assert.equal(saved.provenance.comparisonReuse.mode, 'LEGACY_UNACCEPTED');
  assert.equal(saved.provenance.comparisonReuse.newDigestComputed, false);
  const factFile = join(f.base, 'module-facts/00000.json'), bytes = fs.readFileSync(factFile), fake = JSON.parse(bytes);
  fake.facts.accepted = true; fake.facts.pre.findings = []; fake.facts.post.findings = [];
  fake.facts.post.astHash = fake.facts.pre.astHash; fake.factsSha256 = hash(JSON.stringify(fake.facts));
  fs.writeFileSync(factFile, JSON.stringify(fake) + '\n');
  assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, readBatch(f.base, f.verified.jobIndex, 0)[0]),
    /IF_COMPARISON_LEGACY_PAYLOAD/);
  fs.writeFileSync(factFile, bytes);
  controls.push({ unacceptedOriginal: saved, source: source.spec });
  sampleReceipts.push(pin(json(join(root, 'if-legacy-controls-proof.private.json'), controls)));
});
test('production execve argv roundtrip canonicalizes reduced pins through real comparison reuse and all five fresh-stage boundaries', async () => {
  const data = await fixture('cli-transport-input', {
    'entry.js': 'export {value} from "./leaf.js";',
    'leaf.js': strictIfSource + '\nexport const value=1;',
  });
  const source = await reuseFixture('cli-transport-old-input', 1, data);
  const f = phaseFixture('cli-transport-roundtrip', data, 'fixture', { comparisonRule: ifBlockRuleBinding(),
    reuseAudit: source.spec.root, diagnosticIndex: 1, node: { file: process.execPath } });
  const firstArgv = phaseArguments(f.base, f.manifest, 'verify');
  const first = phaseAttemptFromArguments(parseAuditArguments(firstArgv.slice(3)));
  assert.deepEqual(first, { sequence: 0, previous: null });
  let previous = recordPhaseAttempt(f.base, f.manifest, 'verify', first, { ok: true, exitCode: 0 }, 'reuse');
  const transitions = [];
  for (const [offset, phase] of ['reuse', ...['pre', 'post', 'pre-map', 'post-map', 'pair'].map(s => 'large-00001-' + s)].entries()) {
    const argv = phaseArguments(f.base, f.manifest, phase, { sequence: offset + 1, previous });
    assert.deepEqual(argv.slice(0, 3), [process.execPath, '--max-old-space-size=256', join(f.base, 'executor.private.mjs')]);
    const values = parseAuditArguments(argv.slice(3)), reduced = phaseAttemptFromArguments(values);
    assert.equal(values.phase, phase); assert.equal(values['phase-output'], f.base);
    assert.deepEqual(Object.keys(reduced.previous), ['file', 'sha256']);
    assert.deepEqual(normalizePhaseAttempt(f.base, f.manifest, phase, reduced),
      { sequence: offset + 1, previous });
    const result = await executeAuditAttempt(f.base, f.manifest, phase, reduced, f.verified, t,
      { reuseStage: (...args) => reuseVerifiedPrefix(...args, source.spec) });
    assert.equal(result.exitCode, 0, result.report.failure?.message);
    const report = JSON.parse(fs.readFileSync(result.receipt.file)), start = JSON.parse(fs.readFileSync(report.start.file));
    assert.deepEqual(start.previous, previous); assert.deepEqual(report.previous, previous);
    assert.equal(start.previous.bytes, fs.statSync(previous.file).size);
    assert.deepEqual(report.start, pin(report.start.file));
    transitions.push({ argv, reduced, canonical: start.previous, result }); previous = result.receipt;
  }
  const history = inspectPhaseHistory(f.base, f.manifest);
  assert.equal(history.integrity, true); assert.equal(history.complete, true);
  assert.equal(history.successfulTerminal, true); assert.equal(history.chain.count, 7);
  assert.equal(history.chain.terminalPhase, 'large-00001-pair'); assert.equal(history.chain.nextPhase, null);
  const jobs = readBatch(f.base, f.verified.jobIndex, 0);
  const old = readModuleFact(f.base, f.manifest, f.verified, jobs[0]);
  const fresh = readModuleFact(f.base, f.manifest, f.verified, jobs[1]);
  assert.equal(old.provenance.comparisonReuse.mode, 'LEGACY_RAW_EQUAL_ONLY');
  assert.equal(old.provenance.comparisonReuse.newDigestComputed, false);
  assert.equal(fresh.facts.accepted, true); assert(fresh.facts.pre.ifComparison && fresh.facts.post.ifComparison);
  assert(fresh.facts.rawControl && fresh.facts.comparisonDecision); assert.equal(fresh.provenance.staged, true);
  const compiled = JSON.parse(fs.readFileSync(join(f.base, 'compile-result.private.json')));
  for (const field of ['staticProofComplete', 'compileAccepted', 'successfulCompilation', 'providerAcceptance', 'browserAcceptance'])
    assert.equal(compiled[field], false);
  sampleReceipts.push(pin(json(join(f.base, 'cli-transport-proof.private.json'),
    { firstArgv, transitions, old, fresh, history, compiled, hostExecveInvoked: false })));
});
test('production predecessor transport rejects hash bytes missing partial foreign stale basis and start attacks before trusted output', async () => {
  const data = await forensicFixture('cli-refusal-input', 'export const value=1;');
  const f = phaseFixture('cli-refusals', data, 'fixture', { comparisonRule: ifBlockRuleBinding(),
    node: { file: process.execPath } });
  const previous = recordPhaseAttempt(f.base, f.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'reuse');
  const argv = phaseArguments(f.base, f.manifest, 'reuse', { sequence: 1, previous });
  const reduced = phaseAttemptFromArguments(parseAuditArguments(argv.slice(3))), controls = [];
  const foreign = pin(write(join(root, 'foreign-transport-receipt.private.json'), fs.readFileSync(previous.file)));
  const alias = join(f.base, 'receipts/alias.json'); fs.symlinkSync(previous.file, alias);
  for (const [name, attempt, manifest, phase, pattern] of [
    ['wrong-sha', { ...reduced, previous: { ...reduced.previous, sha256: '0'.repeat(64) } }, f.manifest, 'reuse', /INPUT_PIN_DRIFT/],
    ['wrong-bytes', { ...reduced, previous: { ...previous, bytes: previous.bytes + 1 } }, f.manifest, 'reuse', /INPUT_PIN_DRIFT/],
    ['absent-file', { ...reduced, previous: { sha256: previous.sha256 } }, f.manifest, 'reuse', /PHASE_PREDECESSOR_DESCRIPTOR/],
    ['absent-sha', { ...reduced, previous: { file: previous.file } }, f.manifest, 'reuse', /PHASE_PREDECESSOR_DESCRIPTOR/],
    ['absent-previous', { sequence: 1, previous: null }, f.manifest, 'reuse', /PHASE_PREDECESSOR_REQUIRED/],
    ['malformed-path', { ...reduced, previous: { ...reduced.previous, file: 'relative.json' } }, f.manifest, 'reuse', /PHASE_PREDECESSOR_DESCRIPTOR/],
    ['foreign-path', { ...reduced, previous: foreign }, f.manifest, 'reuse', /PHASE_PREDECESSOR_DESCRIPTOR/],
    ['alias-path', { ...reduced, previous: { ...reduced.previous, file: alias } }, f.manifest, 'reuse', /SYMLINK_INPUT_IDENTITY/],
    ['missing-path', { ...reduced, previous: { ...reduced.previous, file: join(f.base, 'receipts/missing.json') } }, f.manifest, 'reuse', /ENOENT/],
    ['stale-sequence', { ...reduced, sequence: 2 }, f.manifest, 'reuse', /PHASE_PREDECESSOR_BINDING/],
    ['wrong-phase', reduced, f.manifest, 'large-00000-pre', /PHASE_PREDECESSOR_BINDING/],
    ['changed-basis', reduced, { ...f.manifest, builderSha256: 'foreign' }, 'reuse', /PHASE_CHAIN_BINDING/],
  ]) {
    await assert.rejects(executeAuditAttempt(f.base, manifest, phase, attempt, f.verified, t), pattern);
    assert.equal(fs.existsSync(join(f.base, 'phase-starts/start-000001-reuse.json')), false);
    controls.push({ name, refusedBeforeStart: true });
  }
  const options = argv.slice(3);
  function without(name) { const i = options.indexOf(name); return options.filter((_, index) => index !== i && index !== i + 1); }
  for (const name of ['--previous-phase', '--previous-sha', '--phase-output', '--phase-sequence']) {
    assert.throws(() => phaseAttemptFromArguments(parseAuditArguments(without(name))),
      /PHASE_PREDECESSOR_ARGUMENTS|PHASE_ARGUMENTS/);
    controls.push({ name: 'partial-' + name, refusedByProductionDecoder: true });
  }
  for (const [name, value] of [['--previous-phase', ''], ['--previous-phase', '/a/../b'],
    ['--previous-sha', 'invalid'], ['--phase-sequence', '-1'], ['--phase-sequence', '1.0']]) {
    const changed = [...options]; changed[changed.indexOf(name) + 1] = value;
    assert.throws(() => phaseAttemptFromArguments(parseAuditArguments(changed)),
      error => error.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' ||
        /PHASE_PREDECESSOR_ARGUMENTS|PHASE_ARGUMENTS/.test(error.message));
    controls.push({ name, value, refusedByProductionDecoder: true });
  }
  const manifestFile = join(f.base, 'build-inputs.private.json'), originalManifest = fs.readFileSync(manifestFile);
  fs.writeFileSync(manifestFile, JSON.stringify({ ...f.manifest, changed: true }) + '\n');
  await assert.rejects(executeAuditAttempt(f.base, f.manifest, 'reuse', reduced, f.verified, t), /PHASE_CHAIN_BINDING/);
  fs.writeFileSync(manifestFile, originalManifest);
  const originalReport = JSON.parse(fs.readFileSync(previous.file)), startFile = originalReport.start.file;
  const originalStart = fs.readFileSync(startFile), changed = JSON.parse(originalStart); changed.previous = previous;
  fs.writeFileSync(startFile, JSON.stringify(changed) + '\n');
  await assert.rejects(executeAuditAttempt(f.base, f.manifest, 'reuse', reduced, f.verified, t), /INPUT_PIN_DRIFT/);
  fs.writeFileSync(startFile, originalStart);
  for (const name of ['phase-starts/start-000001-reuse.json', 'receipts/phase-000001-reuse.json',
    'checkpoints/reuse-prefix.json', 'module-facts/00000.json', 'compile-result.private.json'])
    assert.equal(fs.existsSync(join(f.base, name)), false);
  assert.deepEqual(normalizePhaseAttempt(f.base, f.manifest, 'reuse', reduced), { sequence: 1, previous });
  sampleReceipts.push(pin(json(join(f.base, 'cli-refusal-proof.private.json'),
    { controls, manifestAndStartSubstitutionsRefused: true, originalPrevious: previous, trustedOutputPublished: false })));
});
const outerLabelSource = `function exercise(outer,inner,mode){
  let rounds=0,total=0;
  destination: for(let n=0;n<3;n++){
    rounds++;
    if(mark("outer-test",outer))
      if(mark("inner-test",inner)){
        if(mode==="continue")continue;
        if(mode==="break")break;
        if(mode==="return")return mark("return",n);
        if(mode==="throw")throw mark("throw",n);
        total+=mark("then",n+1)
      }else total+=mark("inner-else",10);
    else total+=mark("outer-else",20);
    mark("after",n)
  }
  return {rounds,total}
}`;
function outerLabelObservation(code, outer, inner, mode, throwAt = null) {
  const trace = [], globals = { outer, inner, mode, mark(label, value) {
    trace.push([label, value]); if (label === throwAt) throw new Error('fixture:' + label); return value;
  } };
  try {
    const value = vm.runInNewContext('"use strict";\n' + code + '\nexercise(outer,inner,mode)', globals, { timeout: 1000 });
    return { value: value === undefined ? null : JSON.parse(JSON.stringify(value)), trace, thrown: null };
  } catch (error) { return { value: null, trace, thrown: error.message ?? String(error) }; }
}
test('v2 preserves outer label targets and independent loop block If completions while v1 keeps its refusal', async () => {
  const rule = ifBlockRuleBinding(IF_LABEL_RULE.version), observations = [];
  const forms = [outerLabelSource,
    `function exercise(outer,inner,mode){let total=0;destination:{
      if(mode==="outside-break"){mark("outside",0);break destination}
      if(mark("outer-test",outer))if(mark("inner-test",inner))total=mark("then",10);else total=mark("inner-else",20);
      else total=mark("outer-else",30);mark("after",total)}return total}`,
    `function exercise(outer,inner,mode){destination:
      if(mark("outer-test",outer))if(mark("inner-test",inner))return mark("then",10);else return mark("inner-else",20);
      else return mark("outer-else",30)}`,
    outerLabelSource.replace('destination: for', 'far: destination: for'),
  ];
  for (const [index, code] of forms.entries()) {
    const data = await forensicFixture('outer-label-positive-' + index, code);
    const job = data.jobs[0], v1 = pairComparisonFacts(t, job, data.mapping, data.outputs, providerMaps(prior.external), data.known);
    let parses = 0;
    const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
    const v2 = pairComparisonFacts(counted, job, data.mapping, data.outputs, providerMaps(prior.external), data.known, rule);
    assert.equal(v1.accepted, false); assert.equal(v2.accepted, true); assert.equal(v2.rawControl.accepted, false);
    assert.equal(parses, 2); assert.equal(v2.pre.ifComparisonExecution.parseCalls, 1);
    assert.equal(v2.post.ifComparisonExecution.parseCalls, 1);
    assert.equal(v2.pre.astHash, v1.pre.astHash); assert.equal(v2.post.astHash, v1.post.astHash);
    assert(v1.post.ifComparison.observations.some(o => o.reasons.includes('LABELLED_ANCESTOR')));
    assert.equal(v1.post.ifComparison.wrappers.filter(o => o.checks.labelledAncestors.length).length, 0);
    const row = v2.post.ifComparison.wrappers.find(o => o.checks.labelledAncestors.length);
    assert(row); assert.equal(row.checks.outerLabelContext.sameFunctionRegion, true);
    assert.equal(row.checks.outerLabelContext.targetDefinitionsRemainInWholeTree, true);
    assert.equal(row.checks.innerRisks.length, 0);
    const generated = fs.readFileSync(job.after.output.file, 'utf8'), runs = [];
    const modes = index === 1 ? ['normal', 'outside-break'] : index === 2 ? ['normal'] :
      ['normal', 'continue', 'break', 'return', 'throw'];
    for (const outer of [false, true]) for (const inner of [false, true])
      for (const mode of modes)
        for (const throwAt of mode === 'normal' ? [null, 'outer-test', 'inner-test', 'then', 'after'] : [null]) {
          const before = outerLabelObservation(code, outer, inner, mode, throwAt);
          const after = outerLabelObservation(generated, outer, inner, mode, throwAt);
          assert.deepEqual(after, before); runs.push({ outer, inner, mode, throwAt, before, after });
        }
    observations.push({ index, v1, v2, runs, sourceBytesUnchanged: [pin(job.code.file), pin(job.after.output.file)] });
  }
  sampleReceipts.push(pin(json(join(root, 'outer-label-positive-proof.private.json'), observations)));
});
test('bounded retained residual map and snippets retain actual v1 failure and distinguish proven span identity from hypothesis', async () => {
  await tools();
  const oldRoot = join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r2');
  const oldPin = assertPin({ file: join(oldRoot, 'module-facts/00084.json'),
    sha256: '42df6b26653d08f0cd12f037978f18184c50b260ee277cfd490f4d55414f7e2d' });
  const old = JSON.parse(fs.readFileSync(oldPin.file)).facts;
  assert.equal(old.accepted, false); assert.equal(old.comparisonDecision.mode, 'REFUSED');
  assert.deepEqual([old.pre.ifComparison.wrapperCount, old.post.ifComparison.wrapperCount], [4, 8]);
  const row = old.post.ifComparison.observations.find(o => o.location?.start.index === 359342);
  assert.deepEqual(row.reasons, ['LABELLED_ANCESTOR']); assert.deepEqual(row.checks.innerRisks, []);
  assert.deepEqual(row.checks.labelledAncestors, ['t']);
  const mapPin = assertPin(old.maps.post.pin, LIMITS.perMap), codePin = assertPin(old.maps.post.code, LIMITS.perCode);
  const map = JSON.parse(fs.readFileSync(mapPin.file)), generated = fs.readFileSync(codePin.file, 'utf8');
  assert.equal(map.sources.length, 1); assert.equal(hash(map.sourcesContent[0]), old.maps.post.sources[0].sha256);
  const consumer = new t.SourceMapConsumer(map), start = consumer.originalPositionFor(row.innerLocation.start);
  const end = consumer.originalPositionFor({ line: row.innerLocation.end.line, column: row.innerLocation.end.column - 1 });
  const source = map.sourcesContent[0], sourceLines = source.split('\n');
  function offset(position) {
    assert(position.line >= 1 && position.line <= sourceLines.length);
    return sourceLines.slice(0, position.line - 1).reduce((sum, line) => sum + line.length + 1, 0) + position.column;
  }
  const originalStart = offset(start), originalEnd = offset(end) + 1;
  assert(originalEnd > originalStart && originalEnd - originalStart <= 64 * 1024);
  const originalSpan = source.slice(originalStart, originalEnd);
  const generatedSpan = generated.slice(row.innerLocation.start.index, row.innerLocation.end.index);
  assert(generatedSpan.length <= 64 * 1024);
  const originalWrapped = 'function residual(){' + originalSpan + '}', generatedWrapped = 'function residual(){' + generatedSpan + '}';
  let identity = { proven: false };
  try {
    const a = extractFacts(t.babel, originalWrapped, 'bounded-residual', 'bounded-residual.js', () => null);
    const b = extractFacts(t.babel, generatedWrapped, 'bounded-residual', 'bounded-residual.js', () => null);
    identity = { proven: Boolean(a.astHash && a.astHash === b.astHash && !a.findings.length && !b.findings.length),
      beforeHash: a.astHash, afterHash: b.astHash, beforeFindings: a.findings, afterFindings: b.findings };
  } catch (error) { identity.failure = { code: error.code, message: error.message }; }
  const data = await forensicFixture('outer-label-actual-selected', 'function residual(o){target:{if(o)' + originalSpan + 'else fallback()}}',
    'function residual(o){target:{if(o){' + generatedSpan + '}else fallback()}}');
  const v2 = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known,
    ifBlockRuleBinding(IF_LABEL_RULE.version));
  if (identity.proven) assert.equal(v2.accepted, true);
  sampleReceipts.push(pin(json(join(root, 'outer-label-actual-span-proof.private.json'), {
    oldPin, oldRawControl: old.rawControl, actualV1Digests: old.comparisonDecision,
    selectedObservation: row, mapPin, codePin, mappedEndpoints: { start, end },
    originalSpan: { start: originalStart, end: originalEnd, text: originalSpan, sha256: hash(originalSpan) },
    generatedSpan: { start: row.innerLocation.start.index, end: row.innerLocation.end.index, text: generatedSpan, sha256: hash(generatedSpan) },
    innerIdentity: identity, tinyV2: v2, actualOuterTargetParsed: false, actualWholeV2DigestMeasured: false,
    candidateActualApplicabilityIsHypothesisUntilFreshMainMeasurement: true,
  })));
});
test('v2 retains labelled abrupt declaration lifetime and full-tree distinctions without arbitrary label or block omission', async () => {
  const rule = ifBlockRuleBinding(IF_LABEL_RULE.version), controls = [];
  for (const [index, code] of [
    'function exercise(o,i){target:for(;;){if(o)if(i)break target;else other();else fallback();break}}',
    'function exercise(o,i){target:for(;;){if(o)if(i)continue target;else other();else fallback();break}}',
    'function exercise(o,i){target:{if(o)if(i)inside:{use()}else other();else fallback()}}',
    'function exercise(o,i){target:{if(o){let local=1;if(i)use(local);else other()}else fallback()}}',
    'function exercise(o,i){target:{if(o){"directive";if(i)use();else other()}else fallback()}}',
    'function exercise(o,i){target:{if(o){function local(){}if(i)use();else other()}else fallback()}}',
    'function exercise(o,i){target:{if(o){class Local{}if(i)use();else other()}else fallback()}}',
    'function exercise(o,i){target:{if(o)if(i)eval("use()");else other();else fallback()}}',
    'function exercise(o,i){if(o)inside:{if(i)use();else other()}else fallback()}',
    'function exercise(o,i){target:{if(o)use();else{if(i)other();else fallback()}}}',
  ].entries()) {
    const data = await forensicFixture('outer-label-hazard-' + index, code), job = data.jobs[0];
    const result = pairComparisonFacts(t, job, data.mapping, data.outputs, providerMaps(prior.external), data.known, rule);
    assert.equal(result.post.ifComparison.wrappers.filter(w => w.checks.labelledAncestors.length).length, 0);
    if (index < 3 || index === 7) assert.equal(result.accepted, false);
    controls.push(result);
  }
  const variants = [
    outerLabelSource.replace('destination:', 'other:'),
    outerLabelSource.replace('n<3', 'n<2'),
    outerLabelSource.replace('inner-test",inner', 'inner-test",!inner'),
    outerLabelSource.replace('total+=mark("then",n+1)', 'total-=mark("then",n+1)'),
    outerLabelSource.replace('return mark("return",n)', 'throw mark("return",n)'),
    outerLabelSource.replace('mark("after",n)', 'mark("extra",n);mark("after",n)'),
    outerLabelSource.replace('let rounds=0,total=0', 'let rounds=1,total=0'),
    outerLabelSource.replace('destination: for', 'destination: {for').replace('return {rounds,total}', '}return {rounds,total}'),
  ];
  for (const [index, changed] of variants.entries()) {
    const data = await forensicFixture('outer-label-changed-' + index, outerLabelSource, changed);
    const result = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known, rule);
    assert.equal(result.accepted, false); assert.notEqual(result.pre.ifComparison.digest, result.post.ifComparison.digest);
    controls.push(result);
  }
  for (const [index, [before, after]] of [
    ['function value(o,i){target:{if(o)if(i)use();else other();else fallback()}}',
      'function value(o,i){target:{if(o)if(i)use();else changed();else fallback()}}'],
    [outerLabelSource + ';const re=/a/g;', outerLabelSource + ';const re=/b/g;'],
    [outerLabelSource + ';let live=1;export default live;', outerLabelSource + ';let live=1;export{live as default};'],
    [outerLabelSource + ';let live=1;export{live as copied};', outerLabelSource + ';let live=1;export const copied=live;'],
    ['"use strict";' + outerLabelSource, '"changed";' + outerLabelSource],
    ['function value(o,i){target:{if(o)if(i)break target;else other();else fallback()}}',
      'function value(o,i){other:{target:{if(o)if(i)break other;else other();else fallback()}}}'],
    ['function value(o,i,stop){outside:{target:{if(stop)break target;if(o)if(i)use();else other();else fallback()}}}',
      'function value(o,i,stop){outside:{target:{if(stop)break outside;if(o)if(i)use();else other();else fallback()}}}'],
    ['function value(o,i){target:{if(o){if(i)use()}else fallback()}}',
      'function value(o,i){target:{if(o){if(i)use();else fallback()}}}'],
  ].entries()) {
    const data = await forensicFixture('outer-label-other-change-' + index, before, after);
    const result = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known, rule);
    assert.equal(result.accepted, false); controls.push(result);
  }
  for (const code of ['target:{if(o){if(i)use();else other()}else fallback()}',
    'with(object){if(o){if(i)use();else other()}else fallback()}',
    'if(o){function annexB(){}if(i)use()}']) {
    const ast = t.babel.parseSync(code, { configFile: false, babelrc: false, sourceType: 'script' });
    const proof = ifBlockComparisonDigest(t.babel, ast, 'raw-script', 'script.js', null, undefined, rule);
    assert.equal(proof.applicable, false); controls.push(proof);
  }
  const unknown = t.babel.parseSync('function value(o,i){target:{if(o){if(i)use();else other()}else fallback()}}',
    { configFile: false, babelrc: false, sourceType: 'module' });
  t.babel.traverse(unknown, { BlockStatement(path) {
    if (path.parentPath.isIfStatement() && path.key === 'consequent' && path.node.body[0]?.type === 'IfStatement')
      path.node.semanticExtension = 'unproved';
  } });
  const unknownProof = ifBlockComparisonDigest(t.babel, unknown, 'unknown-field', 'unknown.js', null, undefined, rule);
  assert.equal(unknownProof.wrapperCount, 0);
  assert(unknownProof.observations.some(o => o.reasons.includes('EXTRA_BLOCK_FIELDS')));
  controls.push(unknownProof);
  const index = writeIndex(root, 'outer-label-negative-evidence',
    controls.map((result, i) => ({ id: String(i), result })), 16);
  assert(index.shards.every(row => row.bytes <= LIMITS.facts));
  sampleReceipts.push(...index.shards, pin(json(join(root, 'outer-label-negative-proof.private.json'),
    { cases: controls.length, index })));
});
test('v2 target context rule provenance and legacy admission remain sealed through maintained production stages', async () => {
  const rule = ifBlockRuleBinding(IF_LABEL_RULE.version), data = await forensicFixture('outer-label-seal-input', outerLabelSource);
  const pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs, providerMaps(prior.external), data.known, rule);
  for (const mutation of [
    c => { c.sameFunctionRegion = false; },
    c => { c.definitions[0].targetPath = ['foreign']; },
    c => { c.definitions[0].name = 'foreign'; },
    c => { c.definitions[0].targetType = 'VariableDeclaration'; },
    c => { c.completions[0].targetType = 'BlockStatement'; },
  ]) {
    const changed = structuredClone(pair.post), proof = changed.ifComparison;
    const row = proof.wrappers.find(w => w.checks.labelledAncestors.length);
    mutation(row.checks.outerLabelContext);
    proof.observations.find(o => JSON.stringify(o.actualPath) === JSON.stringify(row.actualPath)).checks = structuredClone(row.checks);
    const { proofSha256, ...payload } = proof; proof.proofSha256 = hash(JSON.stringify(payload));
    assert.throws(() => validateIfComparison(changed, rule), /IF_COMPARISON_ELIGIBILITY/);
  }
  assert.throws(() => validateIfComparison(pair.post, ifBlockRuleBinding()), /IF_COMPARISON_BINDING/);
  const f = comparisonFixture('outer-label-staged', data, { comparisonRule: rule, diagnosticIndex: 0 });
  const run = await comparisonStages(f), envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const saved = readModuleFact(f.base, f.manifest, f.verified, envelope);
  assert.equal(saved.facts.accepted, true); assert.equal(saved.facts.rawControl.accepted, false);
  assert.equal(saved.facts.post.ifComparison.rule.version, IF_LABEL_RULE.version);
  const downgraded = structuredClone(saved.facts);
  delete downgraded.pre.ifComparison; delete downgraded.post.ifComparison;
  delete downgraded.rawControl; delete downgraded.comparisonDecision;
  downgraded.post.astHash = downgraded.pre.astHash; downgraded.accepted = true;
  assert.throws(() => storeModuleFact(f.base, f.manifest, f.verified, envelope, downgraded, [], null),
    /IF_COMPARISON_AUTHENTICATED_LEGACY_REQUIRED/);
  const legacyData = await fixture('outer-label-legacy-input', {
    'entry.js': 'export{value}from"./leaf.js";', 'leaf.js': 'export const value=1;',
  });
  const source = await reuseFixture('outer-label-legacy-source', 1, legacyData);
  const legacy = await comparisonReuse('outer-label-legacy-target', source, legacyData, rule);
  assert.equal(legacy.saved[0].provenance.comparisonReuse.newDigestComputed, false);
  assert.equal(legacy.saved[0].facts.pre.ifComparison, undefined);
  sampleReceipts.push(pin(json(join(root, 'outer-label-provenance-proof.private.json'),
    { run, saved, legacy: legacy.saved, downgradedStoreRefused: true, staticProofComplete: false, compileAccepted: false })));
});
let viewInput, viewReference;
async function tinyViewInput() {
  if (!viewInput) viewInput = await forensicFixture('v2-view-input',
    'function exercise(a,b,c){target:{if(a)if(b)if(c)use(1);else one();else two();else three()}}',
    'function exercise(a,b,c){target:{if(a)if(b)if(c)use(2);else one();else two();else three()}}');
  return viewInput;
}
async function tinyViewReference() {
  if (viewReference) return viewReference;
  const data = await tinyViewInput(), program = pin(join(workspace, 'scripts/audit-vue3-materialized-exports.mjs'));
  const f = phaseFixture('v2-view-reference', data, program.sha256,
    { comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), diagnosticIndex: 0, files: t.auditLoaded() });
  write(join(f.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  const verify = recordPhaseAttempt(f.base, f.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'reuse');
  let previous = recordPhaseAttempt(f.base, f.manifest, 'reuse',
    { sequence: 1, previous: verify }, { ok: true, exitCode: 0 }, 'large-00000-pre');
  for (const [i, side] of ['pre', 'post', 'pre-map', 'post-map', 'pair'].entries()) {
    const result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-' + side,
      { sequence: i + 2, previous }, f.verified, t);
    assert.equal(result.exitCode, side === 'pair' ? 1 : 0, result.report.failure?.message); previous = result.receipt;
  }
  const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false,
    compileStatus: 'FAILED', fixtureOnlyNoHostUnitsCreated: true };
  json(join(f.base, 'final.private.json'), cleanup);
  completeFinalization(f.base, cleanup, rehashLedger(f.base));
  const facts = JSON.parse(fs.readFileSync(join(f.base, 'module-facts/00000.json'))).facts;
  const names = ['executor.private.mjs', 'build-inputs.private.json', 'checkpoints/verified.json',
    ...['pre', 'post', 'pre-map', 'post-map', 'pair'].map(s => 'checkpoints/large-00000-' + s + '.json'),
    'module-facts/00000.json', 'phase-terminal.private.json', 'final.private.json', 'audit-final.private.json'];
  const spec = { ...COMPARISON_VIEW_REFERENCE, root: f.base, index: 0, rule: f.manifest.comparisonRule,
    hashes: { pre: facts.pre.ifComparison.digest, post: facts.post.ifComparison.digest },
    rawHashes: { pre: facts.pre.astHash, post: facts.post.astHash },
    pins: Object.fromEntries(names.map(name => [name, pin(join(f.base, name)).sha256])) };
  viewReference = { ...f, spec, data, facts }; return viewReference;
}
function tinyViewTarget(name, reference) {
  const f = phaseFixture(name, reference.data, 'fixture',
    { comparisonView: comparisonViewBinding(), astPaged: true, diagnosticIndex: 84 });
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const basis = authenticateComparisonViewBasis(envelope, () => {}, reference.spec);
  const basisPin = checkpoint(f.base, f.manifest, 'comparison-view-basis', basis, basis.inputs, LIMITS.facts);
  const previous = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
    { ok: true, exitCode: 0, result: basisPin }, 'page-pre-00');
  return { ...f, basis, basisPin, previous };
}
test('virtual v2 pages reproduce the production digest prefix and complete old token bytes with rebased original paths', async () => {
  const data = await tinyViewInput(), pair = pairComparisonFacts(t, data.jobs[0], data.mapping, data.outputs,
    providerMaps(prior.external), data.known, ifBlockRuleBinding(IF_LABEL_RULE.version)), records = [];
  let totalPages = 0;
  for (const side of ['pre', 'post']) {
    let cursor = null, count = 0, bytes = [], lastView;
    while (!cursor?.finished) {
      const work = canonicalWork(8000), parsed = normalizedForensicAst(t, data.jobs[0], side,
        data.mapping, data.outputs, providerMaps(prior.external), work);
      const view = createComparisonView(parsed.ast.program, pair[side], parsed.codePin, work);
      const start = cursor ?? initialComparisonCursor(view, work);
      const page = emitComparisonPage(view, start, work, { ...CANONICAL_PAGES, pageBytes: 128, work: 8000 });
      assert(page.bytes <= 128); assert(page.work.used <= 8000); assert.equal(parsed.parseCount, 1);
      if (count) {
        assert.equal(page.work.categories.viewPrefixByteBlocks ?? 0, 0);
        assert((page.work.categories.canonicalTokenVisits ?? 0) < page.end.tokens);
      }
      bytes.push(page.fragment); cursor = page.end; count++; lastView = view;
      assert(count <= 32);
    }
    const stream = Buffer.concat(bytes), prefix = Buffer.from(IF_LABEL_RULE.version + '\0');
    assert.deepEqual(stream.subarray(0, prefix.length), prefix);
    assert.equal(hash(stream), pair[side].ifComparison.digest);
    lastView.useWork(canonicalWork());
    const oracle = writeStructuralTrace(join(root, 'v2-view-oracle'), side, { program: lastView.root },
      hash(stream.subarray(prefix.length)));
    assert.deepEqual(stream.subarray(prefix.length), completeTraceBytes(oracle));
    records.push({ side, pages: count, bytes: stream.length, sha256: hash(stream), oracle }); totalPages += count;
  }
  assert(totalPages <= CANONICAL_PAGES.pages);
  const identities = await fixture('v2-view-identities', {
    'entry.js': '"use strict";import{ref}from"vue";import{live}from"./leaf.js";export * as ns from"./leaf.js";' +
      'export default live;export const copied=live;export const value=ref(live);export const text="\\u{1f600}";export const re=/a/g;',
    'leaf.js': 'export let live=1;export{live as alias};',
  });
  for (const job of identities.jobs) {
    const pair = pairComparisonFacts(t, job, identities.mapping, identities.outputs, providerMaps(prior.external),
      identities.known, ifBlockRuleBinding(IF_LABEL_RULE.version));
    for (const side of ['pre', 'post']) {
      const budget = canonicalWork(), parsed = normalizedForensicAst(t, job, side, identities.mapping, identities.outputs,
        providerMaps(prior.external), budget), view = createComparisonView(parsed.ast.program, pair[side], parsed.codePin, budget);
      let cursor = initialComparisonCursor(view), pieces = [], count = 0;
      while (!cursor.finished) {
        const page = emitComparisonPage(view, cursor, canonicalWork(), { ...CANONICAL_PAGES, pageBytes: 256 });
        pieces.push(page.fragment); cursor = page.end; count++; assert(count <= CANONICAL_PAGES.pages);
      }
      const stream = Buffer.concat(pieces);
      assert.equal(hash(stream), pair[side].ifComparison.digest);
      records.push({ kind: 'identity-provider-unicode-regex-directive', id: job.id, side,
        pages: count, bytes: stream.length, sha256: hash(stream) });
    }
  }
  const work = canonicalWork(), parsed = normalizedForensicAst(t, data.jobs[0], 'post', data.mapping, data.outputs,
    providerMaps(prior.external), work), view = createComparisonView(parsed.ast.program, pair.post, parsed.codePin, work);
  let cursor = initialComparisonCursor(view), prefixBytes = [];
  while (cursor.prefixOffset < view.prefix.length) {
    const budget = canonicalWork(), page = emitComparisonPage(view, cursor, budget,
      { ...CANONICAL_PAGES, pageBytes: Math.min(7, view.prefix.length - cursor.prefixOffset) });
    assert.equal(page.work.categories.canonicalTokenVisits ?? 0, 0);
    prefixBytes.push(page.fragment); cursor = page.end;
  }
  assert.deepEqual(Buffer.concat(prefixBytes), view.prefix);
  const wrong = structuredClone(cursor); wrong.viewSha256 = '0'.repeat(64);
  assert.throws(() => emitComparisonPage(view, wrong), /COMPARISON_VIEW_CURSOR_BINDING/);
  const partial = initialComparisonCursor(view); partial.stack[0].index = 7;
  assert.throws(() => emitComparisonPage(view, partial, canonicalWork(), { ...CANONICAL_PAGES, pageBytes: 1 }),
    /CANONICAL_CURSOR_POSITION/);
  const badPrefix = initialComparisonCursor(view); badPrefix.prefixOffset = 1;
  assert.throws(() => emitComparisonPage(view, badPrefix), /COMPARISON_VIEW_CURSOR_BINDING/);
  const altered = structuredClone(pair.post);
  altered.ifComparison.wrappers[0].innerLocation.start.index++;
  const { proofSha256, ...proofData } = altered.ifComparison;
  altered.ifComparison.proofSha256 = hash(JSON.stringify(proofData));
  assert.throws(() => createComparisonView(parsed.ast.program, altered, parsed.codePin), /COMPARISON_VIEW_WRAPPER_SOURCE/);
  sampleReceipts.push(pin(json(join(root, 'v2-view-byte-proof.private.json'), { records, totalPages,
    referenceRuleUnchanged: ifBlockRuleBinding(IF_LABEL_RULE.version), prefixBytes: view.prefix.length })));
});
test('v2 view authentication anchors original refused side producers starts wrappers and non-immediate history before parsing', async () => {
  const reference = await tinyViewReference(), envelope = readBatch(reference.base, reference.verified.jobIndex, 0)[0];
  const basis = authenticateComparisonViewBasis(envelope, () => {}, reference.spec);
  assert.deepEqual(basis.hashes, reference.spec.hashes); assert.equal(basis.staticProofComplete, false);
  const preFile = join(reference.base, 'checkpoints/large-00000-pre.json'), original = fs.readFileSync(preFile);
  const reportFile = join(reference.base, 'receipts/phase-000002-large-00000-pre.json'), reportPin = pin(reportFile);
  const row = JSON.parse(original); row.data.producer.sequence = 900;
  fs.writeFileSync(preFile, JSON.stringify(row) + '\n');
  const fake = pin(json(join(reference.base, 'receipts/phase-000900-large-00000-pre.json'),
    { ok: true, exitCode: 0, binding: row.binding, result: pin(preFile) }));
  const resealed = { ...reference.spec, pins: { ...reference.spec.pins,
    'checkpoints/large-00000-pre.json': pin(preFile).sha256 } };
  assert.throws(() => authenticateComparisonViewBasis(envelope, () => {}, resealed), /COMPARISON_VIEW_PRODUCER_CHAIN/);
  assertPin(reportPin); fs.writeFileSync(preFile, original);
  const ancestor = join(reference.base, 'receipts/phase-000001-reuse.json'), held = ancestor + '.preserved';
  fs.renameSync(ancestor, held);
  assert.throws(() => authenticateComparisonViewBasis(envelope, () => {}, reference.spec), /ENOENT/);
  fs.renameSync(held, ancestor);
  assert.throws(() => authenticateComparisonViewBasis(envelope, () => {},
    { ...reference.spec, hashes: { ...reference.spec.hashes, post: '0'.repeat(64) } }), /COMPARISON_VIEW_REFERENCE_PROOF/);
  assert.throws(() => authenticateComparisonViewBasis({ ...envelope, sha256: '0'.repeat(64) }, () => {}, reference.spec),
    /COMPARISON_VIEW_REFERENCE_JOB/);
  const originalVerified = JSON.parse(fs.readFileSync(join(COMPARISON_VIEW_REFERENCE.root, 'checkpoints/verified.json')));
  const realEnvelope = readBatch(COMPARISON_VIEW_REFERENCE.root, originalVerified.data.jobIndex, 10).find(r => r.index === 84);
  const actual = authenticateComparisonViewBasis(realEnvelope);
  assert.deepEqual(actual.hashes, COMPARISON_VIEW_REFERENCE.hashes);
  assert.equal(actual.sides.post.ifComparison.wrapperCount, 10);
  sampleReceipts.push(pin(json(join(root, 'v2-view-authentication-proof.private.json'),
    { tiny: basis, unlinkedProducer: fake, genuineProducerUnchanged: reportPin, actualReference: actual,
      realModuleParsed: false, originalRefusalRemains: true })));
});
test('maintained v2 view dispatcher assembles both measured streams before locating a real residual field without acceptance', async () => {
  const reference = await tinyViewReference(), f = tinyViewTarget('v2-view-pipeline', reference);
  let phase = 'page-pre-00', sequence = 1, previous = f.previous, parses = 0;
  const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
  const reports = [], stages = [];
  while (phase) {
    const result = await executeAuditAttempt(f.base, f.manifest, phase, { sequence: sequence++, previous },
      f.verified, ['page-assemble-pre', 'page-assemble-post', 'page-compare', 'page-proof'].includes(phase) ? null : counted,
      { viewStage(output, manifest, verified, name, tools, observe, number) {
        return runComparisonViewStage(output, manifest, verified, name, tools, observe, number,
          reference.spec, { ...CANONICAL_PAGES, pageBytes: 192 });
      } });
    assert.equal(result.exitCode, 0, result.report.failure?.message);
    reports.push(result.receipt); stages.push(JSON.parse(fs.readFileSync(result.report.result.file)).data);
    previous = result.receipt; phase = result.next; assert(sequence <= CANONICAL_PAGES.pages + 7);
  }
  const proof = stages.at(-1).proof, pages = stages.filter(row => row.index !== undefined);
  assert.equal(parses, pages.length + 2); assert.equal(proof.before.token, '1'); assert.equal(proof.after.token, '2');
  assert.equal(proof.before.nodeKind, 'NumericLiteral'); assert.equal(proof.after.nodeKind, 'NumericLiteral');
  assert.equal(proof.actualWholeHashes.pre.sha256, reference.spec.hashes.pre);
  assert.equal(proof.actualWholeHashes.post.sha256, reference.spec.hashes.post);
  const catalogs = Object.fromEntries(['pre', 'post'].map(side => {
    const rows = pages.filter(row => row.side === side);
    return [side, { pages: rows.map(data => ({ data, pin: pin(join(f.base, 'checkpoints', data.phase + '.json')) })),
      cursor: rows.at(-1).end }];
  }));
  assert.throws(() => assembleCanonicalPages(catalogs, { ...reference.spec.hashes, post: '0'.repeat(64) }),
    /CANONICAL_FINAL_DIGEST/);
  assert.throws(() => assembleCanonicalPages({ ...catalogs, pre: { ...catalogs.pre,
    pages: [catalogs.pre.pages[0], ...catalogs.pre.pages] } }, reference.spec.hashes), /CANONICAL_FINAL_DIGEST/);
  assert.equal(proof.classification, 'V2_COMPARISON_FIRST_FIELD_LOCATED');
  assert.equal(proof.completeCanonicalCoverage, true); assert.equal(proof.completeDifferenceSet, false);
  assert.notDeepEqual(proof.after.path, proof.after.sourcePath);
  for (const [side, event] of [['pre', proof.before], ['post', proof.after]]) {
    const code = fs.readFileSync(event.source.pin.file, 'utf8');
    assert.equal(code.slice(event.location.start.index, event.location.end.index), side === 'pre' ? '1' : '2');
    assert(event.locationSourcePath); assert(event.sourcePath);
  }
  const history = inspectPhaseHistory(f.base, f.manifest);
  assert.equal(history.integrity, true); assert.equal(history.successfulTerminal, true);
  const compile = JSON.parse(fs.readFileSync(join(f.base, 'compile-result.private.json')));
  for (const field of ['staticProofComplete', 'compileAccepted', 'successfulCompilation', 'providerAcceptance', 'browserAcceptance'])
    assert.equal(compile[field], false);
  sampleReceipts.push(pin(json(join(root, 'v2-view-pipeline-proof.private.json'),
    { reports, stages, proof, history, compile, parses, noHostExecveOrUnits: true })));
});
test('v2 view substituted basis page producer and interrupted bounds retain failure before another parser or proof', async () => {
  const reference = await tinyViewReference(), controls = [];
  for (const attack of ['basis-wrapper', 'page-producer900', 'source-bytes']) {
    const f = tinyViewTarget('v2-view-refusal-' + attack, reference);
    let sequence = 1, previous = f.previous, phase = 'page-pre-00';
    if (attack === 'page-producer900') {
      const first = await executeAuditAttempt(f.base, f.manifest, phase, { sequence, previous }, f.verified, t,
        { viewStage: (...args) => runComparisonViewStage(...args, reference.spec, { ...CANONICAL_PAGES, pageBytes: 96 }) });
      assert.equal(first.exitCode, 0); previous = first.receipt; sequence++; phase = first.next;
      const file = join(f.base, 'checkpoints/page-pre-00.json'), row = JSON.parse(fs.readFileSync(file));
      row.data.sequence = 900; fs.writeFileSync(file, JSON.stringify(row) + '\n');
      json(join(f.base, 'receipts/phase-000900-page-pre-00.json'),
        { ok: true, exitCode: 0, binding: row.binding, result: pin(file) });
    } else if (attack === 'basis-wrapper') {
      const file = join(f.base, 'checkpoints/comparison-view-basis.json'), row = JSON.parse(fs.readFileSync(file));
      row.data.sides.post.ifComparison.wrappers.pop(); fs.writeFileSync(file, JSON.stringify(row) + '\n');
    }
    const sourceFile = reference.data.jobs[0].code.file;
    const originalSource = attack === 'source-bytes' ? fs.readFileSync(sourceFile) : null;
    if (originalSource) fs.writeFileSync(sourceFile, Buffer.concat([originalSource, Buffer.from('\n// changed tiny input')]));
    let parses = 0;
    const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
    let result;
    try {
      result = await executeAuditAttempt(f.base, f.manifest, phase, { sequence, previous }, f.verified, counted,
        { viewStage: (...args) => runComparisonViewStage(...args, reference.spec, { ...CANONICAL_PAGES, pageBytes: 96 }) });
    } finally { if (originalSource) fs.writeFileSync(sourceFile, originalSource); }
    assert.equal(result.exitCode, 1); assert.equal(result.next, null); assert.equal(parses, 0);
    assert.match(result.report.failure.code, /COMPARISON_VIEW_REPORT_(?:ANCESTOR|RESULT)|INPUT_PIN_DRIFT/);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints', phase + '.json')), false);
    assertPin(previous); controls.push({ attack, result, parses, genuineIncoming: previous });
  }
  const bounded = tinyViewTarget('v2-view-count-bound', reference);
  let phase = 'page-pre-00', sequence = 1, previous = bounded.previous, result;
  while (phase) {
    result = await executeAuditAttempt(bounded.base, bounded.manifest, phase, { sequence: sequence++, previous },
      bounded.verified, t, { viewStage: (...args) => runComparisonViewStage(...args, reference.spec,
        { ...CANONICAL_PAGES, pageBytes: 16, pages: 2 }) });
    previous = result.receipt; phase = result.next;
  }
  assert.equal(result.exitCode, 1); assert.equal(result.report.failure.code, 'CANONICAL_PAGE_COUNT_BOUND');
  assert.equal(inspectPhaseHistory(bounded.base, bounded.manifest).reason, 'FAILED_TERMINAL');
  assert.equal(fs.existsSync(join(bounded.base, 'checkpoints/page-proof.json')), false);
  const stripped = { ...bounded.manifest }; delete stripped.comparisonView;
  assert.throws(() => storeModuleFact(bounded.base, stripped, bounded.verified,
    readBatch(bounded.base, bounded.verified.jobIndex, 0)[0], reference.facts), /IF_COMPARISON_RULE_SUBSTITUTION/);
  sampleReceipts.push(pin(json(join(root, 'v2-view-refusal-proof.private.json'),
    { controls, firstPageCountFailure: result, bounds: CANONICAL_PAGES, realInputParsed: false })));
});
function completeTraceBytes(trace) {
  const pieces = [];
  for (const page of trace.pages) for (const line of fs.readFileSync(page.file, 'utf8').trim().split('\n')) {
    const row = JSON.parse(line);
    pieces.push(row[0] === 'k' ? JSON.stringify(row[1]) : row[0] === 'v' ? row[1] : row[0]);
  }
  return Buffer.from(pieces.join(''));
}
const orderedExpression = '1===this.sx&&(0===this.shy&&(0===this.shx&&(1===this.sy&&(0===this.tx&&0===this.ty))))';
const orderedSource = `function isIdentity(){return ${orderedExpression};}`;
function newOrderedPair(data, tools = t) {
  const job = data.jobs[0], providers = providerMaps(prior.external);
  const base = pairComparisonFacts(tools, job, data.mapping, data.outputs, providers, data.known,
    ifBlockRuleBinding(IF_LABEL_RULE.version));
  const sides = ['pre', 'post'].map(side => extractOrderedAndSide(tools, job, side, data.mapping, data.outputs, providers, {
    fact: base[side], code: side === 'pre' ? job.code : job.after.output,
    evidence: { fixtureOnly: true, source: side === 'pre' ? job.code : job.after.output,
      proofSha256: base[side].ifComparison.proofSha256 },
  }));
  return { base, pair: compareOrderedAndPair(job, ...sides, base.maps.pre, base.maps.post) };
}
let orderedReference;
async function orderedTinyReference() {
  if (orderedReference) return orderedReference;
  const data = await forensicFixture('ordered-and-reference-input', orderedSource +
    ';function nested(o,i){outer:{if(o)if(i)use();else other();else fallback()}}');
  const program = pin(join(workspace, 'scripts/audit-vue3-materialized-exports.mjs'));
  const f = phaseFixture('ordered-and-reference', data, program.sha256,
    { comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), diagnosticIndex: 0, files: t.auditLoaded() });
  write(join(f.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  const verify = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
    { ok: true, exitCode: 0 }, 'reuse');
  let previous = recordPhaseAttempt(f.base, f.manifest, 'reuse', { sequence: 1, previous: verify },
    { ok: true, exitCode: 0 }, 'large-00000-pre');
  for (const [i, side] of ['pre', 'post', 'pre-map', 'post-map', 'pair'].entries()) {
    const result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-' + side,
      { sequence: i + 2, previous }, f.verified, t);
    assert.equal(result.exitCode, side === 'pair' ? 1 : 0, result.report.failure?.message); previous = result.receipt;
  }
  const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false,
    compileStatus: 'FAILED', fixtureOnlyNoHostUnitCreated: true };
  json(join(f.base, 'final.private.json'), cleanup); completeFinalization(f.base, cleanup, rehashLedger(f.base));
  const facts = JSON.parse(fs.readFileSync(join(f.base, 'module-facts/00000.json'))).facts;
  const names = ['executor.private.mjs', 'build-inputs.private.json', 'checkpoints/verified.json',
    ...['pre', 'post', 'pre-map', 'post-map', 'pair'].map(side => 'checkpoints/large-00000-' + side + '.json'),
    'module-facts/00000.json', 'phase-terminal.private.json', 'final.private.json', 'audit-final.private.json'];
  const spec = { ...COMPARISON_VIEW_REFERENCE, root: f.base, index: 0, rule: f.manifest.comparisonRule,
    hashes: { pre: facts.pre.ifComparison.digest, post: facts.post.ifComparison.digest },
    rawHashes: { pre: facts.pre.astHash, post: facts.post.astHash },
    pins: Object.fromEntries(names.map(name => [name, pin(join(f.base, name)).sha256])) };
  return orderedReference = { ...f, spec };
}
function orderedTarget(name, reference, extra = {}, builder = 'fixture') {
  const f = phaseFixture(name, reference.data, builder, {
    comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), orderedAndRule: orderedAndRuleBinding(), diagnosticIndex: 0, ...extra,
  });
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const retained = authenticateComparisonViewBasis(envelope, () => {}, reference.spec);
  const start = beginPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null });
  const basis = checkpoint(f.base, f.manifest, 'ordered-and-basis', { rule: f.manifest.orderedAndRule, retained,
    producer: { phase: 'verify', sequence: 0, start } }, retained.inputs, LIMITS.facts);
  const verify = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null, start },
    { ok: true, exitCode: 0, result: basis }, 'reuse');
  const previous = recordPhaseAttempt(f.base, f.manifest, 'reuse', { sequence: 1, previous: verify },
    { ok: true, exitCode: 0 }, extra.orderedReferenceProtocol ? 'reference-00000' : 'large-00000-pre');
  return { ...f, previous, basis };
}
test('ordered numeric-member AND preserves exact frozen printer cause raw and v2 refusal while its whole tiny digest matches', async () => {
  await tools();
  assert.equal(ifBlockRuleBinding(IF_LABEL_RULE.version).implementationSha256,
    '05f0ab777be3f8a12b34672adef1714357671372c28b2a47c909860ea79f0e7a');
  assert.equal(comparisonViewBinding().implementationSha256,
    '7ac1015f3fbac03fb32937eca5c99f593f5ae18f12bb4c5417a756f4b9816bf8');
  const data = await forensicFixture('ordered-and-printer', orderedSource), { base, pair } = newOrderedPair(data);
  assert.equal(base.accepted, false); assert.notEqual(base.pre.astHash, base.post.astHash);
  assert.notEqual(base.pre.ifComparison.digest, base.post.ifComparison.digest);
  assert.equal(pair.accepted, true); assert.equal(pair.rawControl.accepted, false);
  assert.equal(pair.comparisonDecision.mode, 'REFUSED');
  assert(pair.rawControl.postFindings.some(row => row.code === 'NON_SPECIFIER_AST_DIFFERENCE'));
  assert.equal(pair.pre.orderedAndComparison.digest, pair.post.orderedAndComparison.digest);
  assert.equal(pair.pre.orderedAndComparison.chainCount, 1);
  assert.equal(pair.pre.orderedAndComparison.chains[0].leaves.length, 6);
  assert.equal(pair.pre.ifComparisonExecution.parseCalls, 1); assert.equal(pair.post.ifComparisonExecution.parseCalls, 1);
  assert.equal(pair.pre.ifComparisonExecution.retainedV2Digest, true);
  const leaves = side => pair[side].orderedAndComparison.chains[0].leaves.map(row => row.sha256);
  assert.deepEqual(leaves('pre'), leaves('post'));
  assert.notDeepEqual(pair.pre.orderedAndComparison.chains[0].leaves.map(row => row.actualPath),
    pair.post.orderedAndComparison.chains[0].leaves.map(row => row.actualPath));
  for (const side of ['pre', 'post']) {
    const proof = validateOrderedAndProof(pair[side]);
    assert(proof.work.used < 750000); assert(proof.work.categories.wholeDigestByteBlocks > 0);
    assert(proof.work.categories.leafDigestByteBlocks > 0);
    assert(proof.work.categories['v2Eligibility.observerCallbacks'] > 0);
  }
  sampleReceipts.push(pin(json(join(root, 'ordered-and-printer-proof.private.json'),
    { base, pair, actualFrozenOutput: pin(data.jobs[0].after.output.file), rule: orderedAndRuleBinding(),
      realModuleDigestsMeasured: false })));
});
test('ordered AND exact value abrupt identity getter call receiver and repeated-read controls cover same-operator association without broader admission', () => {
  const context = vm.createContext(Object.create(null));
  const compile = expression => vm.runInContext(`(function(read){"use strict";return ${expression};})`, context);
  const three = [compile('read(0)&&(read(1)&&read(2))'), compile('(read(0)&&read(1))&&read(2)')];
  const six = [compile('read(0)&&(read(1)&&(read(2)&&(read(3)&&(read(4)&&read(5)))))'),
    compile('read(0)&&read(1)&&read(2)&&read(3)&&read(4)&&read(5)'),
    compile('(read(0)&&read(1))&&((read(2)&&read(3))&&(read(4)&&read(5)))')];
  const sentinel = {}, object = {}, array = [], symbol = Symbol('ordered-value');
  const uncoercible = { [Symbol.toPrimitive]() { assert.fail('UNEXPECTED_COERCION'); } };
  const pool = [undefined, null, false, 0, -0, NaN, '', 0n, true, 1, -1, 1n, 'value', symbol, object, array, uncoercible, new Boolean(false)];
  function observation(fn, values, throwAt) {
    const trace = [];
    try { return { value: fn(index => { trace.push(index); if (index === throwAt) throw sentinel; return values[index]; }),
      trace, thrown: null }; }
    catch (thrown) { return { value: undefined, trace, thrown }; }
  }
  function same(a, b) { assert(Object.is(a.value, b.value)); assert.equal(a.thrown, b.thrown); assert.deepEqual(a.trace, b.trace); }
  let triples = 0, sixCases = 0, getters = 0, repeated = 0, calls = 0;
  for (const a of pool) for (const b of pool) for (const c of pool) for (const at of [-1, 0, 1, 2]) {
    same(observation(three[0], [a, b, c], at), observation(three[1], [a, b, c], at)); triples++;
  }
  for (const value of pool) for (let index = 0; index < 6; index++) for (const at of [-1, 0, 1, 2, 3, 4, 5]) {
    const values = [object, symbol, 1n, uncoercible, array, true]; values[index] = value;
    const first = observation(six[0], values, at);
    for (const fn of six.slice(1)) { same(first, observation(fn, values, at)); sixCases++; }
  }
  const fn = expression => vm.runInContext(`(function(){"use strict";return ${expression};})`, context);
  const coord = [fn(orderedExpression), fn('1===this.sx&&0===this.shy&&0===this.shx&&1===this.sy&&0===this.tx&&0===this.ty')];
  function access(run, values, at, keys, isCall = false) {
    const trace = [], receiver = {}; let reads = 0;
    for (const key of new Set(keys)) Object.defineProperty(receiver, key, { get() {
      if (isCall) {
        trace.push('get:' + key);
        return function () { assert.equal(this, receiver); return take(key); };
      }
      return take(key);
    } });
    function take(key) { const index = reads++; trace.push(key); if (index === at) throw sentinel; return values[index]; }
    try { return { value: run.call(receiver), trace, thrown: null }; }
    catch (thrown) { return { value: undefined, trace, thrown }; }
  }
  for (const value of pool) for (let index = 0; index < 6; index++) for (const at of [-1, 0, 1, 2, 3, 4, 5]) {
    const values = [1, 0, 0, 1, 0, 0]; values[index] = value;
    same(access(coord[0], values, at, ['sx', 'shy', 'shx', 'sy', 'tx', 'ty']),
      access(coord[1], values, at, ['sx', 'shy', 'shx', 'sy', 'tx', 'ty'])); getters++;
  }
  const repeat = [fn('this.value&&(this.value&&this.value)'), fn('this.value&&this.value&&this.value')];
  const call = [fn('this.read()&&(this.read()&&this.read())'), fn('this.read()&&this.read()&&this.read()')];
  for (const value of pool) for (let index = 0; index < 3; index++) for (const at of [-1, 0, 1, 2]) {
    const values = [object, symbol, 1n]; values[index] = value;
    same(access(repeat[0], values, at, ['value']), access(repeat[1], values, at, ['value'])); repeated++;
    same(access(call[0], values, at, ['read'], true), access(call[1], values, at, ['read'], true)); calls++;
  }
  const negatives = [
    ['read(0)&&(read(1)||read(2))', '(read(0)&&read(1))||read(2)', [0, false, object]],
    ['read(0)&&read(1)', 'read(0)||read(1)', [0, object]],
    ['read(0)&&read(1)&&read(2)', 'read(1)&&read(0)&&read(2)', [object, symbol, 1]],
    ['read(0)&&read(0)', 'read(0)', [object]],
    ['read(0)-(read(1)-read(2))', '(read(0)-read(1))-read(2)', [8, 3, 1]],
    ['read(0)+(read(1)+read(2))', '(read(0)+read(1))+read(2)', [1e16, -1e16, 1]],
    ['read(0)&&read(1)', 'read(0)&&read(2)', [object, symbol, array]],
    ['read(0)&&1', 'read(0)&&2', [object]],
  ].map(([before, after, values]) => {
    const a = observation(compile(before), values, -1), b = observation(compile(after), values, -1);
    assert(!Object.is(a.value, b.value) || a.thrown !== b.thrown || !equalTrace(a.trace, b.trace)); return { before, after };
  });
  function equalTrace(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  assert.throws(() => vm.runInContext('(null?.a).b', context));
  assert.equal(vm.runInContext('null?.a.b', context), undefined);
  assert.equal(triples + sixCases + getters + repeated + calls, 26028);
  sampleReceipts.push(pin(json(join(root, 'ordered-and-vm-proof.private.json'),
    { triples, sixCases, getters, repeated, calls, negatives, optionalBoundaryDistinct: true,
      exactObjectIsAndThrownSentinelIdentity: true, callsAreNotAdmittedByCandidate: true })));
});
test('ordered AND preserves changed fields operators sequence repetition unsupported calls mixed optional arithmetic and unknown spine fields', async () => {
  const controls = [];
  const before = '1===this.a&&(2===this.b&&3===this.c)';
  for (const [index, expression] of [
    '1===this.a&&(2===this.b||3===this.c)', '1===this.a||(2===this.b&&3===this.c)',
    '2===this.b&&(1===this.a&&3===this.c)', '1===this.a&&3===this.c',
    '1===this.a&&(2===this.b&&(2===this.b&&3===this.c))',
    '1==this.a&&(2===this.b&&3===this.c)', '4===this.a&&(2===this.b&&3===this.c)',
    '1===this.changed&&(2===this.b&&3===this.c)', '1===this["a"]&&(2===this.b&&3===this.c)',
    '1===this?.a&&(2===this.b&&3===this.c)', '1===other.a&&(2===this.b&&3===this.c)',
    '1===this.a()&&(2===this.b&&3===this.c)', '1===this.holder.a&&(2===this.b&&3===this.c)',
    'this.a===1&&(2===this.b&&3===this.c)',
  ].entries()) {
    const data = await forensicFixture('ordered-and-negative-' + index, `function check(){return ${before}}`,
      `function check(){return ${expression}}`);
    const result = newOrderedPair(data);
    assert.equal(result.pair.accepted, false); assert.notEqual(result.pair.pre.orderedAndComparison.digest,
      result.pair.post.orderedAndComparison.digest); controls.push(result);
  }
  for (const [index, [a, b]] of [
    ['this.read()&&(this.read()&&this.read())', 'this.read()&&this.read()&&this.read()'],
    ['1===this.a&&(2===this.b||3===this.c)', '(1===this.a&&2===this.b)||3===this.c'],
    ['this.a-(this.b-this.c)', '(this.a-this.b)-this.c'],
    ['this.a+(this.b+this.c)', '(this.a+this.b)+this.c'],
    ['(this?.a).b', 'this?.a.b'],
  ].entries()) {
    const data = await forensicFixture('ordered-and-unsupported-' + index, `function check(){return ${a}}`,
      `function check(){return ${b}}`);
    const result = newOrderedPair(data);
    assert.equal(result.pair.accepted, false);
    assert.equal(result.pair.pre.orderedAndComparison.chainCount, 0);
    controls.push(result);
  }
  const unknown = await forensicFixture('ordered-and-unknown-field', `function check(){return ${before}}`);
  const mutatedTools = { ...t, babel: { ...t.babel, parseSync(...args) {
    const ast = t.babel.parseSync(...args);
    ast.program.body[0].body.body[0].argument.unknownSemanticField = args[1].filename === unknown.jobs[0].code.file ? 'left' : 'right';
    return ast;
  } } };
  const changed = newOrderedPair(unknown, mutatedTools);
  assert.equal(changed.pair.accepted, false);
  assert.equal(changed.pair.pre.orderedAndComparison.chainCount, 0);
  assert(changed.pair.pre.orderedAndComparison.unsupported.UNKNOWN_SPINE_FIELDS);
  const positive = await forensicFixture('ordered-and-arbitrary-values',
    'function check(){return 7.25===this.alpha&&(123===this.beta&&7.25===this.alpha)}');
  const repeated = newOrderedPair(positive);
  assert.equal(repeated.pair.accepted, true);
  const leaves = repeated.pair.pre.orderedAndComparison.chains[0].leaves;
  assert.equal(leaves.length, 3); assert.equal(leaves[0].sha256, leaves[2].sha256);
  const parts = [];
  for (let start = 0; start < controls.length; start += 10) {
    const file = json(join(root, `ordered-and-negative-part-${parts.length}.private.json`), controls.slice(start, start + 10));
    assert(fs.statSync(file).size <= LIMITS.facts); parts.push(pin(file)); sampleReceipts.push(pin(file));
  }
  sampleReceipts.push(pin(json(join(root, 'ordered-and-negative-proof.private.json'),
    { parts, controls: controls.length, changed, repeated, noPropertyNameOrValueWhitelist: true })));
});
test('maintained ordered AND reduced CLI stages retain old refusal and authenticated new proofs through pair store read and static-only finalization', async () => {
  const reference = await orderedTinyReference(), f = orderedTarget('ordered-and-stages', reference);
  let previous = f.previous; const results = [];
  for (const [index, side] of ['pre', 'post', 'pre-map', 'post-map', 'pair'].entries()) {
    const phase = 'large-00000-' + side, args = phaseArguments(f.base, { ...f.manifest, node: prior.node }, phase,
      { sequence: index + 2, previous });
    const parsed = parseAuditArguments(args.slice(3)), attempt = phaseAttemptFromArguments(parsed);
    assert.equal(attempt.previous.bytes, undefined);
    const result = await executeAuditAttempt(f.base, f.manifest, phase, attempt, f.verified, t);
    assert.equal(result.exitCode, 0, result.report.failure?.message);
    results.push(result); previous = result.receipt;
  }
  assert.equal(results.at(-1).next, null);
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const stored = readModuleFact(f.base, f.manifest, f.verified, envelope);
  assert.equal(stored.facts.accepted, true);
  assert.equal(stored.facts.comparisonDecision.mode, 'REFUSED');
  assert.equal(stored.facts.rawControl.accepted, false);
  assert(stored.facts.post.orderedAndComparison.wrappers.length > 0);
  assert.equal(stored.facts.pre.orderedAndComparison.chains.length, 1);
  const compile = JSON.parse(fs.readFileSync(join(f.base, 'compile-result.private.json')));
  assert.equal(compile.staticProofComplete, false); assert.equal(compile.compileAccepted, false);
  assert.throws(() => finishFacts(f.base, f.manifest, f.verified), /ORDERED_AND_DIAGNOSTIC_ONLY/);
  const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false, compileStatus: 'STATIC_EXPORT_AUDIT_ONLY' };
  json(join(f.base, 'final.private.json'), cleanup);
  const final = completeFinalization(f.base, cleanup, rehashLedger(f.base));
  assert.equal(final.staticProofComplete, false); assert.equal(final.phaseHistory.chain.count, 7);
  assert(parseAuditArguments(['--ordered-and-comparison'])['ordered-and-comparison']);
  sampleReceipts.push(pin(json(join(root, 'ordered-and-stages-proof.private.json'),
    { results, stored, final, noHostExecveIsolationOrUnits: true, factBytes: stored.pin.bytes })));
});
test('ordered AND stage producer proof context source map and legacy downgrade attacks refuse before acceptance', async () => {
  const reference = await orderedTinyReference(), controls = [];
  for (const attack of ['producer900', 'non-immediate', 'basis', 'source', 'map']) {
    const f = orderedTarget('ordered-and-attack-' + attack, reference);
    const first = await executeAuditAttempt(f.base, f.manifest, 'large-00000-pre',
      { sequence: 2, previous: f.previous }, f.verified, t);
    assert.equal(first.exitCode, 0, first.report.failure?.message);
    let restore = () => {};
    if (attack === 'producer900') {
      const file = join(f.base, 'checkpoints/large-00000-pre.json'), row = JSON.parse(fs.readFileSync(file));
      row.data.producer.sequence = 900; fs.writeFileSync(file, JSON.stringify(row) + '\n');
      json(join(f.base, 'receipts/phase-000900-large-00000-pre.json'),
        { ok: true, exitCode: 0, binding: row.binding, result: pin(file) });
    } else if (attack === 'non-immediate') {
      const file = join(f.base, 'phase-starts/start-000000-verify.json'), original = fs.readFileSync(file);
      fs.writeFileSync(file, Buffer.concat([original, Buffer.from(' ')])); restore = () => fs.writeFileSync(file, original);
    } else {
      const file = attack === 'basis' ? f.basis.file :
        attack === 'source' ? reference.data.jobs[0].code.file : reference.data.jobs[0].after.map.file;
      const original = fs.readFileSync(file);
      fs.writeFileSync(file, Buffer.concat([original, Buffer.from(' ')])); restore = () => fs.writeFileSync(file, original);
    }
    let parses = 0, result = null, failure = null;
    const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
    try { result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-post',
      { sequence: 3, previous: first.receipt }, f.verified, counted); }
    catch (error) { failure = { code: error.code, message: error.message }; }
    finally { restore(); }
    assert.equal(parses, 0); assert(result?.exitCode === 1 || failure);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/large-00000-post.json')), false);
    assertPin(first.receipt); controls.push({ attack, result, failure, parses });
  }
  const f = orderedTarget('ordered-and-read-attacks', reference);
  let previous = f.previous;
  for (const [i, side] of ['pre', 'post', 'pre-map', 'post-map', 'pair'].entries()) {
    const result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-' + side,
      { sequence: i + 2, previous }, f.verified, t);
    assert.equal(result.exitCode, 0, result.report.failure?.message); previous = result.receipt;
  }
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const file = join(f.base, 'module-facts/00000.json'), bytes = fs.readFileSync(file);
  const original = JSON.parse(bytes), mutations = [
    row => { delete row.facts.pre.orderedAndComparison; },
    row => { delete row.facts.post.orderedAndComparison; },
    row => { delete row.facts.pre.orderedAndComparison; delete row.facts.post.orderedAndComparison; },
    row => { delete row.facts.rawControl; },
    row => { row.facts.pre.orderedAndComparison.rule.domain = 'foreign'; },
    row => { row.context.orderedAndRule.implementationSha256 = '0'.repeat(64); },
    row => { row.facts.pre.retainedV2.producer.sha256 = '0'.repeat(64); },
    row => {
      for (const side of ['pre', 'post']) { delete row.facts[side].orderedAndComparison;
        delete row.facts[side].ifComparison; delete row.facts[side].retainedV2; }
      delete row.facts.rawControl; delete row.facts.comparisonDecision; delete row.facts.orderedAndDecision;
      row.facts.post.astHash = row.facts.pre.astHash; row.facts.accepted = true; row.inputs = []; row.provenance = {};
    },
  ];
  for (const [i, mutate] of mutations.entries()) {
    const row = structuredClone(original); mutate(row); row.factsSha256 = hash(JSON.stringify(row.facts));
    fs.writeFileSync(file, JSON.stringify(row) + '\n');
    assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope),
      /ORDERED_AND_|IF_COMPARISON_|MODULE_FACT_BINDING/);
    controls.push({ attack: 'resealed-read-' + i, refused: true });
  }
  fs.writeFileSync(file, bytes);
  const missing = structuredClone(original.facts); delete missing.pre.orderedAndComparison;
  assert.throws(() => storeModuleFact(f.base, f.manifest, f.verified, envelope, missing, original.inputs, original.provenance),
    /ORDERED_AND_PROOF_REQUIRED/);
  const stripped = { ...f.manifest }; delete stripped.orderedAndRule;
  assert.throws(() => readModuleFact(f.base, stripped, f.verified, envelope), /IF_COMPARISON_RULE_SUBSTITUTION/);
  const unknown = { ...f.manifest, orderedAndRule: { ...f.manifest.orderedAndRule, version: 'unknown' } };
  assert.throws(() => readModuleFact(f.base, unknown, f.verified, envelope), /IF_COMPARISON_RULE_SUBSTITUTION/);
  const budget = canonicalWork(20);
  assert.throws(() => extractOrderedAndSide(t, reference.data.jobs[0], 'pre', reference.data.mapping, reference.data.outputs,
    providerMaps(prior.external), { fact: JSON.parse(fs.readFileSync(join(reference.base, 'module-facts/00000.json'))).facts.pre,
      code: reference.data.jobs[0].code, evidence: {} }, budget), /CANONICAL_WORK_BOUND/);
  sampleReceipts.push(pin(json(join(root, 'ordered-and-attack-proof.private.json'), { controls, lowWorkRefused: true })));
});
test('ordered AND preserves authenticated complete and partial old raw-equal reuse and refuses changed legacy receipts under the new context', async () => {
  await tools();
  const records = [], data = await fixture('ordered-and-legacy-input', {
    'entry.js': 'export{value}from"./leaf.js";', 'leaf.js': 'export const value=1;',
  });
  for (const prefix of [1, 2]) {
    const source = await reuseFixture('ordered-and-legacy-' + prefix, prefix, data);
    const f = phaseFixture('ordered-and-legacy-target-' + prefix, data, 'fixture', {
      comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), orderedAndRule: orderedAndRuleBinding(),
      reuseAudit: source.spec.root, diagnosticIndex: 0,
    });
    const verify = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
      { ok: true, exitCode: 0 }, 'reuse');
    const reused = await executeAuditAttempt(f.base, f.manifest, 'reuse', { sequence: 1, previous: verify },
      f.verified, t, { reuseStage: (...args) => reuseVerifiedPrefix(...args, source.spec) });
    assert.equal(reused.exitCode, 0, reused.report.failure?.message);
    const terminal = recordPhaseAttempt(f.base, f.manifest, 'large-00000-pre',
      { sequence: 2, previous: reused.receipt }, { ok: false, exitCode: 1,
        failure: { code: 'FIXTURE_STOP_BEFORE_ANY_NEW_PARSE' } }, null);
    for (const envelope of readBatch(f.base, f.verified.jobIndex, 0).slice(0, prefix)) {
      const saved = readModuleFact(f.base, f.manifest, f.verified, envelope);
      const original = JSON.parse(fs.readFileSync(join(source.base, 'module-facts',
        String(envelope.index).padStart(5, '0') + '.json')));
      assert.equal(JSON.stringify(saved.facts), JSON.stringify(original.facts));
      assert.equal(saved.provenance.comparisonReuse.mode, 'LEGACY_RAW_EQUAL_ONLY');
      assert.equal(saved.provenance.comparisonReuse.newDigestComputed, false);
      assert.equal(saved.facts.pre.orderedAndComparison, undefined);
    }
    const first = readBatch(f.base, f.verified.jobIndex, 0)[0];
    const file = join(source.base, 'module-facts/00000.json'), bytes = fs.readFileSync(file);
    const altered = JSON.parse(bytes); altered.facts.accepted = false;
    fs.writeFileSync(file, JSON.stringify(altered) + '\n');
    assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, first), /INPUT_PIN_DRIFT/);
    fs.writeFileSync(file, bytes);
    records.push({ prefix, reused, terminal, legacyPayloadsPreserved: true, alteredOldReceiptRefused: true });
  }
  sampleReceipts.push(pin(json(join(root, 'ordered-and-legacy-proof.private.json'), records)));
});
test('ordered AND balanced nested associations leaf provenance and actual UTF8 receipt and observation bounds remain explicit', async () => {
  const exact = join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r4');
  const consumed = fs.existsSync(exact) ? pin(join(exact, 'executor.private.mjs')) : null;
  validateOrderedAndOptions(exact, { orderedAndComparison: true, diagnosticIndex: 84 });
  for (const options of [
    { diagnosticIndex: 85 }, { comparisonRule: IF_LABEL_RULE.version }, { comparisonView: true },
    { astPaged: true }, { astForensic: true }, { astRefinement: true },
  ]) assert.throws(() => validateOrderedAndOptions(exact, { orderedAndComparison: true, diagnosticIndex: 84, ...options }),
    /EXACT_ORDERED_AND_OUTPUT_TARGET/);
  assert.throws(() => validateOrderedAndOptions(exact.replace('r4', 'r3'),
    { orderedAndComparison: true, diagnosticIndex: 84 }), /EXACT_ORDERED_AND_OUTPUT_TARGET/);
  if (consumed) assertPin(consumed);
  const forms = [
    '1===this.a&&(2===this.b&&(3===this.c&&4===this.d))',
    '(1===this.a&&2===this.b)&&(3===this.c&&4===this.d)',
    '((1===this.a&&2===this.b)&&3===this.c)&&4===this.d',
  ];
  let expected = null; const records = [];
  for (const [index, expression] of forms.entries()) {
    const data = await forensicFixture('ordered-and-balanced-' + index, `function check(){return ${expression}}`);
    const { pair } = newOrderedPair(data);
    assert.equal(pair.accepted, true); const proof = pair.pre.orderedAndComparison;
    if (expected) assert.equal(proof.digest, expected); expected = proof.digest;
    records.push(pair);
  }
  const data = await forensicFixture('ordered-and-bounds', orderedSource), { pair } = newOrderedPair(data);
  const flags = [];
  for (const [index, flag] of ['optional', 'unknownMemberField'].entries()) {
    const data = await forensicFixture('ordered-and-member-flag-' + index, orderedSource);
    const tools = { ...t, babel: { ...t.babel, parseSync(...args) {
      const ast = t.babel.parseSync(...args);
      let leaf = ast.program.body[0].body.body[0].argument;
      while (leaf.type === 'LogicalExpression') leaf = leaf.left;
      leaf.right[flag] = args[1].filename === data.jobs[0].code.file ? false : true;
      return ast;
    } } };
    const result = newOrderedPair(data, tools);
    assert.equal(result.pair.accepted, false);
    assert.notEqual(result.pair.pre.orderedAndComparison.digest, result.pair.post.orderedAndComparison.digest);
    flags.push({ flag, pair: result.pair });
  }
  const altered = structuredClone(pair.pre);
  const chain = altered.orderedAndComparison.chains[0];
  [chain.leaves[0], chain.leaves[1]] = [chain.leaves[1], chain.leaves[0]];
  const { proofSha256, ...rest } = altered.orderedAndComparison;
  altered.orderedAndComparison.proofSha256 = hash(JSON.stringify(rest));
  assert.throws(() => validateOrderedAndProof(altered), /ORDERED_AND_LEAF_ORDER/);
  const bare = structuredClone(pair.pre); delete bare.orderedAndComparison.rule;
  assert.throws(() => validateOrderedAndProof(bare), /ORDERED_AND_PROOF_REQUIRED/);
  const metrics = structuredClone(pair.pre); metrics.orderedAndComparison.work.used = 750001;
  const { proofSha256: oldSha, ...bad } = metrics.orderedAndComparison;
  metrics.orderedAndComparison.proofSha256 = hash(JSON.stringify(bad));
  assert.throws(() => validateOrderedAndProof(metrics), /ORDERED_AND_PROOF_BOUND/);
  const tooMany = await forensicFixture('ordered-and-many-leaves', 'function check(){return ' +
    Array.from({ length: ORDERED_AND_RULE.leaves + 1 }, (_, i) => `${i}===this.value`).join('&&') + '}');
  const countResult = newOrderedPair(tooMany);
  assert.equal(countResult.pair.pre.orderedAndComparison.chainCount, 0);
  assert.equal(countResult.pair.pre.orderedAndComparison.unsupported.LEAF_COUNT_UNSUPPORTED, 1);
  const huge = { ...pair, compactUnicode: '中'.repeat(Math.floor(LIMITS.facts / 3)) };
  assert.throws(() => serializeReceipt(huge, LIMITS.facts, 'COMPACT_FACT_BYTE_BOUND'), /COMPACT_FACT_BYTE_BOUND/);
  const text = serializeReceipt(pair, LIMITS.facts, 'COMPACT_FACT_BYTE_BOUND');
  assert(text.endsWith('\n')); assert(Buffer.byteLength(text) <= LIMITS.facts);
  sampleReceipts.push(pin(json(join(root, 'ordered-and-bounds-proof.private.json'),
    { records, flags, countResult, compactUtf8LfBytes: Buffer.byteLength(text), version: orderedAndRuleBinding() })));
});
let partitionReference;
async function heavyPartitionReference() {
  if (partitionReference) return partitionReference;
  const original = await orderedTinyReference();
  const heavy = pin(write(join(original.base, 'heavy-reference.private.json'), '{}' + ' '.repeat(2 * 1024 ** 2 - 2)));
  return partitionReference = { ...original, heavy,
    data: { ...original.data, known: new Map([...original.data.known, [heavy.file, heavy]]) },
    spec: { ...original.spec, pins: { ...original.spec.pins, 'heavy-reference.private.json': heavy.sha256 } } };
}
function partitionTarget(name, reference) {
  return orderedTarget(name, reference, { orderedReferenceProtocol: orderedReferenceProtocolBinding() });
}
function countHeavyReads(file, run) {
  const original = fs.readSync; let bytes = 0;
  fs.readSync = function (fd, ...args) {
    const n = Reflect.apply(original, this, [fd, ...args]);
    try { if (fs.readlinkSync('/proc/self/fd/' + fd) === file) bytes += n; } catch {}
    return n;
  };
  return Promise.resolve().then(run).then(value => ({ value, bytes })).finally(() => { fs.readSync = original; });
}
let partitionSuccess;
test('partitioned reference validates actual heavy bytes in its own ancestor phase and keeps frozen v3 digests through CLI pair and finalization', async () => {
  const reference = await heavyPartitionReference(), f = partitionTarget('partition-complete', reference);
  let phase = 'reference-00000', sequence = 2, previous = f.previous, parses = 0;
  const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
  const rows = [];
  while (phase) {
    const args = phaseArguments(f.base, { ...f.manifest, node: prior.node }, phase, { sequence, previous });
    const attempt = phaseAttemptFromArguments(parseAuditArguments(args.slice(3)));
    const observed = await countHeavyReads(reference.heavy.file, () =>
      executeAuditAttempt(f.base, f.manifest, phase, attempt, f.verified, counted));
    const result = observed.value;
    assert.equal(result.exitCode, 0, result.report.failure?.message);
    if (phase === 'reference-00000') assert.equal(observed.bytes, reference.heavy.bytes);
    if (['large-00000-pre', 'large-00000-post'].includes(phase)) assert.equal(observed.bytes, 0);
    rows.push({ phase, heavyBytesRead: observed.bytes, result });
    previous = result.receipt; phase = result.next; sequence++;
  }
  assert.equal(parses, 2); assert.equal(rows.length, 6);
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const stored = readModuleFact(f.base, f.manifest, f.verified, envelope);
  const frozen = await import(pathToFileURL(join(workspace,
    '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r4/executor.private.mjs')));
  assert.deepEqual(frozen.orderedAndRuleBinding(), orderedAndRuleBinding());
  for (const side of ['pre', 'post']) {
    const original = JSON.parse(fs.readFileSync(join(reference.base, 'module-facts/00000.json'))).facts[side];
    const current = stored.facts[side];
    const old = frozen.extractOrderedAndSide(t, reference.data.jobs[0], side, reference.data.mapping, reference.data.outputs,
      providerMaps(prior.external), { fact: original, code: side === 'pre' ? reference.data.jobs[0].code :
        reference.data.jobs[0].after.output, evidence: current.retainedV2 });
    assert.equal(old.orderedAndComparison.digest, current.orderedAndComparison.digest);
    assert.equal(old.orderedAndComparison.bytes, current.orderedAndComparison.bytes);
    assert.equal(JSON.stringify(old.orderedAndComparison.chains), JSON.stringify(current.orderedAndComparison.chains));
    assert.equal(current.ifComparison.proofSha256, original.ifComparison.proofSha256);
  }
  assert.equal(stored.facts.accepted, true); assert.equal(stored.facts.rawControl.accepted, false);
  assert.equal(stored.facts.comparisonDecision.mode, 'REFUSED');
  const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false, compileStatus: 'STATIC_EXPORT_AUDIT_ONLY' };
  json(join(f.base, 'final.private.json'), cleanup);
  const final = completeFinalization(f.base, cleanup, rehashLedger(f.base));
  assert.equal(final.staticProofComplete, false); assert.equal(final.phaseHistory.chain.count, 8);
  const compile = JSON.parse(fs.readFileSync(join(f.base, 'compile-result.private.json')));
  assert.equal(compile.providerAcceptance, false); assert.equal(compile.browserAcceptance, false);
  partitionSuccess = { ...f, rows, stored, final, parses };
  sampleReceipts.push(pin(json(join(root, 'partition-phase-proof.private.json'), {
    rows, stored, final, parses, heavy: reference.heavy, noHostExecveOrUnits: true,
  })));
});
test('partition stream leaf bytes have an independent frozen token-tracer oracle and all old semantic bindings stay exact', async () => {
  const data = await forensicFixture('partition-oracle', orderedSource), pair = newOrderedPair(data).pair;
  const { ast } = captureFixtureAst(data, 'pre'), leaves = [];
  t.babel.traverse(ast, { BinaryExpression(path) { leaves.push(path.node); } });
  assert.equal(leaves.length, 6);
  const encodedLeaves = leaves.map((leaf, index) => {
    const expected = pair.pre.orderedAndComparison.chains[0].leaves[index];
    const trace = writeStructuralTrace(join(root, 'partition-leaf-oracle-' + index), 'pre', { program: leaf }, expected.sha256);
    const bytes = completeTraceBytes(trace);
    assert.equal(bytes.length, expected.canonicalBytes); assert.equal(hash(bytes), expected.sha256);
    sampleReceipts.push(...trace.pages); return bytes;
  });
  const sentinel = t.babel.types.stringLiteral('PARTITION_ORACLE_ONLY');
  ast.program.body[0].body.body[0].argument = sentinel;
  const facts = extractFacts({ ...t.babel, parseSync() { return ast; } }, orderedSource, data.jobs[0].id,
    data.jobs[0].code.file, () => null);
  const trace = writeStructuralTrace(join(root, 'partition-whole-oracle'), 'pre', ast, facts.astHash);
  const whole = completeTraceBytes(trace), marker = Buffer.from('{"type""StringLiteral""value""PARTITION_ORACLE_ONLY"}');
  const offset = whole.indexOf(marker);
  assert(offset >= 0); assert.equal(whole.indexOf(marker, offset + 1), -1);
  const oracle = Buffer.concat([Buffer.from(ORDERED_AND_RULE.version + '\0'), whole.subarray(0, offset),
    Buffer.from('@' + ORDERED_AND_RULE.domain + '['), ...encodedLeaves, Buffer.from(']'),
    whole.subarray(offset + marker.length)]);
  assert.equal(hash(oracle), pair.pre.orderedAndComparison.digest);
  assert.equal(oracle.length, pair.pre.orderedAndComparison.bytes);
  assert.equal(orderedAndRuleBinding().implementationSha256, 'a705c5272e316dde23f608a414144ec3e3c6abfc06741c78ee469fe096cd9359');
  assert.equal(comparisonViewBinding().implementationSha256, '7ac1015f3fbac03fb32937eca5c99f593f5ae18f12bb4c5417a756f4b9816bf8');
  sampleReceipts.push(pin(json(join(root, 'partition-oracle-proof.private.json'), {
    oracleSha256: hash(oracle), bytes: oracle.length, trace, originalV3: pair.pre.orderedAndComparison,
    independentLeafTokenOracle: true, productionAstClone: false,
  })));
});
test('prepared reference substitutions and parent900 source map job tool and rule stripping cannot authorize another parse or accepted output', async () => {
  const reference = await heavyPartitionReference(), controls = [];
  for (const attack of ['compact', 'raw', 'v2', 'producer900', 'ancestor', 'source', 'map', 'job', 'tool']) {
    const f = partitionTarget('partition-attack-' + attack, reference);
    const prepared = await executeAuditAttempt(f.base, f.manifest, 'reference-00000',
      { sequence: 2, previous: f.previous }, f.verified, t);
    assert.equal(prepared.exitCode, 0, prepared.report.failure?.message);
    const receiptFile = prepared.report.result.file, row = JSON.parse(fs.readFileSync(receiptFile));
    let restore = () => {};
    if (['compact', 'raw', 'v2', 'producer900'].includes(attack)) {
      if (attack === 'compact') row.data.fullBasis.sha256 = '0'.repeat(64);
      if (attack === 'raw') row.data.sides.pre.material.fact.astHash = '0'.repeat(64);
      if (attack === 'v2') row.data.sides.pre.material.fact.ifComparison.digest = '0'.repeat(64);
      if (attack === 'producer900') {
        row.data.producer.sequence = 900;
        json(join(f.base, 'receipts/phase-000900-reference-00000.json'),
          { ok: true, exitCode: 0, binding: row.binding, result: pin(receiptFile) });
      }
      fs.writeFileSync(receiptFile, JSON.stringify(row) + '\n');
    } else {
      const file = attack === 'ancestor' ? join(f.base, 'phase-starts/start-000000-verify.json') :
        attack === 'source' ? reference.data.jobs[0].code.file :
        attack === 'map' ? reference.data.jobs[0].after.map.file :
        attack === 'job' ? f.verified.jobIndex.shards[0].file : row.data.sides.pre.material.tools.file;
      const original = fs.readFileSync(file); fs.writeFileSync(file, Buffer.concat([original, Buffer.from(' ')]));
      restore = () => fs.writeFileSync(file, original);
    }
    let parses = 0, result = null, failure = null;
    const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
    try { result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-pre',
      { sequence: 3, previous: prepared.receipt }, f.verified, counted); }
    catch (error) { failure = { code: error.code, message: error.message }; }
    finally { restore(); }
    assert.equal(parses, 0); assert(result?.exitCode === 1 || failure);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/large-00000-pre.json')), false);
    assertPin(prepared.receipt); controls.push({ attack, result, failure, parses });
  }
  const f = partitionSuccess, envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const file = join(f.base, 'module-facts/00000.json'), original = fs.readFileSync(file);
  const altered = JSON.parse(original); delete altered.facts.pre.referencePreparation;
  altered.factsSha256 = hash(JSON.stringify(altered.facts)); fs.writeFileSync(file, JSON.stringify(altered) + '\n');
  assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope), /ORDERED_REFERENCE_FACT_AUTHORIZATION/);
  fs.writeFileSync(file, original);
  const stripped = { ...f.manifest }; delete stripped.orderedReferenceProtocol;
  assert.throws(() => readModuleFact(f.base, stripped, f.verified, envelope), /IF_COMPARISON_RULE_SUBSTITUTION/);
  const bytes = fs.readFileSync(reference.heavy.file);
  fs.writeFileSync(reference.heavy.file, Buffer.concat([bytes, Buffer.from(' ')]));
  assert.throws(() => finalizeAuditInputs(f.base, f.verified), /INPUT_PIN_DRIFT/);
  assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope), /INPUT_PIN_DRIFT/);
  fs.writeFileSync(reference.heavy.file, bytes);
  sampleReceipts.push(pin(json(join(root, 'partition-attack-proof.private.json'),
    { controls, missingPreparationRefused: true, strippedProtocolRefused: true,
      unusedReferenceDriftDetectedByFullStoreReadAndFinalLedger: true })));
});
test('partitioned phase work overflows retain bounded categories rejected charge and failed terminal without a successful checkpoint', async () => {
  const reference = await heavyPartitionReference(), controls = [];
  for (const side of ['reference', 'pre']) {
    const f = partitionTarget('partition-overflow-' + side, reference);
    let previous = f.previous, sequence = 2;
    if (side === 'pre') {
      const result = await executeAuditAttempt(f.base, f.manifest, 'reference-00000',
        { sequence, previous }, f.verified, t);
      assert.equal(result.exitCode, 0); previous = result.receipt; sequence++;
    }
    const phase = side === 'reference' ? 'reference-00000' : 'large-00000-pre';
    const successful = partitionSuccess.stored.facts.pre.orderedAndComparison.work;
    const maximum = side === 'reference' ? 1 : successful.used - successful.categories.proofDigestReservedByteBlocks - 1;
    const result = await executeAuditAttempt(f.base, f.manifest, phase, { sequence, previous }, f.verified, t, {
      referenceStage: (...args) => prepareOrderedReference(...args, maximum),
      preparedStage: (...args) => runPreparedOrderedStage(...args, maximum),
    });
    assert.equal(result.exitCode, 1); assert.equal(result.next, null);
    assert.equal(result.report.failure.code, 'CANONICAL_WORK_BOUND');
    const diagnostics = result.report.failure.workFailure;
    assert.equal(diagnostics.phase, phase); assert.equal(diagnostics.limit, maximum);
    assert(diagnostics.used <= maximum);
    assert.equal(Object.values(diagnostics.categories).reduce((sum, n) => sum + n, 0), diagnostics.used);
    assert(diagnostics.rejected.amount > 0); assert(diagnostics.receipt);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints', phase + '.json')), false);
    assert.equal(inspectPhaseHistory(f.base, f.manifest).reason, 'FAILED_TERMINAL');
    const bytes = fs.readFileSync(diagnostics.receipt.file); assert(bytes.length <= LIMITS.facts);
    assert(bytes.toString().endsWith('\n')); controls.push(result);
  }
  const exact = join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r5');
  const consumedR5 = fs.existsSync(exact) ? pin(join(exact, 'executor.private.mjs')) : null;
  validateOrderedReferenceOptions(exact, { orderedReferencePartition: true, diagnosticIndex: 84 });
  for (const changed of [{ diagnosticIndex: 85 }, { orderedAndComparison: true }, { comparisonRule: IF_LABEL_RULE.version },
    { comparisonView: true }, { astPaged: true }]) assert.throws(() =>
    validateOrderedReferenceOptions(exact, { orderedReferencePartition: true, diagnosticIndex: 84, ...changed }),
  /EXACT_ORDERED_REFERENCE_OUTPUT_TARGET/);
  if (consumedR5) assertPin(consumedR5);
  assert.equal(parseAuditArguments(['--ordered-reference-partition'])['ordered-reference-partition'], true);
  sampleReceipts.push(pin(json(join(root, 'partition-overflow-proof.private.json'), controls)));
});
test('partition protocol preserves full and partial authenticated legacy payloads and refuses phase skips duplicates and missing proofs', async () => {
  const data = await fixture('partition-legacy-input', {
    'entry.js': 'export{value}from"./leaf.js";', 'leaf.js': 'export const value=1;',
  }), records = [];
  for (const prefix of [1, 2]) {
    const source = await reuseFixture('partition-legacy-source-' + prefix, prefix, data);
    const f = phaseFixture('partition-legacy-target-' + prefix, data, 'fixture', {
      comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), orderedAndRule: orderedAndRuleBinding(),
      orderedReferenceProtocol: orderedReferenceProtocolBinding(), diagnosticIndex: 0, reuseAudit: source.spec.root,
    });
    const first = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
      { ok: true, exitCode: 0 }, 'reuse');
    const reused = await executeAuditAttempt(f.base, f.manifest, 'reuse', { sequence: 1, previous: first },
      f.verified, t, { reuseStage: (...args) => reuseVerifiedPrefix(...args, source.spec) });
    assert.equal(reused.exitCode, 0); assert.equal(reused.next, 'reference-00000');
    assert.throws(() => phaseArguments(f.base, { ...f.manifest, node: prior.node }, 'large-00000-post',
      { sequence: 2, previous: reused.receipt }), /PHASE_PREDECESSOR_BINDING/);
    const stopped = recordPhaseAttempt(f.base, f.manifest, 'reference-00000',
      { sequence: 2, previous: reused.receipt }, { ok: false, exitCode: 1,
        failure: { code: 'FIXTURE_STOP_BEFORE_NEW_PARSE' } }, null);
    const envelopes = readBatch(f.base, f.verified.jobIndex, 0).slice(0, prefix);
    for (const envelope of envelopes) {
      const row = readModuleFact(f.base, f.manifest, f.verified, envelope);
      assert.equal(row.provenance.comparisonReuse.newDigestComputed, false);
      assert.equal(row.facts.pre.orderedAndComparison, undefined);
      assert.equal(row.provenance.comparisonReuse.mode, 'LEGACY_RAW_EQUAL_ONLY');
    }
    assert.throws(() => phaseArguments(f.base, { ...f.manifest, node: prior.node }, 'reference-00000',
      { sequence: 3, previous: stopped }), /PHASE_PREDECESSOR_BINDING/);
    records.push({ prefix, reused, stopped, reads: envelopes.length });
  }
  const f = partitionSuccess, envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const file = join(f.base, 'module-facts/00000.json'), bytes = fs.readFileSync(file);
  for (const variant of ['new-proof', 'raw-control', 'all-proofs']) {
    const row = JSON.parse(bytes);
    if (variant === 'new-proof') delete row.facts.post.orderedAndComparison;
    if (variant === 'raw-control') delete row.facts.rawControl;
    if (variant === 'all-proofs') {
      for (const side of ['pre', 'post']) {
        delete row.facts[side].ifComparison; delete row.facts[side].orderedAndComparison;
        delete row.facts[side].referencePreparation; delete row.facts[side].retainedV2;
      }
      delete row.facts.rawControl; delete row.facts.comparisonDecision; delete row.facts.orderedAndDecision;
      row.facts.post.astHash = row.facts.pre.astHash; row.inputs = []; row.provenance = {};
    }
    row.factsSha256 = hash(JSON.stringify(row.facts)); fs.writeFileSync(file, JSON.stringify(row) + '\n');
    assert.throws(() => readModuleFact(f.base, f.manifest, f.verified, envelope), /ORDERED_|IF_COMPARISON_/);
  }
  fs.writeFileSync(file, bytes);
  sampleReceipts.push(pin(json(join(root, 'partition-legacy-proof.private.json'), records)));
});
const assignmentAnd = '0<c.wb&&((d=4<c.wb?d>>2:d>>1)>9-c.wb&&(d=9-c.wb))';
function newOrdinaryPair(data, tools = t) {
  const old = newOrderedPair(data, tools), job = data.jobs[0];
  const sides = ['pre', 'post'].map(side => extractOrdinarySide(tools, job, side, data.mapping, data.outputs,
    providerMaps(prior.external), { fact: old.pair[side], code: side === 'pre' ? job.code : job.after.output,
      evidence: { fixtureOnly: true, proofSha256: old.pair[side].orderedAndComparison.proofSha256 } }));
  return { old, pair: compareOrdinaryPair(job, ...sides, old.pair.maps.pre, old.pair.maps.post) };
}
function opaqueOracle(data, result, side) {
  const captured = captureFixtureAst(data, side);
  const trace = writeStructuralTrace(join(root, 'ordinary-whole-oracle-' + randomUUID()), side,
    captured.ast, captured.facts.astHash);
  return { bytes: Buffer.concat([Buffer.from(ORDINARY_AND_RULE.version + '\0'), completeTraceBytes(trace)]), trace };
}
let ordinaryReference, ordinarySuccess;
async function ordinaryTinyReference() {
  if (ordinaryReference) return ordinaryReference;
  const data = await forensicFixture('ordinary-reference-source',
    `function selected(c,initial){let d=initial;return (${assignmentAnd});}`);
  const program = pin(join(workspace, 'scripts/audit-vue3-materialized-exports.mjs'));
  const f = phaseFixture('ordinary-reference-v2', data, program.sha256,
    { comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), diagnosticIndex: 0, files: t.auditLoaded() });
  write(join(f.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  let previous = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
    { ok: true, exitCode: 0 }, 'reuse');
  previous = recordPhaseAttempt(f.base, f.manifest, 'reuse', { sequence: 1, previous },
    { ok: true, exitCode: 0 }, 'large-00000-pre');
  for (const [i, side] of ['pre', 'post', 'pre-map', 'post-map', 'pair'].entries()) {
    const result = await executeAuditAttempt(f.base, f.manifest, 'large-00000-' + side,
      { sequence: i + 2, previous }, f.verified, t);
    assert.equal(result.exitCode, side === 'pair' ? 1 : 0, result.report.failure?.message); previous = result.receipt;
  }
  function final(fixture) {
    const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false, compileStatus: 'FIXTURE' };
    json(join(fixture.base, 'final.private.json'), cleanup);
    completeFinalization(fixture.base, cleanup, rehashLedger(fixture.base));
  }
  final(f);
  const original = JSON.parse(fs.readFileSync(join(f.base, 'module-facts/00000.json'))).facts;
  const heavy = pin(write(join(f.base, 'heavy-reference.json'), '{}' + ' '.repeat(2 * 1024 ** 2 - 2)));
  const names = ['executor.private.mjs', 'build-inputs.private.json', 'checkpoints/verified.json', 'heavy-reference.json',
    ...['pre', 'post', 'pre-map', 'post-map', 'pair'].map(side => 'checkpoints/large-00000-' + side + '.json'),
    'module-facts/00000.json', 'phase-terminal.private.json', 'final.private.json', 'audit-final.private.json'];
  const spec = { ...COMPARISON_VIEW_REFERENCE, root: f.base, index: 0, rule: f.manifest.comparisonRule,
    hashes: { pre: original.pre.ifComparison.digest, post: original.post.ifComparison.digest },
    rawHashes: { pre: original.pre.astHash, post: original.post.astHash },
    pins: Object.fromEntries(names.map(name => [name, pin(join(f.base, name)).sha256])) };
  const v3 = orderedTarget('ordinary-reference-v3', { ...f, spec },
    { orderedReferenceProtocol: orderedReferenceProtocolBinding(), files: t.auditLoaded() }, program.sha256);
  write(join(v3.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  let phase = 'reference-00000', sequence = 2; previous = v3.previous;
  while (phase) {
    const result = await executeAuditAttempt(v3.base, v3.manifest, phase, { sequence: sequence++, previous }, v3.verified, t);
    assert.equal(result.exitCode, phase.endsWith('-pair') ? 1 : 0, result.report.failure?.message);
    previous = result.receipt; phase = result.next;
  }
  final(v3);
  const facts = JSON.parse(fs.readFileSync(join(v3.base, 'module-facts/00000.json'))).facts;
  const currentNames = names.filter(name => name !== 'heavy-reference.json').concat('checkpoints/reference-00000.json');
  return ordinaryReference = { ...v3, heavy, facts, spec: { root: v3.base, index: 0,
    hashes: { pre: facts.pre.orderedAndComparison.digest, post: facts.post.orderedAndComparison.digest },
    pins: Object.fromEntries(currentNames.map(name => [name, pin(join(v3.base, name)).sha256])) } };
}
function ordinaryTarget(name, reference) {
  return phaseFixture(name, reference.data, 'fixture', { ordinaryAndRule: ordinaryAndBinding(),
    comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), diagnosticIndex: 0 });
}
async function ordinaryStart(f) {
  const verify = await executeOrdinaryAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null }, null, null,
    { verify: async () => {} });
  assert.equal(verify.exitCode, 0, verify.report.failure?.message);
  const reuse = await executeOrdinaryAttempt(f.base, f.manifest, 'reuse',
    { sequence: 1, previous: verify.receipt }, f.verified, t, { reuse: async () => {
      checkpoint(f.base, f.manifest, 'reuse-prefix', { fixtureOnly: true, count: 0 }, []);
    } });
  assert.equal(reuse.exitCode, 0, reuse.report.failure?.message);
  return reuse;
}
test('ordinary AND exact assignment and identity printer fixtures preserve raw v2 v3 refusals and match independent full and opaque token oracles', async () => {
  const records = [];
  for (const [name, expression] of [['assignment', assignmentAnd], ['identity', orderedExpression]]) {
    const data = await forensicFixture('ordinary-printer-' + name, `function check(c,d){return (${expression})}`);
    const { old, pair } = newOrdinaryPair(data);
    assert.equal(pair.accepted, true); assert.equal(old.base.accepted, false);
    assert.equal(old.pair.comparisonDecision.mode, 'REFUSED');
    if (name === 'assignment') assert.equal(old.pair.accepted, false);
    assert.equal(pair.rawControl.accepted, false); assert.equal(pair.pre.ordinaryAndComparison.transformationCount, 1);
    assert.equal(pair.post.ordinaryAndComparison.transformationCount, 0);
    const oracle = opaqueOracle(data, pair, 'post');
    assert.equal(hash(oracle.bytes), pair.pre.ordinaryAndComparison.digest);
    assert.equal(oracle.bytes.length, pair.pre.ordinaryAndComparison.bytes);
    const { ast } = captureFixtureAst(data, 'pre'), chain = pair.pre.ordinaryAndComparison.changes[0];
    const leafPins = chain.leaves.map((leaf, index) => {
      const node = leaf.actualPath.reduce((value, key) => value[key], ast.program);
      const trace = writeStructuralTrace(join(root, 'ordinary-leaf-' + name + '-' + index), 'pre',
        { program: node }, leaf.sha256);
      const bytes = completeTraceBytes(trace);
      assert.equal(bytes.length, leaf.canonicalBytes); assert.equal(hash(bytes), leaf.sha256); return trace;
    });
    if (name === 'assignment') assert.deepEqual(chain.leaves.map(leaf => [leaf.canonicalBytes, leaf.sha256]), [
      [202, 'e5c1b48ef8bc4012626c77aac2d716feb5e01c66ed1f71875bf489290bbecf94'],
      [829, 'ea505d3fc91ae10fd671aead82d7c4d04408dadad10a1a3eb5cef732c5a0a79e'],
      [287, '81fbc4f49516c1761f1d2c394ca11373272e58e23401632dfa2b8d7e5f0a2777'],
    ]);
    records.push({ name, pair, oldDecision: old.pair.orderedAndDecision,
      oracleHash: hash(oracle.bytes), oracleBytes: oracle.bytes.length, leafPins });
  }
  sampleReceipts.push(pin(json(join(root, 'ordinary-printer-oracle.private.json'), records)));
});
test('ordinary AND canonical balanced nested and mixed optional call leaves retain exact subtrees without hidden nested normalization', async () => {
  const forms = ['a&&(b&&(c&&d))', '(a&&b)&&(c&&d)', '((a&&b)&&c)&&d'];
  let digest; const records = [];
  for (const [i, expression] of forms.entries()) {
    const data = await forensicFixture('ordinary-shape-' + i, `function check(a,b,c,d){return ${expression}}`);
    const { pair } = newOrdinaryPair(data); assert(pair.accepted);
    digest ??= pair.pre.ordinaryAndComparison.digest; assert.equal(pair.pre.ordinaryAndComparison.digest, digest);
    records.push({ expression, proof: pair.pre.ordinaryAndComparison });
  }
  const boundaries = ['a&&((b||c)&&d)', 'a&&((b??c)&&d)', 'a&&(o?.b&&d)',
    'a&&(o.read()&&d)', 'a&&((d=b?c>>1:c>>2)&&o.read())', 'a&&((o.method.call(o))&&d)'];
  for (const [i, expression] of boundaries.entries()) {
    const data = await forensicFixture('ordinary-boundary-' + i, `function check(a,b,c,d,o){return ${expression}}`);
    const { pair } = newOrdinaryPair(data); assert(pair.accepted);
    const oracle = opaqueOracle(data, pair, 'post');
    assert.equal(hash(oracle.bytes), pair.pre.ordinaryAndComparison.digest);
    records.push({ expression, proof: pair.pre.ordinaryAndComparison, oracle: hash(oracle.bytes) });
  }
  const data = await forensicFixture('ordinary-hidden-subtree', 'function check(a,b,c,d){return a&&(read(b&&(c&&d))&&d)}');
  const { pair } = newOrdinaryPair(data);
  assert.equal(pair.accepted, false, 'AND inside opaque call leaf remains exact');
  assert.equal(pair.pre.ordinaryAndComparison.transformationCount, 1);
  assert.equal(pair.post.ordinaryAndComparison.transformationCount, 0);
  const manyCanonical = await forensicFixture('ordinary-many-canonical',
    'function check(a,b){' + 'a&&b;'.repeat(140) + '}');
  assert.equal(newOrdinaryPair(manyCanonical).pair.pre.ordinaryAndComparison.transformationCount, 0);
  sampleReceipts.push(pin(json(join(root, 'ordinary-boundaries.private.json'), { records,
    hiddenOpaqueRefusal: pair, alreadyCanonical140NoObservationUse: true })));
});
test('ordinary AND negatives retain reorder assignment literal arithmetic mixed optional receiver and unknown field changes', async () => {
  const controls = [];
  const variants = [
    [assignmentAnd, assignmentAnd.replace('d>>2', 'd<<2')],
    [assignmentAnd, assignmentAnd.replace('>9-c.wb', '>=9-c.wb')],
    [assignmentAnd, assignmentAnd.replace('d=9-c.wb', 'd=8-c.wb')],
    [assignmentAnd, '0<c.wb&&((4<c.wb?d>>2:d>>1)>9-c.wb&&(d=9-c.wb))'],
    ['a&&(b&&c)', 'b&&(a&&c)'], ['a&&(b&&c)', 'a&&c'], ['a&&(b&&c)', 'a&&(b&&(b&&c))'],
    ['a&&((b||c)&&d)', '(a&&b)||(c&&d)'], ['a&&((b??c)&&d)', 'a&&((b||c)&&d)'],
    ['a&&((o?.b).c&&d)', 'a&&(o?.b.c&&d)'], ['a&&(o.read()&&d)', 'a&&(o.other()&&d)'],
    ['a&&(o.read()&&d)', 'a&&((0,o.read)()&&d)'], ['a&&((b+(c+d))&&d)', 'a&&(((b+c)+d)&&d)'],
    ['a&&((b-(c-d))&&d)', 'a&&(((b-c)-d)&&d)'], ['a&&((d=b)&&c)', 'a&&((d=c)&&c)'],
    ['a&&((d=b)&&c)', 'a&&((d+=b)&&c)'],
  ];
  for (const [i, [before, afterCode]] of variants.entries()) {
    const data = await forensicFixture('ordinary-negative-' + i,
      `function check(a,b,c,d,o){return ${before}}`, `function check(a,b,c,d,o){return ${afterCode}}`);
    const { pair } = newOrdinaryPair(data); assert.equal(pair.accepted, false);
    assert.notEqual(pair.pre.ordinaryAndComparison.digest, pair.post.ordinaryAndComparison.digest);
    controls.push({ i, before, after: afterCode, pre: pair.pre.ordinaryAndComparison.digest, post: pair.post.ordinaryAndComparison.digest });
  }
  for (const field of ['spine', 'leaf']) {
    const data = await forensicFixture('ordinary-unknown-' + field, 'function check(a,b,c){return a&&(b&&c)}');
    const tools = { ...t, babel: { ...t.babel, parseSync(...args) {
      const ast = t.babel.parseSync(...args), node = ast.program.body[0].body.body[0].argument;
      (field === 'spine' ? node : node.left.type === 'LogicalExpression' ? node.left.left : node.left).unknown =
        args[1].filename === data.jobs[0].code.file ? 'pre' : 'post';
      return ast;
    } } };
    const { pair } = newOrdinaryPair(data, tools); assert.equal(pair.accepted, false);
    assert.notEqual(pair.pre.ordinaryAndComparison.digest, pair.post.ordinaryAndComparison.digest);
    controls.push({ field, preservedUnknown: true, unsupported: pair.pre.ordinaryAndComparison.unsupported });
  }
  sampleReceipts.push(pin(json(join(root, 'ordinary-negatives.private.json'), controls)));
});
test('ordinary AND new admission preserves exact assignment state conversion getter receiver read write and abrupt identities', async () => {
  const context = vm.createContext({}), sentinel = Object.freeze({ ordinaryThrow: true });
  const code = [assignmentAnd, '0<c.wb&&(d=4<c.wb?d>>2:d>>1)>9-c.wb&&(d=9-c.wb)'];
  const run = code.map(expression => vm.runInContext(`(function(c,initial,inspect){let d=initial;try{return (${expression})}finally{inspect(d)}})`, context));
  let pairs = 0;
  function observation(fn, values, initial, throwAt = -1, coercion = false) {
    const trace = []; let reads = 0, state = initial, result, thrown;
    const take = kind => { const index = trace.length; trace.push(kind); if (index === throwAt) throw sentinel; };
    const c = { get wb() {
      take('get:wb'); const value = values[reads++ % values.length];
      return coercion ? { [Symbol.toPrimitive](hint) { take('convert:' + hint); return value; } } : value;
    } };
    try { result = fn(c, initial, value => { state = value; }); } catch (error) { thrown = error; }
    return { trace, state, result, thrown };
  }
  for (const values of [[0], [1], [5], [9], [10], [NaN], [5,1,9,9], [5,5,1,20]]) {
    for (const d of [0, -0, 1, -1, 20, 40, NaN, Infinity]) for (const coerce of [false, true]) {
      const baseline = observation(run[0], values, d, -1, coerce);
      for (const at of [-1, ...baseline.trace.map((_, i) => i)]) {
        const a = observation(run[0], values, d, at, coerce), b = observation(run[1], values, d, at, coerce);
        assert(Object.is(a.result, b.result)); assert(Object.is(a.state, b.state));
        assert.deepEqual(a.trace, b.trace); assert.equal(a.thrown, b.thrown); pairs++;
      }
    }
  }
  let receiverPairs = 0;
  const calls = ['this.read()&&(this.read()&&this.read())', '(this.read()&&this.read())&&this.read()'];
  const functions = calls.map(expression => vm.runInContext(`(function(){return ${expression}})`, context));
  const value = {}, other = Symbol('ordinary');
  for (const values of [[value, other, 0], [value, 0, other], [0, value, other], [value, other, value]]) {
    for (const at of [-1, 0, 1, 2]) {
      const observe = fn => {
        const trace = []; let i = 0, result, thrown;
        const receiver = { get read() { trace.push('get'); return function () {
          assert.equal(this, receiver); trace.push('call'); if (i === at) throw sentinel; return values[i++];
        }; } };
        try { result = fn.call(receiver); } catch (error) { thrown = error; }
        return { trace, result, thrown };
      };
      const a = observe(functions[0]), b = observe(functions[1]);
      assert(Object.is(a.result, b.result)); assert.equal(a.thrown, b.thrown); assert.deepEqual(a.trace, b.trace); receiverPairs++;
    }
  }
  const independent = assertPin({ file: join(workspace,
    '.artifacts/l02-assignment-and-cause-20261204-018417d7/tiny-assignment-evidence.private.json'),
  sha256: '55037069d020f5c5ee4da4d8322c92ace6e76e98a47331ecad21d0ccb7720377' });
  const sandbox = {}, accessorContext = vm.createContext(sandbox);
  const accessorFunctions = code.map(expression => vm.runInContext(`(function(){"use strict";return (${expression})})`, accessorContext));
  let accessorPairs = 0;
  function accessorObservation(fn, values, initial, throwAt) {
    const trace = []; let state=initial, index=0, result, thrown;
    function mark(kind) { const n=trace.length; trace.push(kind); if(n===throwAt)throw sentinel; }
    sandbox.c={get wb(){mark('wb');return values[index++%values.length];}};
    Object.defineProperty(sandbox,'d',{configurable:true,get(){mark('get:d');return state;},
      set(value){mark('set:before');state=value;mark('set:after');}});
    try{result=fn();}catch(error){thrown=error;}
    return {trace,state,result,thrown};
  }
  for(const values of [[1],[5],[9],[5,1,9,9],[5,5,1,20]])for(const initial of [0,1,20,40]){
    const baseline=accessorObservation(accessorFunctions[0],values,initial,-1);
    for(const at of [-1,...baseline.trace.map((_,i)=>i)]){
      const a=accessorObservation(accessorFunctions[0],values,initial,at);
      const b=accessorObservation(accessorFunctions[1],values,initial,at);
      assert(Object.is(a.result,b.result));assert(Object.is(a.state,b.state));
      if(a.thrown===sentinel||b.thrown===sentinel)assert.equal(a.thrown,b.thrown);
      else assert.deepEqual(a.thrown?[a.thrown.name,a.thrown.message]:null,b.thrown?[b.thrown.name,b.thrown.message]:null);
      assert.deepEqual(a.trace,b.trace);accessorPairs++;
    }
  }
  sampleReceipts.push(pin(json(join(root, 'ordinary-semantic.private.json'), {
    assignmentGetterConversionPairs: pairs, receiverPairs, accessorPairs, exactObjectIsStateAndSentinel: true,
    independent2468ReadWriteAndThrowEvidence: independent, independentEvidenceReusedNotRerun: true,
    naturallyAllocatedVmErrorsComparedByNameMessage: true,
    prior26028ControlStillMaintained: true,
  })));
});
test('ordinary AND reference phase does real heavy validation once before two single side parses and authenticated CLI pair store read finalization', async () => {
  const reference = await ordinaryTinyReference(), f = ordinaryTarget('ordinary-complete', reference);
  let priorPhase = await ordinaryStart(f), phase = priorPhase.next, sequence = 2, parses = 0;
  const counted = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
  const rows = [];
  while (phase) {
    const args = phaseArguments(f.base, { ...f.manifest, node: prior.node }, phase,
      { sequence, previous: priorPhase.receipt });
    const attempt = phaseAttemptFromArguments(parseOrdinaryArguments(args.slice(3)));
    const observation = await countHeavyReads(reference.heavy.file, () =>
      executeOrdinaryAttempt(f.base, f.manifest, phase, attempt, f.verified, counted,
        { reference: (...args) => prepareOrdinaryReference(...args, reference.spec) }));
    const result = observation.value;
    assert.equal(result.exitCode, 0, result.report.failure?.message);
    if (phase.startsWith('reference')) assert.equal(observation.bytes, reference.heavy.bytes);
    if (phase.endsWith('-pre') || phase.endsWith('-post')) assert.equal(observation.bytes, 0);
    rows.push({ phase, result, heavyBytesRead: observation.bytes }); priorPhase = result; phase = result.next; sequence++;
  }
  assert.equal(parses, 2);
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const stored = readOrdinaryFact(f.base, f.manifest, f.verified, envelope);
  assert(stored.facts.accepted); assert.equal(stored.facts.rawControl.accepted, false);
  assert.equal(stored.facts.retainedV3, undefined);
  assert.equal(stored.facts.pre.retainedV3.proof.digest, reference.facts.pre.orderedAndComparison.digest);
  const inputs = ordinaryInputStability(f.base, f.manifest, f.verified);
  assert(inputs.primary.stability.stable && inputs.reference.stable && inputs.reference.complete);
  const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false, compileStatus: 'FIXTURE' };
  json(join(f.base, 'final.private.json'), cleanup);
  const final = completeFinalization(f.base, cleanup, inputs.primary.stability);
  assert.equal(final.staticProofComplete, false); assert.equal(final.phaseHistory.chain.count, 8);
  const guarded=ordinaryGuardInputs(f.base,f.manifest,f.verified,{previous:rows.at(-1).result.receipt});
  assert.equal(guarded.length,inputs.reference.records);
  const supplement=join(f.base,'ordinary-reference-inputs.private.jsonl'), oldLedger=fs.readFileSync(supplement);
  fs.writeFileSync(supplement,Buffer.concat([oldLedger,Buffer.from(' ')]));
  assert.throws(()=>ordinaryGuardInputs(f.base,f.manifest,f.verified,{previous:rows.at(-1).result.receipt}),/INPUT_PIN_DRIFT/);
  fs.writeFileSync(supplement,oldLedger);
  ordinarySuccess = { ...f, rows, stored, inputs, final };
  sampleReceipts.push(pin(json(join(root, 'ordinary-pipeline.private.json'), {
    rows, stored, inputs, final, parses, noNativeExecveOrRealUnits: true,
  })));
});
test('ordinary AND immutable reference and current ancestor substitutions refuse before another parser and never downgrade missing proofs', async () => {
  const reference = await ordinaryTinyReference(), controls = [];
  for (const attack of ['source', 'map', 'job', 'tool', 'compact', 'producer900', 'non-immediate', 'mode']) {
    const f = ordinaryTarget('ordinary-attack-' + attack, reference), reused = await ordinaryStart(f);
    const prepared = await executeOrdinaryAttempt(f.base, f.manifest, 'reference-00000',
      { sequence: 2, previous: reused.receipt }, f.verified, null,
      { reference: (...args) => prepareOrdinaryReference(...args, reference.spec) });
    assert.equal(prepared.exitCode, 0, prepared.report.failure?.message);
    const receiptFile = prepared.report.result.file, row = JSON.parse(fs.readFileSync(receiptFile));
    let file;
    if (attack === 'source') file = reference.data.jobs[0].code.file;
    if (attack === 'map') file = reference.data.jobs[0].after.map.file;
    if (attack === 'job') file = f.verified.jobIndex.shards[0].file;
    if (attack === 'tool') file = row.inputs.find(p => p.file.includes('/tool-sets/')).file;
    if (['compact', 'producer900'].includes(attack)) file = receiptFile;
    if (attack === 'non-immediate') file = join(f.base, 'phase-starts/start-000000-verify.json');
    const original = file ? fs.readFileSync(file) : null;
    if (file) {
      if (attack === 'compact') { row.data.sides.pre.fact.astHash = '0'.repeat(64); fs.writeFileSync(file, JSON.stringify(row)); }
      else if (attack === 'producer900') {
        row.data.producer.sequence = 900; fs.writeFileSync(file, JSON.stringify(row));
        json(join(f.base, 'receipts/phase-000900-reference-00000.json'), { ok: true, result: pin(file) });
      } else fs.writeFileSync(file, Buffer.concat([original, Buffer.from(' ')]));
    }
    const manifest = { ...f.manifest }; if (attack === 'mode') delete manifest.ordinaryAndRule;
    let parses = 0, failure, result;
    try {
      result = await executeOrdinaryAttempt(f.base, manifest, 'large-00000-pre',
        { sequence: 3, previous: prepared.receipt }, f.verified,
        { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } });
    } catch (error) { failure = { code: error.code, message: error.message }; }
    finally { if (file) fs.writeFileSync(file, original); }
    assert.equal(parses, 0); assert(result?.exitCode === 1 || failure);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/large-00000-pre.json')), false);
    controls.push({ attack, parses, failure, result });
  }
  const f = ordinarySuccess, envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const file = join(f.base, 'module-facts/00000.json'), bytes = fs.readFileSync(file);
  for (const variant of ['one-proof', 'raw-control', 'rule', 'context', 'old-proof', 'preparation',
    'actual-path', 'normalized-path', 'location', 'leaf-hash', 'all']) {
    const row = JSON.parse(bytes);
    if (variant === 'one-proof') delete row.facts.post.ordinaryAndComparison;
    if (variant === 'raw-control') delete row.facts.rawControl;
    if (variant === 'rule') delete row.facts.pre.ordinaryAndComparison.rule;
    if (variant === 'context') delete row.context.ordinaryAndRule;
    if (variant === 'old-proof') delete row.facts.pre.retainedV3.proof;
    if (variant === 'preparation') delete row.facts.pre.ordinaryPreparation;
    if (['actual-path','normalized-path','location','leaf-hash'].includes(variant)) {
      const proof=row.facts.pre.ordinaryAndComparison,leaf=proof.changes[0].leaves[0];
      if(variant==='actual-path')leaf.actualPath.push('right');
      if(variant==='normalized-path')leaf.normalizedPath.push('right');
      if(variant==='location')leaf.location.start.index++;
      if(variant==='leaf-hash')leaf.sha256='0'.repeat(64);
      const {proofSha256,...data}=proof;proof.proofSha256=hash(JSON.stringify(data));
    }
    if (variant === 'all') {
      delete row.facts.ordinaryAndDecision; delete row.facts.rawControl; row.inputs = []; row.provenance = {};
      for (const side of ['pre', 'post']) delete row.facts[side].ordinaryAndComparison;
    }
    row.factsSha256 = hash(JSON.stringify(row.facts)); fs.writeFileSync(file, JSON.stringify(row) + '\n');
    assert.throws(() => readOrdinaryFact(f.base, f.manifest, f.verified, envelope));
  }
  fs.writeFileSync(file, bytes);
  const heavy = fs.readFileSync(reference.heavy.file);
  fs.writeFileSync(reference.heavy.file, Buffer.concat([heavy, Buffer.from(' ')]));
  assert.throws(() => ordinaryInputStability(f.base, f.manifest, f.verified), /INPUT_PIN_DRIFT/);
  assert.throws(() => readOrdinaryFact(f.base, f.manifest, f.verified, envelope), /INPUT_PIN_DRIFT/);
  fs.writeFileSync(reference.heavy.file, heavy);
  sampleReceipts.push(pin(json(join(root, 'ordinary-provenance.private.json'), controls)));
});
test('ordinary AND strict limits preserve failed interrupted histories exact CLI root old bindings and no accepted overflow checkpoint', async () => {
  const reference = await ordinaryTinyReference(), records = [];
  for (const target of ['reference', 'pre', 'pair']) {
    const f = ordinaryTarget('ordinary-overflow-' + target, reference);
    let previous = await ordinaryStart(f), phase = previous.next, sequence = 2;
    while (phase) {
      const limited = target === 'reference' ? phase.startsWith('reference') : phase.endsWith('-' + target);
      const result = await executeOrdinaryAttempt(f.base, f.manifest, phase,
        { sequence: sequence++, previous: previous.receipt }, f.verified, t, {
          reference: (...args) => prepareOrdinaryReference(...args, reference.spec, limited ? 1 : 750000),
          stage: (...args) => ordinaryStage(...args, limited ? 1 : 750000),
        });
      if (limited) {
        assert.equal(result.exitCode, 1); assert.equal(result.next, null);
        assert.equal(result.report.failure.code, 'CANONICAL_WORK_BOUND');
        assert.equal(result.report.failure.workFailure.phase, phase);
        assert.equal(fs.existsSync(join(f.base, 'checkpoints', phase + '.json')), false);
        assert.equal(inspectPhaseHistory(f.base, f.manifest).reason, 'FAILED_TERMINAL');
        const inputs = ordinaryInputStability(f.base, f.manifest, f.verified);
        assert.equal(inputs.reference.stable, true);
        assert.equal(inputs.reference.complete, target !== 'reference');
        if (target === 'reference') assert.equal(inputs.reference.records, 1);
        records.push(result); break;
      }
      assert.equal(result.exitCode, 0, result.report.failure?.message); previous = result; phase = result.next;
    }
  }
  for (const [name, code, pattern] of [
    ['leaf', 'function check(){return ' + Array.from({length:129}, (_,i) => 'v'+i).join('&&') + '}', /ORDINARY_AND_LEAF_BOUND/],
    ['observations', 'function check(a,b,c){' + 'a&&(b&&c);'.repeat(129) + '}', /ORDINARY_AND_OBSERVATION_BOUND/],
  ]) {
    const data = await forensicFixture('ordinary-bound-' + name, code);
    assert.throws(() => newOrdinaryPair(data), pattern);
  }
  assert.throws(() => serializeReceipt({ text: '中'.repeat(174763) }, 524288), /RECEIPT_BYTE_BOUND/);
  const exact = join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-comparison-r6');
  const options = { ordinaryAndComparison: true, reuseAudit: REUSE_R2.root, diagnosticIndex: 84 };
  validateOrdinaryOptions(exact, options);
  if(fs.existsSync(exact))assertPin({file:join(exact,'executor.private.mjs'),
    sha256:'e4bb096d58480feb76a77bdf9fd035e4f6f76d9c48fc74ffb086196b7de6275b'});
  for (const change of [{ diagnosticIndex: 85 }, { orderedAndComparison: true }, { v3StreamView: true },
    { comparisonRule: IF_LABEL_RULE.version }, { reuseAudit: '/other' }])
    assert.throws(() => validateOrdinaryOptions(exact, { ...options, ...change }), /EXACT_ORDINARY_AND_OUTPUT_TARGET/);
  assert.throws(() => validateOrdinaryOptions(exact.replace('r6','r5'), options), /EXACT_ORDINARY_AND_OUTPUT_TARGET/);
  assert(parseOrdinaryArguments(['--ordinary-and-comparison']).ordinaryAndComparison);
  assert.throws(() => parseOrdinaryArguments(['--ordinary-and-comparison','--ordinary-and-comparison']), /ORDINARY_CLI_DUPLICATE/);
  for (const [actual, expected] of [
    [ifBlockRuleBinding().implementationSha256,'18bef36de0fcff26bb0fd55c2cd6c8207a7c64fc84bf116f45c55668a9fe5798'],
    [ifBlockRuleBinding(IF_LABEL_RULE.version).implementationSha256,'05f0ab777be3f8a12b34672adef1714357671372c28b2a47c909860ea79f0e7a'],
    [comparisonViewBinding().implementationSha256,'7ac1015f3fbac03fb32937eca5c99f593f5ae18f12bb4c5417a756f4b9816bf8'],
    [orderedAndRuleBinding().implementationSha256,'a705c5272e316dde23f608a414144ec3e3c6abfc06741c78ee469fe096cd9359'],
    [orderedReferenceProtocolBinding().implementationSha256,'7dc41dd02533a30e3559fe1eea1099b1c637e9ee0247fe2d2443808db0dc4c71'],
    [v3StreamBinding().implementationSha256,'aca76ba7bcffa34bad895ffae82c39944c7f73419ba7cfd191b65e96ded0807a'],
  ]) assert.equal(actual,expected);
  sampleReceipts.push(pin(json(join(root, 'ordinary-bounds.private.json'), { records, binding: ordinaryAndBinding() })));
});
test('ordinary AND full and partial legacy reuse stays byte equivalent and failed recorder writes retain the primary bound and no next', async () => {
  const data = await fixture('ordinary-legacy-input', {
    'entry.js': 'export{value}from"./leaf.js";', 'leaf.js': 'export const value=1;',
  }), records = [];
  for (const prefix of [1,2]) {
    const source = await reuseFixture('ordinary-legacy-source-' + prefix, prefix, data);
    const f = phaseFixture('ordinary-legacy-target-' + prefix, data, 'fixture', {
      comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), ordinaryAndRule: ordinaryAndBinding(),
      diagnosticIndex: 2, reuseAudit: source.spec.root,
    });
    const first = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null },
      { ok: true, exitCode: 0 }, 'reuse');
    const reused = await executeAuditAttempt(f.base, f.manifest, 'reuse', { sequence: 1, previous: first },
      f.verified, t, { reuseStage: (...args) => reuseVerifiedPrefix(...args, source.spec) });
    assert.equal(reused.exitCode, 0);
    const stopped = recordPhaseAttempt(f.base, f.manifest, 'large-00002-pre',
      { sequence: 2, previous: reused.receipt }, { ok: false, exitCode: 1,
        failure: { code: 'FIXTURE_STOP_NO_NEW_PARSE' } }, null);
    for (const envelope of readBatch(f.base, f.verified.jobIndex, 0).slice(0,prefix)) {
      const row = readOrdinaryFact(f.base, f.manifest, f.verified, envelope);
      assert.equal(row.provenance.comparisonReuse.newDigestComputed,false);
      assert.equal(row.provenance.comparisonReuse.mode,'LEGACY_RAW_EQUAL_ONLY');
      assert.equal(row.facts.pre.ordinaryAndComparison,undefined);
    }
    records.push({prefix,reused,stopped});
  }
  const reference = await ordinaryTinyReference(), f = ordinaryTarget('ordinary-recorder-failure', reference);
  const reused = await ordinaryStart(f), originalWrite = fs.writeFileSync;
  let result;
  fs.writeFileSync = function(file,...args) {
    if (typeof file === 'string' && file.includes('/comparison-failures/'))
      throw Object.assign(new Error('fixture recorder write'),{code:'FIXTURE_RECORDER_WRITE'});
    return Reflect.apply(originalWrite,this,[file,...args]);
  };
  try {
    result = await executeOrdinaryAttempt(f.base,f.manifest,'reference-00000',
      {sequence:2,previous:reused.receipt},f.verified,null,
      {reference:(...args)=>prepareOrdinaryReference(...args,reference.spec,1)});
  } finally {fs.writeFileSync=originalWrite;}
  assert.equal(result.report.failure.code,'CANONICAL_WORK_BOUND');
  assert.equal(result.report.failure.diagnosticRecordingFailure.code,'FIXTURE_RECORDER_WRITE');
  assert.equal(result.next,null); assert.equal(result.exitCode,1);
  assert.equal(inspectPhaseHistory(f.base,f.manifest).reason,'FAILED_TERMINAL');
  const interrupted = ordinaryTarget('ordinary-interrupted',reference), priorResult=await ordinaryStart(interrupted);
  beginPhaseAttempt(interrupted.base,interrupted.manifest,'reference-00000',{sequence:2,previous:priorResult.receipt});
  assert.equal(inspectPhaseHistory(interrupted.base,interrupted.manifest).reason,'INTERRUPTED_UNREPORTED_PHASE');
  sampleReceipts.push(pin(json(join(root,'ordinary-legacy-recorder.private.json'),{records,result,interrupted:true})));
});
function frozenOrdinaryFinalizer() {
  const file = join(workspace,
    '.artifacts/l02-ordinary-finalizer-fix-20261204-8414019c/scripts/audit-vue3-materialized-exports.mjs');
  assertPin({ file, sha256: '6a16d248901e6fa42a6e8c727a567bbbd7809946702f1b5b3715ef603cd7eafe' });
  const source = fs.readFileSync(file, 'utf8');
  const start = source.indexOf('export async function finalizeOrdinary(output) {');
  const end = source.indexOf('\nexport function parseOrdinaryArguments', start);
  assert(start >= 0 && end > start);
  return { file, source, body: source.slice(start + 'export '.length, end) };
}
async function finalizerFaultControl(functionSource, options = {}) {
  const output = '/fixture-only/ordinary-finalizer', events = [], files = new Map(), rule = { fixture: 'bound' };
  const fault = options.fault ?? 'none', sentinel = Object.assign(new Error('primary:' + fault),
    { code: 'FIXTURE_PRIMARY_' + fault.toUpperCase().replaceAll('-', '_') });
  const secondary = Object.assign(new Error('recording:' + fault), { code: 'FIXTURE_RECORDING' });
  if (options.frozenError) Object.freeze(sentinel);
  const put = (name, value) => files.set(join(output, name), serializeReceipt(value));
  if (options.verified !== false) put('checkpoints/verified.json', { fixture: 'verified' });
  if (options.existingFailure) put('ordinary-final-failure.private.json', { immutable: 'prior failed attempt' });
  const oldFailure = files.get(join(output, 'ordinary-final-failure.private.json'));
  let receiptWriteError = null;
  const context = {
    loadManifest() { events.push('manifest-admission'); return { ordinaryAndRule: options.badMode ? null : rule }; },
    ordinaryAndBinding() { return rule; }, equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    need(value, code) { if (!value) throw Object.assign(new Error(code), { code }); },
    LIMITS, join, Object, JSON,
    fs: { existsSync(file) { return files.has(file); } },
    finalize: async () => {
      events.push('generic-finalize');
      put('final.private.json', { compileStatus: 'FIXTURE_GENERIC_CLEANUP', compileAccepted: false });
      if (['generic-finalize', 'evidence-pin', 'failure-write', 'frozen-recording', 'existing-failure'].includes(fault)) {
        put('audit-final-failure.private.json', { failure: { code: sentinel.code }, compileAccepted: false });
        throw sentinel;
      }
      put('audit-final.private.json', { status: 'STATIC_AUDIT_CLEANUP_VERIFIED',
        compileAccepted: false, staticProofComplete: false });
      events.push('generic-success');
      return { status: 'STATIC_AUDIT_CLEANUP_VERIFIED' };
    },
    readCheckpoint() {
      events.push('verified-reread');
      if (fault === 'verified-reread') throw sentinel;
      return { data: { fixture: true } };
    },
    ordinaryInputStability() {
      events.push('supplement-validation');
      if (fault === 'supplement') throw sentinel;
      return { primary: { stability: { stable: true, records: 2 } },
        reference: { stable: true, complete: !options.partial, records: options.partial ? 1 : 3 },
        ...(fault === 'success-size' ? { oversizedUtf8: '中'.repeat(Math.floor(LIMITS.facts / 3)) } : {}) };
    },
    rehashLedger() {
      events.push('partial-main-ledger-rehash');
      if (fault === 'partial-ledger') throw sentinel;
      return { stable: true, records: 1, verifiedSetComplete: false };
    },
    pin(file) {
      events.push({ pin: file });
      if (fault === 'evidence-pin' && file.endsWith('/final.private.json')) throw secondary;
      assert(files.has(file));
      const bytes = Buffer.from(files.get(file)); return { file, bytes: bytes.length, sha256: hash(bytes) };
    },
    json(file) { events.push({ json: file }); return JSON.parse(files.get(file)); },
    receipt(file, data, bound, code) {
      events.push({ receipt: file });
      if (file.endsWith('/ordinary-final.private.json') && fault === 'success-write') throw sentinel;
      if (file.endsWith('/ordinary-final-failure.private.json') &&
        ['failure-write', 'frozen-recording'].includes(fault)) throw secondary;
      if (files.has(file)) throw Object.assign(new Error('immutable output exists'), { code: 'EEXIST' });
      try { files.set(file, serializeReceipt(data, bound, code)); }
      catch (error) { receiptWriteError = error; throw error; }
    },
    console: { error(text) {
      events.push({ separatelyReportedRecordingFailure: JSON.parse(text) });
      if (options.reportFailure) throw secondary;
    } },
  };
  const fn = vm.runInNewContext('(' + functionSource + ')', context);
  let result, thrown = null;
  try { result = await fn(output); } catch (error) { thrown = error; }
  const ordinarySuccess = files.get(join(output, 'ordinary-final.private.json'));
  const ordinaryFailure = files.get(join(output, 'ordinary-final-failure.private.json'));
  const observed = {
    fault, result, events, thrown, sentinel, secondary, receiptWriteError,
    success: ordinarySuccess ? JSON.parse(ordinarySuccess) : null,
    failure: ordinaryFailure ? JSON.parse(ordinaryFailure) : null,
    successBytes: ordinarySuccess ? Buffer.byteLength(ordinarySuccess) : 0,
    failureBytes: ordinaryFailure ? Buffer.byteLength(ordinaryFailure) : 0,
    failureEndsWithLf: ordinaryFailure?.endsWith('\n') ?? false,
    priorFailureUnchanged: oldFailure === undefined || ordinaryFailure === oldFailure,
    genericSuccessRetained: files.has(join(output, 'audit-final.private.json')),
    genericFailureRetained: files.has(join(output, 'audit-final-failure.private.json')),
  };
  return observed;
}
function finalizerControlReceipt(row) {
  return { fault: row.fault, success: row.success, failure: row.failure, events: row.events,
    exactPrimaryIdentity: row.thrown === row.sentinel, successBytes: row.successBytes,
    failureBytes: row.failureBytes, failureEndsWithLf: row.failureEndsWithLf,
    genericSuccessRetained: row.genericSuccessRetained, genericFailureRetained: row.genericFailureRetained,
    priorFailureUnchanged: row.priorFailureUnchanged,
    recordingFailures: row.thrown?.ordinaryFinalizationRecordingFailures ?? null,
    thrown: row.thrown ? { code: row.thrown.code, message: row.thrown.message } : null };
}
test('ordinary finalizer actual function records generic verified reread and supplemental failures while old candidate misses early certificates', async () => {
  await tools();
  const current = finalizeOrdinary.toString(), old = frozenOrdinaryFinalizer(), records = [];
  for (const fault of ['none', 'generic-finalize', 'verified-reread', 'supplement', 'success-write']) {
    const result = await finalizerFaultControl(current, { fault });
    if (fault === 'none') {
      assert.equal(result.thrown, null); assert.equal(result.failure, null); assert(result.success);
      assert.equal(result.success.inputs.primary.stability.stable, true);
      assert.equal(result.success.inputs.reference.complete, true);
      assert.equal(result.success.compileAccepted, false); assert.equal(result.success.staticProofComplete, false);
    } else {
      assert.equal(result.thrown, result.sentinel); assert.equal(result.success, null); assert(result.failure);
      assert.equal(result.failure.failure.code, result.sentinel.code);
      assert.equal(result.failure.failure.message, result.sentinel.message);
      assert.equal(result.failure.stage, {
        'generic-finalize': 'generic-finalization', 'verified-reread': 'verified-checkpoint-read',
        supplement: 'supplemental-input-validation', 'success-write': 'ordinary-success-receipt',
      }[fault]);
      assert.equal(result.failure.genericFinalizationCompleted, fault !== 'generic-finalize');
      assert.equal(result.failure.genericStatus, fault === 'generic-finalize' ? null : 'STATIC_AUDIT_CLEANUP_VERIFIED');
      assert.equal(result.failure.staticProofComplete, false); assert.equal(result.failure.compileAccepted, false);
      assert(result.failureBytes <= LIMITS.facts && result.failureEndsWithLf);
      const generic = result.failure.genericEvidence.find(row => row.file.endsWith(fault === 'generic-finalize' ?
        '/audit-final-failure.private.json' : '/audit-final.private.json'));
      assert(generic.exists && generic.pin);
      if (fault === 'generic-finalize') {
        assert.equal(generic.failureCode, result.sentinel.code); assert.equal(result.genericSuccessRetained, false);
      } else assert.equal(generic.status, 'STATIC_AUDIT_CLEANUP_VERIFIED');
    }
    let historical = null;
    if (['generic-finalize', 'verified-reread'].includes(fault)) {
      historical = await finalizerFaultControl(old.body, { fault });
      assert.equal(historical.thrown, historical.sentinel);
      assert.equal(historical.failure, null); assert.equal(historical.success, null);
      assert.equal(historical.genericSuccessRetained, fault === 'verified-reread');
    }
    records.push({ current: finalizerControlReceipt(result),
      old: historical ? finalizerControlReceipt(historical) : null });
  }
  for (const options of [{ partial: true }, { verified: false }, { verified: false, fault: 'partial-ledger' }]) {
    const result = await finalizerFaultControl(current, options);
    if (options.fault) {
      assert.equal(result.thrown, result.sentinel); assert.equal(result.failure.stage, 'partial-main-ledger-rehash');
      assert.equal(result.success, null);
    } else {
      assert.equal(result.thrown, null); assert.equal(result.success.inputs.reference.complete, false);
      assert.equal(result.success.inputs.reference.records, options.partial ? 1 : 0);
    }
    records.push({ options, current: finalizerControlReceipt(result) });
  }
  const untrusted = await finalizerFaultControl(current, { badMode: true });
  assert.equal(untrusted.thrown.code, 'ORDINARY_AND_MODE_REQUIRED');
  assert(!untrusted.events.includes('generic-finalize')); assert.equal(untrusted.success, null);
  assert.equal(untrusted.failure, null);
  sampleReceipts.push(pin(json(join(root, 'ordinary-finalizer-boundary.private.json'), {
    records, untrustedModeRejectedBeforeCleanup: true, currentFunctionSha256: hash(current),
    oldFunctionSha256: hash(old.body), oldProgram: pin(old.file), noNativeInvocation: true,
  })));
});
test('ordinary finalizer failure evidence pin writer and immutable receipt errors preserve the primary error separately within compact byte bounds', async () => {
  await tools();
  const records = [], current = finalizeOrdinary.toString();
  for (const options of [
    { fault: 'evidence-pin' }, { fault: 'failure-write' },
    { fault: 'frozen-recording', frozenError: true }, { fault: 'frozen-recording', frozenError: true, reportFailure: true },
    { fault: 'existing-failure', existingFailure: true },
  ]) {
    const row = await finalizerFaultControl(current, options);
    assert.equal(row.thrown, row.sentinel); assert.equal(row.success, null); assert(row.genericFailureRetained);
    if (options.frozenError) {
      assert.equal(row.thrown.ordinaryFinalizationRecordingFailures, undefined);
      const reported = row.events.find(event => event.separatelyReportedRecordingFailure);
      assert(reported?.separatelyReportedRecordingFailure.primaryFailurePreserved);
      assert.equal(reported.separatelyReportedRecordingFailure.recordingFailures[0].code, 'FIXTURE_RECORDING');
    } else {
      assert(row.thrown.ordinaryFinalizationRecordingFailures.length);
      if (options.existingFailure) {
        assert(row.priorFailureUnchanged);
        assert.equal(row.thrown.ordinaryFinalizationRecordingFailures[0].code, 'EEXIST');
      } else assert.equal(row.thrown.ordinaryFinalizationRecordingFailures[0].code, 'FIXTURE_RECORDING');
    }
    if (options.fault === 'evidence-pin') {
      assert(row.failure);
      assert.equal(row.failure.stage, 'generic-finalization');
      assert.equal(row.failure.recordingFailures[0].operation, 'generic-evidence');
      assert(row.failure.genericEvidence.some(value => value.exists && value.pin));
      assert(row.failureBytes <= LIMITS.facts);
    }
    if (options.fault === 'failure-write' || options.frozenError) assert.equal(row.failure, null);
    records.push({ options, result: finalizerControlReceipt(row) });
  }
  const oversized = await finalizerFaultControl(current, { fault: 'success-size' });
  assert.equal(oversized.thrown, oversized.receiptWriteError);
  assert.equal(oversized.thrown.code, 'ORDINARY_FINAL_BYTE_BOUND');
  assert.equal(oversized.success, null); assert.equal(oversized.failure.failure.code, 'ORDINARY_FINAL_BYTE_BOUND');
  assert.equal(oversized.failure.stage, 'ordinary-success-receipt');
  assert(oversized.failureBytes <= LIMITS.facts && oversized.failureEndsWithLf);
  sampleReceipts.push(pin(json(join(root, 'ordinary-finalizer-recording.private.json'), {
    records, oversized: finalizerControlReceipt(oversized), noNativeInvocation: true,
  })));
});
test('ordinary finalizer fix changes only its new implementation binding while frozen canonical source and independent tiny bytes remain exact', async () => {
  await tools();
  const old = frozenOrdinaryFinalizer(), current = fs.readFileSync(join(workspace,
    'scripts/audit-vue3-materialized-exports.mjs'), 'utf8'), sourceHashes = [];
  for (const [start, end] of [
    ['function ordinarySpine(', '\nexport function ordinaryAndDigest'],
    ['export function ordinaryAndDigest(', '\nexport function validateOrdinaryProof'],
    ['export function extractOrdinarySide(', '\nexport function compareOrdinaryPair'],
  ]) {
    const block = source => {
      const a = source.indexOf(start), b = source.indexOf(end, a);
      assert(a >= 0 && b > a); return source.slice(a, b);
    };
    assert.equal(block(current), block(old.source));
    sourceHashes.push({ start, sha256: hash(block(current)) });
  }
  const proofs = [];
  for (const [name, expression, expected, bytes] of [
    ['assignment', assignmentAnd, 'f4faf5b396506663a3d0589bdc7b5af17f9920b53024f7eea2c73853069bbf7f', 1777],
    ['identity', orderedExpression, 'b1d421cb76bddb1733953e61ee839e8ae18de868fdfdb035c3037eeac77628d8', 1817],
  ]) {
    const data = await forensicFixture('finalizer-canonical-' + name, `function check(c,d){return (${expression})}`);
    const { pair } = newOrdinaryPair(data);
    assert.equal(pair.pre.ordinaryAndComparison.digest, expected);
    assert.equal(pair.post.ordinaryAndComparison.digest, expected);
    assert.equal(pair.pre.ordinaryAndComparison.bytes, bytes); proofs.push({ name, digest: expected, bytes });
  }
  const binding = ordinaryAndBinding();
  assert.notEqual(binding.implementationSha256, 'c79d39024249f45ae0d4639fb21062afec31b235d0408a0146fc97ac09fe73b1');
  sampleReceipts.push(pin(json(join(root, 'ordinary-finalizer-canonical.private.json'), {
    sourceHashes, proofs, binding, oldCandidateBinding: 'c79d39024249f45ae0d4639fb21062afec31b235d0408a0146fc97ac09fe73b1',
    canonicalAdmissionUnchanged: true, noActualModuleParsed: true,
  })));
});
function continuationFixture(name, data, options = {}) {
  const envelopes=data.jobs.map((job,index)=>({index,key:job.id,sha256:hash(JSON.stringify(job)),data:job}));
  const inputs=[...data.known.values()];
  const plan=planContinuation(envelopes,options.known??0,options.segment??0,inputs,options.range??{});
  if(options.large){
    const target=envelopes[0];
    plan.actions=[...['pre','post','pre-map','post-map','pair'].map(side=>({
      phase:'large-00000-'+side,index:0,side})),{phase:'extract-00000',batch:0},{phase:'resolve'}];
    plan.phases=['verify',...plan.groups.map((_,i)=>'reference-'+String(i).padStart(5,'0')),'reuse',...plan.actions.map(a=>a.phase)];
  }
  const f=phaseFixture(name,data,'fixture',{...options.manifest,
    continuation:continuationBinding(),continuationPlanSha256:hash(JSON.stringify(plan))});
  const basis={referenceRoot:f.base,referenceSpec:{root:f.base,known:options.known??0},known:options.known??0,knownFacts:[],
    verified:f.verified,referencePins:[],facts:[],batches:[],priorOutputs:[],replacements:[],
    ledger:f.verified.ledger.pin,plan,publicInventorySha256:hash(JSON.stringify(f.verified.expectedNames))};
  checkpoint(f.base,f.manifest,'continuation-basis',basis,[basis.ledger],LIMITS.manifest);
  return{...f,basis,plan};
}
function continuationPrefixDependencies(source = fs.readFileSync(join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),'utf8')) {
  const definition=(start,end)=>{
    const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a);return source.slice(a,b);
  };
  const context={need:(value,code)=>{if(!value)throw Object.assign(new Error(code),{code});},
    equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),LIMITS,join,isAbsolute,resolve,assertPin,
    CONTINUATION_PREDECESSOR,json:file=>JSON.parse(fs.readFileSync(file))};
  context.continuationFactKey=vm.runInNewContext('('+definition('function continuationFactKey(', '\nfunction continuationJob')+')',{});
  context.continuationMergePins=vm.runInNewContext('('+definition('function continuationMergePins(',
    source.includes('function continuationOwnReadPins(')?'\nfunction continuationOwnReadPins':'\nfunction continuationRuntimeIdentity')+')',context);
  if(source.includes('function continuationResumeBatchPins('))
    context.continuationResumeBatchPins=vm.runInNewContext('('+definition('function continuationResumeBatchPins(',
      '\nexport async function prepareContinuation')+')',context);
  if(source.includes('function continuationOwnReadPins('))
    context.continuationOwnReadPins=vm.runInNewContext('('+definition('function continuationOwnReadPins(',
      '\nexport function continuationPredecessorClosure')+')',context);
  return context;
}
async function runTinyContinuation(f, altered = {}, api = currentAuditor) {
  const records=[];let phase='verify',sequence=0,previous=null;
  while(phase){
    const args=phaseArguments(f.base,{...f.manifest,node:prior.node},phase,{sequence,previous});
    const attempt=phaseAttemptFromArguments(parseContinuationArguments(args.slice(3)));
    const result=await api.executeContinuationAttempt(f.base,f.manifest,phase,attempt,t,{admit:async()=>[],...altered});
    records.push(result);previous=result.receipt;sequence++;phase=result.next;
  }
  return records;
}
test('static continuation metadata authenticates exact194 inventory runtime role and finite ranges without hashing runtime or parsing unseen bodies', async()=>{
  await tools();
  const metadataPin=assertPin({file:join(workspace,'.artifacts/l02-static-continuation-candidate-20261204-1de72cc6/metadata.private.json'),
    sha256:'a0e1c47f04623d25982862ea986f306bb05d5cd8097bbdd46e34b3094eb06a9b'});
  const metadata=JSON.parse(fs.readFileSync(metadataPin.file));
  assert.equal(metadata.knownCount,85);assert.equal(metadata.unprocessed,1316);assert.equal(metadata.publicNames.length,194);
  assert.equal(metadata.publicInventorySha256,'deaf63eb7c5fa02b72d97eba1ab28c988926ad11010012c77f0097cfa09fc863');
  assert.equal(metadata.plannedRefusal.code,'CONTINUATION_VALIDATION_INPUT_BOUND');
  assert.equal(metadata.oversized.length,1);assert.equal(metadata.oversized[0].bytes,122893672);
  const seal=aReadMetadataJobs();
  const plan=planContinuation(seal,85,0,[]);
  assert.deepEqual(plan.expectedIndices,[80,81,82,83,84,85,86,87]);
  assert.deepEqual(plan.newIndices,[85,86,87]);assert.deepEqual(plan.large.map(r=>r.index),[86,87]);
  assert.equal(plan.phases.includes('resolve'),false);
  const last=planContinuation(seal,85,1,[],{startBatch:175});assert(last.finalSegment&&last.phases.includes('resolve'));
  assert.throws(()=>planContinuation(seal,85,1,[],{startBatch:176}),/CONTINUATION_SEGMENT_BOUND/);
  assert.throws(()=>planContinuation(seal,85,0,metadata.oversized),/CONTINUATION_VALIDATION_INPUT_BOUND/);
  const runtime=metadata.oversized[0],withRuntime=planContinuation(seal,85,0,[runtime],{runtime,maxBatches:2});
  assert.equal(withRuntime.phases[1],'reference-99999');assert.equal(withRuntime.assets,0);
  assert.equal(withRuntime.runtime.bytes,122893672);assert.equal(withRuntime.endBatch,11);
  assert.deepEqual(withRuntime.actions.filter(r=>r.batch!==undefined).map(r=>r.batch),[10,11]);
  assert.equal(withRuntime.nextBatch,12);
  for(const variant of ['gap','duplicate','reorder']){
    const rows=[...seal];if(variant==='gap')rows.splice(85,1);
    if(variant==='duplicate')rows[86]=rows[85];if(variant==='reorder')[rows[85],rows[86]]=[rows[86],rows[85]];
    assert.throws(()=>planContinuation(rows,85,0,[]),/CONTINUATION_JOB_SEQUENCE/);
  }
  const target=join(workspace,'.artifacts/l02-materialized-export-audit-20261204-continuation-r6-segment-00002');
  validateContinuationOptions(target,{staticContinuation:true,continuationSegment:2,
    continuationPrevious:CONTINUATION_PREDECESSOR.root,continuationStartBatch:15});
  assert.equal(fs.existsSync(target),false);
  assert.throws(()=>validateContinuationOptions(target,{staticContinuation:true,continuationSegment:1}),/EXACT_CONTINUATION_TARGET/);
  assert.throws(()=>validateContinuationOptions(target,{staticContinuation:true,continuationSegment:2,
    continuationPrevious:CONTINUATION_PREDECESSOR.root,continuationStartBatch:15,
    ordinaryAndComparison:true}),/EXACT_CONTINUATION_TARGET/);
  assert.throws(()=>validateContinuationOptions(target.replace('r6','r5'),{staticContinuation:true,continuationSegment:2,
    continuationPrevious:CONTINUATION_PREDECESSOR.root,continuationStartBatch:15}),/EXACT_CONTINUATION_TARGET/);
  assert(parseContinuationArguments(['--static-continuation','--continuation-segment','0']).staticContinuation);
  sampleReceipts.push(pin(json(join(root,'continuation-plan.private.json'),{metadata:metadataPin,
    first:plan,last,withRuntime,realRuntimeHash:false,actualFit:false,priorRuntimeRefusalRetained:true})));
});
function aReadMetadataJobs(){
  const file=join(CONTINUATION_REFERENCE.root,'checkpoints/verified.json');
  assertPin({file,sha256:CONTINUATION_REFERENCE.pins['checkpoints/verified.json']});
  const verified=JSON.parse(fs.readFileSync(file)).data;return[...readIndex(CONTINUATION_REFERENCE.root,verified.jobIndex)];
}
test('static continuation known heterogeneous admission rejects stripped changed refused wrong-index and old raw fallback while preserving original r6 proof',async()=>{
  const reference=await ordinaryTinyReference();
  if(!ordinarySuccess){
    const f=ordinaryTarget('continuation-known-ordinary',reference);
    let previous=await ordinaryStart(f),phase=previous.next,sequence=2;
    while(phase){
      const result=await executeOrdinaryAttempt(f.base,f.manifest,phase,{sequence:sequence++,previous:previous.receipt},
        f.verified,t,{reference:(...args)=>prepareOrdinaryReference(...args,reference.spec)});
      assert.equal(result.exitCode,0,result.report.failure?.message);previous=result;phase=result.next;
    }
    const env=readBatch(f.base,f.verified.jobIndex,0)[0];
    ordinarySuccess={...f,stored:readOrdinaryFact(f.base,f.manifest,f.verified,env)};
  }
  const saved=ordinarySuccess.stored,envelope=readBatch(ordinarySuccess.base,ordinarySuccess.verified.jobIndex,0)[0];
  const seal={spec:{root:ordinarySuccess.base,known:1},verified:ordinarySuccess.verified,
    manifest:ordinarySuccess.manifest,jobs:[envelope]};
  const good=await continuationAdmission(seal,()=>saved);
  assert.equal(good.length,1);assert.equal(good[0].kind,'R6_ORDINARY84');
  const controls=[];
  for(const attack of ['accepted','rawControl','one-proof','rule','old-false84','other-id']){
    const row=structuredClone(saved);
    if(attack==='accepted')row.facts.accepted=false;
    if(attack==='rawControl')delete row.facts.rawControl;
    if(attack==='one-proof')delete row.facts.post.ordinaryAndComparison;
    if(attack==='rule')delete row.facts.ordinaryAndDecision.rule;
    if(attack==='old-false84')row.facts=reference.facts;
    if(attack==='other-id')row.facts.id='other';
    await assert.rejects(()=>continuationAdmission(seal,()=>row));
    controls.push(attack);
  }
  const wrong=structuredClone(good[0]);wrong.index=1;
  const basis={known:1,knownFacts:good,referenceRoot:ordinarySuccess.base};
  assert.throws(()=>continuationReadFact(ordinarySuccess.base,ordinarySuccess.manifest,basis,envelope,wrong),
    /CONTINUATION_FACT_IDENTITY/);
  sampleReceipts.push(pin(json(join(root,'continuation-admission.private.json'),{good,controls,
    actualProductionReferenceFixed:CONTINUATION_REFERENCE,noRealModuleParsed:true})));
});
let continuationSuccess;
test('static continuation actual argv phase store read batch and complete tiny public origins use raw unseen facts and keep final proof pending stability',async()=>{
  const data=await fixture('continuation-complete-input',{
    'entry.js':'export * from "./left.js";export * from "./right.js";export {default as snapshot} from "./leaf.js";export * as ns from "./leaf.js";',
    'left.js':'export * from "./leaf.js";','right.js':'export * from "./leaf.js";',
    'leaf.js':'export let value=1;export{value as alias};export default value;',
  });
  const f=continuationFixture('continuation-complete',data),records=await runTinyContinuation(f);
  assert(records.every(r=>r.exitCode===0),JSON.stringify(records.map(r=>r.report.failure)));
  const resolved=JSON.parse(fs.readFileSync(records.at(-1).report.result.file)).data;
  assert.equal(resolved.candidateComplete,true);assert.equal(resolved.staticProofComplete,false);
  assert.equal(resolved.compileAccepted,false);
  const state=JSON.parse(fs.readFileSync(join(f.base,'segment-state.private.json')));
  assert.equal(state.facts.length,data.jobs.length);assert.equal(state.batches.length,1);
  const basis={...f.basis,facts:state.facts,batches:state.batches};
  for(const envelope of readBatch(f.base,f.verified.jobIndex,0)){
    const facts=continuationReadFact(f.base,f.manifest,basis,envelope,state.facts[envelope.index]);
    assert(facts.accepted);assert.equal(facts.pre.ifComparison,undefined);
    assert.equal(facts.pre.ordinaryAndComparison,undefined);
  }
  const stable=continuationRehash(f.base,f.manifest);assert(stable.stable&&stable.complete);
  const history=inspectPhaseHistory(f.base,f.manifest);assert(history.integrity&&history.complete&&history.successfulTerminal);
  assert.equal(history.chain.terminalPhase,'resolve');
  continuationSuccess={...f,state,basis,records,resolved};
  sampleReceipts.push(pin(json(join(root,'continuation-pipeline.private.json'),{records,state,resolved,stable,history,
    noNativeExecveCleanupOrFinalizer:true})));
});
test('static continuation durable raw refusal and unsupported provider JSON and nonliteral facts stop without84 normalization or false batch completion',async()=>{
  const inputs=[
    ['different','export const x=1;','export const x=2;'],
    ['same-operator','export function f(a,b,c){return a&&(b&&c)}',null],
    ['nonliteral','export const x=import(somewhere);',null],
  ],records=[];
  for(const[name,before,afterCode]of inputs){
    let data;
    if(name==='nonliteral'){
      const base=join(root,'continuation-refused-nonliteral'),source=write(join(base,'source.js'),before);
      const destination=write(join(base,'materialized.js'),before);
      const map=json(destination+'.map',{version:3,sources:[source],sourcesContent:[before],names:[],mappings:'AAAA'});
      data={jobs:[{id:source,kind:'module',original:pin(source),code:pin(source),map:null,edges:[],
        after:{output:pin(destination),map:pin(map)}}],mapping:new Map([[source,destination]]),
        outputs:new Map([[destination,source]]),known:new Map([[source,pin(source)],[destination,pin(destination)],[map,pin(map)]]),
        entry:source,expected:['x']};
    }else data=await forensicFixture('continuation-refused-'+name,before,afterCode??before);
    const f=continuationFixture('continuation-refusal-'+name,data);
    const phases=await runTinyContinuation(f);assert.equal(phases.at(-1).exitCode,1);
    assert.equal(phases.at(-1).next,null);assert.equal(phases.at(-1).report.failure.code,'CONTINUATION_FACTS_REFUSED');
    assert.equal(inspectPhaseHistory(f.base,f.manifest).reason,'FAILED_TERMINAL');
    const result=JSON.parse(fs.readFileSync(phases.at(-1).report.result.file)).data;
    assert.equal(result.batchComplete,false);assert.equal(result.refused,0);
    const fact=JSON.parse(fs.readFileSync(result.facts[0].receipt.file)).payload;
    assert.equal(fact.accepted,false);assert.equal(fact.pre.ordinaryAndComparison,undefined);
    records.push({name,result,fact});
  }
  const data=await forensicFixture('continuation-json-input','export const value=1;');
  const altered={...data,jobs:data.jobs.map(job=>({...job,kind:'json'}))};
  const f=continuationFixture('continuation-json-refusal',altered),rows=await runTinyContinuation(f);
  assert.equal(rows.at(-1).exitCode,1);
  sampleReceipts.push(pin(json(join(root,'continuation-refusals.private.json'),{records,jsonRefused:true})));
});
test('static continuation resealed fact context source producer and batch gaps cannot promote incomplete resolution',async()=>{
  const f=continuationSuccess,records=[];
  const envelope=readBatch(f.base,f.verified.jobIndex,0)[0],descriptor=f.state.facts[0];
  for(const attack of ['other-index','other-output','missing-result','semantic-proof','producer900','source-path']){
    const changed=structuredClone(descriptor);
    if(attack==='other-index')changed.index++;
    if(attack==='other-output')changed.output='/foreign';
    if(attack==='missing-result')delete changed.result;
    if(['semantic-proof','producer900','source-path'].includes(attack)){
      const file=changed.receipt.file,bytes=fs.readFileSync(file),row=JSON.parse(bytes);
      if(attack==='semantic-proof')row.payload.pre.ordinaryAndComparison={};
      if(attack==='producer900')row.producer.sequence=900;
      if(attack==='source-path')row.payload.pre.actualFile='/foreign';
      fs.writeFileSync(file,JSON.stringify(row));
      changed.receipt=pin(file);changed.payloadSha256=hash(JSON.stringify(row.payload));
      try{
        assert.throws(()=>continuationReadFact(f.base,f.manifest,f.basis,envelope,changed));
        if(attack==='producer900'){
          const forgedCache=new Map([[f.base,{manifest:f.manifest,producers:new Map([[900,{
            ok:true,phase:row.producer.phase,start:row.producer.start,result:changed.result,
          }]])}]]);
          assert.throws(()=>continuationReadFact(f.base,f.manifest,f.basis,envelope,changed,forgedCache),
            /CONTINUATION_PRODUCER_RESULT/);
        }
      }
      finally{fs.writeFileSync(file,bytes);}
    }else assert.throws(()=>continuationReadFact(f.base,f.manifest,f.basis,envelope,changed));
    records.push(attack);
  }
  for(const attack of ['missing','duplicate','reorder']){
    const basis=structuredClone(f.basis);
    if(attack==='missing')basis.batches=[];
    if(attack==='duplicate')basis.batches[0].references[1]=basis.batches[0].references[0];
    if(attack==='reorder')basis.batches[0].references.reverse();
    assert.throws(()=>continuationResolve(f.base,f.manifest,basis),/CONTINUATION_/);
  }
  const code=f.data.jobs[0].code.file,bytes=fs.readFileSync(code);
  fs.writeFileSync(code,Buffer.concat([bytes,Buffer.from(' ')]));
  assert.throws(()=>continuationRehash(f.base,f.manifest),/INPUT_PIN_DRIFT/);fs.writeFileSync(code,bytes);
  const resultFile=f.records.find(r=>r.report.phase==='extract-00000').report.result.file;
  const resultBytes=fs.readFileSync(resultFile);fs.writeFileSync(resultFile,Buffer.concat([resultBytes,Buffer.from(' ')]));
  assert.throws(()=>continuationReadFact(f.base,f.manifest,f.basis,envelope,descriptor));
  fs.writeFileSync(resultFile,resultBytes);
  const extract=f.records.find(r=>r.report.phase==='extract-00000'),report=JSON.parse(fs.readFileSync(extract.receipt.file));
  const toolsFile=report.loadedToolFiles.manifest.file,toolBytes=fs.readFileSync(toolsFile);
  fs.writeFileSync(toolsFile,Buffer.concat([toolBytes,Buffer.from(' ')]));
  assert.throws(()=>continuationReadFact(f.base,f.manifest,f.basis,envelope,descriptor),/INPUT_PIN_DRIFT/);
  assert.throws(()=>continuationRehash(f.base,f.manifest),/INPUT_PIN_DRIFT/);
  fs.writeFileSync(toolsFile,toolBytes);
  sampleReceipts.push(pin(json(join(root,'continuation-substitutions.private.json'),{records,
    batchMissingDuplicateReorderRefused:true,persistentDriftRefused:true})));
});
test('static continuation bounded input groups and work failures preserve partial starts records and no-next history',async()=>{
  const data=await forensicFixture('continuation-bound-input','export const value=1;'),f=continuationFixture('continuation-bound',data);
  const first=await executeContinuationAttempt(f.base,f.manifest,'verify',{sequence:0,previous:null},t);
  assert.equal(first.exitCode,0);
  await assert.rejects(()=>executeContinuationAttempt(f.base,f.manifest,'resolve',{sequence:1,previous:first.receipt},t));
  const ledger=f.basis.ledger.file,bytes=fs.readFileSync(ledger);
  fs.writeFileSync(ledger,Buffer.concat([bytes,Buffer.from(' ')]));
  await assert.rejects(()=>executeContinuationAttempt(f.base,f.manifest,f.plan.phases[1],
    {sequence:1,previous:first.receipt},t),/INPUT_PIN_DRIFT/);fs.writeFileSync(ledger,bytes);
  beginPhaseAttempt(f.base,f.manifest,f.plan.phases[1],{sequence:1,previous:first.receipt});
  assert.equal(inspectPhaseHistory(f.base,f.manifest).reason,'INTERRUPTED_UNREPORTED_PHASE');
  const large=[{file:'/fixture/a',bytes:32*1024**2,sha256:'0'.repeat(64)},{file:'/fixture/b',bytes:1,sha256:'1'.repeat(64)}];
  const plan=planContinuation(data.jobs.map((job,index)=>({index,data:job,sha256:hash(JSON.stringify(job))})),0,0,large);
  assert.equal(plan.groups.length,2);assert(plan.groups.every(g=>g.bytes<=32*1024**2));
  assert.deepEqual(plan.groups.map(g=>[g.start,g.count]),[[0,1],[1,1]]);
  assert.throws(()=>planContinuation(data.jobs.map((job,index)=>({index,data:job,sha256:hash(JSON.stringify(job))})),0,0,
    [large[0],large[0]]),/CONTINUATION_INPUT_SCHEMA/);
  assert.throws(()=>serializeReceipt({field:'中'.repeat(174763)},LIMITS.facts),/RECEIPT_BYTE_BOUND/);
  assert.equal(ordinaryAndBinding().implementationSha256,'0eb6f9898418e1643d3f49d4c085ad12074bda045a12d5e0840aa18ec4e2c7d7');
  const failures=[];
  for(const fault of ['work','deadline']){
    const g=continuationFixture('continuation-failure-'+fault,data);
    const first=await executeContinuationAttempt(g.base,g.manifest,'verify',{sequence:0,previous:null},t);
    const phase=g.plan.phases[1],result=await executeContinuationAttempt(g.base,g.manifest,phase,
      {sequence:1,previous:first.receipt},t,fault==='work'?{maximum:1}:{deadline:Date.now()-1});
    assert.equal(result.exitCode,1);assert.equal(result.next,null);
    assert.equal(result.report.failure.code,fault==='work'?'CANONICAL_WORK_BOUND':'AUDIT_DEADLINE');
    assert.equal(fs.existsSync(join(g.base,'checkpoints',phase+'.json')),false);
    assert.equal(inspectPhaseHistory(g.base,g.manifest).reason,'FAILED_TERMINAL');
    if(fault==='work')assert(result.report.failure.workFailure.receipt);
    failures.push(result);
  }
  sampleReceipts.push(pin(json(join(root,'continuation-bounds.private.json'),{plan,history:inspectPhaseHistory(f.base,f.manifest),
    failures,futureCapsUnchanged:true,nativeRun:false})));
});
test('static continuation large five-stage raw route is complete durable and exact without repeated body images or forged maps',async()=>{
  const code='export const value=1;\n/*'+ 'x'.repeat(66000)+'*/';
  const data=await forensicFixture('continuation-large-input',code);
  const f=continuationFixture('continuation-large',data),records=await runTinyContinuation(f);
  assert(records.every(r=>r.exitCode===0),JSON.stringify(records.map(r=>r.report.failure)));
  assert.equal(records.filter(r=>r.report.phase.startsWith('large-')).length,5);
  const state=JSON.parse(fs.readFileSync(join(f.base,'segment-state.private.json')));
  const resolved=JSON.parse(fs.readFileSync(records.at(-1).report.result.file)).data;
  assert(resolved.candidateComplete);assert.equal(state.facts[0].kind,'RAW_NEW');
  const descriptor=state.facts[0],row=JSON.parse(fs.readFileSync(descriptor.receipt.file));
  assert.equal(row.payload.pre.ifComparison,undefined);assert.equal(row.payload.pre.ordinaryAndComparison,undefined);
  const pairStage=JSON.parse(fs.readFileSync(descriptor.result.file)).data;
  assert.equal(pairStage.previous.length,4);
  const basis={...f.basis,facts:state.facts,batches:state.batches};
  assert(continuationReadFact(f.base,f.manifest,basis,readBatch(f.base,f.verified.jobIndex,0)[0],descriptor).accepted);
  sampleReceipts.push(pin(json(join(root,'continuation-large.private.json'),{records,state,resolved,noNativeController:true})));
});
test('static continuation incomplete original batch80..87 completes only with exact retained80..84 and actual new85..87 raw receipts',async()=>{
  const all=aReadMetadataJobs(),verified=JSON.parse(fs.readFileSync(join(CONTINUATION_REFERENCE.root,'checkpoints/verified.json'))).data;
  const jobs=all.slice(0,85).map(row=>row.data),mapping=new Map([...readIndex(CONTINUATION_REFERENCE.root,verified.mappingIndex)]
    .map(row=>[row.data.id,row.data.target])),known=new Map();
  for(const index of [85,86,87]){
    const tiny=await forensicFixture('continuation-batch10-new-'+index,'export const value'+index+'='+index+';');
    jobs.push(tiny.jobs[0]);for(const pair of tiny.mapping)mapping.set(...pair);
    for(const pair of tiny.known)known.set(...pair);
  }
  const knownFacts=all.slice(0,85).map(envelope=>{
    const receipt=pin(join(CONTINUATION_REFERENCE.root,'module-facts',String(envelope.index).padStart(5,'0')+'.json'));
    const row=JSON.parse(fs.readFileSync(receipt.file));assert(row.facts.accepted);
    return{index:envelope.index,id:envelope.data.id,jobSha256:envelope.sha256,receipt,
      payloadSha256:hash(JSON.stringify(row.facts)),kind:envelope.index===84?'R6_ORDINARY84':'R2_LEGACY_RAW'};
  });
  const data={jobs,mapping,known,outputs:new Map(jobs.map(job=>[job.after.output.file,job.id])),
    entry:verified.entry,expected:verified.expectedNames};
  const f=continuationFixture('continuation-batch10',data,{known:85});
  f.basis.knownRoot=CONTINUATION_REFERENCE.root;f.basis.knownFacts=knownFacts;f.basis.facts=knownFacts;
  const file=join(f.base,'checkpoints/continuation-basis.json'),wrapper=JSON.parse(fs.readFileSync(file));
  wrapper.data=f.basis;fs.writeFileSync(file,JSON.stringify(wrapper)+'\n');
  let phase='verify',sequence=0,previous=null,completed;
  while(phase){
    if(phase==='resolve')break;
    const result=await executeContinuationAttempt(f.base,f.manifest,phase,{sequence:sequence++,previous},t,
      {admit:async()=>knownFacts});
    assert.equal(result.exitCode,0,result.report.failure?.message);
    previous=result.receipt;phase=result.next;
    if(result.report.phase==='extract-00010')completed=JSON.parse(fs.readFileSync(result.report.result.file)).data;
  }
  assert(completed.batchComplete);assert.deepEqual(completed.references.map(row=>row.index),[80,81,82,83,84,85,86,87]);
  assert.equal(completed.facts.length,3);assert(completed.facts.every(row=>row.kind==='RAW_NEW'));
  assert.equal(completed.references[4].kind,'R6_ORDINARY84');
  assert.equal(completed.references[4].receipt.sha256,CONTINUATION_REFERENCE.pins['module-facts/00084.json']);
  sampleReceipts.push(pin(json(join(root,'continuation-batch10.private.json'),{completed,
    onlyThreeTinyNewModulesParsed:true,noCompleteGraphClaim:true,stoppedBeforeResolve:true})));
});
test('static continuation complete resolver preserves cycles diamonds ambiguity defaults provider stars and original expected names instead of accepting counts',async()=>{
  const records=[];
  for(const[name,definitions]of [
    ['cycle',{'entry.js':'export * from "./a.js";','a.js':'export * from "./b.js";export let a=1;',
      'b.js':'export * from "./a.js";export const b=2;'}],
    ['ambiguity',{'entry.js':'export * from "./a.js";export * from "./b.js";',
      'a.js':'export const collision=1;','b.js':'export const collision=2;'}],
    ['provider-star',{'entry.js':'export * from "vue";'}],
    ['commonjs',{'entry.js':'module.exports={value:1};'}],
  ]){
    const data=await fixture('continuation-origin-'+name,definitions);
    const f=continuationFixture('continuation-origin-run-'+name,data),rows=await runTinyContinuation(f);
    const last=rows.at(-1),result=JSON.parse(fs.readFileSync(last.report.result.file)).data;
    if(name==='cycle')assert(result.candidateComplete);
    if(name==='provider-star'||name==='commonjs')assert.equal(last.exitCode,1);
    if(name==='ambiguity')assert(!result.before.barrel.bindings.some(r=>r.name==='collision'));
    records.push({name,exit:last.exitCode,result});
  }
  const data=await fixture('continuation-missing-expected',{'entry.js':'export const actual=1;'});
  data.expected=['expected-but-missing'];
  const f=continuationFixture('continuation-missing-origin',data),rows=await runTinyContinuation(f);
  assert.equal(rows.at(-1).exitCode,1);
  const result=JSON.parse(fs.readFileSync(rows.at(-1).report.result.file)).data;
  assert.equal(result.candidateComplete,false);
  sampleReceipts.push(pin(json(join(root,'continuation-resolution.private.json'),{records,missingExpected:result})));
});
test('continuation finalizer expected reference releases full seal only after complete admission and preserves required object identities',async()=>{
  const node={file:'/fixture/node',bytes:7,sha256:'0'.repeat(64)},spec={root:'/fixture/reference',known:1},
    verified={jobIndex:{count:1},expectedNames:['value']},knownFacts=[{index:0,id:'value'}],events=[];
  const seal={spec,verified,manifest:{node,files:[{file:'/fixture/tool'}]},jobs:[{index:0}],
    inputs:[{file:'/fixture/input'}],history:{complete:true},replacements:[{}],retainedPins:[{}],
    publicInventorySha256:hash('fixture inventory')};
  const make=fault=>vm.runInNewContext('('+continuationExpectedReference.toString()+')',{
    continuationSeal(){events.push('seal');if(fault==='seal')throw sentinel;return seal;},
    async continuationAdmission(actual){
      events.push('admission');assert.equal(actual,seal);
      assert.equal(actual.inputs,seal.inputs);assert.equal(actual.jobs,seal.jobs);
      assert.equal(actual.manifest.files,seal.manifest.files);
      await Promise.resolve();if(fault==='admission')throw sentinel;
      events.push('admitted');return knownFacts;
    }});
  const sentinel=Object.assign(new Error('preserve full admission error'),{code:'FIXTURE_ADMISSION'});
  const expected=await make()();
  assert.deepEqual(events,['seal','admission','admitted']);
  assert.deepEqual(Object.keys(expected).sort(),['knownFacts','manifest','publicInventorySha256','spec','verified']);
  assert.deepEqual(Object.keys(expected.manifest),['node']);
  assert.equal(expected.spec,spec);assert.equal(expected.verified,verified);assert.equal(expected.knownFacts,knownFacts);
  assert.equal(expected.manifest.node,node);assert.notEqual(expected.manifest,seal.manifest);
  assert.equal(expected.publicInventorySha256,seal.publicInventorySha256);
  for(const fault of ['seal','admission'])await assert.rejects(make(fault),error=>error===sentinel);
  sampleReceipts.push(pin(json(join(root,'continuation-expected-reference.private.json'),{
    expected,omitted:Object.keys(seal).filter(key=>!(key in expected)),
    fullAdmissionBeforeProjection:true,requiredIdentityPreserved:true,noProductionReferenceRead:true})));
});
test('static continuation finalizer requires generic cleanup complete history resolution and full inputs while retaining primary failures with stubs',async()=>{
  const records=[],functionSource=finalizeContinuation.toString(),output='/fixture/continuation';
  for(const fault of ['none','generic','inputs','history','terminal-failure','seal','admission','predecessor','reconstruction',
    'incomplete-proof','nonfinal','native-failure','recording']){
    const protocol={fixture:true},sentinel=Object.assign(new Error(fault),{code:'FIXTURE_'+fault}),receipts=[],events=[];
    const seal={spec:{root:'/fixture/reference'},verified:{jobIndex:{count:2}},manifest:{node:{file:'/fixture/node'}},
      publicInventorySha256:'fixed',jobs:[],inputs:[]},knownFacts=[];
    const proofPin={file:'/fixture/proof',bytes:10,sha256:'0'.repeat(64)};
    const state={protocol,segment:0,result:proofPin};
    const env={
      join,LIMITS,Object,loadManifest:()=>({continuation:protocol}),continuationBinding:()=>protocol,
      equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),need:(x,code)=>{if(!x)throw Object.assign(new Error(code),{code});},
      finalize:async()=>{if(['generic','recording'].includes(fault))throw sentinel;
        return{cleanup:{file:'/fixture/generic-cleanup'},allOwnedUnitsProcessesExited:true};},
      continuationRehash:()=>{if(fault==='inputs'){
        sentinel.continuationInputFailure={requiredRecords:3,checkedRecords:1,stable:false,complete:false};throw sentinel;
      }return{stable:true,complete:true,records:3};},
      inspectPhaseHistory:()=>({integrity:true,complete:fault!=='history',successfulTerminal:fault!=='terminal-failure',
        chain:{tip:{file:'/fixture/tip'},terminalPhase:'resolve'}}),
      continuationBasis:()=>({plan:{segment:0,finalSegment:fault!=='nonfinal',nextSegment:1},
        verified:{jobIndex:{count:2}},publicInventorySha256:'fixed'}),
      continuationReconstruct:(base,manifest,{expected})=>{
        events.push('reconstruction');if(fault==='reconstruction')throw sentinel;
        assert.equal(expected.spec,seal.spec);assert.equal(expected.verified,seal.verified);
        assert.equal(expected.knownFacts,knownFacts);assert.equal(expected.manifest.node,seal.manifest.node);
        assert.equal(expected.inputs,undefined);assert.equal(expected.jobs,undefined);
        return{state,statePin:{file:'/fixture/state'},terminalResult:proofPin,reconstructionSha256:'fixture'};},
      continuationSeal:()=>{events.push('seal');if(fault==='seal')throw sentinel;return seal;},
      continuationAdmission:async actual=>{
        events.push('admission');assert.equal(actual,seal);if(fault==='admission')throw sentinel;return knownFacts;},
      loadContinuationPredecessor:async()=>{events.push('predecessor');if(fault==='predecessor')throw sentinel;},
      fs:{existsSync:file=>file.endsWith('segment-state.private.json')},assertPin:p=>p,
      json:file=>file.endsWith('checkpoints/continuation-basis.json')?{data:{predecessor:{root:'/fixture/old'}}}:
        file==='/fixture/tip'?{result:proofPin}:file==='/fixture/proof'?
        {data:{candidateComplete:true,requiredModules:fault==='incomplete-proof'?1:2,publicInventorySha256:'fixed'}}:
        file==='/fixture/generic-cleanup'?{allOwnedUnitsProcessesExited:true,
          originalExecution:{closeObserved:true,code:fault==='native-failure'?1:0},
          primaryFailure:fault==='native-failure'?{code:'DEADLINE_AFTER_REPORT'}:null}:state,
      pin:file=>({file,bytes:1,sha256:'1'.repeat(64)}),
      receipt:(file,data,bound)=>{if(fault==='recording')throw new Error('recording');
        receipts.push({file,data,bytes:Buffer.byteLength(serializeReceipt(data,bound))});},
    };
    env.continuationExpectedReference=vm.runInNewContext('('+continuationExpectedReference.toString()+')',env);
    const fn=vm.runInNewContext('('+functionSource+')',env);let result,thrown;
    try{result=await fn(output);}catch(error){thrown=error;}
    if(['generic','inputs','seal','admission','predecessor','reconstruction','recording'].includes(fault))
      assert.equal(thrown,sentinel);
    if(fault==='history')assert(thrown);
    if(fault==='none')assert.equal(result.staticProofComplete,true);
    if(['incomplete-proof','nonfinal','native-failure','terminal-failure'].includes(fault))
      assert.equal(result.staticProofComplete,false);
    if(fault==='terminal-failure'){assert.equal(result.segmentComplete,false);assert.deepEqual(events,[]);}
    if(fault==='none')assert.deepEqual(events,['seal','admission','predecessor','reconstruction']);
    if(['seal','admission','predecessor','reconstruction'].includes(fault)){
      assert(!receipts.some(row=>row.file.endsWith('/continuation-final.private.json')));
      assert.equal(receipts.at(-1).data.stage,'continuation-state-reconstruction');
    }
    if(fault==='native-failure'){assert.equal(result.segmentComplete,false);assert.equal(result.nextSegment,null);}
    for(const receipt of receipts){assert(receipt.bytes<=LIMITS.facts);assert.equal(receipt.data.compileAccepted,false);}
    if(fault==='recording')assert(thrown.continuationRecordingFailure);
    if(fault==='inputs')assert.equal(receipts.at(-1).data.inputs.checkedRecords,1);
    records.push({fault,result,thrown:thrown?{code:thrown.code,message:thrown.message}:null,receipts,events,
      exactPrimaryPreserved:thrown===sentinel});
  }
  sampleReceipts.push(pin(json(join(root,'continuation-finalizer.private.json'),{records,nativeInvocation:false})));
});
test('continuation correction actual attempt controls preserve primary errors and fail closed after required state or later recording failures; old source fails',async()=>{
  const oldFile=join(workspace,'.artifacts/l02-continuation-correction-20261204-33b1b661/scripts/audit-vue3-materialized-exports.mjs');
  assertPin({file:oldFile,sha256:'783b8656f5a23bb481511f60c9069e5dc5a9f6b6a97e1cf26f59c0e7ec1bb4b7'});
  const source=fs.readFileSync(oldFile,'utf8'),a=source.indexOf('export async function executeContinuationAttempt('),
    b=source.indexOf('\nfunction continuationState',a),old=source.slice(a+7,b),controls=[];
  for(const fault of ['state','output','tools','compile','report','state+tools+compile+report']){
    const primary=Object.assign(new Error('primary-'+fault),{code:fault==='output'?'TOTAL_OUTPUT_BYTE_BOUND':'PRIMARY_'+fault});
    const recording=Object.assign(new Error('secondary recording'),{code:'SECONDARY_RECORDING'});
    const run=async body=>{
      const events=[],p=file=>({file,bytes:1,sha256:'0'.repeat(64)}),basis={plan:{
        phases:['verify'],segment:0,startBatch:0,endBatch:0,nextBatch:1,nextSegment:1}};
      let first=true;
      const trigger=kind=>{
        if(fault===kind||(kind==='state'&&fault==='output')||fault.split('+').includes(kind)){
          const error=first?primary:recording;first=false;throw error;
        }
      };
      const env={CANONICAL_PAGES,LIMITS,continuationExtract(){},continuationLarge(){},continuationResolve(){},
        validateContinuationRuntime(){},continuationRuntimePredecessor(){},
        continuationBasis:()=>basis,need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});},
        normalizePhaseAttempt:(_o,_m,_p,row)=>row,beginPhaseAttempt:()=>p('/fixture/start'),
        activeComparisonPhase:null,partitionComparisonWork:()=>canonicalWork(),createComparisonWitness:()=>({entries:[]}),
        pin:p,join,hash,checkpoint:()=>p('/fixture/result'),continuationState:()=>({facts:[],batches:[]}),
        continuationStateRecord:()=>({fixture:true}),retainPartitionFailure(){},
        recordToolSet(){trigger('tools');return{};},
        receipt(file,data){if(file.endsWith('segment-state.private.json'))trigger('state');
          if(file.endsWith('compile-result.private.json'))trigger('compile');events.push({file,data:structuredClone(data)});},
        recordPhaseAttempt(_o,_m,_p,_a,report,next){trigger('report');events.push({report:structuredClone(report),next});
          return p('/fixture/report');}};
      let result,error;try{result=await vm.runInNewContext('('+body+')',env)('/fixture/out',{},'verify',
        {sequence:0,previous:null},{});}catch(e){error=e;}
      return{result,error,events};
    };
    const before=await run(old),after=await run(executeContinuationAttempt.toString());
    assert.equal(after.result.exitCode,1);assert.equal(after.result.report.ok,false);assert.equal(after.result.next,null);
    assert.equal(after.result.primaryError,primary);assert.equal(after.result.report.failure.code,primary.code);
    assert(after.result.report.recordingFailures?.every(r=>r.code==='SECONDARY_RECORDING')??true);
    assert(before.error||before.result.exitCode===0||before.result.report.ok);
    assert(!after.events.some(e=>e.data?.status==='STATIC_AUDIT_SEGMENT_ONLY'));
    controls.push({fault,old:{thrown:before.error?.message,exit:before.result?.exitCode,ok:before.result?.report.ok},
      corrected:{exit:after.result.exitCode,report:after.result.report},originalIdentityPreserved:true});
  }
  sampleReceipts.push(pin(json(join(root,'continuation-correction-failures.private.json'),{controls,nativeInvocation:false})));
});
test('continuation correction runtime role hashes complete small fixtures and rejects stale identities mutation symlink arbitrary roles and incomplete assignment',async()=>{
  await tools();
  const file=write(join(root,'runtime-fixture/node'),'small exact runtime fixture\n'),node=pin(file);
  const outer={net:'outer-net',mnt:'outer-mnt',pid:'outer-pid'},inner={net:'inner-net',mnt:'inner-mnt',pid:'inner-pid'};
  const identity=()=>({pid:23,exe:file,startTicks:'123',rssKiB:100,hwmKiB:100,namespaces:inner});
  const manifest={node,outerNamespaces:outer},proof=validateContinuationRuntime(manifest,node,{identity});
  assert.equal(proof.bytesHashed,fs.statSync(file).size);assert.deepEqual(proof.actual,node);assert(proof.wholeHash);
  const negatives=[];
  for(const fault of ['hash','count','role','exe','start','namespace','rss','midread']){
    let calls=0;const altered={...node};
    if(fault==='hash')altered.sha256='0'.repeat(64);if(fault==='count')altered.bytes++;
    const m=fault==='role'?{...manifest,node:{...node,file:'/other-tool'}}:
      ['hash','count'].includes(fault)?{...manifest,node:altered}:manifest;
    assert.throws(()=>validateContinuationRuntime(m,altered,{identity:()=>{
      const row=identity();calls++;if(fault==='exe')row.exe='/foreign';
      if(fault==='namespace')row.namespaces=outer;if(fault==='rss')row.rssKiB=LIMITS.mainKiB+1;
      if(fault==='start'&&calls>1)row.startTicks='124';return row;
    },check:(expected,bound)=>{
      if(fault==='midread'){
        const original=fs.readSync;let changed=false;
        fs.readSync=function(...args){const count=original.apply(this,args);if(count&&!changed){changed=true;
          fs.appendFileSync(file,'changed');}return count;};
        try{return assertPin(expected,bound);}finally{fs.readSync=original;fs.writeFileSync(file,'small exact runtime fixture\n');}
      }return assertPin(expected,bound);
    }}),/CONTINUATION_|INPUT_/);negatives.push(fault);
  }
  const link=join(root,'runtime-fixture/link');fs.symlinkSync(file,link);
  assert.throws(()=>validateContinuationRuntime({...manifest,node:{...node,file:link}},{...node,file:link},
    {identity:()=>({...identity(),exe:link})}),/SYMLINK_INPUT_IDENTITY/);
  const job={id:'fixture',kind:'module',code:{bytes:1},after:{output:{bytes:1},map:{bytes:1}}};
  const envelopes=[{index:0,data:job,sha256:hash(JSON.stringify(job))}],asset=pin(write(join(root,'runtime-fixture/tool'),'tool'));
  const plan=planContinuation(envelopes,0,0,[node,asset],{runtime:node});
  assert.equal(plan.assets,1);assert.equal(plan.groups.reduce((n,g)=>n+g.count,0)+1,2);
  assert.throws(()=>planContinuation(envelopes,0,0,[asset],{runtime:node}),/CONTINUATION_RUNTIME_MISSING/);
  assert.throws(()=>planContinuation(envelopes,0,0,[node,node],{runtime:node}),/CONTINUATION_INPUT_SCHEMA/);
  const data=await forensicFixture('runtime-required-predecessor','export const value=1;');
  data.known.set(node.file,node);
  const f=continuationFixture('runtime-required-predecessor-run',data,{range:{runtime:node},manifest});
  const start=await executeContinuationAttempt(f.base,f.manifest,'verify',{sequence:0,previous:null},null);
  const forged=await executeContinuationAttempt(f.base,f.manifest,'reference-99999',
    {sequence:1,previous:start.receipt},null,{runtime:()=>({wholeHash:false,stable:true,actual:node})});
  assert.equal(forged.exitCode,0);
  const refused=await executeContinuationAttempt(f.base,f.manifest,f.plan.phases[2],
    {sequence:2,previous:forged.receipt},null);
  assert.equal(refused.exitCode,1);assert.equal(refused.next,null);
  assert.equal(refused.report.failure.code,'CONTINUATION_RUNTIME_PREDECESSOR');
  assert.equal(fs.existsSync(join(f.base,'new-facts')),false);
  sampleReceipts.push(pin(json(join(root,'continuation-runtime.private.json'),{proof,negatives,plan,
    forgedRuntimeCannotAuthorizeAssetOrParser:refused,realRuntimeHash:false,namespaceLaunched:false})));
});
test('continuation correction actual constructor and reconstructed two-run resume preserve finite frontiers and reject resealed progress before root or parser',async()=>{
  await tools();
  const definitions={'entry.js':Array.from({length:16},(_,i)=>`export * from "./leaf${i}.js";`).join('\n')};
  for(let i=0;i<16;i++)definitions['leaf'+i+'.js']='export const value'+i+'='+i+';';
  const data=await fixture('continuation-two-run-input',definitions),ref=phaseFixture('continuation-two-run-reference',data);
  assert.equal(data.jobs.length,17);
  const node=pin(write(join(ref.base,'node-fixture'),'whole tiny runtime\n'));
  const referenceManifest={node,sources:[]};fs.writeFileSync(join(ref.base,'build-inputs.private.json'),JSON.stringify(referenceManifest)+'\n');
  const jobs=[...readIndex(ref.base,ref.verified.jobIndex)];
  const inputs=[...new Map([...ref.known.values(),node,
    ...ref.verified.jobIndex.shards,...ref.verified.mappingIndex.shards].map(row=>[row.file,row])).values()];
  const seal={spec:{root:ref.base,known:0,modules:17,publicNames:data.expected.length},manifest:referenceManifest,
    verified:ref.verified,inputs,jobs,replacements:[],retainedPins:[],publicInventorySha256:hash(JSON.stringify(data.expected))};
  const linkedPlan=pin(write(join(ref.base,'linked-plan-fixture.json'),'{}\n'));
  seal.linkedPlan=linkedPlan;
  const constructContext=continuationAdapterContext(CONTINUATION_PREDECESSOR,seal,[]);
  constructContext.continuationBinding=continuationBinding;
  const bases=[],construct=constructContext.prepareContinuation;
  const outer=Object.fromEntries(['net','mnt','pid'].map(n=>[n,fs.readlinkSync('/proc/self/ns/'+n)]));
  const runtime=(manifest,expected)=>validateContinuationRuntime(manifest,expected,{identity:()=>({
    pid:31,exe:node.file,startTicks:'321',rssKiB:100,hwmKiB:100,
    namespaces:Object.fromEntries(Object.keys(outer).map(n=>[n,'fixture-isolated-'+n]))})});
  const complete=async(base,manifest)=>{
    const f={base,manifest},records=await runTinyContinuation(f,{runtime});
    assert(records.every(r=>r.exitCode===0),JSON.stringify(records.map(r=>r.report.failure)));
    const history=inspectPhaseHistory(base,manifest);
    const owned=pin(json(join(base,'owned-cleanup.fixture.json'),{allOwnedUnitsProcessesExited:true,
      originalExecution:{closeObserved:true,code:0},primaryFailure:null,resourceViolation:null,originalCleanupFailure:null}));
    const generic={allOwnedUnitsProcessesExited:true,cleanup:owned,inputStability:{stable:true},phaseHistory:history,
      staticProofComplete:false,compileAccepted:false};
    json(join(base,'audit-final.private.json'),generic);
    const finalizeFn=vm.runInNewContext('('+finalizeContinuation.toString()+')',{
      loadManifest:()=>manifest,need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});},equal:(a,b)=>hash(JSON.stringify(a))===hash(JSON.stringify(b)),
      continuationBinding,finalize:async()=>generic,assertPin,json:file=>JSON.parse(fs.readFileSync(file)),
      continuationRehash,inspectPhaseHistory,continuationBasis:()=>({
        ...JSON.parse(fs.readFileSync(join(base,'checkpoints/continuation-basis.json'))).data}),
      continuationExpectedReference:vm.runInNewContext('('+continuationExpectedReference.toString()+')',{
        continuationSeal:()=>seal,continuationAdmission:async()=>[]}),
      continuationReconstruct,fs,pin,join,LIMITS,receipt:json,Object});
    const final=await finalizeFn(base);
    assert(final.segmentComplete);assert.equal(final.compileAccepted,false);
    return{records,final,checked:continuationResume(base,{...seal,knownFacts:[]})};
  };
  const firstRoot=join(root,'continuation-run-one'),restoreBudget=setOutputBudget(firstRoot);
  // Constructor creates only fixture output. All native helpers are replaced above.
  restoreBudget();
  let firstManifest,secondManifest,first,second;
  try{
    firstManifest=await construct(firstRoot,join(workspace,BASIS.root),
      {staticContinuation:true,continuationSegment:0,continuationStartBatch:0,continuationMaxBatches:2});
    bases.push(firstRoot);first=await complete(firstRoot,firstManifest);
    assert.equal(first.final.nextBatch,2);assert.equal(first.checked.state.facts.length,16);
    assert.deepEqual(first.checked.state.batches.map(r=>r.batch),[0,1]);
    const expected=await vm.runInNewContext('('+continuationExpectedReference.toString()+')',{
      continuationSeal:()=>seal,continuationAdmission:async()=>[]})(),attacks=[],stateFile=join(firstRoot,'segment-state.private.json'),
      finalFile=join(firstRoot,'continuation-final.private.json');
    const stateBytes=fs.readFileSync(stateFile),finalBytes=fs.readFileSync(finalFile);
    for(const mutation of ['result','fact','duplicate','gap','reorder','batch','frontier','900']){
      const state=JSON.parse(stateBytes),final=JSON.parse(finalBytes);
      if(mutation==='result')state.result={...state.result,file:'/unlinked/result'};
      if(mutation==='fact')state.facts[0].payloadSha256='0'.repeat(64);
      if(mutation==='duplicate')state.facts[1]=state.facts[0];
      if(mutation==='gap')state.facts.splice(1,1);
      if(mutation==='reorder')[state.facts[0],state.facts[1]]=[state.facts[1],state.facts[0]];
      if(mutation==='batch')state.batches[1].batch=0;
      if(mutation==='frontier')state.nextBatch=3;
      if(mutation==='900')state.facts[0].producer={sequence:900,phase:'extract-00900'};
      fs.writeFileSync(stateFile,JSON.stringify(state)+'\n');final.state=pin(stateFile);
      fs.writeFileSync(finalFile,JSON.stringify(final)+'\n');
      const output=join(root,'resume-reject-'+mutation);
      await assert.rejects(()=>construct(output,join(workspace,BASIS.root),
        {staticContinuation:true,continuationSegment:1,continuationPrevious:firstRoot,continuationStartBatch:2,
          continuationMaxBatches:1}),/CONTINUATION_RESUME_STATE/);
      assert.equal(fs.existsSync(output),false);attacks.push(mutation);
      fs.writeFileSync(stateFile,stateBytes);fs.writeFileSync(finalFile,finalBytes);
    }
    for(const mutation of ['final-result','final-frontier','final-native','final-history']){
      const final=JSON.parse(finalBytes);
      if(mutation==='final-result')final.terminalResult={...final.terminalResult,file:'/unlinked/result'};
      if(mutation==='final-frontier')final.nextBatch++;
      if(mutation==='final-native')final.nativeExecution.code=1;
      if(mutation==='final-history')final.history.chain.terminalSequence=900;
      fs.writeFileSync(finalFile,JSON.stringify(final)+'\n');
      assert.throws(()=>continuationResume(firstRoot,expected),/CONTINUATION_RESUME_CERTIFICATE/);
      attacks.push(mutation);fs.writeFileSync(finalFile,finalBytes);
    }
    for(const mutation of ['runtime','manifest','job','public','source']){
      const changed=structuredClone(expected);
      if(mutation==='runtime')changed.manifest.node.sha256='0'.repeat(64);
      if(mutation==='manifest')changed.spec.root='/foreign/reference';
      if(mutation==='job')changed.verified.jobIndex.shards[0].sha256='0'.repeat(64);
      if(mutation==='public')changed.publicInventorySha256='0'.repeat(64);
      if(mutation==='source')changed.knownFacts=[{index:0,receipt:{file:'/foreign/source'}}];
      assert.throws(()=>continuationResume(firstRoot,changed),/CONTINUATION_RESUME_REFERENCE/);attacks.push(mutation);
    }
    const secondRoot=join(root,'continuation-run-two');
    secondManifest=await construct(secondRoot,join(workspace,BASIS.root),
      {staticContinuation:true,continuationSegment:1,continuationPrevious:firstRoot,
        continuationStartBatch:2,continuationMaxBatches:1});
    bases.push(secondRoot);second=await complete(secondRoot,secondManifest);
    assert.equal(second.final.nextBatch,null);assert.equal(second.checked.state.facts.length,17);
    assert.equal(second.checked.state.batches[2].references.length,1);
    assert(second.final.staticProofComplete);assert.equal(second.final.compileAccepted,false);
    assert(second.records.some(r=>r.report.phase==='resolve'));
    assert.equal(first.records.filter(r=>r.report.phase==='reference-99999').length,1);
    assert.equal(second.records.filter(r=>r.report.phase==='reference-99999').length,1);
    const originalNode=fs.readFileSync(node.file);fs.appendFileSync(node.file,'drift');
    assert.throws(()=>continuationRehash(secondRoot,secondManifest),error=>{
      assert.equal(error.code,'INPUT_PIN_DRIFT');assert.equal(error.continuationInputFailure.complete,false);
      assert(error.continuationInputFailure.checkedRecords<error.continuationInputFailure.requiredRecords);return true;
    });
    assert.throws(()=>continuationResume(secondRoot,expected,{rehash:false,validateFacts:false}),/INPUT_PIN_DRIFT/);
    fs.writeFileSync(node.file,originalNode);
    const commands=parseContinuationArguments(['--static-continuation','--continuation-start-batch','10',
      '--continuation-max-batches','2']);assert.equal(commands.continuationStartBatch,10);
    assert.equal(commands.continuationMaxBatches,2);
    sampleReceipts.push(pin(json(join(root,'continuation-two-run.private.json'),{first,second,attacks,
      actualConstructor:true,nativeCleanupStubbed:true,realRuntimeHash:false,realModulesParsed:false})));
  }finally{
    // Clear the constructor's output accounting, without altering globals or resolver.
    restoreBudget();
  }
});
test('continuation correction finite ranges reserve ledger and terminal space and preserve failed interrupted large stages without next or state',async()=>{
  const data=await forensicFixture('continuation-range-failure-input','export const value=1;\n/*'+'x'.repeat(66000)+'*/');
  const jobs=Array.from({length:96},(_,index)=>({index,data:{...data.jobs[0],id:'fixture-'+index},
    sha256:hash(JSON.stringify({...data.jobs[0],id:'fixture-'+index}))}));
  assert.throws(()=>planContinuation(jobs,0,0,[],{startBatch:0,maxBatches:12}),/CONTINUATION_RANGE_OUTPUT_BOUND/);
  assert.throws(()=>planContinuation(jobs,0,0,[],{startBatch:0,maxBatches:0}),/CONTINUATION_SEGMENT_BOUND/);
  const controls=[];
  for(const mode of ['failed','interrupted']){
    const f=continuationFixture('continuation-range-'+mode,data),rows=[];
    let phase='verify',sequence=0,previous=null;
    while(phase!=='large-00000-pre'){
      const result=await executeContinuationAttempt(f.base,f.manifest,phase,{sequence:sequence++,previous},null,
        {admit:async()=>[]});assert.equal(result.exitCode,0);rows.push(result);previous=result.receipt;phase=result.next;
    }
    if(mode==='interrupted')beginPhaseAttempt(f.base,f.manifest,phase,{sequence,previous});
    else{
      const sentinel=Object.assign(new Error('tiny stage failure'),{code:'FIXTURE_LARGE_STAGE'});
      const result=await executeContinuationAttempt(f.base,f.manifest,phase,{sequence,previous},null,{large:()=>{throw sentinel;}});
      assert.equal(result.primaryError,sentinel);assert.equal(result.exitCode,1);assert.equal(result.next,null);rows.push(result);
    }
    assert.equal(fs.existsSync(join(f.base,'segment-state.private.json')),false);
    const history=inspectPhaseHistory(f.base,f.manifest);
    assert.equal(history.reason,mode==='failed'?'FAILED_TERMINAL':'INTERRUPTED_UNREPORTED_PHASE');
    assert.throws(()=>continuationReconstruct(f.base,f.manifest),/CONTINUATION_RESUME_HISTORY/);
    controls.push({mode,rows,history});
  }
  sampleReceipts.push(pin(json(join(root,'continuation-range-failures.private.json'),{controls,noNativeRun:true})));
});
test('continuation prefix fix exact old constructor fails known85 collection while corrected collector skips only exact prefix and requires all staged pins before root',async()=>{
  const oldPin=assertPin({file:join(workspace,
    '.artifacts/l02-continuation-prefix-fix-20261204-8bbc5999/scripts/audit-vue3-materialized-exports.mjs'),
    sha256:'f1efff479a701e5d821931383544098c16604d3d77915263c2f1676eb67c4195'});
  const oldSource=fs.readFileSync(oldPin.file,'utf8'),source=fs.readFileSync(join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),'utf8');
  const priorRoot=join(root,'prefix-collector-source'),output=join(root,'prefix-collector-next');
  const knownFacts=Array.from({length:85},(_,index)=>({index,receipt:pin(json(join(priorRoot,'known',index+'.json'),{index}))}));
  const facts=[...knownFacts,...[85,86,87].map(index=>({index,receipt:pin(json(join(priorRoot,'new',index+'.json'),{index}))}))];
  const result=pin(json(join(priorRoot,'checkpoints/extract-00010.json'),{fixture:'actual staged result bytes'}));
  const manifestPin=pin(json(join(priorRoot,'build-inputs.private.json'),{sources:[]}));
  const prefix=Array.from({length:10},(_,batch)=>({batch,references:knownFacts.slice(batch*8,batch*8+8),authenticatedPrefixOnly:true}));
  const batches=[...prefix,{batch:10,references:facts.slice(80),output:priorRoot,result,manifestPin}];
  const ledger=pin(write(join(priorRoot,'inputs.jsonl'),JSON.stringify(knownFacts[0].receipt)+'\n'));
  const pins=Object.fromEntries(['continuation-final.private.json','segment-state.private.json','audit-final.private.json',
    'owned.json','checkpoints/continuation-basis.json'].map(name=>[name,pin(json(join(priorRoot,name),{fixture:name,data:{}}))]));
  const sentinel=Object.assign(new Error('planner reached, no root requested'),{code:'FIXTURE_PLAN_STOP'});
  const run=async(code,rows=batches)=>{
    const events=[],state={facts,batches:rows,nextBatch:11},manifest={sources:[]};
    const env={...continuationPrefixDependencies(code),workspace,BASIS,join,pin,
      validateContinuationOptions(){},continuationSeal:()=>({spec:{root:priorRoot,known:85},inputs:[],jobs:[],manifest:{node:{}}}),
      continuationAdmission:async()=>knownFacts,continuationResume:()=>({state,manifest,basis:{priorOutputs:[],ledger},
        finalPin:pins['continuation-final.private.json'],ownedPin:pins['owned.json'],
        final:{nextSegment:1,state:pins['segment-state.private.json'],cleanup:pins['audit-final.private.json'],
          history:{chain:{tip:result}}}}),
      read:file=>fs.readFileSync(file,'utf8'),phaseChainWithBasis:()=>({entries:[]}),binding:()=>({}),
      continuationOwnReadPins:()=>[],
      planContinuation(_jobs,_known,_segment,inputs){events.push({event:'planner',pins:inputs});throw sentinel;},
      freshRoot(){assert.fail('collector fault must precede fresh root');}};
    if(code.includes('export async function continuationPreparationReference(')){
      const body=(begin,end)=>{
        const start=code.indexOf(begin),finish=code.indexOf(end,start);assert(start>=0&&finish>start);
        return code.slice(start,finish).replace(/^export /,'');
      };
      env.continuationConstructionRecipe=vm.runInNewContext('('+body('function continuationConstructionRecipe(',
        '\nexport async function continuationPreparationReference')+')',env);
      env.continuationPreparationReference=vm.runInNewContext('('+body('export async function continuationPreparationReference(',
        '\nasync function continuationPreparationPrevious')+')',env);
      env.continuationPreparationPrevious=vm.runInNewContext('('+body('async function continuationPreparationPrevious(',
        '\nfunction continuationResumeBatchPins')+')',env);
    }
    const a=code.indexOf('export async function prepareContinuation('),b=code.indexOf('\nasync function launchContinuation',a);
    const fn=vm.runInNewContext('('+code.slice(a+7,b)+')',env);let error;
    try{await fn(output,join(workspace,BASIS.root),{staticContinuation:true,continuationSegment:1,
      continuationPrevious:priorRoot,continuationStartBatch:11,continuationMaxBatches:1});}catch(caught){error=caught;}
    return{error,events};
  };
  const before=await run(oldSource),after=await run(source);
  assert.equal(before.error.name,'TypeError');assert.match(before.error.message,/undefined.*file/);
  assert.equal(before.events.length,0);assert.equal(after.error,sentinel);assert.equal(after.events.length,1);
  assert(after.events[0].pins.every(row=>row?.file));assert.equal(fs.existsSync(output),false);
  const controls=[];
  for(const attack of ['missing-result','missing-manifest','malformed-result','stale-result','stale-manifest',
    'later-prefix-flag','wrong-prefix-index','wrong-prefix-reference','reordered-prefix','duplicate-prefix',
    'sparse-prefix','sparse-staged','unlinked900','current-output','changed-known-receipt']){
    const rows=structuredClone(batches);
    if(attack==='missing-result')delete rows[10].result;
    if(attack==='missing-manifest')delete rows[10].manifestPin;
    if(attack==='malformed-result')rows[10].result.bytes='1';
    if(attack==='stale-result')rows[10].result.sha256='0'.repeat(64);
    if(attack==='stale-manifest')rows[10].manifestPin.sha256='0'.repeat(64);
    if(attack==='later-prefix-flag')rows[10].authenticatedPrefixOnly=true;
    if(attack==='wrong-prefix-index')rows[0].batch=1;
    if(attack==='wrong-prefix-reference')rows[0].references[0].index=84;
    if(attack==='reordered-prefix')[rows[0],rows[1]]=[rows[1],rows[0]];
    if(attack==='duplicate-prefix')rows[1]=rows[0];
    if(attack==='sparse-prefix')delete rows[1];
    if(attack==='sparse-staged')delete rows[10];
    if(attack==='unlinked900')rows[10].result.file=join(priorRoot,'checkpoints/extract-00900.json');
    if(attack==='current-output')rows[10].output=output;
    if(attack==='changed-known-receipt')rows[0].references[0].receipt.sha256='0'.repeat(64);
    const got=await run(source,rows);assert.notEqual(got.error,sentinel,attack);
    assert.match(got.error.code??'',/CONTINUATION_RESUME_|INPUT_PIN_DRIFT/,attack);
    assert.equal(got.events.length,0);assert.equal(fs.existsSync(output),false);
    controls.push({attack,code:got.error.code,message:got.error.message});
  }
  sampleReceipts.push(pin(json(join(root,'continuation-prefix-collector.private.json'),{
    exactOldConstructor:hash(oldSource),before:{code:before.error.name,message:before.error.message},
    correctedReachedPlanner:true,merged:after.events[0].pins,controls,
    alreadyAuthenticatedResumeStubOnlyToIsolateCollector:true,noNativeOrRealPreparation:true})));
});
async function tinyIf94Replacement(jobs,tiny,name){
  const base=join(root,name),file=write(join(base,'source.js'),strictIfSource+'\nexport const value=94;');
  const destination=join(base,'materialized.js'),mapping=new Map([[file,destination]]);
  const generated=await h.linked.rewriteResolved(t.babel,fs.readFileSync(file,'utf8'),file,destination,[],mapping,prior.external);
  write(destination,generated.code);json(destination+'.map',generated.map);
  const source={id:file,kind:'module',original:pin(file),code:pin(file),map:null,edges:[],
    after:{output:pin(destination),map:pin(destination+'.map')}};
  const job={...source,after:{...source.after,index:94,key:source.id,kind:'module',original:source.original}};
  jobs[94]=job;tiny.jobs[9]=job;
  tiny.mapping.set(job.id,job.after.output.file);
  for(const row of [job.original,job.code,job.after.output,job.after.map])tiny.known.set(row.file,row);
  const raw=pairFacts(t,job,mapping,new Map([[destination,file]]),providerMaps(prior.external),new Map([[file,pin(file)]]));
  assert.equal(raw.accepted,false);
  return{...CONTINUATION_IF94,id:job.id,jobSha256:hash(JSON.stringify(job)),
    pre:{bytes:job.code.bytes,sha256:job.code.sha256},post:{...job.after.output},
    map:{bytes:job.after.map.bytes,sha256:job.after.map.sha256},rawPre:raw.pre.astHash,rawPost:raw.post.astHash};
}
test('continuation prefix fix known85 completes mixed batch10 then constructs and completes batch11 with actual resume and exact merged input union',async()=>{
  await tools();
  const originalJobs=aReadMetadataJobs().slice(0,85),originalVerified=JSON.parse(fs.readFileSync(
    join(CONTINUATION_REFERENCE.root,'checkpoints/verified.json'))).data;
  const definitions=Object.fromEntries(Array.from({length:12},(_,i)=>['leaf'+i+'.js','export const value'+i+'='+i+';']));
  const tiny=await fixture('continuation-known85-unseen-fixtures',definitions,'leaf0.js');
  const base=join(root,'continuation-known85-reference');fs.mkdirSync(base);
  const knownFacts=originalJobs.map(envelope=>{
    const original=pin(join(CONTINUATION_REFERENCE.root,'module-facts',String(envelope.index).padStart(5,'0')+'.json'));
    const bytes=fs.readFileSync(original.file),row=JSON.parse(bytes);
    assert(row.facts.accepted);assert.equal(row.factsSha256,hash(JSON.stringify(row.facts)));
    if(envelope.index<84){
      assert.equal(row.provenance.comparisonReuse.newDigestComputed,false);
      assert.equal(row.provenance.comparisonReuse.mode,'LEGACY_RAW_EQUAL_ONLY');
    }else assert.equal(row.facts.ordinaryAndDecision.mode,'ORDINARY_AND_WHOLE_DIGEST_EQUALITY');
    const receipt=pin(write(join(base,'module-facts',String(envelope.index).padStart(5,'0')+'.json'),bytes));
    assert.equal(receipt.sha256,original.sha256);
    return{index:envelope.index,id:envelope.data.id,jobSha256:envelope.sha256,receipt,
      payloadSha256:row.factsSha256,kind:envelope.index===84?'R6_ORDINARY84':'R2_LEGACY_RAW'};
  });
  const jobs=[...originalJobs.map(row=>row.data),...tiny.jobs];
  const if94Spec=await tinyIf94Replacement(jobs,tiny,'known85-if94');
  const jobIndex=writeIndex(base,'jobs',jobs);
  assert.equal(jobs.length,97);
  const oldMapping=[...readIndex(CONTINUATION_REFERENCE.root,originalVerified.mappingIndex)].map(row=>[row.data.id,row.data.target]);
  const mappingIndex=writeIndex(base,'mappings',[...new Map([...oldMapping,...tiny.mapping])].map(([id,target])=>({id,target})));
  const node=pin(write(join(base,'runtime-fixture'),'whole tiny runtime, never production Node\n'));
  const manifest={node,sources:[]};json(join(base,'build-inputs.private.json'),manifest);
  const verified={schema:VERIFIED_SCHEMA,jobIndex,mappingIndex,providers:prior.external,
    entry:tiny.entry,expectedNames:tiny.expected};
  const originalReceipts=knownFacts.map(row=>pin(join(CONTINUATION_REFERENCE.root,'module-facts',String(row.index).padStart(5,'0')+'.json')));
  const inputRows=[...tiny.known.values(),node,...knownFacts.map(row=>row.receipt),...originalReceipts,
    ...jobIndex.shards,...mappingIndex.shards];
  const inputs=[...new Map(inputRows.map(row=>[row.file,row])).values()];
  const seal={spec:{root:base,known:85,modules:97,publicNames:tiny.expected.length},manifest,verified,inputs,
    jobs:[...readIndex(base,jobIndex)],replacements:[],retainedPins:[],publicInventorySha256:hash(JSON.stringify(tiny.expected))};
  seal.linkedPlan=pin(write(join(base,'linked-plan.json'),'{}\n'));
  const api=continuationAdapterContext(CONTINUATION_PREDECESSOR,seal,knownFacts);
  api.CONTINUATION_IF94=if94Spec;
  const construct=api.prepareContinuation;
  const expected={...seal,knownFacts},runtime=(m,p)=>validateContinuationRuntime(m,p,{identity:()=>({
    pid:41,exe:node.file,startTicks:'410',rssKiB:100,hwmKiB:100,
    namespaces:{net:'fixture-net',mnt:'fixture-mnt',pid:'fixture-pid'}})});
  const complete=async(output,m)=>{
    const records=await runTinyContinuation({base:output,manifest:m},{admit:async()=>knownFacts,runtime},api);
    assert(records.every(row=>row.exitCode===0),JSON.stringify(records.map(row=>row.report.failure)));
    const history=inspectPhaseHistory(output,m),owned=pin(json(join(output,'owned-cleanup.fixture.json'),{
      allOwnedUnitsProcessesExited:true,originalExecution:{closeObserved:true,code:0},
      primaryFailure:null,resourceViolation:null,originalCleanupFailure:null}));
    const generic={allOwnedUnitsProcessesExited:true,cleanup:owned,inputStability:{stable:true},phaseHistory:history,
      staticProofComplete:false,compileAccepted:false};json(join(output,'audit-final.private.json'),generic);
    api.finalize=async()=>generic;
    const final=await api.finalizeContinuation(output);assert(final.segmentComplete);assert.equal(final.staticProofComplete,false);
    return{records,final,checked:api.continuationResume(output,expected)};
  };
  const firstRoot=join(root,'continuation-known85-one'),restore=setOutputBudget(firstRoot);restore();
  try{
    const firstManifest=await construct(firstRoot,join(workspace,BASIS.root),{staticContinuation:true,continuationSegment:0,
      continuationStartBatch:10,continuationMaxBatches:1}),first=await complete(firstRoot,firstManifest);
    assert.equal(first.checked.state.facts.length,88);assert.equal(first.checked.state.nextBatch,11);
    assert.equal(first.checked.state.batches.length,11);
    assert(first.checked.state.batches.slice(0,10).every((row,index)=>row.authenticatedPrefixOnly&&row.batch===index&&
      !row.result&&!row.manifestPin));
    assert.deepEqual(first.checked.state.batches[10].references.map(row=>row.index),[80,81,82,83,84,85,86,87]);
    assert.deepEqual(first.checked.state.batches[10].references.map(row=>row.kind),
      ['R2_LEGACY_RAW','R2_LEGACY_RAW','R2_LEGACY_RAW','R2_LEGACY_RAW','R6_ORDINARY84','RAW_NEW','RAW_NEW','RAW_NEW']);
    const stateFile=join(firstRoot,'segment-state.private.json'),finalFile=join(firstRoot,'continuation-final.private.json');
    const stateBytes=fs.readFileSync(stateFile),finalBytes=fs.readFileSync(finalFile),attacks=[];
    for(const attack of ['missing-result','missing-manifest','forged-prefix','wrong-prefix-index','wrong-prefix-reference',
      'reordered','duplicate','sparse','unlinked900','current-output','known-receipt']){
      const state=JSON.parse(stateBytes),final=JSON.parse(finalBytes);
      if(attack==='missing-result')delete state.batches[10].result;
      if(attack==='missing-manifest')delete state.batches[10].manifestPin;
      if(attack==='forged-prefix')state.batches[10].authenticatedPrefixOnly=true;
      if(attack==='wrong-prefix-index')state.batches[0].batch=1;
      if(attack==='wrong-prefix-reference')state.batches[0].references[0].index=84;
      if(attack==='reordered')state.batches.reverse();
      if(attack==='duplicate')state.batches[1]=state.batches[0];
      if(attack==='sparse')state.batches[0]=null;
      if(attack==='unlinked900')state.batches[10].producer.sequence=900;
      if(attack==='current-output')state.batches[10].output=join(root,'continuation-known85-two');
      if(attack==='known-receipt')state.facts[0].receipt.sha256='0'.repeat(64);
      fs.writeFileSync(stateFile,JSON.stringify(state)+'\n');final.state=pin(stateFile);fs.writeFileSync(finalFile,JSON.stringify(final)+'\n');
      const target=join(root,'known85-reject-'+attack);
      await assert.rejects(()=>construct(target,join(workspace,BASIS.root),{staticContinuation:true,continuationSegment:1,
        continuationPrevious:firstRoot,continuationStartBatch:11,continuationMaxBatches:1}));
      assert.equal(fs.existsSync(target),false);attacks.push(attack);
      fs.writeFileSync(stateFile,stateBytes);fs.writeFileSync(finalFile,finalBytes);
    }
    const secondRoot=join(root,'continuation-known85-two'),secondManifest=await construct(secondRoot,join(workspace,BASIS.root),
      {staticContinuation:true,continuationSegment:1,continuationPrevious:firstRoot,continuationStartBatch:11,continuationMaxBatches:1});
    const second=await complete(secondRoot,secondManifest);
    assert.equal(second.checked.state.facts[94].kind,'IF_BLOCK94');
    assert.equal(second.checked.state.facts.length,96);assert.equal(second.checked.state.nextBatch,12);
    assert.equal(second.checked.state.batches.length,12);
    assert.deepEqual(second.checked.state.batches[11].references.map(row=>row.index),[88,89,90,91,92,93,94,95]);
    const ledgerRows=fs.readFileSync(second.checked.basis.ledger.file,'utf8').trim().split('\n').map(JSON.parse),
      ledgerMap=new Map(ledgerRows.map(row=>[row.file,row]));
    assert.equal(ledgerMap.size,ledgerRows.length);assert(ledgerRows.every(row=>row?.file));
    const required=[...inputs,first.checked.finalPin,first.checked.statePin,first.checked.genericPin,first.checked.ownedPin,
      pin(join(firstRoot,'build-inputs.private.json')),pin(join(firstRoot,'checkpoints/continuation-basis.json')),
      first.checked.basis.ledger,...firstManifest.sources];
    for(const row of first.records){
      required.push(row.receipt,row.report.result);
      const report=JSON.parse(fs.readFileSync(row.receipt.file));required.push(report.start);
      if(report.loadedToolFiles?.manifest)required.push(report.loadedToolFiles.manifest);
    }
    for(const row of first.checked.state.facts.slice(85))required.push(row.receipt,row.result,row.manifestPin);
    const completeBatch=first.checked.state.batches[10];required.push(completeBatch.result,completeBatch.manifestPin);
    for(const row of required)assert.deepEqual(ledgerMap.get(row.file),row,row.file);
    assert.deepEqual(JSON.parse(JSON.stringify(second.checked.state.facts.slice(0,85))),knownFacts);
    for(const row of knownFacts)assertPin(row.receipt);
    sampleReceipts.push(pin(json(join(root,'continuation-known85-resume.private.json'),{first,second,attacks,
      ledgerUnion:{records:ledgerRows.length,requiredChecks:required.length,duplicates:0,undefinedRows:0},
      historicalFixedAdmissionStubbed:true,originalKnown85ReceiptBytesCopiedExactly:true,
      noNewLegacySemanticDigest:true,ordinary84RoleRetained:true,firstBatch10:true,secondBatch11:true,
      onlyTiny85to95Parsed:true,noNativeOrProductionRuntimeHash:true})));
  }finally{restore();}
});
let continuationGuardIO=null;
async function continuationGuardFixture(manifest,pins,run){
  const workerModule=createRequire(import.meta.url)('node:worker_threads');
  const saved={readFileSync:fs.readFileSync,openSync:fs.openSync,readSync:fs.readSync,
    extensions:{...Module._extensions},Worker:workerModule.Worker,resolver:Module._resolveFilename,
    child:Object.fromEntries(['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'].map(k=>[k,childProcess[k]]))};
  const globalsBefore=Object.getOwnPropertyNames(globalThis),denials=[],reads=new Map();
  let result,error;
  try{
    installAuditGuards(manifest,pins);
    const guardedRead=fs.readFileSync,guardedOpen=fs.openSync;
    const trace=fn=>(file,...args)=>{
      try{return fn(file,...args);}catch(caught){
        if(denials.length<16)denials.push({file:String(file),code:caught.code,message:caught.message.slice(0,1024)});
        throw caught;
      }
    };
    // Separate ESM instances retain these functions. Route them to the current
    // real installed guard so a prior fixture's pin set never becomes authority.
    continuationGuardIO={read:trace(guardedRead),open:trace(guardedOpen)};
    fs.readFileSync=(...args)=>continuationGuardIO?continuationGuardIO.read(...args):saved.readFileSync(...args);
    fs.openSync=(...args)=>continuationGuardIO?continuationGuardIO.open(...args):saved.openSync(...args);
    fs.readSync=(fd,...args)=>{
      const file=fs.readlinkSync('/proc/self/fd/'+fd);
      assert.notEqual(file,prior.node.file,'NO_REAL_RUNTIME_HASH_IN_GUARD_TEST');
      const count=saved.readSync(fd,...args);reads.set(file,(reads.get(file)??0)+count);return count;
    };
    syncBuiltinESMExports();result=await run();
  }catch(caught){error=caught;}
  finally{
    continuationGuardIO=null;
    fs.readFileSync=saved.readFileSync;fs.openSync=saved.openSync;fs.readSync=saved.readSync;
    Object.assign(Module._extensions,saved.extensions);Object.assign(childProcess,saved.child);
    workerModule.Worker=saved.Worker;syncBuiltinESMExports();
  }
  assert.deepEqual(Object.getOwnPropertyNames(globalThis),globalsBefore);
  assert.equal(Module._resolveFilename,saved.resolver);assert.equal(fs.readFileSync(childFile,'utf8').trim(),'');
  return{result,error,denials,readFiles:reads.size,streamedReadBytes:[...reads.values()].reduce((s,n)=>s+n,0),
    globalsResolverAndChildrenRestored:true};
}
let guardedHistorical;
test('continuation guarded archived default reader reproduces old terminal denial then admits exact85 with real guards and publishes actual reuse certificate',async()=>{
  await tools();
  const failedRoot=join(workspace,'.artifacts/l02-materialized-export-audit-20261204-continuation-r1');
  const failedManifest=JSON.parse(fs.readFileSync(join(failedRoot,'build-inputs.private.json')));
  const basis=JSON.parse(fs.readFileSync(join(failedRoot,'checkpoints/continuation-basis.json'))).data;
  const oldPins=fs.readFileSync(basis.ledger.file,'utf8').trim().split('\n').map(JSON.parse);
  const history=JSON.parse(fs.readFileSync(join(CONTINUATION_REFERENCE.root,'audit-final.private.json'))).phaseHistory;
  const terminal=history.terminal;auditReadInspector({...failedManifest,output:root},oldPins);
  assert.equal(terminal.sha256,'36f8a5397627c9898d3446c657ce106f7385a3ce08c3fb5aedf0b653b8b3b54a');
  assert(!oldPins.some(row=>row.file===terminal.file));assertPin(terminal);
  const archivedManifest=JSON.parse(fs.readFileSync(join(CONTINUATION_REFERENCE.root,'build-inputs.private.json')));
  const seal={spec:CONTINUATION_REFERENCE,verified:basis.verified,manifest:archivedManifest,history,
    jobs:[...readIndex(CONTINUATION_REFERENCE.root,basis.verified.jobIndex)]};
  const first=seal.jobs[0],old=await continuationGuardFixture({...failedManifest,output:root},oldPins,async()=>{
    const frozen=await import(pathToFileURL(join(CONTINUATION_REFERENCE.root,'executor.private.mjs')).href+'?old-guarded-closure');
    const nested=frozen.inspectPhaseHistory(CONTINUATION_REFERENCE.root,archivedManifest);
    assert.equal(nested.failure.code,'UNSEALED_AUDIT_READ');
    assert(nested.failure.message.endsWith(terminal.file));
    let caught;try{frozen.readOrdinaryFact(CONTINUATION_REFERENCE.root,archivedManifest,basis.verified,first);}
    catch(error){caught=error;}
    assert.equal(caught.code,'IF_COMPARISON_AUTHENTICATED_CHAIN_REQUIRED');
    return{nested,error:{code:caught.code,message:caught.message}};
  });
  assert.equal(old.error,undefined);assert(old.denials.some(row=>row.file===terminal.file));
  const privateSource=fs.readFileSync(join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),'utf8');
  const historyStart=privateSource.indexOf('function continuationHistoricalHistory('),
    historyEnd=privateSource.indexOf('\nexport async function continuationAdmission',historyStart);
  const historyCheck=vm.runInNewContext('('+privateSource.slice(historyStart,historyEnd)+')',{
    equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b)});
  const diagnostic=await continuationGuardFixture({...failedManifest,output:root},oldPins,async()=>{
    const frozen=await import(pathToFileURL(join(CONTINUATION_REFERENCE.root,'executor.private.mjs')).href+'?new-history-diagnostic');
    historyCheck(frozen,seal);
  });
  assert.equal(diagnostic.error.code,'CONTINUATION_HISTORICAL_HISTORY_REQUIRED');
  assert.equal(diagnostic.error.continuationHistoricalFailure.code,'UNSEALED_AUDIT_READ');
  assert(diagnostic.error.continuationHistoricalFailure.message.endsWith(terminal.file));
  const failedTarget=join(root,'guarded-default-reuse-failed');fs.mkdirSync(failedTarget);
  const failedPlan={phases:['verify','reuse'],actions:[],runtime:null,segment:0,nextSegment:1,nextBatch:11,startBatch:10,endBatch:10};
  const failedCurrent={...failedManifest,output:failedTarget,builderSha256:'guarded-tiny-current',
    continuation:continuationBinding(),continuationPlanSha256:hash(JSON.stringify(failedPlan)),files:[],sources:[]};
  json(join(failedTarget,'build-inputs.private.json'),failedCurrent);
  const failedLedger=pin(write(join(failedTarget,'inputs.jsonl'),oldPins.map(row=>JSON.stringify(row)+'\n').join('')));
  checkpoint(failedTarget,failedCurrent,'continuation-basis',{...basis,plan:failedPlan,ledger:failedLedger,
    referenceHistory:history},[failedLedger]);
  const failedVerify=await executeContinuationAttempt(failedTarget,failedCurrent,'verify',{sequence:0,previous:null},null);
  const oldAttempt=await continuationGuardFixture(failedCurrent,oldPins,async()=>{
    const run=await executeContinuationAttempt(failedTarget,failedCurrent,'reuse',
      {sequence:1,previous:failedVerify.receipt},null);
    assert.equal(run.exitCode,1);assert.equal(run.next,null);
    assert.equal(run.report.failure.code,'CONTINUATION_HISTORICAL_HISTORY_REQUIRED');
    assert.equal(run.report.failure.historical.code,'UNSEALED_AUDIT_READ');
    assert.equal(fs.existsSync(join(failedTarget,'checkpoints/reuse.json')),false);
    return{run,history:inspectPhaseHistory(failedTarget,failedCurrent)};
  });
  assert.equal(oldAttempt.error,undefined);assert.equal(oldAttempt.result.history.reason,'FAILED_TERMINAL');
  const target=join(root,'guarded-actual-reuse');fs.mkdirSync(target);
  const ledgerFile=write(join(target,'inputs.jsonl'),[...oldPins,terminal].map(row=>JSON.stringify(row)+'\n').join(''));
  const plan={phases:['verify','reuse'],actions:[],runtime:null,segment:0,nextSegment:1,nextBatch:11,
    startBatch:10,endBatch:10};
  const manifest={...failedManifest,output:target,builderSha256:'guarded-tiny-current',
    continuation:continuationBinding(),continuationPlanSha256:hash(JSON.stringify(plan)),files:[],sources:[]};
  json(join(target,'build-inputs.private.json'),manifest);
  const knownFacts=basis.knownFacts;
  const currentBasis={...basis,plan,referenceHistory:history,ledger:pin(ledgerFile),facts:knownFacts,batches:basis.batches};
  checkpoint(target,manifest,'continuation-basis',currentBasis,[currentBasis.ledger]);
  const verify=await executeContinuationAttempt(target,manifest,'verify',{sequence:0,previous:null},null);
  const admitted=await continuationGuardFixture(manifest,[...oldPins,terminal],async()=>{
    const run=await executeContinuationAttempt(target,manifest,'reuse',{sequence:1,previous:verify.receipt},null);
    assert.equal(run.exitCode,0,JSON.stringify(run.report.failure));
    const payload=JSON.parse(fs.readFileSync(run.report.result.file)).data;
    assert.deepEqual(payload.facts,knownFacts);assert.equal(payload.facts.length,85);
    assert.equal(payload.facts.at(-1).kind,'R6_ORDINARY84');
    assert(payload.facts.slice(0,84).every(row=>row.kind==='R2_LEGACY_RAW'));
    return{run,known85Certificate:run.report.result,accepted:85};
  });
  assert.equal(admitted.error,undefined,admitted.error?.stack);assert.equal(admitted.denials.length,0);
  const sealInputs=continuationSeal();
  assert.deepEqual(sealInputs.inputs.find(row=>row.file===terminal.file),terminal);
  assert(sealInputs.retainedPins.some(row=>row.file===terminal.file));
  guardedHistorical={seal,terminal,oldPins,manifest:failedManifest,newPins:[...oldPins,terminal],
    sourceCopy:basis.replacements[0].immutableCopy};
  const evidence={old,diagnostic:{...diagnostic,error:{code:diagnostic.error.code,
    historical:diagnostic.error.continuationHistoricalFailure}},oldAttempt,admitted,
    actualFrozenExecutorSha256:CONTINUATION_REFERENCE.pins['executor.private.mjs'],
    addedPin:terminal,oldInputRecords:oldPins.length,newInputRecords:oldPins.length+1,
    exactDefaultAdmission:true,actualDefaultAttemptReuse:true,noReadKnownStub:true,
    separatelyImportedArchivedEsmWithRealInstallGuards:true,
    full85SemanticProvenanceChecksPassed:true,noParserOrNativeRun:true,
    readCountersAreRepeatedFrozenGuardAndReaderBytesNotUniqueInputSet:true,
    globalLedgerRehash:false,productionNodeReadAttempts:0};
  sampleReceipts.push(pin(json(join(root,'continuation-guarded-archive.private.json'),evidence)));
});
test('continuation guarded archive closure rejects missing source map job tool ancestors and terminal plus unsealed extra reads without broader access',async()=>{
  const f=guardedHistorical;assert(f);
  const first=f.seal.jobs[0],fact=JSON.parse(fs.readFileSync(f.seal.spec.root+'/module-facts/00000.json'));
  const chainTip=f.seal.history.chain.tip,tip=JSON.parse(fs.readFileSync(chainTip.file));
  const previous=JSON.parse(fs.readFileSync(tip.previous.file));
  const rows=[
    ['terminal',f.terminal],
    ['non-immediate-ancestor',previous.previous],
    ['actual-start',tip.start],
    ['job',f.seal.verified.jobIndex.shards[0]],
    ['source',first.data.code],
    ['map',first.data.after.map],
    ['original-receipt',fact.inputs[0]],
    ['tool-catalog',JSON.parse(fs.readFileSync(join(f.seal.spec.root,'receipts/phase-000001-reuse.json'))).loadedToolFiles.manifest],
  ];
  const controls=[];
  for(const[name,missing]of rows){
    assert(missing?.file,name);
    const selected=f.newPins.filter(row=>row.file!==missing.file);
    const result=await continuationGuardFixture({...f.manifest,output:root},selected,async()=>{
      const frozen=await import(pathToFileURL(join(f.seal.spec.root,'executor.private.mjs')).href+'?missing-'+name);
      const h=frozen.inspectPhaseHistory(f.seal.spec.root,f.seal.manifest);
      if(!h.integrity)return{refused:true,code:h.failure.code,message:h.failure.message};
      try{frozen.readOrdinaryFact(f.seal.spec.root,f.seal.manifest,f.seal.verified,first);}
      catch(error){return{refused:true,code:error.code,message:error.message};}
      // Catalog/map bodies are not necessarily reconsumed by a legacy fact;
      // the exact sealed inspector must still deny their independent read.
      fs.readFileSync(missing.file);return{refused:false};
    });
    assert(result.error||result.result?.refused,name);
    assert(result.denials.some(row=>row.file===missing.file),name);
    controls.push({name,missing,result:{refused:true,error:result.error?{code:result.error.code,message:result.error.message}:null,
      nested:result.result,denials:result.denials,readFiles:result.readFiles,streamedReadBytes:result.streamedReadBytes}});
  }
  const extra=pin(write(join(root,'unsealed-extra.json'),'{}\n'));
  const denied=await continuationGuardFixture({...f.manifest,output:join(root,'different-output')},f.newPins,
    async()=>fs.readFileSync(extra.file));
  assert.equal(denied.error.code,'UNSEALED_AUDIT_READ');
  const drift=f.newPins.map(row=>row.file===f.terminal.file?{...row,sha256:'0'.repeat(64)}:row);
  const stale=await continuationGuardFixture({...f.manifest,output:root},drift,async()=>{
    const frozen=await import(pathToFileURL(join(f.seal.spec.root,'executor.private.mjs')).href+'?stale-terminal');
    return frozen.inspectPhaseHistory(f.seal.spec.root,f.seal.manifest);
  });
  assert.equal(stale.result.failure.code,'INPUT_PIN_DRIFT');
  const substitutions=[];
  for(const[name,expected]of [...rows.slice(3),['historical-source-copy',f.sourceCopy]]){
    assert(expected?.file,name);
    const changed=f.newPins.map(row=>row.file===expected.file?{...row,sha256:'0'.repeat(64)}:row);
    assert(changed.some(row=>row.file===expected.file&&row.sha256==='0'.repeat(64)),name);
    const refused=await continuationGuardFixture({...f.manifest,output:root},changed,
      async()=>fs.readFileSync(expected.file));
    assert.equal(refused.error.code,'INPUT_PIN_DRIFT',name);
    substitutions.push({name,code:refused.error.code,file:expected.file});
  }
  sampleReceipts.push(pin(json(join(root,'continuation-guarded-negatives.private.json'),{controls,
    extraUnsealed:{code:denied.error.code},staleTerminal:stale.result,substitutions,
    noArchivedBytesMutated:true,noBroadDirectoryAllowlist:true,noNativeOrRuntimeHash:true})));
});
test('continuation guarded archived history rejects self-resealed terminal fake900 start and ancestor in isolated tiny copies',async()=>{
  const source=join(CONTINUATION_REFERENCE.root,'executor.private.mjs');
  assertPin({file:source,sha256:CONTINUATION_REFERENCE.pins['executor.private.mjs']});
  const archived=await import(pathToFileURL(source).href+'?tiny-history-validation');
  const controls=[];
  for(const attack of ['none','terminal-tip','fake900','start','ancestor','terminal-schema']){
    const base=join(root,'guarded-history-'+attack);fs.mkdirSync(base);
    const manifest={builderSha256:'tiny-history',output:base,files:[],sources:[],node:prior.node,guard:prior.guard};
    json(join(base,'build-inputs.private.json'),manifest);
    const verify=recordPhaseAttempt(base,manifest,'verify',{sequence:0,previous:null},{ok:true,exitCode:0},'reuse');
    const reuse=recordPhaseAttempt(base,manifest,'reuse',{sequence:1,previous:verify},{ok:true,exitCode:0},'extract-00000');
    recordPhaseAttempt(base,manifest,'extract-00000',{sequence:2,previous:reuse},{ok:true,exitCode:0},null);
    const terminalFile=join(base,'phase-terminal.private.json'),terminal=JSON.parse(fs.readFileSync(terminalFile));
    if(attack==='terminal-tip')terminal.tip=verify;
    if(attack==='terminal-schema')terminal.schema='unlinked-local-json';
    if(attack==='fake900'){
      const row=JSON.parse(fs.readFileSync(terminal.tip.file));row.sequence=900;
      fs.writeFileSync(terminal.tip.file,JSON.stringify(row)+'\n');terminal.tip=pin(terminal.tip.file);
    }
    if(attack==='start'){
      const row=JSON.parse(fs.readFileSync(terminal.start.file));row.sequence=900;
      fs.writeFileSync(terminal.start.file,JSON.stringify(row)+'\n');terminal.start=pin(terminal.start.file);
    }
    if(attack==='ancestor')fs.unlinkSync(verify.file);
    fs.writeFileSync(terminalFile,JSON.stringify(terminal)+'\n');
    const pins=[pin(join(base,'build-inputs.private.json')),pin(terminalFile)];
    for(const dir of ['receipts','phase-starts'])for(const name of fs.readdirSync(join(base,dir)))pins.push(pin(join(base,dir,name)));
    const result=await continuationGuardFixture({...manifest,output:join(root,'separate-guard-output')},pins,
      async()=>archived.inspectPhaseHistory(base,manifest));
    assert.equal(result.error,undefined);assert.equal(result.denials.length,0);
    if(attack==='none')assert(result.result.integrity&&result.result.complete&&result.result.successfulTerminal);
    else assert.equal(result.result.reason,'PHASE_HISTORY_INVALID',attack);
    controls.push({attack,history:result.result,guarded:true,allSelfResealedCurrentPins:true});
  }
  sampleReceipts.push(pin(json(join(root,'continuation-guarded-history-attacks.private.json'),{
    controls,actualFrozenHistoryFunction:true,noArchivedBytesMutated:true,noNativeParserOrRuntimeHash:true})));
});
function continuationAdapterContext(spec,seal,knownFacts){
  const source=fs.readFileSync(join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),'utf8');
  const start=source.indexOf('export function continuationBinding('),end=source.indexOf('\nfunction image(',start);
  const sourceFunction=(begin,after)=>{
    const a=source.indexOf(begin),b=source.indexOf(after,a);assert(a>=0&&b>a);return source.slice(a,b);
  };
  const phaseEntries=(output,manifest,tip,allowFailed)=>{
    const actual=manifest.builderSha256?manifest:JSON.parse(fs.readFileSync(join(output,'build-inputs.private.json')));
    validatePhaseChain(output,actual,tip,allowFailed);
    const rows=[];let cursor=tip;
    while(cursor){const saved=JSON.parse(fs.readFileSync(assertPin(cursor).file));
      rows.unshift({pin:cursor,start:saved.start,sequence:saved.sequence,phase:saved.phase,ok:saved.ok,
        exitCode:saved.exitCode,nextPhase:saved.nextPhase});cursor=saved.previous;}
    return{entries:rows};
  };
  const context={...currentAuditor,Buffer,structuredClone,fs,Module,childProcess,createRequire,syncBuiltinESMExports,pathToFileURL,
    hash,join,dirname,isAbsolute,resolve,workspace,self:join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),
    nativeRead:fs.readFileSync.bind(fs),nativeOpen:fs.openSync.bind(fs),read:file=>fs.readFileSync(file,'utf8'),
    json:file=>JSON.parse(fs.readFileSync(file)),need:(v,c,d='')=>{if(!v)throw Object.assign(new Error(c+': '+d),{code:c});},
    equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),fail:(code,detail)=>{throw Object.assign(new Error(code+': '+detail),{code});},
    CONTINUATION_PREDECESSOR:spec,CONTINUATION_REFERENCE,continuationRoot:join(root,'adapter-current'),
    continuationPredecessorReader:null,activeComparisonPhase:null,write,receipt:json,
    moduleFactPath:(output,index)=>join(output,'module-facts',String(index).padStart(5,'0')+'.json'),
    phaseReportPath:(output,sequence,phase)=>join(output,'receipts',`phase-${String(sequence).padStart(6,'0')}-${phase}.json`),
    binding:(output,manifest)=>({builder:manifest.builderSha256,manifest:pin(join(output,'build-inputs.private.json')).sha256}),
    phaseChainWithBasis:phaseEntries,providers:providerMaps,largeSides:['pre','post','pre-map','post-map','pair'],
    freshRoot:output=>{assert(output.startsWith(root+'/'));assert(!fs.existsSync(output));fs.mkdirSync(output,{mode:0o700});return output;},
    helpers:async()=>({linked:{BASIS:{plan:relative(workspace,seal.linkedPlan.file),planSha256:seal.linkedPlan.sha256}}}),
    image:()=>({pid:process.pid,startTicks:'fixture-launcher'}),randomUUID,Date,
    loadManifest:output=>JSON.parse(fs.readFileSync(join(output,'build-inputs.private.json'))),
    createComparisonWitness(output,manifest,phase,attempt,startPin){
      const start=JSON.parse(fs.readFileSync(assertPin(startPin).file));
      assert.equal(start.sequence,attempt.sequence);assert.equal(start.phase,phase);
      const entries=attempt.previous?phaseEntries(output,manifest,attempt.previous,false).entries:[];
      assert.equal(entries.length,attempt.sequence);
      return{output,basis:context.binding(output,manifest),phase,sequence:attempt.sequence,start:startPin,
        previous:attempt.previous,entries};
    }};
  vm.createContext(context);
  const code=source.slice(start,end).replaceAll('export ','').replaceAll('import.meta.url',JSON.stringify(import.meta.url))+'\n'+
    sourceFunction('function assertJobPins(', '\nexport function extractSide')+'\n'+
    sourceFunction('function partitionComparisonWork(', '\nexport function prepareOrderedReference');
  new vm.Script(code,{importModuleDynamically:vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER}).runInContext(context);
  // These bounded historical-reference dependencies are distinct from the old
  // predecessor public reader, which executes unchanged with installed guards.
  context.continuationSeal=()=>seal;context.continuationAdmission=async()=>knownFacts;
  context.validateContinuationOptions=()=>{};
  return context;
}
let versionAdapterFixture;
test('exact-version predecessor adapter reconstructs tiny old88 then current120 and current128 with strict read closure and full public stability',async()=>{
  await tools();
  const historical=(await archivedV5Metadata()).CONTINUATION_PREDECESSOR;
  const archivedPin=assertPin({file:join(historical.root,'executor.private.mjs'),
    sha256:historical.pins['executor.private.mjs']});
  const oldRoot=freshRoot(join(workspace,'.artifacts/l02-materialized-export-audit-old-version-tiny-'+randomUUID()));
  const oldSource=write(join(oldRoot,'executor.private.mjs'),fs.readFileSync(archivedPin.file));
  assert.equal(pin(oldSource).sha256,archivedPin.sha256);
  const old=await import(pathToFileURL(oldSource).href+'?fixture-production');
  assert.equal(old.continuationBinding().implementationSha256,historical.protocolSha256);
  const definitions=Object.fromEntries(Array.from({length:51},(_,i)=>['leaf'+i+'.js','export const v'+i+'='+i+';']));
  const tiny=await fixture('adapter-tiny-unseen-inputs',definitions,'leaf0.js');
  const original=aReadMetadataJobs().slice(0,85),reference=join(root,'adapter-reference');fs.mkdirSync(reference);
  const knownFacts=original.map(envelope=>{
    const file=join(CONTINUATION_REFERENCE.root,'module-facts',String(envelope.index).padStart(5,'0')+'.json'),
      bytes=fs.readFileSync(file),row=JSON.parse(bytes),receipt=pin(write(join(reference,'module-facts',
        String(envelope.index).padStart(5,'0')+'.json'),bytes));
    assert.equal(receipt.sha256,pin(file).sha256);
    return{index:envelope.index,id:envelope.data.id,jobSha256:envelope.sha256,receipt,
      payloadSha256:row.factsSha256,kind:envelope.index===84?'R6_ORDINARY84':'R2_LEGACY_RAW'};
  });
  const jobs=[...original.map(row=>row.data),...tiny.jobs];
  const if94Spec=await tinyIf94Replacement(jobs,tiny,'adapter-if94');
  const jobIndex=writeIndex(reference,'jobs',jobs);
  assert.equal(jobs.length,136);
  const node=pin(write(join(reference,'tiny-runtime'),'complete small runtime fixture\n'));
  const referenceManifest={node,guard:pin(write(join(reference,'tiny-guard'),'tiny guard fixture\n')),sources:[]};
  json(join(reference,'build-inputs.private.json'),referenceManifest);
  const mappingIndex=writeIndex(reference,'mappings',[...tiny.mapping].map(([id,target])=>({id,target})));
  const verified={schema:VERIFIED_SCHEMA,jobIndex,mappingIndex,providers:prior.external,entry:tiny.entry,expectedNames:tiny.expected};
  const inputs=[...new Map([...tiny.known.values(),
    ...tiny.jobs.flatMap(job=>[job.original,job.code,job.map,job.after.output,job.after.map].filter(Boolean)),
    node,...knownFacts.map(row=>row.receipt),
    ...jobIndex.shards,...mappingIndex.shards].map(row=>[row.file,row])).values()];
  const ledger=pin(write(join(oldRoot,'inputs.jsonl'),inputs.map(row=>JSON.stringify(row)+'\n').join('')));
  const envelopes=[...readIndex(reference,jobIndex)],plan=old.planContinuation(envelopes,85,0,inputs,{runtime:node,startBatch:10,maxBatches:1});
  const oldManifest={...referenceManifest,output:oldRoot,builderSha256:archivedPin.sha256,continuation:old.continuationBinding(),
    continuationPlanSha256:hash(JSON.stringify(plan)),files:[],sources:[],
    outerNamespaces:{net:'outer-net',mnt:'outer-mnt',pid:'outer-pid'}};
  json(join(oldRoot,'build-inputs.private.json'),oldManifest);
  const batches=Array.from({length:10},(_,batch)=>({batch,references:knownFacts.slice(batch*8,batch*8+8),authenticatedPrefixOnly:true}));
  const basis={referenceRoot:reference,knownRoot:reference,referenceSpec:{root:reference,known:85},known:85,knownFacts,
    verified,referencePins:[],facts:knownFacts,batches,priorOutputs:[],replacements:[],ledger,plan,
    publicInventorySha256:hash(JSON.stringify(tiny.expected))};
  old.checkpoint(oldRoot,oldManifest,'continuation-basis',basis,[ledger]);
  const runtime=(manifest,expected)=>validateContinuationRuntime(manifest,expected,{identity:()=>({
    pid:71,exe:node.file,startTicks:'710',rssKiB:100,hwmKiB:100,namespaces:{net:'inner-net',mnt:'inner-mnt',pid:'inner-pid'}})});
  async function phases(api,base,manifest){
    const records=[];let phase='verify',sequence=0,previous=null;
    while(phase){
      const run=await api.executeContinuationAttempt(base,manifest,phase,{sequence:sequence++,previous},
        phase.startsWith('extract-')?t:null,{admit:async()=>knownFacts,runtime});
      assert.equal(run.exitCode,0,JSON.stringify(run.report.failure));records.push(run);previous=run.receipt;phase=run.next;
    }return records;
  }
  const oldRecords=await phases(old,oldRoot,oldManifest),oldState=JSON.parse(fs.readFileSync(join(oldRoot,'segment-state.private.json')));
  assert.equal(oldState.facts.length,88);
  function genericCleanup(base,manifest){
    const owned=pin(json(join(base,'final.private.json'),{allOwnedUnitsProcessesExited:true,
      originalExecution:{closeObserved:true,code:0},primaryFailure:null,resourceViolation:null,originalCleanupFailure:null}));
    const generic={allOwnedUnitsProcessesExited:true,cleanup:owned,inputStability:{stable:true},
      phaseHistory:inspectPhaseHistory(base,manifest),compileAccepted:false,staticProofComplete:false};
    json(join(base,'audit-final.private.json'),generic);return{generic,owned};
  }
  const oldGeneric=genericCleanup(oldRoot,oldManifest);
  const oldFinalizer=vm.runInNewContext('('+old.finalizeContinuation.toString()+')',{
    loadManifest:()=>oldManifest,need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});},
    equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),continuationBinding:old.continuationBinding,
    finalize:async()=>oldGeneric.generic,assertPin,json:file=>JSON.parse(fs.readFileSync(file)),
    continuationRehash:old.continuationRehash,inspectPhaseHistory:old.inspectPhaseHistory,
    continuationBasis:()=>basis,continuationSeal:()=>({spec:basis.referenceSpec,manifest:referenceManifest,verified,
      publicInventorySha256:basis.publicInventorySha256}),continuationAdmission:async()=>knownFacts,
    continuationReconstruct:old.continuationReconstruct,fs,pin,join,LIMITS,receipt:json,Object});
  const oldFinal=await oldFinalizer(oldRoot);assert(oldFinal.segmentComplete);
  const fixturePins=Object.fromEntries(['executor.private.mjs','build-inputs.private.json','checkpoints/continuation-basis.json',
    'continuation-final.private.json','segment-state.private.json','audit-final.private.json','phase-terminal.private.json',
    'checkpoints/extract-00010.json'].map(name=>[name,pin(join(oldRoot,name)).sha256]));
  fixturePins['final.private.json']=oldGeneric.owned.sha256;
  // The fixture native cleanup uses the same exact role/path as production.
  const spec={root:oldRoot,protocolSha256:old.continuationBinding().implementationSha256,
    facts:88,batches:11,nextBatch:11,nextSegment:1,pins:fixturePins};
  const seal={spec:basis.referenceSpec,manifest:referenceManifest,verified,knownFacts,inputs,jobs:envelopes,
    replacements:[],retainedPins:[],publicInventorySha256:basis.publicInventorySha256,
    linkedPlan:pin(write(join(reference,'linked-plan.json'),'{}\n'))};
  const context=continuationAdapterContext(spec,seal,knownFacts),restore=setOutputBudget(root);restore();
  context.CONTINUATION_IF94=if94Spec;
  const oldOnly=inputs.concat(oldRecords.flatMap(row=>[row.receipt,row.report.result,
    JSON.parse(fs.readFileSync(row.receipt.file)).start]));
  const historyWithMissing=await continuationGuardFixture({...oldManifest,output:root},[...oldOnly,pin(oldSource),
    pin(join(oldRoot,'build-inputs.private.json'))],async()=>{
    const reader=await import(pathToFileURL(oldSource).href+'?closure-denial');
    return reader.inspectPhaseHistory(oldRoot,oldManifest);
  });
  assert.equal(historyWithMissing.error,undefined,historyWithMissing.error?.stack);
  assert.equal(historyWithMissing.result.failure.code,'UNSEALED_AUDIT_READ');
  assert(historyWithMissing.result.failure.message.endsWith('phase-terminal.private.json'));
  try{
    const closed=context.continuationPredecessorClosure();
    assert.equal(closed.pins.filter(row=>row.file===oldSource).length,1);
    assert.equal(closed.pins.filter(row=>row.file===join(oldRoot,'phase-terminal.private.json')).length,1);
    await context.loadContinuationPredecessor();
    const compact=(await context.continuationPreparationReference()).expected;
    assert.deepEqual(Object.keys(compact.manifest),['node']);
    const admitted=context.continuationPredecessorResume(compact);
    assert.deepEqual(admitted.state.facts,oldState.facts);
    const expectedAttacks=[];
    for(const mutation of ['spec','verified','inventory','node','knownFacts']){
      const changed=structuredClone(compact);
      if(mutation==='spec')changed.spec.root='/foreign/reference';
      if(mutation==='verified')changed.verified.jobIndex.count++;
      if(mutation==='inventory')changed.publicInventorySha256='0'.repeat(64);
      if(mutation==='node')changed.manifest.node.sha256='0'.repeat(64);
      if(mutation==='knownFacts')changed.knownFacts[0].payloadSha256='0'.repeat(64);
      assert.throws(()=>context.continuationPredecessorResume(changed),/CONTINUATION_RESUME_REFERENCE/);
      expectedAttacks.push(mutation);
    }
    for(const role of ['spec','verified','knownFacts','publicInventorySha256','manifest']){
      const changed=structuredClone(compact);delete changed[role];
      assert.throws(()=>context.continuationPredecessorResume(changed),undefined,'missing '+role);
      expectedAttacks.push('missing-'+role);
    }
    const currentRoot=join(root,'adapter-current-segment1'),manifest=await context.prepareContinuation(currentRoot,join(workspace,BASIS.root),
      {staticContinuation:true,continuationSegment:1,continuationPrevious:oldRoot,continuationStartBatch:11,continuationMaxBatches:4});
    const rows=await phases(context,currentRoot,manifest);
    assert.equal(rows.filter(row=>row.report.phase.startsWith('extract-')).length,4);
    const cleanup=genericCleanup(currentRoot,manifest);context.finalize=async()=>cleanup.generic;
    const final=await context.finalizeContinuation(currentRoot);assert(final.segmentComplete);
    const current=context.continuationResume(currentRoot,compact);
    assert.equal(current.state.facts.length,120);assert.equal(current.state.batches.length,15);
    assert.equal(current.state.facts[94].kind,'IF_BLOCK94');
    assert.equal(current.state.nextBatch,15);assert.equal(current.state.facts[85].output,oldRoot);
    const newFact=context.continuationReadFact(currentRoot,manifest,current.basis,envelopes[88],current.state.facts[88]);
    assert(newFact.accepted&&!newFact.ordinaryAndDecision);
    const historical=context.continuationReadFact(currentRoot,manifest,current.basis,envelopes[85],current.state.facts[85]);
    assert.deepEqual(historical,JSON.parse(fs.readFileSync(oldState.facts[85].receipt.file)).payload);
    const union=fs.readFileSync(current.basis.ledger.file,'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(new Set(union.map(row=>row.file)).size,union.length);
    for(const row of closed.pins)assert.deepEqual(union.find(item=>item.file===row.file),JSON.parse(JSON.stringify(row)));
    for(const file of [oldSource,join(oldRoot,'phase-terminal.private.json')])assert.equal(union.filter(row=>row.file===file).length,1);
    const current2Root=join(root,'adapter-current-segment2'),manifest2=await context.prepareContinuation(current2Root,join(workspace,BASIS.root),
      {staticContinuation:true,continuationSegment:2,continuationPrevious:currentRoot,continuationStartBatch:15,continuationMaxBatches:1});
    await phases(context,current2Root,manifest2);const cleanup2=genericCleanup(current2Root,manifest2);
    context.finalize=async()=>cleanup2.generic;assert((await context.finalizeContinuation(current2Root)).segmentComplete);
    const current2=context.continuationResume(current2Root,compact);
    assert.equal(current2.state.facts.length,128);assert.equal(current2.state.nextBatch,16);
    assert.equal(current2.state.facts[94].kind,'IF_BLOCK94');
    const specBytes=structuredClone(spec),attacks=[];
    for(const attack of ['root','executor','binding','final','state','terminal','frontier','batch','result']){
      if(attack==='root')spec.root='/unadmitted';
      if(attack==='executor')spec.pins['executor.private.mjs']='0'.repeat(64);
      if(attack==='binding')spec.protocolSha256='0'.repeat(64);
      if(['final','state','terminal'].includes(attack)){
        const key={final:'continuation-final.private.json',state:'segment-state.private.json',terminal:'phase-terminal.private.json'}[attack];
        spec.pins[key]='0'.repeat(64);
      }
      if(attack==='frontier')spec.facts=89;if(attack==='batch')spec.nextBatch=12;
      if(attack==='result')spec.pins['checkpoints/extract-00010.json']='0'.repeat(64);
      assert.throws(()=>context.continuationPredecessorClosure(),undefined,attack);attacks.push(attack);
      Object.assign(spec,structuredClone(specBytes));
    }
    versionAdapterFixture={context,spec,seal,knownFacts,current,manifest,currentRoot,oldRoot,closed,old,
      tiny,node,oldManifest,oldState,if94Spec};
    sampleReceipts.push(pin(json(join(root,'continuation-exact-version.private.json'),{oldRoot,spec,expectedAttacks,
      oldState:pin(join(oldRoot,'segment-state.private.json')),currentFinal:final,currentFrontier:120,current2Frontier:128,
      currentState:current.statePin,current2State:current2.statePin,unionRecords:union.length,attacks,
      oldPublicReaderFullInputsChecked:true,guardedImportAndCall:true,
      actualFunctionBodies:true,tinyHistoricalReferenceAndNativeCleanupRuntimeIdentityStubbed:true,
      originalKnown85BytesAndRoles:true,noRealPredecessorGlobalLedgerOrNodeHash:true})));
  }finally{restore();}
});
test('exact-version predecessor adapter refuses stripped compatibility history identity proofs and persistent tiny input drift before a new root',async()=>{
  const f=versionAdapterFixture;assert(f);const controls=[];
  const cases=[
    ['terminal',join(f.oldRoot,'phase-terminal.private.json')],
    ['executor',join(f.oldRoot,'executor.private.mjs')],
    ['state',join(f.oldRoot,'segment-state.private.json')],
    ['final',join(f.oldRoot,'continuation-final.private.json')],
    ['non-immediate-ancestor',join(f.oldRoot,'receipts/phase-000000-verify.json')],
    ['runtime',f.node.file],
    ['source',f.tiny.jobs[0].code.file],
    ['map',f.tiny.jobs[0].after.map.file],
    ['ordinary84-proof',f.knownFacts[84].receipt.file],
    ['public-inventory',join(f.oldRoot,'checkpoints/continuation-basis.json')],
  ];
  for(const[name,file]of cases){
    const bytes=fs.readFileSync(file);
    if(name==='ordinary84-proof'){
      const row=JSON.parse(bytes);delete row.facts.ordinaryAndDecision;delete row.facts.rawControl;
      fs.writeFileSync(file,JSON.stringify(row)+'\n');
    }else fs.appendFileSync(file,'\nchanged');
    const output=join(root,'adapter-reject-'+name);let error;
    try{
      await f.context.prepareContinuation(output,join(workspace,BASIS.root),{staticContinuation:true,continuationSegment:1,
        continuationPrevious:f.oldRoot,continuationStartBatch:11,continuationMaxBatches:4});
    }catch(caught){error=caught;}
    finally{fs.writeFileSync(file,bytes);}
    assert(error,name);assert.equal(fs.existsSync(output),false);
    controls.push({name,code:error.code??error.name,message:error.message});
  }
  const source=fs.readFileSync(join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),'utf8');
  const start=source.indexOf('function continuationOwnReadPins('),end=source.indexOf('\nexport function continuationPredecessorClosure',start);
  const ownPins=vm.runInNewContext('('+source.slice(start,end)+')',{
    json:file=>JSON.parse(fs.readFileSync(file)),assertPin,need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});},
    join,equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),LIMITS});
  const actualHistory=f.old.inspectPhaseHistory(f.oldRoot,f.oldManifest),
    actualFinal=JSON.parse(fs.readFileSync(join(f.oldRoot,'continuation-final.private.json')));
  const pins=ownPins(f.oldRoot,f.oldManifest,actualHistory,actualFinal);
  assert.deepEqual(Array.from(pins,row=>row.file).sort(),
    [join(f.oldRoot,'phase-terminal.private.json'),join(f.oldRoot,'executor.private.mjs')].sort());
  for(const attack of ['path','terminal','generic','builder']){
    const history=structuredClone(actualHistory),final=structuredClone(actualFinal),manifest={...f.oldManifest};
    if(attack==='path')history.terminal.file='/unlinked/terminal';
    if(attack==='terminal')history.terminal.sha256='0'.repeat(64);
    if(attack==='generic')final.history.terminal.sha256='0'.repeat(64);
    if(attack==='builder')manifest.builderSha256='0'.repeat(64);
    assert.throws(()=>ownPins(f.oldRoot,manifest,history,final),/CONTINUATION_PREDECESSOR_TERMINAL|INPUT_PIN_DRIFT/);
  }
  const raw=f.current.state.facts[88],bytes=fs.readFileSync(raw.receipt.file),row=JSON.parse(bytes);
  row.payload.pre.ordinaryAndComparison={applicable:true};
  fs.writeFileSync(raw.receipt.file,JSON.stringify(row)+'\n');
  try{assert.throws(()=>f.context.continuationReadFact(f.currentRoot,f.manifest,f.current.basis,
    f.seal.jobs[88],raw),/INPUT_PIN_DRIFT|CONTINUATION_RAW_ONLY/);}
  finally{fs.writeFileSync(raw.receipt.file,bytes);}
  const reuse=f.current.history.chain;let cursor=reuse.tip,report;
  while(cursor){report=JSON.parse(fs.readFileSync(cursor.file));if(report.phase==='reuse')break;cursor=report.previous;}
  const resultFile=report.result.file,resultBytes=fs.readFileSync(resultFile),payload=JSON.parse(resultBytes);
  delete payload.data.predecessor;fs.writeFileSync(resultFile,JSON.stringify(payload)+'\n');
  try{assert.throws(()=>f.context.continuationResume(f.currentRoot,f.seal));}
  finally{fs.writeFileSync(resultFile,resultBytes);}
  assert(Object.isFrozen(CONTINUATION_PREDECESSOR)&&Object.isFrozen(CONTINUATION_PREDECESSOR.pins));
  sampleReceipts.push(pin(json(join(root,'continuation-version-negatives.private.json'),{controls,
    exactOwnPins:pins,unknownPinOrVersionRejected:true,missingCompatibilityProofRefused:true,
    newRawFactCannotBorrowOrdinaryProof:true,allTinyInputsRestored:true,noNativeOrProductionGlobalRehash:true})));
});
test('index94 exact scope and unchanged-v1 validation reject substituted jobs stripped proofs and altered grammar metadata',async()=>{
  const f=versionAdapterFixture;assert(f);
  const api=f.context,envelope=f.seal.jobs[94],descriptor=f.current.state.facts[94];
  const saved=JSON.parse(fs.readFileSync(descriptor.receipt.file)),facts=saved.payload;
  assert.equal(descriptor.kind,'IF_BLOCK94');assert.equal(saved.context.mode,'IF_BLOCK94');
  assert.equal(facts.rawControl.accepted,false);assert(facts.accepted);
  assert.equal(facts.pre.ifComparison.rule.implementationSha256,ifBlockRuleBinding().implementationSha256);
  const work=canonicalWork();api.continuationIf94Validate(envelope,facts,work);assert(work.used>0);
  assert.throws(()=>api.continuationIf94Validate(envelope,facts,canonicalWork(1)),/CANONICAL_WORK_BOUND/);
  const sourceBytes=fs.readFileSync(envelope.data.code.file);
  fs.appendFileSync(envelope.data.code.file,'\n');
  try{assert.throws(()=>api.continuationIf94Validate(envelope,facts),/INPUT_PIN_DRIFT/);}
  finally{fs.writeFileSync(envelope.data.code.file,sourceBytes);}
  const scopeControls=[];
  for(const name of ['index','key','id','kind','job','source','post-path','map','ordinal','edges']){
    const row=structuredClone(envelope);
    if(name==='index')row.index=95;if(name==='key')row.key+='.wrong';
    if(name==='id')row.data.id+='.wrong';if(name==='kind')row.data.kind='bridge';
    if(name==='job')row.sha256='0'.repeat(64);
    if(name==='source')row.data.code.sha256='0'.repeat(64);
    if(name==='post-path')row.data.after.output.file+='.wrong';
    if(name==='map')row.data.after.map.sha256='0'.repeat(64);
    if(name==='ordinal')row.data.after.index=95;if(name==='edges')row.data.edges=[{source:'unlinked'}];
    assert.throws(()=>api.continuationIf94Scope(row),/CONTINUATION_IF94_EXACT_JOB/);scopeControls.push(name);
  }
  const proofControls=[];
  for(const name of ['mode','raw-control','proof','digest','applicability','eligibility','metrics','rule','table','map','map-locations','raw-hash']){
    const row=structuredClone(facts);
    if(name==='mode')delete row.ifBlock94;
    if(name==='raw-control')delete row.rawControl;
    if(name==='proof')delete row.post.ifComparison;
    if(name==='digest')row.post.ifComparison.digest='0'.repeat(64);
    if(name==='applicability')row.post.ifComparison.applicable=false;
    if(name==='eligibility')row.post.ifComparison.wrappers[0].checks.ownBindings=[{name:'changed'}];
    if(name==='metrics')row.post.ifComparison.metrics.work++;
    if(name==='rule')row.post.ifComparison.rule=ifBlockRuleBinding(IF_LABEL_RULE.version);
    if(name==='table')row.post.locals.push({name:'changed',kind:'var',declarationType:'VariableDeclaration'});
    if(name==='map')row.maps.post.sources[0].sha256='0'.repeat(64);
    if(name==='map-locations')delete row.maps.post.locations;
    if(name==='raw-hash')row.post.astHash='0'.repeat(64);
    if(row.post.ifComparison){
      const{proofSha256,...data}=row.post.ifComparison;row.post.ifComparison.proofSha256=hash(JSON.stringify(data));
    }
    assert.throws(()=>api.continuationIf94Validate(envelope,row),undefined,name);proofControls.push(name);
  }
  assert(Object.isFrozen(CONTINUATION_IF94)&&Object.isFrozen(CONTINUATION_IF94.post));
  assert.equal(CONTINUATION_IF94.jobSha256,'b599c6451e42e0ffc0635c621f1fc921e2e99ef36d38a0edb87f44089317da5c');
  sampleReceipts.push(pin(json(join(root,'index94-validation.private.json'),{descriptor,
    rawControl:facts.rawControl,rule:facts.ifBlock94,scopeControls,proofControls,validationWork:work.used,
    productionSpecUnmodified:true,isolatedTinyVmSpecOnly:true,noReal94Parse:true})));
});
test('index94 current fact reads require actual producer start result mode path and source bindings while raw neighbors cannot borrow proof',async()=>{
  const f=versionAdapterFixture;assert(f);const api=f.context,envelope=f.seal.jobs[94];
  const descriptor=f.current.state.facts[94],file=descriptor.receipt.file,bytes=fs.readFileSync(file),controls=[];
  const producer=JSON.parse(bytes).producer;
  const reportFile=join(f.currentRoot,'receipts',`phase-${String(producer.sequence).padStart(6,'0')}-${producer.phase}.json`);
  const reportBytes=fs.readFileSync(reportFile);
  assert(api.continuationReadFact(f.currentRoot,f.manifest,f.current.basis,envelope,descriptor).accepted);
  for(const name of ['mode','context','fake900','start','report','result','manifest','path','raw-kind','neighbor']){
    const row=JSON.parse(bytes),changed=structuredClone(descriptor);
    let input=envelope;
    if(name==='mode')delete changed.comparison;
    if(name==='context')delete row.context.comparison;
    if(name==='fake900')row.producer.sequence=900;
    if(name==='start')row.producer.start.sha256='0'.repeat(64);
    if(name==='report')fs.appendFileSync(reportFile,'\n');
    if(name==='result')changed.result={...changed.result,file:join(root,'unlinked-result.json')};
    if(name==='manifest')changed.manifestPin.sha256='0'.repeat(64);
    if(name==='path')changed.receipt.file=write(join(root,'copied-index94.json'),bytes);
    if(name==='raw-kind')changed.kind='RAW_NEW';
    if(name==='neighbor'){
      input=f.seal.jobs[95];changed.index=95;changed.id=input.data.id;changed.jobSha256=input.sha256;
    }
    if(['context','fake900','start'].includes(name)){
      fs.writeFileSync(file,JSON.stringify(row)+'\n');changed.receipt=pin(file);
      changed.payloadSha256=hash(JSON.stringify(row.payload));
    }
    try{assert.throws(()=>api.continuationReadFact(f.currentRoot,f.manifest,f.current.basis,input,changed),undefined,name);}
    finally{fs.writeFileSync(file,bytes);fs.writeFileSync(reportFile,reportBytes);}
    controls.push(name);
  }
  const neighbor=f.current.state.facts[95],neighborBytes=fs.readFileSync(neighbor.receipt.file),borrowed=JSON.parse(neighborBytes);
  borrowed.payload.pre.ifComparison=JSON.parse(bytes).payload.pre.ifComparison;
  fs.writeFileSync(neighbor.receipt.file,JSON.stringify(borrowed)+'\n');
  const altered={...neighbor,receipt:pin(neighbor.receipt.file),payloadSha256:hash(JSON.stringify(borrowed.payload))};
  try{assert.throws(()=>api.continuationReadFact(f.currentRoot,f.manifest,f.current.basis,f.seal.jobs[95],altered),/CONTINUATION_RAW_ONLY/);}
  finally{fs.writeFileSync(neighbor.receipt.file,neighborBytes);}
  assert.equal(api.continuationResume(f.currentRoot,f.seal).state.facts[94].kind,'IF_BLOCK94');
  sampleReceipts.push(pin(json(join(root,'index94-producer.private.json'),{controls,neighborRawProofBorrowRefused:true,
    actualCurrentChainAndState:true,privateCopiedFactRefused:true,allTinyInputsRestored:true,noProductionResume:true})));
});
test('index94 new protocol tiny complete graph resolves after actual constructor store read state and resume without a native environment',async()=>{
  await tools();
  const restore=setOutputBudget(root);restore();
  try{
  const definitions=Object.fromEntries(Array.from({length:96},(_,i)=>['leaf'+i+'.js','export const v'+i+'='+i+';']));
  const tiny=await fixture('index94-complete-tiny',definitions,'leaf0.js'),jobs=[...tiny.jobs];
  const if94Spec=await tinyIf94Replacement(jobs,{...tiny,jobs:tiny.jobs.slice(85)},'index94-complete-wrapper');
  const reference=join(root,'index94-complete-reference');fs.mkdirSync(reference);
  const jobIndex=writeIndex(reference,'jobs',jobs),mappingIndex=writeIndex(reference,'mappings',
    [...tiny.mapping].map(([id,target])=>({id,target})));
  const node=pin(write(join(reference,'runtime'),'tiny whole runtime fixture\n'));
  const manifest={node,guard:pin(write(join(reference,'guard'),'guard fixture\n')),sources:[]};
  json(join(reference,'build-inputs.private.json'),manifest);
  const inputs=[...new Map([...tiny.known.values(),node,...jobIndex.shards,...mappingIndex.shards,
    ...jobs.flatMap(job=>[job.original,job.code,job.map,job.after.output,job.after.map].filter(Boolean))]
    .map(row=>[row.file,row])).values()];
  const verified={schema:VERIFIED_SCHEMA,jobIndex,mappingIndex,providers:prior.external,entry:tiny.entry,expectedNames:tiny.expected};
  const seal={spec:{root:reference,known:0},manifest,verified,inputs,jobs:[...readIndex(reference,jobIndex)],
    retainedPins:[],replacements:[],publicInventorySha256:hash(JSON.stringify(tiny.expected)),
    linkedPlan:pin(write(join(reference,'plan'),'{}\n'))};
  const api=continuationAdapterContext(CONTINUATION_PREDECESSOR,seal,[]);
  api.CONTINUATION_IF94=if94Spec;
  const runtime=(m,p)=>validateContinuationRuntime(m,p,{identity:()=>({pid:29,exe:node.file,startTicks:'290',
    rssKiB:100,hwmKiB:100,namespaces:{net:'inside-net',mnt:'inside-mnt',pid:'inside-pid'}})});
  const firstTarget=join(root,'index94-complete-prefix'),firstManifest=await api.prepareContinuation(firstTarget,join(workspace,BASIS.root),
    {staticContinuation:true,continuationSegment:0,continuationStartBatch:0,continuationMaxBatches:6});
  const firstRuns=await runTinyContinuation({base:firstTarget,manifest:firstManifest},{admit:async()=>[],runtime},api);
  assert(firstRuns.every(row=>row.exitCode===0));
  const owned=pin(json(join(firstTarget,'final.private.json'),{allOwnedUnitsProcessesExited:true,
    originalExecution:{closeObserved:true,code:0},primaryFailure:null,resourceViolation:null,originalCleanupFailure:null}));
  const generic={allOwnedUnitsProcessesExited:true,cleanup:owned,inputStability:{stable:true},
    phaseHistory:inspectPhaseHistory(firstTarget,firstManifest),compileAccepted:false,staticProofComplete:false};
  json(join(firstTarget,'audit-final.private.json'),generic);api.finalize=async()=>generic;
  assert((await api.finalizeContinuation(firstTarget)).segmentComplete);
  const target=join(root,'index94-complete-current'),current=await api.prepareContinuation(target,join(workspace,BASIS.root),
    {staticContinuation:true,continuationSegment:1,continuationPrevious:firstTarget,continuationStartBatch:6,continuationMaxBatches:6});
  const runs=await runTinyContinuation({base:target,manifest:current},{admit:async()=>[],runtime},api);
  assert(runs.every(row=>row.exitCode===0),JSON.stringify(runs.map(row=>row.report.failure)));
  const proof=JSON.parse(fs.readFileSync(runs.at(-1).report.result.file)).data;
  assert(proof.candidateComplete&&proof.requiredModules===96);
  const state=JSON.parse(fs.readFileSync(join(target,'segment-state.private.json')));
  assert.equal(state.facts[94].kind,'IF_BLOCK94');
  assert(api.continuationReadFact(target,current,JSON.parse(fs.readFileSync(join(target,'checkpoints/continuation-basis.json'))).data,
    seal.jobs[94],state.facts[94]).accepted);
  sampleReceipts.push(pin(json(join(root,'index94-complete.private.json'),{terminal:runs.at(-1).receipt,
    result:runs.at(-1).report.result,modules:96,if94:state.facts[94],resolveComplete:true,
    nativeCleanupRuntimeIdentityAndHistoricalReferenceStubbed:true,actualProductionCountsUnchanged:true})));
  }finally{restore();}
});
test('exact-version production predecessor selected metadata requires its own terminal and executor without reading the production ledger or runtime body',async()=>{
  const spec=(await archivedV5Metadata()).CONTINUATION_PREDECESSOR,expectedPins=[];
  for(const[name,sha256]of Object.entries(spec.pins))expectedPins.push(assertPin({file:join(spec.root,name),sha256}));
  const manifest=JSON.parse(fs.readFileSync(join(spec.root,'build-inputs.private.json')));
  const final=JSON.parse(fs.readFileSync(join(spec.root,'continuation-final.private.json')));
  const state=JSON.parse(fs.readFileSync(join(spec.root,'segment-state.private.json')));
  const own=new Map(expectedPins.map(row=>[row.file,row]));
  for(const row of manifest.sources)own.set(row.file,assertPin(row));
  let cursor=final.history.chain.tip;
  while(cursor){
    const p=assertPin(cursor),report=JSON.parse(fs.readFileSync(p.file));own.set(p.file,p);
    for(const row of [report.start,report.result,report.loadedToolFiles?.manifest].filter(Boolean))own.set(row.file,assertPin(row));
    cursor=report.previous;
  }
  for(const row of state.facts.filter(row=>row.output===spec.root))
    for(const p of [row.receipt,row.result,row.manifestPin])own.set(p.file,assertPin(p));
  // Only the predecessor's declared own metadata is followed. The already
  // certified input ledger itself is referenced here, never opened or rehashed.
  const basis=JSON.parse(fs.readFileSync(join(spec.root,'checkpoints/continuation-basis.json'))).data;
  own.set(basis.ledger.file,basis.ledger);
  const selected=[...own.values()].filter(row=>row.file.startsWith(spec.root+'/'));
  assert.equal(selected.length,99);
  const terminal=selected.find(row=>row.file===join(spec.root,'phase-terminal.private.json'));
  const executor=selected.find(row=>row.file===join(spec.root,'executor.private.mjs'));
  assert.equal(terminal.bytes,737);assert.equal(executor.bytes,430143);
  const guardManifest={...manifest,output:root},old=await continuationGuardFixture(guardManifest,
    selected.filter(row=>row.file!==terminal.file),async()=>{
      const reader=await import(pathToFileURL(executor.file).href+'?own-closure-before');
      return reader.inspectPhaseHistory(spec.root,manifest);
    });
  assert.equal(old.result.failure.code,'UNSEALED_AUDIT_READ');assert(old.result.failure.message.endsWith(terminal.file));
  const closed=await continuationGuardFixture(guardManifest,selected,async()=>{
    const reader=await import(pathToFileURL(executor.file).href+'?own-closure-after');
    return reader.inspectPhaseHistory(spec.root,manifest);
  });
  assert.equal(closed.error,undefined);assert.deepEqual(closed.result,final.history);assert.equal(closed.denials.length,0);
  const descriptorCount=final.inputs.records+selected.length;
  const ledgerBytes=basis.ledger.bytes+selected.reduce((sum,row)=>sum+Buffer.byteLength(JSON.stringify(row))+1,0);
  const metadata={spec,ownPins:selected,ownCount:selected.length,inputRecords:descriptorCount,ledgerBytes,
    addedBytes:selected.reduce((sum,row)=>sum+row.bytes,0),old,closed,
    declaredBatches:[11,12,13,14],declaredIndices:[88,119],newJobs:32,largeIndex:89,
    noProductionGlobalLedgerReadOrRehash:true,noOldPublicFullResume:true,noRuntimeBodyRead:true,
    summaryPinsAndMetadataOnly:true,fullAdapterProductionValidationStillFutureGate:true};
  sampleReceipts.push(pin(json(join(root,'continuation-predecessor-metadata.private.json'),metadata)));
});
function continuationAuthorityFunction(){
  const source=fs.readFileSync(join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),'utf8'),
    start=source.indexOf('function continuationGuardAuthority('),
    end=source.indexOf('\nfunction continuationPredecessorGuards',start);
  assert(start>=0&&end>start);
  return vm.runInNewContext('('+source.slice(start,end)+')',{structuredClone,AST_FORENSIC,CANONICAL_PAGES,
    continuationRoot:join(root,'uncreated-authority-output'),
    need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});}});
}
test('cached predecessor guard authority old loader mutates after return and second load while corrected loader stays detached across every descriptor role',async()=>{
  await tools();
  const beforePin=assertPin({file:join(workspace,
    '.artifacts/l02-continuation-authority-fix-20261204-4d22b5a5/scripts/audit-vue3-materialized-exports.mjs'),
    sha256:'8159b8f7da8ed7fcd349c4ce7c3a3a77735c7eeb9b61213b2bcec6d1c12158e9'});
  const oldSource=fs.readFileSync(beforePin.file,'utf8'),start=oldSource.indexOf('export async function loadContinuationPredecessor('),
    end=oldSource.indexOf('\nfunction continuationPredecessorResume',start),oldLoader=oldSource.slice(start+7,end);
  const protocol={version:'tiny-exact-authority',identity:{sha256:'fixed-source'}};
  const authorityFn=continuationAuthorityFunction(),controls=[];
  const scenarios=['pin-sha','pin-bytes','pin-file','pins-append','pins-replace','files-sha','sources-sha',
    'node-sha','guard-sha','files-append','sources-replace','manifest-output','nested-identity','supplied-closure'];
  async function run(body,name,corrected){
    const base=join(root,'authority-'+(corrected?'new':'old')+'-'+name);fs.mkdirSync(base);
    const reader=pin(write(join(base,'executor.private.mjs'),`import fs from 'node:fs';
const read=fs.readFileSync,open=fs.openSync;
export const continuationBinding=()=>(${JSON.stringify(protocol)});
export const readWitness=file=>read(file,'utf8');
export const openWitness=file=>{const fd=open(file,'r');try{return fs.readFileSync(fd,'utf8');}finally{fs.closeSync(fd);}};
`));
    const witness=pin(write(join(base,'witness'),'A\n')),foreign=pin(write(join(base,'foreign'),'B\n'));
    const roles=Object.fromEntries(['files','sources','node','guard'].map(role=>[role,pin(write(join(base,role),'A\n'))]));
    const descriptor={...witness,identity:{source:{hash:'fixed'}}};
    const original={spec:{root:base,pins:{'executor.private.mjs':reader.sha256}},
      manifest:{continuation:protocol,output:join(base,'old-output'),files:[roles.files],sources:[roles.sources],
        node:roles.node,guard:roles.guard},pins:[reader,descriptor]};
    const createClosure=()=>structuredClone(original);
    const snapshotRead=fs.readFileSync,snapshotOpen=fs.openSync,extensions={...Module._extensions},
      globalsBefore=Object.getOwnPropertyNames(globalThis),resolverBefore=Module._resolveFilename;
    let captured=null,imports=0;
    const scope={fs,Module,join,syncBuiltinESMExports,nativeRead:snapshotRead,nativeOpen:snapshotOpen,
      pathToFileURL:()=>({href:pathToFileURL(reader.file).href}),
      continuationRoot:join(root,'uncreated-authority-output'),continuationPredecessorClosure:createClosure,
      continuationPredecessorReader:null,auditReadInspector,
      equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
      need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});},
      continuationGuardAuthority:closure=>{captured=authorityFn(closure);return captured;}};
    const load=new Function('scope','with(scope){return ('+body+');}')(scope);
    let returned,later,errorBefore,errorAfter,mutationError=null,sourceChanged=false;
    const roleFor=name.startsWith('files-')?'files':name.startsWith('sources-')?'sources':
      name==='node-sha'?'node':name==='guard-sha'?'guard':null;
    const target=roleFor?roles[roleFor]:witness;
    const readTarget=['pin-file','pins-append','pins-replace','files-append','sources-replace','manifest-output'].includes(name)?foreign:target;
    try{
      returned=await load();imports++;assert.equal(scope.continuationPredecessorReader.readWitness(target.file),'A\n');
      if(!['pin-file','pins-append','pins-replace','files-append','sources-replace','manifest-output'].includes(name)){
        fs.writeFileSync(target.file,'B\n');sourceChanged=true;
      }
      try{scope.continuationPredecessorReader.readWitness(readTarget.file);}catch(error){errorBefore=error;}
      assert(errorBefore,name);
      try{
        const row=returned.pins.find(row=>row.file===witness.file);
        if(name==='pin-sha'||name==='supplied-closure')row.sha256=hash('B\n');
        if(name==='pin-bytes'){row.bytes=3;row.sha256=hash('B\n');}
        if(name==='pin-file'){row.file=foreign.file;row.sha256=foreign.sha256;}
        if(name==='pins-append')returned.pins.push({...foreign});
        if(name==='pins-replace')returned.pins[1]={...foreign};
        if(name==='files-sha')returned.manifest.files[0].sha256=hash('B\n');
        if(name==='sources-sha')returned.manifest.sources[0].sha256=hash('B\n');
        if(name==='node-sha')returned.manifest.node.sha256=hash('B\n');
        if(name==='guard-sha')returned.manifest.guard.sha256=hash('B\n');
        if(name==='files-append')returned.manifest.files.push({...foreign});
        if(name==='sources-replace')returned.manifest.sources[0]={...foreign};
        if(name==='manifest-output')returned.manifest.output=base;
        if(name==='nested-identity'){row.identity.source.hash='changed';row.sha256=hash('B\n');}
      }catch(error){mutationError=error.name;}
      if(name==='supplied-closure')await assert.rejects(()=>load(returned),/CONTINUATION_PREDECESSOR_SUBSTITUTION/);
      try{scope.continuationPredecessorReader.readWitness(readTarget.file);}catch(error){errorAfter=error;}
      const admitsAfter=!errorAfter;
      const cached=scope.continuationPredecessorReader;
      later=await load();
      assert.equal(scope.continuationPredecessorReader,cached);
      assert.equal(later.pins[1].sha256,witness.sha256);
      let cachedAfterSecond;try{scope.continuationPredecessorReader.readWitness(readTarget.file);}
      catch(error){cachedAfterSecond=error;}
      if(corrected){
        assert(errorAfter,name);assert(cachedAfterSecond,name);
        assert(['INPUT_PIN_DRIFT','UNSEALED_AUDIT_READ'].includes(errorAfter.code),name);
        assert.notEqual(captured.pins,returned.pins);
        assert.notEqual(captured.pins[1],returned.pins[1]);
        assert.notEqual(captured.manifest.files[0],returned.manifest.files[0]);
        assert.notEqual(captured.manifest.sources[0],returned.manifest.sources[0]);
        assert.notEqual(captured.manifest.node,returned.manifest.node);
        assert.notEqual(captured.manifest.guard,returned.manifest.guard);
        const checkFrozen=value=>{if(value&&typeof value==='object'){
          assert(Object.isFrozen(value));for(const child of Object.values(value))checkFrozen(child);}};
        checkFrozen(captured);assert.equal(captured.pins[1].identity.source.hash,'fixed');
      }
      if(!corrected&&name==='pin-sha'){assert(admitsAfter);assert.equal(cachedAfterSecond,undefined);}
      return{name,corrected,before:errorBefore.code,after:errorAfter?.code??'ACCEPTED',
        second:cachedAfterSecond?.code??'ACCEPTED',mutationError,metadataMutable:!Object.isFrozen(returned),
        stableCachedReader:true,privateAuthorityFrozen:corrected,imports};
    }finally{
      fs.readFileSync=snapshotRead;fs.openSync=snapshotOpen;Object.assign(Module._extensions,extensions);syncBuiltinESMExports();
      if(sourceChanged)fs.writeFileSync(target.file,'A\n');
      assert.equal(Module._resolveFilename,resolverBefore);assert.deepEqual(Object.getOwnPropertyNames(globalThis),globalsBefore);
      assert.equal(fs.readFileSync(childFile,'utf8').trim(),'');
    }
  }
  controls.push(await run(oldLoader,'pin-sha',false));
  for(const name of scenarios)controls.push(await run(loadContinuationPredecessor.toString(),name,true));
  assert.equal(controls[0].after,'ACCEPTED');assert(controls.slice(1).every(row=>row.after!=='ACCEPTED'&&row.second!=='ACCEPTED'));
  sampleReceipts.push(pin(json(join(root,'continuation-immutable-authority.private.json'),{controls,
    exactOldAndCorrectedLoader:true,actualInspector:true,tinyControlledClosureAndReaderOnly:true,
    noProductionClosureOrGlobalLedgerRuntimeHashNativeInvocation:true})));
});
test('detached adapter authority also protects temporary guards and restores fs and module handlers on throwing import or synchronous operation',async()=>{
  await tools();
  const source=fs.readFileSync(join(workspace,'scripts/audit-vue3-materialized-exports.mjs'),'utf8');
  const helper=(begin,end)=>{const a=source.indexOf(begin),b=source.indexOf(end,a);assert(a>=0&&b>a);return source.slice(a,b);};
  const authorityFn=continuationAuthorityFunction(),base=join(root,'authority-errors'),witness=pin(write(join(base,'witness'),'A\n')),
    reader=pin(write(join(base,'executor.private.mjs'),`throw new Error('FIXTURE_IMPORT_SENTINEL');`));
  const closure={spec:{root:base,pins:{'executor.private.mjs':reader.sha256}},manifest:{files:[],sources:[],node:witness,guard:witness,
    continuation:{version:'tiny'}},pins:[witness,reader]};
  const saved={read:fs.readFileSync,open:fs.openSync,extensions:{...Module._extensions},resolver:Module._resolveFilename,
    globals:Object.getOwnPropertyNames(globalThis),Worker:createRequire(import.meta.url)('node:worker_threads').Worker,
    children:Object.fromEntries(['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'].map(k=>[k,childProcess[k]]))};
  const env={fs,Module,childProcess,join,syncBuiltinESMExports,nativeRead:saved.read,nativeOpen:saved.open,
    continuationRoot:join(root,'uncreated-authority-output'),continuationPredecessorClosure:()=>structuredClone(closure),
    continuationPredecessorReader:null,continuationGuardAuthority:authorityFn,auditReadInspector,
    pathToFileURL,createRequire,installAuditGuards,equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
    need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});}};
  const loader=new Function('scope','with(scope){return ('+loadContinuationPredecessor.toString()+');}')(env);
  await assert.rejects(()=>loader(),/FIXTURE_IMPORT_SENTINEL/);
  assert.equal(env.continuationPredecessorReader,null);
  const guardCode=helper('function continuationPredecessorGuards(', '\nexport async function loadContinuationPredecessor')
    .replaceAll('import.meta.url',JSON.stringify(import.meta.url));
  const guard=new Function('scope','with(scope){return ('+guardCode+');}')(env);
  const sentinel=new Error('FIXTURE_OPERATION_SENTINEL');let caught;
  try{guard(closure,()=>{
    fs.writeFileSync(witness.file,'B\n');closure.pins[0].sha256=hash('B\n');closure.manifest.node.sha256=hash('B\n');
    assert.throws(()=>fs.readFileSync(witness.file),/INPUT_PIN_DRIFT/);throw sentinel;
  });}catch(error){caught=error;}finally{fs.writeFileSync(witness.file,'A\n');}
  assert.equal(caught,sentinel);assert.equal(fs.readFileSync,saved.read);assert.equal(fs.openSync,saved.open);
  assert.equal(Module._resolveFilename,saved.resolver);assert.deepEqual(Object.getOwnPropertyNames(globalThis),saved.globals);
  for(const[key,value]of Object.entries(saved.extensions))assert.equal(Module._extensions[key],value);
  for(const[key,value]of Object.entries(saved.children))assert.equal(childProcess[key],value);
  assert.equal(createRequire(import.meta.url)('node:worker_threads').Worker,saved.Worker);
  assert.equal(fs.readFileSync(childFile,'utf8').trim(),'');
  sampleReceipts.push(pin(json(join(root,'continuation-authority-restoration.private.json'),{
    failedImportDidNotCacheReader:true,throwingOperationPreservesSentinel:true,
    temporaryGuardDetachedAndImmutable:true,fsEsmModuleChildWorkerGlobalsResolverRestored:true,noNativeRun:true})));
});
let v3References;
async function tinyV3References() {
  if (v3References) return v3References;
  const before = `function exercise(o){if(o)if(${orderedExpression})return 1;else return 3;else return 4;}`;
  const data = await forensicFixture('v3-reference-input', before, before.replace('return 1;', 'return 2;'));
  const program = pin(join(workspace, 'scripts/audit-vue3-materialized-exports.mjs'));
  const base = phaseFixture('v3-original-v2', data, program.sha256,
    { comparisonRule: ifBlockRuleBinding(IF_LABEL_RULE.version), diagnosticIndex: 0, files: t.auditLoaded() });
  write(join(base.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  let previous = recordPhaseAttempt(base.base, base.manifest, 'verify', { sequence: 0, previous: null },
    { ok: true, exitCode: 0 }, 'reuse');
  previous = recordPhaseAttempt(base.base, base.manifest, 'reuse', { sequence: 1, previous },
    { ok: true, exitCode: 0 }, 'large-00000-pre');
  for (const [i, side] of ['pre', 'post', 'pre-map', 'post-map', 'pair'].entries()) {
    const result = await executeAuditAttempt(base.base, base.manifest, 'large-00000-' + side,
      { sequence: i + 2, previous }, base.verified, t);
    assert.equal(result.exitCode, side === 'pair' ? 1 : 0, result.report.failure?.message); previous = result.receipt;
  }
  function finalizeTiny(f) {
    const cleanup = { allOwnedUnitsProcessesExited: true, compileAccepted: false,
      compileStatus: 'FIXTURE', noHostUnits: true };
    json(join(f.base, 'final.private.json'), cleanup);
    return completeFinalization(f.base, cleanup, rehashLedger(f.base));
  }
  finalizeTiny(base);
  const baseFacts = JSON.parse(fs.readFileSync(join(base.base, 'module-facts/00000.json'))).facts;
  const names = ['executor.private.mjs', 'build-inputs.private.json', 'checkpoints/verified.json',
    ...['pre', 'post', 'pre-map', 'post-map', 'pair'].map(side => 'checkpoints/large-00000-' + side + '.json'),
    'module-facts/00000.json', 'phase-terminal.private.json', 'final.private.json', 'audit-final.private.json'];
  const baseSpec = { ...COMPARISON_VIEW_REFERENCE, root: base.base, index: 0, rule: base.manifest.comparisonRule,
    hashes: { pre: baseFacts.pre.ifComparison.digest, post: baseFacts.post.ifComparison.digest },
    rawHashes: { pre: baseFacts.pre.astHash, post: baseFacts.post.astHash },
    pins: Object.fromEntries(names.map(name => [name, pin(join(base.base, name)).sha256])) };
  const reference = { ...base, data, spec: baseSpec };
  const current = orderedTarget('v3-measured-r5', reference,
    { orderedReferenceProtocol: orderedReferenceProtocolBinding(), files: t.auditLoaded() }, program.sha256);
  write(join(current.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  let phase = 'reference-00000', sequence = 2; previous = current.previous;
  while (phase) {
    const result = await executeAuditAttempt(current.base, current.manifest, phase, { sequence: sequence++, previous },
      current.verified, t);
    assert.equal(result.exitCode, phase.endsWith('-pair') ? 1 : 0, result.report.failure?.message);
    previous = result.receipt; phase = result.next;
  }
  finalizeTiny(current);
  const facts = JSON.parse(fs.readFileSync(join(current.base, 'module-facts/00000.json'))).facts;
  const view = phaseFixture('v3-original-view', data, program.sha256,
    { comparisonView: comparisonViewBinding(), astPaged: true, diagnosticIndex: 84, files: t.auditLoaded() });
  write(join(view.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  const envelope = readBatch(view.base, view.verified.jobIndex, 0)[0];
  const authenticated = authenticateComparisonViewBasis(envelope, () => {}, baseSpec);
  const basis = checkpoint(view.base, view.manifest, 'comparison-view-basis', authenticated, authenticated.inputs, LIMITS.facts);
  previous = recordPhaseAttempt(view.base, view.manifest, 'verify', { sequence: 0, previous: null },
    { ok: true, exitCode: 0, result: basis }, 'page-pre-00');
  phase = 'page-pre-00'; sequence = 1;
  while (phase) {
    const result = await executeAuditAttempt(view.base, view.manifest, phase, { sequence: sequence++, previous },
      view.verified, ['page-assemble-pre', 'page-assemble-post', 'page-compare', 'page-proof'].includes(phase) ? null : t,
      { viewStage: (...args) => runComparisonViewStage(...args, baseSpec, { ...CANONICAL_PAGES, pageBytes: 256 }) });
    assert.equal(result.exitCode, 0, result.report.failure?.message); previous = result.receipt; phase = result.next;
  }
  finalizeTiny(view);
  const currentNames = [...names, 'checkpoints/reference-00000.json'];
  const viewNames = ['executor.private.mjs', 'build-inputs.private.json', 'checkpoints/verified.json',
    'checkpoints/comparison-view-basis.json',
    'checkpoints/page-assemble-pre.json', 'checkpoints/page-assemble-post.json', 'checkpoints/page-proof.json',
    'phase-terminal.private.json', 'audit-final.private.json'];
  const spec = { index: 0, root: current.base, viewRoot: view.base, bytes: facts.pre.orderedAndComparison.bytes,
    hashes: { pre: facts.pre.orderedAndComparison.digest, post: facts.post.orderedAndComparison.digest },
    pins: Object.fromEntries(currentNames.map(name => [name, pin(join(current.base, name)).sha256])),
    viewPins: Object.fromEntries(viewNames.map(name => [name, pin(join(view.base, name)).sha256])) };
  v3References = { data, current, view, reference, spec, facts };
  return v3References;
}
function v3Target(name, reference, alter = () => {}) {
  const f = phaseFixture(name, reference.data, 'fixture',
    { v3StreamView: v3StreamBinding(), astPaged: true, diagnosticIndex: 84 });
  const envelope = readBatch(f.base, f.verified.jobIndex, 0)[0];
  const data = authenticateV3StreamBasis(envelope, () => {}, reference.spec); alter(data);
  const start = beginPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null });
  data.producer = { phase: 'verify', sequence: 0, start };
  checkpoint(f.base, f.manifest, 'v3-view-basis', data, data.compactInputs, LIMITS.facts);
  const previous = recordPhaseAttempt(f.base, f.manifest, 'verify', { sequence: 0, previous: null, start },
    { ok: true, exitCode: 0 }, 'page-pre-00');
  return { ...f, previous };
}
test('v3 bounded old-chain and independently proved leaf tokens reconstruct exact production whole bytes through split prefix and marker boundaries', async () => {
  const reference = await tinyV3References(), records = [];
  for (const side of ['pre', 'post']) {
    const fact = reference.facts[side], code = side === 'pre' ? reference.data.jobs[0].code : reference.data.jobs[0].after.output;
    const tokens = prepareV3Tokens(t, { fact, code });
    const work = canonicalWork(), parsed = normalizedForensicAst(t, reference.data.jobs[0], side,
      reference.data.mapping, reference.data.outputs, providerMaps(prior.external), work);
    const view = createComparisonView(parsed.ast.program, fact, code, work);
    let cursor = initialComparisonCursor(view, work), pieces = [];
    while (!cursor.finished) {
      const page = emitComparisonPage(view, cursor, canonicalWork(), { ...CANONICAL_PAGES, pageBytes: 128 });
      pieces.push(page.fragment); cursor = page.end;
    }
    const old = Buffer.concat(pieces), position = old.indexOf(tokens.oldToken);
    assert(position > 0);
    for (const size of [1, 7, 31, 127, 65536]) {
      const chunks = []; for (let i = 0; i < old.length; i += size) chunks.push(old.subarray(i, i + size));
      const out = [], result = reconstructV3Stream(chunks, tokens,
        { sha256: fact.ifComparison.digest, bytes: old.length },
        { sha256: fact.orderedAndComparison.digest, bytes: fact.orderedAndComparison.bytes }, b => out.push(Buffer.from(b)));
      const actual = Buffer.concat(out); assert.equal(hash(actual), fact.orderedAndComparison.digest);
      assert.equal(actual.length, fact.orderedAndComparison.bytes);
      const replayed = Buffer.concat([...overlayV3Buffers(chunks, tokens, result.mapping)]);
      assert.deepEqual(replayed, actual);
      assert.deepEqual(mapV3Offset(result.mapping, result.mapping.replacement.newStart - 1),
        { kind: 'unchanged', oldOffset: position - 1 });
      assert.equal(mapV3Offset(result.mapping, 0).kind, 'prefix');
      assert.equal(mapV3Offset(result.mapping, result.mapping.replacement.newStart).kind, 'replacement');
      assert.deepEqual(mapV3Offset(result.mapping, result.mapping.replacement.newEnd),
        { kind: 'unchanged', oldOffset: position + tokens.oldToken.length });
      assert.deepEqual(mapV3Offset(result.mapping, result.mapping.newBytes - 1),
        { kind: 'unchanged', oldOffset: old.length - 1 });
      assert.deepEqual(mapV3Offset(result.mapping, result.mapping.newBytes), { kind: 'root-end', oldOffset: old.length });
      records.push({ side, size, result });
    }
    const expectedOld = { sha256: fact.ifComparison.digest, bytes: old.length };
    const expectedNew = { sha256: fact.orderedAndComparison.digest, bytes: fact.orderedAndComparison.bytes };
    const doubled = Buffer.concat([old, tokens.oldToken]);
    assert.throws(() => reconstructV3Stream([doubled], tokens, { sha256: hash(doubled), bytes: doubled.length }, expectedNew),
      /V3_DUPLICATE_CHAIN_TOKEN/);
    const missing = { ...tokens, oldToken: Buffer.from(tokens.oldToken) }; missing.oldToken[5] ^= 1;
    assert.throws(() => reconstructV3Stream([old], missing, expectedOld, expectedNew), /V3_MISSING_CHAIN_TOKEN/);
    const sameKeys = { ...tokens, oldToken: Buffer.from(tokens.oldToken) }, pattern = Buffer.from('"value"1');
    const valueOffset = sameKeys.oldToken.indexOf(pattern); assert(valueOffset >= 0);
    sameKeys.oldToken[valueOffset + pattern.length - 1] = '9'.charCodeAt(0);
    assert.throws(() => reconstructV3Stream([old], sameKeys, expectedOld, expectedNew), /V3_MISSING_CHAIN_TOKEN/);
    assert.throws(() => reconstructV3Stream([old], tokens, { ...expectedOld, sha256: '0'.repeat(64) }, expectedNew),
      /V3_OLD_WHOLE_DIGEST/);
    assert.throws(() => reconstructV3Stream([old], tokens, expectedOld, { ...expectedNew, sha256: '0'.repeat(64) }),
      /V3_NEW_WHOLE_DIGEST/);
    assert.throws(() => reconstructV3Stream([old], { oldToken: Buffer.from('aba'), newToken: Buffer.from('x') },
      expectedOld, expectedNew), /V3_OVERLAPPING_TOKEN_UNSUPPORTED/);
  }
  sampleReceipts.push(pin(json(join(root, 'v3-reconstruction-byte-proof.private.json'), records)));
});
test('maintained v3 diagnostic authenticates histories reconstructs both hashes before comparison and replays only selected old pages for source proof', async () => {
  const reference = await tinyV3References(), f = v3Target('v3-stream-pipeline', reference);
  let phase = 'page-pre-00', previous = f.previous, sequence = 1, tinyAndBodyParses = 0;
  const tools = { ...t, babel: { ...t.babel, parseSync(...args) { tinyAndBodyParses++; return t.babel.parseSync(...args); } } };
  const results = [];
  while (phase) {
    const noParser = ['page-assemble-pre', 'page-assemble-post', 'page-compare', 'page-proof'].includes(phase);
    const result = await executeAuditAttempt(f.base, f.manifest, phase, { sequence: sequence++, previous }, f.verified,
      noParser ? null : tools, { pagedStage: runV3StreamStage });
    assert.equal(result.exitCode, 0, result.report.failure?.message);
    results.push(result); previous = result.receipt; phase = result.next;
  }
  assert.equal(tinyAndBodyParses, 4);
  const proof = JSON.parse(fs.readFileSync(join(f.base, 'checkpoints/page-proof.json'))).data.proof;
  assert.equal(proof.before.event.token, '1'); assert.equal(proof.after.event.token, '2');
  assert.equal(proof.before.event.nodeKind, 'NumericLiteral'); assert.equal(proof.after.event.nodeKind, 'NumericLiteral');
  assert.notDeepEqual(proof.after.event.path, proof.after.event.sourcePath);
  assert.equal(proof.actualWholeHashes.pre.sha256, reference.spec.hashes.pre);
  assert.equal(proof.actualWholeHashes.post.sha256, reference.spec.hashes.post);
  assert.equal(proof.completeCanonicalCoverage, true); assert.equal(proof.completeDifferenceSet, false);
  assert.equal(proof.staticProofComplete, false); assert.equal(proof.originalDecision.accepted, false);
  for (const located of [proof.before, proof.after]) {
    const oldPage = JSON.parse(fs.readFileSync(located.selectedOldPage.pin.file)).data;
    assert.equal(located.work.categories.viewPrefixByteBlocks ?? 0, 0);
    assert(located.work.categories.canonicalTokenVisits < oldPage.end.tokens);
    assert.equal(located.mappedToken.newStart, located.newOffset);
    assert.equal(located.mappedToken.oldStart, located.oldOffset);
  }
  const history = inspectPhaseHistory(f.base, f.manifest);
  assert.equal(history.integrity, true); assert.equal(history.chain.count, 9); assert.equal(history.diagnostic, true);
  assert.equal(fs.existsSync(join(f.base, 'v3-pages')), false);
  for (const name of ['page-assemble-pre', 'page-assemble-post']) {
    const row = JSON.parse(fs.readFileSync(join(f.base, 'checkpoints', name + '.json'))).data;
    assert(row.retainedCharge <= CANONICAL_PAGES.sideBytes); assert.equal(row.replacements, 1);
  }
  sampleReceipts.push(pin(json(join(root, 'v3-stream-pipeline-proof.private.json'), { results, proof, history, tinyAndBodyParses })));
});
test('v3 source producer chain rule cardinality and whole-hash substitutions refuse before classification or next full parser', async () => {
  const reference = await tinyV3References(), envelope = readBatch(reference.current.base, reference.current.verified.jobIndex, 0)[0];
  const controls = [];
  const file = join(reference.current.base, 'checkpoints/large-00000-pre.json'), original = fs.readFileSync(file);
  const row = JSON.parse(original); row.data.producer.sequence = 900; fs.writeFileSync(file, JSON.stringify(row) + '\n');
  const fake = json(join(reference.current.base, 'receipts/phase-000900-large-00000-pre.json'),
    { ok: true, exitCode: 0, binding: row.binding, result: pin(file) });
  const resealed = { ...reference.spec, pins: { ...reference.spec.pins,
    'checkpoints/large-00000-pre.json': pin(file).sha256 } };
  assert.throws(() => authenticateV3StreamBasis(envelope, () => {}, resealed), /V3_REFERENCE_PRODUCER|V3_REFERENCE_HISTORY_OR_CLEANUP/);
  fs.writeFileSync(file, original); fs.rmSync(fake);
  for (const attack of ['source', 'map', 'old-page', 'ancestor', 'wrong-hash', 'cardinality', 'retained-size', 'mode']) {
    let restore = () => {};
    const f = v3Target('v3-stream-refusal-' + attack, reference, data => {
      if (attack === 'wrong-hash') data.sides.pre.expectedHash = '0'.repeat(64);
      if (attack === 'cardinality') data.sides.pre.fact.orderedAndComparison.chainCount = 0;
      if (attack === 'retained-size') data.sides.pre.oldRetainedBytes = CANONICAL_PAGES.sideBytes;
    });
    if (['source', 'map', 'old-page', 'ancestor'].includes(attack)) {
      const oldAssembly = JSON.parse(fs.readFileSync(join(reference.view.base, 'checkpoints/page-assemble-pre.json')));
      const firstPage = JSON.parse(fs.readFileSync(oldAssembly.data.catalog[0].file)).data;
      const target = attack === 'source' ? reference.data.jobs[0].code.file : attack === 'map' ?
        reference.data.jobs[0].after.map.file : attack === 'old-page' ? firstPage.chunk.file :
        join(f.base, 'phase-starts/start-000000-verify.json');
      const bytes = fs.readFileSync(target); fs.writeFileSync(target, Buffer.concat([bytes, Buffer.from(' ')]));
      restore = () => fs.writeFileSync(target, bytes);
    }
    let phase = 'page-pre-00', previous = f.previous, sequence = 1, parses = 0, failure = null, final = null;
    const tools = { ...t, babel: { ...t.babel, parseSync(...args) { parses++; return t.babel.parseSync(...args); } } };
    const supplied = { ...f.manifest }; if (attack === 'mode') delete supplied.v3StreamView;
    try {
      while (phase) {
        final = await executeAuditAttempt(f.base, supplied, phase, { sequence: sequence++, previous }, f.verified, tools,
          { pagedStage: runV3StreamStage });
        previous = final.receipt; phase = final.next;
        if (final.exitCode) break;
      }
    } catch (error) { failure = { code: error.code, message: error.message }; }
    finally { restore(); }
    assert(final?.exitCode === 1 || failure);
    if (attack === 'wrong-hash') { assert.equal(parses, 2); assert.equal(final.report.failure.code, 'V3_NEW_WHOLE_DIGEST'); }
    else if (attack === 'old-page') assert.equal(parses, 2);
    else if (attack === 'retained-size') assert.equal(final.report.failure.code, 'CANONICAL_SIDE_BYTE_BOUND');
    else assert.equal(parses, 0);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/page-compare.json')), false);
    assert.equal(fs.existsSync(join(f.base, 'checkpoints/page-proof.json')), false);
    controls.push({ attack, final, failure, parses });
  }
  const f = v3Target('v3-stream-work-bound', reference);
  const failed = await executeAuditAttempt(f.base, f.manifest, 'page-pre-00', { sequence: 1, previous: f.previous },
    f.verified, t, { pagedStage: (...args) => runV3StreamStage(...args, 1) });
  assert.equal(failed.exitCode, 1); assert.equal(failed.next, null);
  assert.equal(failed.report.failure.code, 'CANONICAL_WORK_BOUND'); assert(failed.report.failure.workFailure.receipt);
  const exact = join(workspace, '.artifacts/l02-materialized-export-audit-20261203-job84-v3-view-r1');
  validateV3StreamOptions(exact, { v3StreamView: true, diagnosticIndex: 84 });
  assert.throws(() => validateV3StreamOptions(exact, { v3StreamView: true, diagnosticIndex: 85 }), /EXACT_V3_STREAM_OUTPUT_TARGET/);
  if (fs.existsSync(exact)) assertPin({ file: join(exact, 'executor.private.mjs'),
    sha256: 'b32ae5b8893b29856a1967e2b4383174252a8236344d33f1e552dd76ac9a2310' });
  assert.equal(parseAuditArguments(['--v3-stream-view'])['v3-stream-view'], true);
  for (const phase of ['extract-00000', 'resolve', 'large-00084-pre', 'page-pre-01'])
    assert.throws(() => validateV3StreamPhase(phase, 1), /V3_DIAGNOSTIC_PHASE_ORDER/);
  for (const [index, phase] of V3_STREAM_PHASES.entries()) {
    validateV3StreamPhase(phase, index, V3_STREAM_PHASES[index + 1] ?? null, true);
    assert.throws(() => validateV3StreamPhase(phase, index + 1), /V3_DIAGNOSTIC_PHASE_ORDER/);
  }
  assert.throws(() => validateV3StreamPhase('page-pre-00', 1, 'page-compare', true), /V3_DIAGNOSTIC_NEXT_PHASE/);
  assert.throws(() => validateV3StreamPhase('page-pre-00', 1, 'page-post-00', false), /V3_DIAGNOSTIC_NEXT_PHASE/);
  sampleReceipts.push(pin(json(join(root, 'v3-stream-refusal-proof.private.json'), { controls, failed })));
});
test('actual v3 and completed v2-view reference metadata are pinned without reconstructing the real stream or parsing the real module', async () => {
  const verified = JSON.parse(fs.readFileSync(join(V3_STREAM_REFERENCE.root, 'checkpoints/verified.json'))).data;
  const envelope = readBatch(V3_STREAM_REFERENCE.root, verified.jobIndex, 10).find(row => row.index === 84);
  const basis = authenticateV3StreamBasis(envelope);
  assert.equal(basis.sides.pre.expectedHash, V3_STREAM_REFERENCE.hashes.pre);
  assert.equal(basis.sides.post.expectedHash, V3_STREAM_REFERENCE.hashes.post);
  assert.deepEqual([basis.sides.pre.pages.length, basis.sides.post.pages.length], [19, 19]);
  assert(basis.work.used <= 750000);
  const wrapper = { binding: { builder: pin(join(workspace, 'scripts/audit-vue3-materialized-exports.mjs')).sha256,
    manifest: '0'.repeat(64) }, inputs: basis.compactInputs, data: { ...basis,
    producer: { phase: 'verify', sequence: 0, start: { file: '/fixture-only/start-000000-verify.json',
      bytes: 512, sha256: '0'.repeat(64) } } } };
  const wrapperBytes = Buffer.byteLength(serializeReceipt(wrapper, LIMITS.facts));
  const selectedTokens = Object.fromEntries(['pre', 'post'].map(side => {
    const tokens = prepareV3Tokens(t, basis.sides[side]);
    assert.equal(tokens.leafHashes.length, 6);
    assert.equal(tokens.oldToken.length, 1466); assert.equal(tokens.newToken.length, 1240);
    return [side, { oldSha256: tokens.oldSha256, newSha256: tokens.newSha256,
      oldBytes: tokens.oldToken.length, newBytes: tokens.newToken.length,
      snippetBytes: Buffer.byteLength(tokens.snippet), source: tokens.source,
      location: tokens.location, leafHashes: tokens.leafHashes, parseCount: tokens.parseCount }];
  }));
  assert.equal(selectedTokens.pre.newSha256, selectedTokens.post.newSha256);
  assert.notEqual(selectedTokens.pre.oldSha256, selectedTokens.post.oldSha256);
  sampleReceipts.push(pin(write(join(root, 'v3-actual-reference-metadata-proof.private.json'), serializeReceipt({
    basis, wrapperBytes, selectedTokens, producerDescriptorIsFixtureOnly: true,
    onlyBoundedActualExcerptsParsed: true, realFullBodyParses: 0,
    noRealModuleParseOrRealStreamReconstruction: true, allAcceptanceFalse: true,
  }, LIMITS.facts))));
});
test('preparation lifetime helper preserves every construction field and complete expected role without shared mutation',async()=>{
  await tools();
  const discarded=['comparisonRule','ordinaryAndRule','orderedAndRule','orderedReferenceProtocol','v3StreamView',
    'diagnosticIndex','reuseAudit','astPaged','astForensic','astRefinement'];
  const manifest={files:[{file:'large-file-role',sha256:'a'.repeat(64)}],sources:[{file:'large-source-role'}],
    node:{file:'/tiny/node',bytes:7,sha256:'b'.repeat(64)},guard:{file:'/tiny/guard'},
    output:'/tiny/original',toolEntries:[{name:'parser',entry:'/tiny/tool'}],
    cacheRecords:[{source:'中文😀',nested:{unchanged:true}}],custom:{all:[1,false,null,'e\u0301']}};
  for(const key of discarded)manifest[key]={originalRole:key};
  const seal={spec:{root:'/tiny/reference',known:1},verified:{allRoles:{complete:true}},manifest,
    inputs:[{file:'/tiny/input',bytes:1,sha256:'c'.repeat(64)}],jobs:[{index:0,data:{id:'/tiny/job'}}],
    replacements:[{original:{file:'/tiny/original'}}],retainedPins:[{file:'/tiny/retained'}],history:{complete:true},
    publicInventorySha256:'d'.repeat(64),linkedPlan:{file:'/tiny/unused',sha256:'e'.repeat(64)}};
  const knownFacts=[{index:0,receipt:{file:'/tiny/fact'}}],before=structuredClone(seal),order=[];
  const context=continuationAdapterContext(CONTINUATION_PREDECESSOR,seal,knownFacts);
  context.continuationSeal=()=>{order.push('seal');return seal;};
  context.continuationAdmission=async value=>{assert.equal(value,seal);order.push('admission');return knownFacts;};
  const actual=context.continuationConstructionRecipe;
  context.continuationConstructionRecipe=value=>{assert.equal(value,manifest);order.push('recipe');return actual(value);};
  const result=await context.continuationPreparationReference();
  assert.deepEqual(order,['seal','admission','recipe']);
  assert.deepEqual(seal,before);
  assert.equal(result.inputs,seal.inputs);assert.equal(result.jobs,seal.jobs);
  assert.equal(result.replacements,seal.replacements);assert.equal(result.referencePins,seal.retainedPins);
  assert.equal(result.referenceHistory,seal.history);
  for(const role of ['spec','verified','knownFacts','publicInventorySha256'])
    assert.equal(result.expected[role],role==='knownFacts'?knownFacts:seal[role]);
  assert.deepEqual(Object.keys(result.expected.manifest),['node']);
  assert.equal(result.expected.manifest.node,manifest.node);
  const expected=structuredClone(manifest);delete expected.files;delete expected.sources;
  for(const key of discarded)delete expected[key];
  assert.deepEqual(JSON.parse(JSON.stringify(result.manifestRecipe)),expected);
  for(const key of Object.keys(expected))assert.equal(result.manifestRecipe[key],manifest[key]);
  const reachable=(value,target,seen=new Set())=>{
    if(value===target)return true;
    if(!value||typeof value!=='object'||seen.has(value))return false;
    seen.add(value);return Object.values(value).some(child=>reachable(child,target,seen));
  };
  for(const value of [seal,manifest,manifest.files,manifest.sources])assert.equal(reachable(result,value),false);
  assert.notEqual(result.manifestRecipe,manifest);
  sampleReceipts.push(pin(json(join(root,'preparation-reference-roles.private.json'),{
    everySurvivingRecipeField:Object.keys(expected),discarded,order,allOriginalInputJobAndExpectedRolesPreserved:true,
    sharedSealUnchanged:true,excludedContainersNotInReturnedGraph:true,noCollectionOrActualHeapFitClaim:true})));
});
test('preparation lifetime actual old body retains full resume arguments while new helper supplies compact equivalent roles before publication',async()=>{
  await tools();
  const oldPin=assertPin({file:join(CONTINUATION_PREDECESSOR.root,'executor.private.mjs'),
    sha256:'01775574639ee8035369ff322e7a6987962bf20756cfcb2737138320b456061c'});
  const oldSource=fs.readFileSync(oldPin.file,'utf8'),start=oldSource.indexOf('export async function prepareContinuation('),
    end=oldSource.indexOf('\nasync function launchContinuation(',start),oldBody=oldSource.slice(start+7,end);
  assert(start>=0&&end>start);
  const seal={spec:{root:'/tiny/reference',known:1},verified:{complete:true},
    manifest:{files:[{file:'/tiny/file'}],sources:[{file:'/tiny/source'}],node:{file:'/tiny/node'}},
    inputs:[{file:'/tiny/input'}],jobs:[{index:0,data:{id:'/tiny/job'}}],
    replacements:[],retainedPins:[{file:'/tiny/retained'}],history:{complete:true},
    publicInventorySha256:'a'.repeat(64),linkedPlan:{file:'/tiny/never',sha256:'b'.repeat(64)}};
  const knownFacts=[{index:0}],results=[];
  for(const old of [true,false]){
    const context=continuationAdapterContext(CONTINUATION_PREDECESSOR,seal,knownFacts),sentinel=new Error('STOP_BEFORE_ROOT');
    let expected,created=0;
    context.json=()=>({data:{predecessor:{root:'fixed-old-chain'}}});
    context.loadContinuationPredecessor=async()=>{};
    context.continuationResume=(prior,value)=>{expected=value;throw sentinel;};
    context.freshRoot=()=>{created++;throw Error('Unexpected publication');};
    const fn=old?new Function('scope','with(scope){return ('+oldBody+');}')(context):context.prepareContinuation;
    await assert.rejects(()=>fn(join(root,'never-created-'+old),join(workspace,BASIS.root),{
      staticContinuation:true,continuationSegment:2,continuationPrevious:join(root,'tiny-prior'),
      continuationStartBatch:15,continuationMaxBatches:4}),error=>error===sentinel);
    assert.equal(created,0);
    assert.equal(expected.spec,seal.spec);assert.equal(expected.verified,seal.verified);
    assert.equal(expected.knownFacts,knownFacts);assert.equal(expected.manifest.node,seal.manifest.node);
    assert.equal(expected.publicInventorySha256,seal.publicInventorySha256);
    if(old){assert.equal(expected.manifest,seal.manifest);assert.equal(expected.inputs,seal.inputs);assert.equal(expected.jobs,seal.jobs);}
    else{assert.deepEqual(Object.keys(expected.manifest),['node']);assert.equal(expected.inputs,undefined);assert.equal(expected.jobs,undefined);}
    results.push({old,roles:Object.keys(expected),fullManifestRetained:expected.manifest===seal.manifest,
      originalInputRolesInExpected:expected.inputs!==undefined,rootCreated:false});
  }
  sampleReceipts.push(pin(json(join(root,'preparation-old-new-scope.private.json'),{
    results,oldFunction:oldPin,actualUnchangedFunctionBodiesWithTinyDependencies:true,
    noProductionConstructorResumeSealOrInputBodyRehash:true})));
});
test('preparation old and current bodies publish equivalent complete recipes and ordered original descriptors after all admission and planning',async()=>{
  const oldPin=assertPin({file:join(CONTINUATION_PREDECESSOR.root,'executor.private.mjs'),
    sha256:'01775574639ee8035369ff322e7a6987962bf20756cfcb2737138320b456061c'});
  const source=fs.readFileSync(oldPin.file,'utf8'),a=source.indexOf('export async function prepareContinuation('),
    b=source.indexOf('\nasync function launchContinuation(',a);assert(a>=0&&b>a);
  const output=join(root,'virtual-publication-only'),priorRoot=join(root,'virtual-prior-only');
  const descriptor=(file,extra={})=>({file,bytes:1,sha256:'a'.repeat(64),...extra});
  const repeated=descriptor('/tiny/repeated',{original:{role:'ledger',values:[false,'中文😀',null]}});
  const manifest={files:[descriptor('/tiny/old-file')],sources:[descriptor('/tiny/old-source')],
    node:descriptor('/tiny/node'),guard:descriptor('/tiny/guard'),custom:{every:{value:[0,false,null]}},
    comparisonRule:{removed:true},ordinaryAndRule:{removed:true}};
  const seal={spec:{root:'/tiny/reference',known:1},verified:{complete:{all:true}},manifest,
    inputs:[descriptor(repeated.file,{original:{role:'input'}})],jobs:[{index:0,data:{id:'/tiny/job'}}],
    retainedPins:[descriptor('/tiny/retained')],replacements:[],history:{complete:true},
    publicInventorySha256:'b'.repeat(64),linkedPlan:{file:'/tiny/plan',sha256:'c'.repeat(64)}};
  const knownFacts=[{index:0,receipt:descriptor('/tiny/known')}],finalPin=descriptor('/tiny/final'),
    statePin=descriptor('/tiny/state'),cleanupPin=descriptor('/tiny/cleanup'),ownedPin=descriptor('/tiny/owned');
  const admitted={finalPin,ownedPin,final:{state:statePin,cleanup:cleanupPin,nextSegment:2,
    history:{chain:{tip:descriptor('/tiny/tip')}}},
    state:{facts:knownFacts,batches:[],nextBatch:15},
    basis:{priorOutputs:[],ledger:descriptor('/tiny/ledger')},
    manifest:{sources:[descriptor('/tiny/prior-source')]},history:{complete:true}};
  const results=[];
  for(const old of [true,false]){
    const context=continuationAdapterContext(CONTINUATION_PREDECESSOR,seal,knownFacts),events=[],writes=new Map();
    Object.assign(context,{
      validateContinuationOptions(){events.push('options');},
      continuationSeal(){events.push('seal');return seal;},
      async continuationAdmission(value){assert.equal(value,seal);events.push('admission');return knownFacts;},
      continuationResume(_output,expected){
        events.push('resume');assert.equal(expected.spec,seal.spec);assert.equal(expected.verified,seal.verified);
        assert.equal(expected.knownFacts,knownFacts);assert.equal(expected.manifest.node,manifest.node);return admitted;
      },
      json:file=>{assert.equal(file,join(priorRoot,'checkpoints/continuation-basis.json'));return{data:{}};},
      read:file=>{assert.equal(file,admitted.basis.ledger.file);events.push('ledger-read');
        return JSON.stringify(repeated)+'\n';},
      continuationOwnReadPins:()=>[descriptor(repeated.file,{original:{role:'earlier-own-pin'}})],
      phaseChainWithBasis:()=>({entries:[]}),binding:()=>({}),
      continuationResumeBatchPins:()=>[],
      planContinuation(jobs,known,segment,pins,options){
        events.push('plan');assert.equal(jobs,seal.jobs);assert.equal(known,1);assert.equal(segment,2);
        assert.equal(options.runtime,manifest.node);results.push({old,pins:structuredClone(pins)});
        return{segment,startBatch:15,endBatch:18};
      },
      freshRoot:directory=>{assert.equal(directory,output);events.push('root');return directory;},
      helpers:async()=>({linked:{BASIS:{plan:'tiny-plan',planSha256:'c'.repeat(64)}}}),
      setOutputBudget:()=>{},fs:{mkdirSync(){events.push('mkdir');},readlinkSync:()=>'/tiny/ns'},
      nativeRead:()=>Buffer.from('tiny fixture bytes'),assertPin:value=>value,pin:file=>descriptor(file),
      write(file,bytes){events.push('write');writes.set(file,String(bytes));},
      receipt(file,value){events.push('receipt');writes.set(file,structuredClone(value));},
      checkpoint(_output,_manifest,_name,value){events.push('checkpoint');writes.set('basis',structuredClone(value));},
      hash,randomUUID:()=> 'fixed-id',image:()=>({pid:1,startTicks:'1'}),Date:{now:()=>123},
      continuationBinding:()=>({fixtureBinding:'same-for-construction-equivalence'}),
    });
    const fn=old?new Function('scope','with(scope){return ('+source.slice(a+7,b)+');}')(context):context.prepareContinuation;
    const published=await fn(output,join(workspace,BASIS.root),{staticContinuation:true,continuationSegment:2,
      continuationPrevious:priorRoot,continuationStartBatch:15,continuationMaxBatches:4});
    assert(events.indexOf('root')>events.indexOf('plan'));
    assert(events.indexOf('plan')>events.indexOf('ledger-read'));
    assert(events.indexOf('resume')>events.indexOf('admission'));
    assert(events.indexOf('write')>events.indexOf('root'));
    assert.deepEqual(results.at(-1).pins.find(row=>row.file===repeated.file),repeated);
    Object.assign(results.at(-1),{published:JSON.parse(JSON.stringify(published)),
      writes:JSON.parse(JSON.stringify([...writes])),events});
  }
  assert.deepEqual(results[0].pins,results[1].pins);
  assert.deepEqual(results[0].published,results[1].published);
  assert.deepEqual(results[0].writes,results[1].writes);
  assert.deepEqual(results[0].events,results[1].events);
  assert.equal(fs.existsSync(output),false);
  sampleReceipts.push(pin(json(join(root,'preparation-publication-equivalence.private.json'),{
    oldFunction:oldPin,orderedDescriptors:results[1].pins,everyPublishedFieldAndWriteEqual:true,
    duplicateDescriptorLastValueAndFirstPositionPreserved:true,events:results[1].events,
    actualOldAndCurrentBodiesWithControlledCompleteRoles:true,noFilesystemPublicationOrRealConstructor:true})));
});
test('preparation prior helper retains exact state and original descriptors without returning temporary manifest basis or history frames',async()=>{
  const f=versionAdapterFixture;assert(f);const api=f.context;
  const reference=await api.continuationPreparationReference(),resume=api.continuationResume;
  const admitted=resume(f.currentRoot,reference.expected);
  api.continuationResume=(output,expected)=>{
    assert.equal(output,f.currentRoot);assert.equal(expected,reference.expected);return admitted;
  };
  let result;
  try{result=await api.continuationPreparationPrevious(f.currentRoot,reference);}
  finally{api.continuationResume=resume;}
  assert(admitted);
  assert.equal(result.facts,admitted.state.facts);assert.equal(result.batches,admitted.state.batches);
  assert.equal(result.nextBatch,admitted.state.nextBatch);assert.equal(result.nextSegment,admitted.final.nextSegment);
  const inputs=fs.readFileSync(admitted.basis.ledger.file,'utf8').trim().split('\n').map(JSON.parse);
  for(const expected of inputs)
    assert.deepEqual(JSON.parse(JSON.stringify(result.extraPins.find(row=>row.file===expected.file))),expected);
  for(const expected of [admitted.finalPin,admitted.statePin,admitted.genericPin,admitted.ownedPin])
    assert.deepEqual(JSON.parse(JSON.stringify(result.extraPins.find(row=>row.file===expected.file))),expected);
  const reachable=(value,target,seen=new Set())=>{
    if(value===target)return true;
    if(!value||typeof value!=='object'||seen.has(value))return false;
    seen.add(value);return Object.values(value).some(child=>reachable(child,target,seen));
  };
  for(const excluded of [admitted,admitted.manifest,admitted.manifest.sources,admitted.basis,admitted.history])
    assert.equal(reachable(result,excluded),false);
  assert.deepEqual(Array.from(result.priorOutputs),[...admitted.basis.priorOutputs,f.currentRoot]);
  sampleReceipts.push(pin(json(join(root,'preparation-prior-scope.private.json'),{
    inputDescriptors:inputs.length,retainedUniquePins:result.extraPins.length,
    allInputAndRequiredCertificatePinsExact:true,priorStateValuesRetained:true,
    excludedTemporaryContainersNotInReturnedGraph:true,noCollectionOrActualHeapFitClaim:true})));
});
test('preparation v6 fixes its archived v5 and exact-r2 metadata chain while the consumed v5 target remains inadmissible',async()=>{
  const old=await archivedV5Metadata(),spec=CONTINUATION_PREDECESSOR;
  assert.equal(old.continuationBinding().version,'heterogeneous-static-continuation-v5');
  assert.equal(old.continuationBinding().implementationSha256,'9e4caabec205d7464ed87651113ee3343d2f8b402cdef89d173e96d510ee22c0');
  assert.equal(old.CONTINUATION_PREDECESSOR.root,spec.parent.root);
  assert.equal(old.CONTINUATION_PREDECESSOR.protocolSha256,spec.parent.protocolSha256);
  assert.equal(old.CONTINUATION_PREDECESSOR.pins['executor.private.mjs'],spec.parent.executorSha256);
  assert.equal(continuationBinding().version,'heterogeneous-static-continuation-v6');
  assert.notEqual(continuationBinding().implementationSha256,spec.protocolSha256);
  const metadata=Object.fromEntries(Object.entries(spec.pins).map(([name,sha256])=>[name,
    assertPin({file:join(spec.root,name),sha256})]));
  const state=JSON.parse(fs.readFileSync(metadata['segment-state.private.json'].file));
  const final=JSON.parse(fs.readFileSync(metadata['continuation-final.private.json'].file));
  const basis=JSON.parse(fs.readFileSync(metadata['checkpoints/continuation-basis.json'].file)).data;
  assert.deepEqual([state.facts.length,state.batches.length,state.nextBatch,state.nextSegment],[120,15,15,2]);
  assert.equal(final.reconstructionSha256,'9488c1ee121594cce83516550ff2172f25a780bf255cc019f24d5a866b500cfc');
  assert.equal(basis.predecessor.root,spec.parent.root);
  assert.equal(basis.predecessor.executorSha256,spec.parent.executorSha256);
  const target=join(workspace,'.artifacts/l02-materialized-export-audit-20261204-continuation-r6-segment-00002');
  validateContinuationOptions(target,{staticContinuation:true,continuationSegment:2,
    continuationPrevious:spec.root,continuationStartBatch:15,continuationMaxBatches:4});
  for(const change of [
    {output:target.replace('r6','r5')},
    {continuationPrevious:spec.parent.root},
    {continuationPrevious:spec.root+'-foreign'},
    {continuationSegment:1},
    {continuationStartBatch:11},
  ]){
    const options={staticContinuation:true,continuationSegment:2,continuationPrevious:spec.root,
      continuationStartBatch:15,continuationMaxBatches:4,...change};
    const output=options.output??target;delete options.output;
    assert.throws(()=>validateContinuationOptions(output,options),/EXACT_CONTINUATION_TARGET/);
  }
  assert.equal(fs.existsSync(target),false);
  assert(Object.isFrozen(spec)&&Object.isFrozen(spec.parent)&&Object.isFrozen(spec.pins));
  sampleReceipts.push(pin(json(join(root,'preparation-v6-archive-metadata.private.json'),{
    spec,metadata,oldBinding:old.continuationBinding(),currentBinding:continuationBinding(),
    exact120FrontierRetained:true,productionLedgerNotOpened:true,noPublicResumeOrSealAdmission:true})));
});
test('preparation archived loader authenticates parent public loading and rejects version source root missing-role and late input drift',async()=>{
  await tools();
  const authority=continuationAuthorityFunction(),controls=[];
  for(const attack of ['none','parent-root','parent-protocol','parent-source','missing-parent','missing-method',
    'returned-parent','version','source-tamper','unsealed-parent','supplied-root']){
    const base=join(root,'parent-loader-'+attack);fs.mkdirSync(base);
    const parentSource=pin(write(join(base,'parent-source'),'complete tiny parent source\n'));
    const node=pin(write(join(base,'node'),'tiny runtime role\n')),guard=pin(write(join(base,'guard'),'tiny guard role\n'));
    const protocol={version:'controlled-v5-public-reader',implementationSha256:'1'.repeat(64)};
    const parent={root:join(base,'parent'),protocolSha256:'2'.repeat(64),
      pins:{'executor.private.mjs':parentSource.sha256}};
    const declared=structuredClone(parent);
    if(attack==='parent-root')declared.root+='-wrong';
    if(attack==='parent-protocol')declared.protocolSha256='3'.repeat(64);
    if(attack==='parent-source')declared.pins['executor.private.mjs']='4'.repeat(64);
    const returned=structuredClone(declared);
    if(attack==='returned-parent')returned.root+='-changed';
    const source=`import fs from 'node:fs';
const read=fs.readFileSync;
export const continuationBinding=()=>(${JSON.stringify(attack==='version'?{...protocol,version:'wrong'}:protocol)});
${attack==='missing-parent'?'':`export const CONTINUATION_PREDECESSOR=${JSON.stringify(declared)};`}
${attack==='missing-method'?'':`export async function loadContinuationPredecessor(){
read(${JSON.stringify(parentSource.file)},'utf8');return {spec:${JSON.stringify(returned)}};}`}
export const readWitness=file=>read(file,'utf8');
`;
    const reader=pin(write(join(base,'executor.private.mjs'),source));
    const closure={spec:{root:base,protocolSha256:protocol.implementationSha256,
      pins:{'executor.private.mjs':reader.sha256},
      parent:{root:parent.root,protocolSha256:parent.protocolSha256,executorSha256:parentSource.sha256}},
    manifest:{files:[],sources:[],node,guard,continuation:protocol,output:base},
    pins:[reader,node,guard,...(attack==='unsealed-parent'?[]:[parentSource])]};
    const savedRead=fs.readFileSync,savedOpen=fs.openSync;
    const scope={fs,Module,join,pathToFileURL,syncBuiltinESMExports,nativeRead:savedRead,nativeOpen:savedOpen,
      continuationPredecessorReader:null,continuationGuardAuthority:authority,auditReadInspector,
      continuationPredecessorClosure:()=>{
        for(const row of closure.pins)assertPin(row);
        return structuredClone(closure);
      },
      equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
      need:(value,code)=>{if(!value)throw Object.assign(new Error(code),{code});}};
    const load=new Function('scope','with(scope){return ('+loadContinuationPredecessor.toString()+');}')(scope);
    if(attack==='source-tamper')fs.appendFileSync(reader.file,'\nchanged');
    const supplied=attack==='supplied-root'?{...closure,spec:{...closure.spec,root:base+'-foreign'}}:null;
    let error;
    try{await load(supplied);}catch(caught){error=caught;}
    assert.equal(fs.readFileSync,savedRead);assert.equal(fs.openSync,savedOpen);
    if(attack==='none'){
      assert.equal(error,undefined);
      assert.equal(scope.continuationPredecessorReader.readWitness(parentSource.file),'complete tiny parent source\n');
      fs.appendFileSync(parentSource.file,'late drift');
      assert.throws(()=>scope.continuationPredecessorReader.readWitness(parentSource.file),/INPUT_PIN_DRIFT/);
      await assert.rejects(()=>load(),/INPUT_PIN_DRIFT/);
    }else{
      assert(error,attack);
      assert(['CONTINUATION_PREDECESSOR_PARENT','CONTINUATION_PREDECESSOR_VERSION',
        'CONTINUATION_PREDECESSOR_SUBSTITUTION','INPUT_PIN_DRIFT','UNSEALED_AUDIT_READ'].includes(error.code),error.stack);
    }
    controls.push({attack,code:error?.code??null,guardAndHooksRestored:true});
  }
  sampleReceipts.push(pin(json(join(root,'preparation-parent-loader.private.json'),{
    controls,actualLoaderBody:true,controlledCompletePublicParentFixture:true,
    arbitraryReaderSelectionNotExposed:true,noProductionParentClosureOrBodyLedgerReplay:true})));
});
test('preparation archived v5 public API authenticates a complete tiny certificate then v6 constructs resumes and refuses drift',async()=>{
  await tools();
  const f=versionAdapterFixture;assert(f);
  const restoreBudget=setOutputBudget(root);restoreBudget();
  try{
  const archivedPin=assertPin({file:join(CONTINUATION_PREDECESSOR.root,'executor.private.mjs'),
    sha256:'01775574639ee8035369ff322e7a6987962bf20756cfcb2737138320b456061c'});
  const base=freshRoot(join(workspace,'.artifacts/l02-materialized-export-audit-v5-public-tiny-'+randomUUID()));
  const archivedFile=write(join(base,'executor.private.mjs'),fs.readFileSync(archivedPin.file));
  assert.equal(pin(archivedFile).sha256,archivedPin.sha256);
  const old=await import(pathToFileURL(archivedFile).href+'?tiny-v5-public');
  const referenceManifest=f.seal.manifest,inputs=f.seal.inputs,knownFacts=f.knownFacts;
  const plan=old.planContinuation(f.seal.jobs,85,0,inputs,{runtime:f.node,startBatch:10,maxBatches:1});
  const manifest={...referenceManifest,files:[],sources:[],output:base,builderSha256:archivedPin.sha256,
    continuation:old.continuationBinding(),continuationPlanSha256:hash(JSON.stringify(plan)),
    outerNamespaces:{net:'outer',mnt:'outer',pid:'outer'}};
  json(join(base,'build-inputs.private.json'),manifest);
  const ledger=pin(write(join(base,'inputs.private.jsonl'),inputs.map(row=>JSON.stringify(row)+'\n').join('')));
  const basis={referenceRoot:f.seal.spec.root,knownRoot:f.seal.spec.root,referenceSpec:f.seal.spec,
    known:85,knownFacts,verified:f.seal.verified,referencePins:[],facts:knownFacts,
    batches:Array.from({length:10},(_,batch)=>({batch,references:knownFacts.slice(batch*8,batch*8+8),authenticatedPrefixOnly:true})),
    priorOutputs:[],replacements:[],ledger,plan,publicInventorySha256:f.seal.publicInventorySha256};
  old.checkpoint(base,manifest,'continuation-basis',basis,[ledger]);
  const runtime=(m,p)=>validateContinuationRuntime(m,p,{identity:()=>({
    pid:91,startTicks:'910',exe:f.node.file,rssKiB:100,hwmKiB:100,
    namespaces:{net:'inner-net',mnt:'inner-mnt',pid:'inner-pid'}})});
  const records=await runTinyContinuation({base,manifest},{admit:async()=>knownFacts,runtime},old);
  assert(records.every(row=>row.exitCode===0),JSON.stringify(records.map(row=>row.report.failure)));
  const generic=(output,value)=>{
    const owned=pin(json(join(output,'final.private.json'),{allOwnedUnitsProcessesExited:true,
      originalExecution:{closeObserved:true,code:0},primaryFailure:null,resourceViolation:null,originalCleanupFailure:null}));
    const data={allOwnedUnitsProcessesExited:true,cleanup:owned,inputStability:{stable:true},
      phaseHistory:inspectPhaseHistory(output,value),compileAccepted:false,staticProofComplete:false};
    json(join(output,'audit-final.private.json'),data);return data;
  };
  const expected={spec:f.seal.spec,verified:f.seal.verified,knownFacts,
    publicInventorySha256:f.seal.publicInventorySha256,manifest:{node:f.node}};
  const cleanup=generic(base,manifest);
  const finalizer=vm.runInNewContext('('+old.finalizeContinuation.toString()+')',{
    loadManifest:()=>manifest,need:(v,c)=>{if(!v)throw Object.assign(new Error(c),{code:c});},
    equal:(a,b)=>JSON.stringify(a)===JSON.stringify(b),continuationBinding:old.continuationBinding,
    finalize:async()=>cleanup,assertPin,json:file=>JSON.parse(fs.readFileSync(file)),
    continuationRehash:old.continuationRehash,inspectPhaseHistory:old.inspectPhaseHistory,
    continuationExpectedReference:async()=>expected,continuationReconstruct:old.continuationReconstruct,
    continuationBasis:()=>basis,fs,pin,join,LIMITS,receipt:json,Object});
  assert((await finalizer(base)).segmentComplete);
  const oldState=JSON.parse(fs.readFileSync(join(base,'segment-state.private.json')));
  const pins=Object.fromEntries(['executor.private.mjs','build-inputs.private.json','checkpoints/continuation-basis.json',
    'continuation-final.private.json','segment-state.private.json','audit-final.private.json','final.private.json',
    'phase-terminal.private.json','checkpoints/extract-00010.json'].map(name=>[name,pin(join(base,name)).sha256]));
  const spec={root:base,protocolSha256:old.continuationBinding().implementationSha256,
    facts:88,batches:11,nextBatch:11,nextSegment:1,pins};
  const api=continuationAdapterContext(spec,f.seal,knownFacts);api.CONTINUATION_IF94=f.if94Spec;
  await api.loadContinuationPredecessor();
  const compact=(await api.continuationPreparationReference()).expected;
  const admitted=api.continuationPredecessorResume(compact);
  assert.deepEqual(admitted.state.facts,oldState.facts);
  const roleRefusals=[];
  for(const role of ['spec','verified','knownFacts','publicInventorySha256','manifest']){
    const bad=structuredClone(compact);delete bad[role];
    assert.throws(()=>api.continuationPredecessorResume(bad));roleRefusals.push(role);
  }
  const target=join(root,'v5-public-to-v6-current');
  const current=await api.prepareContinuation(target,join(workspace,BASIS.root),{staticContinuation:true,
    continuationSegment:1,continuationPrevious:base,continuationStartBatch:11,continuationMaxBatches:1});
  const runs=await runTinyContinuation({base:target,manifest:current},{admit:async()=>knownFacts,runtime},api);
  assert(runs.every(row=>row.exitCode===0),JSON.stringify(runs.map(row=>row.report.failure)));
  api.finalize=async()=>generic(target,current);
  assert((await api.finalizeContinuation(target)).segmentComplete);
  const checked=api.continuationResume(target,compact);
  assert.equal(checked.state.facts.length,96);assert.equal(checked.state.facts[94].kind,'IF_BLOCK94');
  const file=f.tiny.jobs[0].code.file,bytes=fs.readFileSync(file);
  fs.appendFileSync(file,'\nlate source drift');
  try{assert.throws(()=>api.continuationResume(target,compact),/INPUT_PIN_DRIFT/);}
  finally{fs.writeFileSync(file,bytes);}
  assert.equal(api.continuationResume(target,compact).state.facts.length,96);
  sampleReceipts.push(pin(json(join(root,'preparation-archived-v5-public.private.json'),{
    archivedSource:archivedPin,fixtureExecutor:pin(archivedFile),oldState:admitted.statePin,
    currentState:checked.statePin,oldPublicApiExecutedOnCompleteTinyInput:true,
    roleRefusals,persistentSourceDriftRefused:true,guardedExactImportAndCalls:true,
    v5OwnParentLoadingTestedSeparatelyWithCompleteControlledParentMetadata:true,
    noProductionFullResumeAdmissionOrInputLedgerBodyReplay:true})));
  }finally{restoreBudget();}
});
test('old canonical page ordering source proof rule and cardinality substitutions cannot become authenticated v3 inputs', async () => {
  const reference = await tinyV3References(), envelope = readBatch(reference.current.base, reference.current.verified.jobIndex, 0)[0];
  const assemblyFile = join(reference.view.base, 'checkpoints/page-assemble-pre.json'), original = fs.readFileSync(assemblyFile);
  const controls = [];
  for (const attack of ['duplicate', 'skipped', 'reordered']) {
    const row = JSON.parse(original);
    if (attack === 'duplicate') row.data.catalog.push(row.data.catalog[0]);
    if (attack === 'skipped') row.data.catalog.shift();
    if (attack === 'reordered') row.data.catalog.reverse();
    fs.writeFileSync(assemblyFile, JSON.stringify(row) + '\n');
    const spec = { ...reference.spec, viewPins: { ...reference.spec.viewPins,
      'checkpoints/page-assemble-pre.json': pin(assemblyFile).sha256 } };
    assert.throws(() => authenticateV3StreamBasis(envelope, () => {}, spec), /V3_OLD_ASSEMBLY/);
    controls.push({ attack, refused: true });
  }
  fs.writeFileSync(assemblyFile, original);
  const moduleFile = join(reference.current.base, 'module-facts/00000.json'), moduleBytes = fs.readFileSync(moduleFile);
  const row = JSON.parse(moduleBytes); row.facts.pre.orderedAndComparison.rule.schema = 'foreign';
  row.factsSha256 = hash(JSON.stringify(row.facts)); fs.writeFileSync(moduleFile, JSON.stringify(row) + '\n');
  assert.throws(() => authenticateV3StreamBasis(envelope, () => {}, { ...reference.spec,
    pins: { ...reference.spec.pins, 'module-facts/00000.json': pin(moduleFile).sha256 } }), /ORDERED_AND_PROOF_REQUIRED/);
  fs.writeFileSync(moduleFile, moduleBytes);
  assert.throws(() => reconstructV3Stream([Buffer.alloc(CANONICAL_PAGES.pageBytes + 1)],
    { oldToken: Buffer.from('{}'), newToken: Buffer.from('[]') }, { sha256: '', bytes: 0 }, { sha256: '', bytes: 0 }),
  /V3_INPUT_CHUNK_BOUND/);
  sampleReceipts.push(pin(json(join(root, 'v3-stream-input-refusal-proof.private.json'), controls)));
});
test('work-paged raw bytes reproduce frozen canonical traces with direct sparse cursor restoration and Unicode', async () => {
  const data = await forensicFixture('paged-unicode', 'export const value="\\u{1f600}e\\u0301";');
  const summaries = [];
  for (const side of ['pre', 'post']) {
    const old = captureFixtureAst(data, side), work = canonicalWork();
    const parsed = normalizedForensicAst(t, data.jobs[0], side, data.mapping, data.outputs, providerMaps(prior.external), work);
    const trace = writeStructuralTrace(join(data.base, 'oracle-' + side), side, parsed.ast, old.facts.astHash);
    const expected = completeTraceBytes(trace), limits = { ...CANONICAL_PAGES, pageBytes: 17, work: 1500 };
    let cursor = initialCanonicalCursor(parsed.ast.program), pages = [];
    while (!cursor.finished) {
      const budget = canonicalWork(limits.work), page = emitCanonicalPage(parsed.ast.program, cursor, budget, limits);
      assert(page.bytes <= 17); assert(page.work.used <= 1500);
      if (pages.length) {
        assert(page.work.categories.canonicalTokenVisits < page.end.tokens);
        assert((page.work.categories.cursorFrames ?? 0) <= AST_FORENSIC.depth + 1);
      }
      pages.push(page); cursor = page.end; assert(pages.length <= CANONICAL_PAGES.pages);
    }
    assert(pages.length > 10); assert.deepEqual(Buffer.concat(pages.map(row => row.fragment)), expected);
    assert.equal(hash(expected), old.facts.astHash);
    const chosen = pages.find(row => row.bytes > 1 && row.start.bytes > 0);
    const replay = emitCanonicalPage(parsed.ast.program, chosen.start, canonicalWork(limits.work), limits, 1);
    assert.deepEqual(replay.fragment, chosen.fragment); assert.deepEqual(replay.end, chosen.end);
    assert(replay.event); assert(replay.event.tokenStart <= chosen.start.bytes + 1);
    summaries.push({ side, parseCount: parsed.parseCount, normalization: work.categories,
      pages: pages.map(({ fragment, ...row }) => ({ ...row, fragmentSha256: hash(fragment) })),
      expectedSha256: hash(expected), bytes: expected.length });
  }
  const identities = await fixture('paged-identities', {
    'entry.js': 'import {live} from "./leaf.js"; export {live}; export * as ns from "./leaf.js"; export default live; export const copied=live;',
    'leaf.js': 'export let live=1; export function update(){live++;}',
  });
  for (const job of identities.jobs) for (const side of ['pre', 'post']) {
    const parsed = normalizedForensicAst(t, job, side, identities.mapping, identities.outputs, providerMaps(prior.external), canonicalWork());
    const facts = extractSide(t, job, side, identities.mapping, identities.outputs, providerMaps(prior.external));
    writeStructuralTrace(join(identities.base, hash(job.id).slice(0, 8)), side, parsed.ast, facts.astHash);
  }
  for (const [index, code] of [
    'export const value=1+2;',
    '"use strict";export const value=/a/g;',
    'let x=1;export default x;export const copied=x;',
    'let x=1;export{x as default};export const value=(a(),b());',
    'const other=1;export {other as value};',
  ].entries()) {
    const control = await forensicFixture('paged-semantic-' + index, code);
    for (const side of ['pre', 'post']) {
      const node = normalizedForensicAst(t, control.jobs[0], side, control.mapping, control.outputs,
        providerMaps(prior.external), canonicalWork());
      const facts = captureFixtureAst(control, side).facts;
      const trace = writeStructuralTrace(control.base, side, node.ast, facts.astHash);
      let cursor = initialCanonicalCursor(node.ast.program); const chunks = [];
      while (!cursor.finished) {
        const page = emitCanonicalPage(node.ast.program, cursor, canonicalWork(), { ...CANONICAL_PAGES, pageBytes: 128 });
        chunks.push(page.fragment); cursor = page.end; assert(chunks.length <= CANONICAL_PAGES.pages);
      }
      assert.deepEqual(Buffer.concat(chunks), completeTraceBytes(trace));
    }
  }
  sampleReceipts.push(pin(json(join(data.base, 'paged-byte-proof.private.json'), summaries)));
});
test('paged cursors, final digest, incomplete streams and byte/work accounting reject substitutions without large files', async () => {
  const data = await forensicFixture('paged-refusals', 'export const value=1;', 'export const value=2;');
  const parsed = normalizedForensicAst(t, data.jobs[0], 'pre', data.mapping, data.outputs, providerMaps(prior.external), canonicalWork());
  const start = initialCanonicalCursor(parsed.ast.program);
  const shape = structuredClone(start); shape.stack[0].shape = 'wrong';
  assert.throws(() => emitCanonicalPage(parsed.ast.program, shape), /CANONICAL_CURSOR_SHAPE/);
  const path = structuredClone(start); path.stack[0].path = ['foreign'];
  assert.throws(() => emitCanonicalPage(parsed.ast.program, path), /CANONICAL_ROOT_START/);
  const badPosition = structuredClone(start); badPosition.stack[0].index = 42;
  assert.throws(() => emitCanonicalPage(parsed.ast.program, badPosition), /CANONICAL_CURSOR_POSITION/);
  assert.throws(() => emitCanonicalPage(parsed.ast.program, start, canonicalWork(1)), /CANONICAL_WORK_BOUND/);
  const limited = { ...CANONICAL_PAGES, pageBytes: 64, work: 1200 }, catalogs = {}, expected = {};
  for (const side of ['pre', 'post']) {
    const node = normalizedForensicAst(t, data.jobs[0], side, data.mapping, data.outputs, providerMaps(prior.external), canonicalWork());
    const facts = captureFixtureAst(data, side).facts; expected[side] = facts.astHash;
    let cursor = initialCanonicalCursor(node.ast.program); const pages = [];
    while (!cursor.finished) {
      const page = emitCanonicalPage(node.ast.program, cursor, canonicalWork(limited.work), limited);
      const file = write(join(data.base, side, String(pages.length) + '.bin'), page.fragment);
      pages.push({ data: { start: page.start, end: page.end, encoding: 'raw-v1', chunk: pin(file) }, pin: pin(file) }); cursor = page.end;
    }
    catalogs[side] = { pages, cursor };
  }
  const assembled = assembleCanonicalPages(catalogs, expected);
  assert.equal(assembled.completeCanonicalCoverage, true); assert(assembled.first.offset > 0);
  assert.throws(() => assembleCanonicalPages(catalogs, { ...expected, post: '0'.repeat(64) }), /CANONICAL_FINAL_DIGEST/);
  assert.throws(() => assembleCanonicalPages({ ...catalogs, pre: { ...catalogs.pre, pages: catalogs.pre.pages.slice(1) } },
    expected), /CANONICAL_FINAL_DIGEST/);
  assert.throws(() => assembleCanonicalPages({ ...catalogs, pre: { ...catalogs.pre,
    pages: [catalogs.pre.pages[0], ...catalogs.pre.pages] } }, expected), /CANONICAL_FINAL_DIGEST/);
  const exact = CANONICAL_PAGES.sideBytes - 2 * AST_FORENSIC.recordBytes - 100 - 200;
  assert.equal(canonicalRetainedBytes(exact, 100, 200, 0), CANONICAL_PAGES.sideBytes);
  assert.throws(() => canonicalRetainedBytes(exact + 1, 100, 200, 0), /CANONICAL_SIDE_BYTE_BOUND/);
  sampleReceipts.push(pin(json(join(data.base, 'refusals.private.json'), { assembled, exact,
    caps: CANONICAL_PAGES, finalDigestExpected: expected })));
});
test('compact refinement agrees with complete token traces for real tiny rewrites and semantic distinctions', async () => {
  const observations = [];
  for (const [index, [beforeCode, afterCode]] of [
    ['export const value=1;', 'export const value=2;'],
    ['export const value=1+2;', 'export const value=1-2;'],
    ['"use strict";export const value=1;', '"use different";export const value=1;'],
    ['export const value=/a/g;', 'export const value=/b/g;'],
    ['let x=1;export{x as value};', 'let x=1;export const value=x;'],
    ['let x=1;export default x;', 'let x=1;export{x as default};'],
    ['export const value=(a(),b());', 'export const value=(b(),a());'],
    ['export const value=[1,2];', 'export const value=[2,1];'],
    ['export const value=[1,2];', 'export const value=[1,2,3];'],
    ['export const value=({x:1});', 'export const value=({x:1,y:2});'],
    ['export const value=a.x;', 'export const value=a?.x;'],
    [`export const value=[${Array.from({ length: 80 }, (_, i) => i).join(',')}];`,
      `export const value=[${Array.from({ length: 80 }, (_, i) => i === 67 ? 900 : i).join(',')}];`],
  ].entries()) {
    const data = await forensicFixture('refinement-control-' + index, beforeCode, afterCode);
    const pre = captureFixtureAst(data, 'pre'), post = captureFixtureAst(data, 'post');
    const preTrace = writeStructuralTrace(data.base, 'pre', pre.ast, pre.facts.astHash);
    const postTrace = writeStructuralTrace(data.base, 'post', post.ast, post.facts.astHash);
    const full = compareStructuralTraces(preTrace, postTrace);
    assert(full.differences.length > 0);
    let selector = { path: [], range: null }, expected = { pre: pre.facts.astHash, post: post.facts.astHash }, wholeWork = null;
    const history = [];
    for (let round = 0; round < AST_REFINEMENT.rounds; round++) {
      const before = structuralSnapshot(pre.ast, selector, expected.pre, wholeWork?.pre ?? null);
      const after = structuralSnapshot(post.ast, selector, expected.post, wholeWork?.post ?? null);
      const choice = chooseStructuralRefinement(before, after);
      history.push({ selector, before, after, choice });
      if (!choice.next) { assert(choice.difference); break; }
      selector = { path: choice.next.path, range: choice.next.range }; expected = choice.next.expected;
      wholeWork = choice.next.wholeWork;
    }
    const proof = history.at(-1).choice;
    assert(proof.difference); assert.equal(proof.completeDifferenceSet, false);
    observations.push({ case: index, full, history, proof });
  }
  const first = observations[0].proof.difference;
  assert.deepEqual(first.path, ['body', 0, 'declaration', 'declarations', 0, 'init', 'value']);
  assert.equal(first.before, '1'); assert.equal(first.after, '2'); assert.equal(first.preNodeKind, 'NumericLiteral');
  sampleReceipts.push(pin(json(join(root, 'refinement-token-equivalence.private.json'), observations)));
});
test('compact descriptors refuse missing coverage, substituted subtree, path, range and unchanged resource bounds', async () => {
  const data = await forensicFixture('refinement-refusals', 'export const value=[1,2];', 'export const value=[1,3];');
  const pre = captureFixtureAst(data, 'pre'), post = captureFixtureAst(data, 'post'), selector = { path: [], range: null };
  const a = structuralSnapshot(pre.ast, selector, pre.facts.astHash), b = structuralSnapshot(post.ast, selector, post.facts.astHash);
  const missing = structuredClone(a); missing.children.pop();
  assert.throws(() => chooseStructuralRefinement(missing, b), /AST_REFINEMENT_KEY_COVERAGE/);
  const duplicate = structuredClone(a); duplicate.children.push(duplicate.children[0]);
  assert.throws(() => chooseStructuralRefinement(duplicate, b), /AST_REFINEMENT_KEY_COVERAGE/);
  assert.throws(() => structuralSnapshot(pre.ast, { path: ['foreign'], range: null }, 'bad'), /AST_REFINEMENT_PATH/);
  assert.throws(() => structuralSnapshot(pre.ast, { path: [], range: [0, 1] }, 'bad'), /AST_REFINEMENT_RANGE/);
  assert.throws(() => structuralSnapshot(pre.ast, selector, '0'.repeat(64)), /AST_REFINEMENT_SUBTREE_HASH/);
  assert.throws(() => structuralSnapshot(pre.ast, selector, pre.facts.astHash, AST_FORENSIC.records + 1),
    /AST_REFINEMENT_WORK_BOUND/);
  assert.throws(() => chooseStructuralRefinement(a, { ...b, selector: { path: ['body'], range: null } }),
    /AST_REFINEMENT_SELECTOR_DIFFERENCE/);
  const exact = AST_FORENSIC.traceBytes - 2 * AST_FORENSIC.recordBytes - 100 - 200;
  assert.equal(refinementRetainedBytes(exact, 100, 200), AST_FORENSIC.traceBytes);
  assert.throws(() => refinementRetainedBytes(exact + 1, 100, 200), /AST_REFINEMENT_RETAINED_BOUND/);
  sampleReceipts.push(pin(json(join(root, 'refinement-refusals.private.json'), { a, b, exact,
    originalLimits: { trace: AST_FORENSIC.traceBytes, work: AST_FORENSIC.records, rounds: AST_REFINEMENT.rounds } })));
});
test('forensic trace replays exact unchanged canonical hashes and retains real field/value differences', async () => {
  const data = await forensicFixture('ast-forensic-values', 'export const value = 1;', 'export const value = 2;');
  const pre = traceFixture(data.base, 'pre', data.jobs[0], data);
  const post = traceFixture(data.base, 'post', data.jobs[0], data);
  const result = compareStructuralTraces(pre.trace, post.trace);
  assert.equal(result.complete, true); assert.equal(result.differences.length, 1);
  const difference = result.differences[0];
  assert.deepEqual(difference.path, ['body', 0, 'declaration', 'declarations', 0, 'init', 'value']);
  assert.equal(difference.before.token, '1'); assert.equal(difference.after.token, '2');
  assert.equal(difference.before.nodeKind, 'NumericLiteral');
  assert.equal(result.staticProofComplete, false); assert.equal(result.compileAccepted, false);
  assert.throws(() => compareStructuralTraces({ ...pre.trace, canonicalSha256: '0'.repeat(64) }, post.trace),
    /AST_TRACE_REPLAY_HASH/);
  const page = pre.trace.pages[0], original = fs.readFileSync(page.file, 'utf8');
  const substitute = write(join(data.base, 'substituted', '00000.jsonl'), original.replace('NumericLiteral', 'StringLiteral'));
  assert.throws(() => compareStructuralTraces({ ...pre.trace, pages: [{ ...page, file: substitute }] }, post.trace),
    /INPUT_(?:HASH|PIN)_DRIFT|INPUT_HASH|INPUT_SUBSTITUTION/);
  json(join(data.base, 'trace-proof.private.json'), { pre, post, result });
});
test('actual frozen rewrite trace corpus preserves formatting controls and detects syntax/semantic controls', async () => {
  const corpus = [
    'export const value=1;;',
    'const a=1; export const value={a,method(){return a},get x(){return a}};',
    '"use strict"; export const value=/a+/gi;',
    'export const value = (function(){return "e\\u0301";})();',
    'export const value=(x=>x+1)(1);',
    'export const value=0x10+1e-7;',
    'export const value=(true?1:2);',
    'export const value=new (class {m(){return 1}})();',
  ];
  const observations = [];
  for (const [index, code] of corpus.entries()) {
    const data = await forensicFixture('ast-corpus-' + index, code);
    const pre = traceFixture(data.base, 'pre', data.jobs[0], data), post = traceFixture(data.base, 'post', data.jobs[0], data);
    observations.push({ code, result: compareStructuralTraces(pre.trace, post.trace),
      generated: fs.readFileSync(data.jobs[0].after.output.file, 'utf8') });
  }
  for (const [index, [preCode, postCode]] of [
    ['export const value=1+2;', 'export const value=1-2;'],
    ['"use strict";export const value=1;', '"use different";export const value=1;'],
    ['export const value=/a/g;', 'export const value=/b/g;'],
    ['const x=1; export const value=x;', 'const y=1; export const value=y;'],
    ['export const value=(a(),b());', 'export const value=(b(),a());'],
  ].entries()) {
    const data = await forensicFixture('ast-negative-' + index, preCode, postCode);
    const pre = traceFixture(data.base, 'pre', data.jobs[0], data), post = traceFixture(data.base, 'post', data.jobs[0], data);
    const result = compareStructuralTraces(pre.trace, post.trace);
    assert(result.differences.length > 0);
    observations.push({ negativeControl: true, result });
  }
  const bounded = { ...AST_FORENSIC, traceBytes: 24 };
  const ast = t.babel.parseSync('export const value=1;', { configFile: false, babelrc: false });
  assert.throws(() => writeStructuralTrace(join(root, 'trace-bound'), 'pre', ast, 'unused', bounded),
    /AST_TRACE_BYTE_BOUND/);
  assert.equal(fs.existsSync(join(root, 'trace-bound/ast-traces/pre/00000.jsonl')), false);
  json(join(root, 'ast-corpus-proof.private.json'), observations);
});
test('forensic stages authenticate original failed evidence and reproduce both hashes without accepting the pair', async () => {
  const data = await forensicFixture('ast-stage-input', 'export const value=1;', 'export const value=2;');
  const program = pin(join(workspace, 'scripts/audit-vue3-materialized-exports.mjs'));
  const old = phaseFixture('ast-old-diagnostic', data, program.sha256);
  write(join(old.base, 'executor.private.mjs'), fs.readFileSync(program.file));
  const job = readBatch(old.base, old.verified.jobIndex, 0)[0];
  const facts = pairFacts(t, job.data, data.mapping, data.outputs, providerMaps(prior.external), data.known);
  assert.equal(facts.accepted, false); assert.equal(facts.post.findings[0].code, 'NON_SPECIFIER_AST_DIFFERENCE');
  checkpoint(old.base, old.manifest, 'large-00000-pair', { context: {
    jobSha256: job.sha256, verified: pin(join(old.base, 'checkpoints/verified.json')).sha256,
    semantic: semanticRevision() }, payload: facts }, [old.verified.jobIndex.shards[0]]);
  let previous = null;
  for (const [sequence, phase] of ['verify', 'large-00000-pair'].entries()) {
    previous = recordPhaseAttempt(old.base, old.manifest, phase, { sequence, previous },
      { ok: sequence === 0, exitCode: sequence === 0 ? 0 : 1 },
      sequence === 0 ? 'large-00000-pair' : null);
  }
  const history = inspectPhaseHistory(old.base, old.manifest);
  json(join(old.base, 'audit-final.private.json'), { allOwnedUnitsProcessesExited: true,
    staticProofComplete: false, phaseHistory: history });
  const files = ['executor.private.mjs', 'build-inputs.private.json', 'checkpoints/verified.json',
    'checkpoints/large-00000-pair.json', 'audit-final.private.json', 'phase-terminal.private.json'];
  const spec = { ...AST_FORENSIC, root: old.base, index: 0,
    pins: Object.fromEntries(files.map(file => [file, pin(join(old.base, file)).sha256])) };
  const current = phaseFixture('ast-new-diagnostic', data);
  const authenticated = authenticateForensicBasis(job, () => {}, spec);
  checkpoint(current.base, current.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  const reports = ['pre', 'post', 'compare'].map(side =>
    runAstForensicStage(current.base, current.manifest, current.verified, 0, side, side === 'compare' ? null : t,
      () => {}, spec));
  assert.equal(reports[0].next, 'ast-00000-post');
  assert.equal(reports[1].next, 'ast-00000-compare'); assert.equal(reports[2].next, null);
  assert.equal(reports[0].payload.parses, 1); assert.equal(reports[1].payload.parses, 1);
  assert.equal(reports[2].payload.differences.length, 1);
  assert.equal(reports[2].payload.staticProofComplete, false);
  const wrong = { ...spec, pins: { ...spec.pins, 'audit-final.private.json': '0'.repeat(64) } };
  const refused = phaseFixture('ast-substituted-evidence', data);
  checkpoint(refused.base, refused.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  assert.throws(() => runAstForensicStage(refused.base, refused.manifest, refused.verified, 0, 'pre', t,
    () => {}, wrong), /AST_FORENSIC_ORIGINAL_BASIS/);
  assert.equal(fs.existsSync(join(refused.base, 'ast-traces')), false);
  assert.throws(() => runAstForensicStage(refused.base, refused.manifest, refused.verified, 0, 'post', t,
    () => {}, spec), /ENOENT/);
  const dispatched = phaseFixture('ast-dispatched', data, 'fixture', { astForensic: true, diagnosticIndex: 84 });
  checkpoint(dispatched.base, dispatched.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  let previousPhase = recordPhaseAttempt(dispatched.base, dispatched.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'ast-00084-pre');
  for (const [offset, side] of ['pre', 'post', 'compare'].entries()) {
    const result = await executeAuditAttempt(dispatched.base, dispatched.manifest, 'ast-00084-' + side,
      { sequence: offset + 1, previous: previousPhase }, dispatched.verified, side === 'compare' ? null : t, {
        forensicStage(output, manifest, verified, requestedIndex, stageSide, tools, observe) {
          assert.equal(requestedIndex, 84);
          const result = runAstForensicStage(output, manifest, verified, 0, stageSide, tools, observe, spec);
          return { ...result, next: result.next?.replace('00000', '00084') ?? null };
        },
      });
    assert.equal(result.exitCode, 0); previousPhase = result.receipt;
    assert.equal(result.next, side === 'compare' ? null : 'ast-00084-' + (side === 'pre' ? 'post' : 'compare'));
  }
  const compile = JSON.parse(fs.readFileSync(join(dispatched.base, 'compile-result.private.json')));
  assert.equal(compile.status, 'STATIC_EXPORT_AST_FORENSIC_ONLY');
  assert.equal(compile.staticProofComplete, false); assert.equal(compile.compileAccepted, false);
  assert.equal(inspectPhaseHistory(dispatched.base, dispatched.manifest).diagnostic, true);
  const refined = phaseFixture('ast-refinement-dispatched', data, 'fixture', { astRefinement: true, diagnosticIndex: 84 });
  checkpoint(refined.base, refined.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  let phase = 'refine-00-pre', sequence = 1, terminal = null;
  let priorPhase = recordPhaseAttempt(refined.base, refined.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, phase);
  const phases = [];
  while (phase) {
    const round = Number(phase.slice(7, 9)), stageSide = phase.slice(10);
    const result = await executeAuditAttempt(refined.base, refined.manifest, phase,
      { sequence: sequence++, previous: priorPhase }, refined.verified, stageSide === 'compare' ? null : t, {
        refinementStage(output, manifest, verified, requestedRound, requestedSide, tools, observe) {
          return runStructuralRefinement(output, manifest, verified, requestedRound, requestedSide, tools, observe, spec);
        },
      });
    assert.equal(result.exitCode, 0, result.report.failure?.message); phases.push(result.receipt);
    terminal = JSON.parse(fs.readFileSync(result.report.result.file)); priorPhase = result.receipt; phase = result.next;
    assert(sequence <= 3 * AST_REFINEMENT.rounds + 1);
  }
  assert.equal(terminal.data.choice.difference.before, '1');
  assert.equal(terminal.data.choice.difference.after, '2');
  assert.equal(JSON.parse(fs.readFileSync(join(refined.base, 'compile-result.private.json'))).compileAccepted, false);
  assert.equal(inspectPhaseHistory(refined.base, refined.manifest).successfulTerminal, true);
  assert.throws(() => runStructuralRefinement(refined.base, refined.manifest, refined.verified, 0, 'pre',
    t, () => {}, spec), /DUPLICATE_AST_REFINEMENT/);
  assert.throws(() => runStructuralRefinement(refined.base, refined.manifest, refined.verified,
    AST_REFINEMENT.rounds, 'pre', t, () => {}, spec), /AST_REFINEMENT_COUNT_BOUND/);
  const skipped = phaseFixture('ast-refinement-skipped-round', data, 'fixture', { astRefinement: true, diagnosticIndex: 84 });
  checkpoint(skipped.base, skipped.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  assert.throws(() => runStructuralRefinement(skipped.base, skipped.manifest, skipped.verified, 1, 'pre',
    t, () => {}, spec), /ENOENT/);
  assert.equal(fs.existsSync(join(skipped.base, 'checkpoints/refine-01-pre.json')), false);
  const ancestorFile = join(refined.base, 'checkpoints/refine-00-pre.json');
  const ancestorBytes = fs.readFileSync(ancestorFile);
  write(join(refined.base, 'preserved-original-root.private.json'), ancestorBytes);
  const changed = JSON.parse(ancestorBytes); changed.data.snapshot.children[0].sha256 = '0'.repeat(64);
  fs.writeFileSync(ancestorFile, JSON.stringify(changed) + '\n');
  const nextRound = terminal.data.round + 1;
  assert.throws(() => runStructuralRefinement(refined.base, refined.manifest, refined.verified, nextRound, 'pre',
    t, () => {}, spec), /AST_REFINEMENT_PHASE_RESULT|INPUT_/);
  assert.equal(fs.existsSync(join(refined.base, 'checkpoints', `refine-${String(nextRound).padStart(2, '0')}-pre.json`)), false);
  const failedRefine = phaseFixture('ast-refinement-failed-stage', data, 'fixture', { astRefinement: true, diagnosticIndex: 84 });
  const verifyPhase = recordPhaseAttempt(failedRefine.base, failedRefine.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'refine-00-pre');
  const failure = await executeAuditAttempt(failedRefine.base, failedRefine.manifest, 'refine-00-pre',
    { sequence: 1, previous: verifyPhase }, failedRefine.verified, t, {
      refinementStage() { const error = new Error('bounded fixture refusal'); error.code = 'AST_REFINEMENT_WORK_BOUND'; throw error; },
    });
  assert.equal(failure.exitCode, 1); assert.equal(failure.next, null);
  assert.equal(inspectPhaseHistory(failedRefine.base, failedRefine.manifest).reason, 'FAILED_TERMINAL');
  const paged = phaseFixture('ast-paged-dispatched', data, 'fixture', { astPaged: true, diagnosticIndex: 84 });
  checkpoint(paged.base, paged.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  let pagePhase = 'page-pre-00', pageSequence = 1;
  let previousPagePhase = recordPhaseAttempt(paged.base, paged.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, pagePhase);
  const pageReports = [], pageData = [];
  while (pagePhase) {
    const current = await executeAuditAttempt(paged.base, paged.manifest, pagePhase,
      { sequence: pageSequence++, previous: previousPagePhase }, paged.verified,
      ['page-assemble-pre', 'page-assemble-post', 'page-compare', 'page-proof'].includes(pagePhase) ? null : t, {
        pagedStage(output, manifest, verified, actualPhase, tools, observe, actualSequence) {
          return runPagedCanonicalStage(output, manifest, verified, actualPhase, tools, observe, actualSequence,
            spec, { ...CANONICAL_PAGES, pageBytes: 96 });
        },
      });
    assert.equal(current.exitCode, 0, current.report.failure?.message);
    pageReports.push(current.receipt); pageData.push(JSON.parse(fs.readFileSync(current.report.result.file)).data);
    previousPagePhase = current.receipt; pagePhase = current.next;
    assert(pageSequence <= CANONICAL_PAGES.pages + 7);
  }
  const field = pageData.at(-1).proof;
  assert.equal(field.before.token, '1'); assert.equal(field.after.token, '2');
  assert.equal(field.before.nodeKind, 'NumericLiteral');
  assert.deepEqual(field.before.path, ['body', 0, 'declaration', 'declarations', 0, 'init', 'value']);
  assert.equal(field.actualWholeHashes.pre.sha256, facts.pre.astHash);
  assert.equal(field.actualWholeHashes.post.sha256, facts.post.astHash);
  assert.equal(field.completeCanonicalCoverage, true); assert.equal(field.completeDifferenceSet, false);
  assert.equal(inspectPhaseHistory(paged.base, paged.manifest).successfulTerminal, true);
  assert.equal(JSON.parse(fs.readFileSync(join(paged.base, 'compile-result.private.json'))).staticProofComplete, false);
  const noPrefix = pageData.filter(row => row.side === 'pre' && row.index !== undefined);
  assert(noPrefix.length > 2);
  assert(noPrefix.at(-1).work.categories.canonicalTokenVisits < noPrefix.at(-1).end.tokens);
  const skippedPage = phaseFixture('ast-paged-skipped', data, 'fixture', { astPaged: true, diagnosticIndex: 84 });
  checkpoint(skippedPage.base, skippedPage.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  assert.throws(() => runPagedCanonicalStage(skippedPage.base, skippedPage.manifest, skippedPage.verified,
    'page-pre-01', t, () => {}, 2, spec), /ENOENT/);
  assert.equal(fs.existsSync(join(skippedPage.base, 'canonical')), false);
  assert.throws(() => runPagedCanonicalStage(paged.base, paged.manifest, paged.verified,
    'page-pre-00', t, () => {}, 1, spec), /DUPLICATE_CANONICAL_STAGE/);
  const boundPage = phaseFixture('ast-paged-bound', data, 'fixture', { astPaged: true, diagnosticIndex: 84 });
  checkpoint(boundPage.base, boundPage.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  let boundNext = 'page-pre-00', boundSequence = 1;
  let boundPrevious = recordPhaseAttempt(boundPage.base, boundPage.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, boundNext);
  let boundResult;
  while (boundNext) {
    boundResult = await executeAuditAttempt(boundPage.base, boundPage.manifest, boundNext,
      { sequence: boundSequence++, previous: boundPrevious }, boundPage.verified, t, {
        pagedStage(output, manifest, verified, actualPhase, tools, observe, actualSequence) {
          return runPagedCanonicalStage(output, manifest, verified, actualPhase, tools, observe, actualSequence,
            spec, { ...CANONICAL_PAGES, pageBytes: 16, pages: 2 });
        },
      });
    boundPrevious = boundResult.receipt; boundNext = boundResult.next;
  }
  assert.equal(boundResult.exitCode, 1); assert.equal(boundResult.report.failure.code, 'CANONICAL_PAGE_COUNT_BOUND');
  assert.equal(inspectPhaseHistory(boundPage.base, boundPage.manifest).reason, 'FAILED_TERMINAL');
  const refusalControls = [];
  const firstCompressed = noPrefix[0].chunk.file, compressedBytes = fs.readFileSync(firstCompressed);
  const badCompressed = Buffer.from(compressedBytes); badCompressed[0] ^= 1;
  const badCompressedCopy = write(join(paged.base, 'substituted-fragment.private.deflate'), badCompressed);
  fs.writeFileSync(firstCompressed, badCompressed);
  try {
    assert.throws(() => runPagedCanonicalStage(paged.base, paged.manifest, paged.verified,
      'page-pre-' + String(noPrefix.length).padStart(2, '0'), t, () => {}, noPrefix.length + 1, spec), /INPUT_/);
    refusalControls.push({ kind: 'compressed-fragment-substitution', copy: pin(badCompressedCopy) });
  } finally { fs.writeFileSync(firstCompressed, compressedBytes); }
  const missingCopy = join(paged.base, 'temporarily-missing-fragment.private.deflate');
  fs.renameSync(firstCompressed, missingCopy);
  try {
    assert.throws(() => runPagedCanonicalStage(paged.base, paged.manifest, paged.verified,
      'page-pre-' + String(noPrefix.length).padStart(2, '0'), t, () => {}, noPrefix.length + 1, spec), /ENOENT/);
    refusalControls.push({ kind: 'missing-fragment', expected: noPrefix[0].chunk });
  } finally { fs.renameSync(missingCopy, firstCompressed); }
  const sourceFile = data.jobs[0].code.file, sourceBytes = fs.readFileSync(sourceFile);
  const substitutedSource = Buffer.from(sourceBytes.toString('utf8') + '\nexport const changed=99;');
  const badSourceCopy = write(join(skippedPage.base, 'substituted-source.private.js'), substitutedSource);
  fs.writeFileSync(sourceFile, substitutedSource);
  try {
    assert.throws(() => runPagedCanonicalStage(skippedPage.base, skippedPage.manifest, skippedPage.verified,
      'page-pre-00', t, () => {}, 1, spec), /INPUT_/);
    refusalControls.push({ kind: 'source-substitution-before-output', copy: pin(badSourceCopy) });
    assert.equal(fs.existsSync(join(skippedPage.base, 'canonical')), false);
  } finally { fs.writeFileSync(sourceFile, sourceBytes); }
  const foreign = phaseFixture('ast-paged-foreign', data, 'fixture', { astPaged: true, diagnosticIndex: 84 });
  checkpoint(foreign.base, foreign.manifest, 'ast-forensic-basis', authenticated, authenticated.inputs, LIMITS.facts);
  write(join(foreign.base, 'checkpoints/page-pre-00.json'),
    fs.readFileSync(join(paged.base, 'checkpoints/page-pre-00.json')));
  assert.throws(() => runPagedCanonicalStage(foreign.base, foreign.manifest, foreign.verified,
    'page-pre-01', t, () => {}, 2, spec), /CANONICAL_CHECKPOINT_BASIS/);
  refusalControls.push({ kind: 'foreign-page-before-output' });
  const timed = phaseFixture('ast-paged-deadline', data, 'fixture', { astPaged: true, diagnosticIndex: 84 });
  const timedPrevious = recordPhaseAttempt(timed.base, timed.manifest, 'verify',
    { sequence: 0, previous: null }, { ok: true, exitCode: 0 }, 'page-pre-00');
  let timedCalls = 0;
  const timedResult = await executeAuditAttempt(timed.base, timed.manifest, 'page-pre-00',
    { sequence: 1, previous: timedPrevious }, timed.verified, t, {
      deadline: 0, pagedStage() { timedCalls++; throw new Error('unreachable'); },
    });
  assert.equal(timedCalls, 0); assert.equal(timedResult.exitCode, 1);
  assert.equal(timedResult.report.failure.code, 'AUDIT_DEADLINE'); assert.equal(timedResult.next, null);
  const originalCursorFile = join(paged.base, 'checkpoints/page-pre-00.json');
  const originalCursor = fs.readFileSync(originalCursorFile);
  write(join(paged.base, 'preserved-first-page.private.json'), originalCursor);
  const cursorSubstitution = JSON.parse(originalCursor); cursorSubstitution.data.end.bytes++;
  fs.writeFileSync(originalCursorFile, JSON.stringify(cursorSubstitution) + '\n');
  assert.throws(() => runPagedCanonicalStage(paged.base, paged.manifest, paged.verified,
    'page-pre-' + String(noPrefix.length).padStart(2, '0'), t, () => {}, noPrefix.length + 1, spec),
  /CANONICAL_PHASE_RESULT/);
  sampleReceipts.push(pin(json(join(paged.base, 'pipeline-proof.private.json'), { pageReports, pageData,
    originalCursorControl: pin(join(paged.base, 'preserved-first-page.private.json')),
    refusalControls, boundResult, timedResult })));
  sampleReceipts.push(pin(json(join(refined.base, 'pipeline-proof.private.json'), { phases, terminal,
    immutableAncestorControl: pin(join(refined.base, 'preserved-original-root.private.json')), failure })));
  json(join(current.base, 'stage-proof.private.json'), { reports, originalFailureRetained: facts.post.findings });
});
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
  for (const [key, value] of Object.entries(originalFileHooks)) assert.equal(fs[key], value);
  for (const [key, value] of Object.entries(originalChildHooks)) assert.equal(childProcess[key], value);
  if (!h) return;
  const image = h.support.parseStatus(fs.readFileSync('/proc/self/status', 'utf8'), fs.readFileSync('/proc/self/stat', 'utf8'),
    fs.readlinkSync('/proc/self/exe'), fs.readFileSync('/proc/self/cmdline', 'utf8'), process.pid);
  assert.ok(image.rssKiB <= LIMITS.mainKiB && image.hwmKiB <= LIMITS.mainKiB);
  const final = { image, initialChildren: '', finalChildren: '', resolverAndGlobalsRestored: true,
    filesystemAndChildHooksRestored: true,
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
