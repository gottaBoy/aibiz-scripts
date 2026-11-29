#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const statuses = new Set(['proved', 'missing', 'contradictory']);
const imagePattern = /^sha256:[a-f0-9]{64}$/;

export const COMPONENTS = Object.freeze([
  'uaa-standalone', 'task', 'modeling-backend', 'plm-backend', 'allinone', 'gateway',
  'plm-frontend', 'modeling-frontend', 'app-framework', 'modeling-plugins',
  'runtime-model', 'native-cli',
]);

export const DEFAULT_PATHS = Object.freeze({
  sourceReceipt: '.artifacts/delivery-closeout-20261129-current-byte/report.private.json',
  buildReceipt: 'scripts/records/d02-current-byte-binding-audit-20261130.json',
  imageLock: 'scripts/records/aibiz-runtime-images-20261113.compose.json',
  imageRetention: 'scripts/records/aibiz-image-retention-20261113.json',
  cleanHostReceipt: '.artifacts/o01-clean-host-rebuild-20261130/report.json',
  toolchainReceipt: '.artifacts/o01-clean-host-rebuild-20261130/toolchain.json',
  dependencyReceipt: '.artifacts/o01-clean-host-rebuild-20261130/dependencies.json',
  offlineReplayReceipt: '.artifacts/o01-clean-host-rebuild-20261130/offline-replay.json',
});

function safePath(root, value) {
  assert.equal(typeof value, 'string');
  assert.ok(value && !value.includes('\0') && !value.includes('\\') && !isAbsolute(value),
    `Unsafe O01 evidence path: ${value}`);
  const absolute = resolve(root, value);
  const child = relative(root, absolute);
  assert.ok(child && child !== '..' && !child.startsWith('../'), `Path escapes workspace: ${value}`);
  return absolute;
}

function bind(root, path, role) {
  try {
    const absolute = safePath(root, path);
    const info = fs.lstatSync(absolute);
    assert.ok(info.isFile() && info.nlink === 1 && !info.isSymbolicLink(), `Unsafe input: ${path}`);
    const bytes = fs.readFileSync(absolute);
    return { status: 'proved', role, path, bytes: bytes.length, sha256: sha256(bytes) };
  } catch (error) {
    return { status: 'missing', role, path, errorCode: error.code || 'INPUT_MISSING' };
  }
}

function readJson(root, path, role) {
  const file = bind(root, path, role);
  if (file.status !== 'proved') return { file, value: null };
  try {
    return { file, value: JSON.parse(fs.readFileSync(safePath(root, path), 'utf8')) };
  } catch (error) {
    return {
      file: { ...file, status: 'contradictory', reason: error.code || 'INVALID_JSON' },
      value: null,
    };
  }
}

function evidence(status, reason, extra = {}) {
  assert.ok(statuses.has(status));
  return { status, reason, ...extra };
}

function statusFromReceipt(receipt, {
  contract, completeKeys = [], forbiddenKeys = [], role, missingReason, contradictoryReason,
} = {}) {
  if (receipt.file.status !== 'proved') return evidence(receipt.file.status, missingReason, { authority: receipt.file });
  if (!receipt.value || (contract && receipt.value.contract !== contract)) {
    return evidence('contradictory', contradictoryReason, { authority: receipt.file });
  }
  const missing = completeKeys.filter(key => receipt.value[key] !== true);
  const forbidden = forbiddenKeys.filter(key => receipt.value[key] === true);
  if (forbidden.length) {
    return evidence('contradictory', `${role}-receipt-declares-disallowed-shortcut`, {
      authority: receipt.file, forbidden,
    });
  }
  if (missing.length) {
    return evidence('missing', missingReason, { authority: receipt.file, missing });
  }
  return evidence('proved', null, { authority: receipt.file });
}

function sourceStatus(sourceReceipt, component) {
  const row = sourceReceipt.value?.components?.find(item => item.component === component);
  if (!row || row.source?.status !== 'observed' || !row.source.value) {
    return evidence('missing', 'source-receipt-row-unavailable', { component });
  }
  const value = row.source.value;
  if (value.inventoryComplete !== true) {
    return evidence('missing', 'current-source-inventory-is-incomplete', {
      component, files: value.files ?? null, unreadableInputs: value.unreadable?.length ?? 0,
      missingTrackedFiles: value.missingTrackedPaths?.length ?? 0,
    });
  }
  return evidence('proved', 'current-source-inventory-observed', {
    component, repository: value.repository ?? null, sourcePath: value.sourcePath ?? null,
    revision: value.revision ?? null, tree: value.tree ?? null,
    dirty: value.dirty ?? null, inputFingerprint: value.inputFingerprint ?? null,
    files: value.files ?? null, bytes: value.bytes ?? null,
  });
}

