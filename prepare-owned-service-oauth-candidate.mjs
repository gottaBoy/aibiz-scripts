#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;

export const SOURCE_PATHS = Object.freeze({
  cloudClientModel: 'ibiz-service-hub/libs/ibiz-plugin-cloud/src/main/resources/sysmodel/cloudclient/PSSUBSYSSERVICEAPIS/CloudClient.json',
  cloudUaaController: 'ibiz-service-hub/libs/ibiz-cloud-uaa-core/src/main/java/net/ibizsys/central/cloud/uaa/core/spring/controller/UAARestController.java',
  rtAuthAgent: 'ibiz-service-hub/ibiz-ebsx-runtime/src/main/java/net/ibizsys/central/cloud/uaa/core/addin/RTAuthAgent.java',
  cloudServiceClient: 'ibiz-service-hub/libs/ibiz-plugin-cloud/src/main/java/net/ibizsys/central/plugin/cloud/service/CloudServiceClientRuntime.java',
  cloudClientRuntime: 'ibiz-service-hub/libs/ibiz-plugin-cloud/src/main/java/net/ibizsys/central/plugin/cloud/sysutil/SysCloudClientUtilRuntimeBase.java',
  plmProviderConfig: 'plm/backend/plm-provider/src/main/resources/application-auto.yml',
  modelingProviderConfig: 'modelingservice/resources/application-auto.yml',
  serviceRunnerConfig: 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider/src/main/resources/application-auto.yml',
  nativeRegistrationResource: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractOauthClientDetailsResource.java',
  nativeClientDto: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/dto/OauthClientDetailsDTO.java',
  nativeClientDomain: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/core/oauth2/domain/OauthClientDetails.java',
  nativeClientMapper: 'standalone-uaa/source/uaa-core/src/main/resources/mapper/oauth2/OauthClientDetails/OauthClientDetailsMapper.xml',
  nativeClientService: 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/oauth2/service/impl/OauthClientDetailsServiceImpl.java',
  nativeTokenService: 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/oauth2/service/impl/OAuth2TokenService.java',
  nativeAuthorizationConfig: 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/oauth2/config/OAuth2AuthorizationServerConfig.java',
  nativeTokenAdapter: 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/oauth2/config/OAuth2TokenAdapter.java',
});

export const CONFIG_PATHS = Object.freeze({
  composeDev: 'plm/deploy/compose/docker-compose-dev.yml',
  composePlmLocal: 'plm/deploy/compose/docker-compose-plm-local.yml',
  cloudUaaNacos: 'plm/deploy/compose/nacos-configs/cloud-uaa.txt',
  uaaApiNacos: 'plm/deploy/compose/nacos-configs/uaa-api.txt',
  uaaServiceHubNacos: 'plm/deploy/compose/nacos-configs/servicehub-uaa-api.txt',
  plmServiceHubNacos: 'plm/deploy/compose/nacos-configs/servicehub-ibizplm.txt',
  modelingServiceHubNacos: 'plm/deploy/compose/nacos-configs/servicehub-ibizmodelingservice.txt',
});

export const JAR_PATHS = Object.freeze({
  cloudUaaCore: '.artifacts/allinone-local-portal-candidate-20261124-r5/dependencies/ibiz-cloud-uaa-core-8.1.0.584.1.jar',
  cloudUaaStarter: '.artifacts/allinone-local-portal-candidate-20261124-r5/dependencies/ibiz-cloud-uaa-spring-boot-starter-8.1.0.584.1.jar',
  cloudPlugin: '.artifacts/allinone-local-portal-candidate-20261124-r5/dependencies/ibiz-plugin-cloud-8.1.0.584.1.jar',
  springSecurityOauth: '.artifacts/allinone-local-portal-candidate-20261124-r5/dependencies/spring-security-oauth2-2.3.8.RELEASE.jar',
});

export const RECEIPT_PATHS = Object.freeze({
  existingServiceOAuth: '.artifacts/existing-service-oauth-20261122-r3/report.private.json',
  existingServiceClassification: '.artifacts/existing-service-client-credentials-20261123-r1/report.private.json',
  nativeClientFinal: '.artifacts/native-api-client-final-validation-20261126-r1/report.private.json',
});

const selfPaths = [
  'scripts/prepare-owned-service-oauth-candidate.mjs',
  'scripts/tests/prepare-owned-service-oauth-candidate.test.mjs',
];

const PLAN_VERSION = 2;
const RUN_CLIENT_ID = '<run-owned-client-id>';
const RUN_CLIENT_NAME = '<run-owned-client-name>';
const BRIDGE_CLIENT_ID = `oauth__${RUN_CLIENT_ID}`;
const OLD_SECRET = '<memory-only-old-secret>';
const NEW_SECRET = '<memory-only-new-secret>';
const WRONG_SECRET = '<memory-only-wrong-secret>';
const LB_ALIAS = 'lb://uaa-api';
const OWNED_ROUTE = '<owned-downstream-resource-route>';
const PLACEHOLDER = /^<[^<>]+>$/;

