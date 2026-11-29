import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { auditLocalMarketplaceLifecycle, buildOfflineCloseoutReport } from '../k02-k03-offline-closeout.mjs';
import {
  initializeOfflineMarketplaceStore, installOfflineMarketplaceBundle, offlineMarketplaceStatus,
  rollbackOfflineMarketplaceBundle,
} from '../owned-marketplace-offline.mjs';

const workspace = resolve(import.meta.dirname, '../..');
const inventory = fs.readFileSync(join(workspace, 'scripts/docs/MARKETPLACE-SOURCE-INVENTORY-20261103.json'));
const catalog = JSON.parse(inventory).entries[0];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const recordPath = 'scripts/records/aibiz-real-marketplace-package-20261122.json';

function put(root, name, bytes) {
  const filename = join(root, name);
  fs.mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename, bytes, { mode: 0o600 });
  return { path: name, sha256: hash(bytes) };
}

function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), 'aibiz-k02-k03-audit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  put(root, 'scripts/docs/MARKETPLACE-SOURCE-INVENTORY-20261103.json', inventory);
  const binding = put(root, 'scripts/fixture-source.mjs', 'fixture-source-only\n');
  const source = { ...binding };
  const modelZip = Buffer.from('controlled-model-zip-fixture');
  const coreJar = Buffer.from('controlled-core-jar-fixture');
  const record = {
    checkpointDate: '2026-11-29',
    status: 'real-official-source-package-built-and-file-replayed-native-market-not-installed',
    boundaries: { nativeMarketplaceAcceptance: false, nativeOSSUploadExecuted: false,
      nativeSystemSourceMergeOrReloadExecuted: false },
    sourceInputs: [source],
    officialCatalog: { catalogId: catalog.catalogId, revision: 'a'.repeat(40),
      tree: 'b'.repeat(40), sourceFingerprint: 'c'.repeat(64),
      sourceAuthenticityOrLicenseClosureAccepted: false },
    nativeArtifacts: { modelZip: { bytes: modelZip.length, sha256: hash(modelZip) },
      sourceBuiltCoreJar: { bytes: coreJar.length, sha256: hash(coreJar) } },
    localDeliveries: [],
    verification: { storeRunId: '123456abcdef' },
  };
  const bundles = ['1.0.0-local.1', '1.0.0-local.2'].map(version => {
    const bundlePath = `packages/${version}/bundle`;
    const add = (name, bytes, role) => {
      const data = Buffer.from(bytes);
      put(root, `${bundlePath}/payload/${name}`, data);
      return { path: name, bytes: data.length, sha256: hash(data), role };
    };
    const provenance = { catalogId: catalog.catalogId, revision: record.officialCatalog.revision,
      tree: record.officialCatalog.tree, sourceFingerprint: record.officialCatalog.sourceFingerprint,
      localDeliveryVersion: version, upstreamReleaseClaimed: false, nativeInstallationExecuted: false,
      nativeMarketplaceAcceptance: false, frontendHostAssetsBound: false,
      originalDependencyClosureAccepted: false, generator: binding, nativeProbeSource: binding,
      nativeConsumer: binding };
    const files = [add('native/model.zip', modelZip, 'model'),
      add('native/modelapi-core-local.jar', coreJar, 'backend'),
      add('LICENSE', 'controlled fixture only\n', 'license'),
      add('README.md', 'fixture\n', 'readme'), add('icon.png', 'fixture-icon', 'icon'),
      add('CHANGELOG.md', version, 'changelog'), add('provenance.json', json(provenance), 'dependency')];
    const manifest = { contract: 'owned-marketplace-offline-bundle-v1', schemaVersion: 1,
      catalogId: catalog.catalogId, version,
      source: { repository: catalog.repository, revision: record.officialCatalog.revision, licensePath: 'LICENSE' },
      files };
    const manifestSha256 = put(root, `${bundlePath}/manifest.json`, json(manifest)).sha256;
    const receipt = put(root, `packages/${version}/package-report.private.json`, json({
      contract: 'official-marketplace-package-build-v1', catalogId: catalog.catalogId,
      version, bundlePath, manifestSha256, nativeInstallationExecuted: false, nativeMarketplaceAcceptance: false,
    }));
    record.localDeliveries.push({ version, manifestSha256, files: files.length, receipt });
    return { bundlePath, manifestSha256 };
  });
  const common = { workspace: root, runId: record.verification.storeRunId };
  initializeOfflineMarketplaceStore(common);
  const store = join(root, '.artifacts/owned-marketplace-offline', common.runId);
  const witness = Buffer.from('owned nonbusiness Unicode \u4e2d\u6587 \u{1f600} e\u0301 " \\\n');
  put(root, `${store.slice(root.length + 1)}/data/witness.json`, witness);
  record.verification.witnessSha256 = hash(witness);
  const flow = {
    contract: 'real-official-marketplace-package-file-replay-v1',
    status: 'passed-kernel-isolated-real-package-file-replay-not-native-installed',
    runId: common.runId, catalogId: catalog.catalogId,
    sourceRevision: record.officialCatalog.revision, sourceUpdateClaimed: false,
    nativeInstallationExecuted: false, nativeMarketplaceAcceptance: false,
    dataUnchanged: true, witnessKind: 'owned-nonbusiness-file', witnessSha256: hash(witness), observations: [],
  };
  const fresh = () => {
    const status = offlineMarketplaceStatus(common);
    return { stateSha256: status.stateSha256, generation: status.state.generation,
      activeManifest: status.state.installed[catalog.catalogId].manifestSha256 };
  };
  for (const [index, action] of [
    'install-real-catalog-package', 'update-local-delivery-same-upstream-revision',
    'rollback-real-catalog-package',
  ].entries()) {
    const expectedStateSha256 = offlineMarketplaceStatus(common).stateSha256;
    const result = index < 2
      ? installOfflineMarketplaceBundle({ ...common, ...bundles[index], expectedStateSha256 })
      : rollbackOfflineMarketplaceBundle({ ...common, catalogId: catalog.catalogId,
        manifestSha256: bundles[0].manifestSha256, expectedStateSha256 });
    flow.observations.push({ action, result, freshProcess: fresh() });
  }
  assert.throws(() => installOfflineMarketplaceBundle({ ...common, ...bundles[1],
    expectedStateSha256: offlineMarketplaceStatus(common).stateSha256,
    beforeCommit() { throw new Error('controlled-update-failure'); },
  }), /controlled-update-failure/);
  flow.observations.push({ action: 'failed-real-package-update-preserves-state',
    originalErrorPreserved: true, freshProcess: fresh() });
  record.verification.replayReceipt = put(root, 'replay/report.private.json', json(flow));
  const saveRecord = () => put(root, recordPath, json(record));
  const saveReplay = () => {
    record.verification.replayReceipt = put(root, 'replay/report.private.json', json(flow));
    saveRecord();
  };
  saveRecord();
  return { root, record, store, bundles, flow, saveRecord, saveReplay };
}

