import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { projectBusinessProjection, projectEffectSnapshotSQL,
  projectMemberBody, selectProjectInitialState, projectMatrixVerdict,
  projectMatrixChecks, projectLifecycleSteps, projectLifecycleRecordSQL,
  projectLifecycleReadback, assertProjectLifecycleContract } from '../probe-native-project-role-matrix.mjs';

test('partial, empty and duplicated role checks cannot become an accepted matrix', () => {
  const checks = projectMatrixChecks.map(label => ({ label, pass: true }));
  assert.equal(checks.length, 79);
  assert.equal(projectMatrixVerdict(checks), 'PASS_BOUNDED_PROJECT_ROLES');
  assert.equal(projectMatrixVerdict([]), 'FAILED');
  assert.equal(projectMatrixVerdict(checks.slice(1)), 'FAILED');
  assert.equal(projectMatrixVerdict(checks.map((row, i) => i === 0 ? checks[1] : row)), 'FAILED');
  assert.equal(projectMatrixVerdict(checks.map(row =>
    row.label === 'revoked-same-token-write-denied' ? { ...row, pass: false } : row)), 'FAILED');
});

test('lifecycle checks require every positive and bilingual role refusal before matrix acceptance', () => {
  const checks = projectMatrixChecks.map(label => ({ label, pass: true }));
  const lifecycle = checks.filter(row => row.label.startsWith('work-item-lifecycle-'));
  assert.equal(lifecycle.length, 32);
  for (const missing of lifecycle) {
    assert.equal(projectMatrixVerdict(checks.filter(row => row !== missing)), 'FAILED');
    assert.equal(projectMatrixVerdict(checks.map(row =>
      row === missing ? { ...row, pass: false } : row)), 'FAILED');
  }
  assert.deepEqual(projectLifecycleSteps.map(step => [step.action, step.archived, step.deleted]),
    [['archive', 1, 0], ['activate', 0, 0], ['delete', 0, 1], ['recover', 0, 0]]);
});

test('lifecycle physical readback binds the exact work item and project without SQL writes', () => {
  const project = 'a'.repeat(32), item = 'b'.repeat(32);
  const sql = projectLifecycleRecordSQL(project, item);
  assert.match(sql, /^START TRANSACTION READ ONLY;\nSELECT \*/);
  assert.match(sql, /WHERE BINARY ID=CONVERT\(0x/);
  assert.match(sql, /AND BINARY PROJECT_ID=CONVERT\(0x/);
  assert.match(projectLifecycleRecordSQL(project, item, true), /'is_archived',IS_ARCHIVED,'is_deleted',IS_DELETED/);
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|ALTER|DROP)\b/i);
  assert.throws(() => projectLifecycleRecordSQL("';DROP", item));
  assert.throws(() => projectLifecycleRecordSQL(project, "x' OR 1=1"));
});

test('lifecycle readback requires a nonempty list plus exact full-detail Unicode and flags', () => {
  const row = { id: 'work', project_id: 'project', title: 'Owned',
    is_archived: 1, is_deleted: 0 };
  const args = { step: projectLifecycleSteps[0], rows: [row],
    detail: { ...row, description: '\u4e2d\u6587 e\u0301 \u{1f642}\n"\\' },
    projectId: 'project', workItemId: 'work', title: 'Owned',
    description: '\u4e2d\u6587 e\u0301 \u{1f642}\n"\\' };
  assert.equal(projectLifecycleReadback(args), true);
  for (const rows of [[], [row, row], [{ ...row, project_id: 'foreign' }],
    [{ ...row, is_archived: null }], [{ ...row, is_deleted: undefined }]]) {
    assert.equal(projectLifecycleReadback({ ...args, rows }), false);
  }
  for (const detail of [{}, row, { ...args.detail, description: 'changed' },
    { ...args.detail, id: 'other' }, { ...args.detail, is_deleted: null }]) {
    assert.equal(projectLifecycleReadback({ ...args, detail }), false);
  }
});