export const REQUIRED_OWNED_INPUTS = Object.freeze([
  { id: 'owned-client-identity', requirement: 'Exact run-owned native client ID, name and memory-only old secret.', refusal: 'Reject shared or guessed client identifiers and persisted credentials.' },
  { id: 'native-management-authority', requirement: 'Create/Get/Update/GenerateClientSecret/Remove/FetchDefault authority readback for the owned client.', refusal: 'Reject guessed privileges and human superuser substitution.' },
  { id: 'cloud-apiuser-identity', requirement: 'Cloud client identity with apiuser == 1 and oauth__ bridge mapping.', refusal: 'Reject a native row as proof of Cloud API identity.' },
  { id: 'owned-downstream-route', requirement: 'Exact owned resource route, runtime alias and per-node readback.', refusal: 'Reject guessed or shared routes.' },
  { id: 'reviewed-scope-policy', requirement: 'Reviewed allow and deny routes, scopes and exact nonhuman principal.', refusal: 'Reject an invented scope policy or userinfo-only evidence.' },
  { id: 'rotation-persistence', requirement: 'Same-client new-secret update and independent readback using the native management API.', refusal: 'Reject generator DTO output as persistence.' },
  { id: 'issued-token-policy', requirement: 'Reviewed old-token policy, grace window and monotonic pre-expiry deadline.', refusal: 'Reject an implicit token survival or revocation claim.' },
  { id: 'owned-node-topology', requirement: 'At least two owned UAA nodes, resource nodes, LB membership and cache topology.', refusal: 'Reject a single-node or guessed route matrix.' },
  { id: 'owned-cleanup', requirement: 'Exact client deletion and absence readbacks for every owned input.', refusal: 'Reject cleanup without independent readback.' },
]);

const lifecycle = [
  'multi-node-matrix',
  'cloud-client-preflight',
  'registration',
  'registration-readback',
  'cloud-token',
  'cloud-wrong-form-secret',
  'downstream-userinfo',
  'downstream-service',
  'scope-allow-deny',
  'natural-expiry',
  'secret-rotation-generate',
  'secret-persist-update',
  'secret-persist-readback',
  'rotation-old-new-checks',
  'renewed-grant',
  'registration-delete',
  'post-delete-token',
  'post-delete-new-grant',
  'cleanup-readback',
];

function bytesAt(root, path) {
  const absolute = resolve(root, path);
  try {
    const bytes = fs.readFileSync(absolute);
    return { path, absolute, exists: true, bytes, sha256: hash(bytes) };
  } catch (error) {
    if (error?.code === 'ENOENT') return { path, absolute, exists: false, bytes: null, sha256: null };
    throw error;
  }
}

export function bindFiles(root, paths, kind) {
  return paths.map(path => {
    const file = bytesAt(root, path);
    return { kind, path: file.path, exists: file.exists,
      ...(file.exists ? { bytes: file.bytes.length, sha256: file.sha256 } : {}) };
  });
}

function readText(root, path) {
  const file = bytesAt(root, path);
  assert.equal(file.exists, true, `Required A04 source is missing: ${path}`);
  return file.bytes.toString('utf8');
}

function requireFragments(text, fragments, label) {
  for (const fragment of fragments) assert.ok(text.includes(fragment), `${label}: missing ${fragment}`);
}

function assertPlaceholder(value, label) {
  assert.equal(typeof value, 'string', `${label} must be a string placeholder`);
  assert.match(value, PLACEHOLDER, `${label} must remain an explicit owned-input placeholder`);
}

function assertOwnedRoute(value, label) {
  assert.equal(value, OWNED_ROUTE, `${label} must bind the reviewed owned route`);
}

