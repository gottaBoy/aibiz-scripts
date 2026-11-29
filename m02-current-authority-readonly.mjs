#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeActorRuntimeIdentity } from './probe-existing-native-actor-contract.mjs';
import { projectNativeSelf, nativeSelfRequest } from './probe-native-actor-self.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const modelRoot = 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling';
const modelWeb = 'http://127.0.0.1:32009/api/ibizmodeling__modeldesign';
const central = 'http://127.0.0.1:32008/api/ibizmodeling__central';
const read = file => fs.readFileSync(path.join(workspace, file));
const inspect = () => {
  const result = spawnSync('docker', ['inspect', 'ibizlab-uaa-api', 'modelingservice'], {
    encoding: 'utf8', timeout: 15000, maxBuffer: 4 * 1024 * 1024,
  });
  assert.equal(result.status, 0);
  return JSON.parse(result.stdout);
};

export function verifyM02AuthorityLifecycle({ basis, recovery, identity }) {
  assert.equal(recovery.status, 'PASS_RESTART_CONFIG_LOG_REPAIR_READINESS_ONLY');
  assert.equal(basis.runtimeClassContractVerified, true);
  const withoutLifecycle = ({ startedAt, restartCount, ...rest }) => rest;
  assert.deepEqual(withoutLifecycle(identity), withoutLifecycle(basis.runtime),
    'The verified native classpath/static container inputs changed');
  assert.deepEqual([identity.containerId, identity.imageId, identity.startedAt, identity.restartCount],
    [recovery.after.id, recovery.after.imageId, recovery.after.startedAt, recovery.after.restartCount],
    'Only the explicitly recorded UAA lifecycle transition may bridge the old static class proof');
}

export function projectM02LoadedRuntimeMetadata(systemInfo) {
  assert.equal(systemInfo.id, 'ibizmodeling');
  assert.ok(typeof systemInfo.loadeddate === 'string' && systemInfo.loadeddate);
  assert.deepEqual(Object.keys(systemInfo).sort(),
    ['id', 'loadeddate', 'modeldigest', 'name', 'psmodelenginever', 'rtmodelenginever']);
  return { ...systemInfo, loadedBytesProven: false,
    readOnlyOperation: 'GETSYSTEMINFO', privilegedRouteReachedByNormalAuthentication: true };
}

export function m02NativeDeveloperLookup({ username, nativeTenantId }) {
  assert.ok(typeof username === 'string' && username);
  assert.ok(typeof nativeTenantId === 'string' && nativeTenantId);
  return { centerId: nativeTenantId === 'aibizhi' ? 'demo' : nativeTenantId,
    login: username === 'aibizhi' && nativeTenantId === 'aibizhi' ? 'demo_admin' : username };
}

