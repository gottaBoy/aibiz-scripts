import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import test, { after } from 'node:test';
const { prepareModelingProvisioning, prepareModelingCleanup, verifyPreparedProvisioning,
  prepareModelingObservationIntegration, verifyPreparedModelingObservation, observationSourceRoles,
  parsePreparationJson, provisioningSourceRoles, validateProvisioningJournal, ProvisioningPreparationError }
  = await import(process.env.AIBIZ_MODELING_PREPARATION_TEST_MODULE
    ? pathToFileURL(process.env.AIBIZ_MODELING_PREPARATION_TEST_MODULE)
    : new URL('../prepare-modeling-native-provisioning.mjs', import.meta.url));
import { workspace, modelRoot } from '../modeling-native-provisioning-candidate.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
assert(process.execArgv.includes('--max-old-space-size=192'));
assert(process.execArgv.includes('--max-semi-space-size=4'));
const testParent = process.env.AIBIZ_MODELING_TEST_ARTIFACTS ?? path.join(workspace, '.artifacts');
const root = fs.mkdtempSync(path.join(testParent, 'all25-modeling-preparation-tests-'));
fs.chmodSync(root, 0o700);
const children = `/proc/self/task/${process.pid}/children`;
const globals = Object.getOwnPropertyNames(globalThis);
const originalFs = Object.fromEntries(['readFileSync', 'readSync', 'closeSync', 'writeFileSync', 'mkdirSync', 'fstatSync']
  .map(key => [key, fs[key]]));
const receipts = [];
const publicationCases = [];
function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value)
    ? value : JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  return pin(file);
}
function pin(file) {
  const bytes = fs.readFileSync(file);
  return { file, bytes: bytes.length, sha256: hash(bytes) };
}
function rewrite(file, value) {
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
  return pin(file);
}
const json = file => JSON.parse(fs.readFileSync(file));
function fixture() {
  const base = path.join(root, randomUUID()); fs.mkdirSync(base, { mode: 0o700 });
  const privateRoot = path.join(base, '.artifacts', 'inputs'); fs.mkdirSync(privateRoot, { recursive: true, mode: 0o700 });
  const actor = { tenantId: 'native-tenant', nativeCenterId: 'native-default-center',
    organizationId: 'native-org', personId: 'native-person', loginName: 'native-login',
    uaaUserId: 'native-uaa', deploymentSystemId: 'native-system' };
  const sources = {};
  for (const [role, relative] of Object.entries(provisioningSourceRoles)) {
    let value = 'controlled source';
    if (role === 'initializer') value = 'class ModelingNativeProvisioningSysUtilRuntime extends SysUtilRuntimeBase';
    if (role === 'utilityRuntime') value = '"sysutil." + PSModelUtils.calcUniqueTag';
    if (role === 'modelUtils') value = 'iPSSystemModule.getCodeName(), strTag';
    if (role === 'systemModel') value = { name: 'Controlled', getAllPSSystemModules: [
      { codeName: 'Core', dynaModelFilePath: 'PSMODULES/Core.json' }],
    getAllPSSysUtils: [], getAllPSSysSFPlugins: [] };
    if (role === 'moduleModel') value = { codeName: 'Core', dynaModelFilePath: 'PSMODULES/Core.json' };
    if (role === 'serviceModel') value = { getPSDEServiceAPIs: [
      { getPSDataEntity: { path: 'PSDevCenter.json/PSDevCenter.json' },
        getPSDEServiceAPIMethods: ['Get', 'Update', 'FetchDefault'].map(name => ({ name })) },
      { getPSDataEntity: { path: 'PSDevUser.json/PSDevUser.json' },
        getPSDEServiceAPIMethods: [{ name: 'CreateEx', requestMethod: 'POST', dataAccessAction: 'CREATE' }] },
    ] };
    if (role === 'developerModel') value = { getMinorPSDERs: [{ dERType: 'DERINHERIT',
      typeValue: 'USER', getMajorPSDataEntity: { path: 'entities/PSDevUserObj.json' } }] };
    if (role === 'developerObjectModel') value = { name: 'PSDevUserObj' };
    if (role === 'createExModel') value = { actionMode: 'CREATE', actionType: 'USERCUSTOM', dataAccessAction: 'CREATE' };
    sources[role] = write(path.join(base, relative), value);
  }
  const provider = write(path.join(privateRoot, 'provider.jar'), 'tiny pinned provider');
  const configuration = write(path.join(privateRoot, 'configuration.private.json'), { native: 'configuration snapshot' });
  const observation = { schema: 'modeling-native-provisioning-observation-v1', runId: 'owned-modeling-prepare-test',
    observedAt: '2026-12-04T17:00:00Z', sessionReference: 'native-session-observation-reference',
    authentication: { personId: actor.personId, loginName: actor.loginName, uaaUserId: actor.uaaUserId },
    employee: { tenantId: actor.tenantId, organizationId: actor.organizationId, personId: actor.personId,
      uaaUserId: actor.uaaUserId, deploymentSystemId: actor.deploymentSystemId },
    runtime: { deploymentSystemId: actor.deploymentSystemId, nativeCenterId: actor.nativeCenterId,
      provider: structuredClone(provider), configuration: structuredClone(configuration), systemModel: structuredClone(sources.systemModel) },
    upstreamEmployee: { personId: actor.personId, loginName: actor.loginName, organizationId: actor.organizationId,
      linkedEmployeeCount: 0, employeeSha256: hash('original employee'), roleLinksSha256: hash('original roles') },
    namespace: { centerId: actor.nativeCenterId, developerId: actor.personId, mappedLogin: actor.loginName,
      centerRows: 0, developerRows: 0, inheritedObjectRows: 0, loginRows: 0, solutionRows: 0, rootRows: 0 },
    evidence: {} };
  for (const role of ['authentication', 'employee', 'runtime', 'upstreamEmployee', 'namespace'])
    observation.evidence[role] = write(path.join(privateRoot, role + '.json'), observation[role]);
  const observedPin = write(path.join(privateRoot, 'observation.json'), observation);
  const authorization = { schema: 'modeling-native-provisioning-authorization-v1', runId: observation.runId,
    identity: actor, observationSha256: observedPin.sha256, operation: 'FIRST_CENTER_AND_DEVELOPER',
    centerName: '中文中心😀e\u0301 "quoted" \\ \nline', developerName: 'Developer 用户',
    allowCreateCenter: true, grantCenterAdministrator: true,
    actions: { create: ['PSDEVCENTER.Create', 'PSDEVUSER.CreateEx'], cleanup: ['PSDEVUSER.Remove', 'PSDEVCENTER.Remove'] },
    reviewedBy: 'controlled-reviewer', reviewedAt: '2026-12-04T17:00:01Z' };
  const authPin = write(path.join(privateRoot, 'authorization.json'), authorization);
  const recovery = { schema: 'modeling-native-provisioning-recovery-v1', runId: observation.runId,
    provider: structuredClone(provider), configuration: structuredClone(configuration), systemModel: structuredClone(sources.systemModel),
    databaseRecoveryReceipt: write(path.join(privateRoot, 'db-recovery.json'), { controlled: true }),
    loadedRuntimeRecoveryReceipt: write(path.join(privateRoot, 'runtime-recovery.json'), { controlled: true }),
    procedure: write(path.join(privateRoot, 'recovery-procedure.txt'), 'Controlled recovery procedure; no actual native acceptance') };
  const intent = { schema: 'modeling-native-provisioning-preparation-v1', runId: observation.runId,
    centerName: authorization.centerName, developerName: authorization.developerName,
    authorization: authPin, observation: observedPin, recovery: write(path.join(privateRoot, 'recovery.json'), recovery),
    sources, provider, configuration };
  const intentPin = write(path.join(privateRoot, 'intent.json'), intent);
  const output = path.join(base, '.artifacts/modeling-native-provisioning-prepared-controlled');
  const prepare = () => prepareModelingProvisioning({ input: intentPin.file, sha256: pin(intentPin.file).sha256,
    output, workspaceRoot: base });
  function seal() { rewrite(intentPin.file, intent); }
  function changeObservation(change) {
    change(observation);
    for (const role of ['authentication', 'employee', 'runtime', 'upstreamEmployee', 'namespace'])
      observation.evidence[role] = rewrite(observation.evidence[role].file, observation[role]);
    intent.observation = rewrite(observedPin.file, observation);
    authorization.observationSha256 = intent.observation.sha256;
    intent.authorization = rewrite(authPin.file, authorization); seal();
  }
  return { base, privateRoot, actor, sources, observation, authorization, recovery, intent, intentPin,
    output, prepare, seal, changeObservation };
}
function refuses(fn, code) {
  assert.throws(fn, error => error instanceof ProvisioningPreparationError && error.code === code);
}
function resealModel(f, system, module) {
  if (module) f.intent.sources.moduleModel = rewrite(f.sources.moduleModel.file, module);
  f.intent.sources.systemModel = rewrite(f.sources.systemModel.file, system);
  f.changeObservation(observed => { observed.runtime.systemModel = f.intent.sources.systemModel; });
  f.recovery.systemModel = f.intent.sources.systemModel;
  f.intent.recovery = rewrite(f.intent.recovery.file, f.recovery);
  f.seal();
}
function whenRead(fileToMatch, operation, change) {
  const original = fs.readFileSync;
  let changed = false;
  fs.readFileSync = function (file, ...args) {
    const value = Reflect.apply(original, this, [file, ...args]);
    const actual = typeof file === 'number' ? fs.readlinkSync(`/proc/self/fd/${file}`) : file;
    if (!changed && actual === fileToMatch) { changed = true; change(); }
    return value;
  };
  try { operation(); } finally { fs.readFileSync = original; }
  assert(changed);
}
function afterManifest(operation, change, fragment = '"contract": "modeling-native-deployment-provisioning-v1"') {
  const original = fs.writeFileSync;
  let changed = false;
  fs.writeFileSync = function (file, data, ...args) {
    const value = Reflect.apply(original, this, [file, data, ...args]);
    if (!changed && Buffer.isBuffer(data) && data.toString().includes(fragment)) {
      changed = true; change();
    }
    return value;
  };
  try { operation(); } finally { fs.writeFileSync = original; }
  assert(changed);
}
function duringFinalRead(fileToMatch, published, operation, change) {
  const original = fs.readSync;
  let changed = false;
  fs.readSync = function (fd, ...args) {
    const value = Reflect.apply(original, this, [fd, ...args]);
    if (!changed && fs.existsSync(published) && fs.readlinkSync(`/proc/self/fd/${fd}`) === fileToMatch) {
      changed = true; change();
    }
    return value;
  };
  try { operation(); } finally { fs.readSync = original; }
  assert(changed);
}
function publicationRefuses(scenario, operation, code) {
  let result, failure;
  try { result = operation(); } catch (error) { failure = error; }
  publicationCases.push({ scenario, expectedCode: code, actualCode: failure?.code ?? null,
    returnedStatus: result?.status ?? null, returnedPin: result?.receipt ?? null,
    refused: failure instanceof ProvisioningPreparationError && failure.code === code });
  assert(failure instanceof ProvisioningPreparationError, `${scenario}: expected refusal, returned ${result?.status}`);
  assert.equal(failure.code, code);
}