test('lifecycle requests bind authoritative standalone and embedded native action, logic and service models', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const load = filename => JSON.parse(fs.readFileSync(`${root}${filename}`));
  const base = 'plm/model/PSMODULES/ProjMgmt/PSDATAENTITIES/work_item';
  const model = load(`${base}.json`);
  const service = load('plm/model/PSSYSSERVICEAPIS/ServiceAPI.json');
  const logics = Object.fromEntries(projectLifecycleSteps.map(({ action }) =>
    [action, load(`${base}/PSDELOGICS/${action}.json`)]));
  const actions = Object.fromEntries(projectLifecycleSteps.map(({ action }) =>
    [action, load(`${base}/PSDEACTIONS/${action}.json`)]));
  assert.equal(assertProjectLifecycleContract(model, service, logics, actions), true);
  const changed = structuredClone(service);
  changed.getPSDEServiceAPIs.find(row => row.codeName === 'work_item')
    .getPSDEServiceAPIMethods.find(row => row.codeName === 'recover').dataAccessAction = 'NONE';
  assert.throws(() => assertProjectLifecycleContract(model, changed, logics, actions));
  const wrongFlag = structuredClone(logics);
  const assignment = wrongFlag.archive.getPSDELogicNodes.flatMap(node =>
    node.getPSDELogicNodeParams ?? []).find(param => param.dstFieldName === 'IS_ARCHIVED');
  assignment.srcValue = '0';
  assert.throws(() => assertProjectLifecycleContract(model, service, wrongFlag, actions));
});

test('work item initial state comes from a native declaration and exact nonempty lookup', () => {
  const states = [{ id: '10', type: 'pending' }, { id: '40', type: 'completed' }];
  assert.equal(selectProjectInitialState(states, { defaultValue: '10' }).id, '10');
  assert.throws(() => selectProjectInitialState(states, { defaultValue: 'missing' }));
  assert.throws(() => selectProjectInitialState([], { defaultValue: '10' }));
  assert.throws(() => selectProjectInitialState(states, { defaultValue: '40' }));
});

test('project role binding uses native project membership and refuses privilege substitution', () => {
  const id = 'a'.repeat(32);
  assert.deepEqual(projectMemberBody(id, 'nat_123456abcdef_readonly', 'reader'),
    { project_id: id, user_id: 'nat_123456abcdef_readonly', role_id: 'reader' });
  assert.throws(() => projectMemberBody(id, 'nat_123456abcdef_readonly', 'ROLE_SUPERADMIN'));
  assert.throws(() => projectMemberBody(id, 'nat_123456abcdef_crossorg', 'admin'));
  assert.throws(() => projectMemberBody("x';DELETE", 'nat_123456abcdef_ordinary', 'user'));
});

test('rejected project settings compare persisted business fields and never credentials', () => {
  const value = { id: 'own', scope_id: 'org', visibility: 'private', description: 'original',
    token: 'sensitive', password: 'sensitive' };
  const before = projectBusinessProjection(value);
  assert.doesNotMatch(JSON.stringify(before), /sensitive|token|password/);
  for (const field of ['description', 'visibility', 'scope_id', 'update_time',
    'create_man', 'create_time', 'category_id', 'opaque_business_field']) {
    assert.notDeepEqual(projectBusinessProjection({ ...value, [field]: 'changed' }), before);
  }
});

test('physical effects include exact native parents, versions, recents, messages and sequence', () => {
  const sql = projectEffectSnapshotSQL('a'.repeat(32), ['b'.repeat(32)]);
  assert.match(sql, /^START TRANSACTION READ ONLY;/);
  assert.match(sql, /`PROJECT_MEMBER`.*PROJECT_ID/);
  assert.match(sql, /`WORK_ITEM`.*PROJECT_ID/);
  assert.match(sql, /`INTERNAL_MESSAGE`.*OWNER_ID/);
  assert.match(sql, /`SEQUENCE_GENERATOR`.*seq_work_item_id/);
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|ALTER|DROP)\b/i);
  assert.throws(() => projectEffectSnapshotSQL('a'.repeat(32), ["'; DELETE"]));
  assert.throws(() => projectEffectSnapshotSQL('a'.repeat(32), Array(21).fill('b'.repeat(32))));
});
