import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  buildNativeConfigDiagnosis, classifyEditorRecovery, modelRoot, nativeMethodContract,
  observeMountedDiagnosis, priorReceipts, providerPath, validatePriorReceipt,
  writeNativeConfigDiagnosis,
} from '../prepare-m02-m03-native-config-diagnosis.mjs';
import { readOwnedModelingConfigPolicy } from '../owned-modeling-config-policy.mjs';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const hash = value => createHash('sha256').update(value).digest('hex');
const apiPath = join(workspace, modelRoot, 'PSSYSSERVICEAPIS/ModelAPI.json');
const api = () => JSON.parse(fs.readFileSync(apiPath));
const collection = entity => `/api/ibizmodeling__modeldesign/psdevslnsys/$ROOT_ID/${entity}`;
const result = stdout => ({ status: 0, stdout, stderr: '', error: undefined, signal: null });

test('published nested CRUD and JSON editor contracts preserve distinct permissions and key positions', () => {
  const source = api();
  for (const entity of ['PSSysDBScheme', 'PSSysApp', 'PSSysSFPub', 'PSSysServiceAPI', 'PSSubSysServiceAPI']) {
    const route = collection(source.getPSDEServiceAPIs.find(row => row.codeName === entity).codeName2.toLowerCase());
    for (const [action, method, permission] of [['Create', 'POST', 'CREATE'], ['Get', 'GET', 'READ'],
      ['Update', 'PUT', 'UPDATE'], ['Remove', 'DELETE', 'DELETE']]) {
      const actual = nativeMethodContract(source, entity, action, route);
      assert.equal(actual.published, true);
      assert.equal(actual.method, method);
      assert.equal(actual.permission, permission);
      assert.equal(actual.path, `${route}${action === 'Create' ? '' : '/$RECEIPTED_KEY'}`);
    }
    const exported = nativeMethodContract(source, entity, 'ExportModelV2', route);
    const imported = nativeMethodContract(source, entity, 'ImportModelV2', route);
    if (entity === 'PSSysSFPub') {
      assert.deepEqual([exported.published, imported.published, exported.path, imported.path],
        [false, false, null, null]);
    } else {
      assert.equal(exported.path, `${route}/$RECEIPTED_KEY/exportmodelv2`);
      assert.equal(imported.path, `${route}/importmodelv2`);
      assert.equal(exported.permission, 'READ');
      assert.equal(imported.permission, 'CREATE');
    }
  }
});

test('method parser rejects duplicate actions, changed nested permission and changed parent binding', () => {
  for (const mutation of ['duplicate', 'permission', 'parent']) {
    const source = api();
    const relation = source.getPSDEServiceAPIRSs.find(row =>
      row.getMajorPSDEServiceAPI.id === 'PSDevSlnSys' && row.getMinorPSDEServiceAPI.id === 'PSSysApp');
    const method = relation.getPSDEServiceAPIMethods.find(row => row.name === 'ImportModelV2');
    if (mutation === 'duplicate') relation.getPSDEServiceAPIMethods.push(structuredClone(method));
    if (mutation === 'permission') method.dataAccessAction = 'UPDATE';
    if (mutation === 'parent') method.parentKeyMode = 'NONE';
    assert.throws(() => nativeMethodContract(source, 'PSSysApp', 'ImportModelV2', collection('pssysapps')));
  }
});

test('an absent/foreign parent relationship cannot produce a plausible native URL', () => {
  const source = api();
  source.getPSDEServiceAPIRSs = source.getPSDEServiceAPIRSs.filter(row =>
    row.getMinorPSDEServiceAPI.id !== 'PSSysApp');
  assert.throws(() => nativeMethodContract(source, 'PSSysApp', 'Create', collection('pssysapps')),
    /actual PSDevSlnSys relationship/);
  assert.throws(() => nativeMethodContract(api(), 'PSSysApp', 'Create', collection('invented')),
    /actual published entity collection/);
});

test('config search permission cannot be substituted for ordinary administrator record writes', () => {
  const policy = readOwnedModelingConfigPolicy({ read: file => fs.readFileSync(join(workspace, file)) });
  assert.equal(policy.searchContextActions.implementationReturnsTrue, true);
  assert.equal(policy.searchContextActions.recordWriteAuthorization, false);
  assert.deepEqual(policy.defaultRecordActions, { READ: true, CREATE: false, UPDATE: false, DELETE: false });
  assert.equal(policy.administratorBypassesDefaultRecordPolicy, false);
  assert.equal(policy.loadedRuntimeVerified, false);
});

