import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  inspectCurrentL03DtoHttpGate, inspectL03PublicEvidence, inspectL03HistoricalReceipts, l03HttpGateReceipts,
} from '../l03-current-dto-http-gate.mjs';
import {
  inspectL03RuntimeInputs, l03RuntimeInputPaths, validateL03ScoreResponse, validateL03NestedResponse,
} from '../prepare-l03-dto-runtime-candidate.mjs';
import {
  fillSearchCondsDispatchTarget, originalGeneratedFillSearchCondsSource,
} from '../repair-generated-fill-search-conds-dispatch.mjs';
import { customerScoreDispatchTarget } from '../repair-generated-customer-score-dispatch.mjs';
import { providerSourceFixes } from '../prepare-plm-source-fixes-provider.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const inputs = () => new Map(l03RuntimeInputPaths.map(relative => [relative, fs.readFileSync(path.join(workspace, relative))]));
const publicPaths = ['l03-dto-runtime-20261129.json', 'aibiz-multiagent-progress-20261129-r4.json',
  'aibiz-multiagent-progress-20261129-r8.json'].map(name => `scripts/records/${name}`);
const summaries = () => publicPaths.map(relative => JSON.parse(fs.readFileSync(path.join(workspace, relative))));

// Synthetic metadata exercises refusal rules only; it is never a native or HTTP receipt.
function metadataFixture(value) {
  const [nativeSummary, packageSummary] = summaries();
  const flags = { HTTPExecuted: false, databaseExecuted: false, sharedRuntimeModified: false,
    deployed: false, businessAcceptance: false, fieldDeclarationsClosed: false };
  return {
    native: { ...flags, contract: 'l03-dto-runtime-source-bound-candidate-v1',
      status: 'PREPARED-NATIVE-DTO-AND-RESPONSE-VERIFIED-NOT-HTTP', inputBytesStable: true,
      nativeSourceCandidateVerified: true, contractInspection: inspectL03RuntimeInputs(value),
      inputs: [...value].map(([source, bytes]) => ({ source, sha256: hash(bytes) })),
      responseSink: { HTTPExecuted: false, servletSinkOnly: true, nullReturnBytes: 0, emptyOpenDtoJSON: '{}',
        score: { bytes: 86, explicitNullPreserved: true }, nested: { typedItems: 2, unicodeAndNullPreserved: true } } },
    packaged: { ...flags, contract: 'plm-five-source-fixes-provider-candidate-v1',
      status: 'PREPARED-AND-PACKAGED-LOAD-VERIFIED-NOT-DEPLOYED', startupAccepted: false,
      sources: structuredClone(providerSourceFixes), compiled: providerSourceFixes.map(row => ({
        archive: row.archive, entry: row.entry, beforeSha256: '0'.repeat(64), afterSha256: '1'.repeat(64),
      })), archiveReplayByteIdentical: true, nativeLoad: { packagedOriginsAndBytes: true },
      candidate: packageSummary.candidate },
    packagedNative: { ...flags, contract: 'plm-packaged-five-fixes-native-behavior-v1',
      status: 'PASS-PACKAGED-FIVE-FIXES-NATIVE-BEHAVIOR-NOT-HTTP', inputBytesStable: true },
    transaction: { deployed: false, status: 'PREPARED-SIXTH-FIX-AND-NATIVE-GUARD-REHEARSAL-VERIFIED-NOT-DEPLOYED',
      base: { reportSha256: packageSummary.candidate.reportSha256, providerSha256: packageSummary.candidate.sha256 } },
    httpFailure: { contract: 'current-owned-open-dto-failure-and-reconciliation-summary-v1',
      status: 'FAILED-REAL-HTTP-BOUNDARIES-SOURCE-REPAIR-NOT-PUBLISHED',
      httpEvidence: { status: 'FAILED', originalReceiptRewritten: false },
      realHttpFindings: [
        { capability: 'view_theme_setting_usr1014979662dto', getStatus: 200, declaredNestedSearchCondsReturned: false },
        { capability: 'idea_def_group_common_dto', postGetCustomerScoreStatus: 200, responseBytes: 0, declaredDtoReturned: false },
        { capability: 'PLM-mapped-personal-theme-missing-key', getAfterDeleteStatus: 500, notFound404ContractAccepted: false },
      ], cleanup: { reconciliationPromotesOriginalRunToPass: false }, fullL03Acceptance: false,
      historicalSummarySha256: nativeSummary.finalPrivateReceipt.sha256 },
  };
}

