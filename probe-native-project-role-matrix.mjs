#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { selectNativeProductOrganization } from './probe-native-product-role-matrix.mjs';
import { assertNativeOrdinaryActor } from './native-actor-authority.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = join(root, '.artifacts');
const api = 'http://127.0.0.1:30250/api/ibizplm__plmweb';
const hash = value => createHash('sha256').update(value).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const fixtures = 'native-actors-run-20261124-r7';
const roles = ['ordinary', 'readonly', 'objectadmin', 'nonmember', 'crossorg'];
const credentialFiles = {
  admin: 'current-business-actors-20261122-r1/credentials.private.json',
  ordinary: `${fixtures}/ordinary.credentials.private.json`,
  readonly: `${fixtures}/readonly.credentials.private.json`,
  nonmember: `${fixtures}/nonmember.credentials.private.json`,
  objectadmin: 'native-product-admin-20261124-r1/objectadmin.credentials.private.json',
  crossorg: 'native-crossorg-20261124-r1/crossorg.credentials.private.json',
};
const sourceFiles = [
  'scripts/probe-native-project-role-matrix.mjs',
  'scripts/tests/probe-native-project-role-matrix.test.mjs',
  'scripts/probe-native-product-role-matrix.mjs',
  'scripts/native-actor-authority.mjs',
  'plm/model/PSSYSSERVICEAPIS/ServiceAPI.json',
  'plm/model/PSSYSSEQUENCES/seq_work_item_id.json',
  ...['project', 'project_member', 'work_item', 'work_item_type', 'work_item_state', 'board']
    .map(name => `plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/${name}.json`),
  ...['archive', 'activate', 'delete', 'recover'].flatMap(action => [
    `plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/work_item/PSDEACTIONS/${action}.json`,
    `plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/work_item/PSDELOGICS/${action}.json`,
  ]),
];

function readPrivate(filename) {
  assert.equal(fs.realpathSync(filename), filename);
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    assert.ok(stat.isFile() && stat.nlink === 1 && stat.uid === process.geteuid() && !(stat.mode & 0o077));
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

function execute(program, args, input) {
  const result = spawnSync(program, args, { input, encoding: 'utf8', timeout: 20000,
    maxBuffer: 6 * 1024 * 1024 });
  assert.ok(result.status === 0 && !result.error && !result.signal, 'Runtime inspection failed');
  return result.stdout;
}

function runtime() {
  return JSON.parse(execute('docker', ['inspect', 'plmservice', 'plmweb', 'ibizlab-uaa-api',
    'ibiz-ebsx-allinone', 'mysql'])).map(row => {
    assert.equal(row.State.Status, 'running');
    return { name: row.Name, id: row.Id, image: row.Image, startedAt: row.State.StartedAt,
      restartCount: row.RestartCount, configurationSha256: hash(encode(row.Config)),
      mountsSha256: hash(encode([...row.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)))) };
  });
}

export function projectBusinessProjection(value) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return Object.fromEntries(Object.entries(value).filter(([key]) => !/password|token|secret/i.test(key)));
}

export function projectMemberBody(projectId, userId, roleId) {
  assert.match(projectId, /^[a-f0-9]{32}$/);
  assert.match(userId, /^nat_[a-f0-9]{12}_(ordinary|readonly|objectadmin)$/);
  assert.ok(['user', 'reader', 'admin'].includes(roleId));
  return { project_id: projectId, user_id: userId, role_id: roleId };
}

export function selectProjectInitialState(states, stateField) {
  assert.ok(Array.isArray(states) && states.length > 0);
  const initialId = String(stateField?.defaultValue ?? '');
  assert.ok(initialId, 'The maintained work item field must declare an initial state');
  const matches = states.filter(state => String(state.id) === initialId);
  assert.equal(matches.length, 1, 'Declared initial state must resolve to one native state');
  assert.equal(matches[0].type, 'pending');
  return matches[0];
}

export const projectLifecycleSteps = Object.freeze([
  Object.freeze({ action: 'archive', field: 'IS_ARCHIVED', value: '1',
    dataset: 'archived', archived: 1, deleted: 0 }),
  Object.freeze({ action: 'activate', field: 'IS_ARCHIVED', value: '0',
    dataset: 'default', archived: 0, deleted: 0 }),
  Object.freeze({ action: 'delete', field: 'IS_DELETED', value: '1',
    dataset: 'deleted', archived: 0, deleted: 1 }),
  Object.freeze({ action: 'recover', field: 'IS_DELETED', value: '0',
    dataset: 'default', archived: 0, deleted: 0 }),
]);

export function assertProjectLifecycleContract(workItem, service, logics, actions) {
  const entity = service.getPSDEServiceAPIs.find(row => row.codeName === 'work_item');
  assert.ok(entity, 'Native work item service declaration is required');
  for (const step of projectLifecycleSteps) {
    const action = workItem.getAllPSDEActions.filter(row => row.codeName === step.action);
    assert.equal(action.length, 1);
    assert.deepEqual(actions[step.action], action[0], 'Standalone action must match the embedded model');
    assert.equal(action[0].actionMode, 'CUSTOM');
    assert.equal(action[0].dataAccessAction, 'UPDATE');
    const published = entity.getPSDEServiceAPIMethods.filter(row => row.codeName === step.action);
    assert.equal(published.length, 1);
    assert.equal(published[0].requestMethod, 'POST');
    assert.equal(published[0].requestPath, `/${step.action}`);
    assert.equal(published[0].needResourceKey, true);
    assert.equal(published[0].dataAccessAction, 'UPDATE');
    const embedded = workItem.getAllPSDELogics.filter(row => row.codeName === step.action);
    assert.equal(embedded.length, 1);
    assert.deepEqual(logics[step.action], embedded[0], 'Standalone logic must match the embedded model');
    const assignments = embedded[0].getPSDELogicNodes.flatMap(node =>
      node.getPSDELogicNodeParams ?? []).filter(param => param.dstFieldName === step.field);
    assert.equal(assignments.length, 1);
    assert.equal(assignments[0].paramAction, 'SETPARAMVALUE');
    assert.equal(assignments[0].srcValueType, 'SRCVALUE');
    assert.equal(assignments[0].srcValue, step.value);
    assert.ok(entity.getPSDEServiceAPIMethods.some(row => row.codeName === `fetch_${step.dataset}`
      && row.requestMethod === 'POST' && row.dataAccessAction === 'READ'));
  }
  return true;
}

