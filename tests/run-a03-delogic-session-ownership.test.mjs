import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { baselineSources, contract, ownershipTests, parseOptions, privateOutput, production,
  runDELogicOwnership, testStages } from '../run-a03-delogic-session-ownership.mjs';

test('DELogic runner requires opt-in output and exact local baseline revision', () => {
  assert.equal(contract, 'a03-delogic-session-ownership-v1');
  assert.throws(() => parseOptions([]));
  assert.deepEqual(parseOptions(['--output', 'owned']), { output: 'owned' });
  assert.deepEqual(parseOptions(['--output', 'owned', '--baseline-revision', 'b'.repeat(40)]),
    { output: 'owned', baselineRevision: 'b'.repeat(40) });
  for (const revision of ['HEAD', '7fc57c8b', '--all', 'b'.repeat(39)]) {
    assert.throws(() => parseOptions(['--output', 'owned', '--baseline-revision', revision]));
  }
});

test('ordinary Node discovery preserves failed setup and never starts private JVM work', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'a03-delogic-runner-'));
  try {
    fs.mkdirSync(path.join(workspace, '.artifacts'), { mode: 0o700 });
    const output = '.artifacts/a03-delogic-session-ownership-20261203-missing';
    const report = runDELogicOwnership({ workspace, output });
    assert.equal(report.status, 'FAILED');
    assert.deepEqual(report.commands, []);
    assert.deepEqual(report.gitReads, []);
    assert.ok(report.failure);
    const file = path.join(workspace, output, 'report.private.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), report);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
    assert.throws(() => runDELogicOwnership({ workspace, output }), /new exclusive/);
  } finally {
    fs.rmSync(workspace, { force: true, recursive: true });
  }
});

test('scope permits only the reviewed getter/session pair and reads frozen compatibility sources', () => {
  assert.deepEqual(production.map(file => path.basename(file)), [
    'ActionSession.java', 'ActionSessionManager.java', 'TransactionalUtil.java', 'DataEntityRuntime.java', 'DELogicSession.java',
  ]);
  assert.deepEqual(baselineSources.map(file => path.basename(file)), ['TransactionalUtil.java', 'DELogicSession.java']);
  assert.deepEqual(ownershipTests, ['net.ibizsys.runtime.util.A03DELogicSessionOwnershipTest']);
  assert.deepEqual(testStages.map(stage => stage.name), ['ownership', 'caller', 'manual', 'regression']);
  assert.equal(testStages[0].expected, 22);
  assert.deepEqual(testStages.slice(1).map(stage => stage.expected), [14, 57, 73]);
});

test('DELogic private output refuses traversal, nested targets and unrelated names', () => {
  assert.equal(privateOutput('/owned', '.artifacts/a03-delogic-session-ownership-20261203-run'),
    '/owned/.artifacts/a03-delogic-session-ownership-20261203-run');
  for (const output of ['../other', '.artifacts/unrelated', '.artifacts/a03-delogic-session-ownership-20261203-run/child']) {
    assert.throws(() => privateOutput('/owned', output));
  }
});