test('current committed inputs and public historical summaries keep all three HTTP gates open', () => {
  const report = inspectCurrentL03DtoHttpGate();
  assert.match(report.repositoryHeads['plm/backend'], /^[a-f0-9]{40}$/);
  assert.equal(report.sourceBindings.length, 24);
  assert.ok(report.sourceBindings.every(row => row.matchesCommittedHead));
  assert.equal(report.historicalEvidence.privateEvidenceVerified, false);
  assert.equal(report.historicalEvidence.privateFilesVerified, 0);
  assert.equal(report.openHttpGates.length, 3);
  assert.deepEqual(report.openHttpGates.map(row => row.preservedStatus), [200, 200, 500]);
  for (const key of ['HTTPGatePassed', 'HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified',
    'deployed', 'businessAcceptance', 'fieldDeclarationsClosed', 'fullL03Acceptance']) assert.equal(report[key], false);
});

test('exact old generated score and FillSearchConds sources are refused even with historical passing metadata', () => {
  const value = inputs(), target = fillSearchCondsDispatchTarget;
  const oldFill = originalGeneratedFillSearchCondsSource({ source: value.get(target.sourcePath).toString(),
    modelBytes: value.get(target.modelPath), entity: JSON.parse(value.get(target.entityPath)) });
  assert.equal(hash(oldFill), target.generatedSha256);
  const oldScore = execFileSync('git', ['show',
    `8c0dd6bfd8a9362b23af354ae3047ef66533ebfc:${customerScoreDispatchTarget.sourcePath.slice('plm/backend/'.length)}`],
  { cwd: path.join(workspace, 'plm/backend') });
  assert.equal(hash(oldScore), customerScoreDispatchTarget.generatedSha256);
  for (const [relative, bytes] of [[target.sourcePath, Buffer.from(oldFill)],
    [customerScoreDispatchTarget.sourcePath, oldScore]]) {
    const changed = new Map(value);
    changed.set(relative, bytes);
    assert.throws(() => inspectL03RuntimeInputs(changed));
  }
});

test('every required current DTO, mapper, model and return source rejects missing or changed bytes', () => {
  const original = inputs();
  for (const relative of l03RuntimeInputPaths) {
    const missing = new Map(original); missing.delete(relative);
    assert.throws(() => inspectL03RuntimeInputs(missing), undefined, relative);
  }
  for (const relative of l03RuntimeInputPaths.filter(row => !row.startsWith('plm/model/'))) {
    const changed = new Map(original);
    changed.set(relative, Buffer.concat([changed.get(relative), Buffer.from('\n')]));
    assert.throws(() => inspectL03RuntimeInputs(changed), undefined, relative);
  }
});

test('public summaries refuse promoted native results, drifted sources, substituted receipts and erased failures', () => {
  for (const mutate of [
    rows => { rows[0].HTTPExecuted = true; },
    rows => { rows[0].businessAcceptance = true; },
    rows => { rows[0].currentSourceCandidate.sources[0].sha256 = '0'.repeat(64); },
    rows => { rows[0].currentSourceCandidate.sources.push(rows[0].currentSourceCandidate.sources[0]); },
    rows => { rows[0].finalPrivateReceipt.sha256 = '0'.repeat(64); },
    rows => { rows[0].preservedFailures = []; },
    rows => { rows[0].preservedFailures[0].promotedToPass = true; },
    rows => { rows[1].candidate.deployed = true; },
    rows => { rows[1].packagedNativeEvidence.HTTPExecuted = true; },
    rows => { rows[2].transactionGuard.packageReportSha256 = '0'.repeat(64); },
  ]) {
    const rows = summaries(); mutate(rows);
    assert.throws(() => inspectL03PublicEvidence(inputs(), rows));
  }
});

