#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inspectL03RuntimeInputs, l03RuntimeInputPaths } from './prepare-l03-dto-runtime-candidate.mjs';
import { providerSourceFixes } from './prepare-plm-source-fixes-provider.mjs';

const workspace = path.resolve(import.meta.dirname, '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
const fixes = providerSourceFixes.filter(row => !row.source.endsWith('/OperatorCodeListRuntime.java'));
const repositories = ['plm/backend', 'plm', 'ibiz-service-hub'];
const publicPaths = [
  'scripts/records/l03-dto-runtime-20261129.json',
  'scripts/records/aibiz-multiagent-progress-20261129-r4.json',
  'scripts/records/aibiz-multiagent-progress-20261129-r8.json',
];
export const l03HttpGateReceipts = Object.freeze([
  { name: 'native', path: '.artifacts/l03-dto-runtime-tests-2214458dd0cf/report.private.json',
    sha256: '4867c45df06226a6de8a1bbf369cb58e983f2fa01158419f7585720fac58a184' },
  { name: 'packaged', path: '.artifacts/plm-source-fixes-provider-20261129-r3/report.private.json',
    sha256: '5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b' },
  { name: 'packagedNative', path: '.artifacts/plm-packaged-source-fixes-20261129-r1/report.private.json',
    sha256: '4b4eef08deca47589558c8afd0a0d50f1e0a4b9e996a6e83d3d11a3310c777f3' },
  { name: 'transaction', path: '.artifacts/plm-transaction-guard-provider-20261129-r3/report.private.json',
    sha256: 'e551e86accffee81336856a23c4df1d66095b1753fb1da2f024c53ce239a4aab' },
  { name: 'httpFailure', path: '.artifacts/current-open-dto-api-20261129-r1/summary.private.json',
    sha256: 'f840039d2cb7cf06fe69656f1ead002a84258781199444cef0ac38bbc8860f8a' },
].map(Object.freeze));

function regularFile(filename, consume) {
  assert.equal(fs.realpathSync(filename), path.resolve(filename), 'Symlink input refused');
  const before = fs.lstatSync(filename);
  assert.ok(before.isFile() && before.nlink === 1 && before.size < 512 * 1024 * 1024,
    'A bounded regular input with one link is required');
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const value = consume(fd);
    for (const after of [fs.fstatSync(fd), fs.lstatSync(filename)]) {
      for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) assert.equal(after[key], before[key]);
    }
    return value;
  } finally { fs.closeSync(fd); }
}
const read = filename => regularFile(filename, fd => fs.readFileSync(fd));
const hashFile = filename => regularFile(filename, fd => {
  const digest = createHash('sha256'), buffer = Buffer.alloc(1024 * 1024);
  let size;
  while ((size = fs.readSync(fd, buffer, 0, buffer.length, null))) digest.update(buffer.subarray(0, size));
  return digest.digest('hex');
});
function ownedPath(root, relative) {
  assert.equal(typeof relative, 'string');
  assert.ok(relative.length > 0 && !path.isAbsolute(relative) && !relative.split('/').includes('..'));
  const filename = path.resolve(root, relative);
  assert.ok(filename.startsWith(`${path.resolve(root)}${path.sep}`), 'Input escaped workspace');
  return filename;
}
function one(rows, predicate) {
  const found = rows.filter(predicate);
  assert.equal(found.length, 1, 'One exact evidence binding is required');
  return found[0];
}
function uniqueSources(rows, key, expected) {
  assert.equal(rows.length, expected.length, 'Evidence input inventory changed');
  assert.equal(new Set(rows.map(row => row[key])).size, rows.length, 'Duplicate evidence input');
  assert.deepEqual(rows.map(row => row[key]).sort(), [...expected].sort(), 'Evidence input omitted or substituted');
}
const falseFlags = (value, keys) => {
  for (const key of keys) assert.equal(value[key], false, `${key} cannot be promoted by a source gate`);
};

