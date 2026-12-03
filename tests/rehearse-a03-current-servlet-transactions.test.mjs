import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { committedRevision, contract, isolationCommand, limits, parseNamespaceInterfaces, privateOutput, productionSources,
  rehearseCurrentServlet } from '../rehearse-a03-current-servlet-transactions.mjs';

test('current Servlet plan caps the owned cgroup and aggregate without changing HOME', () => {
  const directory = path.join(process.cwd(), '.artifacts/a03-current-servlet-transactions-20261203-test');
  const plan = isolationCommand({ directory, unit: `aibiz-a03-current-servlet-${'a'.repeat(32)}` });
  assert.equal(plan.executable, '/usr/bin/systemd-run');
  assert.equal(limits.cgroupBytes, 576 * 1024 ** 2);
  assert.equal(limits.outerNodeKiB + limits.cgroupBytes / 1024, limits.aggregateKiB);
  assert.equal(limits.perJvmKiB, 384 * 1024);
  for (const flag of ['--unshare-net', '--unshare-pid', '--unshare-user', '--unshare-ipc', '--unshare-uts',
    '--ro-bind', '--die-with-parent', '--property=MemorySwapMax=0', '--property=KillMode=control-group']) {
    assert.ok(plan.args.includes(flag), flag);
  }
  assert.ok(plan.args.includes(`--property=MemoryMax=${limits.cgroupBytes}`));
  assert.ok(plan.args.includes('--max-old-space-size=128'));
  assert.ok(plan.args.includes('--max-semi-space-size=8'));
  assert.ok(!plan.args.some(value => /HOME=/.test(value)));
});

test('source closure requires exact committed seven maintained runtime and Servlet sources', () => {
  assert.equal(contract, 'a03-current-servlet-transactions-v1');
  assert.equal(committedRevision, 'f4a43f2f52d2cdf1ec534279d3578d2f76aedd3d');
  assert.deepEqual(productionSources.map(file => path.basename(file)), [
    'ActionSession.java', 'ActionSessionManager.java', 'TransactionalUtil.java', 'DELogicSession.java',
    'DataEntityRuntime.java', 'AuthorizationFilter.java', 'ServletAppConfig.java',
  ]);
});

test('ordinary Node discovery never starts isolated server or private dependency verification', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'a03-current-servlet-contract-'));
  try {
    fs.mkdirSync(path.join(workspace, '.artifacts'), { mode: 0o700 });
    const output = '.artifacts/a03-current-servlet-transactions-20261203-missing';
    const report = rehearseCurrentServlet({ workspace, output });
    assert.equal(report.status, 'FAILED');
    assert.deepEqual(report.commands, []);
    assert.ok(report.failure);
    assert.equal(report.realIdentityAuthorization, false);
    assert.equal(report.businessHttpAcceptance, false);
    const file = path.join(workspace, output, 'report.private.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), report);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.throws(() => rehearseCurrentServlet({ workspace, output }), /fresh exclusive/);
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});

test('output and unit names cannot select unrelated resources', () => {
  assert.throws(() => privateOutput('/owned', '../other'));
  assert.throws(() => privateOutput('/owned', '.artifacts/unrelated'));
  assert.throws(() => isolationCommand({ directory: '/tmp/unrelated', unit: 'shared-service' }));
  assert.throws(() => privateOutput('/owned', '.artifacts/a03-current-servlet-transactions-20261203-test/child'));
});

test('network interface evidence is parsed from namespace-local proc data', () => {
  const header = 'Inter-| Receive | Transmit\n face |bytes packets |bytes packets\n';
  assert.deepEqual(parseNamespaceInterfaces(header + ' lo: 0 0 0 0\n'), ['lo']);
  assert.deepEqual(parseNamespaceInterfaces(header + ' eth0: 1 1 1 1\n lo: 0 0 0 0\n'), ['eth0', 'lo']);
  assert.throws(() => parseNamespaceInterfaces('lo'));
  assert.throws(() => parseNamespaceInterfaces(header + 'invalid line\n'));
});
