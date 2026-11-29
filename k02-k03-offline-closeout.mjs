#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile, readTree } from './native-candidate-files.mjs';
import { offlineMarketplaceStatus, verifyOfflineMarketplaceBundle } from './owned-marketplace-offline.mjs';
import { buildReport as nativeMarketplaceAudit } from './k02-k03-native-marketplace-audit.mjs';

const workspaceDefault = resolve(import.meta.dirname, '..');
const recordPath = 'scripts/records/aibiz-real-marketplace-package-20261122.json';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const sha = value => assert.match(value ?? '', /^[a-f0-9]{64}$/);
const uuid = value => assert.match(value ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);

function inside(workspace, input) {
  assert.equal(typeof input, 'string');
  assert.ok(input && !input.includes('\\'), 'A workspace-relative input is required');
  const filename = resolve(workspace, input);
  const child = relative(workspace, filename);
  assert.ok(child && child !== '..' && !child.startsWith('../') && !child.startsWith('/'),
    'Input must remain inside the workspace');
  return filename;
}

function inputFile(directories, workspace, input, expected, privateEvidence = false) {
  const filename = inside(workspace, input);
  const value = readPinnedFile(directories, directories.open(dirname(filename)), basename(filename));
  const sha256 = hash(value.data);
  if (expected !== undefined) {
    sha(expected);
    assert.equal(sha256, expected, `Input hash differs: ${input}`);
  }
  if (privateEvidence) {
    assert.equal(value.identity.uid, process.geteuid(), 'Private evidence owner differs');
    assert.equal(value.identity.mode & 0o777, 0o600, 'Private evidence must remain mode 0600');
  }
  return { path: relative(workspace, filename), sha256, bytes: value.data.length,
    value: JSON.parse(value.data) };
}

function currentBinding(directories, workspace, input) {
  const filename = inside(workspace, input.path);
  const bytes = readPinnedFile(directories, directories.open(dirname(filename)), basename(filename)).data;
  sha(input.sha256);
  return { path: input.path, historicalSha256: input.sha256, currentSha256: hash(bytes),
    unchanged: hash(bytes) === input.sha256 };
}

function metadataSnapshot(root) {
  const directories = new PinnedDirectories();
  const entries = [];
  function visit(directory, name) {
    const info = fs.fstatSync(directory.descriptor);
    assert.equal(info.uid, process.geteuid(), 'Owned resource directory owner differs');
    assert.equal(info.mode & 0o777, 0o700, 'Owned resource directory must remain mode 0700');
    entries.push({ path: name, kind: 'directory', mode: '0700', ownedByCurrentUser: true });
    for (const child of fs.readdirSync(directory.access).sort()) {
      const filename = directories.entry(directory, child);
      const stat = fs.lstatSync(filename);
      const childName = name ? `${name}/${child}` : child;
      assert.ok(!stat.isSymbolicLink(), 'Owned resource symlink rejected');
      if (stat.isDirectory()) visit(directories.open(join(directory.path, child)), childName);
      else {
        assert.ok(stat.isFile(), 'Owned resource must be a regular file');
        assert.equal(stat.uid, process.geteuid(), 'Owned resource file owner differs');
        assert.equal(stat.mode & 0o777, 0o600, 'Owned resource file must remain mode 0600');
        entries.push({ path: childName, kind: 'file', mode: '0600', ownedByCurrentUser: true });
      }
    }
    directories.verify(directory);
  }
  try { visit(directories.open(root), ''); } finally { directories.close(); }
  return { directories: entries.filter(row => row.kind === 'directory').length,
    files: entries.filter(row => row.kind === 'file').length,
    fingerprint: hash(json(entries)), directoryMode: '0700', fileMode: '0600',
    allOwnedByCurrentUser: true };
}

function resources(bundle) {
  const roles = {};
  for (const file of bundle.manifest.files) {
    roles[file.role] ??= { files: 0, bytes: 0 };
    roles[file.role].files += 1;
    roles[file.role].bytes += file.bytes;
  }
  return { files: bundle.manifest.files.length, roles,
    fileSetSha256: hash(json(bundle.manifest.files)) };
}

