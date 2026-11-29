#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { collectInventory } from './audit-aibiz-docker-inventory.mjs';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const hashPattern = /^[a-f0-9]{64}$/;
const imagePattern = /^sha256:[a-f0-9]{64}$/;
const statuses = new Set(['proved', 'missing', 'contradictory']);

export const AUTHORITY_PATHS = Object.freeze({
  mysqlCloseout: '.artifacts/native-mysql-cold-restore-20261106-r2/closeout-v2.json',
  mysqlTwoCenter: '.artifacts/native-mysql-cold-restore-20261106-r2/two-center-final.json',
  mysqlSameCenter: '.artifacts/native-mysql-cold-restore-20261106-r2/same-center-final.json',
  mysqlCleanup: '.artifacts/native-mysql-cold-restore-20261106-r2/cleanup-and-integrity-v2.json',
  deliverySummary: '.artifacts/delivery-closeout-20261129-current-byte/summary.json',
  deliveryRecord: 'scripts/records/d01-d02-current-byte-audit-20261129.json',
  imageLock: 'scripts/records/aibiz-runtime-images-20261113.compose.json',
  imageRetention: 'scripts/records/aibiz-image-retention-20261113.json',
  runtimeInputs: '.artifacts/runtime-inputs-20261114-r1/report.json',
  plmStartupRecord: 'scripts/records/aibiz-plm-startup-20261121.json',
  plmStartupReport: '.artifacts/plm-source-startup-20261121-r4/report.private.json',
  fullStartupReport: '.artifacts/plm-full-startup-hooks-20261129-r26/report.private.json',
  mcpPersistenceReport: '.artifacts/plm-mcp-owned-native-20261129-r8/report.private.json',
});

export const IMPLEMENTATION_INPUTS = Object.freeze([
  'scripts/o02-o03-recovery-publish-audit-20261129.mjs',
  'scripts/owned-mysql-backup-restore.mjs',
  'scripts/mysql-cold-backup-archive.mjs',
  'scripts/runtime-input-manifest.mjs',
  'scripts/audit-aibiz-docker-inventory.mjs',
  'scripts/docs/OWNED-MYSQL-COLD-BACKUP-RESTORE-20261106.md',
  'scripts/docs/DELIVERY-CLOSEOUT-20261123.md',
  'scripts/docs/AIBIZ-RUNTIME-LOCK-20261113.md',
  'scripts/docs/RUNTIME-INPUT-MANIFEST-20261114.md',
]);

const inside = (root, value) => {
  assert.equal(typeof value, 'string');
  assert.ok(!value.includes('\0') && !value.includes('\\') && !isAbsolute(value));
  const absolute = resolve(root, value);
  const child = relative(root, absolute);
  assert.ok(child && child !== '..' && !child.startsWith('../'), `Path escapes workspace: ${value}`);
  return absolute;
};

function regularFile(root, value) {
  const path = inside(root, value);
  const info = fs.lstatSync(path);
  assert.ok(info.isFile() && info.nlink === 1 && !info.isSymbolicLink(), `Unsafe source input: ${value}`);
  return { path, info };
}

export function fileBinding(root, value) {
  const { path, info } = regularFile(root, value);
  const bytes = fs.readFileSync(path);
  assert.equal(bytes.length, info.size);
  return { path: value, bytes: bytes.length, sha256: sha256(bytes) };
}

export function optionalBinding(root, value, role = 'authority') {
  try {
    return { status: 'proved', role, ...fileBinding(root, value) };
  } catch (error) {
    return { status: 'missing', role, path: value, errorCode: error.code || 'INPUT_MISSING' };
  }
}

export function readJson(root, value) {
  const binding = fileBinding(root, value);
  return { binding, value: JSON.parse(fs.readFileSync(inside(root, value), 'utf8')) };
}

function evidence(status, reason, extra = {}) {
  assert.ok(statuses.has(status));
  assert.equal(typeof reason, 'string');
  return { status, reason, ...extra };
}

