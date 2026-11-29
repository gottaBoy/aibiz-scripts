#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { collectInventory } from './audit-aibiz-docker-inventory.mjs';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;

export const COMPONENTS = Object.freeze([
  {
    id: 'uaa-standalone',
    sourcePath: 'standalone-uaa',
    services: ['ibizlab-uaa-api'],
    buildEvidence: '.artifacts/standalone-uaa-source-runtime/runtime-Cj0kPo/report.json',
    kind: 'maintained-source',
  },
  {
    id: 'task',
    sourcePath: 'task7',
    services: ['task'],
    buildEvidence: 'task7/.artifacts/source-build/source-build.json',
    kind: 'source-image',
  },
  {
    id: 'modeling-backend',
    sourcePath: 'ibiz-service-hub',
    services: ['modelingservice'],
    buildEvidence: 'ibiz-service-hub/scripts/records/backend-local-build-current-20261107.json',
    kind: 'backend-image',
  },
  {
    id: 'plm-backend',
    sourcePath: 'plm/backend',
    services: ['plmservice'],
    buildEvidence: null,
    kind: 'local-image',
  },
  {
    id: 'allinone',
    sourcePath: 'ibiz-service-hub/ibiz-ebsx-runtime',
    services: ['ibiz-ebsx-allinone'],
    buildEvidence: 'ibiz-service-hub/scripts/records/backend-local-build-current-20261107.json',
    kind: 'backend-image',
  },
  {
    id: 'gateway',
    sourcePath: 'ibiz-service-hub/ibiz-ebsx-gateway',
    services: ['ibiz-ebsx-gateway'],
    buildEvidence: 'ibiz-service-hub/scripts/records/backend-local-build-current-20261107.json',
    kind: 'backend-image',
  },
  {
    id: 'plm-frontend',
    sourcePath: 'plm-web',
    services: ['plmweb'],
    buildEvidence: '.artifacts/plm-language-combined-20261121-r1/source-build.json',
    kind: 'frontend-bind',
  },
  {
    id: 'modeling-frontend',
    sourcePath: 'modelingweb/app',
    services: ['modelingweb', 'modelingweb-candidate-central', 'modelingweb-candidate-modeldesign'],
    buildEvidence: null,
    kind: 'frontend-bind',
  },
  {
    id: 'app-framework',
    sourcePath: 'ibiz-app-hub',
    services: ['modelingweb', 'plmweb'],
    buildEvidence: '.artifacts/d01-frontend-source-20261126-r10/report.private.json',
    kind: 'framework-source-build',
  },
  {
    id: 'modeling-plugins',
    sourcePath: 'modelingweb/local-plugins',
    services: ['modeling-plugins'],
    buildEvidence: null,
    kind: 'plugin-image',
  },
  {
    id: 'runtime-model',
    sourcePath: 'modelingweb/local-plugins/runtime-model-next',
    services: ['modelingweb', 'modelingweb-candidate-central', 'modelingweb-candidate-modeldesign'],
    buildEvidence: '.artifacts/runtime-model-source-build/build-20261022-current-v1/report.json',
    kind: 'reconstructed-source-build',
  },
  {
    id: 'native-cli',
    sourcePath: '.artifacts/native-cli-source-build/build-2b86c020-aa9a-4c8c-9245-a8620bff240d/source',
    services: [],
    buildEvidence: '.artifacts/native-cli-source-build/build-2b86c020-aa9a-4c8c-9245-a8620bff240d/report.json',
    kind: 'detached-source-build',
  },
]);

const SOURCE_AUDIT_DEFAULT = '.artifacts/delivery-closeout-20261129-current-byte/report.private.json';
const IMAGE_LOCK_PATH = 'scripts/records/aibiz-runtime-images-20261113.compose.json';
const RETENTION_PATH = 'scripts/records/aibiz-image-retention-20261113.json';
const HTTP_TOOL_PATH = 'scripts/audit-plm-plugin-served-bytes.mjs';
const HTTP_EVIDENCE = Object.freeze({
  'plm-frontend': [
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-zh-desktop/api-documentation-evidence.private.json',
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-en-desktop/api-documentation-evidence.private.json',
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-zh-mobile/api-documentation-evidence.private.json',
    '.artifacts/current-native-api-documentation-20261127-r7/test-results/current-api-documentation--49b58-eserves-refusal-and-cleanup-api-documentation-en-mobile/api-documentation-evidence.private.json',
  ],
  'runtime-model': [
    '.artifacts/runtime-model-next-browser/runtime-model-next-quality-20261006/report.json',
  ],
});

