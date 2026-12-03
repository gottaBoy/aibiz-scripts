import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { contract, ownershipTests, parseOptions, privateOutput, production, runtimeSource,
  runTestExecuteOwnership, testStages } from '../run-a03-test-execute-ownership.mjs';

test('testExecute runner is opt-in and its negative control selects only a full local revision', () => {
  assert.equal(contract, 'a03-test-execute-ownership-v1');
  assert.throws(() => parseOptions([]));
  assert.deepEqual(parseOptions(['--output', 'owned']), { output: 'owned' });
  assert.deepEqual(parseOptions(['--output', 'owned', '--baseline-revision', 'a'.repeat(40)]),
    { output: 'owned', baselineRevision: 'a'.repeat(40) });
  for (const revision of ['HEAD', '147bf2a1', '--all', 'a'.repeat(39), 'x'.repeat(40)]) {
    assert.throws(() => parseOptions(['--output', 'owned', '--baseline-revision', revision]));
  }
});

test('ordinary Node discovery retains failed setup without reading seals or launching a JVM', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'a03-test-execute-runner-'));
  try {
    fs.mkdirSync(path.join(workspace, '.artifacts'), { mode: 0o700 });
    const output = '.artifacts/a03-test-execute-ownership-20261203-missing';
    const report = runTestExecuteOwnership({ workspace, output });
    assert.equal(report.status, 'FAILED');
    assert.deepEqual(report.commands, []);
    assert.deepEqual(report.gitReads, []);
    assert.ok(report.failure);
    const file = path.join(workspace, output, 'report.private.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), report);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
    assert.throws(() => runTestExecuteOwnership({ workspace, output }), /new exclusive/);
  } finally {
    fs.rmSync(workspace, { force: true, recursive: true });
  }
});

test('native scope includes the maintained caller and unchanged committed completion dependency', () => {
  assert.deepEqual(production.map(file => path.basename(file)),
    ['ActionSession.java', 'ActionSessionManager.java', 'TransactionalUtil.java', 'DataEntityRuntime.java']);
  assert.equal(production.at(-1), runtimeSource);
  assert.deepEqual(ownershipTests, ['net.ibizsys.runtime.util.A03TestExecuteOwnershipTest']);
  assert.deepEqual(testStages.map(stage => stage.name), ['ownership', 'manual', 'regression']);
  assert.equal(testStages[0].expected, 14);
  assert.deepEqual(testStages.slice(1).map(stage => stage.expected), [57, 73]);
});

test('private output refuses traversal, unrelated names, nested outputs and reuse', () => {
  assert.equal(privateOutput('/owned', '.artifacts/a03-test-execute-ownership-20261203-run'),
    '/owned/.artifacts/a03-test-execute-ownership-20261203-run');
  for (const output of ['../other', '.artifacts/unrelated', '.artifacts/a03-test-execute-ownership-20261203-run/child']) {
    assert.throws(() => privateOutput('/owned', output));
  }
});
