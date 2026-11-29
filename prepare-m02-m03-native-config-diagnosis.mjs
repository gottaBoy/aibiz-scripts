#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile } from './native-candidate-files.mjs';
import { readNativeFiveDatasetContract } from './native-five-dataset-contract.mjs';
import { readOwnedModelingConfigPolicy } from './owned-modeling-config-policy.mjs';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const modelRoot = 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling';
export const providerPath = 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar';
const core = 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core';
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const methodNames = ['Create', 'Get', 'Update', 'Remove', 'ExportModelV2', 'ImportModelV2'];
export const priorReceipts = Object.freeze([
  { kind: 'current-authority', path: '.artifacts/m02-current-authority-20261129-r7/report.private.json',
    sha256: 'e3a1a02de6ddfa9ff86e09f40f60af1bf11838bde75ad90a2454c1ac240e6ab7',
    status: 'NATIVE_SUPER_SELF_READ_ORDINARY_DEVOPS_HTTP_ERROR' },
  { kind: 'current-physical', path: '.artifacts/m02-current-developer-physical-20261129-r4/report.private.json',
    sha256: '571199db69aa523748b41fa9dad5f861673e61ad7d2754ef84a19a26c9b955fc',
    status: 'BLOCKED_CURRENT_CENTER_PHYSICALLY_ABSENT' },
  { kind: 'current-backup', path: '.artifacts/m02-current-input-backup-20261129-r3/report.private.json',
    sha256: '33ba1c3402585825b0f23e38243f1909599ef1a1386cd1aa99c23f483c5e4b4a',
    status: 'PASS_COMPLETE_CURRENT_DISK_BACKUP_ONLY' },
  { kind: 'configuration-read', path: '.artifacts/m02-config-prerequisites-20261128-r4/report.private.json',
    sha256: '1e4edbbbc755e94c0497a43ea4ef36e96c6d6bc193c21404b7dbf1a49735d2f0',
    status: 'BLOCKED_NATIVE_CURUSER_RETURNS_NO_ROOT' },
  { kind: 'historical-editor-a', path: '.artifacts/owned-module-editor-browser/m03-a-zh-desktop-20261115-r6/report.private.json',
    sha256: '5b89e77884e4900fe53f1a276cb551ae3855896e5a00b44c1ac973d29ceb71da',
    status: 'FAILED' },
  { kind: 'historical-editor-b', path: '.artifacts/owned-module-editor-browser/m03-b-en-desktop-20261115-r7/report.private.json',
    sha256: '123aa11bb6e45c5d819643b61d96875717862a93c8100a8792ca890f4a177866',
    status: 'FAILED' },
]);

export function validatePriorReceipt(bytes, spec) {
  assert.equal(hash(bytes), spec.sha256, `Prior receipt bytes changed: ${spec.kind}`);
  const value = JSON.parse(bytes);
  assert.equal(value.status, spec.status, `Unexpected receipt status: ${spec.kind}`);
  if (spec.kind === 'current-physical') {
    const zero = { centerRows: 0, exactDeveloperRows: 0, exactDeveloperAdminRows: 0 };
    assert.deepEqual(value.firstCounts, zero);
    assert.deepEqual(value.secondCounts, zero);
    assert.equal(value.runtimeUnchanged, true);
    assert.equal(value.boundaries.sqlWrites, 0);
  } else if (spec.kind === 'configuration-read') {
    assert.deepEqual(Object.keys(value.configuration).sort(), ['PSAppType', 'PSPF', 'PSPFStyle']);
    for (const [entity, count] of [['PSPF', 3], ['PSPFStyle', 10], ['PSAppType', 6]]) {
      assert.deepEqual(value.configuration[entity],
        { rows: count, status: 200, sharedCurrentRuntime: true, ownedFixtureRows: false });
    }
    assert.equal(value.accessibleRootCount, 0);
    assert.equal(value.nativeAcceptance, false);
    assert.equal(value.runtimeUnchanged, true);
  } else if (spec.kind.startsWith('historical-editor')) {
    assert.equal(value.nativeAcceptance, false);
    assert.equal(value.acceptedForProduction, false);
    assert.equal(value.restoredBusinessName, true);
    assert.equal(value.boundedEditorSaveAcceptance, false);
  } else if (spec.kind === 'current-backup') {
    assert.equal(value.rollback.executable, false);
    assert.equal(value.rollback.oldLoadedJvmRuntimeRecoveryProven, false);
  } else if (spec.kind === 'current-authority') {
    assert.equal(value.runtimeUnchanged, true);
    assert.equal(value.provider.mountedReadbackVerified, true);
  }
  return value;
}

