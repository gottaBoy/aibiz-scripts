#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { COMPONENTS as D01_COMPONENTS } from './d01-d02-current-byte-audit.mjs';
import { collectInventory } from './audit-aibiz-docker-inventory.mjs';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const imagePattern = /^sha256:[a-f0-9]{64}$/;

export const COMPONENTS = Object.freeze(D01_COMPONENTS.map(component => Object.freeze({
  id: component.id,
  sourcePath: component.sourcePath,
  services: [...component.services],
  buildEvidence: component.buildEvidence,
  kind: component.kind,
})));

export const DEFAULTS = Object.freeze({
  sourceAuditPath: '.artifacts/delivery-closeout-20261129-current-byte/report.private.json',
  imageLockPath: 'scripts/records/aibiz-runtime-images-20261113.compose.json',
  retentionPath: 'scripts/records/aibiz-image-retention-20261113.json',
  outputPath: 'scripts/records/d02-current-byte-binding-audit-20261130.json',
  httpToolPath: 'scripts/audit-plm-plugin-served-bytes.mjs',
});

export const HTTP_EVIDENCE = Object.freeze({
  'plm-frontend': Object.freeze([
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-zh-desktop/api-documentation-evidence.private.json',
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-en-desktop/api-documentation-evidence.private.json',
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-zh-mobile/api-documentation-evidence.private.json',
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-en-mobile/api-documentation-evidence.private.json',
  ]),
  'runtime-model': Object.freeze([
    '.artifacts/runtime-model-next-browser/runtime-model-next-quality-20261006/report.json',
  ]),
});

function safePath(root, value) {
  assert.equal(typeof value, 'string', 'path must be a string');
  assert.ok(value && !isAbsolute(value) && !/[\0\r\n\\]/.test(value), 'UNSAFE_PATH');
  const absolute = resolve(root, value);
  const child = relative(resolve(root), absolute);
  assert.ok(child && child !== '..' && !child.startsWith('../'), 'UNSAFE_PATH');
  return absolute;
}

function readFile(root, value) {
  return fs.readFileSync(safePath(root, value));
}

function fileBinding(root, value) {
  const bytes = readFile(root, value);
  return { path: value, bytes: bytes.length, sha256: sha256(bytes) };
}

function optionalFileBinding(root, value) {
  try {
    return { status: 'observed', value: fileBinding(root, value) };
  } catch (error) {
    return { status: 'missing', errorCode: error.code || 'INPUT_MISSING' };
  }
}

function json(root, path) {
  return JSON.parse(readFile(root, path));
}

function relativePath(root, value) {
  if (typeof value !== 'string') return null;
  if (!isAbsolute(value)) return value;
  const child = relative(root, value);
  return child && !child.startsWith('../') ? child : null;
}

function sourceRows(report, component) {
  return report.components?.filter(row => row.component === component.id) ?? [];
}

function sourceStage(report, component) {
  const rows = sourceRows(report, component);
  if (rows.length !== 1) return { status: 'missing', reason: 'source-audit-row-unavailable' };
  const value = rows[0].source?.value;
  if (rows[0].source?.status !== 'observed' || !value) {
    return { status: 'missing', reason: 'source-audit-source-observation-unavailable' };
  }
  if (!value.inventoryComplete) {
    return {
      status: 'missing',
      reason: 'current-source-inventory-incomplete',
      revision: value.revision ?? null,
      tree: value.tree ?? null,
      dirty: value.dirty ?? null,
      inputFingerprint: value.inputFingerprint ?? null,
      files: value.files ?? null,
      bytes: value.bytes ?? null,
      unreadableInputs: value.unreadable?.length ?? 0,
      missingTrackedFiles: value.missingTrackedPaths?.length ?? 0,
    };
  }
  return {
    status: 'proved',
    repository: value.repository ?? null,
    sourcePath: value.sourcePath ?? component.sourcePath,
    revision: value.revision ?? null,
    tree: value.tree ?? null,
    dirty: value.dirty ?? null,
    statusSha256: value.statusSha256 ?? null,
    inputFingerprint: value.inputFingerprint ?? null,
    files: value.files ?? null,
    bytes: value.bytes ?? null,
    inventoryComplete: true,
  };
}

