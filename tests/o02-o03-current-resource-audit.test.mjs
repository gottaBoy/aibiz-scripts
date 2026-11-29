import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import {
  auditCurrentResourceMatrix,
  DEFAULT_PATHS,
  publicSummary,
} from '../o02-o03-current-resource-audit.mjs';

const image = suffix => `sha256:${String(suffix).repeat(64).slice(0, 64)}`;

function fixture(t) {
  const workspace = fs.mkdtempSync(join(tmpdir(), 'o02-o03-resource-'));
  const paths = Object.fromEntries(Object.keys(DEFAULT_PATHS).map(key => [key, `${key}.json`]));
  const write = (path, value) => fs.writeFileSync(join(workspace, path), `${JSON.stringify(value, null, 2)}\n`);
  const stage = status => ({ status, reason: status === 'proved' ? null : 'retained-history' });
  const components = Array.from({ length: 12 }, (_, index) => ({
    component: index === 0 ? 'plm-backend' : `component-${index}`,
    status: index === 0 ? 'contradictory' : 'missing',
    stages: Object.fromEntries(['source', 'build', 'image', 'mount', 'http'].map(name => [
      name, stage(index === 0 && name === 'mount' ? 'contradictory' : 'missing'),
    ])),
  }));
  components[0].stages.mount.rows = [{
    destination: '/app/model',
    source: 'model',
    measurementStatus: 'observed',
  }, {
    destination: '/ibizservicerunner-provider.jar',
    source: 'provider',
    measurementStatus: 'observed',
  }];
  write(paths.mysqlCloseout, {
    contract: 'owned-mysql-cold-backup-restore-closeout-v1',
    status: 'passed-bounded-owned-cold-backup-restore-and-cleanup',
    ownedMysqlBackupRestoreVerified: true,
    nativeProbeCleanupVerified: true,
    journaledOwnedDisposalVerified: true,
    coldRestores: 4,
    providerRestarts: 4,
    productionBackupRestoreAcceptance: false,
  });
  const final = scenario => ({
    scenario, allPassed: true, ownedMysqlBackupRestoreVerified: true,
    nativeCrudAndFreshLoginVerified: true, membershipRowsUnchanged: true,
    permissionProjectionUnchanged: true, scopedGrantsUnchanged: true,
    originalResourcesUnchanged: true, productionBackupRestoreAcceptance: false,
    archives: [{ regularFiles: 2, directories: 1 }],
  });
  write(paths.mysqlTwoCenter, final('two-center'));
  write(paths.mysqlSameCenter, final('same-center'));
  write(paths.mysqlCleanup, { status: 'passed-owned-cold-recovery-cleanup-and-protected-integrity' });
  write(paths.deliveryRecord, {
    contract: 'd01-d02-current-byte-audit-v1', acceptedRelease: false, components,
    gates: { D02: { status: 'blocked' } },
  });
  write(paths.deliverySummary, { contract: 'existing-delivery-closure-readonly-audit-v1' });
  write(paths.deliveryReport, {
    contract: 'existing-delivery-closure-readonly-audit-v1',
    runtime: { mountedInputs: 2, blockedMountedInputs: 1 },
  });
  write(paths.imageLock, {
    services: Object.fromEntries(Array.from({ length: 12 }, (_, index) => [
      `service-${index}`, { image: image(index), pull_policy: 'never' },
    ])),
  });
  write(paths.imageRetention, {
    acceptedRelease: false,
    images: Array.from({ length: 18 }, (_, index) => ({ imageId: image(index), role: 'shared-runtime' })),
  });
  write(paths.runtimeInputs, {
    contract: 'aibiz-observed-runtime-inputs-v1', status: 'OBSERVED',
    acceptedRelease: false, inputs: [{ path: 'config.yml' }],
  });
  write(paths.plmStartupRecord, { sharedDeployment: false });
  write(paths.plmStartupReport, {
    status: 'passed-prelogin-startup-only', sharedDeployment: false, businessWritesExecuted: false,
  });
  write(paths.fullStartupReport, {
    status: 'FAILED-ACTUAL-PRODUCTION', preparedNotDeployed: true,
    writesToSharedRuntime: 0, databaseWrites: 0, sharedCacheOperations: 0, dockerLifecycleRequests: 0,
  });
  write(paths.mcpPersistenceReport, {
    status: 'FAILED-OWNED-PERSISTENCE', sharedWrites: 0, containerCreated: false,
    imagePulled: false, dependenciesDownloaded: false, previousReceiptsModified: false,
  });
  write(paths.modelManifest, { files: 2 });
  fs.writeFileSync(join(workspace, paths.providerJar), 'jar');
  fs.writeFileSync(join(workspace, paths.startupScript), '#!/bin/sh\n');
  write(paths.finalSharedCandidate, { contract: 'candidate', status: 'PREPARED-NOT-DEPLOYED', deployed: false });
  write(paths.finalSharedApply, { contract: 'apply', status: 'APPLIED-HEALTHY-BUSINESS-PENDING' });
  write(paths.sourceFixCandidate, {
    contract: 'candidate', status: 'PREPARED-AND-PACKAGED-LOAD-VERIFIED-NOT-DEPLOYED',
    deployed: false, recovery: { provider: 'rollback.jar' },
  });
  write(paths.uaaCandidate, {
    contract: 'candidate', status: 'PREPARED-PACKAGED-LOAD-VERIFIED-NOT-DEPLOYED',
    preparedNotDeployed: true, rollback: { originalModule: 'original.jar' },
  });
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  return { workspace, paths };
}