test('historical receipt metadata cannot replace current inputs, source inventory, native origins or HTTP failures', () => {
  const value = inputs();
  assert.equal(inspectL03HistoricalReceipts(value, metadataFixture(value)).HTTPGatePassed, false);
  for (const mutate of [
    r => { r.native.inputs.pop(); },
    r => { r.native.inputs[0] = r.native.inputs[1]; },
    r => { r.native.inputs[0].sha256 = '0'.repeat(64); },
    r => { r.native.HTTPExecuted = true; },
    r => { r.native.responseSink.servletSinkOnly = false; },
    r => { r.native.contractInspection.businessAcceptance = true; },
    r => { r.packaged.sources[0].entry = 'foreign.class'; },
    r => { r.packaged.nativeLoad.packagedOriginsAndBytes = false; },
    r => { r.packaged.compiled[0].afterSha256 = r.packaged.compiled[0].beforeSha256; },
    r => { r.packagedNative.HTTPExecuted = true; },
    r => { r.transaction.base.providerSha256 = '0'.repeat(64); },
    r => { r.httpFailure.status = 'PASS'; },
    r => { r.httpFailure.realHttpFindings[0].declaredNestedSearchCondsReturned = true; },
    r => { r.httpFailure.realHttpFindings[1].responseBytes = 2; },
    r => { r.httpFailure.realHttpFindings[2].getAfterDeleteStatus = 404; },
    r => { r.httpFailure.cleanup.reconciliationPromotesOriginalRunToPass = true; },
  ]) {
    const receipts = metadataFixture(value); mutate(receipts);
    assert.throws(() => inspectL03HistoricalReceipts(value, receipts));
  }
});

test('real response gates refuse empty HTTP 200, empty nested arrays and lost Unicode/null', () => {
  const unicode = '中文🙂 e\u0301 \' " \\\nSecond line';
  const score = { customer_score: unicode, customer_score_precent: null };
  const conditions = [{ value: unicode, diagnostic_null: null }];
  const response = value => ({ status: 200, bytes: Buffer.from(JSON.stringify(value)) });
  validateL03ScoreResponse(response(score), score);
  validateL03NestedResponse(response({ search_conds: conditions }), conditions);
  for (const bytes of [Buffer.alloc(0), Buffer.from('{}'), Buffer.from('[]'), Buffer.from('null')]) {
    assert.throws(() => validateL03ScoreResponse({ status: 200, bytes }, score));
  }
  for (const search_conds of [[], {}, [{ value: unicode }], [{ value: unicode.normalize('NFC'), diagnostic_null: null }]]) {
    assert.throws(() => validateL03NestedResponse(response({ search_conds }), conditions));
  }
});

test('checker rejects target worktree drift and linked inputs without changing isolated repositories', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'l03-http-gate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const relative of [...l03RuntimeInputPaths, ...publicPaths]) {
    const filename = path.join(root, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.copyFileSync(path.join(workspace, relative), filename);
  }
  const git = (repo, args) => execFileSync('git', args, { cwd: path.join(root, repo), stdio: 'pipe' });
  for (const repo of ['plm/backend', 'plm', 'ibiz-service-hub']) {
    git(repo, ['init', '-q']);
    git(repo, ['add', '.']);
    git(repo, ['-c', 'user.name=L03 fixture', '-c', 'user.email=l03@example.invalid', 'commit', '-qm', 'fixture']);
  }
  assert.equal(inspectCurrentL03DtoHttpGate({ root }).HTTPGatePassed, false);
  const relative = customerScoreDispatchTarget.sourcePath, filename = path.join(root, relative);
  const original = fs.readFileSync(filename);
  fs.appendFileSync(filename, '\n');
  assert.throws(() => inspectCurrentL03DtoHttpGate({ root }), /differs from committed HEAD/);
  fs.writeFileSync(filename, original);
  assert.throws(() => inspectCurrentL03DtoHttpGate({ root, verifyPrivateEvidence: true }), /ENOENT/);
  const copy = path.join(root, 'linked-source');
  fs.copyFileSync(filename, copy);
  fs.unlinkSync(filename);
  fs.symlinkSync(copy, filename);
  assert.throws(() => inspectCurrentL03DtoHttpGate({ root }), /Symlink input refused/);
  fs.unlinkSync(filename);
  fs.linkSync(copy, filename);
  assert.throws(() => inspectCurrentL03DtoHttpGate({ root }), /one link/);
  assert.equal(git('plm/backend', ['diff', '--numstat']).toString(), '');
});

test('CLI audit succeeds while require-http exits 2 and unsupported mutation flags fail closed', () => {
  const checker = path.join(workspace, 'scripts/l03-current-dto-http-gate.mjs');
  for (const [args, status] of [[[], 0], [['--require-http'], 2], [['--apply'], 1]]) {
    const result = spawnSync(process.execPath, [checker, ...args], { encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, status, result.stderr);
    if (status !== 1) assert.equal(JSON.parse(result.stdout).HTTPGatePassed, false);
  }
  assert.equal(l03HttpGateReceipts.length, 5);
});