function receiptSourceCommit(receipt) {
  return receipt?.sourceCommit ?? receipt?.commit ?? receipt?.source?.git_commit
    ?? receipt?.source?.commit ?? null;
}

function receiptFingerprint(receipt) {
  return receipt?.sourceFingerprint ?? receipt?.inputs?.files?.fingerprint
    ?? receipt?.source?.inputFingerprint ?? null;
}

function isExplicitCurrentReceipt(receipt) {
  return receipt?.currentSourceBuild === true
    || receipt?.currentByteBinding === true
    || receipt?.acceptedAsCurrentBuild === true
    || receipt?.binding?.scope === 'current-source';
}

function buildStage(root, component, source, sourceRow) {
  if (!component.buildEvidence) {
    return { status: 'missing', reason: 'no-retained-build-receipt' };
  }
  const binding = optionalFileBinding(root, component.buildEvidence);
  if (binding.status !== 'observed') return { status: 'missing', ...binding };
  let receipt;
  try {
    receipt = JSON.parse(readFile(root, component.buildEvidence));
  } catch {
    return { status: 'contradictory', ...binding.value, reason: 'build-receipt-is-not-json' };
  }
  const sourceCommit = receiptSourceCommit(receipt);
  const sourceFingerprint = receiptFingerprint(receipt);
  const commitMismatch = source.revision && sourceCommit && source.revision !== sourceCommit;
  const fingerprintMismatch = source.inputFingerprint && sourceFingerprint
    && source.inputFingerprint !== sourceFingerprint;
  const imageIds = [];
  if (typeof receipt.imageId === 'string') imageIds.push(receipt.imageId);
  for (const value of Object.values(receipt.images ?? {})) {
    if (typeof value?.image_id === 'string') imageIds.push(value.image_id);
    if (typeof value?.imageId === 'string') imageIds.push(value.imageId);
  }
  const currentReceipt = isExplicitCurrentReceipt(receipt);
  let status = 'missing';
  let reason = 'historical-receipt-is-not-current-build-binding';
  if (commitMismatch || fingerprintMismatch) {
    status = 'contradictory';
    reason = commitMismatch
      ? 'receipt-source-commit-differs-from-current-source'
      : 'receipt-source-fingerprint-differs-from-current-source';
  } else if (currentReceipt && source.status === 'proved'
      && (!sourceCommit || sourceCommit === source.revision)
      && (!sourceFingerprint || sourceFingerprint === source.inputFingerprint)) {
    status = 'proved';
    reason = null;
  } else if (sourceRow?.retainedBuildReceipt?.value?.independentReadback?.status === 'observed') {
    reason = 'independent-readback-is-retained-history-not-current-build-proof';
  }
  return {
    status,
    receipt: binding.value,
    contract: receipt.contract ?? null,
    declaredStatus: receipt.status ?? null,
    sourceCommit,
    sourceFingerprint,
    imageIds: [...new Set(imageIds.filter(value => imagePattern.test(value)))],
    currentReceipt,
    outputFingerprint: receipt.outputFingerprint ?? receipt.artifactFingerprint
      ?? receipt.outputs?.fingerprint ?? null,
    acceptedAsCurrentBuild: status === 'proved',
    reason,
  };
}

function runtimeRows(report, component) {
  return (report.runtime?.containers ?? []).filter(row =>
    component.services.includes(row.service) || component.services.includes(row.name));
}

