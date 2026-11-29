import assert from 'node:assert/strict';
import test from 'node:test';
import {
  executeOwnedHostA01, hostA01Endpoint, hostA01EndpointMappings, ownedA01LoginBody,
  deriveA01CurrentAccessSourceMatch, selectOwnedA01RuntimeArchive, validateOwnedHostA01Plan,
} from '../run-owned-host-a01.mjs';
import { A01_CURRENT_ACCESS_BASE } from '../prepare-owned-a01-current-access-provider.mjs';

const workspace = '/workspace';
const runId = '123456789abc';
const base = `${workspace}/.artifacts/native-nonadmin-fixtures/${runId}`;
const plan = {
  contract: 'owned-host-a01-plan-v1', runId, label: 'a01-host-r1', stage: 'authentication',
  dependencyDirectory: '.artifacts/host-dependencies',
  javaPath: '.artifacts/openjdk/bin/java',
  sourceBackendDirectory: `${base}/backend-runtime-owned-r1`,
  uaaConfigurationPath: `${base}/uaa-runtime-owned-r1/config/application.properties`,
  applicationAccountsPath: `${base}/application-accounts-owned-r1/accounts.private.json`,
  imageReportPath: '.artifacts/owned-images/report.json',
  uaaBuildReportPath: '.artifacts/owned-uaa-build/report.json',
};
plan.inputHashes = Object.fromEntries([
  `${base}/manifest.json`, `${base}/credentials.private.json`, plan.uaaConfigurationPath,
  plan.applicationAccountsPath, `${workspace}/${plan.imageReportPath}`,
  `${workspace}/${plan.uaaBuildReportPath}`,
  `${plan.sourceBackendDirectory}/nacos-configs.private.json`,
].map(path => [path, 'a'.repeat(64)]));

test('host A01 plans bind each original private input and only their own fixture run', () => {
  assert.equal(validateOwnedHostA01Plan(plan, workspace).directory, `${base}/backend-host-a01-host-r1`);
  for (const patch of [
    { stage: 'accepted' }, { runId: 'foreign' }, { javaPath: '/usr/bin/java' },
    { sourceBackendDirectory: `${workspace}/.artifacts/native-nonadmin-fixtures/000000000000/backend-runtime-r1` },
    { uaaConfigurationPath: '/shared/application.properties' },
    { applicationAccountsPath: `${base}/../shared/accounts.private.json` },
    { inputHashes: {} },
  ]) assert.throws(() => validateOwnedHostA01Plan({ ...plan, ...patch }, workspace));
  for (const path of Object.keys(plan.inputHashes)) {
    const changed = structuredClone(plan);
    delete changed.inputHashes[path];
    assert.throws(() => validateOwnedHostA01Plan(changed, workspace), /original SHA-256 binding/);
  }
});

test('host endpoint mapping changes only an identified fixture peer and its declared transport port', () => {
  const mappings = hostA01EndpointMappings(plan, workspace);
  assert.equal(hostA01Endpoint(`jdbc:mysql://nf-${runId}-mysql:3306/nf_${runId}_model_a?useUnicode=true`, mappings),
    `jdbc:mysql://127.0.0.1:13306/nf_${runId}_model_a?useUnicode=true`);
  assert.equal(hostA01Endpoint(`http://nf-${runId}-backend-owned-r1-allinone:30000/v7/login`, mappings),
    'http://127.0.0.1:13000/v7/login');
  assert.equal(hostA01Endpoint(`nf-${runId}-backend-owned-r1-nacos:8848`, mappings), '127.0.0.1:18848');
  assert.equal(hostA01Endpoint(`nf-${runId}-uaa-owned-r1-redis:6379`, mappings), '127.0.0.1:16379');
  for (const value of ['http://mysql:3306', `http://nf-${runId}-mysql:3307`,
    `http://user:password@nf-${runId}-mysql:3306`]) {
    assert.throws(() => hostA01Endpoint(value, mappings));
  }
  for (const value of [`nf_${runId}_root_a`, `lb://nf_${runId}_cloud_uaa`, '"quoted"\\line\nvalue']) {
    assert.equal(hostA01Endpoint(value, mappings), value);
  }
});

test('owned UAA and gateway login requests bind the actual fixture center', () => {
  const user = { loginname: `nf_${runId}_a_e`, centerId: `nf_${runId}_center_a` };
  assert.deepEqual(ownedA01LoginBody(user, 'private-password'), {
    loginname: user.loginname, password: 'private-password', dc: user.centerId,
  });
  assert.deepEqual(ownedA01LoginBody(user, 'private-password', 'backend'), {
    loginname: user.loginname, password: 'private-password', domain: user.centerId,
  });
  assert.throws(() => ownedA01LoginBody(user, 'private-password', 'unreviewed'));
  for (const value of [
    { ...user, centerId: '' }, { ...user, centerId: undefined },
    { ...user, loginname: '' }, { ...user, loginname: undefined },
  ]) assert.throws(() => ownedA01LoginBody(value, 'private-password'));
  assert.throws(() => ownedA01LoginBody(user, ''));
});