export function nativeMethodContract(api, entity, name, collectionPath) {
  assert.ok(methodNames.includes(name));
  const published = api.getPSDEServiceAPIs.filter(item => item.codeName === entity);
  assert.equal(published.length, 1);
  assert.equal(collectionPath,
    `/api/ibizmodeling__modeldesign/psdevslnsys/$ROOT_ID/${published[0].codeName2.toLowerCase()}`,
    'Native path must use the actual published entity collection');
  const relations = api.getPSDEServiceAPIRSs.filter(item =>
    item.getMajorPSDEServiceAPI.id === 'PSDevSlnSys' && item.getMinorPSDEServiceAPI.id === entity);
  assert.equal(relations.length, 1, `Need the actual PSDevSlnSys relationship for ${entity}`);
  const selected = relations[0].getPSDEServiceAPIMethods.filter(item => item.name === name);
  const direct = published[0].getPSDEServiceAPIMethods.filter(item => item.name === name);
  assert.equal(selected.length, direct.length, 'Nested and direct action publication differ');
  assert.ok(selected.length <= 1, 'Ambiguous native action');
  if (!selected.length) return { published: false, path: null, name };
  const item = selected[0];
  for (const key of ['name', 'codeName', 'dataAccessAction', 'methodType', 'getPSDEAction',
    'getPSDEServiceAPIMethodInput', 'getPSDEServiceAPIMethodReturn',
    'requestMethod', 'needResourceKey', 'noServiceCodeName']) {
    assert.deepEqual(item[key], direct[0][key], `Nested native action differs: ${key}`);
  }
  assert.ok(item.parentKeyMode === undefined || item.parentKeyMode === 'DEFAULT',
    'Review changed parent-key binding before preparing native routes');
  const expected = {
    Create: ['POST', 'CREATE', false], Get: ['GET', 'READ', true],
    Update: ['PUT', 'UPDATE', true], Remove: ['DELETE', 'DELETE', true],
    ExportModelV2: ['POST', 'READ', true], ImportModelV2: ['POST', 'CREATE', false],
  }[name];
  assert.deepEqual([item.requestMethod, item.dataAccessAction, item.needResourceKey === true], expected);
  const suffix = item.noServiceCodeName ? '' : `/${item.codeName.toLowerCase()}`;
  return { name, published: true, method: item.requestMethod, permission: item.dataAccessAction,
    path: `${collectionPath}${item.needResourceKey ? '/$RECEIPTED_KEY' : ''}${suffix}`,
    input: item.getPSDEServiceAPIMethodInput.type, output: item.getPSDEServiceAPIMethodReturn.type,
    sourceAction: item.getPSDEAction.path };
}

