#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
const api = 'http://127.0.0.1:30250/api/ibizplm__plmweb';
const platform = 'http://127.0.0.1:30000';
const uaa = 'http://127.0.0.1:32666';
const actorPaths = Object.freeze({
  ordinary: 'native-actors-run-20261124-r7/ordinary.credentials.private.json',
  readonly: 'native-actors-run-20261124-r7/readonly.credentials.private.json',
  nonmember: 'native-actors-run-20261124-r7/nonmember.credentials.private.json',
  objectadmin: 'native-product-admin-20261124-r1/objectadmin.credentials.private.json',
  crossorg: 'native-crossorg-20261124-r1/crossorg.credentials.private.json',
});
const sourcePaths = Object.freeze([
  'scripts/docs/manual/TEST-KNOWLEDGE.md',
  'plm/model/PSSYSSERVICEAPIS/ServiceAPI.json',
  ...['library', 'library_member', 'test_case', 'guideline', 'review_stage']
    .map(name => `plm/model/PSMODULES/TestMgmt/PSDATAENTITIES/${name}.json`),
  ...['parameter', 'version', 'recent', 'activity']
    .map(name => `plm/model/PSMODULES/Base/PSDATAENTITIES/${name}.json`),
  'plm/model/PSSYSSEQUENCES/seq_test_case_id.json',
]);
const sha = value => createHash('sha256').update(value).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const ownIdPattern = /^[a-f0-9]{32}$/;
const literal = value => `CONVERT(0x${Buffer.from(value).toString('hex')} USING utf8mb4)`;

function privateRead(file) {
  assert.equal(fs.realpathSync(file), path.resolve(file), 'Linked private input rejected');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    assert.ok(stat.isFile() && stat.nlink === 1 && stat.uid === process.geteuid()
      && (stat.mode & 0o077) === 0, 'Private input ownership/mode rejected');
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

function privateWrite(directory, name, value) {
  assert.match(name, /^[A-Za-z0-9_.-]+$/);
  const fd = fs.openSync(path.join(directory, name), fs.constants.O_WRONLY | fs.constants.O_CREAT
    | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, encode(value)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function docker(args, input) {
  const result = spawnSync('docker', args, {
    input, encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024,
  });
  assert.equal(result.status, 0, 'Bounded read-only Docker observation failed');
  return result.stdout;
}

function runtimeSnapshot() {
  return JSON.parse(docker(['inspect', 'ibizlab-uaa-api', 'plmweb', 'plmservice',
    'ibiz-ebsx-allinone', 'mysql'])).map(row => {
    assert.equal(row.State.Status, 'running');
    return {
      id: row.Id, name: row.Name, image: row.Image, startedAt: row.State.StartedAt,
      restartCount: row.RestartCount, configSha256: sha(encode(row.Config)),
      mountsSha256: sha(encode([...row.Mounts].sort((a, b) =>
        a.Destination.localeCompare(b.Destination)))),
    };
  });
}

export function nativeLibraryCaseProjection(value) {
  return Object.fromEntries(['id', 'title', 'test_library_id', 'identifier', 'state', 'type',
    'level', 'precondition', 'steps', 'maintenance_id', 'cur_version_id', 'is_deleted',
    'is_archived', 'create_man', 'update_man', 'update_time']
    .map(key => [key, value?.[key] ?? null]));
}

export function redactLibraryRoleResponse(value) {
  if (Array.isArray(value)) return value.map(redactLibraryRoleResponse);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !/password|token|secret/i.test(key))
      .map(([key, child]) => [key, redactLibraryRoleResponse(child)]));
  }
  return value;
}

export function assertOrdinaryLibraryActor(value, personId) {
  assert.equal(value?.id, personId);
  assert.ok([null, undefined, false, 0].includes(value?.super_user));
  assert.ok([null, undefined, false, 0].includes(value?.api_user));
  assert.ok(Array.isArray(value?.roles));
  const authorities = value.roles.flatMap(group => group.roles ?? [])
    .map(role => role.authority).sort();
  assert.deepEqual(authorities, ['ROLE_USERS'], 'Native fixture must retain only ordinary authorities');
}

export function selectLibraryOrganization(rows, organizationId) {
  assert.ok(Array.isArray(rows), 'Native selectable organizations must be an array');
  const selected = rows.filter(row => row.orgid === organizationId
    && row.dcsystemid === 'ibizplm' && typeof row.systemid === 'string' && row.systemid);
  assert.equal(selected.length, 1, 'Actual native organization must occur exactly once');
  return { orgId: selected[0].orgid, systemId: selected[0].systemid };
}

