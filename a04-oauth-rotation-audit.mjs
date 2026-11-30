#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  SOURCE_PATHS, buildCandidateRequestPlan, validateCandidateRequestPlan,
} from './prepare-owned-service-oauth-candidate.mjs';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
export const RECORD_PATH = 'scripts/records/a04-oauth-rotation-audit-20261130.json';
export const CANDIDATE_RECORD = 'scripts/records/a04-owned-service-oauth-candidate-20261130.json';
export const AUDIT_PATHS = Object.freeze({
  ...SOURCE_PATHS,
  nativeAbstractService: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/core/oauth2/service/impl/AbstractOauthClientDetailsService.java',
  nativeServiceInterface: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/core/oauth2/service/OauthClientDetailsService.java',
  cloudBase: 'ibiz-service-hub/libs/ibiz-cloud-uaa-core/src/main/java/net/ibizsys/central/cloud/uaa/core/cloudutil/CloudUAAUtilRuntimeBase.java',
  rtJwt: 'ibiz-service-hub/ibiz-ebsx-runtime/src/main/java/net/ibizsys/central/cloud/uaa/core/cloudutil/RTJWTCloudUAAUtilRuntime.java',
  nativeRunner: 'scripts/provision-native-api-client.mjs',
  nativeRunnerTest: 'scripts/tests/provision-native-api-client.test.mjs',
  candidate: 'scripts/prepare-owned-service-oauth-candidate.mjs',
  candidateTest: 'scripts/tests/prepare-owned-service-oauth-candidate.test.mjs',
  audit: 'scripts/a04-oauth-rotation-audit.mjs',
  auditTest: 'scripts/tests/a04-oauth-rotation-audit.test.mjs',
});

function requireFragments(text, fragments, label) {
  for (const fragment of fragments) assert.ok(text.includes(fragment), `${label}: source contract changed`);
}

function section(text, start, end) {
  const first = text.indexOf(start);
  const last = text.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, 'A04 method boundaries changed');
  return text.slice(first, last);
}