test('receipt validation rejects changed bytes and relabeled empty dataset evidence', () => {
  const physical = priorReceipts.find(row => row.kind === 'current-physical');
  const value = { status: physical.status, firstCounts: { centerRows: 0, exactDeveloperRows: 0,
    exactDeveloperAdminRows: 0 }, secondCounts: { centerRows: 0, exactDeveloperRows: 0,
    exactDeveloperAdminRows: 0 }, runtimeUnchanged: true, boundaries: { sqlWrites: 0 } };
  const bytes = Buffer.from(JSON.stringify(value));
  assert.throws(() => validatePriorReceipt(bytes, physical), /Prior receipt bytes changed/);
  assert.equal(validatePriorReceipt(bytes, { ...physical, sha256: hash(bytes) }).status, physical.status);
  value.firstCounts.exactDeveloperAdminRows = 1;
  const changed = Buffer.from(JSON.stringify(value));
  assert.throws(() => validatePriorReceipt(changed, { ...physical, sha256: hash(changed) }));
  const config = priorReceipts.find(row => row.kind === 'configuration-read');
  const empty = Buffer.from(JSON.stringify({ status: config.status, configuration:
    Object.fromEntries(['PSPF', 'PSPFStyle', 'PSAppType'].map(entity =>
      [entity, { rows: 0, status: 200, sharedCurrentRuntime: true, ownedFixtureRows: false }])) }));
  assert.throws(() => validatePriorReceipt(empty, { ...config, sha256: hash(empty) }));
});

test('HTTP acknowledgement or original business name restoration cannot establish editor acceptance', () => {
  assert.equal(classifyEditorRecovery({}), 'DISPATCH_UNKNOWN_RETAIN_FOR_RECOVERY');
  assert.equal(classifyEditorRecovery({ dispatched: false }), 'NOT_ATTEMPTED');
  assert.equal(classifyEditorRecovery({ dispatched: true, readbackMatches: true }),
    'RETAIN_UNCERTAIN_DO_NOT_AUTO_RETRY');
  const dispatched = { dispatched: true, journaledBeforeDispatch: true, postDispatchSnapshotVerified: true };
  assert.equal(classifyEditorRecovery(dispatched), 'SAVE_UNVERIFIED_RETAIN_FOR_RECOVERY');
  assert.equal(classifyEditorRecovery({ ...dispatched, readbackMatches: true }), 'SAVED_RESTORATION_REQUIRED');
  const restored = { ...dispatched, readbackMatches: true, restoredByNativeUI: true,
    freshSessionRestoredReadback: true };
  assert.equal(classifyEditorRecovery(restored), 'RESTORED_SIDE_EFFECTS_UNVERIFIED');
  const complete = { ...restored, fullPhysicalDeltaReviewed: true, browserClosedAndDrained: true,
    browserErrorCount: 0, failedRequestCount: 0, unexpectedBlockCount: 0 };
  assert.equal(classifyEditorRecovery(complete), 'BOUNDED_ROUNDTRIP_EVIDENCE_COMPLETE');
  for (const negative of [{ browserClosedAndDrained: false }, { browserErrorCount: 1 },
    { failedRequestCount: 1 }, { unexpectedBlockCount: 1 }]) {
    assert.equal(classifyEditorRecovery({ ...complete, ...negative }), 'RESTORED_BROWSER_ACCEPTANCE_FAILED');
  }
  assert.equal(classifyEditorRecovery({ ...dispatched, rejected: true }), 'REJECTED_PERSISTENCE_UNVERIFIED');
  assert.equal(classifyEditorRecovery({ ...dispatched, rejected: true, exactPersistenceUnchanged: true }),
    'REJECTED_NO_PERSISTENCE_DELTA_VERIFIED');
});

function observationFixture(mutate) {
  const container = { Name: '/modelingservice', Id: 'owned-diagnostic-runtime-id', Image: 'sha256:image',
    State: { StartedAt: '2026-11-22T00:00:00Z', Running: true }, RestartCount: 0,
    Config: { Labels: { 'com.docker.compose.project.working_dir': join(workspace, 'plm/deploy/compose') } },
    Mounts: [{ Destination: '/app/model', Source: join(workspace, modelRoot), Type: 'bind', RW: false },
      { Destination: '/ibizservicerunner-provider.jar', Source: join(workspace, providerPath), Type: 'bind', RW: false }],
    NetworkSettings: { Networks: { compose_agent_network: { NetworkID: 'diagnostic-network' } } } };
  const report = { inputs: [{ path: `${modelRoot}/PSSYSTEM.json`, sha256: '1'.repeat(64) }],
    provider: { sha256: '2'.repeat(64) } };
  const calls = [];
  const execute = (command, args) => {
    calls.push([command, ...args]);
    assert.equal(command, 'docker');
    if (args[0] === 'inspect') {
      const current = structuredClone(container);
      if (calls.length > 1) mutate?.(current);
      return result(JSON.stringify([current]));
    }
    assert.deepEqual(args.slice(0, 3), ['exec', container.Id, 'sha256sum']);
    return result(`${'1'.repeat(64)}  /app/model/PSSYSTEM.json\n${'2'.repeat(64)}  /ibizservicerunner-provider.jar\n`);
  };
  return { report, execute, calls, container };
}

