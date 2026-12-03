import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { committedRevision, contract, isolationCommand, limits, privateOutput, productionSources,
  rehearseAbandonedRequests } from '../rehearse-a03-abandoned-request-transactions.mjs';

test('abandonment negative plan preserves reviewed isolation and memory budget', () => {
  const directory = path.join(process.cwd(), '.artifacts/a03-abandoned-request-transactions-20261203-test');
  const plan = isolationCommand({ directory, unit: `aibiz-a03-abandoned-request-${'a'.repeat(32)}` });
  assert.equal(plan.executable, '/usr/bin/systemd-run');
  assert.equal(limits.cgroupBytes, 576 * 1024 ** 2);
  assert.equal(limits.outerNodeKiB + limits.cgroupBytes / 1024, 768 * 1024);
  assert.equal(limits.perJvmKiB, 384 * 1024);
  for (const flag of ['--unshare-net', '--unshare-pid', '--unshare-user', '--unshare-ipc', '--unshare-uts',
    '--ro-bind', '--die-with-parent', '--property=MemorySwapMax=0', '--property=KillMode=control-group']) {
    assert.ok(plan.args.includes(flag));
  }
  assert.ok(plan.args.includes(`--property=MemoryMax=${limits.cgroupBytes}`));
  assert.ok(!plan.args.some(value => /HOME=/.test(value)));
});

test('abandonment source closure stays pinned to the seven reviewed committed sources', () => {
  assert.equal(contract, 'a03-abandoned-request-transactions-v1');
  assert.equal(committedRevision, 'f4a43f2f52d2cdf1ec534279d3578d2f76aedd3d');
  assert.deepEqual(productionSources.map(file => path.basename(file)), [
    'ActionSession.java', 'ActionSessionManager.java', 'TransactionalUtil.java', 'DELogicSession.java',
    'DataEntityRuntime.java', 'AuthorizationFilter.java', 'ServletAppConfig.java',
  ]);
});

test('ordinary Node discovery never runs a negative Servlet server or private JVM verification', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'a03-abandonment-contract-'));
  try {
    fs.mkdirSync(path.join(workspace, '.artifacts'), { mode: 0o700 });
    const output = '.artifacts/a03-abandoned-request-transactions-20261203-missing';
    const report = rehearseAbandonedRequests({ workspace, output });
    assert.equal(report.status, 'FAILED');
    assert.equal(report.acceptance, false);
    assert.deepEqual(report.commands, []);
    assert.ok(report.failure);
    const file = path.join(workspace, output, 'report.private.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), report);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.throws(() => rehearseAbandonedRequests({ workspace, output }), /fresh exclusive/);
  } finally {
    fs.rmSync(workspace, { force: true, recursive: true });
  }
});

test('negative output and unit cannot select old evidence or another service', () => {
  for (const output of ['../other', '.artifacts/unrelated', '.artifacts/a03-current-servlet-transactions-20261203-r2',
    '.artifacts/a03-abandoned-request-transactions-20261203-test/child']) {
    assert.throws(() => privateOutput('/owned', output));
  }
  assert.throws(() => isolationCommand({ directory: '/tmp/other', unit: 'shared-service' }));
});