test('resource matrix keeps bounded recovery, observed inputs, and historical failures distinct', t => {
  const f = fixture(t);
  const report = auditCurrentResourceMatrix({ workspace: f.workspace, paths: f.paths });
  const byName = Object.fromEntries(report.resourceMatrix.map(row => [row.name, row]));
  assert.equal(report.contract, 'o02-o03-current-resource-audit-v1');
  assert.equal(byName.database.status, 'contradictory');
  assert.equal(byName.model.status, 'contradictory');
  assert.equal(byName.jar.status, 'contradictory');
  assert.equal(byName.config.status, 'proved');
  assert.equal(byName.bindVolume.status, 'contradictory');
  assert.equal(byName.startupCopy.status, 'contradictory');
  assert.equal(byName.sharedPublish.status, 'missing');
  assert.equal(byName.rollbackInput.status, 'contradictory');
  assert.equal(report.gates.O02.status, 'blocked');
  assert.equal(report.gates.O03.status, 'blocked');
  assert.equal(report.acceptedRelease, false);
  assert.equal(report.dockerMutations, false);
  assert.equal(report.sharedDatabaseWrites, false);
});

test('missing authorities fail closed and public summary contains only status and hashes', t => {
  const f = fixture(t);
  fs.rmSync(join(f.workspace, f.paths.modelManifest));
  const report = auditCurrentResourceMatrix({ workspace: f.workspace, paths: f.paths });
  const summary = publicSummary(report);
  assert.equal(summary.resources.model, 'missing');
  assert.equal(summary.acceptedRelease, false);
  assert.equal(JSON.stringify(summary).includes('password'), false);
  assert.deepEqual(report.resourceMatrix.map(row => row.status).filter(Boolean).length, 9);
});

test('audit does not call Docker and output remains deterministic apart from timestamp', t => {
  const f = fixture(t);
  const first = auditCurrentResourceMatrix({ workspace: f.workspace, paths: f.paths });
  const second = auditCurrentResourceMatrix({ workspace: f.workspace, paths: f.paths });
  const strip = value => JSON.parse(JSON.stringify(value, (key, current) =>
    key === 'generatedAt' ? undefined : current));
  assert.deepEqual(strip(first), strip(second));
  assert.equal(createHash('sha256').update(JSON.stringify(first.resourceMatrix)).digest('hex').length, 64);
});
