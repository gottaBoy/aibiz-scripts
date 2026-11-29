import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { AUDIT_PATHS, RECORD_PATH, auditCandidatePlan, buildRotationAudit,
  inspectRotationSources, main } from '../a04-oauth-rotation-audit.mjs';
import { buildCandidateRequestPlan } from '../prepare-owned-service-oauth-candidate.mjs';
import { nativeClientRevocationTiming } from '../provision-native-api-client.mjs';

const root = resolve(new URL('../..', import.meta.url).pathname);
const texts = Object.fromEntries(Object.entries(AUDIT_PATHS)
  .map(([key, path]) => [key, fs.readFileSync(resolve(root, path), 'utf8')]));

// Declarative corrections stay in this test. No request adapter or HTTP response is used.
function correctedLocalPlan() {
  const plan = structuredClone(buildCandidateRequestPlan());
  const row = id => plan.find(item => item.id === id);
  row('cloud-token').form.client_id = 'oauth__<run-owned-client-id>';
  row('cloud-token').mayWriteAuthenticationCache = true;
  row('wrong-basic').id = 'cloud-wrong-form-secret';
  row('post-delete-token').requiresBeforeConservativeExpiry = true;
  const removeAt = plan.findIndex(item => item.id === 'registration-delete');
  plan.splice(removeAt, 0, { id: 'renewed-grant', requiresValidatedPrincipal: true });
  plan.unshift({ id: 'cloud-client-preflight', requiresExactApiuserReadback: true });
  plan.push({ id: 'downstream-service', requiresRuntimeAliasReadback: true },
    { id: 'scope-allow-deny', requiresReviewedPolicy: true },
    { id: 'secret-persist-readback', requiresSameClientId: true },
    { id: 'rotation-old-new-checks', requiresIssuedTokenPolicy: true },
    { id: 'multi-node-matrix', requiresAllBoundNodes: true });
  return plan;
}

test('current source audit separates creation, scope, expiry, revoke, rotation and Cloud node inputs', () => {
  const report = buildRotationAudit({ root });
  assert.equal(report.status, 'READONLY_AUDIT_COMPLETE_CLOUD_ROTATION_BLOCKED');
  assert.equal(report.a04Status, 'PARTIAL');
  assert.equal(report.localImplementation.registration.nativeCreateObserved, true);
  assert.equal(report.localImplementation.registration.standaloneClientRowImpliesCloudApiuser, false);
  assert.equal(report.localImplementation.scope.cloudGrantScopeEnforcementObserved, false);
  assert.equal(report.localImplementation.expiry.responseLifetimeEqualsTokenLifetimeProven, false);
  assert.equal(report.localImplementation.revoke.clientSpecificCloudRevokeObservedInController, false);
  assert.equal(report.localImplementation.secretRotation.generatePersistsSecret, false);
  assert.equal(report.localImplementation.secretRotation.separateNativeUpdateObserved, true);
  assert.equal(report.localImplementation.multiNode.alias, 'lb://uaa-api');
  assert.ok(report.sourceBindings.every(binding => /^[a-f0-9]{64}$/.test(binding.sha256)));
  assert.ok(report.candidateAudit.bindingChecks.every(binding => binding.matchesCandidate));
  assert.ok(report.requiredOwnedCloudInputs.every(input => input.status === 'NOT_COLLECTED_IN_READONLY_TASK'));
  assert.equal(report.historicalEvidence.currentCloudAcceptance, false);
  assert.equal(report.currentVersionEvidence.cloudHttpExecuted, false);
  assert.equal(report.currentVersionEvidence.fullA04Accepted, false);
});

test('generator-only DTO cannot be promoted to persisted secret rotation', () => {
  const observed = inspectRotationSources(texts).secretRotation;
  assert.equal(observed.generateOnlyChangesReturnedDto, true);
  assert.equal(observed.generatePermissionAlsoAllowsGet, true);
  assert.equal(observed.persistenceRequiresUpdatePermission, true);
  const persistedGenerator = { ...texts, nativeClientService: texts.nativeClientService.replace(
    'dto.setClientSecret(UUID.randomUUID().toString());',
    'dto.setClientSecret(UUID.randomUUID().toString()); this.update(dto);') };
  assert.throws(() => inspectRotationSources(persistedGenerator));
  const changedController = { ...texts, nativeRegistrationResource: texts.nativeRegistrationResource.replace(
    'OauthClientDetails rt = this.oauthClientDetailsService.generateClientSecret(domain);',
    'this.oauthClientDetailsService.update(domain); OauthClientDetails rt = domain;') };
  assert.throws(() => inspectRotationSources(changedController));
});