export function projectLifecycleRecordSQL(projectId, workItemId, flagsOnly = false) {
  assert.match(projectId, /^[a-f0-9]{32}$/);
  assert.match(workItemId, /^[a-f0-9]{32}$/);
  const literal = value => `CONVERT(0x${Buffer.from(value).toString('hex')} USING utf8mb4)`;
  const selection = flagsOnly
    ? "JSON_OBJECT('id',ID,'project_id',PROJECT_ID,'is_archived',IS_ARCHIVED,'is_deleted',IS_DELETED)"
    : '*';
  return `START TRANSACTION READ ONLY;\nSELECT ${selection} FROM \`plm\`.\`WORK_ITEM\``
    + ` WHERE BINARY ID=${literal(workItemId)} AND BINARY PROJECT_ID=${literal(projectId)};\nCOMMIT;\n`;
}

export function projectLifecycleReadback({ step, rows, detail, projectId, workItemId, title, description }) {
  const matches = value => value?.id === workItemId && value.project_id === projectId
    && value.title === title
    && [0, 1, '0', '1'].includes(value.is_archived)
    && [0, 1, '0', '1'].includes(value.is_deleted)
    && Number(value.is_archived) === step.archived && Number(value.is_deleted) === step.deleted;
  return Array.isArray(rows) && rows.length === 1 && matches(rows[0])
    && matches(detail) && detail.description === description;
}

export const projectMatrixChecks = Object.freeze([
  ...['admin', ...roles].map(key => `normal-login-and-actual-context-${key}-initial`),
  ...['admin', 'ordinary', 'readonly', 'objectadmin'].map(key => `native-project-role-${key}`),
  ...roles.map(key => `private-project-read-${key}`),
  ...['readonly', 'ordinary', 'nonmember', 'crossorg'].map(key => `project-settings-write-denied-${key}`),
  'objectadmin-project-settings-persisted', 'ordinary-work-item-persistence',
  ...roles.map(key => `private-work-item-read-${key}`),
  ...['ordinary', 'objectadmin'].map(key => `work-item-update-persisted-${key}`),
  ...['readonly', 'nonmember', 'crossorg'].flatMap(key => [
    ...['zh-CN', 'en-US'].map(language => `work-item-update-denied-${key}-${language}`),
    `work-item-create-denied-${key}`, `work-item-delete-denied-${key}`,
  ]),
  ...projectLifecycleSteps.flatMap(({ action }) => [
    `work-item-lifecycle-persisted-${action}`,
    `work-item-lifecycle-cross-role-readback-${action}`,
    ...['readonly', 'nonmember', 'crossorg'].flatMap(key =>
      ['zh-CN', 'en-US'].map(language => `work-item-lifecycle-denied-${action}-${key}-${language}`)),
  ]),
  'normal-login-and-actual-context-ordinary-fresh-session', 'fresh-session-work-item-persisted',
  'revoked-same-token-write-denied', 'revoked-same-token-read-denied',
  'normal-login-and-actual-context-ordinary-after-revoke',
  'revoked-fresh-login-write-denied', 'revoked-fresh-login-read-denied',
]);

export function projectMatrixVerdict(checks) {
  return checks.length === projectMatrixChecks.length
    && new Set(checks.map(row => row.label)).size === projectMatrixChecks.length
    && projectMatrixChecks.every(label => checks.some(row => row.label === label && row.pass === true))
    ? 'PASS_BOUNDED_PROJECT_ROLES' : 'FAILED';
}

