import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  auditMysqlEvidence, auditPublishScope, auditRecoveryPublish, auditSourceMountEvidence,
  deriveGates, publicSummary,
} from '../o02-o03-recovery-publish-audit-20261129.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const image = suffix => `sha256:${String(suffix).repeat(64).slice(0, 64)}`;

function fixture(t) {
  const workspace = fs.mkdtempSync(join(tmpdir(), 'o02-o03-audit-'));
  const paths = {
    mysqlCloseout: 'closeout.json',
    mysqlTwoCenter: 'two-center.json',
    mysqlSameCenter: 'same-center.json',
    mysqlCleanup: 'cleanup.json',
    deliverySummary: 'delivery-summary.json',
    deliveryRecord: 'delivery-record.json',
    imageLock: 'image-lock.json',
    imageRetention: 'retention.json',
    runtimeInputs: 'runtime-inputs.json',
    plmStartupRecord: 'startup-record.json',
    plmStartupReport: 'startup.json',
    fullStartupReport: 'full-startup.json',
    mcpPersistenceReport: 'mcp.json',
  };
  const write = (path, value) => {
    fs.writeFileSync(join(workspace, path), `${JSON.stringify(value, null, 2)}\n`);
  };
  const stage = status => ({ status, reason: status === 'proved' ? null : 'controlled' });
  const components = Array.from({ length: 12 }, (_, index) => ({
    component: `component-${index}`,
    status: 'partial',
    stages: Object.fromEntries(['source', 'build', 'image', 'mount', 'http'].map(name => [name, stage('proved')])),
  }));
  write(paths.mysqlCloseout, {
    contract: 'owned-mysql-cold-backup-restore-closeout-v1',
    status: 'passed-bounded-owned-cold-backup-restore-and-cleanup',
    ownedMysqlBackupRestoreVerified: true,
    nativeProbeCleanupVerified: true,
    journaledOwnedDisposalVerified: true,
    coldRestores: 4,
    providerRestarts: 4,
    productionBackupRestoreAcceptance: false,
    allPreExistingLifecyclesUnchanged: false,
    unrelatedLifecycleDrift: ['/mattermost'],
  });
  const final = scenario => ({
    scenario,
    allPassed: true,
    ownedMysqlBackupRestoreVerified: true,
    nativeCrudAndFreshLoginVerified: true,
    membershipRowsUnchanged: true,
    permissionProjectionUnchanged: true,
    scopedGrantsUnchanged: true,
    originalResourcesUnchanged: true,
    productionBackupRestoreAcceptance: false,
    archives: [{ regularFiles: 2461, directories: 13 }],
  });
  write(paths.mysqlTwoCenter, final('two-center'));
  write(paths.mysqlSameCenter, final('same-center'));
  write(paths.mysqlCleanup, { status: 'passed-owned-cold-recovery-cleanup-and-protected-integrity' });
  write(paths.deliveryRecord, {
    contract: 'd01-d02-current-byte-audit-v1',
    acceptedRelease: false,
    components,
    gates: { D02: { status: 'blocked' } },
  });
  write(paths.deliverySummary, { contract: 'existing-delivery-closure-readonly-audit-v1' });
  write(paths.imageLock, {
    services: Object.fromEntries(Array.from({ length: 12 }, (_, index) => [
      `service-${index}`, { image: image(String(index % 10)), pull_policy: 'never' },
    ])),
  });
  write(paths.imageRetention, {
    acceptedRelease: false,
    images: Array.from({ length: 18 }, (_, index) => ({
      imageId: image(String(index % 10)), role: index < 10 ? 'shared-runtime' : 'development-candidate',
    })),
  });
  write(paths.runtimeInputs, { contract: 'aibiz-observed-runtime-inputs-v1', status: 'OBSERVED' });
  write(paths.plmStartupRecord, { sharedDeployment: false });
  write(paths.plmStartupReport, {
    status: 'passed-prelogin-startup-only', sharedDeployment: false, businessWritesExecuted: false,
  });
  write(paths.fullStartupReport, {
    status: 'FAILED-ACTUAL-PRODUCTION-SERVICERUNTIME', preparedNotDeployed: true,
    writesToSharedRuntime: 0, databaseWrites: 0, sharedCacheOperations: 0, dockerLifecycleRequests: 0,
  });
  write(paths.mcpPersistenceReport, {
    status: 'FAILED-OWNED-PERSISTENCE-REHEARSAL', sharedWrites: 0, containerCreated: false,
    imagePulled: false, dependenciesDownloaded: false, previousReceiptsModified: false,
    fullSystemInitialization: false,
  });
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  return { workspace, paths };
}