function contractRow(root, path, contract, role) {
  const input = optionalBinding(root, path, role);
  if (input.status !== 'proved') return input;
  try {
    const parsed = readJson(root, path);
    const actual = parsed.value?.contract;
    if (contract && actual !== contract) {
      return { ...input, status: 'contradictory', reason: `unexpected-contract:${actual ?? 'missing'}` };
    }
    return { ...input, contract: actual ?? null };
  } catch (error) {
    return { ...input, status: 'contradictory', reason: error.code || 'INVALID_JSON' };
  }
}

function bool(value) {
  return value === true;
}

function allTrue(value, names) {
  return names.every(name => value?.[name] === true);
}

export function auditMysqlEvidence(workspace, paths = AUTHORITY_PATHS) {
  const closeout = contractRow(workspace, paths.mysqlCloseout,
    'owned-mysql-cold-backup-restore-closeout-v1', 'mysql-closeout');
  const finals = [paths.mysqlTwoCenter, paths.mysqlSameCenter].map(path =>
    contractRow(workspace, path, null, 'mysql-final'));
  const cleanup = contractRow(workspace, paths.mysqlCleanup, null, 'mysql-cleanup');
  const closeoutValue = closeout.status === 'proved' ? readJson(workspace, paths.mysqlCloseout).value : null;
  const finalValues = finals.map((row, index) =>
    row.status === 'proved' ? readJson(workspace, [paths.mysqlTwoCenter, paths.mysqlSameCenter][index]).value : null);
  const finalPass = finalValues.length === 2 && finalValues.every(value =>
    value?.allPassed === true
    && value?.ownedMysqlBackupRestoreVerified === true
    && value?.nativeCrudAndFreshLoginVerified === true
    && value?.membershipRowsUnchanged === true
    && value?.permissionProjectionUnchanged === true
    && value?.scopedGrantsUnchanged === true
    && value?.originalResourcesUnchanged === true
    && value?.productionBackupRestoreAcceptance === false);
  const ownedPass = closeoutValue
    && closeoutValue.status === 'passed-bounded-owned-cold-backup-restore-and-cleanup'
    && closeoutValue.ownedMysqlBackupRestoreVerified === true
    && closeoutValue.nativeProbeCleanupVerified === true
    && closeoutValue.journaledOwnedDisposalVerified === true
    && closeoutValue.coldRestores === 4
    && closeoutValue.providerRestarts === 4
    && finalPass
    && allTrue(closeoutValue, ['ownedMysqlBackupRestoreVerified', 'nativeProbeCleanupVerified',
      'journaledOwnedDisposalVerified']);
  const lifecycleDrift = closeoutValue?.allPreExistingLifecyclesUnchanged === false
    || (Array.isArray(closeoutValue?.unrelatedLifecycleDrift) && closeoutValue.unrelatedLifecycleDrift.length > 0);
  const wholeStack = closeoutValue?.productionBackupRestoreAcceptance === false
    || finalValues.some(value => value?.productionBackupRestoreAcceptance === false)
    ? evidence('contradictory', 'existing-evidence-explicitly-rejects-whole-stack-production-restore', {
      productionBackupRestoreAcceptance: false,
    })
    : evidence('missing', 'no-current-whole-stack-persistent-backup-and-restore-receipt');
  return {
    scope: 'owned-MySQL-cold-backup-restore-only',
    backupRestore: ownedPass
      ? evidence('proved', 'two-owned-topologies-each-restored-twice-with-archive-and-row-readback', {
        scenarios: finalValues.map(value => value.scenario),
        coldRestores: closeoutValue.coldRestores,
        providerRestarts: closeoutValue.providerRestarts,
        regularFilesPerRestore: finalValues.map(value => value.archives?.[0]?.regularFiles ?? null),
        directoriesPerRestore: finalValues.map(value => value.archives?.[0]?.directories ?? null),
        membershipRowsUnchanged: true,
        scopedGrantsUnchanged: true,
        nativeProbeCleanupVerified: true,
      })
      : evidence(closeout.status === 'missing' ? 'missing' : 'contradictory',
        'owned-MySQL-cold-restore-proof-is-incomplete-or-does-not-match-its-contract'),
    wholeStack,
    currentSharedDatabase: evidence('missing',
      'no-current-shared-database-volume-or-logical-backup-is-bound-to-the-release-input-set'),
    nonMysqlDurableState: evidence('missing',
      'Redis-Nacos-ZooKeeper-cache-and-credential-state-are-outside-the-MySQL-cold-drill'),
    lifecycleBoundary: lifecycleDrift
      ? evidence('contradictory', 'historical-closeout-records-unrelated-lifecycle-drift', {
        unrelatedLifecycleDrift: closeoutValue?.unrelatedLifecycleDrift ?? [],
        allPreExistingLifecyclesUnchanged: false,
      })
      : evidence('missing', 'no-current-whole-host-lifecycle-restore-proof'),
    authorities: [closeout, ...finals, cleanup],
  };
}