// Public summaries can identify historical evidence; they cannot authorize HTTP acceptance.
export function inspectL03PublicEvidence(inputs, summaries) {
  const [native, packaged, transaction] = summaries;
  assert.equal(native.contract, 'l03-dto-runtime-source-bound-summary-v1');
  assert.equal(native.status, 'SOURCE-CANDIDATE-AND-NATIVE-BOUNDARIES-VERIFIED-HTTP-BLOCKED');
  falseFlags(native, ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'deployed',
    'fieldDeclarationsClosed', 'businessAcceptance', 'fullL03Acceptance']);
  const receipt = name => l03HttpGateReceipts.find(row => row.name === name);
  assert.equal(native.finalPrivateReceipt.path, receipt('native').path);
  assert.equal(native.finalPrivateReceipt.sha256, receipt('native').sha256);
  assert.equal(native.currentSourceCandidate.inputCount, l03RuntimeInputPaths.length);
  uniqueSources(native.currentSourceCandidate.sources, 'path', fixes.map(row => row.source));
  for (const row of native.currentSourceCandidate.sources) {
    assert.equal(row.sha256, hash(inputs.get(row.path)), `Historical source differs: ${row.path}`);
  }
  const failure = one(native.preservedFailures, row => row.path === receipt('httpFailure').path);
  assert.equal(failure.sha256, receipt('httpFailure').sha256);
  assert.equal(failure.promotedToPass, false);
  assert.equal(packaged.candidate.report, receipt('packaged').path);
  assert.equal(packaged.candidate.reportSha256, receipt('packaged').sha256);
  assert.equal(packaged.candidate.deployed, false);
  assert.equal(packaged.packagedNativeEvidence.path, receipt('packagedNative').path);
  assert.equal(packaged.packagedNativeEvidence.sha256, receipt('packagedNative').sha256);
  falseFlags(packaged.packagedNativeEvidence, ['HTTPExecuted', 'databaseExecuted', 'businessAcceptance']);
  assert.equal(transaction.transactionGuard.packageReport, receipt('transaction').path);
  assert.equal(transaction.transactionGuard.packageReportSha256, receipt('transaction').sha256);
  assert.equal(transaction.nativeValidation.httpAcceptance, false);
  return { historicalOnly: true, receipts: l03HttpGateReceipts };
}

export function inspectL03HistoricalReceipts(inputs, receipts) {
  const { native, packaged, packagedNative, transaction, httpFailure } = receipts;
  const contract = inspectL03RuntimeInputs(inputs);
  assert.equal(native.contract, 'l03-dto-runtime-source-bound-candidate-v1');
  assert.equal(native.status, 'PREPARED-NATIVE-DTO-AND-RESPONSE-VERIFIED-NOT-HTTP');
  falseFlags(native, ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'deployed',
    'businessAcceptance', 'fieldDeclarationsClosed']);
  assert.equal(native.inputBytesStable, true);
  assert.equal(native.nativeSourceCandidateVerified, true);
  uniqueSources(native.inputs, 'source', l03RuntimeInputPaths);
  for (const row of native.inputs) assert.equal(row.sha256, hash(inputs.get(row.source)));
  assert.deepEqual(native.contractInspection, contract);
  assert.equal(native.responseSink.servletSinkOnly, true);
  assert.equal(native.responseSink.HTTPExecuted, false);
  assert.equal(native.responseSink.nullReturnBytes, 0);
  assert.equal(native.responseSink.emptyOpenDtoJSON, '{}');
  assert.ok(native.responseSink.score.bytes > 0 && native.responseSink.nested.typedItems > 0);
  assert.equal(native.responseSink.score.explicitNullPreserved, true);
  assert.equal(native.responseSink.nested.unicodeAndNullPreserved, true);
  assert.equal(packaged.contract, 'plm-five-source-fixes-provider-candidate-v1');
  assert.equal(packaged.status, 'PREPARED-AND-PACKAGED-LOAD-VERIFIED-NOT-DEPLOYED');
  falseFlags(packaged, ['deployed', 'businessAcceptance', 'startupAccepted']);
  uniqueSources(packaged.sources, 'source', providerSourceFixes.map(row => row.source));
  for (const target of fixes) {
    const row = one(packaged.sources, row => row.source === target.source);
    assert.equal(row.sha256, hash(inputs.get(target.source)));
    assert.equal(row.archive, target.archive);
    assert.equal(row.entry, target.entry);
    const compiled = one(packaged.compiled, row => row.entry === target.entry);
    assert.equal(compiled.archive, target.archive);
    assert.match(compiled.afterSha256, /^[a-f0-9]{64}$/);
    assert.notEqual(compiled.beforeSha256, compiled.afterSha256);
  }
  assert.equal(packaged.archiveReplayByteIdentical, true);
  assert.equal(packaged.nativeLoad.packagedOriginsAndBytes, true);
  assert.equal(packagedNative.contract, 'plm-packaged-five-fixes-native-behavior-v1');
  assert.equal(packagedNative.status, 'PASS-PACKAGED-FIVE-FIXES-NATIVE-BEHAVIOR-NOT-HTTP');
  falseFlags(packagedNative, ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'businessAcceptance', 'deployed']);
  assert.equal(packagedNative.inputBytesStable, true);
  assert.equal(transaction.status, 'PREPARED-SIXTH-FIX-AND-NATIVE-GUARD-REHEARSAL-VERIFIED-NOT-DEPLOYED');
  assert.equal(transaction.deployed, false);
  assert.equal(transaction.base.reportSha256, l03HttpGateReceipts.find(row => row.name === 'packaged').sha256);
  assert.equal(transaction.base.providerSha256, packaged.candidate.sha256);
  assert.equal(httpFailure.contract, 'current-owned-open-dto-failure-and-reconciliation-summary-v1');
  assert.equal(httpFailure.status, 'FAILED-REAL-HTTP-BOUNDARIES-SOURCE-REPAIR-NOT-PUBLISHED');
  assert.equal(httpFailure.httpEvidence.status, 'FAILED');
  assert.equal(httpFailure.httpEvidence.originalReceiptRewritten, false);
  const nested = one(httpFailure.realHttpFindings, row => row.capability === 'view_theme_setting_usr1014979662dto');
  assert.equal(nested.getStatus, 200);
  assert.equal(nested.declaredNestedSearchCondsReturned, false);
  const score = one(httpFailure.realHttpFindings, row => row.capability === 'idea_def_group_common_dto');
  assert.equal(score.postGetCustomerScoreStatus, 200);
  assert.equal(score.responseBytes, 0);
  assert.equal(score.declaredDtoReturned, false);
  const missing = one(httpFailure.realHttpFindings, row => row.capability === 'PLM-mapped-personal-theme-missing-key');
  assert.equal(missing.getAfterDeleteStatus, 500);
  assert.equal(missing.notFound404ContractAccepted, false);
  assert.equal(httpFailure.cleanup.reconciliationPromotesOriginalRunToPass, false);
  assert.equal(httpFailure.fullL03Acceptance, false);
  return { historicalEvidenceVerified: true, HTTPGatePassed: false, businessAcceptance: false };
}