function treeSnapshot(root) {
  const entries = [];
  function visit(current) {
    for (const name of fs.readdirSync(current).sort()) {
      const filename = join(current, name);
      const info = fs.lstatSync(filename);
      entries.push({ path: filename.slice(root.length), mode: info.mode, uid: info.uid,
        mtime: info.mtimeMs, ctime: info.ctimeMs,
        bytes: info.isFile() ? hash(fs.readFileSync(filename)) : null });
      if (info.isDirectory()) visit(filename);
    }
  }
  visit(root);
  return entries;
}

test('read-only audit reuses real file contracts and binds registration, install, failed update and rollback', t => {
  const f = fixture(t);
  const before = treeSnapshot(f.root);
  const result = auditLocalMarketplaceLifecycle({ workspace: f.root });
  assert.deepEqual(treeSnapshot(f.root), before);
  assert.equal(result.versionRegistry.kind, 'local-manifest-and-retained-release');
  assert.equal(result.versionRegistry.nativeRegistrationExecuted, false);
  assert.equal(result.versionRegistry.sameUpstreamRevision, true);
  assert.deepEqual(result.lifecycle.phases.map(row => row.operation), ['install', 'update', 'rollback']);
  assert.equal(result.lifecycle.current.generation, 3);
  assert.equal(result.lifecycle.current.activeManifestSha256, f.bundles[0].manifestSha256);
  assert.equal(result.lifecycle.failedUpdate.oldPointerStillActive, true);
  assert.equal(result.lifecycle.failedUpdate.nativeFailureRecoveryExecuted, false);
  assert.equal(result.resourceRetention.bothCompleteReleasePayloadsRevalidated, true);
  assert.equal(result.permissions.nativeRoleReadbackExecuted, false);
  assert.equal(result.permissions.historicalFilesystemModeBaselineAvailable, false);
  assert.equal(result.lifecycle.currentInstallUpdateRollbackExecuted, false);
  assert.doesNotMatch(JSON.stringify(result), /owned nonbusiness Unicode/);
});