export async function readCurrentM02Authority({ output }) {
  output = path.resolve(output);
  assert.ok(output.startsWith(path.join(workspace, '.artifacts/m02-current-authority-')));
  assert.equal(fs.existsSync(output), false);
  const before = inspect();
  const uaa = before.find(row => row.Name === '/ibizlab-uaa-api');
  const basisPath = '.artifacts/native-actor-contract-20261123-r2/report.private.json';
  const basisBytes = read(basisPath);
  assert.equal(hash(basisBytes), '98abd54d353184dd200a0e9d8579defab7655ba5fbbd6e04f618e5c755a6b497');
  const basis = JSON.parse(basisBytes);
  const recoveryPath = '.artifacts/uaa-redis-recovery-execution-20261128-r2/report.private.json';
  const recoveryBytes = read(recoveryPath);
  assert.equal(hash(recoveryBytes), 'c10947954042bb953a8857476dba320158a443f99012ac6ca4eeaa6aab3043f2');
  const recovery = JSON.parse(recoveryBytes);
  const identity = nativeActorRuntimeIdentity(uaa, workspace);
  verifyM02AuthorityLifecycle({ basis, recovery, identity });
  for (const binding of basis.bindings.filter(row => row.runtimePath)) {
    const result = spawnSync('docker', ['exec', uaa.Id, 'sha256sum', binding.runtimePath], {
      encoding: 'utf8', timeout: 10000,
    });
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), `${binding.sha256}  ${binding.runtimePath}`);
  }
  const credentialPath = '.artifacts/current-business-actors-20261122-r1/credentials.private.json';
  const credentialBytes = read(credentialPath);
  const credentials = JSON.parse(credentialBytes);
  const providerPath = 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar';
  const providerSha256 = hash(read(providerPath));
  assert.equal(providerSha256, 'b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c');
  const providerReadback = spawnSync('docker', ['exec', 'modelingservice', 'sha256sum',
    '/ibizservicerunner-provider.jar'], { encoding: 'utf8', timeout: 15000 });
  assert.equal(providerReadback.status, 0);
  assert.equal(providerReadback.stdout.trim(), `${providerSha256}  /ibizservicerunner-provider.jar`);
  const api = JSON.parse(read(`${modelRoot}/PSSYSSERVICEAPIS/ModelAPI.json`));
  const developerService = api.getPSDEServiceAPIs.find(row => row.codeName === 'PSDevUser');
  assert.ok(developerService.getPSDEServiceAPIMethods.some(row =>
    row.codeName === 'FetchDefault' && row.dataAccessAction === 'READ' && row.methodType === 'FETCH'));
  fs.mkdirSync(output, { recursive: true, mode: 0o700 });
  const report = {
    contract: 'current-m02-native-authority-readonly-v1', startedAt: new Date().toISOString(),
    status: 'RUNNING', requests: [], creates: 0, roleWrites: 0, directSQL: 0, modelReload: false,
    credentialSha256: hash(credentialBytes),
    generator: { path: 'scripts/m02-current-authority-readonly.mjs',
      sha256: hash(fs.readFileSync(fileURLToPath(import.meta.url))) },
    provider: { path: providerPath, sha256: providerSha256, mountedReadbackVerified: true },
    classBasis: { path: basisPath, sha256: hash(read(basisPath)), staticInputsRechecked: true },
    authorizedLifecycle: { path: recoveryPath, sha256: hash(read(recoveryPath)) },
    sourceInputs: [`${modelRoot}/PSSYSSERVICEAPIS/ModelAPI.json`,
      `${modelRoot}/PSSYSTEM.json`, `${modelRoot}/PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt`,
      'scripts/probe-existing-native-actor-contract.mjs', 'scripts/probe-native-actor-self.mjs',
      'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/security/EmployeeContext.java',
      'scripts/tests/m02-current-authority-readonly.test.mjs']
      .map(file => ({ path: file, sha256: hash(read(file)) })),
  };
  let token;
  let organization;
  const invoke = async (label, url, method = 'GET', body, bearerOnly = false, expectedStatus = 200) => {
    const init = bearerOnly ? nativeSelfRequest(token) : {
      method, headers: { accept: 'application/json', 'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(organization ? { srforgid: organization, srfsystemid: 'ibizmodeling' } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15000), redirect: 'error',
    };
    const response = await fetch(url, init);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length < 2 * 1024 * 1024);
    const data = JSON.parse(bytes);
    report.requests.push({ label, method: init.method, path: new URL(url).pathname,
      status: response.status, bytes: bytes.length, sha256: hash(bytes), rawRetained: false,
      ...(response.status === 200 ? {} : { errorShape: {
        keys: Object.keys(data ?? {}).sort(), code: Number.isSafeInteger(data?.code) ? data.code : null,
        type: typeof data?.type === 'string' && /^[A-Za-z.]{1,100}$/.test(data.type) ? data.type : null,
        messageSha256: typeof data?.message === 'string' ? hash(data.message) : null,
      } }) });
    if (expectedStatus !== null) assert.equal(response.status, expectedStatus, `${label}: HTTP ${response.status}`);
    return data;
  };
  try {
    const login = await invoke('normal-configured-login', `${modelWeb}/v7/login`, 'POST',
      { loginname: credentials.username, password: credentials.password });
    assert.ok(typeof login.token === 'string' && login.token.length > 0);
    token = login.token;
    const self = await invoke('native-authenticated-self', 'http://127.0.0.1:32666/auths/user-info/self',
      'GET', undefined, true);
    report.nativeSelf = projectNativeSelf(self, credentials.username);
    const organizations = await invoke('native-organization-options', `${modelWeb}/uaa/getbydcsystem/ibizmodeling`);
    const selected = await invoke('native-selected-organization', 'http://127.0.0.1:30000/appdata/ibizmodeling');
    organization = selected.context?.srforgid;
    assert.ok(typeof organization === 'string' && organizations.some(row => row.orgid === organization));
    const appdata = await invoke('native-modeling-appdata', 'http://127.0.0.1:32002/ibizmodeling/appdata');
    report.modelingContext = { keys: Object.keys(appdata).sort(),
      contextKeys: Object.keys(appdata.context ?? {}).sort(), identityHeadersInjected: false };
    const systemInfo = await invoke('native-readonly-system-info',
      'http://127.0.0.1:32002/ibizmodeling/devops/getsysteminfo', 'POST', {});
    report.loadedRuntimeMetadata = projectM02LoadedRuntimeMetadata(systemInfo);
    const nativeTenantId = appdata.context?.srfdcid;
    const lookup = m02NativeDeveloperLookup({ username: credentials.username, nativeTenantId });
    const compatible = lookup.login !== credentials.username;
    const lookupLogin = lookup.login;
    report.developerLookup = { authenticationIdentityChanged: false,
      compatibilityMappingFromSealedSource: compatible,
      nativeOrganizationId: organization, nativeTenantId, tenantSource: 'native Modeling appdata.context.srfdcid',
      trustedCenterId: lookup.centerId,
      exactLookupLoginSha256: hash(lookupLogin) };
    const rows = await invoke('published-exact-developer-login-read',
      `${central}/psdevusers/fetchdefault`, 'POST',
      { page: 0, size: 100, n_loginname_eq: lookupLogin });
    assert.ok(Array.isArray(rows));
    const matched = rows.filter(row => row.loginname === lookupLogin);
    report.developerLookup.rows = rows.length;
    report.developerLookup.exactMatches = matched.length;
    if (matched.length === 1) {
      const developer = matched[0];
      assert.ok(typeof developer.psdevcenterid === 'string' && developer.psdevcenterid);
      report.developer = { id: developer.psdevuserid, centerId: developer.psdevcenterid,
        adminMode: developer.adminmode ?? null, source: 'normal-auth published native exact-login dataset',
        responseKeys: Object.keys(developer).sort() };
      const center = await invoke('native-issued-center-id-read',
        `${central}/psdevcenters/${encodeURIComponent(developer.psdevcenterid)}`);
      assert.equal(center.psdevcenterid, developer.psdevcenterid);
      report.center = { id: center.psdevcenterid, nativeRead200: true,
        responseKeys: Object.keys(center).sort() };
    }
    const ordinaryPath = '.artifacts/native-actors-run-20261124-r7/ordinary.credentials.private.json';
    const ordinaryBytes = read(ordinaryPath);
    const ordinary = JSON.parse(ordinaryBytes);
    report.ordinaryCredentialSource = { path: ordinaryPath, sha256: hash(ordinaryBytes) };
    token = undefined;
    organization = undefined;
    const ordinaryLogin = await invoke('negative-ordinary-normal-login', `${modelWeb}/v7/login`, 'POST',
      { loginname: ordinary.username, password: ordinary.password });
    assert.ok(typeof ordinaryLogin.token === 'string' && ordinaryLogin.token);
    token = ordinaryLogin.token;
    const ordinarySelf = projectNativeSelf(await invoke('negative-ordinary-native-self',
      'http://127.0.0.1:32666/auths/user-info/self', 'GET', undefined, true), ordinary.username);
    assert.equal(ordinarySelf.nativeSuperUserFlag, false);
    assert.ok(!ordinarySelf.roleAuthoritiesReturnedByNativeSelf.includes('ROLE_SUPERADMIN'));
    const ordinarySelection = await invoke('negative-ordinary-native-organization',
      'http://127.0.0.1:30000/appdata/ibizmodeling');
    organization = ordinarySelection.context?.srforgid;
    assert.equal(organization, ordinary.organizationId);
    await invoke('negative-ordinary-devops-denied',
      'http://127.0.0.1:32002/ibizmodeling/devops/getsysteminfo', 'POST', {}, false, null);
    const negativeStatus = report.requests.at(-1).status;
    report.ordinaryNegativeControl = { nativeSelf: ordinarySelf, expectedStatus: 403,
      actualStatus: negativeStatus, denialHttpContractPassed: negativeStatus === 403,
      samePublishedReadOnlyRoute: true, normalAuthentication: true };
    report.status = negativeStatus !== 403 ? 'NATIVE_SUPER_SELF_READ_ORDINARY_DEVOPS_HTTP_ERROR'
      : report.developer ? 'NATIVE_SELF_AND_DEVELOPER_CENTER_READ_PROVEN'
        : 'NATIVE_SUPER_SELF_READ_DEVELOPER_NOT_ESTABLISHED';
  } catch (error) {
    report.status = 'STOPPED_CURRENT_NATIVE_READ';
    report.failure = { name: error.name, message: String(error.message).slice(0, 200) };
  } finally {
    const after = inspect();
    const project = rows => rows.map(row => ({ id: row.Id, image: row.Image,
      startedAt: row.State.StartedAt, restartCount: row.RestartCount,
      configSha256: hash(JSON.stringify(row.Config)),
      mountsSha256: hash(JSON.stringify([...row.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)))) }));
    assert.deepEqual(project(after), project(before));
    assert.equal(hash(read(providerPath)), providerSha256);
    for (const binding of report.sourceInputs) assert.equal(hash(read(binding.path)), binding.sha256);
    report.runtimeUnchanged = true;
    report.finishedAt = new Date().toISOString();
    report.boundaries = { normalAuthentication: true, credentialsOrTokenRetained: false,
      identityHeadersInjected: false, exactNativeReadsOnly: true,
      developerAssignmentOrAdminGrantPerformed: false, modelReloadAuthorizedByThisReport: false };
    fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
      { flag: 'wx', mode: 0o600 });
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3);
  const report = await readCurrentM02Authority({ output: process.argv[2] });
  console.log(JSON.stringify({ status: report.status,
    superUser: report.nativeSelf?.nativeSuperUserFlag, apiUser: report.nativeSelf?.nativeApiUserFlag,
    authorities: report.nativeSelf?.roleAuthoritiesReturnedByNativeSelf,
    developerMatches: report.developerLookup?.exactMatches, developerAdmin: report.developer?.adminMode,
    loadedDate: report.loadedRuntimeMetadata?.loadeddate,
    normalDevOpsRead: report.loadedRuntimeMetadata?.privilegedRouteReachedByNormalAuthentication,
    ordinaryDevOpsDenied: report.ordinaryNegativeControl?.actualStatus,
    centerRead: report.center?.nativeRead200, failure: report.failure, runtimeUnchanged: report.runtimeUnchanged }));
}