test('bounded MySQL restore is proved while whole-stack and non-MySQL recovery stay open', t => {
  const f = fixture(t);
  const report = auditMysqlEvidence(f.workspace, f.paths);
  assert.equal(report.backupRestore.status, 'proved');
  assert.equal(report.backupRestore.coldRestores, 4);
  assert.equal(report.wholeStack.status, 'contradictory');
  assert.equal(report.currentSharedDatabase.status, 'missing');
  assert.equal(report.nonMysqlDurableState.status, 'missing');
  assert.equal(report.lifecycleBoundary.status, 'contradictory');
});

test('source stage matrix remains source-bound without promoting a blocked D02 chain', t => {
  const f = fixture(t);
  const report = auditSourceMountEvidence(f.workspace, f.paths);
  assert.equal(report.status, 'proved');
  assert.equal(report.components.length, 12);
  assert.equal(report.counts.mount.proved, 12);
  assert.equal(report.authority.status, 'proved');
  const gates = deriveGates({
    mysql: auditMysqlEvidence(f.workspace, f.paths),
    sourceMount: report,
    startup: { prelogin: { status: 'proved' } },
    publish: auditPublishScope(f.workspace, f.paths, { gates: { D02: { status: 'blocked' } } }),
  });
  assert.equal(gates.O02.status, 'blocked');
  assert.equal(gates.O03.status, 'blocked');
  assert.equal(gates.acceptedRelease, false);
});

test('retained image lock and image IDs do not become a shared publish approval', t => {
  const f = fixture(t);
  const report = auditPublishScope(f.workspace, f.paths, { gates: { D02: { status: 'blocked' } } });
  assert.equal(report.lock.status, 'proved');
  assert.equal(report.lock.serviceCount, 12);
  assert.equal(report.retention.status, 'proved');
  assert.equal(report.retention.imageCount, 18);
  assert.equal(report.retention.acceptedRelease, false);
  assert.equal(report.completeSharedPublishInputSet.status, 'missing');
  assert.equal(report.rollbackAuthority.status, 'missing');
  assert.equal(report.sharedRoleSmoke.status, 'missing');
});

test('public summary keeps private source details out and preserves explicit blocked flags', t => {
  const f = fixture(t);
  const report = auditRecoveryPublish({ workspace: f.workspace, paths: f.paths });
  const summary = publicSummary(report);
  assert.equal(summary.acceptedRelease, false);
  assert.equal(summary.wholeStackRestoreAccepted, false);
  assert.equal(summary.sharedPublishAccepted, false);
  assert.equal(summary.dockerMutations, false);
  assert.equal(summary.gates.O02.status, 'blocked');
  assert.equal(summary.gates.O03.status, 'blocked');
  assert.equal(JSON.stringify(summary).includes('password'), false);
});

test('live inspect is optional and records no mutation requests', t => {
  const f = fixture(t);
  let calls = 0;
  const report = auditRecoveryPublish({
    workspace: f.workspace,
    paths: f.paths,
    inspect: () => {
      calls++;
      return { running: [{ kind: 'shared-runtime', imageId: image('a') }] };
    },
  });
  assert.equal(calls, 1);
  assert.equal(report.liveDocker.status, 'proved');
  assert.equal(report.liveDocker.serviceCount, 1);
  assert.equal(report.liveDocker.mutationRequests, 0);
});

test('missing authority is fail-closed and cannot be replaced by an empty JSON receipt', t => {
  const f = fixture(t);
  fs.writeFileSync(join(f.workspace, f.paths.imageLock), '{}');
  const report = auditPublishScope(f.workspace, f.paths, { gates: { D02: { status: 'blocked' } } });
  assert.equal(report.lock.status, 'contradictory');
  assert.equal(report.completeSharedPublishInputSet.status, 'missing');
});