export function libraryRoleSourceContract(models, service) {
  const roles = models.library.getAllPSDEUserRoles;
  for (const [tag, dataset] of [['ADMIN_RW', 'admin'], ['USER_RW', 'user'], ['USER_R', 'reader']]) {
    const matches = roles.filter(row => row.roleTag === tag);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].getPSDEDataSet?.id, dataset);
  }
  const entities = service.getPSDEServiceAPIs;
  for (const [name, plural] of [['library', 'libraries'], ['test_case', 'test_cases'],
    ['library_member', 'library_members']]) {
    const entity = entities.find(row => row.codeName === name);
    assert.equal(entity?.codeName2, plural);
    for (const [name, method] of [['Create', 'POST'], ['Get', 'GET'], ['Update', 'PUT'],
      ['Remove', 'DELETE']]) {
      assert.equal(entity.getPSDEServiceAPIMethods.find(row => row.name === name)?.requestMethod, method);
    }
  }
  for (const [code, relation] of [
    ['library_members', 'DER1N_LIBRARY_MEMBER_LIBRARY_LIBRARY_ID'],
    ['test_cases', 'DER1N_TEST_CASE_LIBRARY_TEST_LIBRARY_ID'],
  ]) {
    assert.ok(service.getPSDEServiceAPIRSs.some(row =>
      row.codeName === code && row.id === relation && row.getMajorPSDEServiceAPI?.id === 'library'));
  }
  const testFields = models.test_case.getAllPSDEFields;
  assert.equal(testFields.find(row => row.name === 'STATE')?.defaultValue, '10');
  assert.equal(testFields.find(row => row.name === 'IDENTIFIER')?.getPSSysSequence?.path,
    'PSSYSSEQUENCES/seq_test_case_id.json');
  return { libraryRoles: { objectadmin: 'admin', ordinary: 'user', readonly: 'reader' },
    privateVisibility: true, caseParentField: 'test_library_id', nestedRoutesVerified: true,
    cleanupOrder: ['cases', 'members', 'versions', 'recents', 'parameters', 'guidelines', 'library'] };
}

export function libraryEffectSnapshotSQL(libraryId, caseIds) {
  assert.match(libraryId, ownIdPattern);
  assert.ok(Array.isArray(caseIds) && caseIds.length > 0 && caseIds.length <= 12);
  caseIds.forEach(id => assert.match(id, ownIdPattern));
  const lib = literal(libraryId);
  const owners = [libraryId, ...caseIds].map(literal).join(',');
  const cases = caseIds.map(literal).join(',');
  const rows = (table, where, fields) => `COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT(${fields
    .flatMap(field => [`'${field.toLowerCase()}'`, `\`${field}\``]).join(',')}))`
    + ` FROM \`plm\`.\`${table}\` WHERE ${where}),JSON_ARRAY())`;
  const entries = {
    libraries: rows('LIBRARY', `ID=${lib}`,
      ['ID', 'NAME', 'DESCRIPTION', 'VISIBILITY', 'SCOPE_ID', 'SCOPE_TYPE', 'UPDATE_TIME']),
    cases: rows('TEST_CASE', `TEST_LIBRARY_ID=${lib} OR ID IN (${cases})`,
      ['ID', 'TITLE', 'TEST_LIBRARY_ID', 'IS_DELETED', 'CUR_VERSION_ID', 'UPDATE_TIME']),
    members: rows('LIBRARY_MEMBER', `LIBRARY_ID=${lib}`, ['ID', 'LIBRARY_ID', 'USER_ID', 'ROLE_ID']),
    versions: rows('VERSION', `OWNER_ID IN (${owners})`, ['ID', 'OWNER_ID', 'OWNER_TYPE']),
    recents: rows('RECENT', `OWNER_ID IN (${owners}) OR RECENT_PARENT=${lib}`,
      ['ID', 'OWNER_ID', 'OWNER_TYPE', 'OWNER_SUBTYPE', 'RECENT_PARENT']),
    parameters: rows('PARAMETER', `OWNER_ID=${lib}`, ['ID', 'OWNER_ID', 'OWNER_TYPE']),
    guidelines: rows('GUIDELINE', `SCOPE_ID=${lib}`, ['ID', 'SCOPE_ID', 'OBJECT_TYPE']),
    attention: rows('ATTENTION', `OWNER_ID IN (${owners})`, ['ID', 'OWNER_ID', 'OWNER_TYPE']),
    caseHistory: rows('CASE_HISTORY', `CASE_ID IN (${cases})`, ['ID', 'CASE_ID']),
    activities: rows('ACTIVITY', `OBJECTID IN (${owners})`, ['ID', 'OBJECTID', 'OBJECTTYPE', 'AUDITTYPE']),
    sequence: rows('SEQUENCE_GENERATOR', `NAME='seq_test_case_id' AND GROUP_TAG=${lib}`,
      ['ID', 'CURRENT_VALUE', 'GROUP_TAG']),
    sentMessages: `COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',ID,'owner_id',OWNER_ID,`
      + `'owner_type',OWNER_TYPE,'status',STATUS)) FROM \`a_lab01_3f9ebc219\`.\`INTERNAL_MESSAGE\``
      + ` WHERE OWNER_ID IN (${owners})),JSON_ARRAY())`,
    sendingAuditRows: `(SELECT COUNT(*) FROM \`a_lab01_3f9ebc219\`.\`T_DATAAUDIT\``
      + ` WHERE OBJECTID IN (${owners}))`,
  };
  return 'START TRANSACTION READ ONLY;\nSELECT JSON_OBJECT('
    + Object.entries(entries).flatMap(([key, value]) => [`'${key}'`, value]).join(',')
    + ');\nCOMMIT;\n';
}