function imageStage(report, component, build) {
  const rows = runtimeRows(report, component);
  if (!rows.length) return { status: 'missing', services: [], reason: 'no-current-runtime-service-observation' };
  const services = rows.map(row => ({
    name: row.name ?? null,
    service: row.service ?? row.name ?? null,
    imageId: imagePattern.test(row.imageId ?? '') ? row.imageId : null,
    imageLockMatches: row.imageLockMatches === true,
    retainedImage: row.retainedImage === true,
    configurationSha256: row.configurationSha256 ?? null,
  }));
  const mismatch = services.some(row => !row.imageLockMatches || !row.retainedImage);
  if (mismatch) {
    return { status: 'contradictory', services, reason: 'runtime-image-does-not-match-retained-lock' };
  }
  const ids = services.map(row => row.imageId).filter(Boolean);
  const buildMatches = ids.length > 0 && ids.every(id => (build.imageIds ?? []).includes(id));
  if (build.status !== 'proved' || !buildMatches) {
    return {
      status: 'missing',
      services,
      retainedObservationOnly: true,
      currentImageBinding: false,
      reason: build.status !== 'proved'
        ? 'retained-image-id-cannot-prove-current-source-build'
        : 'current-build-receipt-does-not-bind-runtime-image-id',
    };
  }
  return {
    status: 'proved',
    services,
    retainedObservationOnly: false,
    currentImageBinding: true,
    reason: null,
  };
}

function mountMatches(component, input) {
  const path = input.source ?? '';
  if (component.id === 'plm-frontend') {
    return path.endsWith('/plm-web/dist') || path.endsWith('/plm-web/public/plugins')
      || path.endsWith('/plm/model');
  }
  if (component.id === 'modeling-frontend') {
    return path.endsWith('/modelingweb/app/dist') || path.endsWith('/modelingweb/start.sh')
      || path.endsWith('/modelingweb/nginx-local.conf');
  }
  if (component.id === 'modeling-backend') return path.endsWith('/ibizservicerunner-provider.jar');
  if (component.id === 'runtime-model' || component.id === 'modeling-plugins') {
    return path.includes('/native-model-migration/') && path.endsWith('/plugins');
  }
  if (component.id === 'allinone') return path.endsWith('/scripts/allinone-entrypoint.sh');
  if (component.id === 'plm-backend') {
    return path.endsWith('/plm/model') || path.endsWith('/scripts/modeling-readiness.sh');
  }
  if (component.id === 'task') return path.endsWith('/scripts/task-entrypoint.sh');
  return path.endsWith(`/${component.sourcePath}`) || path === component.sourcePath;
}

function mountStage(root, report, component, source, build) {
  const rows = (report.runtime?.inputs ?? []).filter(row => mountMatches(component, row));
  if (!rows.length) return { status: 'missing', rows: [], reason: 'no-current-bind-observation-for-component' };
  const summarized = rows.map(row => ({
    container: row.container ?? null,
    destination: row.destination ?? null,
    source: relativePath(root, row.source),
    writable: row.writable ?? null,
    measurementStatus: row.measurement?.status ?? 'missing',
    files: row.measurement?.value?.files ?? null,
    bytes: row.measurement?.value?.bytes ?? null,
    fingerprint: row.measurement?.value?.fingerprint ?? null,
    currentSourceBinding: row.currentSourceBinding === true,
  }));
  if (rows.some(row => row.measurement?.status !== 'observed')) {
    return { status: 'missing', rows: summarized, reason: 'mount-measurement-missing-or-budgeted' };
  }
  if (component.id === 'runtime-model' || component.id === 'modeling-plugins') {
    return {
      status: 'contradictory',
      rows: summarized,
      reason: 'mount-points-at-retained-migration-artifact-not-current-local-plugin-source',
    };
  }
  const explicit = rows.every(row => row.currentSourceBinding === true);
  const direct = rows.every(row => {
    const path = relativePath(root, row.source) ?? '';
    return path === component.sourcePath || path.endsWith(`/${component.sourcePath}`);
  });
  if (!explicit && !direct) {
    return {
      status: 'missing',
      rows: summarized,
      reason: build.status === 'proved'
        ? 'mount-hash-is-observed-without-current-source-binding'
        : 'mount-observation-cannot-close-before-current-build',
    };
  }
  const fingerprints = summarized.map(row => row.fingerprint).filter(Boolean);
  return {
    status: fingerprints.length === rows.length ? 'proved' : 'missing',
    rows: summarized,
    fingerprint: fingerprints.length === rows.length ? sha256(JSON.stringify(fingerprints.sort())) : null,
    reason: fingerprints.length === rows.length ? null : 'mount-fingerprint-unavailable',
  };
}