function componentStage(buildReceipt, component, stage) {
  const row = buildReceipt.value?.components?.find(item => item.component === component);
  if (!row) return evidence('missing', `current-${stage}-receipt-row-unavailable`, { component });
  const stageRow = row.stages?.[stage];
  if (!stageRow) return evidence('missing', `current-${stage}-stage-is-unavailable`, { component });
  if (stageRow.status === 'contradictory') {
    return evidence('contradictory', stageRow.reason || `current-${stage}-stage-is-contradictory`, {
      component, receiptStatus: stageRow.status,
    });
  }
  if (stageRow.status !== 'proved') {
    return evidence('missing', stageRow.reason || `current-${stage}-stage-is-incomplete`, {
      component, receiptStatus: stageRow.status,
    });
  }
  return evidence('proved', `current-${stage}-binding-observed-but-offline-replay-unverified`, {
    component, receiptStatus: stageRow.status, acceptedAsOfflineRebuild: false,
  });
}

function stageCounts(components, stage) {
  return Object.fromEntries([...statuses].map(status => [
    status, components.filter(row => row.stages[stage].status === status).length,
  ]));
}

function overallStageStatus(rows) {
  if (rows.some(row => row.status === 'contradictory')) return 'contradictory';
  return rows.every(row => row.status === 'proved') ? 'proved' : 'missing';
}

function auditCleanHost(workspace, paths) {
  const receipt = readJson(workspace, paths.cleanHostReceipt, 'clean-host');
  return statusFromReceipt(receipt, {
    contract: 'o01-clean-host-v1',
    completeKeys: ['disposable', 'noPreinstalledDependencies', 'networkDisabled', 'destroyedAfterEvidence'],
    role: 'clean-host',
    missingReason: 'clean-host-receipt-is-missing-or-incomplete',
    contradictoryReason: 'clean-host-receipt-contract-is-invalid',
  });
}

function auditToolchain(workspace, paths) {
  const receipt = readJson(workspace, paths.toolchainReceipt, 'toolchain');
  return statusFromReceipt(receipt, {
    contract: 'o01-toolchain-v1',
    completeKeys: ['pinned', 'offline', 'recursiveSourceClosure', 'allComponentsCovered'],
    forbiddenKeys: ['coreOnlyCompilation'],
    role: 'toolchain',
    missingReason: 'pinned-toolchain-or-recursive-source-closure-is-unavailable',
    contradictoryReason: 'toolchain-receipt-contract-is-invalid',
  });
}

function auditDependencies(workspace, paths, sourceReceipt) {
  const receipt = readJson(workspace, paths.dependencyReceipt, 'dependency-closure');
  if (receipt.file.status === 'missing' && sourceReceipt.value?.ledger) {
    const ledger = sourceReceipt.value.ledger;
    const cached = Number(ledger.cachedDependencies ?? ledger.cachedDependencyCount ?? 0);
    const recursive = ledger.recursiveDependencyClosure === true;
    if (cached > 0 || recursive === false) {
      return evidence('contradictory', 'cached-dependencies-or-nonrecursive-ledger-cannot-prove-offline-closure', {
        authority: sourceReceipt.file, cachedDependencies: cached, recursiveDependencyClosure: recursive,
      });
    }
  }
  return statusFromReceipt(receipt, {
    contract: 'o01-dependency-closure-v1',
    completeKeys: ['recursiveSourceClosure', 'offlineBundle', 'allComponentsCovered', 'licensesBound'],
    forbiddenKeys: ['cacheOnly', 'prebuiltOnly'],
    role: 'dependency-closure',
    missingReason: 'recursive-offline-dependency-closure-is-missing',
    contradictoryReason: 'dependency-receipt-contract-is-invalid',
  });
}

