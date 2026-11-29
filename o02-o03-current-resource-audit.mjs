#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  auditMysqlEvidence,
  auditRecoveryPublish,
} from './o02-o03-recovery-publish-audit-20261129.mjs';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const statuses = new Set(['proved', 'missing', 'contradictory']);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const imagePattern = /^sha256:[a-f0-9]{64}$/;

export const LEGACY_PATHS = Object.freeze({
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

export const DEFAULT_PATHS = Object.freeze({
  ...LEGACY_PATHS,
  deliveryReport: '.artifacts/delivery-closeout-20261129-current-byte/report.private.json',
  modelManifest: '.artifacts/plm-no-install-data-provider-20261129-r2/recovery/current-model-manifest.private.json',
  providerJar: 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar',
  startupScript: 'plm-web/start.sh',
  finalSharedCandidate: '.artifacts/plm-final-shared-provider-candidate-20261124-r2/report.private.json',
  finalSharedApply: '.artifacts/plm-publication-deploy-apply-final-shared-20261124-r1/report.private.json',
  sourceFixCandidate: '.artifacts/plm-source-fixes-provider-20261129-r3/report.private.json',
  uaaCandidate: '.artifacts/uaa-person-cache-candidate-20261129-r11/report.private.json',
});

const inside = (root, value) => {
  assert.equal(typeof value, 'string');
  assert.ok(value && !value.includes('\0') && !value.includes('\\') && !isAbsolute(value));
  const absolute = resolve(root, value);
  const child = relative(root, absolute);
  assert.ok(child && child !== '..' && !child.startsWith('../'), `Path escapes workspace: ${value}`);
  return absolute;
};

function binding(root, path, role) {
  try {
    const absolute = inside(root, path);
    const info = fs.lstatSync(absolute);
    assert.ok(info.isFile() && info.nlink === 1 && !info.isSymbolicLink(), `Unsafe input: ${path}`);
    const bytes = fs.readFileSync(absolute);
    return { status: 'proved', role, path, bytes: bytes.length, sha256: sha256(bytes) };
  } catch (error) {
    return { status: 'missing', role, path, errorCode: error.code || 'INPUT_MISSING' };
  }
}

function readJson(root, path, role = 'authority') {
  const file = binding(root, path, role);
  if (file.status !== 'proved') return { file, value: null };
  try {
    return { file, value: JSON.parse(fs.readFileSync(inside(root, path), 'utf8')) };
  } catch (error) {
    return { file: { ...file, status: 'contradictory', reason: error.code || 'INVALID_JSON' }, value: null };
  }
}

function evidence(status, reason, extra = {}) {
  assert.ok(statuses.has(status));
  return { status, reason, ...extra };
}

function legacyPaths(paths) {
  return Object.fromEntries(Object.keys(LEGACY_PATHS).map(key => [key, paths[key] ?? LEGACY_PATHS[key]]));
}

function componentRows(record) {
  return Array.isArray(record?.components) ? record.components : [];
}

function stagesFor(rows) {
  const stages = ['source', 'build', 'image', 'mount', 'http'];
  return Object.fromEntries(stages.map(stage => Object.fromEntries(
    ['proved', 'missing', 'contradictory'].map(status => [
      status, rows.filter(row => row.stages?.[stage]?.status === status).length,
    ]),
  )));
}

function stageStatus(rows, names) {
  const selected = rows.filter(row => names.some(name => row.component === name));
  if (!selected.length) return evidence('missing', 'no-current-component-stage-row');
  const stageRows = selected.flatMap(row => Object.values(row.stages ?? {}));
  if (stageRows.some(row => row.status === 'contradictory')) {
    return evidence('contradictory', 'historical-stage-receipt-retained-with-current-input-drift', {
      components: selected.map(row => row.component),
      stages: stagesFor(selected),
    });
  }
  if (stageRows.length && stageRows.every(row => row.status === 'proved')) {
    return evidence('proved', 'all-declared-component-stages are observed', {
      components: selected.map(row => row.component),
      stages: stagesFor(selected),
    });
  }
  return evidence('missing', 'component-stage-chain-is-incomplete', {
    components: selected.map(row => row.component),
    stages: stagesFor(selected),
  });
}

function auditModelJar(workspace, paths, components) {
  const model = readJson(workspace, paths.modelManifest, 'model-manifest');
  const modelRows = components.filter(row =>
    ['plm-backend', 'plm-frontend', 'modeling-frontend', 'runtime-model'].includes(row.component)
    || JSON.stringify(row.stages?.mount?.rows ?? []).includes('/app/model'));
  const modelMounts = modelRows.flatMap(row => row.stages?.mount?.rows ?? [])
    .filter(row => String(row.destination).includes('/app/model'));
  const modelStatus = model.file.status !== 'proved'
    ? evidence(model.file.status, 'current-model-manifest-is-unavailable', { authority: model.file })
    : modelMounts.some(row => row.measurementStatus === 'observed') && modelRows.some(row =>
      row.stages?.mount?.status === 'contradictory')
      ? evidence('contradictory', 'model-bytes-observed-but-current-source-to-mount-chain-drifted', {
        files: model.value?.files ?? model.value?.fileCount ?? null,
        mounts: modelMounts.length,
        authority: model.file,
      })
      : evidence('missing', 'model-manifest-is-retained-without-current-served-byte-equivalence', {
        authority: model.file,
        mounts: modelMounts.length,
      });

  const jar = binding(workspace, paths.providerJar, 'provider-jar');
  const jarRows = components.flatMap(row => (row.stages?.mount?.rows ?? [])
    .filter(mount => /(?:\.jar|provider)/i.test(String(mount.destination))));
  const jarStatus = jar.status !== 'proved'
    ? jar
    : jarRows.some(row => row.measurementStatus === 'observed')
      ? evidence('contradictory', 'provider-JAR-is-observed-without-a-current-source-build-binding', {
        authority: jar,
        mounts: jarRows.length,
      })
      : evidence('missing', 'provider-JAR-mount-observation-is-unavailable', { authority: jar });
  return { model: modelStatus, jar: jarStatus };
}

function auditStatic(components) {
  return stageStatus(components, ['plm-frontend', 'modeling-frontend', 'app-framework', 'modeling-plugins', 'runtime-model']);
}

function auditConfig(workspace, paths) {
  const runtime = readJson(workspace, paths.runtimeInputs, 'runtime-inputs');
  const lock = readJson(workspace, paths.imageLock, 'image-lock');
  const validRuntime = runtime.value?.contract === 'aibiz-observed-runtime-inputs-v1'
    && runtime.value.status === 'OBSERVED'
    && runtime.value.acceptedRelease === false;
  const validLock = lock.value?.services && typeof lock.value.services === 'object'
    && Object.values(lock.value.services).every(row => imagePattern.test(row?.image));
  if (runtime.file.status !== 'proved' || lock.file.status !== 'proved') {
    return evidence('missing', 'runtime-input-or-image-lock-authority-is-unavailable', {
      runtime: runtime.file, imageLock: lock.file,
    });
  }
  if (!validRuntime || !validLock) {
    return evidence('contradictory', 'configuration-receipt-contract-or-release-flag-is-invalid', {
      runtime: runtime.file, imageLock: lock.file,
    });
  }
  return evidence('proved', 'runtime-inputs-and-image-lock-are observed-only configuration inputs', {
    runtimeInputs: runtime.value.inputs?.length ?? 0,
    services: Object.keys(lock.value.services).length,
    acceptedRelease: false,
    authorities: [runtime.file, lock.file],
  });
}

function auditBindVolume(workspace, paths, base) {
  const runtime = readJson(workspace, paths.deliveryReport, 'delivery-runtime');
  const manifest = readJson(workspace, paths.runtimeInputs, 'runtime-inputs');
  const blocked = runtime.value?.runtime?.blockedMountedInputs ?? manifest.value?.blockedMountedInputs ?? null;
  if (manifest.file.status !== 'proved' || runtime.file.status !== 'proved') {
    return evidence('missing', 'current-bind-volume-observation-is-unavailable', {
      runtime: runtime.file, manifest: manifest.file,
    });
  }
  if (blocked > 0 || base.sourceMount?.components?.some(row =>
    row.stages?.mount?.status === 'contradictory')) {
    return evidence('contradictory', 'bind-inputs-are-observed-but-at-least-one-mount-is-blocked-or-drifted', {
      mountedInputs: runtime.value?.runtime?.mountedInputs ?? manifest.value.inputs?.length ?? 0,
      blockedMountedInputs: blocked,
    });
  }
  return evidence('proved', 'current bind inputs are observed with no blocked mount row', {
    mountedInputs: runtime.value?.runtime?.mountedInputs ?? manifest.value.inputs?.length ?? 0,
    blockedMountedInputs: 0,
  });
}

function auditStartupCopy(workspace, paths, base, components) {
  const prelogin = readJson(workspace, paths.plmStartupReport, 'prelogin-startup');
  const full = readJson(workspace, paths.fullStartupReport, 'full-startup');
  const mcp = readJson(workspace, paths.mcpPersistenceReport, 'mcp-persistence');
  const copies = components.flatMap(row => row.stages?.mount?.rows ?? [])
    .filter(row => /(?:start\.sh|entrypoint|readiness|nginx)/i.test(String(row.destination)));
  const failure = full.value?.status?.startsWith('FAILED-') || mcp.value?.status?.startsWith('FAILED-');
  if (prelogin.file.status !== 'proved' || full.file.status !== 'proved' || mcp.file.status !== 'proved') {
    return evidence('missing', 'startup-copy-or-startup-receipt-is-unavailable', {
      prelogin: prelogin.file, full: full.file, mcp: mcp.file,
    });
  }
  if (failure || base.startup?.fullStartup?.status === 'contradictory') {
    return evidence('contradictory', 'pre-login copy observation retained beside failed full startup', {
      copyRows: copies.length,
      sharedWrites: 0,
      databaseWrites: 0,
      dockerLifecycleRequests: 0,
    });
  }
  return evidence('proved', 'startup copy inputs are observed under bounded pre-login scope', {
    copyRows: copies.length,
    sharedWrites: 0,
    databaseWrites: 0,
    dockerLifecycleRequests: 0,
  });
}

function auditSharedPublish(workspace, paths, base, d01) {
  const lock = readJson(workspace, paths.imageLock, 'image-lock');
  const retention = readJson(workspace, paths.imageRetention, 'image-retention');
  const d02Blocked = d01.value?.gates?.D02?.status === 'blocked' || base.publish?.completeSharedPublishInputSet?.status !== 'proved';
  if (d02Blocked) {
    return evidence('missing', 'D02-blocked-source-to-served-byte-closure-prevents-shared-publish', {
      imageLock: lock.file, retention: retention.file,
      acceptedRelease: false,
    });
  }
  if (lock.file.status !== 'proved' || retention.file.status !== 'proved') {
    return evidence('missing', 'shared-publish-image-authorities-are-unavailable');
  }
  return evidence('proved', 'reviewed shared publish input set is complete', { acceptedRelease: false });
}

function auditRollbackInputs(workspace, paths) {
  const candidates = [
    ['final-shared-candidate', paths.finalSharedCandidate],
    ['source-fixes-candidate', paths.sourceFixCandidate],
    ['uaa-candidate', paths.uaaCandidate],
  ].map(([role, path]) => readJson(workspace, path, role));
  const applied = readJson(workspace, paths.finalSharedApply, 'historical-shared-apply');
  const prepared = candidates.filter(row => row.value && (
    row.value.preparedNotDeployed === true
    || row.value.deployed === false
    || String(row.value.status).includes('NOT-DEPLOYED')));
  const rollback = candidates.filter(row => row.value?.rollback || row.value?.recovery);
  if (!prepared.length && !rollback.length) {
    return evidence('missing', 'no exact candidate or rollback input receipt is available', {
      authorities: candidates.map(row => row.file),
    });
  }
  if (applied.value?.status?.includes('BUSINESS-PENDING')) {
    return evidence('contradictory', 'historical shared apply remains business-pending; rollback authority is not release approval', {
      preparedCandidates: prepared.length,
      rollbackInputs: rollback.length,
      historicalApply: applied.file,
      historicalStatus: applied.value.status,
    });
  }
  return evidence('proved', 'exact prepared candidate and rollback/recovery inputs are retained', {
    preparedCandidates: prepared.length,
    rollbackInputs: rollback.length,
    authorities: candidates.map(row => row.file),
  });
}

function resourceGates(rows, mysql) {
  const byName = new Map(rows.map(row => [row.name, row]));
  const o02Missing = [
    ...(mysql.wholeStack.status === 'proved' ? [] : ['current-whole-stack-persistent-backup-and-restore']),
    ...(mysql.currentSharedDatabase.status === 'proved' ? [] : ['current-shared-database-or-logical-backup']),
    ...(mysql.nonMysqlDurableState.status === 'proved' ? [] : ['Redis-Nacos-ZooKeeper-cache-and-credential-backup']),
  ];
  const o03Missing = [
    ...(byName.get('sharedPublish')?.status === 'proved' ? [] : ['reviewed-complete-shared-publish-input-set']),
    ...(byName.get('rollbackInput')?.status === 'proved' ? [] : ['written-change-window-and-rollback-authority']),
    ...(byName.get('startupCopy')?.status === 'proved' ? [] : ['real-multi-role-bilingual-rollout-and-rollback-smoke']),
    ...(mysql.wholeStack.status === 'proved' ? [] : ['whole-stack-rollback-data-and-permission-readback']),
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

export function auditCurrentResourceMatrix({
  workspace = workspaceDefault,
  paths = DEFAULT_PATHS,
} = {}) {
  workspace = resolve(workspace);
  const effective = { ...DEFAULT_PATHS, ...paths };
  const base = auditRecoveryPublish({ workspace, paths: legacyPaths(effective) });
  const d01 = readJson(workspace, effective.deliveryRecord, 'd01-d02-current-byte-audit');
  const delivery = readJson(workspace, effective.deliveryReport, 'delivery-closeout');
  const components = componentRows(d01.value);
  const modelJar = auditModelJar(workspace, effective, components);
  const mysql = auditMysqlEvidence(workspace, legacyPaths(effective));
  const databaseStatus = mysql.wholeStack.status === 'contradictory'
    ? evidence('contradictory', mysql.wholeStack.reason, {
      boundedOwnedRestore: mysql.backupRestore.status,
      currentSharedDatabase: mysql.currentSharedDatabase.status,
      nonMysqlDurableState: mysql.nonMysqlDurableState.status,
      lifecycleBoundary: mysql.lifecycleBoundary.status,
    })
    : mysql.wholeStack.status === 'missing'
      ? evidence('missing', mysql.wholeStack.reason, {
        boundedOwnedRestore: mysql.backupRestore.status,
        currentSharedDatabase: mysql.currentSharedDatabase.status,
        nonMysqlDurableState: mysql.nonMysqlDurableState.status,
        lifecycleBoundary: mysql.lifecycleBoundary.status,
      })
      : evidence('proved', 'current whole-stack database recovery is proved', { mysql });
  const rows = [
    { name: 'database', category: 'database', ...databaseStatus, mysql },
    { name: 'model', category: 'model', ...modelJar.model },
    { name: 'jar', category: 'jar', ...modelJar.jar },
    { name: 'static', category: 'static', ...auditStatic(components) },
    { name: 'config', category: 'config', ...auditConfig(workspace, effective) },
    { name: 'bindVolume', category: 'bind/volume', ...auditBindVolume(workspace, effective, base) },
    { name: 'startupCopy', category: 'startup copy', ...auditStartupCopy(workspace, effective, base, components) },
    { name: 'sharedPublish', category: 'shared publish', ...auditSharedPublish(workspace, effective, base, d01) },
    { name: 'rollbackInput', category: 'rollback input', ...auditRollbackInputs(workspace, effective) },
  ];
  const authorities = Object.entries(effective).map(([role, path]) => binding(workspace, path, role));
  const contradictions = rows.filter(row => row.status === 'contradictory').map(row => ({
    area: row.name, reason: row.reason,
  }));
  return {
    contract: 'o02-o03-current-resource-audit-v1',
    generatedAt: new Date().toISOString(),
    scope: 'read-only-current-aibiz-resource-matrix-for-o02-o03',
    resourceMatrix: rows,
    counts: Object.fromEntries([...statuses].map(status => [
      status, rows.filter(row => row.status === status).length,
    ])),
    authorities,
    historical: {
      recoveryPublishAudit: base,
      d01D02: d01.file,
      deliveryCloseout: delivery.file,
    },
    contradictions,
    gates: resourceGates(rows, base.mysql),
    acceptedRelease: false,
    wholeStackRestoreAccepted: false,
    sharedPublishAccepted: false,
    dockerMutations: false,
    sharedDatabaseWrites: false,
    sharedCacheWrites: false,
    dependencyDownloads: false,
    readOnly: true,
    limitations: [
      'Bounded owned MySQL receipts do not prove current shared whole-stack recovery.',
      'Observed model/JAR/static/config and bind inputs retain missing or contradictory source-to-served-byte states.',
      'Prepared candidate rollback inputs and historical failures are retained; no release authority is inferred.',
      'Private payloads, credentials, database values, raw logs and Docker state are not copied into this record.',
    ],
  };
}

export function publicSummary(report) {
  return {
    contract: report.contract,
    generatedAt: report.generatedAt,
    counts: report.counts,
    resources: Object.fromEntries(report.resourceMatrix.map(row => [row.name, row.status])),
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
  assert.match(path, /o02-o03-current-resource-audit-[A-Za-z0-9][A-Za-z0-9._-]*\.json$/);
  return path;
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv, strict: true, allowPositionals: false,
    options: { output: { type: 'string' }, help: { type: 'boolean' } },
  });
  if (values.help) {
    console.log('Usage: node scripts/o02-o03-current-resource-audit.mjs --output scripts/records/o02-o03-current-resource-audit-ID.json');
    return 0;
  }
  assert.ok(values.output, 'An explicit records output path is required');
  const output = outputPath(workspaceDefault, values.output);
  const report = auditCurrentResourceMatrix();
  const bytes = Buffer.from(json(report));
  fs.writeFileSync(output, bytes, { mode: 0o600, flag: 'wx' });
  console.log(json({ ...publicSummary(report), output: relative(workspaceDefault, output), reportSha256: sha256(bytes) }));
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); }
  catch {
    console.error('O02/O03 current resource audit refused; no service or shared state was changed.');
    process.exitCode = 1;
  }
}