export function inspectRotationSources(text) {
  const generate = section(text.nativeClientService,
    'public OauthClientDetails generateClientSecret(', '@CacheEvict');
  assert.match(generate, /generateClientSecret\(OauthClientDetails dto\)\s*\{\s*dto\.setClientSecret\(UUID\.randomUUID\(\)\.toString\(\)\);\s*return dto;\s*\}/);
  const generateResource = section(text.nativeRegistrationResource,
    'public ResponseEntity<OauthClientDetailsDTO> generateClientSecretByClientId(', '@ApiOperation');
  requireFragments(generateResource, ['domain.setClientId(clientId)',
    'this.oauthClientDetailsService.generateClientSecret(domain)'], 'native generator resource');
  assert.doesNotMatch(generateResource, /\.update\(|\.save\(|\.create\(/);
  requireFragments(text.nativeRegistrationResource, [
    '@PostMapping({"oauth_client_details", "oauth_client_details"})',
    '@PutMapping({"oauth_client_details/{clientId}"})',
    'this.oauthClientDetailsService.update(domain)',
    'uaa-OauthClientDetails-GenerateClientSecret-all',
    'uaa-OauthClientDetails-Get-all', 'uaa-OauthClientDetails-Update-all',
  ], 'native management');
  requireFragments(text.nativeAbstractService, [
    'public boolean update(OauthClientDetails et)', 'qw.eq("client_id", et.getClientId())',
    'public boolean remove(OauthClientDetails et)',
  ], 'native persistence');
  requireFragments(text.nativeClientService, ['this.getDeploySystem(clientId)',
    'client.setScope(Arrays.asList(oauthClient.getScope().split(",")))',
    'client.setAccessTokenValiditySeconds(oauthClient.getAccessTokenValidity())',
  ], 'native client loader');
  requireFragments(text.nativeClientMapper, ['delete from oauth_client_details'], 'native delete');

  const cloudGrant = section(text.cloudUaaController,
    'protected OAuth2AccessToken doOAuthToken(', '@RequestMapping(value = "/uaa/oauth/userinfo"');
  requireFragments(cloudGrant, ['parameters.get("client_secret")',
    'getUserByLogin(strClientId, strClientSecret)', 'client.getApiuser() != 1',
    'case "client_credentials":', 'user = client;', 'getApiTokenExpiration()',
    'generateToken2(user, nExpirein)', 'nExpirein * 1000'], 'Cloud grant');
  assert.doesNotMatch(cloudGrant, /OAuth2Utils\.SCOPE|parameters\.get\("scope"\)/);
  requireFragments(text.rtAuthAgent, ['RT_SERVICE = "lb://uaa-api"',
    'username.startsWith("oauth__")', 'username = username.substring(7)',
    'queries.put("grant_type", "client_credentials")',
    'queries.put("client_secret", password)',
    'post(RT_OAUTH_TOKEN_PATH, null, null, queries, null',
    '"ROLE_APIUSERS".equals(authGrantedRole.getRoleId())', 'authenticationUser.setApiuser(1)',
  ], 'RT native bridge');
  requireFragments(text.cloudBase, ['public AuthenticationInfo generateToken2(',
    'getExpireInFromToken(strToken)',
    'iSysCacheUtilRuntime.set(CloudCacheTagUtils.getAuthenticationUserCat(',
  ], 'Cloud authentication cache');
  requireFragments(text.rtJwt, ['String token = iAuthenticationUser.getToken()',
    'authenticationInfo.setExpirein(3 * 60)', 'public void resetRT(',
    'RTAuthAgent.RT_LOGOUT_PATH', 'RTAuthAgent.RT_CACHE_EVICT_PATH',
  ], 'RT token reuse and logout');
  requireFragments(text.cloudUaaController, [
    '"/v7/logout", "/uaa/logout"', 'resetUser(iAuthenticationUser)',
  ], 'Cloud logout');
  assert.doesNotMatch(text.cloudUaaController, /generateclientsecret|generateClientSecret|\/oauth\/revoke/i);
  requireFragments(text.nativeTokenAdapter, ['loadClientByClientId("ibzuaa")',
    'findTokensByClientIdAndUserName'], 'native user logout');
  requireFragments(text.nativeRunner, ['scope: \'all\'', 'authorities: \'\'',
    'access_token_validity: 60', 'grantStartedMonotonicMs + (expiresIn - 1) * 1000',
  ], 'standalone runner');
  return {
    registration: { nativeCreateObserved: true, nativeReadbackObserved: true,
      standaloneClientRowImpliesCloudApiuser: false, deploySystemCollisionPreflightRequired: true },
    scope: { nativeScopeField: 'all', cloudGrantScopeEnforcementObserved: false,
      downstreamAllowAndDenyRequired: true },
    expiry: { standaloneConfiguredSeconds: 60, cloudUsesConfiguredApiLifetime: true,
      rtMayReuseNativeToken: true, rtAuthenticationInfoExpireinSeconds: 180,
      responseLifetimeEqualsTokenLifetimeProven: false },
    revoke: { nativePhysicalDeleteObserved: true, cloudLogoutTargetsCurrentUser: true,
      nativeLogoutClient: 'ibzuaa', clientSpecificCloudRevokeObservedInController: false,
      naturalExpiryCannotProveImmediateRevocation: true },
    secretRotation: { nativeGenerateActionObserved: true, generateOnlyChangesReturnedDto: true,
      generatePersistsSecret: false, separateNativeUpdateObserved: true,
      generatePermissionAlsoAllowsGet: true, persistenceRequiresUpdatePermission: true,
      cloudRotationObservedInController: false, issuedTokenPolicyRequiresDecision: true },
    multiNode: { alias: 'lb://uaa-api', nativeBridgePrefix: 'oauth__',
      apiuserRoleSource: 'ROLE_APIUSERS', bridgeCredentialsPassedInQueryArgument: true,
      tokenExchangeMayWriteAuthenticationCache: true, runtimeTopologyObservedThisRun: false },
  };
}

export function auditCandidatePlan(plan = buildCandidateRequestPlan()) {
  const issues = [];
  const add = (id, detail) => issues.push({ id, detail });
  const row = id => plan.find(item => item.id === id);
  // A versioned plan is the actual candidate contract. Missing/reordered steps
  // and malformed owned bindings are refusals; the unversioned eight-row shape
  // remains available below as a historical negative control.
  if (plan.some(item => item?.planVersion === 2)) validateCandidateRequestPlan(plan);
  if (!row('cloud-client-preflight')?.requiresExactApiuserReadback) add('CLOUD_IDENTITY_NOT_BOUND',
    'A native row with empty authorities does not bind the RT bridge prefix and apiuser == 1.');
  const cloud = row('cloud-token');
  if (cloud && cloud.mayWriteAuthenticationCache !== true) add('TOKEN_CACHE_SIDE_EFFECT_MISSING',
    'Cloud token issuance calls generateToken2 and can write authentication caches.');
  if (cloud && !cloud.form?.client_id?.startsWith('oauth__')) add('RT_BRIDGE_PREFIX_MISSING',
    'The native client branch of RTAuthAgent needs oauth__ plus the exact native client ID.');
  if (row('wrong-basic')) add('CLOUD_WRONG_SECRET_IS_FORM_CONTRACT',
    'Cloud reads client_id/client_secret parameters; standalone Basic authentication is a separate boundary.');
  if (row('downstream-userinfo') && !row('downstream-service')?.requiresRuntimeAliasReadback)
    add('USERINFO_IS_NOT_DOWNSTREAM', 'Cloud userinfo alone does not exercise a downstream service and runtime alias.');
  const expired = plan.findIndex(item => item.id === 'natural-expiry');
  const removed = plan.findIndex(item => item.id === 'registration-delete');
  const fresh = plan.findIndex(item => item.id === 'renewed-grant');
  if (expired >= 0 && removed > expired && !(fresh > expired && fresh < removed))
    add('REVOKE_AFTER_EXPIRY_WITHOUT_RENEWAL', 'Issue and validate a fresh token before testing immediate deletion revocation.');
  if (!row('post-delete-token')?.requiresBeforeConservativeExpiry)
    add('REVOCATION_TIMING_UNBOUND', 'Finish old-token rejection before grant start + (expires_in - 1) seconds.');
  if (!row('scope-allow-deny')?.requiresReviewedPolicy) add('SCOPE_POLICY_UNBOUND',
    'Persisting scope all does not prove Cloud or downstream scope enforcement.');
  if (!row('secret-persist-readback')?.requiresSameClientId) add('ROTATION_PERSISTENCE_UNBOUND',
    'GenerateClientSecret returns a DTO; a separately authorized update and independent readback are needed.');
  if (!row('rotation-old-new-checks')?.requiresIssuedTokenPolicy) add('ROTATION_CREDENTIAL_CHECKS_UNBOUND',
    'Check old-secret refusal, new-secret success, and the explicitly decided old-token policy separately.');
  if (!row('multi-node-matrix')?.requiresAllBoundNodes) add('MULTINODE_INPUTS_UNBOUND',
    'Bind every owned UAA/resource node and the LB route, cache topology, deadlines and cleanup authority.');
  if (plan.some(item => item?.planVersion === 2)) {
    assert.equal(issues.length, 0, 'The versioned candidate plan must satisfy every A04 gap contract');
  }
  return issues;
}

export function buildRotationAudit({ root = workspace } = {}) {
  root = resolve(root);
  const text = {};
  const sourceBindings = Object.entries(AUDIT_PATHS).map(([key, path]) => {
    const bytes = fs.readFileSync(resolve(root, path));
    text[key] = bytes.toString('utf8');
    return { path, bytes: bytes.length, sha256: hash(bytes) };
  });
  const candidateBytes = fs.readFileSync(resolve(root, CANDIDATE_RECORD));
  const candidate = JSON.parse(candidateBytes.toString('utf8'));
  assert.equal(candidate.contract, 'a04-owned-service-oauth-source-bound-candidate-v1');
  const candidateBindingChecks = (candidate.sourceBindings ?? []).map(binding => {
    // Only the candidate's known source/config allowlist may be read.
    assert.ok(Object.values(AUDIT_PATHS).includes(binding.path)
      || /^plm\/deploy\/compose\/(?:docker-compose-(?:dev|plm-local)\.yml|nacos-configs\/(?:cloud-uaa|uaa-api|servicehub-(?:uaa-api|ibizplm|ibizmodelingservice))\.txt)$/.test(binding.path));
    const bytes = fs.readFileSync(resolve(root, binding.path));
    return { path: binding.path, matchesCandidate: hash(bytes) === binding.sha256 };
  });
  const nativeHistorical = candidate.historicalReceipts?.nativeClientFinal;
  return {
    contract: 'a04-oauth-rotation-readonly-contract-audit-v1',
    auditedOn: '2026-11-30', timezone: 'Asia/Singapore',
    status: 'READONLY_AUDIT_COMPLETE_CLOUD_ROTATION_BLOCKED', a04Status: 'PARTIAL',
    manualRequirements: { origin: 'scripts/docs/ALL-TASKS-20261111.md A04 and independent API security contract',
      plmManualDefinesOAuthRotation: false,
      required: ['real-client-create-readback', 'scope-allow-deny', 'expiry-and-recovery',
        'pre-expiry-revocation', 'persisted-secret-rotation', 'owned-cloud-multi-node-readback'] },
    localImplementation: inspectRotationSources(text),
    candidateAudit: { path: CANDIDATE_RECORD, sha256: hash(candidateBytes),
      historicalStatus: candidate.status, bindingChecks: candidateBindingChecks,
      issues: auditCandidatePlan(), correctedPlanLocation: 'buildCandidateRequestPlan; declarative-only and never executed as HTTP',
      historicalRecordPreserved: true },
    historicalEvidence: { boundary: 'standalone-only; no current runtime revalidation',
      nativeStatus: nativeHistorical?.status ?? null, nativeReceiptSha256: nativeHistorical?.sha256 ?? null,
      currentCloudAcceptance: false },
    requiredOwnedCloudInputs: [
      'Run-owned client identity, exact datasource/realm, create/update/remove authority and collision/readback evidence.',
      'Reviewed minimal API authority and oauth__ identity mapping; do not add a human role or change a shared client.',
      'Reviewed scope allow/deny resource routes and exact principal; userinfo is a separate identity check.',
      'Private memory-only old/new secrets, same-client persisted readback and secret rollback/cleanup authority.',
      'Reviewed old-token invalidation or survival policy, grace window, propagation deadline and monotonic timings.',
      'At least two independently addressed owned UAA nodes and bound resource nodes, LB/uaa-api route membership and exact node readback.',
      'Per-node source/config/model/static hashes, image and mounted input bindings, datasource/realm and cache topology.',
      'Expiry plus same-client recovery; old-token/new-grant checks before fresh-token expiry on each node and LB; exact cleanup readback.',
    ].map(requirement => ({ requirement, status: 'NOT_COLLECTED_IN_READONLY_TASK' })),
    currentVersionEvidence: { sourceContractAudit: true, networkRequests: 0,
      cloudHttpExecuted: false, clientCreated: false, sharedDatabaseWrites: 0,
      sharedCacheWrites: 0, sharedConfigWrites: 0, dockerOperations: 0,
      credentialEnvironmentRead: false, privateReceiptsRead: false,
      credentialsOrTokensPersisted: false, runtimeOrImageAttested: false,
      scopeAccepted: false, expiryAccepted: false, revokeAccepted: false,
      rotationAccepted: false, multiNodeAccepted: false, fullA04Accepted: false },
    sourceBindings,
  };
}

export function main(argv = process.argv.slice(2)) {
  assert.equal(new Set(argv).size, argv.length, 'Duplicate options refused');
  const { values } = parseArgs({ args: argv, strict: true, options: {
    check: { type: 'boolean' }, 'write-record': { type: 'boolean' },
  } });
  assert.ok(!(values.check && values['write-record']), 'Select one record operation');
  const report = buildRotationAudit();
  const bytes = Buffer.from(json(report));
  const target = resolve(workspace, RECORD_PATH);
  if (values.check) assert.equal(fs.readFileSync(target, 'utf8'), bytes.toString('utf8'), 'Audit record drift');
  if (values['write-record']) {
    assert.equal(fs.realpathSync(dirname(target)), dirname(target), 'Record directory must not be a symlink');
    const descriptor = fs.openSync(target, fs.constants.O_WRONLY | fs.constants.O_CREAT
      | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o644);
    try { fs.writeFileSync(descriptor, bytes); fs.fsyncSync(descriptor); }
    finally { fs.closeSync(descriptor); }
  }
  console.log(values.check || values['write-record'] ? json({ status: report.status,
    a04Status: report.a04Status, record: RECORD_PATH, sha256: hash(bytes),
    candidateIssues: report.candidateAudit.issues.length, cloudHttpExecuted: false }) : json(report));
  return report;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(); }
  catch {
    console.error('A04 rotation contract audit refused; source and input details suppressed.');
    process.exitCode = 1;
  }
}