export function validateCandidateRequestPlan(plan, { requireComplete = true } = {}) {
  assert.ok(Array.isArray(plan), 'A04 candidate request plan must be an array');
  assert.ok(plan.length > 0, 'A04 candidate request plan cannot be empty');
  const ids = plan.map(row => row?.id);
  assert.ok(ids.every(id => typeof id === 'string' && id.length > 0), 'Every plan row needs an ID');
  assert.equal(new Set(ids).size, ids.length, 'A04 lifecycle row IDs must be unique');
  assert.ok(plan.every(row => row?.declarativeOnly === true),
    'A04 plan rows are declarative contracts and cannot contain executable requests');

  const versioned = plan.some(row => row?.planVersion === PLAN_VERSION);
  if (requireComplete || versioned) {
    assert.ok(plan.every(row => row?.planVersion === PLAN_VERSION),
      'A04 lifecycle rows must use one plan version');
    assert.deepEqual(ids, lifecycle, 'A04 lifecycle steps are missing or reordered');
  }
  if (!versioned) return true;

  const row = id => plan.find(item => item.id === id);
  const registration = row('registration');
  assert.equal(registration.method, 'POST');
  assert.equal(registration.path, '/oauth_client_details');
  assert.deepEqual(registration.body, {
    client_id: RUN_CLIENT_ID, client_name: RUN_CLIENT_NAME, client_secret: OLD_SECRET,
    scope: 'all', authorized_grant_types: 'client_credentials', authorities: '',
    access_token_validity: 60,
  });
  assert.equal(registration.permittedOnlyInControlledOwnedBoundary, true);
  assert.deepEqual(registration.requiredAuthorities, ['uaa-OauthClientDetails-Create-all']);
  assert.ok(!registration.requiredAuthorities.includes('ROLE_SUPERADMIN'));
  assert.equal(row('registration-readback').path, `/oauth_client_details/${RUN_CLIENT_ID}`);

  const preflight = row('cloud-client-preflight');
  assert.equal(preflight.requiresExactApiuserReadback, true);
  assert.equal(preflight.clientId, BRIDGE_CLIENT_ID);
  assert.equal(preflight.apiuser, 1);
  assert.equal(preflight.apiRole, 'ROLE_APIUSERS');
  assert.deepEqual(preflight.authorities, []);
  assert.deepEqual(preflight.forbiddenAuthorities, ['ROLE_SUPERADMIN']);
  assert.equal(preflight.route, LB_ALIAS);

  const topology = row('multi-node-matrix');
  assert.equal(topology.requiresAllBoundNodes, true);
  assert.equal(topology.route, LB_ALIAS);
  assert.ok(Array.isArray(topology.nodes) && topology.nodes.length >= 2,
    'A04 requires at least two independently bound UAA nodes');
  assert.deepEqual(topology.nodes.map(node => node.id),
    ['owned-uaa-node-1', 'owned-uaa-node-2']);
  assert.equal(new Set(topology.nodes.map(node => node.id)).size, topology.nodes.length);
  assert.ok(topology.nodes.every(node => node.route === LB_ALIAS
    && PLACEHOLDER.test(node.address) && node.cacheTopology === '<owned-cache-topology>'));
  assert.ok(Array.isArray(topology.resourceNodes) && topology.resourceNodes.length > 0);
  assert.deepEqual(topology.resourceNodes.map(node => node.id), ['owned-resource-node-1']);
  assert.ok(topology.resourceNodes.every(node => node.route === LB_ALIAS
    && PLACEHOLDER.test(node.address)));
  assert.deepEqual(topology.loadBalancer, {
    alias: LB_ALIAS, members: topology.nodes.map(node => node.id),
  });

  const token = row('cloud-token');
  assert.equal(token.path, '/uaa/oauth/token');
  assert.equal(token.transport, 'form');
  assert.deepEqual(token.form, {
    grant_type: 'client_credentials', client_id: BRIDGE_CLIENT_ID, client_secret: OLD_SECRET,
  });
  assert.equal(token.mayWriteAuthenticationCache, true);
  assert.equal(token.sideEffects.authenticationCache, 'generateToken2');

  const wrong = row('cloud-wrong-form-secret');
  assert.equal(wrong.path, '/uaa/oauth/token');
  assert.equal(wrong.transport, 'form');
  assert.deepEqual(wrong.form, {
    grant_type: 'client_credentials', client_id: BRIDGE_CLIENT_ID, client_secret: WRONG_SECRET,
  });
  assert.equal(wrong.basicAuth, undefined);

  assert.equal(row('downstream-userinfo').coverage, 'identity-only');
  const downstream = row('downstream-service');
  assert.equal(downstream.requiresRuntimeAliasReadback, true);
  assert.equal(downstream.runtimeAlias, LB_ALIAS);
  assertOwnedRoute(downstream.path, 'downstream-service.path');
  assert.equal(downstream.coverage, 'all-bound-resource-nodes-and-lb');

  const scope = row('scope-allow-deny');
  assert.equal(scope.requiresReviewedPolicy, true);
  assert.equal(scope.policy.review.status, 'required-before-execution');
  assertPlaceholder(scope.policy.review.reviewer, 'scope policy reviewer');
  assert.equal(scope.policy.allow.principal, BRIDGE_CLIENT_ID);
  assert.equal(scope.policy.deny.principal, BRIDGE_CLIENT_ID);
  assert.equal(scope.policy.allow.expectedStatus, 200);
  assert.equal(scope.policy.deny.expectedStatus, 403);
  for (const key of ['route', 'scope']) {
    assertPlaceholder(scope.policy.allow[key], `scope allow ${key}`);
    assertPlaceholder(scope.policy.deny[key], `scope deny ${key}`);
  }

  const expiry = row('natural-expiry');
  assert.equal(expiry.requiresElapsedLifetime, true);
  assert.equal(expiry.tokenReference, 'cloud-token.accessToken');
  const rotationGenerate = row('secret-rotation-generate');
  assert.equal(rotationGenerate.path, `/oauth_client_details/${RUN_CLIENT_ID}/generateclientsecret`);
  assert.deepEqual(rotationGenerate.body, { client_id: RUN_CLIENT_ID });
  assert.equal(rotationGenerate.requiresSameClientId, true);
  assert.equal(rotationGenerate.writesSharedState, false);
  assert.deepEqual(rotationGenerate.requiredAuthorities,
    ['uaa-OauthClientDetails-GenerateClientSecret-all']);
  const update = row('secret-persist-update');
  assert.equal(update.method, 'PUT');
  assert.equal(update.path, `/oauth_client_details/${RUN_CLIENT_ID}`);
  assert.equal(update.requiresSameClientId, true);
  assert.equal(update.body.client_secret, NEW_SECRET);
  assert.equal(update.writesSharedState, true);
  assert.deepEqual(update.requiredAuthorities, ['uaa-OauthClientDetails-Update-all']);
  const persisted = row('secret-persist-readback');
  assert.equal(persisted.requiresSameClientId, true);
  assert.equal(persisted.independentReadback, true);
  assert.equal(persisted.path, `/oauth_client_details/${RUN_CLIENT_ID}`);

  const checks = row('rotation-old-new-checks');
  assert.equal(checks.requiresIssuedTokenPolicy, true);
  assert.equal(checks.checks.oldSecret.secret, OLD_SECRET);
  assert.equal(checks.checks.newSecret.secret, NEW_SECRET);
  assert.equal(checks.checks.oldSecret.expected, 'refused');
  assert.equal(checks.checks.newSecret.expected, 'accepted');
  assertPlaceholder(checks.checks.issuedToken.policy, 'issued-token policy');

  const renewed = row('renewed-grant');
  assert.equal(renewed.requiresFreshValidatedGrant, true);
  assert.equal(renewed.requiresValidatedPrincipal, true);
  assert.equal(renewed.form.client_id, BRIDGE_CLIENT_ID);
  assert.equal(renewed.form.client_secret, NEW_SECRET);
  assert.equal(renewed.coverage, 'all-bound-uaa-nodes-and-lb');

  const remove = row('registration-delete');
  assert.equal(remove.path, `/oauth_client_details/${RUN_CLIENT_ID}`);
  assert.equal(remove.requiresFreshValidatedGrant, true);
  assert.equal(remove.requiresBeforeConservativeExpiry, true);
  assert.deepEqual(remove.cleanupOwnedInputs, [
    'native-client', 'old-secret', 'new-secret', 'issued-tokens', 'downstream-binding',
  ]);
  assert.deepEqual(remove.requiredAuthorities, ['uaa-OauthClientDetails-Remove-all']);
  const postDelete = row('post-delete-token');
  assert.equal(postDelete.requiresBeforeConservativeExpiry, true);
  assert.equal(postDelete.tokenReference, 'renewed-grant.accessToken');
  const postDeleteGrant = row('post-delete-new-grant');
  assert.equal(postDeleteGrant.requiresBeforeConservativeExpiry, true);
  assert.equal(postDeleteGrant.form.client_id, BRIDGE_CLIENT_ID);
  assert.equal(postDeleteGrant.form.client_secret, NEW_SECRET);
  const cleanup = row('cleanup-readback');
  assert.deepEqual(cleanup.expectedStatus, [404]);
  assert.equal(cleanup.path, `/oauth_client_details/${RUN_CLIENT_ID}`);
  assert.equal(cleanup.independentReadback, true);
  assert.deepEqual(cleanup.cleanupReadback, [
    'native-client', 'downstream-binding', 'issued-tokens',
  ]);
  return true;
}

