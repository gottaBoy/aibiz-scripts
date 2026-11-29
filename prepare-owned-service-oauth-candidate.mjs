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

export function buildCandidateRequestPlan() {
  return [
    { id: 'registration', method: 'POST', path: '/oauth_client_details',
      purpose: 'Create one run-owned nonhuman native client',
      body: { client_id: '<run-owned-client-id>', client_name: '<run-owned-client-name>',
        client_secret: '<memory-only-secret>', scope: 'all',
        authorized_grant_types: 'client_credentials', authorities: '',
        access_token_validity: 60 },
      writesSharedState: true, permittedOnlyInControlledOwnedBoundary: true },
    { id: 'registration-readback', method: 'GET', path: '/oauth_client_details/<run-owned-client-id>',
      purpose: 'Bind exact client configuration after registration',
      writesSharedState: false },
    { id: 'cloud-token', method: 'POST', path: '/uaa/oauth/token',
      purpose: 'Exchange client credentials at Cloud UAA',
      form: { grant_type: 'client_credentials', client_id: '<run-owned-client-id>',
        client_secret: '<memory-only-secret>' },
      writesSharedState: false },
    { id: 'wrong-basic', method: 'POST', path: '/uaa/oauth/token',
      purpose: 'Prove wrong credentials are refused before any token is accepted',
      expectedStatus: [400, 401, 403], writesSharedState: false },
    { id: 'downstream-userinfo', method: 'GET', path: '/uaa/oauth/userinfo',
      purpose: 'Bind the returned principal to the exact nonhuman client',
      expectedStatus: [200], writesSharedState: false },
    { id: 'natural-expiry', method: 'POST', path: '/uaa/oauth/userinfo',
      purpose: 'Check an old token only after the returned lifetime has elapsed',
      expectedStatus: [401, 400, 403], writesSharedState: false },
    { id: 'registration-delete', method: 'DELETE', path: '/oauth_client_details/<run-owned-client-id>',
      purpose: 'Retire only the exact run-owned client',
      writesSharedState: true, permittedOnlyInControlledOwnedBoundary: true },
    { id: 'post-delete-token', method: 'GET', path: '/uaa/oauth/userinfo',
      purpose: 'Check immediate invalidation before conservative natural expiry',
      expectedStatus: [401, 400, 403], writesSharedState: false },
  ];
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
      rule: 'A wrong secret must not produce access_token or a positive principal check',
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
      requestCount: buildCandidateRequestPlan().length,
      requests: buildCandidateRequestPlan(),
      negativeControls: negativeControls(),
      requiredOwnedInputs: [
        'one private native client created through the native management API',
        'one private client credential pair held in memory only',
        'apiuser == 1 readback for that exact client before token request',
        'one private downstream service config or isolated owner for oauth__ bridge testing',
        'a reviewed Cloud revocation or token invalidation boundary',
        'a reviewed secret rotation boundary and rollback/cleanup plan',
      ],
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