function httpStage(root, component, source, build, mount, httpEvidence) {
  const paths = httpEvidence[component.id] ?? [];
  if (!paths.length) return { status: 'missing', reports: [], reason: 'no-current-served-http-receipt' };
  const reports = paths.map(path => {
    const binding = optionalFileBinding(root, path);
    if (binding.status !== 'observed') return { path, status: 'missing', errorCode: binding.errorCode };
    let value;
    try {
      value = JSON.parse(readFile(root, path));
    } catch {
      return { path, ...binding.value, status: 'contradictory', reason: 'http-receipt-is-not-json' };
    }
    const declaredPass = value.contract === 'current-native-api-documentation-v1'
      && value.status === 'PASS-CURRENT-NATIVE-CELL';
    const resources = Number(value.resourceBindings ?? value.resources?.length ?? 0);
    const responseBytes = Number(value.responseBytes ?? value.runtimeRelease?.bytes ?? 0);
    const responseSha256 = value.responseSha256 ?? value.runtimeRelease?.sha256 ?? null;
    const empty = resources === 0 || responseBytes === 0 || !responseSha256;
    const sourceFingerprint = value.currentSourceFingerprint ?? value.source?.inputFingerprint ?? null;
    const buildFingerprint = value.currentBuildFingerprint ?? value.runtimeRelease?.sourceBuildFingerprint ?? null;
    const mountFingerprint = value.currentMountFingerprint ?? null;
    const currentByteBinding = value.currentByteBinding === true
      || (sourceFingerprint && sourceFingerprint === source.inputFingerprint
        && buildFingerprint && buildFingerprint === build.outputFingerprint
        && mountFingerprint && mountFingerprint === mount.fingerprint);
    return {
      path,
      ...binding.value,
      contract: value.contract ?? null,
      declaredStatus: value.status ?? null,
      entry: typeof value.entry === 'string' ? value.entry : null,
      resourceBindings: resources,
      responseBytes,
      responseSha256: typeof responseSha256 === 'string' ? responseSha256 : null,
      sourceSnapshotUnavailable: value.source?.sourceSnapshotUnavailable ?? null,
      currentByteBinding: currentByteBinding === true,
      status: declaredPass && !empty && currentByteBinding ? 'proved' : 'missing',
      reason: empty ? 'empty-http-observation-is-not-current-proof'
        : !declaredPass ? 'http-receipt-contract-or-status-is-not-current'
          : !currentByteBinding ? 'http-bytes-are-not-bound-to-current-source-build-mount'
            : null,
    };
  });
  const status = reports.some(row => row.status === 'contradictory') ? 'contradictory'
    : reports.every(row => row.status === 'proved') ? 'proved' : 'missing';
  return {
    status,
    reports,
    acceptedCurrentBytes: status === 'proved',
    reason: status === 'proved' ? null : reports.find(row => row.reason)?.reason
      ?? 'current-served-http-equivalence-is-not-proved',
  };
}

function overallStatus(stages) {
  if (Object.values(stages).some(stage => stage.status === 'contradictory')) return 'contradictory';
  return Object.values(stages).every(stage => stage.status === 'proved') ? 'proved' : 'missing';
}

