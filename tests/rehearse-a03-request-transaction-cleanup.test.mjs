import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { candidateSources, contract, isolationCommand, limits, privateOutput, productionSources,
  rehearseRequestCleanup, unitStages } from '../rehearse-a03-request-transaction-cleanup.mjs';

test('request cleanup runner freezes a two-file candidate and five committed dependencies', () => {
  assert.equal(contract, 'a03-request-transaction-cleanup-v1');
  assert.equal(productionSources.length, 7);
  assert.deepEqual(candidateSources.map(x => path.basename(x)), ['TransactionalUtil.java', 'AuthorizationFilter.java']);
  assert.equal(unitStages[0].expected, 29);
  assert.deepEqual(unitStages.slice(1).map(x => x.expected), [22, 14, 57, 73]);
});
test('candidate rehearsal preserves the namespace and serial JVM resource plan', () => {
  const directory = path.join(process.cwd(), '.artifacts/a03-request-transaction-cleanup-20261203-test');
  const plan = isolationCommand({ directory, unit: `aibiz-a03-request-cleanup-${'a'.repeat(32)}` });
  assert.equal(limits.cgroupBytes, 576 * 1024 ** 2);
  assert.equal(limits.outerNodeKiB + limits.cgroupBytes / 1024, 768 * 1024);
  assert.equal(limits.perJvmKiB, 384 * 1024);
  for (const flag of ['--unshare-net', '--unshare-pid', '--ro-bind', '--property=MemorySwapMax=0',
    '--property=KillMode=control-group']) assert.ok(plan.args.includes(flag));
  assert.ok(plan.args.includes(`--property=MemoryMax=${limits.cgroupBytes}`));
});
test('ordinary Node discovery cannot start a private JVM or Servlet', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'a03-cleanup-contract-'));
  try {
    fs.mkdirSync(path.join(workspace, '.artifacts'), { mode: 0o700 });
    const output = '.artifacts/a03-request-transaction-cleanup-20261203-missing';
    const report = rehearseRequestCleanup({ workspace, output });
    assert.equal(report.status, 'FAILED');
    assert.deepEqual(report.commands, []);
    assert.ok(report.failure);
    const file = path.join(workspace, output, 'report.private.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), report);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.throws(() => rehearseRequestCleanup({ workspace, output }), /fresh exclusive/);
  } finally { fs.rmSync(workspace, { recursive: true, force: true }); }
});
test('candidate output and unit cannot target previous evidence or shared resources', () => {
  for (const output of ['../other', '.artifacts/unrelated', '.artifacts/a03-abandoned-request-transactions-20261203-r2',
    '.artifacts/a03-request-transaction-cleanup-20261203-test/child']) assert.throws(() => privateOutput('/owned', output));
  assert.throws(() => isolationCommand({ directory: '/tmp/other', unit: 'shared-service' }));
});