function observationFixture(f = fixture()) {
  const sources = { ...f.intent.sources };
  for (const [role, relative] of Object.entries(observationSourceRoles))
    if (!Object.hasOwn(sources, role))
      sources[role] = write(path.join(f.base, relative), fs.readFileSync(path.join(workspace, relative)));
  const authorization = { schema: 'modeling-native-observation-authorization-v1', runId: f.intent.runId,
    identity: structuredClone(f.actor), operation: 'OBSERVE_OWN_INPUTS',
    reviewedBy: 'controlled-observation-reviewer', reviewedAt: '2026-12-05T23:00:00Z' };
  const intent = { schema: 'modeling-native-observation-integration-v1', runId: f.intent.runId,
    identity: structuredClone(f.actor), authorization: write(path.join(f.privateRoot, 'observe-authorization.json'), authorization),
    sources, provider: f.intent.provider, configuration: f.intent.configuration };
  const input = write(path.join(f.privateRoot, 'observe-intent.json'), intent);
  const output = f.output + '-observation';
  const prepare = () => prepareModelingObservationIntegration({ input: input.file,
    sha256: pin(input.file).sha256, output, workspaceRoot: f.base });
  const seal = () => rewrite(input.file, intent);
  return { f, sources, intent, authorization, input, output, prepare, seal };
}