function runtimeComparison(sourceAudit, live) {
  const expected = sourceAudit.runtime?.containers ?? [];
  const actual = live?.running?.filter(row => row.kind === 'shared-runtime') ?? [];
  const fields = row => ({
    name: row.name ?? null,
    service: row.service ?? row.labels?.['com.docker.compose.service'] ?? null,
    imageId: row.imageId ?? null,
    configurationSha256: row.configurationSha256 ?? null,
  });
  const left = expected.map(fields).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const right = actual.map(fields).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return {
    status: JSON.stringify(left) === JSON.stringify(right) ? 'proved' : 'contradictory',
    expectedCount: left.length,
    actualCount: right.length,
    reason: JSON.stringify(left) === JSON.stringify(right) ? null : 'runtime-image-or-configuration-drift',
  };
}

export function auditCurrentBinding({
  workspace = workspaceDefault,
  sourceAuditPath = DEFAULTS.sourceAuditPath,
  imageLockPath = DEFAULTS.imageLockPath,
  retentionPath = DEFAULTS.retentionPath,
  httpEvidence = HTTP_EVIDENCE,
  components = COMPONENTS,
  liveDocker = false,
  dockerInventory = null,
} = {}) {
  workspace = resolve(workspace);
  const sourceAuditBinding = fileBinding(workspace, sourceAuditPath);
  const sourceAudit = json(workspace, sourceAuditPath);
  assert.equal(sourceAudit.contract, 'existing-delivery-closure-readonly-audit-v1');
  const imageLockBinding = fileBinding(workspace, imageLockPath);
  const retentionBinding = fileBinding(workspace, retentionPath);
  const imageLock = json(workspace, imageLockPath);
  const retention = json(workspace, retentionPath);
  const rows = components.map(component => {
    const source = sourceStage(sourceAudit, component);
    const sourceRow = sourceRows(sourceAudit, component)[0];
    const build = buildStage(workspace, component, source, sourceRow);
    const image = imageStage(sourceAudit, component, build);
    const mount = mountStage(workspace, sourceAudit, component, source, build);
    const http = httpStage(workspace, component, source, build, mount, httpEvidence);
    const stages = { source, build, image, mount, http };
    return {
      component: component.id,
      kind: component.kind,
      sourcePath: component.sourcePath,
      status: overallStatus(stages),
      currentByteBinding: overallStatus(stages) === 'proved',
      stages,
    };
  });
  let runtime = { status: 'not-requested', expectedCount: sourceAudit.runtime?.containers?.length ?? 0 };
  if (liveDocker) {
    try {
      runtime = runtimeComparison(sourceAudit, dockerInventory ?? collectInventory());
    } catch (error) {
      runtime = { status: 'missing', expectedCount: sourceAudit.runtime?.containers?.length ?? 0,
        reason: error.code || 'DOCKER_READ_ONLY_INSPECTION_FAILED' };
    }
  }
  const counts = Object.fromEntries(['source', 'build', 'image', 'mount', 'http'].map(stage => [
    stage,
    Object.fromEntries(['proved', 'missing', 'contradictory'].map(status => [
      status, rows.filter(row => row.stages[stage].status === status).length,
    ])),
  ]));
  const closed = rows.filter(row => row.currentByteBinding).map(row => row.component);
  return {
    contract: 'd02-current-byte-binding-audit-v1',
    generatedAt: new Date().toISOString(),
    scope: 'read-only-current-source-build-image-mount-served-http-hash-binding',
    authorities: {
      sourceAudit: sourceAuditBinding,
      imageLock: imageLockBinding,
      imageRetention: retentionBinding,
      httpTool: optionalFileBinding(workspace, DEFAULTS.httpToolPath).value ?? null,
      imageLockContract: imageLock.contract ?? null,
      imageRetentionContract: retention.contract ?? null,
    },
    sourceAudit: {
      path: sourceAuditPath,
      sha256: sourceAuditBinding.sha256,
      generatedAt: sourceAudit.generatedAt ?? null,
      runtimeStatus: sourceAudit.runtime?.status ?? null,
      containers: sourceAudit.runtime?.containers?.length ?? 0,
      mountedInputs: sourceAudit.runtime?.inputs?.length ?? 0,
    },
    components: rows,
    runtime,
    counts,
    gates: {
      D02: {
        status: closed.length === rows.length && runtime.status !== 'contradictory' ? 'proved' : 'blocked',
        closedComponents: closed,
        missingComponents: rows.filter(row => !row.currentByteBinding).map(row => row.component),
        reason: closed.length === rows.length
          ? null
          : 'current-source-to-served-byte-chain-is-not-closed-for-every-component',
      },
    },
    acceptedRelease: false,
    currentByteBinding: false,
    oldImageLockIsNewRelease: false,
    historicalReceiptsAcceptedAsCurrent: false,
    emptyHttpAccepted: false,
    dockerMutations: false,
    dependencyDownloads: false,
  };
}