function stageCounts(components, stage) {
  return Object.fromEntries(['proved', 'missing', 'contradictory'].map(status => [
    status, components.filter(row => row.stages?.[stage]?.status === status).length,
  ]));
}

export function auditSourceMountEvidence(workspace, paths = AUTHORITY_PATHS) {
  const row = contractRow(workspace, paths.deliveryRecord, 'd01-d02-current-byte-audit-v1', 'source-byte-audit');
  if (row.status !== 'proved') {
    return { status: 'missing', reason: 'current-source-byte-audit-record-unavailable', authority: row };
  }
  const parsed = readJson(workspace, paths.deliveryRecord).value;
  const components = Array.isArray(parsed.components) ? parsed.components : [];
  const stageNames = ['source', 'build', 'image', 'mount', 'http'];
  const counts = Object.fromEntries(stageNames.map(stage => [stage, stageCounts(components, stage)]));
  const required = ['source', 'build', 'image', 'mount', 'http'];
  const sourceBound = components.length === 12
    && required.every(stage => counts[stage].proved > 0)
    && parsed.acceptedRelease === false
    && parsed.gates?.D02?.status === 'blocked';
  return {
    status: sourceBound ? 'proved' : 'missing',
    reason: sourceBound
      ? 'current twelve-component stage matrix is source-bound and remains fail-closed'
      : 'current source-to-build-image-mount-HTTP chain is incomplete',
    authority: { ...row, contract: parsed.contract },
    components: components.map(component => ({
      component: component.component,
      status: component.status,
      stages: Object.fromEntries(stageNames.map(stage => [stage, {
        status: component.stages?.[stage]?.status ?? 'missing',
        reason: component.stages?.[stage]?.reason ?? null,
      }])),
    })),
    counts,
    acceptedRelease: parsed.acceptedRelease === true,
    oldImageLockIsNewRelease: parsed.oldImageLockIsNewRelease === true,
  };
}

function startupEvidence(workspace, paths) {
  const prelogin = optionalBinding(workspace, paths.plmStartupReport, 'prelogin-startup');
  const full = optionalBinding(workspace, paths.fullStartupReport, 'full-startup');
  const mcp = optionalBinding(workspace, paths.mcpPersistenceReport, 'mcp-persistence');
  let preloginValue = null;
  let fullValue = null;
  let mcpValue = null;
  try { if (prelogin.status === 'proved') preloginValue = readJson(workspace, paths.plmStartupReport).value; } catch { /* binding is retained */ }
  try { if (full.status === 'proved') fullValue = readJson(workspace, paths.fullStartupReport).value; } catch { /* binding is retained */ }
  try { if (mcp.status === 'proved') mcpValue = readJson(workspace, paths.mcpPersistenceReport).value; } catch { /* binding is retained */ }
  const preloginPass = preloginValue?.status === 'passed-prelogin-startup-only'
    && preloginValue.sharedDeployment === false
    && preloginValue.businessWritesExecuted === false;
  const fullFailed = fullValue?.status?.startsWith('FAILED-') === true
    && fullValue.preparedNotDeployed === true
    && fullValue.writesToSharedRuntime === 0
    && fullValue.databaseWrites === 0
    && fullValue.sharedCacheOperations === 0
    && fullValue.dockerLifecycleRequests === 0;
  const mcpFailed = mcpValue?.status?.startsWith('FAILED-') === true
    && mcpValue.sharedWrites === 0
    && mcpValue.containerCreated === false
    && mcpValue.imagePulled === false
    && mcpValue.dependenciesDownloaded === false
    && mcpValue.previousReceiptsModified === false;
  return {
    prelogin: preloginPass
      ? evidence('proved', 'pre-login bilingual startup observation only', { sharedDeployment: false })
      : evidence(prelogin.status === 'missing' ? 'missing' : 'contradictory',
        'pre-login startup receipt is absent or does not preserve its bounded contract'),
    fullStartup: fullFailed
      ? evidence('contradictory', 'actual production startup stopped at a missing runtime prerequisite', {
        sharedWrites: 0, databaseWrites: 0, dockerLifecycleRequests: 0,
      })
      : evidence(full.status === 'missing' ? 'missing' : 'contradictory',
        'full startup receipt is absent or not a successful complete startup'),
    mcpPersistence: mcpFailed
      ? evidence('contradictory', 'owned persistence rehearsal failed and is not a release recovery proof', {
        sharedWrites: 0, fullSystemInitialization: mcpValue.fullSystemInitialization === true,
      })
      : evidence(mcp.status === 'missing' ? 'missing' : 'contradictory',
        'MCP persistence receipt is absent or not a bounded failure record'),
    sourceBindings: [prelogin, full, mcp],
  };
}