export const libraryMatrixChecks = Object.freeze([
    'library-create-persisted', 'ordinary-create-case', 'case-update-ordinary',
    'case-update-objectadmin', 'membership-revoked-independent', 'same-token-revocation',
    'objectadmin-library-settings', 'denied-library-settings-ordinary',
    'case-steps-unicode-roundtrip', 'same-token-revoked-read', 'same-token-revoked-create',
    ...['objectadmin', 'ordinary', 'readonly'].map(key => `native-library-role-${key}`),
    ...['objectadmin', 'ordinary', 'readonly', 'nonmember', 'crossorg']
      .flatMap(key => [`private-library-read-${key}`, ...['zh-CN', 'en-US']
        .map(language => `case-read-${key}-${language}`)]),
    ...['readonly', 'nonmember', 'crossorg']
      .flatMap(key => [`denied-update-${key}`, `denied-create-${key}`, `denied-delete-${key}`]),
]);

export function libraryMatrixVerdict(checks, cleanupVerified) {
  return checks.length === libraryMatrixChecks.length
    && new Set(checks.map(row => row.label)).size === libraryMatrixChecks.length
    && libraryMatrixChecks.every(label => checks.some(row => row.label === label && row.pass === true))
    && cleanupVerified
    ? 'PASS_SCOPED_LIBRARY_ROLE_HTTP_ONLY' : 'FAILED_OR_INCOMPLETE';
}