test('payload tampering and incomplete retained resources fail closed', t => {
  for (const location of ['package', 'retained']) {
    const f = fixture(t);
    const root = location === 'package' ? join(f.root, f.bundles[1].bundlePath)
      : join(f.store, 'releases', f.bundles[1].manifestSha256);
    fs.writeFileSync(join(root, 'payload/README.md'), 'tampered');
    assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }), /payload differs/);
  }
});

test('version registration cannot relabel a delivery or treat same-source deliveries as native', t => {
  const f = fixture(t);
  f.record.localDeliveries[0].version = 'wrong-version';
  f.saveRecord();
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }));
  f.record.localDeliveries[0].version = '1.0.0-local.1';
  f.record.boundaries.nativeMarketplaceAcceptance = true;
  f.saveRecord();
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }));
});

test('missing error evidence and forged fresh-process readback cannot pass', t => {
  const f = fixture(t);
  f.flow.observations[3].originalErrorPreserved = false;
  f.saveReplay();
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }));
  f.flow.observations[3].originalErrorPreserved = true;
  f.flow.observations[1].freshProcess.activeManifest = f.bundles[0].manifestSha256;
  f.saveReplay();
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }));
});

test('a forged committed failure journal is not reported as recovered', t => {
  const f = fixture(t);
  const failed = fs.readdirSync(join(f.store, 'transactions')).find(id =>
    !fs.existsSync(join(f.store, 'transactions', id, 'committed.json')));
  put(f.root, `${f.store.slice(f.root.length + 1)}/transactions/${failed}/committed.json`, json({ generation: 4 }));
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }), /journal files/);
});

test('expanded filesystem permissions and symlinked private evidence are rejected', t => {
  const f = fixture(t);
  const witness = join(f.store, 'data/witness.json');
  fs.chmodSync(witness, 0o644);
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }), /0600/);
  fs.chmodSync(witness, 0o600);
  const receipt = join(f.root, f.record.verification.replayReceipt.path);
  fs.renameSync(receipt, `${receipt}.original`);
  fs.symlinkSync(`${receipt}.original`, receipt);
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }), /Symlink/);
});

test('changed nonbusiness witness or stale receipt hash cannot preserve old acceptance', t => {
  const f = fixture(t);
  fs.writeFileSync(join(f.store, 'data/witness.json'), 'changed witness');
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }));
  f.record.verification.replayReceipt.sha256 = '0'.repeat(64);
  f.saveRecord();
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }), /Input hash differs/);
});

test('source drift stays distinct from immutable package identity and native permission acceptance', t => {
  const f = fixture(t);
  put(f.root, 'scripts/fixture-source.mjs', 'changed current source\n');
  const result = auditLocalMarketplaceLifecycle({ workspace: f.root });
  assert.equal(result.sourceBindings[0].unchanged, false);
  assert.ok(result.versionRegistry.versions.every(row =>
    row.currentSourceBindings.every(binding => binding.unchanged === false)));
  assert.equal(result.permissions.nativeRoleReadbackExecuted, false);
  assert.equal(result.resourceRetention.businessDataReadbackExecuted, false);
});

test('receipt paths outside the workspace are rejected', t => {
  const f = fixture(t);
  f.record.localDeliveries[0].receipt.path = '../outside.json';
  f.saveRecord();
  assert.throws(() => auditLocalMarketplaceLifecycle({ workspace: f.root }), /inside the workspace/);
});

test('current workspace audit retains K02 partial/K03 open and every native action unexecuted', () => {
  const report = buildOfflineCloseoutReport();
  assert.equal(report.pendingOrBlocked.K02.taskStatus, 'PARTIAL');
  assert.equal(report.pendingOrBlocked.K03.taskStatus, 'OPEN');
  assert.equal(report.localImplementationObservation.nativeSourceBindings.length, 22);
  assert.ok(Object.values(report.operations).every(value => value === false));
  assert.equal(report.currentVersionAcceptanceEvidence.nativeMarketplaceAcceptance, false);
  assert.deepEqual(report.currentVersionAcceptanceEvidence.topLevelItemsClosed, []);
  assert.ok(report.currentVersionAcceptanceEvidence.roles.every(row => row.executed === false));
  assert.equal(report.localImplementationObservation.local.versionRegistry.versions.length, 2);
});