test('host runner requires explicit execution before reading inputs or launching any process', async () => {
  for (const executeOwned of [undefined, false, 'true', 1]) {
    await assert.rejects(executeOwnedHostA01({ executeOwned }), /Explicit owned host A01 execution/);
  }
});

const candidateSelection = () => ({
  contract: 'owned-a01-current-access-provider-selection-v1',
  receiptPath: '.artifacts/owned-a01-current-access-provider-test/report.private.json',
  receiptSha256: 'b'.repeat(64),
  candidatePath: '.artifacts/owned-a01-current-access-provider-test/package/provider.jar',
  candidateSha256: 'c'.repeat(64),
});

function candidatePlan() {
  const selected = structuredClone(plan);
  selected.stage = 'a01';
  for (const key of ['workflowConfigurationPath', 'workflowCredentialsPath', 'ebsxConfigurationPath', 'ebsxCredentialsPath']) {
    selected[key] = `${base}/${key}.private.json`;
    selected.inputHashes[selected[key]] = 'a'.repeat(64);
  }
  selected.executionSnapshotPath = '.artifacts/sealed-a01/execution.private.json';
  selected.inputHashes[selected.executionSnapshotPath] = 'a'.repeat(64);
  selected.currentAccessProvider = candidateSelection();
  selected.inputHashes[selected.currentAccessProvider.receiptPath] = selected.currentAccessProvider.receiptSha256;
  selected.inputHashes[selected.currentAccessProvider.candidatePath] = selected.currentAccessProvider.candidateSha256;
  return selected;
}

test('current access selection requires both explicit plan hashes and preserves original plan requirements', () => {
  const valid = candidatePlan();
  assert.doesNotThrow(() => validateOwnedHostA01Plan(valid, workspace));
  for (const mutate of [
    value => { delete value.inputHashes[value.currentAccessProvider.receiptPath]; },
    value => { value.inputHashes[value.currentAccessProvider.candidatePath] = 'd'.repeat(64); },
    value => { value.currentAccessProvider.currentAccess = true; },
    value => { value.currentAccessProvider = true; },
    value => { delete value.inputHashes[value.imageReportPath]; delete value.inputHashes[`${workspace}/${value.imageReportPath}`]; },
  ]) {
    const changed = candidatePlan();
    mutate(changed);
    assert.throws(() => validateOwnedHostA01Plan(changed, workspace));
  }
  const authentication = candidatePlan();
  authentication.stage = 'authentication';
  assert.throws(() => validateOwnedHostA01Plan(authentication, workspace), /explicit A01 stage/);
});

test('only an already locked original provider may select the explicit candidate runtime path', () => {
  const originalPath = `${workspace}/${A01_CURRENT_ACCESS_BASE.provider}`;
  const options = { workspace, role: 'provider', originalPath, originalSha256: A01_CURRENT_ACCESS_BASE.providerSHA };
  assert.deepEqual(selectOwnedA01RuntimeArchive(options), {
    path: originalPath, sha256: A01_CURRENT_ACCESS_BASE.providerSHA, overlay: false,
  });
  const selection = candidateSelection();
  assert.deepEqual(selectOwnedA01RuntimeArchive({ ...options, selection }), {
    path: `${workspace}/${selection.candidatePath}`, sha256: selection.candidateSha256, overlay: true,
  });
  assert.equal(selectOwnedA01RuntimeArchive({ ...options, role: 'gateway', selection }).path, originalPath);
  for (const patch of [{ originalSha256: 'a'.repeat(64) }, { originalPath: '/shared/provider.jar' }]) {
    assert.throws(() => selectOwnedA01RuntimeArchive({ ...options, selection, ...patch }));
  }
});

test('currentAccess match is derived from maintained/compiled source and actual live JAR/class bytes', () => {
  const evidence = { maintainedSha256: 'a'.repeat(64), originalSourceSha256: 'b'.repeat(64),
    compiledSourceSha256: 'a'.repeat(64), candidateJarSha256: 'c'.repeat(64),
    runtimeJarSha256: 'c'.repeat(64), compiledClassSha256: 'd'.repeat(64), runtimeClassSha256: 'd'.repeat(64) };
  const proof = deriveA01CurrentAccessSourceMatch(evidence);
  assert.equal(proof.originalMatches, false);
  assert.equal(proof.matches, true);
  assert.equal(proof.authorizationAcceptance, false);
  for (const key of ['compiledSourceSha256', 'runtimeJarSha256', 'runtimeClassSha256']) {
    assert.equal(deriveA01CurrentAccessSourceMatch({ ...evidence, [key]: 'e'.repeat(64) }).matches, false);
  }
  assert.throws(() => deriveA01CurrentAccessSourceMatch({ ...evidence, runtimeClassSha256: undefined }));
  assert.throws(() => deriveA01CurrentAccessSourceMatch({ ...evidence, matches: true }), /cannot be supplied/);
});