export async function probeNativeLibraryRoleMatrix({ output, execute = false }) {
  const destination = path.resolve(output);
  assert.equal(path.dirname(destination), artifacts);
  assert.equal(fs.realpathSync(artifacts), artifacts);
  assert.match(path.basename(destination), /^native-library-role-[A-Za-z0-9-]+$/);
  assert.ok(!fs.existsSync(destination), 'Historical output cannot be overwritten');
  fs.mkdirSync(destination, { mode: 0o700 });
  const actorFixture = JSON.parse(privateRead(path.join(artifacts,
    'native-actors-run-20261124-r7/report.private.json')));
  const actors = Object.fromEntries(Object.entries(actorPaths).map(([key, relative]) =>
    [key, JSON.parse(privateRead(path.join(artifacts, relative)))]));
  const credentialBindings = Object.fromEntries(Object.entries(actorPaths).map(([key, relative]) => {
    const data = privateRead(path.join(artifacts, relative));
    return [key, { path: `.artifacts/${relative}`, sha256: sha(data) }];
  }));
  for (const key of ['ordinary', 'readonly', 'nonmember']) {
    assert.equal(credentialBindings[key].sha256, actorFixture.privateCredentialFiles[key].sha256);
    assert.equal(actors[key].personId, actorFixture.actors[key].issuedPersonId);
  }
  for (const [key, directory, status] of [
    ['objectadmin', 'native-product-admin-20261124-r1', 'CREATED_NORMAL_USER_AND_NATIVE_PRODUCT_ADMIN'],
    ['crossorg', 'native-crossorg-20261124-r1', 'CREATED_CROSS_ORGANIZATION_AND_PRIVATE_READ_DENIED'],
  ]) {
    const data = privateRead(path.join(artifacts, directory, 'report.private.json'));
    const fixture = JSON.parse(data);
    assert.equal(fixture.status, status);
    assert.equal(fixture.retainedForMatrix, true);
    assert.equal(fixture.issuedPersonId, actors[key].personId);
    assert.equal(fixture.credentialFile.sha256, credentialBindings[key].sha256);
    credentialBindings[key].fixtureReportSha256 = sha(data);
  }
  actors.admin = JSON.parse(privateRead(path.join(artifacts,
    'current-business-actors-20261122-r1/credentials.private.json')));
  const organizationId = actorFixture.bindings.organizationId;
  for (const key of ['ordinary', 'readonly', 'nonmember', 'objectadmin']) {
    assert.equal(actors[key].organizationId, organizationId);
    assert.match(actors[key].personId, idPattern);
    assert.equal(actors[key].status, 'CREATED_LOGIN_AND_APPDATA_VERIFIED');
  }
  assert.notEqual(actors.crossorg.organizationId, organizationId);
  const sources = sourcePaths.map(relative => {
    const data = fs.readFileSync(path.join(workspace, relative));
    return { path: relative, sha256: sha(data), bytes: data.length };
  });
  const models = Object.fromEntries(['library', 'library_member', 'test_case'].map(name =>
    [name, JSON.parse(fs.readFileSync(path.join(workspace,
      `plm/model/PSMODULES/TestMgmt/PSDATAENTITIES/${name}.json`)))]));
  const sourceContract = libraryRoleSourceContract(models, JSON.parse(fs.readFileSync(
    path.join(workspace, 'plm/model/PSSYSSERVICEAPIS/ServiceAPI.json'))));
  const libraryId = randomBytes(16).toString('hex');
  const plannedCaseIds = Array.from({ length: 6 }, () => randomBytes(16).toString('hex'));
  const marker = `Native library role ${randomBytes(6).toString('hex')}`;
  const report = {
    contract: 'native-library-role-http-matrix-v1', status: 'RUNNING',
    startedAt: new Date().toISOString(), executeRequested: execute,
    sourceContract, sourceBindings: sources, sourceSha256: sha(fs.readFileSync(fileURLToPath(import.meta.url))),
    testSha256: sha(fs.readFileSync(path.join(workspace,
      'scripts/tests/probe-native-library-role-matrix.test.mjs'))),
    requiredCheckRoster: [...libraryMatrixChecks],
    credentialBindings,
    fixtureReportSha256: sha(privateRead(path.join(artifacts,
      'native-actors-run-20261124-r7/report.private.json'))),
    library: { id: libraryId, marker, createdByThisRun: false },
    requests: [], checks: [], effectSnapshots: [], cleanup: [], credentialBodiesPersisted: false,
    directDatabaseWrites: 0, readOnlySqlUsed: true, identityHeadersInjected: false,
    dockerCreateRecreatePullStartRestart: false, parentClosure: false,
    fullB01Accepted: false, fullA02Accepted: false,
  };
  const tokens = {};
  const selections = {};
  const ownedCases = new Set(plannedCaseIds);
  const check = (label, pass, details = {}) => {
    report.checks.push({ label, pass, ...details });
    assert.equal(pass, true, `Native library role check failed: ${label}`);
  };
  const saveSnapshot = label => {
    const sql = libraryEffectSnapshotSQL(libraryId, [...ownedCases]);
    const raw = docker(['exec', '-i', 'mysql', 'sh', '-c',
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uroot'
      + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'], sql);
    const value = JSON.parse(raw.trim());
    for (const entries of Object.values(value)) {
      if (Array.isArray(entries)) entries.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    }
    report.effectSnapshots.push({ label, value });
    return value;
  };
  const headers = key => ({
    accept: 'application/json', 'content-type': 'application/json',
    authorization: `Bearer ${tokens[key]}`,
    ...(selections[key] ? { srforgid: selections[key].orgId } : {}),
  });
  const call = async (label, key, relative, method = 'GET', body, origin = api, language = 'en-US') => {
    assert.ok(relative.startsWith('/') && !relative.includes('..'));
    if (['POST', 'PUT', 'DELETE'].includes(method) && !/\/fetch_/.test(relative)) {
      assert.equal(execute, true, 'Business writes require explicit --execute');
      privateWrite(destination, `intent-${report.requests.length}.private.json`,
        { label, actor: key, relative, method, requestSha256: sha(encode(body ?? null)) });
    }
    const response = await fetch(`${origin}${relative}`, { method,
      headers: { ...headers(key), 'Accept-Language': language },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error', signal: AbortSignal.timeout(15000) });
    const raw = Buffer.from(await response.arrayBuffer());
    assert.ok(raw.length < 2 * 1024 * 1024);
    let data;
    try { data = JSON.parse(raw); } catch { data = null; }
    report.requests.push({ label, actor: key, path: relative, method, status: response.status,
      bytes: raw.length, sha256: sha(raw), language, nativeCode: data?.code ?? null });
    privateWrite(destination, `response-${report.requests.length}.private.json`, {
      label, status: response.status, body: redactLibraryRoleResponse(data), rawSha256: sha(raw),
    });
    return { status: response.status, data };
  };
  const casePath = id => `/libraries/${libraryId}/test_cases${id ? `/${id}` : ''}`;
  const memberPath = id => `/libraries/${libraryId}/library_members${id ? `/${id}` : ''}`;
  const readCase = (label, key, id) => call(label, key, casePath(id));
  const discover = async label => {
    const response = await call(label, 'admin', `${casePath()}/fetch_default`, 'POST',
      { n_test_library_id_eq: libraryId, page: 0, size: 100 });
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.data));
    for (const row of response.data) {
      assert.equal(row.test_library_id, libraryId);
      assert.ok(row.title?.startsWith(marker));
      assert.match(row.id, ownIdPattern);
      ownedCases.add(row.id);
    }
    return response.data;
  };
  let failure;
  try {
    report.runtimeBefore = runtimeSnapshot();
    const mysql = JSON.parse(docker(['inspect', 'mysql']))[0];
    assert.equal(mysql.Id, actorFixture.extraRuntimeBefore.mysql.id);
    assert.equal(mysql.Mounts.find(row => row.Destination === '/var/lib/mysql')?.Name, 'compose_mysql_data');
    const fresh = saveSnapshot('before-any-write');
    for (const key of ['libraries', 'cases', 'members', 'versions', 'recents', 'parameters',
      'guidelines', 'attention', 'caseHistory', 'sequence', 'sentMessages']) assert.equal(fresh[key].length, 0);
    assert.equal(fresh.activities.length, 0);
    assert.equal(fresh.sendingAuditRows, 0);
    for (const key of ['admin', 'objectadmin', 'ordinary', 'readonly', 'nonmember', 'crossorg']) {
      const credential = actors[key];
      const login = await fetch(`${api}/v7/login`, { method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ loginname: credential.username, password: credential.password }),
        redirect: 'error', signal: AbortSignal.timeout(15000) });
      const raw = Buffer.from(await login.arrayBuffer());
      const data = JSON.parse(raw);
      report.requests.push({ label: `login-${key}`, actor: key, path: '/v7/login',
        method: 'POST', status: login.status, bytes: raw.length, sha256: sha(raw), tokenPersisted: false });
      assert.equal(login.status, 200);
      assert.equal(typeof data.token, 'string');
      tokens[key] = data.token;
      const orgs = await call(`selectable-organizations-${key}`, key,
        '/uaa/getbydcsystem/ibizplm', 'GET', undefined, platform);
      assert.equal(orgs.status, 200);
      selections[key] = selectLibraryOrganization(orgs.data,
        key === 'admin' ? organizationId : credential.organizationId);
      const selected = await call(`selected-appdata-${key}`, key, '/appdata/ibizplm',
        'GET', undefined, platform);
      assert.equal(selected.status, 200);
      assert.equal(selected.data?.context?.srforgid, selections[key].orgId);
      assert.equal(selected.data?.context?.srfsystemid, selections[key].systemId);
      const appdata = await call(`plm-appdata-${key}`, key, '/appdata');
      assert.equal(appdata.status, 200);
      if (key !== 'admin') {
        assert.equal(appdata.data?.context?.srfpersonid, credential.personId);
        assert.equal(appdata.data?.context?.srfuserid, credential.userId);
      }
      const self = await call(`native-self-${key}`, key, '/auths/user-info/self', 'GET', undefined, uaa);
      assert.equal(self.status, 200);
      if (key !== 'admin') {
        assertOrdinaryLibraryActor(self.data, credential.personId);
      }
    }
    report.preflightVerified = true;
    if (!execute) {
      report.status = 'PREFLIGHT_ONLY_NO_BUSINESS_WRITES';
      return report;
    }
    const members = ['objectadmin', 'ordinary', 'readonly'].map(key => ({
      user_id: actors[key].userId, role_id: sourceContract.libraryRoles[key],
    }));
    const created = await call('create-owned-private-library', 'admin', '/libraries', 'POST', {
      id: libraryId, name: marker, identifier: `NLR${randomBytes(4).toString('hex').toUpperCase()}`,
      visibility: 'private', scope_type: 'organization', scope_id: organizationId, members,
    });
    const afterLibrary = saveSnapshot('after-library-create');
    report.library.createdByThisRun = afterLibrary.libraries.some(row => row.id === libraryId && row.name === marker);
    check('library-create-persisted', created.status === 200 && report.library.createdByThisRun);
    for (const key of ['objectadmin', 'ordinary', 'readonly']) {
      check(`native-library-role-${key}`, afterLibrary.members.some(row =>
        row.user_id === actors[key].userId && row.role_id === sourceContract.libraryRoles[key]));
    }
    for (const key of ['objectadmin', 'ordinary', 'readonly', 'nonmember', 'crossorg']) {
      const response = await call(`private-library-read-${key}`, key, `/libraries/${libraryId}`);
      check(`private-library-read-${key}`, ['nonmember', 'crossorg'].includes(key)
        ? [403, 404].includes(response.status)
        : response.status === 200 && response.data?.id === libraryId && response.data?.name === marker,
      { status: response.status });
    }
    const settings = `${marker} settings`;
    const settingsUpdate = await call('objectadmin-library-settings', 'objectadmin',
      `/libraries/${libraryId}`, 'PUT', { id: libraryId, description: settings });
    const settingsReadback = await call('objectadmin-library-settings-readback', 'admin',
      `/libraries/${libraryId}`);
    check('objectadmin-library-settings', settingsUpdate.status === 200
      && settingsReadback.status === 200 && settingsReadback.data?.description === settings);
    const beforeSettings = saveSnapshot('ordinary-settings-before');
    const deniedSettings = await call('ordinary-denied-library-settings', 'ordinary',
      `/libraries/${libraryId}`, 'PUT', { id: libraryId, description: `${marker} forbidden settings` });
    const afterSettings = saveSnapshot('ordinary-settings-after');
    check('denied-library-settings-ordinary', deniedSettings.status === 403
      && JSON.stringify(beforeSettings) === JSON.stringify(afterSettings),
    { status: deniedSettings.status });
    const unicode = '中文 English \u{1f642} e\u0301 "quote" \'single\' \\path\nnext';
    const initialId = plannedCaseIds[0];
    const createCase = await call('ordinary-create-case', 'ordinary', casePath(), 'POST', {
      id: initialId, title: `${marker} ${unicode}`, test_library_id: libraryId, state: '10',
      type: '10', level: 'P2', maintenance_id: actors.ordinary.userId, precondition: unicode,
      steps: [{ id: randomBytes(16).toString('hex'), is_group: 0,
        description: unicode, expected_value: unicode }],
    });
    await discover('ordinary-create-independent-list');
    const initial = await readCase('ordinary-create-independent-get', 'admin', initialId);
    check('ordinary-create-case', createCase.status === 200 && initial.status === 200
      && initial.data?.id === initialId && initial.data?.test_library_id === libraryId
      && initial.data?.precondition === unicode, { status: createCase.status });
    check('case-steps-unicode-roundtrip', Array.isArray(initial.data?.steps)
      && initial.data.steps.length === 1 && initial.data.steps[0].description === unicode
      && initial.data.steps[0].expected_value === unicode
      && initial.data.steps[0].is_group === 0);
    for (const key of ['objectadmin', 'ordinary', 'readonly', 'nonmember', 'crossorg']) {
      for (const language of ['zh-CN', 'en-US']) {
        const response = await call(`case-read-${key}-${language}`, key, casePath(initialId),
          'GET', undefined, api, language);
        check(`case-read-${key}-${language}`, ['nonmember', 'crossorg'].includes(key)
          ? [403, 404].includes(response.status)
          : response.status === 200 && response.data?.id === initialId
            && response.data?.precondition === unicode, { status: response.status });
      }
    }
    for (const key of ['ordinary', 'objectadmin']) {
      const title = `${marker} ${key} updated ${unicode}`;
      const response = await call(`case-update-${key}`, key, casePath(initialId), 'PUT', {
        id: initialId, test_library_id: libraryId, title,
      });
      const readback = await readCase(`case-update-independent-${key}`, 'admin', initialId);
      check(`case-update-${key}`, response.status === 200 && readback.status === 200
        && readback.data?.title === title && readback.data?.test_library_id === libraryId,
      { status: response.status });
    }
    for (const [index, key] of ['readonly', 'nonmember', 'crossorg'].entries()) {
      const baseline = await readCase(`denial-baseline-${key}`, 'admin', initialId);
      const before = saveSnapshot(`denial-before-${key}`);
      const response = await call(`denied-update-${key}`, key, casePath(initialId), 'PUT', {
        id: initialId, test_library_id: libraryId, title: `${marker} forbidden ${key}`,
      });
      const readback = await readCase(`denied-update-readback-${key}`, 'admin', initialId);
      const after = saveSnapshot(`denied-update-after-${key}`);
      check(`denied-update-${key}`, [403, 404].includes(response.status)
        && readback.status === 200 && JSON.stringify(nativeLibraryCaseProjection(readback.data))
          === JSON.stringify(nativeLibraryCaseProjection(baseline.data))
        && JSON.stringify(before) === JSON.stringify(after), { status: response.status });
      const createBefore = saveSnapshot(`denied-create-before-${key}`);
      const deniedCreate = await call(`denied-create-${key}`, key, casePath(), 'POST', {
        id: plannedCaseIds[index + 1], title: `${marker} forbidden-create ${key}`,
        test_library_id: libraryId, state: '10',
      });
      const createAfter = saveSnapshot(`denied-create-after-${key}`);
      check(`denied-create-${key}`, [403, 404].includes(deniedCreate.status)
        && JSON.stringify(createBefore) === JSON.stringify(createAfter), { status: deniedCreate.status });
      const deleteBefore = saveSnapshot(`denied-delete-before-${key}`);
      const deniedDelete = await call(`denied-delete-${key}`, key, casePath(initialId), 'DELETE');
      const deleteReadback = await readCase(`denied-delete-independent-${key}`, 'admin', initialId);
      const deleteAfter = saveSnapshot(`denied-delete-after-${key}`);
      check(`denied-delete-${key}`, [403, 404].includes(deniedDelete.status)
        && deleteReadback.status === 200 && deleteReadback.data?.id === initialId
        && JSON.stringify(deleteBefore) === JSON.stringify(deleteAfter), { status: deniedDelete.status });
    }
    const membership = saveSnapshot('before-revocation').members.find(row =>
      row.user_id === actors.ordinary.userId && row.role_id === 'user');
    assert.ok(membership);
    report.sameToken = { sha256Before: sha(tokens.ordinary), loginRepeated: false };
    const revoke = await call('objectadmin-revoke-ordinary', 'objectadmin', memberPath(membership.id), 'DELETE');
    const revoked = saveSnapshot('after-revocation');
    check('membership-revoked-independent', revoke.status === 200
      && !revoked.members.some(row => row.id === membership.id));
    const beforeRevokedWrite = saveSnapshot('same-token-before-write');
    const denied = await call('same-token-revoked-write', 'ordinary', casePath(initialId), 'PUT', {
      id: initialId, title: `${marker} forbidden revoked`, test_library_id: libraryId,
    });
    const afterRevokedWrite = saveSnapshot('same-token-after-write');
    report.sameToken.sha256After = sha(tokens.ordinary);
    check('same-token-revocation', denied.status === 403
      && report.sameToken.sha256Before === report.sameToken.sha256After
      && JSON.stringify(beforeRevokedWrite) === JSON.stringify(afterRevokedWrite), { status: denied.status });
    const revokedRead = await readCase('same-token-revoked-read', 'ordinary', initialId);
    check('same-token-revoked-read', [403, 404].includes(revokedRead.status),
      { status: revokedRead.status });
    const revokedCreateBefore = saveSnapshot('same-token-revoked-create-before');
    const revokedCreate = await call('same-token-revoked-create', 'ordinary', casePath(), 'POST', {
      id: plannedCaseIds[4], title: `${marker} forbidden revoked create`, test_library_id: libraryId,
      state: '10',
    });
    const revokedCreateAfter = saveSnapshot('same-token-revoked-create-after');
    check('same-token-revoked-create', revokedCreate.status === 403
      && JSON.stringify(revokedCreateBefore) === JSON.stringify(revokedCreateAfter)
      && report.sameToken.sha256Before === sha(tokens.ordinary), { status: revokedCreate.status });
    report.status = 'HTTP_MATRIX_EXECUTED_PENDING_CLEANUP';
  } catch (error) {
    failure = error;
    report.status = 'FAILED_OR_INCOMPLETE';
    report.failure = { type: error.name, message: String(error.message).slice(0, 400) };
  } finally {
    if (tokens.admin && execute) {
      try {
        const owned = saveSnapshot('cleanup-before');
        const eligibleLibrary = owned.libraries.find(row => row.id === libraryId && row.name === marker);
        if (eligibleLibrary || report.library.createdByThisRun) {
          for (const row of owned.cases) {
            assert.equal(row.test_library_id, libraryId);
            assert.ok(row.title?.startsWith(marker));
            ownedCases.add(row.id);
            const response = await call('cleanup-case', 'admin', casePath(row.id), 'DELETE');
            report.cleanup.push({ kind: 'case', id: row.id, status: response.status });
          }
          for (const row of saveSnapshot('cleanup-after-cases').members) {
            assert.equal(row.library_id, libraryId);
            const response = await call('cleanup-membership', 'admin', memberPath(row.id), 'DELETE');
            report.cleanup.push({ kind: 'membership', id: row.id, status: response.status });
          }
          const associations = saveSnapshot('cleanup-associations');
          for (const [kind, collection, ownerKey, owner] of [
            ['versions', 'versions', 'owner_id', null],
            ['recents', 'recents', 'owner_id', null],
            ['parameters', 'parameters', 'owner_id', libraryId],
            ['guidelines', 'guidelines', 'scope_id', libraryId],
            ['attention', 'attentions', 'owner_id', null],
            ['caseHistory', 'case_histories', 'case_id', null],
          ]) {
            for (const row of associations[kind]) {
              assert.match(row.id, idPattern);
              assert.ok(owner ? row[ownerKey] === owner
                : row[ownerKey] === libraryId || ownedCases.has(row[ownerKey]));
              const readback = await call(`cleanup-${kind}-ownership`, 'admin', `/${collection}/${row.id}`);
              assert.equal(readback.status, 200);
              assert.equal(readback.data?.[ownerKey], row[ownerKey]);
              const response = await call(`cleanup-${kind}`, 'admin', `/${collection}/${row.id}`, 'DELETE');
              report.cleanup.push({ kind, id: row.id, status: response.status });
            }
          }
          if (eligibleLibrary) {
            const response = await call('cleanup-library', 'admin', `/libraries/${libraryId}`, 'DELETE');
            report.cleanup.push({ kind: 'library', id: libraryId, status: response.status });
          }
          const final = saveSnapshot('cleanup-final');
          report.cleanupVerified = ['libraries', 'cases', 'members', 'versions', 'recents',
            'parameters', 'guidelines', 'attention', 'caseHistory']
            .every(key => final[key].length === 0)
            && report.cleanup.every(row => row.status === 200);
          report.preservedAudit = { sentMessages: final.sentMessages.length,
            sendingAuditRows: final.sendingAuditRows, sequenceRows: final.sequence.length,
            activityRows: final.activities.length,
            policy: 'Native sending/audit and sequence evidence retained; no SQL writes or audit erasure.' };
        } else {
          report.cleanupVerified = ['libraries', 'cases', 'members', 'versions', 'recents',
            'parameters', 'guidelines', 'attention', 'caseHistory'].every(key => owned[key].length === 0);
        }
      } catch (error) {
        report.cleanupVerified = false;
        report.cleanupFailure = { type: error.name, message: String(error.message).slice(0, 400) };
      }
    }
    try {
      report.runtimeAfter = runtimeSnapshot();
      report.runtimeUnchanged = JSON.stringify(report.runtimeAfter) === JSON.stringify(report.runtimeBefore);
    } catch { report.runtimeUnchanged = false; }
    report.sourceBytesStable = sources.every(source =>
      sha(fs.readFileSync(path.join(workspace, source.path))) === source.sha256)
      && sha(fs.readFileSync(fileURLToPath(import.meta.url))) === report.sourceSha256
      && sha(fs.readFileSync(path.join(workspace, 'scripts/tests/probe-native-library-role-matrix.test.mjs')))
        === report.testSha256;
    if (execute) report.status = libraryMatrixVerdict(report.checks,
      report.cleanupVerified && report.runtimeUnchanged && report.sourceBytesStable && !failure);
    report.finishedAt = new Date().toISOString();
    privateWrite(destination, 'report.private.json', report);
  }
  return report;
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, strict: true,
    options: { output: { type: 'string' }, execute: { type: 'boolean', default: false } } });
  assert.equal(typeof values.output, 'string', 'Explicit private output is required');
  const report = await probeNativeLibraryRoleMatrix({ output: values.output, execute: values.execute });
  console.log(JSON.stringify({ status: report.status, checks: report.checks.length,
    passed: report.checks.filter(row => row.pass).length, cleanupVerified: report.cleanupVerified ?? null,
    output: values.output, parentClosure: false }));
  return report;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().then(report => {
    if (!['PREFLIGHT_ONLY_NO_BUSINESS_WRITES', 'PASS_SCOPED_LIBRARY_ROLE_HTTP_ONLY'].includes(report.status)) {
      process.exitCode = 1;
    }
  }).catch(error => {
    console.error(`Library role probe refused: ${error.message}`);
    process.exitCode = 1;
  });
}