export function buildCandidateRequestPlan() {
  const row = fields => ({ planVersion: PLAN_VERSION, declarativeOnly: true, writesSharedState: false, ...fields });
  const plan = [
    row({ id: 'multi-node-matrix', kind: 'owned-input-preflight',
      purpose: 'Bind every owned UAA/resource node, cache topology and LB route before requests',
      requiresAllBoundNodes: true, route: LB_ALIAS, coverage: 'all-bound-nodes-and-lb',
      nodes: [
        { id: 'owned-uaa-node-1', address: '<owned-uaa-node-1>', route: LB_ALIAS, cacheTopology: '<owned-cache-topology>' },
        { id: 'owned-uaa-node-2', address: '<owned-uaa-node-2>', route: LB_ALIAS, cacheTopology: '<owned-cache-topology>' },
      ],
      resourceNodes: [{ id: 'owned-resource-node-1', address: '<owned-resource-node-1>', route: LB_ALIAS }],
      loadBalancer: { alias: LB_ALIAS, members: ['owned-uaa-node-1', 'owned-uaa-node-2'] },
      requiresOwnedBinding: true }),
    row({ id: 'cloud-client-preflight', kind: 'owned-input-preflight',
      purpose: 'Read back apiuser and the oauth__ bridge identity for the exact owned client',
      requiresExactApiuserReadback: true, clientId: BRIDGE_CLIENT_ID, apiuser: 1,
      apiRole: 'ROLE_APIUSERS', authorities: [], forbiddenAuthorities: ['ROLE_SUPERADMIN'],
      route: LB_ALIAS, requiresOwnedBinding: true }),
    row({ id: 'registration', method: 'POST', path: '/oauth_client_details',
      purpose: 'Create one run-owned nonhuman native client',
      body: { client_id: RUN_CLIENT_ID, client_name: RUN_CLIENT_NAME, client_secret: OLD_SECRET,
        scope: 'all', authorized_grant_types: 'client_credentials', authorities: '',
        access_token_validity: 60 },
      writesSharedState: true, permittedOnlyInControlledOwnedBoundary: true,
      requiredAuthorities: ['uaa-OauthClientDetails-Create-all'] }),
    row({ id: 'registration-readback', method: 'GET',
      path: `/oauth_client_details/${RUN_CLIENT_ID}`,
      purpose: 'Bind exact client configuration after registration',
      writesSharedState: false, requiresSameClientId: true, independentReadback: true }),
    row({ id: 'cloud-token', method: 'POST', path: '/uaa/oauth/token',
      purpose: 'Exchange the oauth__ client credentials at Cloud UAA',
      transport: 'form',
      form: { grant_type: 'client_credentials', client_id: BRIDGE_CLIENT_ID, client_secret: OLD_SECRET },
      writesSharedState: false, mayWriteAuthenticationCache: true,
      sideEffects: { authenticationCache: 'generateToken2' },
      coverage: 'all-bound-uaa-nodes-and-lb' }),
    row({ id: 'cloud-wrong-form-secret', method: 'POST', path: '/uaa/oauth/token',
      purpose: 'Prove a wrong Cloud form secret is refused before any token is accepted',
      transport: 'form',
      form: { grant_type: 'client_credentials', client_id: BRIDGE_CLIENT_ID, client_secret: WRONG_SECRET },
      expectedStatus: [400, 401, 403], writesSharedState: false,
      basicAuth: undefined, coverage: 'all-bound-uaa-nodes-and-lb' }),
    row({ id: 'downstream-userinfo', method: 'GET', path: '/uaa/oauth/userinfo',
      purpose: 'Bind the returned principal to the exact nonhuman client',
      expectedStatus: [200], writesSharedState: false, coverage: 'identity-only' }),
    row({ id: 'downstream-service', method: 'GET', path: OWNED_ROUTE,
      purpose: 'Use the token against an owned downstream resource through the runtime alias',
      expectedStatus: [200], writesSharedState: false, requiresRuntimeAliasReadback: true,
      runtimeAlias: LB_ALIAS, coverage: 'all-bound-resource-nodes-and-lb',
      requiresOwnedBinding: true }),
    row({ id: 'scope-allow-deny', kind: 'reviewed-policy',
      purpose: 'Exercise reviewed allow and deny scope decisions on an owned resource',
      requiresReviewedPolicy: true, policy: {
        review: { status: 'required-before-execution', reviewer: '<owned-scope-policy-reviewer>' },
        allow: { route: '<owned-scope-allow-route>', scope: '<reviewed-allowed-scope>',
          principal: BRIDGE_CLIENT_ID, expectedStatus: 200 },
        deny: { route: '<owned-scope-deny-route>', scope: '<reviewed-denied-scope>',
          principal: BRIDGE_CLIENT_ID, expectedStatus: 403 },
      }, writesSharedState: false, requiresOwnedBinding: true }),
    row({ id: 'natural-expiry', method: 'GET', path: '/uaa/oauth/userinfo',
      purpose: 'Reject the initial token only after its returned lifetime has elapsed',
      expectedStatus: [401, 400, 403], writesSharedState: false,
      requiresElapsedLifetime: true, tokenReference: 'cloud-token.accessToken',
      coverage: 'all-bound-uaa-nodes-and-lb' }),
    row({ id: 'secret-rotation-generate', method: 'POST',
      path: `/oauth_client_details/${RUN_CLIENT_ID}/generateclientsecret`,
      purpose: 'Generate a new secret through the native management action',
      body: { client_id: RUN_CLIENT_ID },
      writesSharedState: false, requiresSameClientId: true,
      returnedSecret: NEW_SECRET, generatorOutputPersisted: false,
      requiredAuthorities: ['uaa-OauthClientDetails-GenerateClientSecret-all'] }),
    row({ id: 'secret-persist-update', method: 'PUT',
      path: `/oauth_client_details/${RUN_CLIENT_ID}`,
      purpose: 'Persist the generated secret through the original native update API',
      body: { client_id: RUN_CLIENT_ID, client_secret: NEW_SECRET },
      writesSharedState: true, permittedOnlyInControlledOwnedBoundary: true,
      requiresSameClientId: true, requiresUpdateAuthority: true,
      requiredAuthorities: ['uaa-OauthClientDetails-Update-all'] }),
    row({ id: 'secret-persist-readback', method: 'GET',
      path: `/oauth_client_details/${RUN_CLIENT_ID}`,
      purpose: 'Independently read back the persisted new secret for the same client ID',
      writesSharedState: false, requiresSameClientId: true, independentReadback: true }),
    row({ id: 'rotation-old-new-checks', kind: 'credential-policy',
      purpose: 'Check old-secret refusal, new-secret success and an explicitly reviewed issued-token policy',
      checks: {
        oldSecret: { secret: OLD_SECRET, expected: 'refused' },
        newSecret: { secret: NEW_SECRET, expected: 'accepted' },
        issuedToken: { tokenReference: 'cloud-token.accessToken',
          policy: '<reviewed-old-token-policy>' },
      }, requiresIssuedTokenPolicy: true, writesSharedState: false }),
    row({ id: 'renewed-grant', method: 'POST', path: '/uaa/oauth/token',
      purpose: 'Issue and validate a fresh grant before pre-expiry revocation',
      transport: 'form',
      form: { grant_type: 'client_credentials', client_id: BRIDGE_CLIENT_ID, client_secret: NEW_SECRET },
      writesSharedState: false, requiresFreshValidatedGrant: true,
      requiresValidatedPrincipal: true, coverage: 'all-bound-uaa-nodes-and-lb',
      mayWriteAuthenticationCache: true,
      sideEffects: { authenticationCache: 'generateToken2' } }),
    row({ id: 'registration-delete', method: 'DELETE',
      path: `/oauth_client_details/${RUN_CLIENT_ID}`,
      purpose: 'Retire only the exact run-owned client before the conservative expiry deadline',
      writesSharedState: true, permittedOnlyInControlledOwnedBoundary: true,
      requiresFreshValidatedGrant: true, requiresBeforeConservativeExpiry: true,
      cleanupOwnedInputs: ['native-client', 'old-secret', 'new-secret', 'issued-tokens', 'downstream-binding'],
      requiredAuthorities: ['uaa-OauthClientDetails-Remove-all'] }),
    row({ id: 'post-delete-token', method: 'GET', path: '/uaa/oauth/userinfo',
      purpose: 'Check the fresh token is rejected before conservative natural expiry',
      expectedStatus: [401, 400, 403], writesSharedState: false,
      tokenReference: 'renewed-grant.accessToken', requiresBeforeConservativeExpiry: true,
      coverage: 'all-bound-uaa-nodes-and-lb' }),
    row({ id: 'post-delete-new-grant', method: 'POST', path: '/uaa/oauth/token',
      purpose: 'Check a new grant is rejected after exact client deletion',
      transport: 'form',
      form: { grant_type: 'client_credentials', client_id: BRIDGE_CLIENT_ID, client_secret: NEW_SECRET },
      expectedStatus: [400, 401, 403], writesSharedState: false,
      requiresBeforeConservativeExpiry: true, coverage: 'all-bound-uaa-nodes-and-lb' }),
    row({ id: 'cleanup-readback', method: 'GET',
      path: `/oauth_client_details/${RUN_CLIENT_ID}`,
      purpose: 'Independently confirm the owned client and bindings are absent after cleanup',
      expectedStatus: [404], writesSharedState: false, independentReadback: true,
      cleanupReadback: ['native-client', 'downstream-binding', 'issued-tokens'] }),
  ];
  validateCandidateRequestPlan(plan);
  return plan;
}