function auditImages(workspace, paths) {
  const lock = readJson(workspace, paths.imageLock, 'image-lock');
  const retention = readJson(workspace, paths.imageRetention, 'image-retention');
  if (lock.file.status !== 'proved' || retention.file.status !== 'proved') {
    return evidence('missing', 'image-lock-or-retention-authority-is-unavailable', {
      imageLock: lock.file, imageRetention: retention.file,
    });
  }
  const services = lock.value?.services;
  const images = retention.value?.images;
  const validLock = services && typeof services === 'object'
    && Object.values(services).every(row => imagePattern.test(row?.image));
  const historical = retention.value?.acceptedRelease === false
    && retention.value?.date === '2026-11-13';
  if (!validLock || !Array.isArray(images)) {
    return evidence('contradictory', 'image-authority-contract-is-invalid', {
      imageLock: lock.file, imageRetention: retention.file,
    });
  }
  if (historical) {
    return evidence('contradictory', 'historical-image-lock-cannot-prove-clean-host-rebuild', {
      services: Object.keys(services).length, retainedImages: images.length,
      imageLock: lock.file, imageRetention: retention.file,
      acceptedRelease: false,
    });
  }
  if (lock.value?.contract === 'o01-image-lock-v1'
      && lock.value.offlineBuildProvenance === true
      && retention.value?.offlineRebuildVerified === true) {
    return evidence('proved', 'new-image-identities-are-bound-to-offline-rebuild-receipt', {
      services: Object.keys(services).length, retainedImages: images.length,
      imageLock: lock.file, imageRetention: retention.file,
      acceptedRelease: false,
    });
  }
  return evidence('missing', 'image-lock-is-observed-without-offline-rebuild-provenance', {
    services: Object.keys(services).length, retainedImages: images.length,
    imageLock: lock.file, imageRetention: retention.file,
    acceptedRelease: retention.value?.acceptedRelease ?? null,
  });
}

function auditOfflineReplay(workspace, paths) {
  const receipt = readJson(workspace, paths.offlineReplayReceipt, 'offline-replay');
  return statusFromReceipt(receipt, {
    contract: 'o01-offline-replay-v1',
    completeKeys: ['networkDenied', 'allComponentsBuilt', 'startupReady', 'servedBytesBound', 'smokePassed'],
    role: 'offline-replay',
    missingReason: 'offline-replay-receipt-is-missing-or-incomplete',
    contradictoryReason: 'offline-replay-receipt-contract-is-invalid',
  });
}

export function auditOfflineRebuild({ workspace = workspaceDefault, paths = DEFAULT_PATHS } = {}) {
  workspace = resolve(workspace);
  const effective = { ...DEFAULT_PATHS, ...paths };
  const sourceReceipt = readJson(workspace, effective.sourceReceipt, 'source');
  const buildReceipt = readJson(workspace, effective.buildReceipt, 'build');
  const source = COMPONENTS.map(component => sourceStatus(sourceReceipt, component));
  const components = COMPONENTS.map((component, index) => {
    const build = componentStage(buildReceipt, component, 'build');
    const image = componentStage(buildReceipt, component, 'image');
    const mount = componentStage(buildReceipt, component, 'mount');
    const http = componentStage(buildReceipt, component, 'http');
    const stages = { source: source[index], build, image, mount, http };
    const status = overallStageStatus(Object.values(stages));
    return { component, status, stages, offlineAccepted: false };
  });
  const cleanHost = auditCleanHost(workspace, effective);
  const toolchain = auditToolchain(workspace, effective);
  const dependencies = auditDependencies(workspace, effective, sourceReceipt);
  const images = auditImages(workspace, effective);
  const replay = auditOfflineReplay(workspace, effective);
  const componentStatus = overallStageStatus(components.map(row => evidence(
    row.status, row.status === 'proved' ? null : 'component-source-build-image-mount-http-chain-incomplete',
  )));
  const complete = [cleanHost, toolchain, dependencies, images, replay].every(row => row.status === 'proved')
    && componentStatus === 'proved';
  const report = {
    contract: 'o01-offline-rebuild-audit-v1',
    generatedAt: new Date().toISOString(),
    scope: 'read-only-clean-host-toolchain-and-twelve-component-offline-reconstruction-gate',
    authorities: {
      source: sourceReceipt.file,
      build: buildReceipt.file,
      imageLock: bind(workspace, effective.imageLock, 'image-lock'),
      imageRetention: bind(workspace, effective.imageRetention, 'image-retention'),
    },
    components,
    gates: {
      cleanHost,
      toolchain,
      dependencies,
      images,
      offlineReplay: replay,
      components: {
        status: componentStatus,
        required: COMPONENTS.length,
        observed: components.filter(row => row.status === 'proved').length,
        stageCounts: Object.fromEntries(['source', 'build', 'image', 'mount', 'http']
          .map(stage => [stage, stageCounts(components, stage)])),
      },
      O01: {
        status: complete ? 'proved' : 'blocked',
        acceptedRelease: false,
        cleanHost: cleanHost.status,
        toolchain: toolchain.status,
        dependencies: dependencies.status,
        images: images.status,
        offlineReplay: replay.status,
        components: componentStatus,
        missing: [
          ...(cleanHost.status !== 'proved' ? ['clean-host-with-no-preinstalled-dependency-proof'] : []),
          ...(toolchain.status !== 'proved' ? ['recursive-pinned-toolchain-source-replay'] : []),
          ...(dependencies.status !== 'proved' ? ['recursive-offline-dependency-source-closure'] : []),
          ...(images.status !== 'proved' ? ['new-image-provenance-bound-to-offline-build'] : []),
          ...(replay.status !== 'proved' ? ['offline-startup-readiness-served-byte-and-smoke-replay'] : []),
          ...(componentStatus !== 'proved' ? ['all-twelve-component-source-build-image-mount-http-chain'] : []),
        ],
      },
    },
    acceptedRelease: false,
    fullOfflineReconstruction: complete,
    cacheDependenciesAccepted: false,
    coreOnlyCompilationAccepted: false,
    historicalImageLockAccepted: false,
    dockerMutations: false,
    dependencyDownloads: false,
  };
  return report;
}