// These are retained file transactions. None is a native market registration.
export function auditLocalMarketplaceLifecycle({ workspace = workspaceDefault } = {}) {
  workspace = resolve(workspace);
  const directories = new PinnedDirectories();
  try {
    const record = inputFile(directories, workspace, recordPath);
    const value = record.value;
    assert.equal(value.status, 'real-official-source-package-built-and-file-replayed-native-market-not-installed');
    assert.equal(value.boundaries.nativeMarketplaceAcceptance, false);
    assert.equal(value.boundaries.nativeOSSUploadExecuted, false);
    assert.equal(value.boundaries.nativeSystemSourceMergeOrReloadExecuted, false);
    assert.equal(value.officialCatalog.sourceAuthenticityOrLicenseClosureAccepted, false);
    const catalogId = value.officialCatalog.catalogId;
    const sourceBindings = value.sourceInputs.map(input => currentBinding(directories, workspace, input));
    assert.equal(value.localDeliveries.length, 2, 'Exactly two retained local deliveries are required');
    const verified = value.localDeliveries.map(delivery => {
      const report = inputFile(directories, workspace, delivery.receipt.path, delivery.receipt.sha256, true);
      assert.equal(report.value.contract, 'official-marketplace-package-build-v1');
      assert.equal(report.value.catalogId, catalogId);
      assert.equal(report.value.version, delivery.version);
      assert.equal(report.value.manifestSha256, delivery.manifestSha256);
      assert.equal(report.value.nativeInstallationExecuted, false);
      assert.equal(report.value.nativeMarketplaceAcceptance, false);
      const bundle = verifyOfflineMarketplaceBundle({ workspace, bundlePath: report.value.bundlePath,
        manifestSha256: delivery.manifestSha256 });
      assert.equal(bundle.manifest.catalogId, catalogId);
      assert.equal(bundle.manifest.version, delivery.version);
      assert.equal(bundle.manifest.source.revision, value.officialCatalog.revision);
      assert.equal(bundle.manifest.files.length, delivery.files);
      const provenanceFile = bundle.files.find(file => file.path === 'provenance.json');
      assert.ok(provenanceFile, 'Source package provenance is required');
      const provenance = JSON.parse(provenanceFile.data);
      assert.equal(provenance.catalogId, catalogId);
      assert.equal(provenance.revision, value.officialCatalog.revision);
      assert.equal(provenance.tree, value.officialCatalog.tree);
      assert.equal(provenance.localDeliveryVersion, delivery.version);
      assert.equal(provenance.sourceFingerprint, value.officialCatalog.sourceFingerprint);
      assert.equal(provenance.upstreamReleaseClaimed, false);
      assert.equal(provenance.nativeInstallationExecuted, false);
      assert.equal(provenance.nativeMarketplaceAcceptance, false);
      assert.equal(provenance.frontendHostAssetsBound, false);
      assert.equal(provenance.originalDependencyClosureAccepted, false);
      for (const [name, artifact] of Object.entries({
        'native/model.zip': value.nativeArtifacts.modelZip,
        'native/modelapi-core-local.jar': value.nativeArtifacts.sourceBuiltCoreJar,
      })) {
        const file = bundle.manifest.files.find(item => item.path === name);
        assert.ok(file, `Required package artifact missing: ${name}`);
        assert.equal(file.sha256, artifact.sha256);
        assert.equal(file.bytes, artifact.bytes);
      }
      return { report, bundle, provenance };
    });
    assert.equal(new Set(verified.map(row => row.bundle.manifest.version)).size, 2);
    assert.equal(new Set(verified.map(row => row.bundle.manifestSha256)).size, 2);
    const replay = inputFile(directories, workspace, value.verification.replayReceipt.path,
      value.verification.replayReceipt.sha256, true);
    const flow = replay.value;
    assert.equal(flow.contract, 'real-official-marketplace-package-file-replay-v1');
    assert.equal(flow.catalogId, catalogId);
    assert.equal(flow.runId, value.verification.storeRunId);
    assert.equal(flow.sourceRevision, value.officialCatalog.revision);
    assert.equal(flow.status, 'passed-kernel-isolated-real-package-file-replay-not-native-installed');
    assert.equal(flow.nativeInstallationExecuted, false);
    assert.equal(flow.nativeMarketplaceAcceptance, false);
    assert.equal(flow.sourceUpdateClaimed, false);
    assert.equal(flow.dataUnchanged, true);
    assert.equal(flow.witnessKind, 'owned-nonbusiness-file');
    const runId = flow.runId;
    assert.match(runId, /^[a-f0-9]{12}$/);
    const store = join(workspace, '.artifacts/owned-marketplace-offline', runId);
    const before = offlineMarketplaceStatus({ workspace, runId });
    const metadataBefore = metadataSnapshot(store);
    const storeState = inputFile(directories, workspace,
      relative(workspace, join(store, 'state.json')), before.stateSha256, true);
    assert.deepEqual(storeState.value, before.state);
    assert.equal(before.state.generation, 3, 'Expected the retained install/update/rollback history');
    assert.equal(before.data.entries.length, 1, 'Only the owned nonbusiness witness is expected');
    assert.equal(before.data.entries[0].sha256, flow.witnessSha256);
    assert.equal(flow.witnessSha256, value.verification.witnessSha256);
    const states = [...before.state.history, before.state].map((row, index) => {
      assert.equal(row.generation, index);
      return { contract: before.state.contract, runId, generation: index, installed: row.installed,
        history: before.state.history.slice(0, index) };
    });
    assert.deepEqual(states[0].installed, {});
    const selected = [verified[0], verified[1], verified[0]];
    selected.forEach((row, index) => assert.deepEqual(states[index + 1].installed, {
      [catalogId]: { manifestSha256: row.bundle.manifestSha256, version: row.bundle.manifest.version },
    }));
    const stateHashes = states.map(state => hash(json(state)));
    assert.equal(stateHashes[3], before.stateSha256);
    const journal = readTree(join(store, 'transactions'), { jsonOnly: false });
    const journalFiles = new Map(journal.contents.map(file => [file.path, JSON.parse(file.data)]));
    assert.equal(flow.observations.length, 4);
    const actions = ['install-real-catalog-package', 'update-local-delivery-same-upstream-revision',
      'rollback-real-catalog-package', 'failed-real-package-update-preserves-state'];
    const phases = selected.map((row, index) => {
      const observation = flow.observations[index];
      assert.equal(observation.action, actions[index]);
      const result = observation.result;
      uuid(result.transactionId);
      const operation = ['install', 'update', 'rollback'][index];
      assert.equal(result.contract, before.contract);
      assert.equal(result.runId, runId);
      assert.equal(result.operation, operation);
      assert.equal(result.catalogId, catalogId);
      assert.equal(result.manifestSha256, row.bundle.manifestSha256);
      assert.equal(result.generation, index + 1);
      assert.equal(result.stateSha256, stateHashes[index + 1]);
      assert.equal(result.dataUnchanged, true);
      assert.equal(result.dataFingerprint, before.data.fingerprint);
      assert.equal(result.nativeMarketplaceAcceptance, false);
      assert.deepEqual(observation.freshProcess, { stateSha256: stateHashes[index + 1],
        generation: index + 1, activeManifest: row.bundle.manifestSha256 });
      assert.deepEqual(journalFiles.get(`${result.transactionId}/intent.json`), {
        operation, catalogId, manifestSha256: row.bundle.manifestSha256,
        expectedStateSha256: stateHashes[index], dataFingerprint: before.data.fingerprint,
      });
      assert.deepEqual(journalFiles.get(`${result.transactionId}/committed.json`), {
        stateSha256: stateHashes[index + 1], generation: index + 1,
      });
      return { operation, generation: index + 1, manifestSha256: row.bundle.manifestSha256,
        stateSha256: stateHashes[index + 1], journalTransactionId: result.transactionId,
        historicalFreshProcessReadbackMatched: true, currentJournalMatched: true };
    });
    const failure = flow.observations[3];
    assert.equal(failure.action, actions[3]);
    assert.equal(failure.originalErrorPreserved, true);
    assert.deepEqual(failure.freshProcess, flow.observations[2].freshProcess);
    const committed = new Set(phases.map(row => row.journalTransactionId));
    const failedIntents = [...journalFiles.keys()].filter(name =>
      name.endsWith('/intent.json') && !committed.has(name.split('/')[0]));
    assert.equal(failedIntents.length, 1, 'Exactly one uncommitted failed update is required');
    const failedTransactionId = failedIntents[0].split('/')[0];
    uuid(failedTransactionId);
    assert.equal(journalFiles.size, 7, 'Unexpected or missing journal files');
    assert.ok(!journalFiles.has(`${failedTransactionId}/committed.json`));
    assert.deepEqual(journalFiles.get(failedIntents[0]), {
      operation: 'update', catalogId, manifestSha256: verified[1].bundle.manifestSha256,
      expectedStateSha256: stateHashes[3], dataFingerprint: before.data.fingerprint,
    });
    assert.equal(fs.existsSync(join(store, 'lock.json')), false, 'A pending lock requires separate recovery');
    const versions = verified.map(({ report, bundle, provenance }) => {
      const retained = verifyOfflineMarketplaceBundle({ workspace,
        bundlePath: join(store, 'releases', bundle.manifestSha256), manifestSha256: bundle.manifestSha256 });
      assert.deepEqual(retained.manifest, bundle.manifest, 'Retained release differs from original delivery');
      return { version: bundle.manifest.version, manifestSha256: bundle.manifestSha256,
        receipt: { path: report.path, sha256: report.sha256 },
        sourceRevision: bundle.manifest.source.revision, sourceTree: provenance.tree,
        resources: resources(bundle), retainedReleaseRevalidated: true,
        currentSourceBindings: [provenance.generator, provenance.nativeProbeSource, provenance.nativeConsumer]
          .map(input => currentBinding(directories, workspace, input)),
        nativeRegistrationExecuted: false, hostFrontendResourcesBound: false,
        sourceAuthenticityOrLicenseClosureAccepted: false,
        dependencyClosureAccepted: false, nativeParserReexecuted: false };
    });
    assert.deepEqual(offlineMarketplaceStatus({ workspace, runId }), before, 'Store changed during read-only audit');
    assert.deepEqual(metadataSnapshot(store), metadataBefore, 'Resource modes or ownership changed during audit');
    assert.equal(readTree(join(store, 'transactions'), { jsonOnly: false }).fingerprint, journal.fingerprint,
      'Journal changed during audit');
    return {
      record: { path: record.path, sha256: record.sha256 },
      historicalReplay: { path: replay.path, sha256: replay.sha256, status: flow.status,
        executionDate: value.checkpointDate, currentActionsReexecuted: false,
        kernelEvidenceHistoricalOnly: true },
      sourceBindings, catalogId, runId,
      versionRegistry: { kind: 'local-manifest-and-retained-release', versions,
        sameUpstreamRevision: true, nativeRegistrationExecuted: false },
      lifecycle: { phases, failedUpdate: { journalTransactionId: failedTransactionId,
        currentUncommittedIntentMatched: true, historicalErrorAndReadbackMatched: true,
        oldPointerStillActive: true, nativeFailureRecoveryExecuted: false },
        current: { generation: before.state.generation, stateSha256: before.stateSha256,
          activeManifestSha256: before.state.installed[catalogId].manifestSha256 },
        journalFingerprint: journal.fingerprint, readOnlyStateAndJournalRecheckMatched: true,
        currentInstallUpdateRollbackExecuted: false },
      resourceRetention: { bothCompleteReleasePayloadsRevalidated: true,
        ownedNonbusinessWitness: { files: before.data.entries.length,
          sha256: flow.witnessSha256, fingerprint: before.data.fingerprint },
        liveModelJarAndFrontendReadbackExecuted: false, businessDataReadbackExecuted: false },
      permissions: { currentFilesystem: metadataBefore, unchangedDuringReadOnlyAudit: true,
        historicalFilesystemModeBaselineAvailable: false,
        nativeRoleReadbackExecuted: false, nativeRelationshipReadbackExecuted: false },
    };
  } finally { directories.close(); }
}

