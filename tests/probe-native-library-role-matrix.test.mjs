import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  libraryEffectSnapshotSQL, libraryMatrixChecks, libraryMatrixVerdict, libraryRoleSourceContract,
  assertOrdinaryLibraryActor, nativeLibraryCaseProjection, redactLibraryRoleResponse,
  selectLibraryOrganization,
} from '../probe-native-library-role-matrix.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const models = Object.fromEntries(['library', 'library_member', 'test_case'].map(name =>
  [name, JSON.parse(fs.readFileSync(path.join(root,
    `plm/model/PSMODULES/TestMgmt/PSDATAENTITIES/${name}.json`)))]));
const service = JSON.parse(fs.readFileSync(path.join(root, 'plm/model/PSSYSSERVICEAPIS/ServiceAPI.json')));

test('real source contract binds native library roles, case sequence and nested routes', () => {
  const contract = libraryRoleSourceContract(models, service);
  assert.deepEqual(contract.libraryRoles, { objectadmin: 'admin', ordinary: 'user', readonly: 'reader' });
  assert.equal(contract.caseParentField, 'test_library_id');
  for (const mutate of [
    value => { value.getPSDEServiceAPIRSs = value.getPSDEServiceAPIRSs
      .filter(row => row.id !== 'DER1N_TEST_CASE_LIBRARY_TEST_LIBRARY_ID'); },
    value => { value.getPSDEServiceAPIs.find(row => row.codeName === 'test_case')
      .getPSDEServiceAPIMethods.find(row => row.name === 'Remove').requestMethod = 'POST'; },
  ]) {
    const changed = structuredClone(service);
    mutate(changed);
    assert.throws(() => libraryRoleSourceContract(models, changed));
  }
  const changed = structuredClone(models);
  changed.library.getAllPSDEUserRoles.find(row => row.roleTag === 'USER_R').getPSDEDataSet.id = 'user';
  assert.throws(() => libraryRoleSourceContract(changed, service));
});

test('native selection retains the real system ID and refuses a forged or duplicate organization', () => {
  const row = { orgid: 'org-own', systemid: 'actual-native-system', dcsystemid: 'ibizplm' };
  assert.deepEqual(selectLibraryOrganization([row], 'org-own'),
    { orgId: 'org-own', systemId: 'actual-native-system' });
  assert.throws(() => selectLibraryOrganization([row], 'other'));
  assert.throws(() => selectLibraryOrganization([row, row], 'org-own'));
  assert.throws(() => selectLibraryOrganization([{ ...row, systemid: '' }], 'org-own'));
});

test('snapshot is read-only, exact-owner bounded and includes generated associations and retained audit', () => {
  const query = libraryEffectSnapshotSQL('a'.repeat(32), ['b'.repeat(32), 'c'.repeat(32)]);
  assert.match(query, /^START TRANSACTION READ ONLY;/);
  for (const table of ['LIBRARY', 'LIBRARY_MEMBER', 'TEST_CASE', 'VERSION', 'RECENT',
    'PARAMETER', 'GUIDELINE', 'ATTENTION', 'CASE_HISTORY', 'SEQUENCE_GENERATOR',
    'ACTIVITY', 'INTERNAL_MESSAGE', 'T_DATAAUDIT']) assert.ok(query.includes(`\`${table}\``));
  assert.match(query, /GROUP_TAG=CONVERT/);
  assert.match(query, /OBJECTID IN/);
  assert.doesNotMatch(query, /\b(?:INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP)\s/i);
  assert.throws(() => libraryEffectSnapshotSQL("bad';DELETE", ['b'.repeat(32)]));
  assert.throws(() => libraryEffectSnapshotSQL('a'.repeat(32), []));
  assert.throws(() => libraryEffectSnapshotSQL('a'.repeat(32), Array(13).fill('b'.repeat(32))));
});

test('independent projection preserves Unicode, nested steps, state and parent without private fields', () => {
  const unicode = '中文 \u{1f642} e\u0301 "quotes" \\path\nnext';
  const value = {
    id: 'own-case', title: unicode, test_library_id: 'own-library', state: '10',
    steps: [{ description: unicode, expected_value: null }], token: 'private', password: 'private',
  };
  const projected = nativeLibraryCaseProjection(value);
  assert.equal(projected.title, unicode);
  assert.deepEqual(projected.steps, value.steps);
  assert.equal(projected.test_library_id, value.test_library_id);
  assert.doesNotMatch(JSON.stringify(projected), /private|token|password/);
  assert.notDeepEqual(nativeLibraryCaseProjection({ ...value, test_library_id: 'foreign' }), projected);
});

test('native self roles cannot be replaced by declared fixture names and responses redact token fields', () => {
  const self = { id: 'ordinary-own', super_user: null, api_user: null,
    roles: [{ system_id: 'uaa', roles: [{ authority: 'ROLE_USERS' }] }],
    token: 'private', nested: { access_token: 'private', password: 'private', text: '中文🙂' } };
  assert.doesNotThrow(() => assertOrdinaryLibraryActor(self, 'ordinary-own'));
  assert.throws(() => assertOrdinaryLibraryActor({ ...self, super_user: true }, 'ordinary-own'));
  assert.throws(() => assertOrdinaryLibraryActor({ ...self, super_user: 1 }, 'ordinary-own'));
  assert.throws(() => assertOrdinaryLibraryActor({ ...self, api_user: '1' }, 'ordinary-own'));
  assert.throws(() => assertOrdinaryLibraryActor({ ...self, roles: [] }, 'ordinary-own'));
  const redacted = redactLibraryRoleResponse(self);
  assert.equal(redacted.nested.text, '中文🙂');
  assert.doesNotMatch(JSON.stringify(redacted), /private|access_token|password|"token"/);
});

test('verdict refuses empty, incomplete, duplicate or cleanup-free HTTP matrices', () => {
  assert.equal(libraryMatrixVerdict([], true), 'FAILED_OR_INCOMPLETE');
  assert.equal(libraryMatrixVerdict([{ label: 'ordinary-create-case', pass: true }], true),
    'FAILED_OR_INCOMPLETE');
  assert.equal(libraryMatrixVerdict(Array(30).fill({ label: 'ordinary-create-case', pass: true }), true),
    'FAILED_OR_INCOMPLETE');
  const complete = libraryMatrixChecks.map(label => ({ label, pass: true }));
  assert.equal(libraryMatrixVerdict(complete, true), 'PASS_SCOPED_LIBRARY_ROLE_HTTP_ONLY');
  assert.equal(libraryMatrixVerdict(complete, false), 'FAILED_OR_INCOMPLETE');
  assert.equal(libraryMatrixVerdict(complete.map((row, index) =>
    index ? row : { ...row, pass: false }), true), 'FAILED_OR_INCOMPLETE');
});

test('probe has an explicit execution gate and never writes SQL or restarts a shared service', () => {
  const source = fs.readFileSync(path.join(root, 'scripts/probe-native-library-role-matrix.mjs'), 'utf8');
  assert.match(source, /Business writes require explicit --execute/);
  assert.match(source, /Historical output cannot be overwritten/);
  assert.match(source, /No SQL writes or audit erasure/i);
  assert.doesNotMatch(source, /docker\(\[\s*['"](?:restart|start|run|create|pull|compose|rm|stop)['"]/);
  assert.doesNotMatch(source, /(?:INSERT INTO|DELETE FROM|UPDATE `|TRUNCATE TABLE)/);
});