// This classifies evidence requirements. It never dispatches or authorizes a save.
export function classifyEditorRecovery(evidence) {
  if (evidence.dispatched === false) return 'NOT_ATTEMPTED';
  if (evidence.dispatched !== true) return 'DISPATCH_UNKNOWN_RETAIN_FOR_RECOVERY';
  if (evidence.journaledBeforeDispatch !== true || evidence.postDispatchSnapshotVerified !== true) {
    return 'RETAIN_UNCERTAIN_DO_NOT_AUTO_RETRY';
  }
  if (evidence.rejected === true) {
    return evidence.exactPersistenceUnchanged === true
      ? 'REJECTED_NO_PERSISTENCE_DELTA_VERIFIED' : 'REJECTED_PERSISTENCE_UNVERIFIED';
  }
  if (evidence.readbackMatches !== true) return 'SAVE_UNVERIFIED_RETAIN_FOR_RECOVERY';
  if (evidence.restoredByNativeUI !== true || evidence.freshSessionRestoredReadback !== true) {
    return 'SAVED_RESTORATION_REQUIRED';
  }
  if (evidence.fullPhysicalDeltaReviewed !== true) return 'RESTORED_SIDE_EFFECTS_UNVERIFIED';
  if (evidence.browserClosedAndDrained !== true || evidence.browserErrorCount !== 0
      || evidence.failedRequestCount !== 0 || evidence.unexpectedBlockCount !== 0) {
    return 'RESTORED_BROWSER_ACCEPTANCE_FAILED';
  }
  return 'BOUNDED_ROUNDTRIP_EVIDENCE_COMPLETE';
}

function hashLargeFile(directories, workspace, file) {
  const directory = directories.open(dirname(join(workspace, file)));
  directories.verify(directory);
  const target = directories.entry(directory, basename(file));
  const descriptor = fs.openSync(target,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const before = fs.fstatSync(descriptor);
    assert.ok(before.isFile());
    const digest = createHash('sha256');
    const buffer = Buffer.alloc(1024 * 1024);
    let count;
    while ((count = fs.readSync(descriptor, buffer, 0, buffer.length, null)) > 0) {
      digest.update(buffer.subarray(0, count));
    }
    const after = fs.fstatSync(descriptor);
    const current = fs.lstatSync(target);
    assert.equal(current.isSymbolicLink(), false);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) {
      assert.equal(after[key], before[key], 'Input changed during hashing');
      assert.equal(current[key], before[key], 'Input path changed during hashing');
    }
    directories.verify(directory);
    return { path: file, bytes: before.size, sha256: digest.digest('hex') };
  } finally { fs.closeSync(descriptor); }
}