function privateEvidence(root, inputs, observed) {
  const receipts = {};
  const bind = (relative, expected) => {
    const filename = ownedPath(root, relative);
    assert.equal(hashFile(filename), expected, `Historical evidence drift: ${relative}`);
    observed.push({ path: relative, sha256: expected });
    return filename;
  };
  for (const row of l03HttpGateReceipts) receipts[row.name] = json(read(bind(row.path, row.sha256)));
  const result = inspectL03HistoricalReceipts(inputs, receipts);
  const directory = name => path.posix.dirname(l03HttpGateReceipts.find(row => row.name === name).path);
  for (const row of receipts.native.inputs) {
    assert.equal(row.path, `source/${row.source}`);
    bind(`${directory('native')}/${row.path}`, row.sha256);
  }
  for (const row of receipts.native.nativeReports) bind(row.path, row.sha256);
  for (const row of receipts.packaged.sources.filter(row => fixes.some(fix => fix.source === row.source))) {
    assert.equal(row.snapshot.path, `source/${row.source}`);
    bind(`${directory('packaged')}/${row.snapshot.path}`, row.sha256);
    const compiled = one(receipts.packaged.compiled, item => item.entry === row.entry);
    bind(`${directory('packaged')}/compiled/${row.entry}`, compiled.afterSha256);
  }
  for (const name of ['packaged', 'transaction']) {
    const candidate = receipts[name].candidate;
    const relative = path.relative(root, candidate.path).split(path.sep).join('/');
    assert.ok(relative.startsWith(`${directory(name)}/`), 'Candidate escaped its historical directory');
    bind(relative, candidate.sha256);
  }
  bind(receipts.httpFailure.httpEvidence.path, receipts.httpFailure.httpEvidence.sha256);
  return result;
}