export function auditPublishScope(workspace, paths = AUTHORITY_PATHS, sourceAudit = null) {
  const lock = contractRow(workspace, paths.imageLock, null, 'image-lock');
  const retention = contractRow(workspace, paths.imageRetention, null, 'image-retention');
  let lockValue = null;
  let retentionValue = null;
  try { if (lock.status === 'proved') lockValue = readJson(workspace, paths.imageLock).value; } catch { /* summarized below */ }
  try { if (retention.status === 'proved') retentionValue = readJson(workspace, paths.imageRetention).value; } catch { /* summarized below */ }
  const services = lockValue?.services && typeof lockValue.services === 'object' ? lockValue.services : {};
  const serviceImageIds = Object.values(services).map(row => row?.image).filter(value => imagePattern.test(value));
  const retainedImages = Array.isArray(retentionValue?.images) ? retentionValue.images : [];
  const lockComplete = Object.keys(services).length === 12
    && Object.values(services).every(row => row?.pull_policy === 'never' && imagePattern.test(row?.image));
  const retentionComplete = retainedImages.length === 18
    && retainedImages.every(row => imagePattern.test(row?.imageId));
  const d02Blocked = sourceAudit?.gates?.D02?.status === 'blocked';
  return {
    lock: lockComplete
      ? evidence('proved', 'retained image lock enumerates twelve shared services', {
        serviceCount: Object.keys(services).length,
        uniqueServiceImageIds: new Set(serviceImageIds).size,
        pullPolicy: 'never',
      })
      : evidence(lock.status === 'missing' ? 'missing' : 'contradictory',
        'image lock is absent or not a complete twelve-service binding'),
    retention: retentionComplete
      ? evidence('proved', 'image retention enumerates eighteen protected local image IDs', {
        imageCount: retainedImages.length,
        roles: Object.fromEntries([...new Set(retainedImages.map(row => row.role))].map(role => [
          role, retainedImages.filter(row => row.role === role).length,
        ])),
        acceptedRelease: retentionValue.acceptedRelease === true,
      })
      : evidence(retention.status === 'missing' ? 'missing' : 'contradictory',
        'image retention is absent or incomplete'),
    completeSharedPublishInputSet: d02Blocked
      ? evidence('missing', 'D02 remains blocked: source-to-artifact-image-mount-served-byte closure is incomplete')
      : evidence('missing', 'no reviewed shared publish input set is bound'),
    rollbackAuthority: evidence('missing',
      'no written shared change window, release owner, on-call and rollback authority is bound'),
    sharedRoleSmoke: evidence('missing',
      'no candidate rollout and rollback real multi-role bilingual service smoke is recorded'),
    acceptedRelease: false,
    imageIds: [...new Set(serviceImageIds)],
    authorities: [lock, retention],
  };
}