export function buildOfflineCloseoutReport() {
  const local = auditLocalMarketplaceLifecycle();
  const native = nativeMarketplaceAudit();
  const filename = fileURLToPath(import.meta.url);
  return {
    contract: 'k02-k03-offline-closeout-audit-v1', schemaVersion: 1,
    status: 'READONLY-LOCAL-FILES-REVALIDATED-NATIVE-K02-K03-BLOCKED',
    generator: { path: relative(workspaceDefault, filename), sha256: hash(fs.readFileSync(filename)) },
    manualRequirement: {
      nativeMarketplaceSpecifiedByPlmManual: false,
      basis: 'Development and native marketplace need independent contracts outside the 125-page PLM manual',
      permissions: 'Organization ownership, delegated administration and object scope require actual role/API readback',
    },
    localImplementationObservation: { local,
      nativeSourceBindings: native.bindings.map(row => ({ id: row.id, path: `${row.repo}/${row.path}`,
        sha256: row.sha256, gitHead: row.gitHead })),
      nativeRollbackMethodAvailable: false,
      priorVersionApplyIsNotTransactionalRollback: true },
    currentVersionAcceptanceEvidence: {
      scope: 'current bytes, retained file transactions and filesystem modes only',
      nativeMarketplaceAcceptance: false, topLevelItemsClosed: [],
      roles: ['organization-owner', 'restricted-organization-admin', 'object-admin', 'member',
        'readonly-member', 'nonmember', 'cross-organization-user', 'anonymous']
        .map(role => ({ role, executed: false })),
      locales: ['zh-CN', 'en'], browserRoleFlowsExecuted: false,
      runtimeImagesMountsAndServedBytesBound: false,
    },
    pendingOrBlocked: {
      K02: { taskStatus: 'PARTIAL', gate: 'BLOCKED-NATIVE-MARKET-UNEXECUTED',
        missing: ['native OSS/system/source/version/merge relationship receipts',
          'resource merge and runtime reload', 'served model/JAR/frontend bytes',
          'actual business and permission readback'] },
      K03: { taskStatus: 'OPEN', gate: 'BLOCKED-NATIVE-UPDATE-ROLLBACK-UNEXECUTED',
        missing: ['native previous-to-next update and injected-failure recovery',
          'native next-to-previous rollback with runtime reload',
          'business data, permissions and relationships after rollback',
          'reviewed transactional rollback policy; no explicit native rollback method found'] },
    },
    operations: { network: false, download: false, dockerLifecycle: false, imagePull: false,
      sharedServiceWrite: false, databaseWrite: false, marketplaceInputWrite: false,
      nativeRegistration: false, nativeOSSUpload: false, nativeInstall: false, nativeMerge: false,
      nativeReload: false, nativeUpdate: false, nativeFailureRecovery: false, nativeRollback: false },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ strict: true, allowPositionals: false, options: {
    check: { type: 'string' },
  } });
  const report = buildOfflineCloseoutReport();
  if (values.check) {
    const filename = inside(workspaceDefault, values.check);
    const record = JSON.parse(fs.readFileSync(filename));
    assert.deepEqual(record.audit, report, 'Recorded audit differs from current inputs; review the drift');
    assert.equal(record.auditSha256, hash(json(report)), 'Recorded audit digest differs');
    console.log(json({ status: report.status, recordMatched: true, auditSha256: hash(json(report)),
      nativeMarketplaceAcceptance: false }));
  } else process.stdout.write(json(report));
}
