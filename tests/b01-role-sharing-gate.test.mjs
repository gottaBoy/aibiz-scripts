import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { WORKSPACE, HISTORY, GATES, buildAudit, inspectHistory, inspectHistoricalMetadata } from '../b01-role-sharing-gate.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('portable audit binds local inputs while leaving current role/sharing HTTP gates open', () => {
  const report = buildAudit({ now: '2026-11-29T00:00:00.000Z' });
  assert.equal(report.status, 'AUDIT_COMPLETE_B01_CURRENT_HTTP_GATES_OPEN');
  assert.equal(report.historicalPrivateEvidenceVerified, false);
  assert.equal(report.history.length, 17);
  assert.ok(report.history.every(row => !row.hashVerified && !row.currentHttpAcceptance));
  for (const key of ['currentHttpAcceptance', 'currentRuntimeBytesVerified', 'roleMatrixAcceptance',
    'anonymousSharingAcceptance', 'fullB01Acceptance']) assert.equal(report[key], false);
  assert.deepEqual(report.topLevelRowsClosed, []);
  assert.ok(Object.values(report.boundaries).every(value => value === 0));
  assert.equal(GATES.length, 15);
  assert.ok(GATES.every(row => row.status === 'OPEN'));
  for (const id of ['anonymous-password', 'anonymous-revoke', 'anonymous-expiry', 'anonymous-subset',
    'anonymous-attachment', 'project-workflow', 'test-workflow', 'knowledge-roles',
    'notifications-reports', 'draft-version-isolation', 'owned-cleanup']) {
    assert.ok(GATES.some(row => row.id === id));
  }
});

test('empty HTTP-style evidence, missing side effects and hidden buttons never satisfy role receipt checks', () => {
  const descriptor = HISTORY.find(row => row.kind === 'roles');
  for (const receipt of [[], {}, { status: 'PASS', checks: [] },
    { contract: 'native-product-role-new-session-matrix-v1', status: 'PASS',
      checks: Array.from({ length: 58 }, () => ({ label: 'hidden-button', pass: true })) }]) {
    assert.throws(() => inspectHistoricalMetadata(descriptor, receipt));
  }
  const rows = Array.from({ length: 58 }, (_, n) => ({ label: `button-${n}`, pass: true }));
  assert.throws(() => inspectHistoricalMetadata(descriptor, {
    contract: 'native-product-role-new-session-matrix-v1', status: 'PASS', checks: rows,
    identityHeadersInjected: false, directDatabaseWrites: 0, cleanupVerified: true, runtimeUnchanged: true,
  }));
});

test('native sharing dispatch cannot become real anonymous HTTP acceptance', () => {
  const descriptor = HISTORY.find(row => row.kind === 'dispatch');
  const receipt = { status: 'PASS_16_NATIVE_DISPATCH_CELLS', HTTPExecuted: false,
    databaseExecuted: false, sharedRuntimeModified: false, businessAcceptance: false };
  const inspected = inspectHistoricalMetadata(descriptor, receipt);
  assert.equal(inspected.anonymousHttpAcceptance, false);
  assert.equal(inspected.currentHttpAcceptance, false);
  for (const key of ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'businessAcceptance']) {
    assert.throws(() => inspectHistoricalMetadata(descriptor, { ...receipt, [key]: true }));
  }
});

test('missing, changed, malformed, linked and escaped private evidence is refused without exporting content', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b01-gate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const descriptor = { ...HISTORY.find(row => row.kind === 'dispatch'), path: 'receipt.json' };
  assert.throws(() => inspectHistory(root, descriptor));
  const bytes = Buffer.from(JSON.stringify({ status: 'PASS_16_NATIVE_DISPATCH_CELLS',
    HTTPExecuted: false, databaseExecuted: false, sharedRuntimeModified: false, businessAcceptance: false }));
  const file = path.join(root, 'receipt.json');
  fs.writeFileSync(file, bytes);
  const pinned = { ...descriptor, sha256: hash(bytes) };
  assert.equal(inspectHistory(root, pinned).hashVerified, true);
  assert.throws(() => inspectHistory(root, descriptor), /drift/);
  assert.throws(() => inspectHistory(root, { ...pinned, path: '../receipt.json' }));
  fs.writeFileSync(file, '{');
  assert.throws(() => inspectHistory(root, { ...pinned, sha256: hash('{') }));
  fs.unlinkSync(file);
  fs.writeFileSync(path.join(root, 'original.json'), bytes);
  fs.symlinkSync(path.join(root, 'original.json'), file);
  assert.throws(() => inspectHistory(root, pinned), /Symlink/);
  fs.unlinkSync(file);
  fs.linkSync(path.join(root, 'original.json'), file);
  assert.throws(() => inspectHistory(root, pinned), /single-link/);
});

test('CLI reports audit success separately from current acceptance and rejects mutation flags', () => {
  const script = path.join(WORKSPACE, 'scripts/b01-role-sharing-gate.mjs');
  for (const [args, status] of [[[], 0], [['--require-current'], 2], [['--apply'], 1],
    [['--output', '/tmp/unowned.json'], 1]]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 10000 });
    assert.equal(result.status, status, result.stderr);
    if (status !== 1) assert.equal(JSON.parse(result.stdout).fullB01Acceptance, false);
  }
});

test('explicit local private replay preserves actual historical success and failures', {
  skip: process.env.B01_VERIFY_PRIVATE_EVIDENCE !== '1'
    ? 'Opt in locally; private .artifacts receipts are not required in a clean checkout.' : false,
}, () => {
  const report = buildAudit({ verifyPrivateEvidence: true });
  assert.ok(report.history.every(row => row.hashVerified));
  assert.equal(report.history.find(row => row.id === 'product-roles').checksPassed, 58);
  assert.equal(report.history.filter(row => row.kind === 'product').length, 4);
  assert.equal(report.history.filter(row => row.kind === 'notifications').length, 4);
  const failed = report.history.filter(row => row.kind === 'knowledge');
  assert.equal(failed.length, 3);
  assert.ok(failed.every(row => row.historicalStatus === 'FAILED' && !row.anonymousPasswordRevokeExecuted));
  assert.deepEqual(failed[2].errorCounts, {
    consoleErrors: 1, pageErrors: 0, failedRequests: 0, httpErrors: 1, captureErrors: 0,
  });
  assert.equal(report.history.find(row => row.kind === 'message-cleanup').exactMessagesCleaned, 3);
  assert.equal(report.fullB01Acceptance, false);
});