export function deriveGates({ mysql, sourceMount, startup, publish }) {
  const o02Missing = [
    ...(mysql.backupRestore.status === 'proved' ? [] : ['bounded-owned-MySQL-backup-restore']),
    ...(mysql.wholeStack.status === 'proved' ? [] : ['current-whole-stack-persistent-backup-and-restore']),
    ...(mysql.currentSharedDatabase.status === 'proved' ? [] : ['current-shared-database-or-logical-backup']),
    ...(mysql.nonMysqlDurableState.status === 'proved' ? [] : ['Redis-Nacos-ZooKeeper-cache-and-credential-backup']),
  ];
  const o03Missing = [
    ...(publish.completeSharedPublishInputSet.status === 'proved' ? [] : ['reviewed-complete-shared-publish-input-set']),
    ...(publish.rollbackAuthority.status === 'proved' ? [] : ['written-change-window-and-rollback-authority']),
    ...(publish.sharedRoleSmoke.status === 'proved' ? [] : ['real-multi-role-bilingual-rollout-and-rollback-smoke']),
    ...(mysql.wholeStack.status === 'proved' ? [] : ['whole-stack-rollback-data-and-permission-readback']),
    ...(sourceMount.status === 'proved' ? [] : ['current-source-build-image-mount-served-byte-chain']),
  ];
  return {
    O02: { status: 'blocked', proved: o02Missing.length === 0, missing: o02Missing },
    O03: { status: 'blocked', proved: o03Missing.length === 0, missing: o03Missing },
    acceptedRelease: false,
    sharedPublishExecuted: false,
    dockerMutations: false,
    sharedDatabaseWrites: false,
    sharedCacheWrites: false,
  };
}

function summarizeContradictions(mysql, sourceMount, startup, publish) {
  return [
    ...(mysql.lifecycleBoundary.status === 'contradictory'
      ? [{ area: 'database', reason: mysql.lifecycleBoundary.reason }] : []),
    ...sourceMount.components.flatMap(component => Object.entries(component.stages)
      .filter(([, row]) => row.status === 'contradictory')
      .map(([stage, row]) => ({ area: `${component.component}.${stage}`, reason: row.reason }))),
    ...(startup.fullStartup.status === 'contradictory'
      ? [{ area: 'startup', reason: startup.fullStartup.reason }] : []),
    ...(startup.mcpPersistence.status === 'contradictory'
      ? [{ area: 'mcp-persistence', reason: startup.mcpPersistence.reason }] : []),
    ...(publish.retention.status === 'proved' && publish.retention.acceptedRelease === false
      ? [{ area: 'publish', reason: 'retention-is-observation-only-and-explicitly-not-an-accepted-release' }] : []),
  ];
}

export function auditRecoveryPublish({
  workspace = workspaceDefault,
  paths = AUTHORITY_PATHS,
  inspect = null,
  implementationInputs = IMPLEMENTATION_INPUTS,
} = {}) {
  workspace = resolve(workspace);
  const sourceMount = auditSourceMountEvidence(workspace, paths);
  const mysql = auditMysqlEvidence(workspace, paths);
  const startup = startupEvidence(workspace, paths);
  const sourceAudit = sourceMount.status === 'proved'
    ? readJson(workspace, paths.deliveryRecord).value : null;
  const publish = auditPublishScope(workspace, paths, sourceAudit);
  const implementation = implementationInputs.map(path => optionalBinding(workspace, path, 'implementation'));
  const authorities = Object.entries(paths).map(([name, path]) =>
    optionalBinding(workspace, path, name));
  const live = inspect
    ? (() => {
      try {
        const inventory = inspect();
        const rows = (inventory.running ?? []).filter(row => row.kind === 'shared-runtime');
        return {
          status: 'proved',
          serviceCount: rows.length,
          imageIds: [...new Set(rows.map(row => row.imageId).filter(value => imagePattern.test(value)))],
          mutationRequests: 0,
        };
      } catch (error) {
        return { status: 'missing', errorCode: error.code || 'READONLY_INSPECT_FAILED', mutationRequests: 0 };
      }
    })()
    : { status: 'not-requested', mutationRequests: 0 };
  const report = {
    contract: 'o02-o03-recovery-publish-source-bound-audit-v1',
    generatedAt: new Date().toISOString(),
    scope: 'read-only-current-aibiz-recovery-and-shared-publish-boundary',
    authorities,
    implementation,
    mysql,
    sourceMount,
    startup,
    publish,
    liveDocker: live,
    contradictions: summarizeContradictions(mysql, sourceMount, startup, publish),
    gates: deriveGates({ mysql, sourceMount, startup, publish }),
    acceptedRelease: false,
    wholeStackRestoreAccepted: false,
    sharedPublishAccepted: false,
    dockerMutations: false,
    sharedDatabaseWrites: false,
    sharedCacheWrites: false,
    dependencyDownloads: false,
    sourceBound: implementation.every(row => row.status === 'proved')
      && authorities.every(row => row.status === 'proved'),
    limitations: [
      'Existing MySQL cold evidence covers owned stopped fixtures only; it is not a current shared whole-stack backup.',
      'Model, JAR, static, config, mount and startup receipts are observations and retain their explicit failed or partial states.',
      'An image lock or healthy service observation does not prove source-to-served-byte equivalence or release approval.',
      'Private backup payloads, credentials, database values and raw logs remain outside this record.',
    ],
  };
  return report;
}