export function publicSummary(report) {
  return {
    contract: report.contract,
    generatedAt: report.generatedAt,
    scope: report.scope,
    acceptedRelease: false,
    fullOfflineReconstruction: report.fullOfflineReconstruction,
    gates: report.gates,
    components: report.components.map(row => ({
      component: row.component,
      status: row.status,
      stages: Object.fromEntries(Object.entries(row.stages).map(([stage, value]) =>
        [stage, { status: value.status, reason: value.reason }])),
    })),
    authorities: Object.fromEntries(Object.entries(report.authorities).map(([key, value]) => [
      key, { path: value.path, bytes: value.bytes, sha256: value.sha256, status: value.status },
    ])),
  };
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      workspace: { type: 'string', default: workspaceDefault },
      output: { type: 'string' },
      'source-receipt': { type: 'string' },
      'build-receipt': { type: 'string' },
      'image-lock': { type: 'string' },
      'image-retention': { type: 'string' },
      'clean-host-receipt': { type: 'string' },
      'toolchain-receipt': { type: 'string' },
      'dependency-receipt': { type: 'string' },
      'offline-replay-receipt': { type: 'string' },
    },
  });
  const paths = {
    ...DEFAULT_PATHS,
    ...(values['source-receipt'] ? { sourceReceipt: values['source-receipt'] } : {}),
    ...(values['build-receipt'] ? { buildReceipt: values['build-receipt'] } : {}),
    ...(values['image-lock'] ? { imageLock: values['image-lock'] } : {}),
    ...(values['image-retention'] ? { imageRetention: values['image-retention'] } : {}),
    ...(values['clean-host-receipt'] ? { cleanHostReceipt: values['clean-host-receipt'] } : {}),
    ...(values['toolchain-receipt'] ? { toolchainReceipt: values['toolchain-receipt'] } : {}),
    ...(values['dependency-receipt'] ? { dependencyReceipt: values['dependency-receipt'] } : {}),
    ...(values['offline-replay-receipt'] ? { offlineReplayReceipt: values['offline-replay-receipt'] } : {}),
  };
  const report = auditOfflineRebuild({ workspace: values.workspace, paths });
  const bytes = Buffer.from(json(report));
  if (values.output) {
    const output = safePath(resolve(values.workspace), values.output);
    fs.mkdirSync(dirname(output), { recursive: true });
    fs.writeFileSync(output, bytes, { flag: 'wx' });
  }
  console.log(json({ ...publicSummary(report), reportSha256: sha256(bytes) }));
  return report.fullOfflineReconstruction ? 0 : 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); } catch (error) {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  }
}