test('runtime observer only inspects and reads mounted hashes, and never claims loaded JVM acceptance', () => {
  const fixture = observationFixture(current => current.Mounts.reverse());
  const result = observeMountedDiagnosis(fixture.report, { workspace, execute: fixture.execute });
  assert.equal(result.runtimeUnchanged, true);
  assert.equal(result.loadedJvmModelVerified, false);
  assert.equal(result.filesVerified, 2);
  assert.deepEqual(fixture.calls.map(call => call.slice(0, 2)), [
    ['docker', 'inspect'], ['docker', 'exec'], ['docker', 'inspect'],
  ]);
});

test('runtime observer rejects lifecycle, input mount, configuration and readback drift', () => {
  for (const mutate of [row => { row.RestartCount++; }, row => { row.Image = 'sha256:other'; },
    row => { row.Mounts[0].Source += '-other'; }, row => { row.Config.Changed = 'yes'; }]) {
    const fixture = observationFixture(mutate);
    assert.throws(() => observeMountedDiagnosis(fixture.report, { workspace, execute: fixture.execute }),
      /Runtime identity/);
  }
  const fixture = observationFixture();
  fixture.report.provider.sha256 = '3'.repeat(64);
  assert.throws(() => observeMountedDiagnosis(fixture.report, { workspace, execute: fixture.execute }),
    /mounted input differs/);
});

test('private output cannot target a shared source path or escape the private artifact directory', () => {
  assert.throws(() => writeNativeConfigDiagnosis({ output: join(workspace, 'modelingservice/candidate') }));
  assert.throws(() => writeNativeConfigDiagnosis({ output: join(workspace, '.artifacts/../scripts') }));
});

test('current source/receipt preparation stays blocked and contains all five CRUD prerequisites', t => {
  if (!priorReceipts.every(row => fs.existsSync(join(workspace, row.path)))) {
    t.skip('Machine-private bound receipts unavailable; source and pure contract tests above still run');
    return;
  }
  const diagnosis = buildNativeConfigDiagnosis({ workspace });
  assert.equal(diagnosis.status, 'BLOCKED_LEGITIMATE_CENTER_INITIALIZATION');
  assert.equal(diagnosis.candidateExecutable, false);
  assert.equal(diagnosis.entities.length, 5);
  assert.deepEqual(diagnosis.editor.jsonEditorMissingPublication, ['PSSysSFPub']);
  assert.equal(diagnosis.configuration.countsReprobedThisRun, false);
  assert.equal(diagnosis.configuration.coherentTripleForCurrentCenterVerified, false);
  assert.deepEqual(diagnosis.configuration.entities.map(row => row.declaredImporters), [[], [], []]);
  assert.ok(diagnosis.configuration.entities.every(row => row.genericDataImportEnabled));
  assert.equal(diagnosis.configuration.genericImportContract.metadataFlagIsMaintenanceAuthorization, false);
  assert.equal(diagnosis.configuration.genericImportContract.defaultRecordCreateAllowed, false);
  assert.ok(diagnosis.entities.every(row => !row.crudExecuted && !row.rejectionExecuted
    && row.rejectionCases.some(value => value.includes('Tampered')) && row.associations.length > 0));
  assert.equal(diagnosis.boundaries.sharedWrites, 0);
  assert.equal(diagnosis.boundaries.parentM02M03Accepted, false);
  assert.ok(diagnosis.receipts.every(row => !row.runtimeReplayedThisRun));
  assert.ok(diagnosis.editor.historicalResults.every(row => row.status === 'FAILED'));
  const center = diagnosis.initialization.entrypoints.find(row => row.entity === 'PSDevCenter');
  assert.ok(center.clientDeclaredWithoutBackendAction.includes('Create'));
  assert.ok(!center.published.some(row => row.name === 'Create'));
  assert.match(diagnosis.inputsManifestSha256, /^[a-f0-9]{64}$/);
});
