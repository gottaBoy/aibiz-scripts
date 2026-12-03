import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';

import {
  RUNNER_VERSION,
  buildCommandPlan,
  focusedTestSources,
  managerTestSources,
  parseArguments,
  parseSummary,
  productionSources,
  runA03BackgroundLifecycle,
  validatePrivateOutput,
} from '../run-a03-background-lifecycle.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');

test('A03 runner is opt-in and ordinary import performs no private JVM verification', () => {
  assert.equal(RUNNER_VERSION, 'a03-background-lifecycle-native-v1');
  assert.throws(() => parseArguments([]), /Usage/);
  assert.throws(() => parseArguments(['--run', 'anything']), /explicit opt-in/);
  assert.equal(parseArguments(['--output', 'private']), 'private');
});

test('A03 plan binds maintained manager dependency tests and bounded JVM commands', () => {
  const plan = buildCommandPlan(workspace);
  assert.ok(productionSources.some(file => file.endsWith('/ActionSessionManager.java')));
  assert.deepEqual(managerTestSources.map(file => path.basename(file)), [
    'ActionSessionOwnedScopeTest.java',
    'ActionSessionManagerNestedTest.java',
    'ActionSessionRequiresNewTest.java',
    'ActionSessionManagerExecutionTest.java',
    'ActionSessionManagerCleanupTest.java',
  ]);
  assert.equal(focusedTestSources.length, 4);
  assert.deepEqual(plan.jvmCaps.slice(0, 2), ['-Xmx192m', '-XX:MaxMetaspaceSize=96m']);
  assert.ok(plan.jvmCaps.includes('-XX:ActiveProcessorCount=2'));
  assert.ok(plan.compileCaps.every(value => value.startsWith('-J')));
  assert.equal(plan.java, path.join(workspace, '.artifacts/local-java-toolchain-20261122-r1/openjdk/bin/java'));
  assert.ok(plan.guard.endsWith('/offline-network-guard'));
});

test('private output validation refuses existing, outside and malformed targets', () => {
  const valid = validatePrivateOutput(workspace, '.artifacts/a03-background-lifecycle-20261203-contract-probe');
  assert.equal(valid, path.join(workspace, '.artifacts/a03-background-lifecycle-20261203-contract-probe'));
  for (const invalid of [
    '.artifacts/a03-background-lifecycle-contract-probe/child',
    'tmp/a03-background-lifecycle-20261203-r1',
    '.artifacts/other-output',
    '.artifacts/a03-background-lifecycle-20261203',
  ]) {
    assert.throws(() => validatePrivateOutput(workspace, invalid));
  }
});

test('failed setup retains an exclusive private report without launching a JVM', () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'a03-runner-contract-'));
  try {
    fs.mkdirSync(path.join(fixture, '.artifacts'), { mode: 0o700 });
    const output = '.artifacts/a03-background-lifecycle-20261203-missing-input';
    const report = runA03BackgroundLifecycle({ workspace: fixture, output });
    assert.equal(report.status, 'FAILED_SETUP_OR_COMPILE');
    assert.equal(report.commands.length, 0);
    assert.equal(report.failure.name, 'Error');
    const reportFile = path.join(fixture, output, 'report.private.json');
    assert.equal(fs.statSync(reportFile).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(reportFile)).mode & 0o777, 0o700);
    assert.deepEqual(JSON.parse(fs.readFileSync(reportFile)), report);
    assert.throws(() => runA03BackgroundLifecycle({ workspace: fixture, output }), /already exists/);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test('JUnit summary rejects missing success evidence and retains failures', () => {
  assert.deepEqual(parseSummary(''), {
    testsFound: null, testsSuccessful: null, testsFailed: null, testsSkipped: null, testsAborted: null,
  });
  assert.deepEqual(parseSummary('22 tests found 21 tests successful 1 tests failed 0 tests skipped 0 tests aborted'), {
    testsFound: 22, testsSuccessful: 21, testsFailed: 1, testsSkipped: 0, testsAborted: 0,
  });
});