// This command only reads files and invokes Git rev-parse/show; it has no HTTP or deploy path.
export function inspectCurrentL03DtoHttpGate({ root = workspace, verifyPrivateEvidence = false } = {}) {
  const heads = new Map();
  const git = (repository, args) => execFileSync('git', ['--no-optional-locks', ...args], {
    cwd: ownedPath(root, repository), maxBuffer: 32 * 1024 * 1024, timeout: 10000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const repository of repositories) {
    const top = git(repository, ['rev-parse', '--show-toplevel']).toString().trim();
    assert.equal(fs.realpathSync(top), ownedPath(root, repository), 'Independent repository root required');
    const head = git(repository, ['rev-parse', 'HEAD']).toString().trim();
    assert.match(head, /^[a-f0-9]{40}$/);
    heads.set(repository, head);
  }
  const inputs = new Map(l03RuntimeInputPaths.map(relative => [relative, read(ownedPath(root, relative))]));
  const sourceBindings = [];
  for (const [relative, bytes] of inputs) {
    const repository = repositories.find(name => relative.startsWith(`${name}/`));
    assert.ok(repository);
    const committed = git(repository, ['show', `${heads.get(repository)}:${relative.slice(repository.length + 1)}`]);
    assert.equal(hash(bytes), hash(committed), `L03 worktree differs from committed HEAD: ${relative}`);
    sourceBindings.push({ path: relative, sha256: hash(bytes), repository, commit: heads.get(repository),
      matchesCommittedHead: true });
  }
  const contract = inspectL03RuntimeInputs(inputs);
  assert.ok(contract.candidates.every(row => row.currentSourceAlreadyRepaired));
  const publicBytes = new Map(publicPaths.map(relative => [relative, read(ownedPath(root, relative))]));
  const evidence = inspectL03PublicEvidence(inputs, [...publicBytes.values()].map(json));
  const verifiedFiles = [];
  if (verifyPrivateEvidence) privateEvidence(root, inputs, verifiedFiles);
  for (const [relative, bytes] of [...inputs, ...publicBytes]) {
    assert.equal(hash(read(ownedPath(root, relative))), hash(bytes), `Input changed during gate: ${relative}`);
  }
  for (const row of verifiedFiles) assert.equal(hashFile(ownedPath(root, row.path)), row.sha256);
  for (const [repository, head] of heads) {
    assert.equal(git(repository, ['rev-parse', 'HEAD']).toString().trim(), head, 'HEAD changed during gate');
  }
  return {
    contract: 'l03-current-dto-readonly-http-gate-v1',
    status: verifyPrivateEvidence ? 'CURRENT-SOURCE-AND-HISTORICAL-EVIDENCE-VERIFIED-HTTP-BLOCKED'
      : 'CURRENT-SOURCE-LOCKED-PRIVATE-EVIDENCE-NOT-REPLAYED-HTTP-BLOCKED',
    observedAt: new Date().toISOString(), repositoryHeads: Object.fromEntries(heads),
    sourceBindings, sourceContractPassed: true, contractInspection: contract,
    publicEvidenceBindings: [...publicBytes].map(([relative, bytes]) => ({ path: relative, sha256: hash(bytes) })),
    historicalEvidence: { ...evidence, privateFilesVerified: verifiedFiles.length,
      privateEvidenceVerified: verifyPrivateEvidence, provesCurrentDeployment: false },
    openHttpGates: [
      { capability: 'idea_def_group_common_dto', method: 'POST',
        route: '/products/{product-id}/ideas/{owned-id}/get_customer_score',
        preservedStatus: 200, preservedResponseBytes: 0, passed: false,
        required: 'Current released action returns both exact score keys in a nonempty JSON object; empty and nonempty customer fixtures.' },
      { capability: 'view_theme_setting_usr1014979662dto', method: 'GET',
        route: '/view_theme_settings/{owned-id}', preservedStatus: 200, passed: false,
        required: 'Current released Get returns nonempty typed search_conds with exact Unicode and explicit null after persistence and repeated read.' },
      { capability: 'PLM-mapped-personal-theme-missing-key', method: 'GET',
        route: '/view_theme_settings/{deleted-owned-id}', preservedStatus: 500, passed: false,
        required: 'Exact owned native Create/Get/Delete/Get returns real 404/code 3; denial remains 403/code 2.' },
    ],
    remaining: ['Bind actual released provider/classes, full models/configuration/mounts and rollback/startup inputs.',
      'Use normal authenticated owned UI/API fixtures and verify persistence, permissions, error retry and exact cleanup.',
      'Complete zh-CN/English, desktop/mobile, role denials and nonempty customer scoring independently.'],
    inputBytesStable: true, HTTPGatePassed: false, HTTPExecuted: false, databaseExecuted: false,
    sharedRuntimeModified: false, deployed: false, fieldDeclarationsClosed: false,
    businessAcceptance: false, fullL03Acceptance: false,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: {
      'private-evidence': { type: 'boolean', default: false },
      'require-http': { type: 'boolean', default: false },
    }, strict: true, allowPositionals: false });
    const report = inspectCurrentL03DtoHttpGate({ verifyPrivateEvidence: values['private-evidence'] });
    console.log(JSON.stringify(report, null, 2));
    if (values['require-http'] && !report.HTTPGatePassed) process.exitCode = 2;
  } catch (error) {
    console.error(JSON.stringify({ status: 'REFUSED-L03-CURRENT-DTO-HTTP-GATE', message: error.message }));
    process.exitCode = 1;
  }
}