export function negativeControls() {
  return [
    { id: 'existing-password-is-not-oauth',
      rule: 'A CloudClient PASSWORD model or /v7/login response cannot satisfy client_credentials',
      expected: 'refuse-before-oauth-verdict' },
    { id: 'missing-api-role',
      rule: 'Cloud UAA requires apiuser == 1 for the client; ROLE_SUPERADMIN alone is not an API client',
      expected: 'refuse-before-token-request' },
    { id: 'partial-native-input',
      rule: 'Missing either client ID or secret is a refusal, never a guessed default',
      expected: 'refuse-before-request' },
    { id: 'wrong-basic',
      rule: 'Legacy Basic-auth wording is not the Cloud token contract; use the form-bound negative control instead',
      expected: 'baseline-plan-fails-with-CLOUD_WRONG_SECRET_IS_FORM_CONTRACT' },
    { id: 'wrong-cloud-form-secret',
      rule: 'A wrong client_secret form value must not produce access_token or a positive principal check',
      expected: 'HTTP 400/401/403 and no token' },
    { id: 'unsupported-grant',
      rule: 'password, refresh_token, implicit and authorization_code are not client_credentials evidence',
      expected: 'refuse-or-negative-http' },
    { id: 'scope-not-invented',
      rule: 'Standalone scope all is a source-supported client field; Cloud UAA does not visibly enforce scope',
      expected: 'downstream scope remains unaccepted until separately observed' },
    { id: 'late-revocation-check',
      rule: 'A rejection after the conservative expiry boundary cannot prove immediate revocation',
      expected: 'CLIENT_REMOVED_REVOCATION_TIMING_UNVERIFIED' },
    { id: 'logout-is-not-client-revoke',
      rule: 'Cloud /uaa/logout resets the current authentication user and is not a client-specific revoke contract',
      expected: 'keep-cloud-revocation-open' },
    { id: 'rotation-is-not-delete-recreate',
      rule: 'Standalone GenerateClientSecret exists, but Cloud service rotation has no reviewed native endpoint',
      expected: 'keep-rotation-open' },
  ];
}

