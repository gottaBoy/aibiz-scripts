import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';

import {
  RUNNER_VERSION,
  buildCommandPlan,
  cleanSecuritySources,
  deriveCleanCenterSource,
  focusedTestSources,
  managerTestSources,
  originalCenterTail,
  patchedCenterTail,
  parseArguments,
  parseProcessMemory,
  parseSummary,
  productionSources,
  runA03BackgroundLifecycle,
  validatePrivateOutput,
} from '../run-a03-background-lifecycle.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');

test('A03 runner is opt-in and ordinary import performs no private JVM verification', () => {
  assert.equal(RUNNER_VERSION, 'a03-background-lifecycle-native-v2');
  assert.throws(() => parseArguments([]), /Usage/);
  assert.throws(() => parseArguments(['--run', 'anything']), /explicit opt-in/);
  assert.deepEqual(parseArguments(['--output', 'private']), { output: 'private' });
  assert.deepEqual(parseArguments(['--output', 'private', '--manager-source', 'saved', '--manager-sha256', 'a'.repeat(64)]),
    { output: 'private', managerSource: 'saved', managerSha256: 'a'.repeat(64) });
});

test('clean security derivation changes only the exact default-center tail and leaves cache code untouched', () => {
  const cleanCachePrefix = 'package fixture;\nclass Base {\n  Object getCache() { return originalCache; }\n';
  const head = cleanCachePrefix + originalCenterTail;
  const derived = deriveCleanCenterSource(head);
  assert.equal(derived.source, cleanCachePrefix + patchedCenterTail);
  assert.equal(derived.alreadyCommitted, false);
  assert.deepEqual(derived.patch, { before: originalCenterTail, after: patchedCenterTail });
  assert.equal(derived.source.slice(0, -patchedCenterTail.length), head.slice(0, -originalCenterTail.length));
  assert.equal(derived.source.includes('rewrittenDirtyCache'), false);
  assert.deepEqual(cleanSecuritySources.map(file => path.basename(file)), [
    'SystemAccessManagerBase.java', 'SystemAccessManager.java',
  ]);
  assert.ok(productionSources.every(file => !file.endsWith('/SystemAccessManagerBase.java')
    && !file.endsWith('/SystemAccessManager.java')));
});

test('already committed accessor accepts only the exact known clean tail', () => {
  const clean = 'class Base {\n' + patchedCenterTail;
  const derived = deriveCleanCenterSource(clean);
  assert.equal(derived.source, clean);
  assert.equal(derived.alreadyCommitted, true);
  for (const invalid of [
    clean.replace('defaultDCIdThreadLocal.remove();', 'defaultDCIdThreadLocal.set(null);'),
    clean.replace('return defaultDCIdThreadLocal.get();', 'return "fallback";'),
    clean.replace('public static String getDefaultDCIdOverride()', 'public String getDefaultDCIdOverride()'),
    'class Base {\n  public static String getDefaultDCIdOverride() { return null; }\n' + patchedCenterTail,
    'class Base {\n' + originalCenterTail + '// trailing unknown changes\n',
  ]) {
    assert.throws(() => deriveCleanCenterSource(invalid));
  }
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

test('current process peak comes from complete Linux memory observations and rejects inconsistent evidence', () => {
  assert.deepEqual(parseProcessMemory('Name:\tnode\nVmHWM:\t 210000 kB\nVmRSS:\t 180000 kB\n'),
    { peakRssKiB: 210000, currentRssKiB: 180000 });
  for (const status of [
    '', 'VmHWM:\t210000 kB\n', 'VmRSS:\t180000 kB\n',
    'VmHWM:\t100 kB\nVmRSS:\t101 kB\n',
    'VmHWM:\t0 kB\nVmRSS:\t0 kB\n',
    'VmHWM:\t210000 kB\nVmRSS:\t180000 kB\nVmHWM:\t220000 kB\n',
    'VmHWM:\tunknown kB\nVmRSS:\t180000 kB\n',
  ]) assert.throws(() => parseProcessMemory(status));
});