test('Cloud scope, role, cache and lifetime source drift refuses stale observations', () => {
  for (const [key, before, after] of [
    ['cloudUaaController', 'user = client;', 'user = null;'],
    ['cloudUaaController', 'client.getApiuser() != 1', 'false'],
    ['cloudUaaController', 'generateToken2(user, nExpirein)', 'generateToken2(user, 60)'],
    ['rtAuthAgent', 'username = username.substring(7)', 'username = username.substring(8)'],
    ['cloudBase', 'public AuthenticationInfo generateToken2(', 'public AuthenticationInfo removedToken2('],
    ['rtJwt', 'authenticationInfo.setExpirein(3 * 60)', 'authenticationInfo.setExpirein(60)'],
  ]) {
    assert.ok(texts[key].includes(before));
    assert.throws(() => inspectRotationSources({ ...texts, [key]: texts[key].replaceAll(before, after) }));
  }
  const scopeChanged = texts.cloudUaaController.replace('user = client;',
    'parameters.get(OAuth2Utils.SCOPE); user = client;');
  assert.throws(() => inspectRotationSources({ ...texts, cloudUaaController: scopeChanged }));
});

test('existing candidate plan reports exact local contract gaps without changing its bytes', () => {
  const before = JSON.stringify(buildCandidateRequestPlan());
  assert.deepEqual(auditCandidatePlan().map(issue => issue.id), [
    'CLOUD_IDENTITY_NOT_BOUND', 'TOKEN_CACHE_SIDE_EFFECT_MISSING', 'RT_BRIDGE_PREFIX_MISSING',
    'CLOUD_WRONG_SECRET_IS_FORM_CONTRACT', 'USERINFO_IS_NOT_DOWNSTREAM',
    'REVOKE_AFTER_EXPIRY_WITHOUT_RENEWAL', 'REVOCATION_TIMING_UNBOUND', 'SCOPE_POLICY_UNBOUND',
    'ROTATION_PERSISTENCE_UNBOUND', 'ROTATION_CREDENTIAL_CHECKS_UNBOUND', 'MULTINODE_INPUTS_UNBOUND',
  ]);
  assert.equal(JSON.stringify(buildCandidateRequestPlan()), before);
  assert.deepEqual(auditCandidatePlan(correctedLocalPlan()), []);
  assert.equal(buildRotationAudit({ root }).currentVersionEvidence.rotationAccepted, false);
});

test('test-only corrections fail again if renewal, persistence, policy or node coverage is removed', () => {
  for (const [id, expected] of [
    ['renewed-grant', 'REVOKE_AFTER_EXPIRY_WITHOUT_RENEWAL'],
    ['secret-persist-readback', 'ROTATION_PERSISTENCE_UNBOUND'],
    ['rotation-old-new-checks', 'ROTATION_CREDENTIAL_CHECKS_UNBOUND'],
    ['scope-allow-deny', 'SCOPE_POLICY_UNBOUND'],
    ['multi-node-matrix', 'MULTINODE_INPUTS_UNBOUND'],
  ]) {
    assert.ok(auditCandidatePlan(correctedLocalPlan().filter(row => row.id !== id))
      .some(issue => issue.id === expected));
  }
});

test('expiry rejection cannot substitute for fresh-token pre-expiry revocation', () => {
  assert.equal(nativeClientRevocationTiming(100, 59, 58100).completedBeforeConservativeExpiry, false);
  assert.equal(nativeClientRevocationTiming(100, 59, 58101).completedBeforeConservativeExpiry, false);
  assert.equal(nativeClientRevocationTiming(62000, 59, 62300).completedBeforeConservativeExpiry, true);
  assert.throws(() => nativeClientRevocationTiming(100, 59, 99));
  assert.ok(auditCandidatePlan().some(issue => issue.id === 'REVOKE_AFTER_EXPIRY_WITHOUT_RENEWAL'));
});

test('audit is deterministic, metadata-only and does not invoke network even with supplied environment', () => {
  const originalFetch = globalThis.fetch;
  const before = process.env.AIBIZ_OAUTH_CLIENT_SECRET;
  process.env.AIBIZ_OAUTH_CLIENT_SECRET = 'audit-private-secret-must-not-be-read';
  globalThis.fetch = () => { throw Error('network must not run'); };
  try {
    const report = buildRotationAudit({ root });
    assert.deepEqual(buildRotationAudit({ root }), report);
    assert.doesNotMatch(JSON.stringify(report), /audit-private-secret-must-not-be-read|access_token":|Authorization":/);
    assert.equal(report.currentVersionEvidence.networkRequests, 0);
    assert.equal(report.currentVersionEvidence.credentialEnvironmentRead, false);
    assert.equal(report.currentVersionEvidence.privateReceiptsRead, false);
    assert.equal(report.currentVersionEvidence.sharedCacheWrites, 0);
    assert.equal(report.currentVersionEvidence.dockerOperations, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (before === undefined) delete process.env.AIBIZ_OAUTH_CLIENT_SECRET;
    else process.env.AIBIZ_OAUTH_CLIENT_SECRET = before;
  }
});

test('CLI refuses unknown, duplicate and conflicting options before any record operation', () => {
  assert.throws(() => main(['--output=/tmp/unowned.json']));
  assert.throws(() => main(['--check', '--check']));
  assert.throws(() => main(['--check', '--write-record']));
});

test('committed metadata receipt binds the exact current audit and focused test sources', () => {
  const receipt = JSON.parse(fs.readFileSync(resolve(root, RECORD_PATH), 'utf8'));
  assert.deepEqual(receipt, buildRotationAudit({ root }));
  assert.equal(receipt.currentVersionEvidence.runtimeOrImageAttested, false);
});