function safeReceipt(root, path) {
  const file = bytesAt(root, path);
  if (!file.exists) return { path, exists: false };
  let value;
  try { value = JSON.parse(file.bytes.toString('utf8')); } catch {
    return { path, exists: true, sha256: file.sha256, parseable: false };
  }
  const services = Array.isArray(value.services) ? value.services.map(service => ({
    label: service.label ?? service.configurationOrigin ?? null,
    status: service.status ?? null,
    classification: service.classification ? {
      personRows: service.classification.personRows,
      enabledPersonRows: service.classification.enabledPersonRows,
      nativeApiRoleCount: service.classification.nativeApiRoleCount,
      nativeSuperRoleCount: service.classification.nativeSuperRoleCount,
      clientCredentialsProbeEligible: service.classification.clientCredentialsProbeEligible,
    } : undefined,
    oauthExecuted: service.oauth?.executed ?? false,
  })) : undefined;
  return {
    path, exists: true, sha256: file.sha256, parseable: true,
    contract: value.contract ?? null, status: value.status ?? null,
    fullA04Acceptance: value.fullA04Acceptance ?? false,
    nativeAcceptance: value.nativeAcceptance ?? false,
    services,
    optionalOAuth: value.oauth ? {
      status: value.oauth.status ?? null, clientPresent: value.oauth.clientPresent ?? false,
      secretPresent: value.oauth.secretPresent ?? false, exchangeAllowed: value.oauth.exchangeAllowed ?? false,
    } : undefined,
  };
}

