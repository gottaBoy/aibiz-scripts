import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { contract, manualTests, parseOptions, privateOutput, production, regressionTests, runManualTransactions } from '../run-a03-manual-transaction.mjs';

test('manual runner import is opt-in and arguments require an exclusive output', () => {
  assert.equal(contract, 'a03-manual-external-transaction-v1');
  assert.throws(() => parseOptions([]));
  assert.deepEqual(parseOptions(['--output', 'owned']), { output: 'owned' });
  assert.throws(() => parseOptions(['--output', 'owned', '--baseline', 'saved', '--baseline-sha256', 'bad']));
});

test('manual negative replay requires a private inventory hash and preserves its requested source location', () => {
  const expected = { output: 'owned', baseline: 'saved', baselineSha256: 'f'.repeat(64) };
  assert.deepEqual(parseOptions(['--output', 'owned', '--baseline', 'saved', '--baseline-sha256', 'f'.repeat(64)]), expected);
  assert.throws(() => parseOptions(['--output', 'owned', '--baseline', 'saved']));
});

test('ordinary Node contract preserves failed setup evidence without starting a private JVM', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'a03-manual-runner-'));
  try {
    fs.mkdirSync(path.join(workspace, '.artifacts'), { mode: 0o700 });
    const output = '.artifacts/a03-manual-transaction-20261203-missing';
    const report = runManualTransactions({ workspace, output });
    assert.equal(report.status, 'FAILED');
    assert.equal(report.commands.length, 0);
    assert.ok(report.failure);
    const file = path.join(workspace, output, 'report.private.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), report);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
    assert.throws(() => runManualTransactions({ workspace, output }), /new exclusive/);
  } finally {
    fs.rmSync(workspace, { force: true, recursive: true });
  }
});

test('manual runner has only the maintained session, manager and transaction implementation in scope', () => {
  assert.deepEqual(production.map(file => file.split('/').pop()), [
    'ActionSession.java', 'ActionSessionManager.java', 'TransactionalUtil.java',
  ]);
  assert.deepEqual(manualTests, ['net.ibizsys.runtime.util.A03ManualTransactionCompletionTest']);
  assert.equal(regressionTests.length, 7);
  assert.ok(regressionTests.includes('net.ibizsys.runtime.util.ActionSessionAfterCommitOutcomeTest'));
});

test('manual output refuses traversal, nested targets and unrelated artifacts', () => {
  assert.equal(privateOutput('/owned', '.artifacts/a03-manual-transaction-20261203-test'),
    '/owned/.artifacts/a03-manual-transaction-20261203-test');
  for (const value of ['../other', '.artifacts/unrelated', '.artifacts/a03-manual-transaction-20261203-test/child']) {
    assert.throws(() => privateOutput('/owned', value));
  }
});