export function projectEffectSnapshotSQL(projectId, workItemIds) {
  assert.match(projectId, /^[a-f0-9]{32}$/);
  assert.ok(Array.isArray(workItemIds) && workItemIds.length <= 20);
  for (const id of workItemIds) assert.match(id, /^[a-f0-9]{32}$/);
  const literal = value => `CONVERT(0x${Buffer.from(value).toString('hex')} USING utf8mb4)`;
  const parent = literal(projectId);
  const owners = [projectId, ...new Set(workItemIds)].map(literal).join(',');
  const query = (table, where) => `(SELECT COUNT(*) FROM \`plm\`.\`${table}\` WHERE ${where})`;
  const entries = {
    projects: query('PROJECT', `ID=${parent}`),
    members: query('PROJECT_MEMBER', `PROJECT_ID=${parent}`),
    workItems: query('WORK_ITEM', `PROJECT_ID=${parent} OR ID IN (${owners})`),
    versions: query('VERSION', `OWNER_ID IN (${owners})`),
    recents: query('RECENT', `RECENT_PARENT=${parent} OR OWNER_ID IN (${owners})`),
    guidelines: query('GUIDELINE', `SCOPE_ID=${parent}`),
    boards: query('BOARD', `PROJECT_ID=${parent}`),
    boardEntries: query('ENTRY', `PROJECT_ID=${parent}`),
    boardSwimlanes: query('SWIMLANE', `PROJECT_ID=${parent}`),
    parameters: query('PARAMETER', `OWNER_ID IN (${owners})`),
    attention: query('ATTENTION', `OWNER_ID IN (${owners})`),
    relations: query('RELATION', `PRINCIPAL_ID IN (${owners}) OR TARGET_ID IN (${owners})`),
    activityAudit: query('ACTIVITY', `OBJECTID IN (${owners})`),
    messages: `(SELECT COUNT(*) FROM \`a_lab01_3f9ebc219\`.\`INTERNAL_MESSAGE\` WHERE OWNER_ID IN (${owners}))`,
    sequenceRows: query('SEQUENCE_GENERATOR', `NAME='seq_work_item_id' AND GROUP_TAG=${parent}`),
    sequenceValue: `COALESCE((SELECT MAX(CURRENT_VALUE) FROM \`plm\`.\`SEQUENCE_GENERATOR\``
      + ` WHERE NAME='seq_work_item_id' AND GROUP_TAG=${parent}),0)`,
  };
  return 'START TRANSACTION READ ONLY;\nSELECT JSON_OBJECT('
    + Object.entries(entries).map(([key, expression]) => `'${key}',${expression}`).join(',')
    + ');\nCOMMIT;\n';
}