export function publicSummary(report) {
  return {
    contract: report.contract,
    generatedAt: report.generatedAt,
    evidence: {
      mysqlBackupRestore: report.mysql.backupRestore.status,
      wholeStackRestore: report.mysql.wholeStack.status,
      nonMysqlDurableState: report.mysql.nonMysqlDurableState.status,
      sourceBuildImageMountHttp: report.sourceMount.status,
      preloginStartup: report.startup.prelogin.status,
      fullStartup: report.startup.fullStartup.status,
      sharedImageLock: report.publish.lock.status,
      sharedPublishInputSet: report.publish.completeSharedPublishInputSet.status,
      rollbackAuthority: report.publish.rollbackAuthority.status,
    },
    counts: {
      source: report.sourceMount.counts?.source ?? null,
      build: report.sourceMount.counts?.build ?? null,
      image: report.sourceMount.counts?.image ?? null,
      mount: report.sourceMount.counts?.mount ?? null,
      http: report.sourceMount.counts?.http ?? null,
      sharedServices: report.publish.lock.serviceCount ?? 0,
      retainedImages: report.publish.retention.imageCount ?? 0,
    },
    contradictions: report.contradictions,
    gates: report.gates,
    acceptedRelease: false,
    wholeStackRestoreAccepted: false,
    sharedPublishAccepted: false,
    dockerMutations: false,
    sharedDatabaseWrites: false,
    sharedCacheWrites: false,
  };
}

function outputPath(workspace, value) {
  const path = inside(workspace, value);
  assert.equal(dirname(path), join(workspace, 'scripts', 'records'));
  assert.match(path, /o02-o03-recovery-publish-audit-[A-Za-z0-9][A-Za-z0-9._-]*\.json$/);
  return path;
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv, strict: true, allowPositionals: false,
    options: { output: { type: 'string' }, 'live-docker': { type: 'boolean', default: false }, help: { type: 'boolean' } },
  });
  if (values.help) {
    console.log('Usage: node scripts/o02-o03-recovery-publish-audit-20261129.mjs --output scripts/records/o02-o03-recovery-publish-audit-ID.json [--live-docker]');
    return 0;
  }
  assert.ok(values.output, 'An explicit records output path is required');
  const output = outputPath(workspaceDefault, values.output);
  const report = auditRecoveryPublish({ inspect: values['live-docker'] ? collectInventory : null });
  const bytes = Buffer.from(json(report));
  fs.writeFileSync(output, bytes, { mode: 0o600, flag: 'wx' });
  const summary = publicSummary(report);
  console.log(json({ ...summary, output: relative(workspaceDefault, output), reportSha256: sha256(bytes) }));
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); }
  catch {
    console.error('O02/O03 recovery-publish audit refused; details remain private and no service was changed.');
    process.exitCode = 1;
  }
}