function inspectContracts(root) {
  const model = JSON.parse(readText(root, SOURCE_PATHS.cloudClientModel));
  const controller = readText(root, SOURCE_PATHS.cloudUaaController);
  const bridge = readText(root, SOURCE_PATHS.rtAuthAgent);
  const clientRuntime = readText(root, SOURCE_PATHS.cloudServiceClient);
  const cloudRuntime = readText(root, SOURCE_PATHS.cloudClientRuntime);
  const registration = readText(root, SOURCE_PATHS.nativeRegistrationResource);
  const dto = readText(root, SOURCE_PATHS.nativeClientDto);
  const domain = readText(root, SOURCE_PATHS.nativeClientDomain);
  const mapper = readText(root, SOURCE_PATHS.nativeClientMapper);
  const nativeService = readText(root, SOURCE_PATHS.nativeClientService);
  const tokenService = readText(root, SOURCE_PATHS.nativeTokenService);
  const authConfig = readText(root, SOURCE_PATHS.nativeAuthorizationConfig);
  const tokenAdapter = readText(root, SOURCE_PATHS.nativeTokenAdapter);
  const plmConfig = readText(root, SOURCE_PATHS.plmProviderConfig);
  const modelingConfig = readText(root, SOURCE_PATHS.modelingProviderConfig);
  const runnerConfig = readText(root, SOURCE_PATHS.serviceRunnerConfig);

  requireFragments(model.authScriptCode, ['loginname:api.clientid', 'password:api.clientsecret',
    "body.get('token')"], 'CloudClient PASSWORD auth model');
  requireFragments(controller, ['/uaa/oauth/token', 'client_credentials', 'client.getApiuser()',
    'user = client'], 'Cloud UAA client_credentials controller');
  requireFragments(bridge, ['oauth__', 'grant_type', 'client_credentials', 'RT_OAUTH_TOKEN_PATH'],
    'RTAuthAgent native bridge');
  requireFragments(clientRuntime, ['getAccessTokenUrl', 'getClientId', 'getClientSecret'],
    'CloudServiceClientRuntime config lookup');
  requireFragments(cloudRuntime, ['CLOUDCLIENTUTIL_CONFIGFOLDER', 'setClientId',
    'setClientSecret', 'setAuthMode', 'setAccessTokenUrl'], 'SysCloudClientUtilRuntime config');
  requireFragments(registration, ['oauth_client_details', 'Create', 'Remove', 'FetchDefault'],
    'native client registration resource');
  requireFragments(dto, ['client_id', 'client_secret', 'scope', 'authorized_grant_types',
    'authorities', 'access_token_validity'], 'native client DTO');
  requireFragments(domain, ['client_id', 'client_secret', 'scope', 'authorized_grant_types',
    'authorities', 'access_token_validity'], 'native client domain');
  requireFragments(mapper, ['delete from oauth_client_details'], 'native client physical delete');
  requireFragments(nativeService, ['loadClientByClientId', 'generateClientSecret'], 'native client service');
  requireFragments(tokenService, ['client_credentials', 'DefaultTokenServices'], 'native token service');
  requireFragments(authConfig, ['TokenStore', 'DefaultTokenServices'], 'native token store config');
  requireFragments(tokenAdapter, ['findTokensByClientIdAndUserName', 'revokeToken'],
    'native token adapter revoke');
  for (const [name, text] of [['PLM provider', plmConfig], ['Modeling provider', modelingConfig],
    ['service runner', runnerConfig]]) {
    requireFragments(text, ['cloudclientutil', 'accesstokenurl', 'clientid', 'clientsecret'],
      `${name} cloud client configuration`);
  }

  const tokenMethodStart = controller.indexOf('protected OAuth2AccessToken doOAuthToken');
  const userInfoMappingStart = controller.indexOf('@RequestMapping(value = "/uaa/oauth/userinfo"');
  const tokenMethod = tokenMethodStart >= 0
    ? controller.slice(tokenMethodStart, userInfoMappingStart > tokenMethodStart ? userInfoMappingStart : undefined)
    : '';
  const clientCredentialsControllerUsesScope = /OAuth2Utils\.SCOPE|parameters\.get\([^)]*SCOPE/.test(tokenMethod);
  const hasCloudRotationEndpoint = /generateClientSecret|GenerateClientSecret|rotate.*secret/i.test(controller);
  const hasNativeRotationAction = /GenerateClientSecret|generateClientSecret/.test(registration + dto + nativeService);
  const cloudLogoutResetsUser = /resetUser\(iAuthenticationUser\)/.test(controller);

  return {
    model: {
      authMode: model.authMode ?? null,
      serviceType: model.serviceType ?? null,
      accessTokenUrlPresent: typeof model.authAccessTokenUrl === 'string',
      authScriptUsesPasswordFields: /loginname:api\.clientid/.test(model.authScriptCode)
        && /password:api\.clientsecret/.test(model.authScriptCode),
    },
    nativeRegistration: {
      create: { method: 'POST', path: '/oauth_client_details' },
      read: { method: 'GET', path: '/oauth_client_details/{clientId}' },
      checkKey: { method: 'POST', path: '/oauth_client_details/checkkey' },
      fetch: { method: 'POST', path: '/oauth_client_details/fetchdefault' },
      remove: { method: 'DELETE', path: '/oauth_client_details/{clientId}' },
      fields: ['client_id', 'client_name', 'client_secret', 'scope',
        'authorized_grant_types', 'authorities', 'access_token_validity'],
      recommendedScope: 'all',
      recommendedGrant: 'client_credentials',
      recommendedAuthorities: [],
      physicalDelete: true,
      logicalDeleteFieldObserved: false,
      rotationActionObserved: hasNativeRotationAction,
    },
    cloudToken: {
      method: 'POST', path: '/uaa/oauth/token', contentType: 'application/x-www-form-urlencoded;charset=UTF-8',
      acceptedGrant: 'client_credentials', clientMustHaveApiuser: true,
      scopeCheckedInController: clientCredentialsControllerUsesScope,
      apiRoleRequiredBeforeGrant: true,
    },
    serviceBridge: {
      prefix: 'oauth__', tokenPath: '/oauth/token', clientCredentialsForm: true,
      ordinaryConfiguredProtocol: 'PASSWORD', runtimeAlias: 'lb://uaa-api',
    },
    cloudRevoke: {
      logoutPath: '/uaa/logout', logoutResetsCurrentUser: cloudLogoutResetsUser,
      clientSpecificRevokeEndpointObserved: false,
      status: 'unproven',
    },
    rotation: {
      nativeGenerateClientSecretAction: hasNativeRotationAction,
      cloudGenerateClientSecretEndpoint: hasCloudRotationEndpoint,
      status: hasCloudRotationEndpoint ? 'source-entry-observed-needs-owned-http'
        : 'blocked-no-cloud-rotation-entry',
    },
  };
}

function envPresence(env) {
  const client = typeof env?.AIBIZ_OAUTH_CLIENT_ID === 'string' && env.AIBIZ_OAUTH_CLIENT_ID.length > 0;
  const secret = typeof env?.AIBIZ_OAUTH_CLIENT_SECRET === 'string' && env.AIBIZ_OAUTH_CLIENT_SECRET.length > 0;
  return {
    status: client && secret ? 'both-present-but-unverified'
      : client || secret ? 'partial-and-refused' : 'absent',
    clientPresent: client, secretPresent: secret, exchangePermittedByThisPlan: false,
  };
}