export async function probeNativeProjectRoleMatrix({ output, projectType = 'scrum', recoverReceipt }) {
  assert.ok(['scrum', 'kanban', 'waterfall'].includes(projectType));
  const destination = resolve(output);
  assert.equal(dirname(destination), artifacts);
  assert.match(basename(destination), /^native-project-role-[a-zA-Z0-9-]+$/);
  assert.ok(!fs.existsSync(destination), 'Use an exclusive private output');
  assert.equal(fs.realpathSync(artifacts), artifacts);
  const fixtureBytes = readPrivate(join(artifacts, fixtures, 'report.private.json'));
  const fixture = JSON.parse(fixtureBytes);
  assert.equal(fixture.status, 'CREATED_READ_BACK_AND_MEMBER_ASSIGNED');
  assert.equal(fixture.retainedForMatrix, true);
  const credentials = Object.fromEntries(Object.entries(credentialFiles).map(([key, file]) =>
    [key, JSON.parse(readPrivate(join(artifacts, file)))]));
  const credentialBindings = Object.fromEntries(Object.entries(credentialFiles).map(([key, file]) =>
    [key, hash(readPrivate(join(artifacts, file)))]));
  for (const key of ['ordinary', 'readonly', 'nonmember']) {
    assert.equal(credentialBindings[key], fixture.privateCredentialFiles[key].sha256);
    assert.equal(credentials[key].personId, fixture.actors[key].issuedPersonId);
  }
  for (const [key, directory] of [['objectadmin', 'native-product-admin-20261124-r1'],
    ['crossorg', 'native-crossorg-20261124-r1']]) {
    const extra = JSON.parse(readPrivate(join(artifacts, directory, 'report.private.json')));
    assert.equal(extra.retainedForMatrix, true);
    assert.equal(extra.credentialFile.sha256, credentialBindings[key]);
    assert.equal(extra.issuedPersonId, credentials[key].personId);
    assert.equal(extra.fixtureReportSha256, hash(fixtureBytes));
  }
  const beforeRuntime = runtime();
  const sourceBindings = sourceFiles.map(path => ({ path, sha256: hash(fs.readFileSync(join(root, path))) }));
  const loadModel = filename => JSON.parse(fs.readFileSync(join(root, filename)));
  const workItemBase = 'plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/work_item';
  const lifecycleInputs = kind => Object.fromEntries(projectLifecycleSteps.map(({ action }) =>
    [action, loadModel(`${workItemBase}/${kind}/${action}.json`)]));
  assertProjectLifecycleContract(loadModel(`${workItemBase}.json`),
    loadModel('plm/model/PSSYSSERVICEAPIS/ServiceAPI.json'),
    lifecycleInputs('PSDELOGICS'), lifecycleInputs('PSDEACTIONS'));
  const fixtureFiles = [`${fixtures}/report.private.json`,
    'native-product-admin-20261124-r1/report.private.json', 'native-crossorg-20261124-r1/report.private.json'];
  const fixtureBindings = fixtureFiles.map(path => ({ path, sha256: hash(readPrivate(join(artifacts, path))) }));
  assert.equal(beforeRuntime.find(row => row.name === '/mysql').id, fixture.extraRuntimeBefore.mysql.id);
  let recovery;
  let recoveryBytes;
  if (recoverReceipt) {
    const filename = resolve(recoverReceipt);
    assert.equal(dirname(dirname(filename)), artifacts);
    assert.match(basename(dirname(filename)), /^native-project-role-[a-zA-Z0-9-]+$/);
    assert.equal(basename(filename), 'report.private.json');
    recoveryBytes = readPrivate(filename);
    recovery = JSON.parse(recoveryBytes);
    assert.ok(['native-project-real-role-matrix-v1', 'native-project-real-role-matrix-v2']
      .includes(recovery.contract));
    assert.equal(recovery.fixtureReportSha256, hash(fixtureBytes));
    assert.ok(recovery.requests.some(row => row.label === 'create-own-project'
      && row.method === 'POST' && row.path === '/projects' && row.status === 200));
    projectType = recovery.projectType;
    assert.match(recovery.projectId, /^[a-f0-9]{32}$/);
    assert.match(recovery.marker, /^Native project roles [a-f0-9]{12}$/);
    assert.match(recovery.identifier, /^NPR[A-F0-9]{12}$/);
  }
  const projectId = recovery?.projectId ?? randomBytes(16).toString('hex');
  const marker = recovery?.marker ?? `Native project roles ${randomBytes(6).toString('hex')}`;
  const identifier = recovery?.identifier ?? `NPR${randomBytes(6).toString('hex').toUpperCase()}`;
  const ownedWorkItemIds = new Set();
  for (const request of recovery?.requests ?? []) {
    const match = request.path.match(new RegExp(`^/projects/${projectId}/work_items/([a-f0-9]{32})$`));
    if (match) ownedWorkItemIds.add(match[1]);
  }
  const memberIds = new Set();
  const tokens = {};
  const organizations = {};
  const actorIds = {};
  fs.mkdirSync(destination, { mode: 0o700 });
  const write = (filename, value) => fs.writeFileSync(join(destination, filename), encode(value),
    { flag: 'wx', mode: 0o600 });
  const report = { contract: 'native-project-real-role-matrix-v2', status: 'RUNNING',
    startedAt: new Date().toISOString(), projectId, marker, identifier, projectType,
    fixtureReportSha256: hash(fixtureBytes), sourceSha256: hash(fs.readFileSync(fileURLToPath(import.meta.url))),
    credentialBindings, sourceBindings, fixtureBindings,
    runtimeBefore: beforeRuntime, roles, requests: [], checks: [], cleanup: { status: 'PENDING' },
    identityHeadersInjected: false, normalPasswordLogin: true, directDatabaseWrites: 0,
    dockerLifecycleOperations: 0, imagePulls: 0, browserMatrixExecuted: false,
    ownerOrScopedAdminAccepted: false, fullB01Acceptance: false,
    lifecycleModelContractVerified: true, lifecycleChecks: [] };
  if (recovery) report.recovery = { receiptSha256: hash(recoveryBytes), cleanupOnly: true,
    originalStatus: recovery.status, originalChecksUnmodified: true };
  const check = (label, pass, detail = {}) => {
    report.checks.push({ label, pass, ...detail });
    return pass;
  };
  const headers = key => ({ authorization: `Bearer ${tokens[key]}`,
    'content-type': 'application/json', accept: 'application/json',
    ...(organizations[key] ? { srforgid: organizations[key] } : {}) });
  const call = async (label, key, path, method = 'GET', body, origin = api, language) => {
    if (['POST', 'PUT', 'DELETE'].includes(method) && !/\/fetch_/.test(path)) {
      write(`intent-${report.requests.length}.private.json`,
        { label, key, path, method, projectId, recordedBeforeDispatch: true });
    }
    const response = await fetch(`${origin}${path}`, { method,
      headers: { ...headers(key), ...(language ? { 'Accept-Language': language } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15000), redirect: 'error' });
    const raw = Buffer.from(await response.arrayBuffer());
    assert.ok(raw.length <= 3 * 1024 * 1024);
    let data = null;
    try { data = JSON.parse(raw.toString('utf8')); } catch {}
    report.requests.push({ label, actor: key, path, method, status: response.status,
      bytes: raw.length, sha256: hash(raw), ...(language ? { language } : {}) });
    return { status: response.status, data };
  };
  const login = async (key, phase = 'initial') => {
    const c = credentials[key];
    const response = await fetch(`${api}/v7/login`, { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ loginname: c.username, password: c.password }),
      signal: AbortSignal.timeout(15000), redirect: 'error' });
    assert.equal(response.status, 200, `${key} normal login failed`);
    const data = await response.json();
    assert.ok(typeof data.token === 'string' && data.token.length < 32768);
    tokens[key] = data.token;
    const orgs = await call(`selectable-organizations-${key}`, key, '/uaa/getbydcsystem/ibizplm');
    assert.equal(orgs.status, 200);
    const selection = selectNativeProductOrganization(orgs.data, c.organizationId ?? fixture.bindings.organizationId);
    organizations[key] = selection.orgId;
    const native = await call(`selected-appdata-${key}`, key, '/appdata/ibizplm',
      'GET', undefined, 'http://127.0.0.1:30000');
    assert.equal(native.status, 200);
    assert.equal(native.data?.context?.srforgid, selection.orgId);
    const context = await call(`appdata-${key}`, key, '/appdata');
    assert.equal(context.status, 200);
    assert.equal(context.data?.context?.srforgid, selection.orgId);
    actorIds[key] = context.data.context.srfuserid;
    const self = await call(`native-self-${key}`, key, '/auths/user-info/self',
      'GET', undefined, 'http://127.0.0.1:32666');
    assert.equal(self.status, 200);
    assert.equal(self.data?.id, context.data.context.srfpersonid);
    const authorities = (self.data?.roles ?? []).flatMap(system => system.roles ?? [])
      .map(role => role.authority).sort();
    if (key !== 'admin') {
      assert.equal(actorIds[key], c.userId);
      assert.equal(context.data.context.srfpersonid, c.personId);
      assert.equal(self.data?.id, c.personId);
      report.nativeActorAuthorities ??= {};
      report.nativeActorAuthorities[key] = assertNativeOrdinaryActor(self.data, c.personId);
    } else {
      report.fixtureAdministrator = { nativeSelfVerified: true, authorities,
        personSha256: hash(self.data.id), organizationOwnerClaimed: false,
        restrictedOrganizationAdministratorClaimed: false };
    }
    check(`normal-login-and-actual-context-${key}-${phase}`, true);
  };
  const snapshot = () => JSON.parse(execute('docker', ['exec', '-i',
    beforeRuntime.find(row => row.name === '/mysql').id, 'sh', '-c',
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uroot'
      + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'],
  projectEffectSnapshotSQL(projectId, [...ownedWorkItemIds])).trim());
  const projectPath = `/projects/${projectId}`;
  const memberPath = `${projectPath}/project_members`;
  const workPath = `${projectPath}/work_items`;
  const rows = async (label, path, filter) => {
    const result = await call(label, 'admin', `${path}/fetch_default`, 'POST',
      { page: 0, size: 1000, ...filter });
    assert.equal(result.status, 200, label);
    assert.ok(Array.isArray(result.data) && result.data.length < 1000, label);
    return result.data;
  };
  const physicalKeyCount = path => {
    const tableFor = { work_items: 'WORK_ITEM', projects: 'PROJECT', project_members: 'PROJECT_MEMBER',
      versions: 'VERSION', recents: 'RECENT', guidelines: 'GUIDELINE', boards: 'BOARD' };
    const parts = path.split('/');
    const table = tableFor[parts.at(-2)];
    const id = parts.at(-1);
    assert.ok(table);
    assert.match(id, /^[a-zA-Z0-9_-]{1,128}$/);
    const value = `CONVERT(0x${Buffer.from(id).toString('hex')} USING utf8mb4)`;
    const sql = `START TRANSACTION READ ONLY;\nSELECT COUNT(*) FROM \`plm\`.\`${table}\``
      + ` WHERE BINARY ID=${value};\nCOMMIT;\n`;
    return Number(execute('docker', ['exec', '-i', beforeRuntime.find(row => row.name === '/mysql').id,
      'sh', '-c', 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uroot'
        + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'], sql).trim());
  };
  const removeOwned = async (label, path, validate) => {
    const current = await call(`${label}-ownership`, 'admin', path);
    if ([403, 404].includes(current.status)) {
      assert.equal(physicalKeyCount(path), 0, 'A refusal cannot stand in for physical absence');
      if (current.status === 403) {
        report.nativeAbsenceContractErrors ??= [];
        report.nativeAbsenceContractErrors.push({ path, status: current.status, physicalRows: 0 });
      }
      return;
    }
    assert.equal(current.status, 200);
    validate(current.data);
    const removed = await call(label, 'admin', path, 'DELETE');
    assert.equal(removed.status, 200);
    const absent = await call(`${label}-absence`, 'admin', path);
    assert.ok([403, 404].includes(absent.status));
    assert.equal(physicalKeyCount(path), 0, 'Deletion needs exact independent physical absence');
    if (absent.status === 403) {
      report.nativeAbsenceContractErrors ??= [];
      report.nativeAbsenceContractErrors.push({ path, status: absent.status, physicalRows: 0 });
    }
    report.cleanup.removed ??= [];
    report.cleanup.removed.push({ path, deleteStatus: removed.status, absenceStatus: absent.status });
  };
  try {
    if (recovery) {
      await login('admin');
      report.status = 'RECOVERY_ONLY';
    } else {
    for (const key of ['admin', ...roles]) await login(key);
    report.before = snapshot();
    assert.ok(Object.values(report.before).every(value => value === 0));
    write('ownership-before-write.private.json', {
      contract: 'native-project-owned-lifecycle-intent-v1', projectId, marker, identifier,
      projectType, before: report.before, runtime: beforeRuntime, sourceBindings,
      fixtureReportSha256: hash(fixtureBytes), recordedBeforeBusinessWrites: true,
    });
    const created = await call('create-own-project', 'admin', '/projects', 'POST', {
      id: projectId, name: marker, identifier, description: marker, visibility: 'private',
      type: projectType, state: 'pending', scope_type: 'organization',
      scope_id: organizations.admin,
      members: [
        { user_id: actorIds.admin, role_id: 'admin' },
        ...[['ordinary', 'user'], ['readonly', 'reader'], ['objectadmin', 'admin']]
          .map(([key, role]) => projectMemberBody(projectId, actorIds[key], role)),
      ],
    });
    assert.equal(created.status, 200, 'Project Create must succeed before role probes');
    assert.equal(created.data?.id, projectId);
    const project = await call('project-independent-readback', 'admin', projectPath);
    assert.equal(project.status, 200);
    assert.equal(project.data?.identifier, identifier);
    assert.equal(project.data?.visibility, 'private');
    assert.equal(project.data?.type, projectType);
    const members = (await rows('members-independent-readback', memberPath, {}))
      .filter(row => row.project_id === projectId);
    assert.equal(members.length, 4, 'Actual project role rows required');
    for (const key of ['admin', 'ordinary', 'readonly', 'objectadmin']) {
      const matches = members.filter(row => row.user_id === actorIds[key]);
      assert.equal(matches.length, 1);
      const expected = { admin: 'admin', ordinary: 'user', readonly: 'reader', objectadmin: 'admin' }[key];
      assert.equal(matches[0].role_id, expected);
      memberIds.add(matches[0].id);
      check(`native-project-role-${key}`, true, { role: expected });
    }
    for (const key of roles) {
      const current = await call(`project-read-${key}`, key, projectPath);
      check(`private-project-read-${key}`, ['nonmember', 'crossorg'].includes(key)
        ? current.status === 403 : current.status === 200 && current.data?.id === projectId,
      { status: current.status });
    }
    for (const key of ['readonly', 'ordinary', 'nonmember', 'crossorg']) {
      const before = await call(`settings-baseline-${key}`, 'admin', projectPath);
      const baseline = projectBusinessProjection(before.data);
      const beforeEffects = snapshot();
      const denied = await call(`project-settings-write-${key}`, key, projectPath, 'PUT',
        { id: projectId, description: `${marker} forbidden ${key}` });
      const afterEffects = snapshot();
      const after = await call(`settings-independent-readback-${key}`, 'admin', projectPath);
      check(`project-settings-write-denied-${key}`, denied.status === 403 && after.status === 200
        && JSON.stringify(projectBusinessProjection(after.data)) === JSON.stringify(baseline)
        && JSON.stringify(beforeEffects) === JSON.stringify(afterEffects),
      { status: denied.status, physicalEffectsUnchanged:
        JSON.stringify(beforeEffects) === JSON.stringify(afterEffects) });
    }
    const update = await call('objectadmin-project-settings', 'objectadmin', projectPath, 'PUT',
      { id: projectId, description: `${marker} administrator updated` });
    const updated = await call('objectadmin-settings-readback', 'admin', projectPath);
    check('objectadmin-project-settings-persisted', update.status === 200 && updated.status === 200
      && updated.data?.description === `${marker} administrator updated`, { status: update.status });
    const types = await rows('native-project-work-item-types', '/work_item_types',
      { n_project_type_eq: projectType });
    const allowedTypes = types.filter(row => row.project_type === projectType);
    const type = allowedTypes.find(row => row.id === `${projectType}_task`) ?? allowedTypes[0];
    assert.ok(type?.id, 'A legal native work item type is required');
    const states = await rows('native-work-item-states', '/work_item_states', {});
    const workModelBytes = fs.readFileSync(join(root,
      'plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/work_item.json'));
    const stateField = JSON.parse(workModelBytes).getAllPSDEFields.find(field => field.codeName === 'state');
    const state = selectProjectInitialState(states, stateField);
    report.workItemConfiguration = { typeId: type.id, initialStateId: state.id };
    report.workItemModelSha256 = hash(workModelBytes);
    const workItemId = randomBytes(16).toString('hex');
    ownedWorkItemIds.add(workItemId);
    let content = `${marker} \u4e2d\u6587 \u{1f642} e\u0301 ' " \\\nsecond line`;
    const workCreated = await call('ordinary-create-work-item', 'ordinary', workPath, 'POST',
      { id: workItemId, project_id: projectId, title: marker, description: content,
        work_item_type_id: type.id, state: state.id });
    assert.equal(workCreated.status, 200, 'Ordinary work item Create failed');
    assert.equal(workCreated.data?.id, workItemId);
    const itemPath = `${workPath}/${workItemId}`;
    const item = await call('work-item-independent-readback', 'admin', itemPath);
    assert.equal(item.status, 200);
    check('ordinary-work-item-persistence', item.data?.project_id === projectId
      && item.data?.description === content && item.data?.title === marker);
    for (const key of roles) {
      const current = await call(`work-item-read-${key}`, key, itemPath);
      check(`private-work-item-read-${key}`, ['nonmember', 'crossorg'].includes(key)
        ? current.status === 403 : current.status === 200 && current.data?.description === content,
      { status: current.status });
    }
    for (const key of ['ordinary', 'objectadmin']) {
      content = `${content}\n${key} \u66f4\u65b0`;
      const response = await call(`work-item-update-${key}`, key, itemPath, 'PUT',
        { id: workItemId, project_id: projectId, description: content });
      const current = await call(`work-item-update-independent-${key}`, 'admin', itemPath);
      check(`work-item-update-persisted-${key}`, response.status === 200 && current.status === 200
        && current.data?.description === content && current.data?.project_id === projectId,
      { status: response.status });
    }
    for (const key of ['readonly', 'nonmember', 'crossorg']) {
      const before = snapshot();
      const existing = await call(`item-baseline-${key}`, 'admin', itemPath);
      for (const language of ['zh-CN', 'en-US']) {
        const denied = await call(`item-denied-update-${key}-${language}`, key, itemPath, 'PUT',
          { id: workItemId, project_id: projectId, title: `${marker} forbidden ${key}` }, api, language);
        const readback = await call(`item-denied-readback-${key}-${language}`, 'admin', itemPath);
        check(`work-item-update-denied-${key}-${language}`, denied.status === 403
          && readback.status === 200 && hash(encode(readback.data)) === hash(encode(existing.data)),
        { status: denied.status });
      }
      const suppliedId = randomBytes(16).toString('hex');
      ownedWorkItemIds.add(suppliedId);
      const denied = await call(`item-denied-create-${key}`, key, workPath, 'POST',
        { id: suppliedId, project_id: projectId, title: `${marker} denied ${key}`,
          work_item_type_id: type.id, state: state.id });
      const after = snapshot();
      check(`work-item-create-denied-${key}`, denied.status === 403
        && JSON.stringify(before) === JSON.stringify(after),
      { status: denied.status, physicalEffectsUnchanged: JSON.stringify(before) === JSON.stringify(after) });
      const removal = await call(`work-item-delete-${key}`, key, itemPath, 'DELETE');
      const stillPresent = await call(`work-item-delete-independent-${key}`, 'admin', itemPath);
      check(`work-item-delete-denied-${key}`, removal.status === 403 && stillPresent.status === 200
        && stillPresent.data?.description === content
        && JSON.stringify(before) === JSON.stringify(snapshot()), { status: removal.status });
    }
    const lifecycleRecord = flagsOnly => execute('docker', ['exec', '-i',
      beforeRuntime.find(row => row.name === '/mysql').id, 'sh', '-c',
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uroot'
        + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'],
    projectLifecycleRecordSQL(projectId, workItemId, flagsOnly)).trim();
    for (const step of projectLifecycleSteps) {
      for (const key of ['readonly', 'nonmember', 'crossorg']) {
        for (const language of ['zh-CN', 'en-US']) {
          const beforeRow = lifecycleRecord(false);
          assert.ok(beforeRow, 'The exact owned work item must exist before a refusal');
          const beforeEffects = snapshot();
          const denied = await call(`lifecycle-denied-${step.action}-${key}-${language}`,
            key, `${itemPath}/${step.action}`, 'POST',
            { id: workItemId, project_id: projectId }, api, language);
          const afterRow = lifecycleRecord(false);
          const afterEffects = snapshot();
          const passed = check(`work-item-lifecycle-denied-${step.action}-${key}-${language}`,
            denied.status === 403 && beforeRow === afterRow
              && encode(beforeEffects) === encode(afterEffects),
            { status: denied.status, completeOwnedRowUnchanged: beforeRow === afterRow,
              physicalEffectsUnchanged: encode(beforeEffects) === encode(afterEffects) });
          assert.equal(passed, true, 'Unauthorized native lifecycle operation must have no side effects');
        }
      }
      const response = await call(`ordinary-lifecycle-${step.action}`, 'ordinary',
        `${itemPath}/${step.action}`, 'POST', { id: workItemId, project_id: projectId });
      const physical = JSON.parse(lifecycleRecord(true));
      const persisted = check(`work-item-lifecycle-persisted-${step.action}`,
        response.status === 200 && physical.id === workItemId && physical.project_id === projectId
          && Number(physical.is_archived) === step.archived && Number(physical.is_deleted) === step.deleted,
        { status: response.status, physical });
      assert.equal(persisted, true, 'Native lifecycle action must persist its declared flags');
      const listing = await call(`lifecycle-cross-role-${step.action}`, 'objectadmin',
        `${workPath}/fetch_${step.dataset}`, 'POST',
        { page: 0, size: 100, n_id_eq: workItemId, n_project_id_eq: projectId });
      write(`lifecycle-${step.action}-dataset.private.json`, listing);
      assert.equal(listing.status, 200);
      assert.ok(Array.isArray(listing.data) && listing.data.length < 100);
      const detail = await call(`lifecycle-cross-role-detail-${step.action}`, 'objectadmin', itemPath);
      write(`lifecycle-${step.action}-detail.private.json`, detail);
      const readback = check(`work-item-lifecycle-cross-role-readback-${step.action}`,
        detail.status === 200 && projectLifecycleReadback({
          step, rows: listing.data, detail: detail.data, projectId, workItemId,
          title: marker, description: content,
        }),
        { dataset: step.dataset, status: listing.status, detailStatus: detail.status,
          matches: listing.data.filter(row => row.id === workItemId).length });
      assert.equal(readback, true, 'Independent native dataset must return the exact persisted lifecycle state');
      report.lifecycleChecks.push({ action: step.action, physical,
        nativeDataset: step.dataset, crossRoleReadback: true });
    }
    await login('ordinary', 'fresh-session');
    const fresh = await call('fresh-session-work-item-readback', 'ordinary', itemPath);
    check('fresh-session-work-item-persisted', fresh.status === 200 && fresh.data?.description === content);
    const ordinaryMember = members.find(row => row.user_id === actorIds.ordinary);
    await removeOwned('revoke-own-ordinary-membership', `/project_members/${ordinaryMember.id}`,
      row => { assert.equal(row.project_id, projectId); assert.equal(row.user_id, actorIds.ordinary); });
    memberIds.delete(ordinaryMember.id);
    const revocationBefore = snapshot();
    const oldToken = tokens.ordinary;
    for (const phase of ['same-token', 'fresh-login']) {
      if (phase === 'same-token') assert.equal(tokens.ordinary, oldToken);
      else await login('ordinary', 'after-revoke');
      const denied = await call(`revoked-${phase}-write`, 'ordinary', itemPath, 'PUT',
        { id: workItemId, project_id: projectId, title: `${marker} revoked` });
      const readback = await call(`revoked-${phase}-readback`, 'admin', itemPath);
      check(`revoked-${phase}-write-denied`, denied.status === 403 && readback.status === 200
        && readback.data?.title === marker && JSON.stringify(snapshot()) === JSON.stringify(revocationBefore),
      { status: denied.status });
      const noRead = await call(`revoked-${phase}-read`, 'ordinary', itemPath);
      check(`revoked-${phase}-read-denied`, noRead.status === 403, { status: noRead.status });
    }
    report.roleMatrixStatus = projectMatrixVerdict(report.checks);
    report.status = report.roleMatrixStatus;
    }
  } catch (error) {
    report.status = 'FAILED';
    report.failure = { type: error.name, message: String(error.message).slice(0, 400) };
  } finally {
    if (tokens.admin) {
      try {
        const physical = snapshot();
        if (physical.projects || physical.workItems || physical.members || physical.recents || physical.guidelines) {
          const children = await rows('cleanup-discover-work-items', workPath, { n_project_id_eq: projectId });
          for (const child of children.filter(row => row.project_id === projectId)) {
            assert.ok(child.title?.startsWith(marker));
            ownedWorkItemIds.add(child.id);
          }
          for (const id of ownedWorkItemIds) {
            await removeOwned('cleanup-own-work-item', `${workPath}/${id}`, row => {
              assert.equal(row.project_id, projectId); assert.ok(row.title?.startsWith(marker));
            });
          }
          for (const id of ownedWorkItemIds) {
            for (const row of await rows('cleanup-discover-versions', '/versions', { n_owner_id_eq: id })) {
              if (row.owner_id === id) {
                await removeOwned('cleanup-own-version', `/versions/${row.id}`,
                  current => assert.equal(current.owner_id, id));
              }
            }
          }
          for (const row of await rows('cleanup-discover-guidelines', '/guidelines', { n_scope_id_eq: projectId })) {
            if (row.scope_id === projectId) await removeOwned('cleanup-own-guideline', `/guidelines/${row.id}`,
              current => assert.equal(current.scope_id, projectId));
          }
          for (const row of await rows('cleanup-discover-boards', `${projectPath}/boards`, {})) {
            if (row.project_id === projectId) await removeOwned('cleanup-own-board', `/boards/${row.id}`,
              current => assert.equal(current.project_id, projectId));
          }
          await removeOwned('cleanup-own-project', projectPath, row => {
            assert.equal(row.id, projectId); assert.equal(row.identifier, identifier);
          });
          for (const row of await rows('cleanup-discover-members', '/project_members', { n_project_id_eq: projectId })) {
            if (row.project_id === projectId) await removeOwned('cleanup-own-member', `/project_members/${row.id}`,
              current => assert.equal(current.project_id, projectId));
          }
          for (const row of await rows('cleanup-discover-recents', '/recents', { n_recent_parent_eq: projectId })) {
            if (row.recent_parent === projectId) await removeOwned('cleanup-own-recent', `/recents/${row.id}`,
              current => assert.equal(current.recent_parent, projectId));
          }
        }
        report.cleanup.physical = snapshot();
        report.cleanup.sequenceAuditPreserved = true;
        const mutable = Object.entries(report.cleanup.physical)
          .filter(([key]) => !['sequenceRows', 'sequenceValue', 'activityAudit', 'messages'].includes(key));
        report.cleanup.activityAuditPreserved = true;
        report.cleanup.status = mutable.every(([, value]) => value === 0)
          ? (report.cleanup.physical.messages === 0 ? 'PASS_EXACT_OWNED_ABSENCE' : 'BUSINESS_ROWS_ABSENT_MESSAGES_RETAINED')
          : 'FAILED';
        report.cleanup.physicalAbsenceVerified = report.cleanup.status === 'PASS_EXACT_OWNED_ABSENCE';
        report.cleanup.nativeAbsenceContractAccepted = !report.nativeAbsenceContractErrors?.length;
      } catch (error) {
        report.cleanup.status = 'FAILED';
        report.cleanup.failure = { type: error.name, message: String(error.message).slice(0, 300) };
        try { report.cleanup.physical = snapshot(); }
        catch (inspectionError) { report.cleanup.physicalInspectionFailure = inspectionError.name; }
      }
    }
    report.runtimeAfter = runtime();
    report.runtimeUnchanged = encode(report.runtimeAfter) === encode(beforeRuntime);
    report.sourceBytesStable = sourceBindings.every(row =>
      hash(fs.readFileSync(join(root, row.path))) === row.sha256);
    report.fixtureBytesStable = fixtureBindings.every(row =>
      hash(readPrivate(join(artifacts, row.path))) === row.sha256);
    report.credentialBytesStable = Object.entries(credentialFiles).every(([key, file]) =>
      hash(readPrivate(join(artifacts, file))) === credentialBindings[key]);
    if (!report.runtimeUnchanged || !report.sourceBytesStable || !report.fixtureBytesStable || !report.credentialBytesStable
      || report.cleanup.status !== 'PASS_EXACT_OWNED_ABSENCE') report.status = 'FAILED';
    if (recovery && report.cleanup.status === 'PASS_EXACT_OWNED_ABSENCE' && report.runtimeUnchanged
      && report.sourceBytesStable && report.credentialBytesStable) {
      report.status = 'PASS_EXACT_PRIOR_OWNED_RECOVERY';
    }
    if (report.roleMatrixStatus === 'PASS_BOUNDED_PROJECT_ROLES'
      && report.status !== 'FAILED' && report.cleanup.nativeAbsenceContractAccepted === false) {
      report.status = 'ROLE_MATRIX_PASS_NATIVE_ABSENCE_CONTRACT_OPEN';
    }
    report.ownedWorkItemIds = [...ownedWorkItemIds];
    report.finishedAt = new Date().toISOString();
    write('report.private.json', report);
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' }, 'project-type': { type: 'string' },
      'recover-receipt': { type: 'string' } },
      strict: true, allowPositionals: false });
    const report = await probeNativeProjectRoleMatrix({ output: values.output, projectType: values['project-type'],
      recoverReceipt: values['recover-receipt'] });
    console.log(JSON.stringify({ status: report.status, checks: report.checks.length,
      roleMatrixStatus: report.roleMatrixStatus,
      passed: report.checks.filter(row => row.pass).length, cleanup: report.cleanup.status,
      failure: report.failure, failed: report.checks.filter(row => !row.pass).map(row => row.label),
      runtimeUnchanged: report.runtimeUnchanged }));
    if (report.status === 'ROLE_MATRIX_PASS_NATIVE_ABSENCE_CONTRACT_OPEN') process.exitCode = 2;
    else if (!['PASS_BOUNDED_PROJECT_ROLES', 'PASS_EXACT_PRIOR_OWNED_RECOVERY'].includes(report.status)) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ status: 'REFUSED', type: error.name, rawErrorWithheld: true }));
    process.exitCode = 1;
  }
}