test('observation integration emits the native adapter registration and exact read-only settings before any completed snapshot', () => {
  assert.equal(typeof prepareModelingObservationIntegration, 'function', 'The pre-observation integration entry is required');
  const c = observationFixture(), prepared = c.prepare(), receipt = json(prepared.receipt.file);
  assert.equal(prepared.status, 'OBSERVATION_INTEGRATION_PREPARED_REVIEW_REQUIRED');
  assert.equal(receipt.outputs.length, 7);
  const overlay = json(path.join(c.output, 'PSSYSTEM.observation.candidate.private.json'));
  assert.deepEqual(overlay.getAllPSSysUtils.map(row => row.codeName),
    ['ModelingNativeProvisioning', 'ModelingNativeProvisioningObserver']);
  const observer = json(path.join(c.output, 'observer.utility.candidate.private.json'));
  assert.equal(observer.utilTag, 'DEVOPS'); assert.equal(observer.getPSSystemModule.path, 'PSMODULES/Core.json');
  assert.equal(json(path.join(c.output, 'observer.plugin.candidate.private.json')).rTObjectName,
    'net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningDevOpsUtilRuntime');
  const settings = json(path.join(c.output, 'settings.observation.candidate.private.json')).settings;
  assert.equal(Object.keys(settings).length, 7);
  assert.equal(settings['sysutil.core.modelingnativeprovisioning.observation-utility-id'],
    'PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json');
  assert.equal(settings['sysutil.core.modelingnativeprovisioningobserver.initializer-id'],
    settings['sysutil.core.modelingnativeprovisioning.observation-utility-id']);
  assert.equal(settings['sysutil.core.modelingnativeprovisioningobserver.target-system-id'], c.f.actor.deploymentSystemId);
  assert.deepEqual(JSON.parse(settings['sysutil.core.modelingnativeprovisioning.observation-identity']), c.f.actor);
  assert(Object.keys(settings).every(key => !/manifest|journal/.test(key)));
  const invocation = json(path.join(c.output, 'invocation.observation.private.json'));
  assert.equal(invocation.path, '/native-system/devops/modelingnativeprovisioningobserve');
  assert.deepEqual(invocation.body, {}); assert.equal(invocation.key, null); assert.equal(invocation.tag, null);
  assert.equal(invocation.capture.completePreparationObservation, false);
  assert.equal(invocation.provisionOrCleanupInvoked, false);
  assert.equal(invocation.automaticStartupReloadOrActivation, false);
  assert.equal(invocation.authenticatedInvocation, false);
  assert.equal(fs.existsSync(path.join(c.output, 'manifest.private.json')), false);
  assert.equal(fs.existsSync(path.join(c.output, 'journal')), false);
  for (let attempt = 0; attempt < 2; attempt++)
    verifyPreparedModelingObservation({ preparation: prepared.receipt.file,
      sha256: prepared.receipt.sha256, workspaceRoot: c.f.base });
  assert.deepEqual(pin(prepared.receipt.file), prepared.receipt);
  assert.throws(c.prepare, /Existing destination/);
  receipts.push({ receipt: prepared.receipt, fixtureOnly: true, observationOnly: true });
});

test('observation integration refuses foreign review identity write operations extra fields and source drift', () => {
  for (const kind of ['identity', 'write-mode', 'missing-field', 'invented-observation', 'adapter-drift', 'invalid-adapter']) {
    const c = observationFixture();
    if (kind === 'identity') c.intent.identity.personId = 'foreign-person';
    if (kind === 'write-mode') {
      c.authorization.operation = 'FIRST_CENTER_AND_DEVELOPER';
      c.intent.authorization = rewrite(c.intent.authorization.file, c.authorization);
    }
    if (kind === 'missing-field') delete c.intent.identity.uaaUserId;
    if (kind === 'invented-observation') c.intent.namespace = { centerRows: 0 };
    if (kind === 'adapter-drift') fs.appendFileSync(c.sources.observationAdapter.file, 'drift');
    if (kind === 'invalid-adapter')
      c.intent.sources.observationAdapter = rewrite(c.sources.observationAdapter.file, 'foreign adapter');
    c.seal();
    refuses(c.prepare, ['identity', 'write-mode'].includes(kind) ? 'AUTHORIZATION_MISMATCH'
      : kind === 'adapter-drift' ? 'INPUT_DRIFT' : kind === 'invalid-adapter' ? 'REGISTRATION_CONFLICT' : 'INVALID_INPUT');
    assert.equal(fs.existsSync(c.output), false);
  }
});

