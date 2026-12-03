import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  EXPECTED_COUNTS, EXPECTED_STATUSES, RECORD_PATH, ROUND_RECORDS, TASK_IDS,
  buildAudit, main, parseAllTasks,
} from '../all25-current-closeout-audit.mjs';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
const taskText = fs.readFileSync(path.join(root, 'scripts/docs/ALL-TASKS-20261111.md'), 'utf8');

test('ALL-TASKS parser requires exactly the 25 current parent rows and counts', () => {
  const parsed = parseAllTasks(taskText);
  assert.equal(parsed.rows.length, 25);
  assert.deepEqual(parsed.counts, EXPECTED_COUNTS);
  assert.deepEqual(Object.fromEntries(parsed.rows.map(row => [row.id, row.status])), EXPECTED_STATUSES);
});

test('parser refuses missing, duplicate, or newly verified parent rows', () => {
  assert.throws(() => parseAllTasks(taskText.replace('| O03 | OPEN |', '')), /exactly 25/);
  assert.throws(() => parseAllTasks(`${taskText}\n| O03 | OPEN | duplicate evidence |`), /exactly 25|IDs/);
  assert.throws(() => parseAllTasks(taskText.replace('| F06 | PARTIAL |', '| F06 | VERIFIED |')),
    /F06 status drift|VERIFIED/);
});

test('audit emits 25 rows with the checkpoint counts and no closed parent', () => {
  const report = buildAudit({ root });
  assert.equal(report.status, 'REVIEWED-NOT-CLOSED');
  assert.equal(report.parentCount, 25);
  assert.deepEqual(report.statusCounts, EXPECTED_COUNTS);
  assert.deepEqual(report.closedParents, []);
  assert.equal(report.all25Accepted, false);
  assert.deepEqual(report.parents.map(parent => parent.id), TASK_IDS);
  assert.ok(report.parents.every(parent => parent.closure.accepted === false));
  assert.ok(report.parents.every(parent => parent.blocker.length > 10 && parent.nextGate.length > 10));
  assert.ok(report.parents.every(parent => parent.evidence.length > 0));
});

test('historical, source-only and empty HTTP observations are explicitly refused as closure', () => {
  const report = buildAudit({ root });
  assert.deepEqual(report.publicSummary.refusal, [
    'Historical receipts remain context only and cannot close a current parent.',
    'Source-only or test-only evidence cannot close a runtime/business parent.',
    'HTTP 200, empty arrays, empty bodies, or controller injection cannot close a parent.',
  ]);
  for (const parent of report.parents) {
    assert.equal(parent.closure.historicalReceiptPromotion, false);
    assert.equal(parent.closure.sourceTestPromotion, false);
    assert.equal(parent.closure.emptyHttpPromotion, false);
  }
});

test('R21-R39 records bind actual business writes, retained fixture and empty closure lists', () => {
  const report = buildAudit({ root });
  assert.deepEqual(report.roundChecks.map(round => round.path), ROUND_RECORDS);
  assert.equal(report.roundChecks.length, 19);
  assert.ok(report.roundChecks.every(round => round.parentStatus.PARTIAL === 16));
  assert.ok(report.roundChecks.every(round => round.parentStatus.ACTIVE === 3));
  assert.ok(report.roundChecks.every(round => round.parentStatus.OPEN === 4));
  assert.ok(report.roundChecks.every(round => round.parentStatus.BLOCKED === 2));
  assert.ok(report.roundChecks.every(round => round.boundaries.dockerOperations === 0));
  assert.ok(report.roundChecks.every(round => round.boundaries.sharedWrites === 0));
  assert.ok(report.roundChecks.every(round => round.boundaries.historicalReceiptsOverwritten === false));
  const roleRound = report.roundChecks.find(round => round.path.endsWith('r32.json'));
  assert.equal(roleRound.boundaries.sharedDatabaseWrites, 1);
  assert.equal(roleRound.boundaries.ownedBusinessRowsCleaned, true);
  const r33 = report.roundChecks.find(round => round.path.endsWith('r33.json'));
  assert.equal(r33.boundaries.sharedDatabaseWrites, 1);
  assert.equal(r33.boundaries.ownedBusinessRowsCleaned, false);
  const r34 = report.roundChecks.find(round => round.path.endsWith('r34.json'));
  assert.equal(r34.boundaries.sharedDatabaseWrites, 0);
  assert.equal(r34.boundaries.ownedBusinessRowsCleaned, false);
});

test('audit is deterministic, read-only and secret-free', () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('network must not run'); };
  try {
    const first = buildAudit({ root });
    const second = buildAudit({ root });
    assert.deepEqual(first, second);
    assert.equal(first.execution.networkRequests, 0);
    assert.equal(first.execution.dockerOperations, 0);
    assert.doesNotMatch(JSON.stringify(first), /Bearer\s|access_token|password|secretkey|MYSQL_PWD/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CLI rejects conflicting or unknown options before record operations', () => {
  assert.throws(() => main(['--check', '--write-record']), /Select one record operation/);
  assert.throws(() => main(['--unknown']), /Unknown option/);
});

test('committed record exactly binds this audit and retains no closure claim', () => {
  const report = buildAudit({ root });
  const receipt = JSON.parse(fs.readFileSync(path.join(root, RECORD_PATH), 'utf8'));
  assert.deepEqual(receipt, report);
  assert.equal(receipt.all25Accepted, false);
  assert.deepEqual(receipt.closedParents, []);
});