export function publicSummary(report) {
  return {
    contract: report.contract,
    generatedAt: report.generatedAt,
    scope: report.scope,
    authorities: Object.fromEntries(Object.entries(report.authorities).map(([key, value]) => [
      key,
      value && typeof value === 'object'
        ? { path: value.path, bytes: value.bytes, sha256: value.sha256, contract: value.contract }
        : value,
    ])),
    sourceAudit: report.sourceAudit,
    counts: report.counts,
    components: report.components.map(row => ({
      component: row.component,
      status: row.status,
      currentByteBinding: false,
      stages: Object.fromEntries(Object.entries(row.stages).map(([name, stage]) => [
        name,
        {
          status: stage.status,
          reason: stage.reason ?? null,
          revision: stage.revision ?? undefined,
          tree: stage.tree ?? undefined,
          inputFingerprint: stage.inputFingerprint ?? undefined,
          sourceCommit: stage.sourceCommit ?? undefined,
          sourceFingerprint: stage.sourceFingerprint ?? undefined,
          imageIds: stage.imageIds ?? undefined,
          services: stage.services ?? undefined,
          rows: stage.rows?.map(item => ({
            container: item.container,
            destination: item.destination,
            source: item.source,
            measurementStatus: item.measurementStatus,
            files: item.files,
            bytes: item.bytes,
            fingerprint: item.fingerprint,
          })) ?? undefined,
          reports: stage.reports?.map(item => ({
            path: item.path,
            sha256: item.sha256,
            status: item.status,
            reason: item.reason,
            responseBytes: item.responseBytes,
            responseSha256: item.responseSha256,
          })) ?? undefined,
        },
      ])),
    })),
    runtime: {
      status: report.runtime.status,
      expectedCount: report.runtime.expectedCount,
      actualCount: report.runtime.actualCount,
      reason: report.runtime.reason ?? null,
    },
    gates: report.gates,
    acceptedRelease: false,
    currentByteBinding: false,
    oldImageLockIsNewRelease: false,
    historicalReceiptsAcceptedAsCurrent: false,
    emptyHttpAccepted: false,
    dockerMutations: false,
    dependencyDownloads: false,
  };
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      'source-audit': { type: 'string', default: DEFAULTS.sourceAuditPath },
      'image-lock': { type: 'string', default: DEFAULTS.imageLockPath },
      retention: { type: 'string', default: DEFAULTS.retentionPath },
      output: { type: 'string', default: DEFAULTS.outputPath },
      'live-docker': { type: 'boolean', default: false },
    },
  });
  const report = auditCurrentBinding({
    sourceAuditPath: values['source-audit'],
    imageLockPath: values['image-lock'],
    retentionPath: values.retention,
    liveDocker: values['live-docker'],
  });
  const output = safePath(workspaceDefault, values.output);
  assert.equal(dirname(output), join(workspaceDefault, 'scripts/records'));
  fs.writeFileSync(output, encode(report), { mode: 0o600, flag: 'wx' });
  console.log(encode(publicSummary(report)));
  return report.gates.D02.status === 'proved' ? 0 : 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