export function buildOwnedServiceOAuthCandidate({ root = workspaceDefault, env = process.env } = {}) {
  root = resolve(root);
  const sourcePaths = [...Object.values(SOURCE_PATHS), ...Object.values(CONFIG_PATHS), ...selfPaths];
  const sourceBindings = bindFiles(root, sourcePaths, 'source-or-config');
  assert.ok(sourceBindings.every(binding => binding.exists), 'A04 candidate requires all source/config inputs');
  const jarBindings = bindFiles(root, Object.values(JAR_PATHS), 'jar');
  const contract = inspectContracts(root);
  const receipts = Object.fromEntries(Object.entries(RECEIPT_PATHS)
    .map(([key, path]) => [key, safeReceipt(root, path)]));
  const classification = receipts.existingServiceClassification;
  const existingServices = classification.services ?? [];
  const apiRoleMissing = existingServices.length > 0
    && existingServices.every(service => service.classification?.nativeApiRoleCount === 0);
  const currentPasswordOnly = contract.model.authMode === 'PASSWORD'
    && contract.model.authScriptUsesPasswordFields
    && existingServices.every(service => service.status === 'native-token-and-userinfo-read-observed'
      || service.status === null);
  const privateServiceOAuthInput = envPresence(env);
  const candidatePlan = buildCandidateRequestPlan();
  const sourceOnly = {
    noNetworkRequests: true, noDockerLifecycleOperation: true, noSql: true,
    noSharedDatabaseWrite: true, noSharedCacheWrite: true, noSharedConfigWrite: true,
    noClientCreated: true, noRoleChanged: true, noTokenRequested: true,
    credentialsRead: false, tokenValuesRead: false, secretValuesPersisted: false,
  };
  const blockers = [];
  if (apiRoleMissing) blockers.push('Current plmservice and modelingservice identities have nativeApiRoleCount=0; no existing configured client is eligible.');
  blockers.push('Current CloudClient and provider settings are PASSWORD; no reviewed private CLIENT_CREDENTIALS service input is configured.');
  blockers.push('No Cloud UAA client-specific revoke endpoint or secret-rotation endpoint is present in the bound source.');
  blockers.push('No owned downstream service instance has been bound to oauth__ bridge input and lb://uaa-api readback.');
  const status = 'CANDIDATE_BLOCKED_NO_PRIVATE_OWNED_CLOUD_CLIENT';
  return {
    contract: 'a04-owned-service-oauth-source-bound-candidate-v1',
    generatedAt: new Date().toISOString(),
    status,
    manualReference: 'A04 requires a nonhuman client, client_credentials exchange, exact principal, wrong-credential refusal, downstream use, expiry, revocation, rotation and cleanup; ordinary PASSWORD login is not equivalent.',
    localImplementation: contract,
    historicalReceipts: receipts,
    currentConfiguration: {
      passwordOnlyObserved: currentPasswordOnly,
      configuredServiceCount: existingServices.length,
      configuredServiceApiRoleMissing: apiRoleMissing,
      privateServiceOAuthInput,
    },
    candidatePlan: {
      contract: 'a04-owned-service-oauth-request-plan-v2',
      execution: 'declarative-only',
      requestCount: candidatePlan.length,
      requests: candidatePlan,
      negativeControls: negativeControls(),
      requiredOwnedInputs: REQUIRED_OWNED_INPUTS.map(input => ({ ...input })),
    },
    sourceBindings,
    jarBindings,
    execution: sourceOnly,
    blockers,
    claims: {
      nativeRegistrationContractObserved: true,
      standaloneClientCredentialsContractObserved: true,
      cloudClientCredentialsControllerObserved: true,
      serviceBridgeObserved: true,
      sourceBoundReadOnlyCandidate: true,
      realNativeCloudHttpExecuted: false,
      fullA04HttpAcceptance: false,
      cloudDownstreamAccepted: false,
      expiryAccepted: false,
      revocationAccepted: false,
      rotationAccepted: false,
    },
  };
}

function outputPath(root, output) {
  const absolute = resolve(root, output);
  const records = resolve(root, 'scripts/records');
  const child = relative(records, absolute);
  assert.ok(child && child !== '..' && !child.startsWith('../') && !child.startsWith('/'),
    'A04 candidate receipt must remain under scripts/records');
  assert.match(absolute, /a04-owned-service-oauth-[a-z0-9-]+\.json$/);
  return absolute;
}

export function writeOwnedServiceOAuthCandidate(report, {
  root = workspaceDefault, output = 'scripts/records/a04-owned-service-oauth-candidate-20261130.json',
} = {}) {
  root = resolve(root);
  const absolute = outputPath(root, output);
  assert.ok(!fs.existsSync(absolute), 'A04 candidate receipt is immutable and exclusive');
  fs.mkdirSync(dirname(absolute), { recursive: true, mode: 0o755 });
  const bytes = Buffer.from(json(report));
  const descriptor = fs.openSync(absolute, fs.constants.O_WRONLY | fs.constants.O_CREAT
    | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o644);
  try { fs.writeFileSync(descriptor, bytes); fs.fsyncSync(descriptor); }
  finally { fs.closeSync(descriptor); }
  return { path: absolute, sha256: hash(bytes), bytes: bytes.length };
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({ args: argv, options: { output: { type: 'string' } }, strict: true });
  const report = buildOwnedServiceOAuthCandidate();
  const binding = writeOwnedServiceOAuthCandidate(report, { output: values.output });
  console.log(json({ path: binding.path, sha256: binding.sha256, status: report.status,
    nativeRegistration: report.claims.nativeRegistrationContractObserved,
    cloudHttp: report.claims.realNativeCloudHttpExecuted,
    fullA04Acceptance: report.claims.fullA04HttpAcceptance }));
  return { report, binding };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(); }
  catch {
    console.error('A04 owned service OAuth candidate refused; source details suppressed.');
    process.exitCode = 1;
  }
}