const imagePattern = /^sha256:[a-f0-9]{64}$/;

function childPath(root, value) {
  assert.equal(typeof value, 'string');
  const absolute = resolve(root, value);
  const child = relative(root, absolute);
  assert.ok(child && child !== '..' && !child.startsWith('../'), `Path escapes workspace: ${value}`);
  return absolute;
}

function readFile(root, value) {
  return fs.readFileSync(childPath(root, value));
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

function git(root, repository, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_OPTIONAL_LOCKS: '0',
    LC_ALL: 'C',
  });
  return execFileSync('git', ['-C', repository, '-c', 'core.fsmonitor=false', ...args], {
    env, timeout: 30_000, maxBuffer: 32 * 1024 ** 2, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function currentGitState(root, sourcePath) {
  const source = childPath(root, sourcePath);
  let repository = source;
  while (!fs.existsSync(join(repository, '.git')) && repository !== root) repository = dirname(repository);
  if (repository === root) return { status: 'unavailable', reason: 'no-local-git-repository' };
  const top = resolve(git(root, repository, ['rev-parse', '--show-toplevel']).toString().trim());
  assert.equal(top, repository);
  const prefix = relative(repository, source) || '.';
  const revision = git(root, repository, ['rev-parse', 'HEAD']).toString().trim();
  const tree = git(root, repository, ['rev-parse', 'HEAD^{tree}']).toString().trim();
  const status = git(root, repository, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', prefix]);
  return {
    status: 'observed',
    repository: relative(root, repository),
    prefix,
    revision,
    tree,
    dirty: status.length > 0,
    statusSha256: sha256(status),
  };
}

function sourceStage(root, sourceAudit, component) {
  const row = sourceAudit.components?.find(item => item.component === component.id);
  if (!row || row.source?.status !== 'observed' || !row.source.value) {
    return { status: 'missing', reason: 'source-audit-row-unavailable' };
  }
  const value = row.source.value;
  let liveGit = null;
  if (value.revision && !String(value.repository).includes('maintained-reconstructed')
      && !String(value.repository).includes('pinned-public')) {
    try {
      liveGit = currentGitState(root, component.sourcePath);
    } catch (error) {
      liveGit = { status: 'blocked', errorCode: error.code || 'GIT_READ_FAILED' };
    }
  }
  const drift = liveGit?.status === 'observed'
    && (liveGit.revision !== value.revision || liveGit.statusSha256 !== value.statusSha256);
  const complete = value.inventoryComplete === true;
  const status = drift ? 'contradictory' : complete ? 'proved' : 'missing';
  return {
    status,
    repository: value.repository ?? null,
    sourcePath: value.sourcePath ?? component.sourcePath,
    revision: value.revision ?? null,
    tree: value.tree ?? null,
    dirty: value.dirty ?? null,
    statusSha256: value.statusSha256 ?? null,
    inputFingerprint: value.inputFingerprint ?? null,
    files: value.files ?? 0,
    bytes: value.bytes ?? 0,
    inventoryComplete: complete,
    unreadableInputs: value.unreadable?.length ?? 0,
    missingTrackedFiles: value.missingTrackedPaths?.length ?? 0,
    currentGit: liveGit,
    drift,
    reason: drift ? 'current-head-or-git-status-differs-from-source-audit' : null,
  };
}

function receiptSummary(root, component, source, sourceAuditComponent = null) {
  if (!component.buildEvidence) {
    return { status: 'missing', reason: 'no-retained-build-receipt' };
  }
  const binding = optionalFileBinding(root, component.buildEvidence);
  if (binding.status !== 'observed') return { status: 'missing', ...binding };
  let receipt;
  try {
    receipt = JSON.parse(readFile(root, component.buildEvidence));
  } catch {
    return { status: 'contradictory', ...binding, reason: 'retained-build-receipt-is-not-json' };
  }
  const sourceCommit = receipt.commit ?? receipt.source?.git_commit ?? receipt.source?.commit
    ?? receipt.sourceCommit ?? null;
  const imageIds = [];
  if (typeof receipt.imageId === 'string') imageIds.push(receipt.imageId);
  for (const value of Object.values(receipt.images ?? {})) {
    if (value?.image_id) imageIds.push(value.image_id);
  }
  const independent = receipt.independentReadback?.status === 'observed'
    || sourceAuditComponent?.retainedBuildReceipt?.value?.independentReadback?.status === 'observed';
  const commitMismatch = source.revision && sourceCommit && sourceCommit !== source.revision;
  const sourceFingerprintMismatch = component.id === 'uaa-standalone'
    && receipt.sourceFingerprint && source.inputFingerprint
    && receipt.sourceFingerprint !== source.inputFingerprint;
  let status = 'missing';
  let reason = 'receipt-does-not-bind-current-source';
  if (commitMismatch || sourceFingerprintMismatch) {
    status = 'contradictory';
    reason = commitMismatch
      ? 'receipt-source-commit-differs-from-current-source'
      : 'receipt-source-fingerprint-differs-from-current-maintained-input';
  } else if (sourceCommit && source.revision === sourceCommit && source.dirty === false) {
    status = 'proved';
    reason = null;
  } else if (independent && ['runtime-model', 'native-cli'].includes(component.id)) {
    status = 'proved';
    reason = 'independently-reverified-retained-receipt';
  } else if (component.id === 'app-framework'
      && receipt.status === 'complete-own-source-built-twice-not-published') {
    reason = 'double-build-is-retained-but-current-repository-input-is-not-bound';
  }
  return {
    status,
    ...binding.value,
    contract: receipt.contract ?? null,
    declaredStatus: receipt.status ?? null,
    sourceCommit,
    sourceFingerprint: receipt.sourceFingerprint ?? receipt.inputs?.files?.fingerprint ?? null,
    imageIds: [...new Set(imageIds.filter(value => imagePattern.test(value)))],
    independentReadback: independent,
    acceptedAsCurrentBuild: false,
    reason,
  };
}

function runtimeRows(sourceAudit, component) {
  return (sourceAudit.runtime?.containers ?? [])
    .filter(row => component.services.includes(row.service) || component.services.includes(row.name));
}

function imageStage(sourceAudit, component, build) {
  const rows = runtimeRows(sourceAudit, component);
  if (!rows.length) return { status: 'missing', services: [], reason: 'component-has-no-running-service-binding' };
  const matched = rows.filter(row => row.imageLockMatches === true && row.retainedImage === true);
  const unrecorded = rows.some(row => row.sourceLedger?.provenance === 'unrecorded');
  const status = matched.length === rows.length && !unrecorded ? 'proved' : 'missing';
  return {
    status,
    services: rows.map(row => ({
      name: row.name,
      service: row.service,
      imageId: row.imageId,
      imageLockMatches: row.imageLockMatches === true,
      retainedImage: row.retainedImage === true,
      sourceLedgerMode: row.sourceLedger?.mode ?? null,
      provenance: row.sourceLedger?.provenance ?? null,
      configurationSha256: row.configurationSha256 ?? null,
    })),
    retainedObservationOnly: true,
    acceptedAsCurrentRelease: false,
    reason: status === 'proved'
      ? 'observed-retained-image-lock; does-not-prove-new-publish'
      : 'image-lock-or-source-provenance-is-incomplete',
    buildImageIntersection: (build.imageIds ?? []).filter(imageId =>
      rows.some(row => row.imageId === imageId)),
  };
}

function mountStage(sourceAudit, component, source, build) {
  const rows = (sourceAudit.runtime?.inputs ?? []).filter(row => {
    const path = row.source ?? '';
    if (component.id === 'plm-frontend') return path.endsWith('/plm-web/dist')
      || path.endsWith('/plm-web/public/plugins') || path.endsWith('/plm/model');
    if (component.id === 'modeling-frontend') return path.endsWith('/modelingweb/app/dist')
      || path.endsWith('/modelingweb/start.sh') || path.endsWith('/modelingweb/nginx-local.conf');
    if (component.id === 'app-framework') return false;
    if (component.id === 'modeling-backend') return path.endsWith('/ibizservicerunner-provider.jar');
    if (component.id === 'runtime-model') return path.includes('/native-model-migration/')
      && path.endsWith('/plugins');
    if (component.id === 'modeling-plugins') return path.includes('/native-model-migration/')
      && path.endsWith('/plugins');
    if (component.id === 'allinone') return path.endsWith('/scripts/allinone-entrypoint.sh');
    if (component.id === 'plm-backend') return path.endsWith('/plm/model')
      || path.endsWith('/scripts/modeling-readiness.sh');
    if (component.id === 'task') return path.endsWith('/scripts/task-entrypoint.sh');
    return false;
  });
  if (!rows.length) return { status: 'missing', rows: [], reason: 'no-current-bind-observation-for-component' };
  const summarized = rows.map(row => ({
    container: row.container,
    destination: row.destination,
    source: row.source.replace(`${sourceAudit.workspace ?? ''}/`, ''),
    writable: row.writable,
    measurementStatus: row.measurement?.status ?? 'missing',
    files: row.measurement?.value?.files ?? null,
    bytes: row.measurement?.value?.bytes ?? null,
    fingerprint: row.measurement?.value?.fingerprint ?? null,
  }));
  const blocked = rows.some(row => row.measurement?.status !== 'observed');
  const directCurrentSource = rows.some(row => {
    const path = row.source ?? '';
    return path.endsWith(`/${component.sourcePath}`)
      || path.endsWith(`/${component.sourcePath}/dist`)
      || path.endsWith(`/${component.sourcePath}/public/plugins`);
  });
  let status = blocked ? 'missing' : directCurrentSource ? 'proved' : 'missing';
  let reason = blocked ? 'mount-measurement-budget-or-read-error'
    : directCurrentSource ? null : 'mounted-input-is-derived-or-different-from-current-component-source';
  if (component.id === 'runtime-model' || component.id === 'modeling-plugins') {
    status = 'contradictory';
    reason = 'runtime-mount-points-at-retained-migration-artifact-not-current-local-plugin-source';
  }
  if (component.id === 'plm-backend' && source.dirty) {
    status = 'missing';
    reason = 'model-and-readiness-mounts-observed-but-plm-backend-source-is-not-bound';
  }
  if (component.id === 'modeling-backend' && build.status !== 'proved') {
    status = 'missing';
    reason = 'provider-JAR-mount-observed-without-current-source-build-binding';
  }
  return { status, rows: summarized, reason };
}

function httpStage(root, component) {
  const paths = HTTP_EVIDENCE[component.id] ?? [];
  if (!paths.length) return { status: 'missing', reports: [], reason: 'no-current-served-http-receipt' };
  const reports = paths.map(path => {
    const binding = optionalFileBinding(root, path);
    if (binding.status !== 'observed') return { path, status: 'missing', errorCode: binding.errorCode };
    try {
      const value = JSON.parse(readFile(root, path));
      const accepted = value.contract === 'current-native-api-documentation-v1'
        && value.status === 'PASS-CURRENT-NATIVE-CELL';
      return {
        path,
        ...binding.value,
        contract: value.contract ?? null,
        declaredStatus: value.status ?? null,
        entry: typeof value.entry === 'string' ? value.entry : null,
        resourceBindings: Array.isArray(value.resourceBindings) ? value.resourceBindings.length : 0,
        sourceSnapshotUnavailable: value.source?.sourceSnapshotUnavailable ?? null,
        runtimeReleaseSha256: value.runtimeRelease?.sha256 ?? null,
        acceptedCurrentChain: false,
        status: accepted ? 'proved' : 'missing',
      };
    } catch {
      return { path, ...binding.value, status: 'contradictory', reason: 'http-receipt-is-not-json' };
    }
  });
  const status = reports.every(row => row.status === 'proved') ? 'proved'
    : reports.some(row => row.status === 'contradictory') ? 'contradictory' : 'missing';
  return {
    status,
    reports,
    tool: optionalFileBinding(root, HTTP_TOOL_PATH).value ?? null,
    acceptedCurrentChain: false,
    reason: status === 'proved'
      ? 'served-http-observed-but-source-snapshot-or-current-build-chain-is-not-bound'
      : 'current-served-http-equivalence-is-not-proved',
  };
}

function compareRuntimeSnapshot(sourceAudit, live) {
  const expected = sourceAudit.runtime?.containers ?? [];
  const actual = live?.running?.filter(row => row.kind === 'shared-runtime') ?? [];
  const fields = row => ({
    name: row.name,
    imageId: row.imageId,
    service: row.service ?? row.labels?.['com.docker.compose.service'] ?? null,
    configurationSha256: row.configurationSha256,
  });
  const expectedRows = expected.map(fields).sort((a, b) => a.name.localeCompare(b.name));
  const actualRows = actual.map(fields).sort((a, b) => a.name.localeCompare(b.name));
  const matches = JSON.stringify(expectedRows) === JSON.stringify(actualRows);
  return {
    status: matches ? 'proved' : 'contradictory',
    expectedCount: expectedRows.length,
    actualCount: actualRows.length,
    expected: expectedRows,
    actual: actualRows,
    reason: matches ? null : 'container-image-or-configuration-changed-since-source-audit',
  };
}

function overallStatus(stages) {
  if (Object.values(stages).some(stage => stage.status === 'contradictory')) return 'contradictory';
  return Object.values(stages).every(stage => stage.status === 'proved') ? 'proved' : 'missing';
}

export function auditCurrentBytes({
  workspace = workspaceDefault,
  sourceAuditPath = SOURCE_AUDIT_DEFAULT,
  liveDocker = false,
  dockerInventory = null,
} = {}) {
  workspace = resolve(workspace);
  const sourceAuditBinding = fileBinding(workspace, sourceAuditPath);
  const sourceAudit = JSON.parse(readFile(workspace, sourceAuditPath));
  assert.equal(sourceAudit.contract, 'existing-delivery-closure-readonly-audit-v1');
  assert.equal(sourceAudit.components?.length, COMPONENTS.length);
  const lock = fileBinding(workspace, IMAGE_LOCK_PATH);
  const retention = fileBinding(workspace, RETENTION_PATH);
  const sourceRows = new Map();
  const components = COMPONENTS.map(component => {
    const sourceAuditComponent = sourceAudit.components?.find(item => item.component === component.id);
    const source = sourceStage(workspace, sourceAudit, component);
    sourceRows.set(component.id, source);
    const build = receiptSummary(workspace, component, source, sourceAuditComponent);
    const image = imageStage(sourceAudit, component, build);
    const mount = mountStage(sourceAudit, component, source, build);
    const http = httpStage(workspace, component);
    const stages = { source, build, image, mount, http };
    return {
      component: component.id,
      kind: component.kind,
      sourcePath: component.sourcePath,
      status: overallStatus(stages),
      currentReleaseAccepted: false,
      stages,
    };
  });
  let runtime = {
    status: 'not-requested',
    sourceAuditSnapshot: sourceAudit.runtime?.containers?.length ?? 0,
    currentSnapshot: null,
  };
  if (liveDocker) {
    try {
      const live = dockerInventory ?? collectInventory();
      runtime = { ...compareRuntimeSnapshot(sourceAudit, live), sourceAuditSnapshot: sourceAudit.runtime?.containers?.length ?? 0 };
    } catch (error) {
      runtime = {
        status: 'blocked',
        sourceAuditSnapshot: sourceAudit.runtime?.containers?.length ?? 0,
        currentSnapshot: null,
        reason: error.code || 'DOCKER_READ_ONLY_INSPECTION_FAILED',
      };
    }
  }
  const counts = {
    source: Object.fromEntries(['proved', 'missing', 'contradictory'].map(status =>
      [status, components.filter(row => row.stages.source.status === status).length])),
    build: Object.fromEntries(['proved', 'missing', 'contradictory'].map(status =>
      [status, components.filter(row => row.stages.build.status === status).length])),
    image: Object.fromEntries(['proved', 'missing', 'contradictory'].map(status =>
      [status, components.filter(row => row.stages.image.status === status).length])),
    mount: Object.fromEntries(['proved', 'missing', 'contradictory'].map(status =>
      [status, components.filter(row => row.stages.mount.status === status).length])),
    http: Object.fromEntries(['proved', 'missing', 'contradictory'].map(status =>
      [status, components.filter(row => row.stages.http.status === status).length])),
  };
  return {
    contract: 'd01-d02-current-byte-audit-v1',
    generatedAt: new Date().toISOString(),
    scope: 'read-only-current-source-to-retained-image-mount-and-served-http-binding',
    authorities: {
      sourceAudit: sourceAuditBinding,
      imageLock: lock,
      imageRetention: retention,
      httpTool: optionalFileBinding(workspace, HTTP_TOOL_PATH).value ?? null,
    },
    sourceAudit: {
      path: sourceAuditPath,
      sha256: sourceAuditBinding.sha256,
      generatedAt: sourceAudit.generatedAt ?? null,
      runtimeStatus: sourceAudit.runtime?.status ?? null,
      mountedInputs: sourceAudit.runtime?.inputs?.length ?? 0,
      blockedMountedInputs: sourceAudit.runtime?.inputs
        ?.filter(row => row.measurement?.status !== 'observed').length ?? 0,
    },
    components,
    runtime,
    counts,
    gates: {
      D01: {
        status: 'blocked',
        reason: 'complete current twelve-component recursive build and toolchain closure is absent',
        missingComponents: components.filter(row => row.stages.source.status !== 'proved'
          || row.stages.build.status !== 'proved').map(row => row.component),
      },
      D02: {
        status: 'blocked',
        reason: 'retained image locks and partial mounts do not prove current source-to-served HTTP equivalence',
        missingComponents: components.filter(row => row.status !== 'proved').map(row => row.component),
        runtimeSnapshot: runtime.status,
      },
    },
    acceptedRelease: false,
    oldImageLockIsNewRelease: false,
    dockerMutations: false,
    dependencyDownloads: false,
  };
}

export function publicSummary(report) {
  return {
    contract: report.contract,
    generatedAt: report.generatedAt,
    sourceAudit: report.sourceAudit,
    counts: report.counts,
    components: report.components.map(row => ({
      component: row.component,
      status: row.status,
      currentReleaseAccepted: false,
      stages: Object.fromEntries(Object.entries(row.stages).map(([name, stage]) => [name, {
        status: stage.status,
        reason: stage.reason ?? null,
        revision: stage.revision ?? undefined,
        tree: stage.tree ?? undefined,
        dirty: stage.dirty ?? undefined,
        statusSha256: stage.statusSha256 ?? undefined,
        inputFingerprint: stage.inputFingerprint ?? undefined,
        sourcePath: stage.sourcePath ?? undefined,
        services: stage.services ?? undefined,
        files: stage.files ?? undefined,
        bytes: stage.bytes ?? undefined,
        imageIds: stage.imageIds ?? undefined,
        reports: stage.reports?.map(item => ({
          path: item.path,
          sha256: item.sha256,
          status: item.status,
          declaredStatus: item.declaredStatus,
          sourceSnapshotUnavailable: item.sourceSnapshotUnavailable,
        })) ?? undefined,
      }])),
    })),
    runtime: { status: report.runtime.status, sourceAuditSnapshot: report.runtime.sourceAuditSnapshot,
      expectedCount: report.runtime.expectedCount, actualCount: report.runtime.actualCount },
    gates: report.gates,
    acceptedRelease: false,
    oldImageLockIsNewRelease: false,
    dockerMutations: false,
    dependencyDownloads: false,
  };
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv, strict: true, allowPositionals: false,
    options: {
      'source-audit': { type: 'string', default: SOURCE_AUDIT_DEFAULT },
      output: { type: 'string', default: 'scripts/records/d01-d02-current-byte-audit-20261129.json' },
      'live-docker': { type: 'boolean', default: false },
    },
  });
  const report = auditCurrentBytes({
    sourceAuditPath: values['source-audit'],
    liveDocker: values['live-docker'],
  });
  const output = childPath(workspaceDefault, values.output);
  assert.equal(dirname(output), join(workspaceDefault, 'scripts/records'));
  fs.writeFileSync(output, encode(report), { mode: 0o600, flag: 'wx' });
  const summary = publicSummary(report);
  console.log(encode(summary));
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