test('observation integration refuses competing native DevOps declarations cache aliases and dangling standalone targets', () => {
  for (const kind of ['devops', 'cache', 'standalone']) {
    const c = observationFixture();
    const relative = 'PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioningObserver.json';
    if (kind === 'standalone') {
      const file = path.join(c.f.base, modelRoot, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.symlinkSync(path.join(c.f.base, 'absent'), file);
    } else {
      const system = json(c.sources.systemModel.file);
      if (kind === 'devops') system.getAllPSSysUtils.push({
        codeName: 'OtherDevOps', dynaModelFilePath: 'other.json', utilTag: 'DEVOPS' });
      else system.other = { codeName: 'CacheAlias', dynaModelFilePath: relative };
      c.intent.sources.systemModel = rewrite(c.sources.systemModel.file, system); c.seal();
    }
    refuses(c.prepare, 'REGISTRATION_CONFLICT');
    assert.equal(fs.existsSync(c.output), false);
  }
});

test('observation integration keeps publication failure output pins and late source markers fail closed', () => {
  const c = observationFixture(), published = path.join(c.output, 'preparation.private.json');
  afterManifest(() => refuses(c.prepare, 'INPUT_DRIFT'),
    () => fs.appendFileSync(c.sources.observationAdapter.file, '\n'),
    '"schema": "modeling-native-observation-integration-prepared-v1"');
  assert(fs.existsSync(published));
  assert.equal(json(path.join(c.output, 'preparation-failure.private.json')).code, 'INPUT_DRIFT');
  const d = observationFixture();
  afterManifest(() => refuses(d.prepare, 'INPUT_DRIFT'),
    () => fs.appendFileSync(path.join(d.output, 'settings.observation.candidate.private.json'), '\n'),
    '"schema": "modeling-native-observation-integration-prepared-v1"');
  const e = observationFixture(), prepared = e.prepare();
  whenRead(e.sources.observationAdapter.file, () => refuses(() => verifyPreparedModelingObservation({
    preparation: prepared.receipt.file, sha256: prepared.receipt.sha256, workspaceRoot: e.f.base }), 'JOURNAL_REVIEW_REQUIRED'),
  () => write(path.join(e.output, 'preparation-failure.private.json'), { status: 'FAILED_NOT_EXECUTABLE' }));
});

test('observation integration verification rejects resealed setting changes and distinguishes active model from baseline', () => {
  const c = observationFixture(), prepared = c.prepare(), receipt = json(prepared.receipt.file);
  const settingsPath = path.join(c.output, 'settings.observation.candidate.private.json'), value = json(settingsPath);
  const invocation = json(path.join(c.output, 'invocation.observation.private.json'));
  assert.notDeepEqual(invocation.capture.runtimeModelCandidate, invocation.capture.baselineSourceModel);
  assert.equal(invocation.capture.baselineIsNotAReplacementForTheActiveModelPin, true);
  value.settings['sysutil.core.modelingnativeprovisioningobserver.target-system-id'] = 'foreign-system';
  const changed = rewrite(settingsPath, value);
  receipt.outputs[receipt.outputs.findIndex(row => row.file === settingsPath)] = changed;
  const resealed = rewrite(prepared.receipt.file, receipt);
  refuses(() => verifyPreparedModelingObservation({ preparation: resealed.file,
    sha256: resealed.sha256, workspaceRoot: c.f.base }), 'INPUT_DRIFT');
});

test('observation integration uses the native group prefix and preserves every current unrelated model declaration', () => {
  const f = fixture(), system = json(f.sources.systemModel.file), module = json(f.sources.moduleModel.file);
  const group = { codeName: 'PrivateGroup', dynaModelFilePath: 'PSSYSMODELGROUPS/PrivateGroup.json' };
  module.getPSSysModelGroup = { modelref: true, path: group.dynaModelFilePath };
  system.getAllPSSystemModules = [structuredClone(module)]; system.getAllPSSysModelGroups = [group];
  f.intent.sources.moduleGroupModel = write(path.join(f.base, modelRoot, group.dynaModelFilePath), group);
  resealModel(f, system, module);
  const c = observationFixture(f), grouped = c.prepare();
  const settings = json(path.join(c.output, 'settings.observation.candidate.private.json')).settings;
  assert.equal(settings['sysutil.privategroup.core.modelingnativeprovisioningobserver.initializer-id'],
    'PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json');
  verifyPreparedModelingObservation({ preparation: grouped.receipt.file, sha256: grouped.receipt.sha256, workspaceRoot: f.base });
  const d = observationFixture();
  for (const [role, relative] of Object.entries(observationSourceRoles))
    d.intent.sources[role] = rewrite(d.sources[role].file, fs.readFileSync(path.join(workspace, relative), 'utf8'));
  d.seal();
  const actual = d.prepare(), generated = json(path.join(d.output, 'PSSYSTEM.observation.candidate.private.json'));
  generated.getAllPSSysUtils.splice(-2); generated.getAllPSSysSFPlugins.splice(-2);
  assert.deepEqual(generated, json(path.join(workspace, modelRoot, 'PSSYSTEM.json')));
  verifyPreparedModelingObservation({ preparation: actual.receipt.file, sha256: actual.receipt.sha256, workspaceRoot: d.f.base });
  receipts.push({ receipt: actual.receipt, fixtureOnly: true, actualSources: true, observationOnly: true });
});

test('strict JSON preserves Unicode and rejects duplicate escaped unknown and malformed input', () => {
  assert.deepEqual(parsePreparationJson(Buffer.from('{"文":"😀é\\\\\\n\\""}')), { 文: '😀é\\\n"' });
  for (const value of ['{"a":1,"a":2}', '{"a":1,"\\u0061":2}', '[1,]', '{"a":NaN}', '{"a":1}tail'])
    refuses(() => parsePreparationJson(Buffer.from(value)), 'INVALID_INPUT');
  refuses(() => parsePreparationJson(Buffer.from([0xc0, 0xaf])), 'INVALID_INPUT');
});

test('actual offline preparation produces exact private manifest Core registration settings and idempotent verification', () => {
  const f = fixture(), result = f.prepare(), receipt = json(result.receipt.file), manifest = json(receipt.manifest.file);
  assert.equal(result.status, 'PREPARED_REVIEW_REQUIRED');
  assert.equal(receipt.outputs.length, 7);
  assert(receipt.inputs.every(row => !row.file.startsWith(f.output + path.sep)));
  assert(![...receipt.inputs, ...receipt.outputs].some(row => row.file === result.receipt.file));
  assert.deepEqual(pin(result.receipt.file), result.receipt);
  assert.equal(manifest.centerName, f.intent.centerName);
  assert.equal(manifest.authorizationReference, `sha256:${f.intent.authorization.sha256}`);
  const settings = json(path.join(f.output, 'settings.candidate.private.json')).settings;
  assert.equal(settings['sysutil.core.modelingnativeprovisioning.manifest-path'], receipt.manifest.file);
  assert.equal(settings['sysutil.core.modelingnativeprovisioning.manifest-sha256'], receipt.manifest.sha256);
  assert.equal(settings['sysutil.modelingnativeprovisioning.manifest-path'], undefined);
  const system = json(path.join(f.output, 'PSSYSTEM.candidate.private.json'));
  assert.equal(system.getAllPSSysUtils.length, 1);
  assert.equal(system.getAllPSSysUtils[0].getPSSystemModule.path, 'PSMODULES/Core.json');
  assert.equal(system.getAllPSSysSFPlugins[0].rTObjectName,
    'net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningSysUtilRuntime');
  const before = pin(result.receipt.file);
  for (let i = 0; i < 2; i++) {
    const checked = verifyPreparedProvisioning({ preparation: result.receipt.file, sha256: result.receipt.sha256, workspaceRoot: f.base });
    assert.equal(checked.nativeAcceptance, false);
  }
  assert.deepEqual(pin(result.receipt.file), before);
  assert.equal(fs.statSync(f.output).mode & 0o777, 0o700);
  for (const name of fs.readdirSync(f.output)) {
    const info = fs.lstatSync(path.join(f.output, name));
    assert.equal(info.mode & 0o777, info.isDirectory() ? 0o700 : 0o600);
  }
  assert.throws(f.prepare, /Existing destination/);
  receipts.push({ receipt: result.receipt, fixtureOnly: true });
});

test('exact authorization identity default center actor provider and no-system prerequisites are required', () => {
  for (const mutation of ['center', 'person', 'uaa', 'system', 'provider', 'existing', 'root', 'employee-link']) {
    const f = fixture();
    f.changeObservation(observed => {
      if (mutation === 'center') observed.namespace.centerId = 'another-center';
      if (mutation === 'person') observed.authentication.personId = 'another-person';
      if (mutation === 'uaa') observed.employee.uaaUserId = 'another-uaa';
      if (mutation === 'system') observed.runtime.deploymentSystemId = 'another-system';
      if (mutation === 'provider') observed.runtime.provider.sha256 = '0'.repeat(64);
      if (mutation === 'existing') observed.namespace.centerRows = 1;
      if (mutation === 'root') observed.namespace.rootRows = 1;
      if (mutation === 'employee-link') observed.upstreamEmployee.linkedEmployeeCount = 1;
    });
    refuses(f.prepare, ['existing', 'root', 'employee-link'].includes(mutation) ? 'PREEXISTING_BINDING' : 'IDENTITY_MISMATCH');
    assert.equal(fs.existsSync(f.output), false);
  }
  const f = fixture();
  f.authorization.identity.nativeCenterId = 'different-default';
  f.intent.authorization = rewrite(f.intent.authorization.file, f.authorization); f.seal();
  refuses(f.prepare, 'AUTHORIZATION_MISMATCH');
});

test('duplicate input fields source pin drift unauthorized actions and unknown fields refuse without output', () => {
  for (const mutation of ['duplicate', 'unknown', 'action', 'source', 'recovery']) {
    const f = fixture();
    if (mutation === 'duplicate') rewrite(f.intentPin.file, '{"schema":"x","schema":"y"}');
    if (mutation === 'unknown') { f.intent.secret = 'not accepted'; f.seal(); }
    if (mutation === 'action') {
      f.authorization.actions.create.push('PSPF.Update');
      f.intent.authorization = rewrite(f.intent.authorization.file, f.authorization); f.seal();
    }
    if (mutation === 'source') fs.appendFileSync(f.sources.factory.file, 'drift');
    if (mutation === 'recovery') {
      f.recovery.provider.sha256 = '0'.repeat(64);
      f.intent.recovery = rewrite(f.intent.recovery.file, f.recovery); f.seal();
    }
    refuses(f.prepare, mutation === 'source' ? 'INPUT_DRIFT' : mutation === 'action' ? 'AUTHORIZATION_MISMATCH'
      : mutation === 'recovery' ? 'RECOVERY_REQUIRED' : 'INVALID_INPUT');
    assert.equal(fs.existsSync(f.output), false);
  }
});

test('owner-only inputs symlink files ancestor aliases and duplicate roles are rejected', () => {
  const f = fixture();
  fs.chmodSync(f.intentPin.file, 0o644); refuses(f.prepare, 'PRIVATE_INPUT');
  fs.chmodSync(f.intentPin.file, 0o600);
  const original = f.intent.authorization.file, linked = path.join(f.privateRoot, 'linked.json');
  fs.symlinkSync(original, linked); f.intent.authorization = { ...f.intent.authorization, file: linked }; f.seal();
  assert.throws(f.prepare);
  const g = fixture();
  g.intent.sources.factory = g.intent.sources.initializer; g.seal();
  refuses(g.prepare, 'INVALID_INPUT');
  const h = fixture(), alias = path.join(h.base, '.artifacts', 'aliased');
  fs.symlinkSync(h.privateRoot, alias);
  h.intent.authorization.file = path.join(alias, 'authorization.json'); h.seal();
  assert.throws(h.prepare);
});

test('registration refuses existing utility duplicate declarations missing Core and changed CreateEx authority', () => {
  for (const mutation of ['existing', 'duplicate', 'core', 'createex']) {
    const f = fixture(), system = json(f.sources.systemModel.file);
    if (mutation === 'existing') system.getAllPSSysUtils.push({ codeName: 'ModelingNativeProvisioning', dynaModelFilePath: 'other.json' });
    if (mutation === 'duplicate') system.getAllPSSysSFPlugins.push(
      { codeName: 'Same', dynaModelFilePath: 'same.json' }, { codeName: 'Same', dynaModelFilePath: 'other.json' });
    if (mutation === 'core') system.getAllPSSystemModules = [];
    if (mutation === 'createex') f.intent.sources.createExModel = rewrite(f.sources.createExModel.file,
      { actionMode: 'UPDATE', actionType: 'USERCUSTOM', dataAccessAction: 'UPDATE' });
    else {
      f.intent.sources.systemModel = rewrite(f.sources.systemModel.file, system);
      f.changeObservation(observed => { observed.runtime.systemModel = f.intent.sources.systemModel; });
      f.recovery.systemModel = f.intent.sources.systemModel;
      f.intent.recovery = rewrite(f.intent.recovery.file, f.recovery);
    }
    f.seal(); refuses(f.prepare, 'REGISTRATION_CONFLICT');
  }
  const f = fixture();
  write(path.join(f.base, modelRoot, 'PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json'), {});
  refuses(f.prepare, 'REGISTRATION_CONFLICT');
});

test('verification rejects drift and resealed mismatching manifest or invocation instead of promoting prepared inputs', () => {
  const f = fixture(), result = f.prepare(), receipt = json(result.receipt.file);
  const manifest = json(receipt.manifest.file); manifest.personId = 'other-person';
  const changed = rewrite(receipt.manifest.file, manifest);
  receipt.manifest = changed; receipt.outputs[0] = changed;
  const altered = rewrite(result.receipt.file, receipt);
  refuses(() => verifyPreparedProvisioning({ preparation: altered.file, sha256: altered.sha256, workspaceRoot: f.base }), 'INPUT_DRIFT');
  const g = fixture(), other = g.prepare();
  fs.appendFileSync(g.sources.factory.file, 'drift');
  refuses(() => verifyPreparedProvisioning({ preparation: other.receipt.file, sha256: other.receipt.sha256, workspaceRoot: g.base }), 'INPUT_DRIFT');
  const h = fixture(), third = h.prepare(), checked = json(third.receipt.file);
  const invocationFile = path.join(h.output, 'invocation.private.json'), invocation = json(invocationFile);
  invocation.provision.actions = ['PSDevCenter.Update'];
  const changedInvocation = rewrite(invocationFile, invocation);
  checked.outputs = checked.outputs.map(row => row.file === invocationFile ? changedInvocation : row);
  const resealed = rewrite(third.receipt.file, checked);
  refuses(() => verifyPreparedProvisioning({ preparation: resealed.file, sha256: resealed.sha256, workspaceRoot: h.base }), 'INPUT_DRIFT');
});

test('retained failure markers block prepared verification and reused output cannot become a success', () => {
  const f = fixture(), result = f.prepare();
  write(path.join(f.output, 'preparation-failure.private.json'), { status: 'FAILED_NOT_EXECUTABLE' });
  refuses(() => verifyPreparedProvisioning({ preparation: result.receipt.file, sha256: result.receipt.sha256,
    workspaceRoot: f.base }), 'JOURNAL_REVIEW_REQUIRED');
  assert.throws(f.prepare);
});

test('drift after output begins retains failure evidence and publishes no successful preparation receipt', () => {
  const f = fixture(), originalWrite = fs.writeFileSync;
  let changed = false;
  fs.writeFileSync = function (file, data, ...args) {
    const result = Reflect.apply(originalWrite, this, [file, data, ...args]);
    if (!changed && Buffer.isBuffer(data)
      && data.toString().includes('"contract": "modeling-native-deployment-provisioning-v1"')) {
      changed = true;
      fs.appendFileSync(f.sources.factory.file, 'changed after private output');
    }
    return result;
  };
  try { refuses(f.prepare, 'INPUT_DRIFT'); }
  finally { fs.writeFileSync = originalWrite; }
  assert(changed);
  assert.equal(fs.existsSync(path.join(f.output, 'preparation.private.json')), false);
  const failure = json(path.join(f.output, 'preparation-failure.private.json'));
  assert.equal(failure.status, 'FAILED_NOT_EXECUTABLE');
  assert.equal(failure.code, 'INPUT_DRIFT');
});

function cleanupFixture(f, preparation, status = 'PROVISIONED') {
  const receipt = json(preparation.receipt.file), manifest = json(receipt.manifest.file);
  const journal = write(receipt.journalPath, { manifestSha256: receipt.manifest.sha256, runId: receipt.runId, status });
  const marker = `modeling-native-provisioning:${receipt.manifest.sha256}`;
  const readback = { observedAt: '2026-12-04T17:10:00Z', identity: f.actor,
    center: status === 'CLEANED' ? null : { id: manifest.nativeCenterId, name: manifest.centerName, validflag: 1, memo: marker },
    developer: status === 'CLEANED' ? null : { id: manifest.personId, centerId: manifest.nativeCenterId,
      loginName: manifest.loginName, name: manifest.developerName, adminmode: 1, enable: 1, memo: marker },
    inheritedObject: status === 'CLEANED' ? null : { id: manifest.personId, centerId: manifest.nativeCenterId, type: 'USER' },
    otherDevelopers: 0, otherDeveloperObjects: 0, centerDependencies: 0, employeeLinks: 0,
    employeeSha256: f.observation.upstreamEmployee.employeeSha256, roleLinksSha256: f.observation.upstreamEmployee.roleLinksSha256 };
  const evidence = { schema: 'modeling-native-provisioning-cleanup-v1', runId: receipt.runId, journal, readback,
    readbackEvidence: write(path.join(f.privateRoot, 'cleanup-readback.json'), readback) };
  const input = write(path.join(f.privateRoot, 'cleanup-input.json'), evidence);
  const output = path.join(f.base, '.artifacts/modeling-native-provisioning-prepared-cleanup-test');
  const run = () => prepareModelingCleanup({ preparation: preparation.receipt.file,
    preparationSha256: preparation.receipt.sha256, input: input.file, sha256: pin(input.file).sha256,
    output, workspaceRoot: f.base });
  return { receipt, evidence, input, run, output };
}
test('cleanup preparation binds exact successful journal markers dependencies and reverse order without running it', () => {
  const f = fixture(), prepared = f.prepare(), c = cleanupFixture(f, prepared), result = c.run();
  assert.equal(result.status, 'CLEANUP_PREPARED_REVIEW_REQUIRED');
  assert.deepEqual(pin(result.receipt.file), result.receipt);
  assert.deepEqual(json(result.receipt.file).invocation.actions, ['PSDEVUSER.Remove', 'PSDEVCENTER.Remove']);
  assert.equal(json(result.receipt.file).sharedMutation, false);
  const g = fixture(), done = cleanupFixture(g, g.prepare(), 'CLEANED');
  assert.equal(done.run().status, 'ALREADY_CLEANED_EXACT_READBACK');
  assert.equal(json(path.join(done.output, 'cleanup.private.json')).invocation, null);
});

test('failed intent journal wrong marker changed employee and added dependencies require explicit recovery', () => {
  for (const status of ['INTENT', 'FAILED', 'UNKNOWN'])
    refuses(() => validateProvisioningJournal({ manifestSha256: 'a', runId: 'b', status }, 'a', 'b'), 'JOURNAL_REVIEW_REQUIRED');
  for (const mutation of ['dependency', 'marker', 'employee', 'journal']) {
    const f = fixture(), c = cleanupFixture(f, f.prepare());
    if (mutation === 'dependency') c.evidence.readback.centerDependencies = 1;
    if (mutation === 'marker') c.evidence.readback.center.memo = 'foreign';
    if (mutation === 'employee') c.evidence.readback.employeeSha256 = '0'.repeat(64);
    if (mutation === 'journal') c.evidence.journal = rewrite(c.receipt.journalPath,
      { manifestSha256: c.receipt.manifest.sha256, runId: c.receipt.runId, status: 'INTENT' });
    c.evidence.readbackEvidence = rewrite(c.evidence.readbackEvidence.file, c.evidence.readback);
    rewrite(c.input.file, c.evidence);
    refuses(c.run, 'JOURNAL_REVIEW_REQUIRED'); assert.equal(fs.existsSync(c.output), false);
  }
});

test('review R1 cleanup keeps the preparation receipt and all original verified inputs pinned until publication', () => {
  for (const role of ['preparation', 'source', 'provider', 'configuration', 'authorization', 'recovery',
    'databaseRecoveryReceipt', 'loadedRuntimeRecoveryReceipt', 'procedure']) {
    const f = fixture(), prepared = f.prepare(), c = cleanupFixture(f, prepared);
    const file = role === 'preparation' ? prepared.receipt.file
      : role === 'source' ? f.sources.factory.file
        : f.intent[role]?.file ?? f.recovery[role].file;
    const run = () => prepareModelingCleanup({ preparation: prepared.receipt.file,
      preparationSha256: prepared.receipt.sha256, input: c.input.file, sha256: c.input.sha256,
      output: c.output, workspaceRoot: f.base });
    whenRead(c.input.file, () => refuses(run, 'INPUT_DRIFT'), () => fs.appendFileSync(file, '\n'));
    assert.equal(fs.existsSync(path.join(c.output, 'cleanup.private.json')), false);
  }
});

test('review R2 explicit and derived native IDs and competing cache paths cannot reuse a runtime', () => {
  const utilityId = 'PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json';
  const pluginId = 'PSSYSSFPLUGINS/ModelingNativeProvisioningInitializer.json';
  for (const kind of ['utility', 'plugin', 'existing-pair', 'utility-cache', 'plugin-cache', 'typed-modelref-cache']) {
    const f = fixture(), system = json(f.sources.systemModel.file);
    if (kind === 'utility') system.getAllPSSysUtils.push({ id: utilityId, codeName: 'ExistingUtility',
      dynaModelFilePath: 'PSMODULES/Core/PSSYSUTILDES/ExistingUtility.json' });
    if (kind === 'plugin') system.getAllPSSysSFPlugins.push({ id: pluginId, codeName: 'ExistingPlugin',
      dynaModelFilePath: 'PSSYSSFPLUGINS/ExistingPlugin.json' });
    if (kind === 'existing-pair') system.getAllPSSysUtils.push(
      { id: 'existing-path.json', codeName: 'One', dynaModelFilePath: 'one.json' },
      { codeName: 'Two', dynaModelFilePath: 'existing-path.json' });
    if (kind.endsWith('-cache')) system.controlledOtherModel = {
      codeName: 'CompetingCachedModel', dynaModelFilePath: kind === 'plugin-cache' ? pluginId : utilityId,
      ...(kind === 'typed-modelref-cache' ? { modelref: 'false' } : {}) };
    resealModel(f, system);
    refuses(f.prepare, 'REGISTRATION_CONFLICT');
    assert.equal(fs.existsSync(f.output), false);
  }
});

test('review R3 final privacy checks use fresh private input output and journal directory modes', () => {
  for (const role of ['input', 'output', 'journal']) {
    const f = fixture();
    const changedDirectory = role === 'input' ? f.privateRoot
      : role === 'output' ? f.output : path.join(f.output, 'journal');
    try {
      if (role !== 'journal')
        afterManifest(() => refuses(f.prepare, 'PRIVATE_INPUT'),
          () => fs.chmodSync(changedDirectory, 0o755));
      else afterManifest(() => refuses(f.prepare, 'PRIVATE_INPUT'),
        () => fs.chmodSync(changedDirectory, 0o755), '"sourceBuildAndLoadedRuntimeStillRequired": true');
      assert.equal(fs.existsSync(path.join(f.output, 'preparation.private.json')), false);
    } finally { if (fs.existsSync(changedDirectory)) fs.chmodSync(changedDirectory, 0o700); }
  }
});

test('review R4 embedded Core must agree with standalone and have no competing Core or cache declaration', () => {
  for (const kind of ['group', 'name', 'same-code', 'same-path', 'cache', 'id']) {
    const f = fixture(), system = json(f.sources.systemModel.file);
    if (kind === 'group') system.getAllPSSystemModules[0].getPSSysModelGroup = {
      modelref: true, path: 'PSSYSMODELGROUPS/PrivateGroup.json' };
    if (kind === 'name') system.getAllPSSystemModules[0].name = 'different embedded model';
    if (kind === 'same-code') system.getAllPSSystemModules.push({ codeName: 'Core', dynaModelFilePath: 'other-core.json' });
    if (kind === 'same-path') system.getAllPSSystemModules.push({ codeName: 'Other', dynaModelFilePath: 'PSMODULES/Core.json' });
    if (kind === 'cache') system.controlledOtherModel = { codeName: 'Other', dynaModelFilePath: 'PSMODULES/Core.json' };
    if (kind === 'id') system.getAllPSSystemModules.push({
      id: 'PSMODULES/Core.json', codeName: 'Other', dynaModelFilePath: 'other-core.json' });
    resealModel(f, system);
    refuses(f.prepare, 'REGISTRATION_CONFLICT');
    assert.equal(fs.existsSync(f.output), false);
  }
});

test('review R5 no-follow standalone absence rejects dangling entries and entries introduced during preparation', () => {
  for (const relative of ['PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json',
    'PSSYSSFPLUGINS/ModelingNativeProvisioningInitializer.json']) {
    for (const timing of ['before', 'during']) {
      const f = fixture(), file = path.join(f.base, modelRoot, relative);
      const create = () => {
        fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
        fs.symlinkSync(path.join(f.base, 'missing-target.json'), file);
      };
      if (timing === 'before') { create(); refuses(f.prepare, 'REGISTRATION_CONFLICT'); }
      else afterManifest(() => refuses(f.prepare, 'REGISTRATION_CONFLICT'), create);
      assert(fs.lstatSync(file).isSymbolicLink());
      assert.equal(fs.existsSync(path.join(f.output, 'preparation.private.json')), false);
    }
  }
});

test('matching grouped Core uses its separately pinned effective group and native-derived settings prefix', () => {
  const f = fixture(), system = json(f.sources.systemModel.file), module = json(f.sources.moduleModel.file);
  const group = { codeName: 'PrivateGroup', name: 'Controlled group', dynaModelFilePath: 'PSSYSMODELGROUPS/PrivateGroup.json' };
  module.getPSSysModelGroup = { modelref: true, path: group.dynaModelFilePath };
  system.getAllPSSystemModules = [structuredClone(module)];
  system.getAllPSSysModelGroups = [group];
  f.intent.sources.moduleGroupModel = write(path.join(f.base, modelRoot, group.dynaModelFilePath), group);
  resealModel(f, system, module);
  const prepared = f.prepare();
  assert.equal(json(path.join(f.output, 'registration.private.json')).configPrefix,
    'sysutil.privategroup.core.modelingnativeprovisioning.');
  verifyPreparedProvisioning({ preparation: prepared.receipt.file, sha256: prepared.receipt.sha256, workspaceRoot: f.base });
  fs.appendFileSync(f.intent.sources.moduleGroupModel.file, ' ');
  refuses(() => verifyPreparedProvisioning({ preparation: prepared.receipt.file,
    sha256: prepared.receipt.sha256, workspaceRoot: f.base }), 'INPUT_DRIFT');
});

test('fresh directory owner observations are checked independently from stable inode and device identity', () => {
  const f = fixture(), original = fs.fstatSync;
  let changed = false, observed = false;
  try {
    afterManifest(() => refuses(f.prepare, 'PRIVATE_INPUT'), () => {
      changed = true;
      fs.fstatSync = function (fd, ...args) {
        const stat = Reflect.apply(original, this, [fd, ...args]);
        if (changed && fs.readlinkSync(`/proc/self/fd/${fd}`) === f.privateRoot) {
          observed = true;
          return new Proxy(stat, { get(target, key) {
            return key === 'uid' ? process.geteuid() + 1 : Reflect.get(target, key);
          } });
        }
        return stat;
      };
    });
  } finally { fs.fstatSync = original; }
  assert(observed);
  assert.equal(fs.existsSync(path.join(f.output, 'preparation.private.json')), false);
});

test('cleanup final checks reject changed original output and journal directory privacy', () => {
  for (const role of ['preparation-output', 'journal']) {
    const f = fixture(), prepared = f.prepare(), c = cleanupFixture(f, prepared);
    const directory = role === 'journal' ? path.dirname(c.receipt.journalPath) : f.output;
    const run = () => prepareModelingCleanup({ preparation: prepared.receipt.file,
      preparationSha256: prepared.receipt.sha256, input: c.input.file, sha256: c.input.sha256,
      output: c.output, workspaceRoot: f.base });
    try {
      whenRead(c.input.file, () => refuses(run, 'PRIVATE_INPUT'), () => fs.chmodSync(directory, 0o755));
      assert.equal(fs.existsSync(path.join(c.output, 'cleanup.private.json')), false);
    } finally { fs.chmodSync(directory, 0o700); }
  }
});

test('cleanup rechecks original pins after creating its output directory and before publishing success', () => {
  const f = fixture(), prepared = f.prepare(), c = cleanupFixture(f, prepared);
  const original = fs.mkdirSync;
  let changed = false;
  fs.mkdirSync = function (file, ...args) {
    const value = Reflect.apply(original, this, [file, ...args]);
    if (!changed && String(file).endsWith('/' + path.basename(c.output))) {
      changed = true; fs.appendFileSync(f.intent.configuration.file, '\n');
    }
    return value;
  };
  try { refuses(c.run, 'INPUT_DRIFT'); } finally { fs.mkdirSync = original; }
  assert(changed);
  assert.equal(fs.existsSync(path.join(c.output, 'cleanup.private.json')), false);
  assert.equal(json(path.join(c.output, 'cleanup-failure.private.json')).code, 'INPUT_DRIFT');
});

test('review R6 source drift during preparation receipt publication refuses with retained failure evidence', () => {
  const f = fixture();
  afterManifest(() => publicationRefuses('source-during-receipt-publication', f.prepare, 'INPUT_DRIFT'),
    () => fs.appendFileSync(f.sources.factory.file, '\nlate source drift\n'),
    '"schema": "modeling-native-provisioning-prepared-v1"');
  assert(fs.existsSync(path.join(f.output, 'preparation.private.json')));
  assert.equal(json(path.join(f.output, 'preparation-failure.private.json')).code, 'INPUT_DRIFT');
});

test('review R6 earlier manifest drift during preparation receipt publication refuses', () => {
  const f = fixture();
  afterManifest(() => publicationRefuses('manifest-during-receipt-publication', f.prepare, 'INPUT_DRIFT'),
    () => fs.appendFileSync(path.join(f.output, 'manifest.private.json'), '\n'),
    '"schema": "modeling-native-provisioning-prepared-v1"');
  assert(fs.existsSync(path.join(f.output, 'preparation.private.json')));
  assert.equal(json(path.join(f.output, 'preparation-failure.private.json')).code, 'INPUT_DRIFT');
});

test('review R6 newly published cleanup output stays pinned during its final recheck', () => {
  const f = fixture(), prepared = f.prepare(), c = cleanupFixture(f, prepared);
  const cleanup = path.join(c.output, 'cleanup.private.json');
  duringFinalRead(prepared.receipt.file, cleanup,
    () => publicationRefuses('cleanup-output-during-final-recheck', c.run, 'INPUT_DRIFT'),
    () => fs.appendFileSync(cleanup, '\n'));
  assert(fs.existsSync(cleanup));
  assert.equal(json(path.join(c.output, 'cleanup-failure.private.json')).code, 'INPUT_DRIFT');
});

test('review R7 verification retains failure-marker absence during source validation', () => {
  const f = fixture(), prepared = f.prepare(), marker = path.join(f.output, 'preparation-failure.private.json');
  const verify = () => verifyPreparedProvisioning({ preparation: prepared.receipt.file,
    sha256: prepared.receipt.sha256, workspaceRoot: f.base });
  whenRead(f.sources.factory.file, () => publicationRefuses('marker-during-verification', verify, 'JOURNAL_REVIEW_REQUIRED'),
    () => write(marker, { status: 'FAILED_NOT_EXECUTABLE', code: 'INPUT_DRIFT', sharedMutation: false }));
  assert.equal(json(marker).status, 'FAILED_NOT_EXECUTABLE');
});

test('review R7 cleanup retains original failure-marker absence after cleanup input read', () => {
  const f = fixture(), prepared = f.prepare(), c = cleanupFixture(f, prepared);
  const marker = path.join(f.output, 'preparation-failure.private.json');
  const run = () => prepareModelingCleanup({ preparation: prepared.receipt.file,
    preparationSha256: prepared.receipt.sha256, input: c.input.file, sha256: c.input.sha256,
    output: c.output, workspaceRoot: f.base });
  whenRead(c.input.file, () => publicationRefuses('marker-during-cleanup-input', run, 'JOURNAL_REVIEW_REQUIRED'),
    () => write(marker, { status: 'FAILED_NOT_EXECUTABLE', code: 'INPUT_DRIFT', sharedMutation: false }));
  assert.equal(json(marker).status, 'FAILED_NOT_EXECUTABLE');
  assert.equal(fs.existsSync(path.join(c.output, 'cleanup.private.json')), false);
});

test('review R6 preparation receipt itself stays pinned after its initial readback', () => {
  const f = fixture(), preparation = path.join(f.output, 'preparation.private.json');
  const originalRead = fs.readFileSync, originalClose = fs.closeSync;
  let readingFd, changed = false;
  fs.readFileSync = function (fd, ...args) {
    const value = Reflect.apply(originalRead, this, [fd, ...args]);
    if (typeof fd === 'number' && fs.readlinkSync(`/proc/self/fd/${fd}`) === preparation) readingFd = fd;
    return value;
  };
  fs.closeSync = function (fd, ...args) {
    const value = Reflect.apply(originalClose, this, [fd, ...args]);
    if (!changed && fd === readingFd) { changed = true; fs.appendFileSync(preparation, '\n'); }
    return value;
  };
  try { publicationRefuses('preparation-receipt-after-readback', f.prepare, 'INPUT_DRIFT'); }
  finally { fs.readFileSync = originalRead; fs.closeSync = originalClose; }
  assert(changed);
  assert.equal(json(path.join(f.output, 'preparation-failure.private.json')).code, 'INPUT_DRIFT');
});

test('review R7 fresh preparation failure marker during receipt publication refuses', () => {
  const f = fixture(), marker = path.join(f.output, 'preparation-failure.private.json');
  afterManifest(() => publicationRefuses('fresh-preparation-marker-during-publication', f.prepare, 'JOURNAL_REVIEW_REQUIRED'),
    () => write(marker, { status: 'FAILED_NOT_EXECUTABLE', code: 'INPUT_DRIFT', sharedMutation: false }),
    '"schema": "modeling-native-provisioning-prepared-v1"');
  assert(fs.existsSync(path.join(f.output, 'preparation.private.json')));
  assert.equal(json(marker).code, 'INPUT_DRIFT');
});

test('review R7 fresh cleanup failure marker during final recheck refuses', () => {
  const f = fixture(), prepared = f.prepare(), c = cleanupFixture(f, prepared);
  const cleanup = path.join(c.output, 'cleanup.private.json'), marker = path.join(c.output, 'cleanup-failure.private.json');
  duringFinalRead(prepared.receipt.file, cleanup,
    () => publicationRefuses('fresh-cleanup-marker-during-final-recheck', c.run, 'JOURNAL_REVIEW_REQUIRED'),
    () => write(marker, { status: 'FAILED_NOT_EXECUTABLE', code: 'INPUT_DRIFT', sharedMutation: false }));
  assert(fs.existsSync(cleanup));
  assert.equal(json(marker).code, 'INPUT_DRIFT');
});

test('actual maintained model remains a private candidate source and keeps configuration policies outside preparation writes', () => {
  const system = json(path.join(workspace, modelRoot, 'PSSYSTEM.json'));
  assert.equal(system.getAllPSSysUtils.some(row => row.codeName === 'ModelingNativeProvisioning'), false);
  assert.equal(system.getAllPSSystemModules.filter(row => row.codeName === 'Core').length, 1);
  const policy = fs.readFileSync(path.join(workspace, provisioningSourceRoles.configurationPolicy), 'utf8');
  assert.match(policy, /READ/);
});

test('actual current source and full model bytes generate a private overlay with every unrelated declaration retained', () => {
  const f = fixture();
  for (const [role, relative] of Object.entries(provisioningSourceRoles))
    f.intent.sources[role] = rewrite(f.sources[role].file, fs.readFileSync(path.join(workspace, relative)).toString());
  f.changeObservation(observed => { observed.runtime.systemModel = f.intent.sources.systemModel; });
  f.recovery.systemModel = f.intent.sources.systemModel;
  f.intent.recovery = rewrite(f.intent.recovery.file, f.recovery); f.seal();
  const result = f.prepare(), generated = json(path.join(f.output, 'PSSYSTEM.candidate.private.json'));
  const original = json(path.join(workspace, modelRoot, 'PSSYSTEM.json'));
  generated.getAllPSSysUtils.pop(); generated.getAllPSSysSFPlugins.pop();
  assert.deepEqual(generated, original);
  assert.equal(result.nativeAcceptance, false);
});

after(() => {
  assert.equal(fs.readFileSync(children, 'utf8').trim(), '');
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), globals);
  for (const [key, value] of Object.entries(originalFs)) assert.equal(fs[key], value);
  const status = fs.readFileSync('/proc/self/status', 'utf8');
  const rssKiB = Number(status.match(/^VmRSS:\s+(\d+)/m)[1]);
  const hwmKiB = Number(status.match(/^VmHWM:\s+(\d+)/m)[1]);
  assert(rssKiB <= 448 * 1024 && hwmKiB <= 448 * 1024);
  const report = { fixtureOnly: true, nativeAcceptance: false, maintainedInputsChanged: false,
    observedAt: new Date().toISOString(), execArgv: process.execArgv,
    pid: process.pid, startTicks: fs.readFileSync('/proc/self/stat', 'utf8').split(') ')[1].split(' ')[19],
    rssKiB, hwmKiB, noChildren: true, globalPropertyNamesUnchanged: true,
    testFsHooksRestored: true, publicationCases, receipts, output: root };
  write(path.join(root, 'tests.private.json'), report);
  console.log(JSON.stringify({ privateReceipt: path.join(root, 'tests.private.json'), hwmKiB, nativeAcceptance: false }));
});