export function buildNativeConfigDiagnosis({ workspace = workspaceDefault } = {}) {
  workspace = resolve(workspace);
  const directories = new PinnedDirectories();
  const inputs = new Map();
  const read = file => {
    const bytes = readPinnedFile(directories, directories.open(dirname(join(workspace, file))),
      basename(file)).data;
    const binding = { path: file, bytes: bytes.length, sha256: hash(bytes) };
    if (inputs.has(file)) assert.deepEqual(inputs.get(file), binding, 'Source changed while reading');
    inputs.set(file, binding);
    return bytes;
  };
  const model = file => JSON.parse(read(`${modelRoot}/${file}`));
  try {
    const five = readNativeFiveDatasetContract({ workspace });
    for (const binding of five.inputs) inputs.set(binding.path, binding);
    const policy = readOwnedModelingConfigPolicy({ read });
    const system = model('PSSYSTEM.json');
    const api = model('PSSYSSERVICEAPIS/ModelAPI.json');
    const sourcePaths = [
      `${core}/dataentity/security/DataEntityAccessManagerBase.java`,
      `${core}/dataentity/security/PSDevCenterDEAccessManager.java`,
      `${core}/dataentity/security/PSDCResourceDEAccessManager.java`,
      `${core}/dataentity/security/PSDevSlnDEAccessManager.java`,
      `${core}/dataentity/security/PSDevSlnSysDEAccessManager.java`,
      `${core}/dataentity/security/PSModelDEAccessManager.java`,
      `${core}/dataentity/DataEntityRuntimeBase.java`,
      `${core}/service/ModelSysServiceAPIRuntimeBase.java`,
      `${core}/dataentity/service/ModelDEServiceAPIRuntime.java`,
      `${core}/util/domain/ImportModelV2Input.java`,
      `${core}/sysutil/ModelEnhancerSysUtilRuntimeBase.java`,
      `${core}/sysutil/addin/PSModelV2ExchangerBase.java`,
      'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/service/DEServiceAPIRuntime.java',
      'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/service/SysServiceAPIRuntime.java',
      'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/dataentity/service/DEServiceAPIRuntime.java',
      'modelingservice/scripts/entrypoint.sh',
      'modelingweb/local-plugins/model-design/enhancements/model-edit-view.tsx',
      'modelingweb/local-plugins/model-design/enhancements/model-edit-document.ts',
      'modelingweb/local-plugins/model-design/enhancements/model-edit-messages.ts',
      'modelingweb/app/tests/owned-module-editor.browser.mjs',
      'scripts/seed-owned-editor-registry-native.mjs',
      'scripts/probe-existing-modeling-config-prerequisites.mjs',
      'scripts/plan-owned-modeling-config-seed.mjs',
      'scripts/native-five-dataset-contract.mjs', 'scripts/owned-modeling-config-policy.mjs',
      'scripts/native-candidate-files.mjs',
      'scripts/prepare-m02-m03-native-config-diagnosis.mjs',
      'scripts/tests/prepare-m02-m03-native-config-diagnosis.test.mjs',
    ];
    for (const file of sourcePaths) read(file);
    for (const plugin of system.getAllPSSysSFPlugins ?? []) {
      const file = `${modelRoot}/PSSYSSFPLUGINS/${plugin.codeName}.json.txt`;
      if (fs.existsSync(join(workspace, file))) read(file);
    }
    const configurations = five.applicationConfig.map(item => {
      const entity = model(item.sourceEntity);
      const app = model(`PSSYSAPPS/ModelDesign/PSAPPDATAENTITIES/${item.entity}.json`);
      const publication = api.getPSDEServiceAPIs.find(row => row.codeName === item.entity);
      return { entity: item.entity, table: item.table, dataSource: item.dataSource,
        fetch: { method: item.method, path: item.readPath, body: item.body },
        requiredPhysicalFields: entity.getAllPSDEFields.filter(field =>
          field.dEFType === 1 && field.allowEmpty === false).map(field => ({
          name: field.name, defaultValue: field.defaultValue ?? null, predefinedType: field.predefinedType ?? null,
        })),
        declaredImporters: [
          ...(entity.getAllPSDEDataImports ?? []), ...(app.getAllPSAppDEDataImports ?? []),
        ].map(row => row.codeName ?? row.name),
        publishedMethods: publication.getPSDEServiceAPIMethods
          .map(row => ({ name: row.name, permission: row.dataAccessAction })),
        genericDataImportEnabled: publication.enableDataImport === true,
        rowOrigin: 'DEFAULT metadata datasource; SQL query and app/model publication are bound inputs',
        officialArchive: null, reviewedMaintenanceImporter: null,
        ordinaryRecordWritesAllowedByDefault: false };
    });
    const initializationEntrypoints = ['PSDevCenter', 'PSDevUser', 'PSDevSln', 'PSDevSlnSys'].map(entity => {
      const app = model(`PSSYSAPPS/Central/PSAPPDATAENTITIES/${entity}.json`);
      const backend = api.getPSDEServiceAPIs.find(row => row.codeName === entity);
      assert.equal(app.sysAPITag, 'ModelAPI');
      assert.equal(app.dEAPICodeName2, backend.codeName2.toLowerCase());
      const names = ['Create', 'CreateEx', 'Get', 'Update', 'FetchDefault', 'FetchCurDC', 'FetchCurUser'];
      return { entity,
        published: backend.getPSDEServiceAPIMethods.filter(row => names.includes(row.name)).map(row => ({
          name: row.name, method: row.requestMethod, permission: row.dataAccessAction,
          path: `/api/ibizmodeling__central/${app.dEAPICodeName2}${row.needResourceKey ? '/$RECEIPTED_KEY' : ''}`
            + (row.noServiceCodeName ? '' : `/${row.codeName.toLowerCase()}`),
          executed: false,
        })),
        clientDeclaredWithoutBackendAction: app.getAllPSAppDEMethods.filter(row => names.includes(row.codeName)
          && !backend.getPSDEServiceAPIMethods.some(method => method.name === row.codeName)).map(row => row.codeName),
      };
    });
    const entities = five.datasets.map(item => {
      const source = model(item.sourceEntity);
      const methods = Object.fromEntries(methodNames.map(name =>
        [name, nativeMethodContract(api, item.entity, name, item.collectionPath)]));
      for (const method of Object.values(methods).filter(value => value.published)) {
        const action = model(method.sourceAction);
        const embedded = source.getAllPSDEActions.filter(row => row.name === method.name);
        assert.equal(embedded.length, 1);
        assert.deepEqual(action, embedded[0], 'Standalone action differs from embedded entity bytes');
      }
      const associations = (source.getMinorPSDERs ?? []).filter(row => row.getPSPickupDEField).map(row => ({
        field: row.getPSPickupDEField.name,
        target: row.getMajorPSDataEntity?.path ?? row.getMajorPSDataEntity?.id,
        relation: row.name,
      }));
      return { entity: item.entity, dataSource: item.dataSource, table: item.table,
        keyField: item.keyField, nameField: item.nameField, methods,
        fetch: { method: 'POST', path: item.fetchPath, predicate: item.predicate },
        requiredPhysicalFields: item.requiredPhysicalModelFields,
        nativeCreateTemplate: { ...item.nativeCreatePayloadTemplate, [item.keyField]: undefined },
        associations, jsonEditorPublished: methods.ExportModelV2.published && methods.ImportModelV2.published,
        prerequisites: ['Normal authenticated developer, actual center and native selected PSDevSlnSys',
          'Own issued root and logical PSSYSTEMID; editor grant, validity and expiry verified',
          ...(item.entity === 'PSSysApp' ? ['Same-session coherent PSPF/PSPFStyle/PSAppType triple; style belongs to center or is shared'] : []),
          'Private before/after full-column baseline, dispatch journal and native cleanup'],
        rejectionCases: ['Nonmember/readonly/expired grant, foreign center/root or key',
          'Tampered logical system ID and associated IDs, including ImportModelV2 model/scope where published',
          ...associations.filter(row => row.field !== 'PSSYSTEMID')
            .map(row => `Existing foreign associated ${row.field} on Create/Update; reject and prove no delta`)],
        rejectionExecuted: false, crudExecuted: false };
    });
    const receipts = priorReceipts.map(spec => {
      const value = validatePriorReceipt(read(spec.path), spec);
      return { ...spec, value };
    });
    const get = kind => receipts.find(row => row.kind === kind).value;
    const provider = hashLargeFile(directories, workspace, providerPath);
    assert.equal(provider.sha256, get('current-authority').provider.sha256,
      'Current provider differs from the identity receipt');
    assert.equal(provider.sha256, get('current-backup').provider.sha256,
      'Current provider differs from the backup receipt');
    const report = {
      contract: 'm02-m03-source-bound-native-config-diagnosis-v1',
      status: 'BLOCKED_LEGITIMATE_CENTER_INITIALIZATION',
      generatedAt: new Date().toISOString(), candidateExecutable: false,
      inputs: [...inputs.values()].sort((a, b) => a.path.localeCompare(b.path)), provider,
      configuration: { entities: configurations, policy,
        historicalSharedCounts: get('configuration-read').configuration,
        countsReprobedThisRun: false, coherentTripleForCurrentCenterVerified: false,
        coherenceRules: ['Actual unique native IDs and nonempty display names',
          'PSPF.VALIDFLAG=1 and PSPF.PSAPPTYPEID matches the selected PSAppType',
          'PSPFStyle.PSPFID matches PSPF; style center is the native actor center or shared null',
          'The chooser is a client preflight; it does not prove server rejection of a tampered association'],
        suppliedConfigRows: 0, configurationWrites: 0,
        genericImportContract: {
          metadataFlagIsMaintenanceAuthorization: false,
          namedImportersDeclared: false,
          sourceEntry: 'DEServiceAPIRuntime.onImportData resolves import runtime then checks its create action, default CREATE, before importing',
          sourceCloudAsyncEntry: 'Cloud DEServiceAPIRuntime.onAsyncImportData2 checks record CREATE before import/job submission',
          defaultRecordCreateAllowed: false, normalAuthenticatedMaintenanceVerified: false,
          genericImporterRuntimeAvailabilityVerified: false, sourceOnly: true,
        },
        sourcePluginOverrides: (system.getAllPSSysSFPlugins ?? []).filter(row =>
          /^(?:PSPF|PSPFStyle|PSAppType|PSConfig)DEAccessManager$/i.test(row.codeName ?? row.pluginCode ?? '')),
        missingOwnedReconstructionInputs: ['Official publisher/version/license-bound configuration archive',
          'Reviewed authenticated maintenance importer and recovery for configuration records'] },
      initialization: {
        entrypoints: initializationEntrypoints,
        centerCreate: 'Not published in ModelAPI; maintained center manager rejects CREATE and DELETE',
        developerCreate: 'Published Create/CreateEx require existing center UPDATE permission; CreateEx is not a bootstrap',
        solutionCreate: 'Published native Create requires a real center administrator',
        rootCreate: 'Published PSDevSlnSys Create delegates to PSDevSln UPDATE permission',
        oldEntrypoint: 'Asserted task RPC operation identity plus SQL/config writes; not a verified ordinary-auth bootstrap',
        currentReceiptCounts: get('current-physical').firstCounts,
        newIdentityProbeExecuted: false,
        legitimateBootstrapEstablished: false, bootstrapActionEmitted: false,
        scope: 'Exact native employee tenant/login from the bound November 29 receipt, not all centers/accounts' },
      entities,
      editor: {
        normalFormSave: 'PUT own nested entity/key; native Get and fresh-session UI readback',
        jsonSave: 'ExportModelV2 preflight -> ImportModelV2 with actual key/model/srfmodelv2scope -> ExportModelV2 semantic comparison',
        importPermission: 'CREATE, even when updating an existing JSON model; not ordinary UPDATE',
        concurrency: 'Export/compare preflight is not an atomic server CAS',
        transportUncertainty: 'The view sets committed after a successful response; a thrown import request cannot prove no server write, so the independent dispatch journal and post-dispatch snapshot remain mandatory',
        restore: 'Retain original own business values; restore through the same permitted native UI, then a third-session readback',
        recovery: 'Uncertain dispatch/snapshot failure retains fixture; no automatic retry, direct SQL reset or silent cleanup',
        errorContract: ['Invalid JSON/non-object/nonfinite number blocks dispatch',
          'Conflict prevents import; denied/failed import keeps the draft and error visible',
          'Acknowledgement without matching readback is unverified',
          'Read-only or disposed views cannot save; delayed completion cannot mutate a closed view',
          'Capture console/unhandled promises/HTTP failures; decide only after browser close and evidence drain'],
        sourceRejectionLimit: 'PSModelDEAccessManager binds the authorized root and rewrites logical PSSYSTEMID; this is not evidence of HTTP rejection or validation of every associated ID',
        physicalEffects: five.lifecycle,
        historicalResults: receipts.filter(row => row.kind.startsWith('historical-editor')).map(row => ({
          kind: row.kind, status: row.value.status, locale: row.value.locale,
          restoredBusinessName: row.value.restoredBusinessName,
          freshSessionReadbackObserved: row.value.freshSessionReadbackObserved,
          currentVersionAcceptance: false,
        })),
        jsonEditorMissingPublication: entities.filter(row => !row.jsonEditorPublished).map(row => row.entity),
        allEightEditorCombinationsVerified: false, nativeSaveRestoreExecuted: false },
      blockers: [
        'No legitimate center administrator or supported authenticated center initialization channel established',
        'Current exact tenant/login receipt has zero center/developer/admin rows; current native root list is empty in its receipt',
        'Historical nonempty shared configuration counts do not prove a coherent triple for this center or provenance for an owned rebuild',
        'PSSysSFPub has CRUD but no published ExportModelV2/ImportModelV2 pair; do not invent a JSON editor route',
        'Current loaded JVM model/plugin bytes and importer side effects are not established by mounted disk hashes',
        'Current disk backup is not a loaded JVM/database recovery point; reload/initialization remains gated',
        'Cross-center/tampered-association HTTP rejection and current editor save/readback/restore are unexecuted',
      ],
      boundaries: { sourceBoundDiagnosisOnly: true, nativeAcceptance: false, permissionAcceptance: false,
        parentM02M03Accepted: false, httpRequests: 0, sqlRequests: 0, sharedWrites: 0,
        dockerLifecycleOperations: 0, modelReload: false, controllerInjection: false },
      receipts: receipts.map(({ value, ...binding }) => ({ ...binding, rereadThisRun: true,
        runtimeReplayedThisRun: false })),
    };
    report.inputsManifestSha256 = hash(json(report.inputs));
    for (const binding of report.inputs) {
      assert.deepEqual(hashLargeFile(directories, workspace, binding.path), binding,
        'Bound source/receipt changed during preparation');
    }
    return report;
  } finally { directories.close(); }
}

export function runtimeIdentity(container) {
  return { name: container.Name, id: container.Id, image: container.Image,
    startedAt: container.State.StartedAt, restartCount: container.RestartCount,
    running: container.State.Running, configSha256: hash(json(container.Config)),
    mounts: [...container.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)),
    networkSha256: hash(json(container.NetworkSettings.Networks)) };
}

export function observeMountedDiagnosis(report, { workspace = workspaceDefault, execute = spawnSync } = {}) {
  const run = args => {
    const result = execute('docker', args, { encoding: 'utf8', timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
    assert.ok(result.status === 0 && !result.error && !result.signal, 'Read-only Docker observation failed');
    return result.stdout;
  };
  const before = JSON.parse(run(['inspect', 'modelingservice']))[0];
  assert.equal(before.Name, '/modelingservice');
  assert.equal(before.State.Running, true);
  assert.equal(before.Config.Labels?.['com.docker.compose.project.working_dir'], join(workspace, 'plm/deploy/compose'));
  for (const [destination, source] of [['/app/model', modelRoot], ['/ibizservicerunner-provider.jar', providerPath]]) {
    const mounts = before.Mounts.filter(row => row.Destination === destination);
    assert.equal(mounts.length, 1);
    assert.equal(mounts[0].Source, join(workspace, source));
    assert.equal(mounts[0].RW, false);
  }
  const expected = [...report.inputs.filter(row => row.path.startsWith(`${modelRoot}/`))
    .map(row => ({ sha256: row.sha256, path: `/app/model/${relative(modelRoot, row.path)}` })),
  { sha256: report.provider.sha256, path: '/ibizservicerunner-provider.jar' }];
  const observed = run(['exec', before.Id, 'sha256sum', ...expected.map(row => row.path)])
    .trim().split('\n').map(line => {
      const match = /^([a-f0-9]{64})  (\/.*)$/.exec(line);
      assert.ok(match, 'Unexpected mounted hash result');
      return { sha256: match[1], path: match[2] };
    });
  assert.deepEqual(observed, expected, 'Current mounted input differs from source bytes');
  const after = JSON.parse(run(['inspect', before.Id]))[0];
  assert.deepEqual(runtimeIdentity(after), runtimeIdentity(before), 'Runtime identity/configuration changed');
  return { status: 'PASS_CURRENT_MOUNTED_DISK_BYTES_ONLY', runtime: runtimeIdentity(before),
    runtimeUnchanged: true, filesVerified: observed.length, mountedHashesSha256: hash(json(observed)),
    scope: 'Selected source/model/provider files only; no atomic complete model-folder or loaded JVM snapshot',
    loadedJvmModelVerified: false, nativeObjectAuthorizationVerified: false,
    dockerCommands: ['inspect', 'exec sha256sum', 'inspect'] };
}

function inspectSealedLibraries(workspace) {
  const provider = join(workspace, providerPath);
  const run = args => {
    const result = spawnSync('unzip', args, { timeout: 30000, maxBuffer: 64 * 1024 * 1024 });
    assert.ok(result.status === 0 && !result.error && !result.signal, 'Sealed provider archive inspection failed');
    return result.stdout;
  };
  const entries = run(['-Z1', provider]).toString('utf8').trim().split('\n');
  return ['modeling-core', 'runtime', 'cloud-core'].map(name => {
    const matches = entries.filter(file => new RegExp(`^BOOT-INF/lib/ibiz-${name}-[^/]+[.]jar$`).test(file));
    assert.equal(matches.length, 1, `Need one unambiguous sealed ${name} dependency`);
    const bytes = run(['-p', provider, matches[0]]);
    assert.ok(bytes.length > 0);
    return { entry: matches[0], bytes: bytes.length, sha256: hash(bytes),
      classesExecutedOrSourceEquivalenceVerified: false };
  });
}

export function writeNativeConfigDiagnosis({ output, workspace = workspaceDefault, observeRuntime = false } = {}) {
  workspace = resolve(workspace);
  output = resolve(output);
  assert.equal(dirname(output), join(workspace, '.artifacts'));
  assert.match(basename(output), /^m02-m03-native-config-[A-Za-z0-9-]+$/);
  const directories = new PinnedDirectories();
  try {
    const destination = directories.open(output, { create: true, exclusive: true });
    const report = buildNativeConfigDiagnosis({ workspace });
    report.sealedLibraries = inspectSealedLibraries(workspace);
    report.runtimeObservation = observeRuntime
      ? observeMountedDiagnosis(report, { workspace }) : { status: 'NOT_REQUESTED', loadedJvmModelVerified: false };
    assert.deepEqual(hashLargeFile(directories, workspace, providerPath), report.provider,
      'Provider changed after archive/runtime observation');
    directories.write(destination, 'diagnosis.private.json', json(report));
    const bytes = readPinnedFile(directories, destination, 'diagnosis.private.json').data;
    return { status: report.status, candidateExecutable: false, reportPath: relative(workspace,
      join(output, 'diagnosis.private.json')), reportSha256: hash(bytes),
    inputsManifestSha256: report.inputsManifestSha256, providerSha256: report.provider.sha256,
    sealedLibraries: report.sealedLibraries,
    runtimeObservation: report.runtimeObservation.status, runtimeUnchanged: report.runtimeObservation.runtimeUnchanged ?? null,
    filesVerified: report.runtimeObservation.filesVerified ?? 0,
    jsonEditorMissingPublication: report.editor.jsonEditorMissingPublication,
    historicalSharedCounts: Object.fromEntries(Object.entries(report.configuration.historicalSharedCounts)
      .map(([entity, value]) => [entity, value.rows])), nativeAcceptance: false };
  } finally { directories.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { output: { type: 'string' }, 'observe-runtime': { type: 'boolean' } } });
  assert.ok(values.output, 'Pass --output with a fresh private m02-m03-native-config directory');
  console.log(json(writeNativeConfigDiagnosis({ output: values.output, observeRuntime: values['observe-runtime'] })));
}
