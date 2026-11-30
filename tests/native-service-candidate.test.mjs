import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync,
  statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { WORKSPACE } from '../harness-modeling-core-audit.mjs';
import {
  prepareNativeServiceCandidate, rewriteCentralMemberSessionBinding, rewriteCentralSchemeFetch,
  validateCentralMemberSourceCoherence, verifyNativeServiceCandidate,
} from '../prepare-native-service-candidate.mjs';

const fixturePath = 'scripts/fixtures/native-service-migration-contract.json';
const contract = JSON.parse(readFileSync(join(WORKSPACE, fixturePath)));
const documents = () => Object.fromEntries(Object.entries(contract.files).map(([key, file]) =>
  [key, JSON.parse(readFileSync(join(WORKSPACE, contract.sourceModelRoot, file.path)))]));
const bindingDocuments = () => ({
  ...documents(),
  ...Object.fromEntries(Object.entries(contract.memberBinding.files).map(([key, file]) =>
    [key, JSON.parse(readFileSync(join(WORKSPACE, contract.sourceModelRoot, file.path)))])),
});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const backendFetch = model => model.service.getPSDEServiceAPIs
  .find(api => api.name === 'PSDEVSLN').getPSDEServiceAPIMethods
  .find(method => method.codeName === 'FetchCurDCSLNUser');
const centerFetch = model => model.service.getPSDEServiceAPIs
  .find(api => api.name === 'PSDEVCENTER').getPSDEServiceAPIMethods
  .find(method => method.codeName === 'FetchDefault');
const handlerFetch = model => model.view.getPSControls[2]
  .getPSControlHandler.getPSHandlerActions[5];
const readPointer = (document, pointer) => pointer.slice(1).split('/')
  .reduce((value, key) => value[key], document);
const originalDocuments = () => ({
  ...documents(),
  view: JSON.parse(revisionBytes(contract.sourceCommit, contract.files.view.path)),
});

function withCandidateWorkspace(run, { originalView = false } = {}) {
  const workspace = mkdtempSync(join(tmpdir(), 'native-service-candidate-'));
  const fixture = join(workspace, fixturePath);
  const output = join(workspace, '.artifacts/native-service-migration/candidate');
  try {
    mkdirSync(dirname(fixture), { recursive: true });
    writeFileSync(fixture, `${JSON.stringify(contract, null, 2)}\n`);
    for (const file of Object.values({ ...contract.files, ...contract.memberBinding.files })) {
      const destination = join(workspace, contract.sourceModelRoot, file.path);
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(join(WORKSPACE, contract.sourceModelRoot, file.path), destination);
    }
    if (originalView) {
      writeFileSync(join(workspace, contract.sourceModelRoot, contract.files.view.path),
        revisionBytes(contract.sourceCommit, contract.files.view.path));
    }
    return run({ workspace, fixture, output });
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

const vendorRepository = join(WORKSPACE, 'vendor-upstream/ibizmodeling-standard');
const resourceRoot = 'modelapi-core/src/main/resources/model/net/ibizsys/modeling';
function revisionBytes(commit, path) {
  return execFileSync('git', ['show', `${commit}:${resourceRoot}/${path}`], {
    cwd: vendorRepository, timeout: 30_000, maxBuffer: 32 * 1024 * 1024,
  });
}

test('canonical member SQL is one exact condition patch over the committed source and actual r4 generation', () => {
  const current = documents();
  assert.equal(contract.sourceCommit, '82cb9cd192b778544762322839be9fe35409bec7');
  assert.equal(contract.sourceRevision, 'central-member-vendor-canonical-sql-v1');
  assert.equal(contract.sourceRevisions.servicePublicationCommit, '87e634326a39a303b253b3ff05659046961e7a9e');
  assert.deepEqual(contract.memberBinding.changes, [], 'Current member sources need validation, not another binding');
  const historical = contract.historicalNegativeControl;
  const old = {};
  for (const [key, file] of Object.entries(historical.files)) {
    const bytes = revisionBytes(historical.sourceCommit, file.path);
    assert.equal(hash(bytes), file.sha256, 'Only the explicit pinned 96e negative control may be used');
    old[key] = JSON.parse(bytes);
  }
  assert.equal(hash(revisionBytes(contract.sourceRevisions.servicePublicationCommit,
    contract.files.service.path)), contract.files.service.sha256);
  const baselineSQLBytes = revisionBytes(contract.sourceRevisions.memberSQLCommit, contract.files.memberSQL.path);
  const baselineSQL = JSON.parse(baselineSQLBytes);
  const delta = contract.sourceRevisions.localChanges[0];
  assert.equal(delta.path, contract.files.memberSQL.path);
  assert.equal(hash(baselineSQLBytes), delta.baseSha256);
  assert.equal(delta.baseSha256, 'c57101c8a8a0566a50eaa0bd580e65d827a1bf10aca49c34b2d6eb99bd26ecd3');
  const change = delta.changes[0];
  assert.equal(change.from, baselineSQL.getPSDEDataQueryCodeConds[0].customCond);
  assert.equal(change.to, current.memberSQL.getPSDEDataQueryCodeConds[0].customCond);
  const sourceSQLBytes = readFileSync(join(WORKSPACE, contract.sourceModelRoot, delta.path));
  assert.equal(baselineSQLBytes.toString().split(JSON.stringify(change.from)).length - 1, 1);
  assert.ok(Buffer.from(baselineSQLBytes.toString().replace(JSON.stringify(change.from), JSON.stringify(change.to)))
    .equals(sourceSQLBytes), 'Only the exact one JSON condition string changes, including all surrounding bytes');
  const restoredCanonicalSQL = structuredClone(current.memberSQL);
  restoredCanonicalSQL.getPSDEDataQueryCodeConds[0].customCond = change.from;
  assert.deepEqual(restoredCanonicalSQL, baselineSQL, 'Every unrelated JSON path and field is unchanged');
  const observation = contract.sourceRevisions.canonicalVendorObservation;
  assert.equal(observation.report.sha256, '6466f856e07cee9bab7495219e701423689e630848f9d29613ff9664bcad044e');
  assert.equal(observation.model.sha256, '44ea2e462cd10609ff575a13a8afa44f37e15e484371509cb4daf9b9f0d12ebe');
  assert.equal(contract.memberBinding.nativeCondition.value, change.to);
  const baseBackend = revisionBytes(contract.sourceCommit, contract.files.backendEntity.path);
  assert.equal(hash(baseBackend), contract.files.backendEntity.sha256);
  assert.deepEqual(JSON.parse(baseBackend), current.backendEntity, 'The committed structured model is read-only');
  const restoredBackend = structuredClone(current.backendEntity);
  delete restoredBackend.getAllPSDEDataQueries[3].getPSDEDQMain.getChildPSDEDQJoins[0]
    .getPSDEDQGroupCondition;
  assert.deepEqual(restoredBackend, old.backendEntity, 'Only the previously committed structured condition differs from 96e');
  assert.equal(hash(revisionBytes(contract.sourceRevisions.memberSQLCommit, contract.files.backendEntity.path)),
    contract.sourceRevisions.committedStructuredChange.baseSha256);
  const restoredService = structuredClone(current.service);
  const center = restoredService.getPSDEServiceAPIs.find(api => api.name === 'PSDEVCENTER');
  center.getPSDEServiceAPIMethods = center.getPSDEServiceAPIMethods
    .filter(method => method.codeName !== 'FetchDefault');
  assert.deepEqual(restoredService, old.service, '87e publication adds only the center FetchDefault method');
  const restoredSQL = structuredClone(current.memberSQL);
  restoredSQL.getPSDEDataQueryCodeConds[0].customCond = old.memberSQL.getPSDEDataQueryCodeConds[0].customCond;
  assert.deepEqual(restoredSQL, old.memberSQL, 'The committed SQL fix changes only the member identity predicate');
  assert.equal(centerFetch(current).requestMethod, 'POST');
  assert.equal(centerFetch(current).dataAccessAction, 'READ');
});

if (process.env.M01_PARSER_RECEIPT) {
  test('explicit private evidence binds canonical condition bytes to the actual r4 vendor output', () => {
    const observation = contract.sourceRevisions.canonicalVendorObservation;
    assert.equal(hash(readFileSync(join(WORKSPACE, observation.report.path))), observation.report.sha256);
    const generatedBytes = readFileSync(join(WORKSPACE, observation.model.path));
    assert.equal(hash(generatedBytes), observation.model.sha256);
    assert.equal(JSON.parse(generatedBytes).getPSDEDataQueryCodeConds[0].customCond,
      contract.sourceRevisions.localChanges[0].changes[0].to);
    const current = JSON.parse(readFileSync(join(WORKSPACE, process.env.M01_PARSER_RECEIPT)));
    assert.equal(current.contract, 'current-central-native-parser-inspection-v2-canonical-sql');
    assert.equal(current.sourceRevision, contract.sourceRevision);
    assert.equal(current.validation.wholeSQLByteMatches, 6);
  });
}

for (const memberBinding of [false, true]) {
  test(`current canonical generation rejects committed uncanonical c571 SQL in ${memberBinding ? 'full' : 'view'} mode`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      const bytes = revisionBytes(contract.sourceRevisions.memberSQLCommit, contract.files.memberSQL.path);
      assert.equal(hash(bytes), contract.sourceRevisions.localChanges[0].baseSha256);
      writeFileSync(join(workspace, contract.sourceModelRoot, contract.files.memberSQL.path), bytes);
      assert.throws(() => prepareNativeServiceCandidate({ workspace, output, memberBinding }),
        /Pinned native source changed/);
      assert.equal(existsSync(output), false);
    });
  });
}

for (const [key, file] of Object.entries(contract.historicalNegativeControl.files)) {
  for (const memberBinding of [false, true]) {
    test(`current generation rejects pinned historical 96e ${key} in ${memberBinding ? 'full' : 'view'} mode`, () => {
      withCandidateWorkspace(({ workspace, output }) => {
        const bytes = revisionBytes(contract.historicalNegativeControl.sourceCommit, file.path);
        assert.equal(hash(bytes), file.sha256);
        writeFileSync(join(workspace, contract.sourceModelRoot, file.path), bytes);
        assert.throws(() => prepareNativeServiceCandidate({ workspace, output, memberBinding }),
          /Pinned native source changed/);
        assert.equal(existsSync(output), false);
      });
    });
  }
}

test('actual current native SELECT branches enforce actor predicates in isolated in-memory SQLite', () => {
  const model = bindingDocuments();
  assert.equal(validateCentralMemberSourceCoherence(model).memberIdentityBindingCount, 1);
  const paths = [
    'SysDesign/PSDevSln', 'SysDesign/PSDevSlnUser', 'DevCenter/PSDevUser',
    'DevCenter/PSDevUserObj', 'DevCenter/PSDevCenter', 'DevCenter/PSDCDeployCenter',
  ].map(value => {
    const [module, entity] = value.split('/');
    return `PSMODULES/${module}/PSDATAENTITIES/${entity}.json`;
  });
  const entities = paths.map(path => JSON.parse(readFileSync(join(WORKSPACE, contract.sourceModelRoot, path))));
  const db = new DatabaseSync(':memory:', { allowExtension: false });
  const tables = entities.map(entity => entity.tableName);
  const grants = [
    ['grant_a_owned', 'a_owned', 'person_member_a', '3', null],
    ['grant_a_other', 'a_other', 'person_other_a', '1', null],
    ['grant_a_expired', 'a_expired', 'person_member_a', '0', '2000-01-01'],
    ['grant_b_owned', 'b_owned', 'person_member_b', '3', null],
  ];
  const schemes = [
    ...['a_empty', 'a_expired', 'a_other', 'a_owned'].map(id => [id, 'center_a', 'person_owner_a']),
    ...['b_empty', 'b_owned'].map(id => [id, 'center_b', 'person_owner_b']),
  ];
  const insert = (table, row) => db.prepare(`INSERT INTO \`${table}\` (`
    + Object.keys(row).map(key => `\`${key}\``).join(',') + ') VALUES ('
    + Object.keys(row).map(() => '?').join(',') + ')').run(...Object.values(row));
  const nativeSelect = (sql, { person, center }) => {
    const conditions = sql.getPSDEDataQueryCodeConds.map(cond => {
      assert.equal(cond.condType, 'CUSTOM');
      return `(${cond.customCond})`;
    });
    const values = [];
    const query = `${sql.queryCode} WHERE ${conditions.join(' AND ')}`.replace(
      /#\{ctx\.(sessioncontext\.srfpersonid|datacontext\.psdevcenterid)\}/g,
      (_, name) => { values.push(name.startsWith('sessioncontext') ? person : center); return '?'; });
    assert.doesNotMatch(query, /#\{|;/, 'Only reviewed placeholders and one native SELECT may execute');
    return db.prepare(query).all(...values).map(row => row.PSDEVSLNID).sort();
  };
  const snapshot = () => tables.map(table => JSON.stringify(db.prepare(`SELECT * FROM \`${table}\``).all())).join('\n');
  try {
    for (const entity of entities) {
      assert.match(entity.tableName, /^T_[A-Z0-9_]+$/);
      const columns = entity.getAllPSDEFields.map(field => {
        assert.match(field.name, /^[A-Z][A-Z0-9_]*$/);
        return `\`${field.name}\` TEXT`;
      });
      db.exec(`CREATE TABLE \`${entity.tableName}\` (${columns.join(',')})`);
    }
    for (const center of ['center_a', 'center_b']) {
      insert('T_SRFPSDEVCENTER', { PSDEVCENTERID: center, PSDEVCENTERNAME: center });
    }
    for (const [person, center, admin] of [
      ['person_member_a', 'center_a', '0'], ['person_other_a', 'center_a', '0'],
      ['person_nonmember_a', 'center_a', '0'], ['person_member_b', 'center_b', '0'],
      ['person_admin_a', 'center_a', '1'], ['person_owner_a', 'center_a', '0'],
      ['person_owner_b', 'center_b', '0'],
    ]) {
      insert('T_SRFPSDEVUSER', { PSDEVUSERID: person, LOGINNAME: `login_${person}`, ADMINMODE: admin });
      insert('T_SRFPSDEVUSEROBJ', { PSDEVUSEROBJID: person, PSDEVCENTERID: center });
    }
    for (const [id, center, owner] of schemes) {
      insert('T_SRFPSDEVSLN', { PSDEVSLNID: id, PSDEVCENTERID: center, ADMINPSDEVUSERID: owner });
    }
    for (const [id, scheme, person, mode, expiry] of grants) {
      insert('T_SRFPSDEVSLNUSER', {
        PSDEVSLNUSERID: id, PSDEVSLNID: scheme, PSDEVUSEROBJID: person,
        ACCMODE: mode, EXPIREDTIME: expiry, ALLSYSFLAG: '1',
      });
    }
    db.exec('PRAGMA query_only=ON');
    const before = snapshot();
    const actors = [
      ['member-a', 'person_member_a', 'center_a', ['a_expired', 'a_owned']],
      ['other-member-a', 'person_other_a', 'center_a', ['a_other']],
      ['nonmember', 'person_nonmember_a', 'center_a', []],
      ['member-b', 'person_member_b', 'center_b', ['b_owned']],
      ['center-admin', 'person_admin_a', 'center_a', []],
      ['owner-a', 'person_owner_a', 'center_a', []],
      ['owner-b', 'person_owner_b', 'center_b', []],
      ['foreign-person', 'person_member_b', 'center_a', []],
      ['foreign-center', 'person_member_a', 'center_b', []],
      ['login-is-not-person', 'login_person_member_a', 'center_a', []],
      ['grant-is-not-person', 'grant_a_owned', 'center_a', []],
      ['anonymous', null, null, []], ['missing-person', null, 'center_a', []],
      ['empty-person', '', 'center_a', []], ['injected-person', "' OR 1=1 --", 'center_a', []],
    ];
    const legacyFile = contract.historicalNegativeControl.files.memberSQL;
    const legacyBytes = revisionBytes(contract.historicalNegativeControl.sourceCommit, legacyFile.path);
    assert.equal(hash(legacyBytes), legacyFile.sha256);
    const legacySQL = JSON.parse(legacyBytes);
    const memberQuery = model.backendEntity.getAllPSDEDataQueries[3].getPSDEDQMain;
    const centerCondition = memberQuery.getPSDEDQGroupCondition.getPSDEDQConditions[0];
    const personCondition = memberQuery.getChildPSDEDQJoins[0].getPSDEDQGroupCondition.getPSDEDQConditions[0];
    assert.equal(centerCondition.getPSVARTypeId, 'DATACONTEXT');
    assert.equal(centerCondition.condValue, 'psdevcenterid');
    assert.equal(personCondition.getPSVARTypeId, 'SESSIONCONTEXT');
    assert.equal(personCondition.condValue, 'SRFPERSONID');
    assert.equal(personCondition.ignoreEmpty, undefined);
    for (const [name, person, center, expectedMember] of actors) {
      const actor = { person, center };
      const expectedAdmin = name === 'center-admin'
        ? ['a_empty', 'a_expired', 'a_other', 'a_owned'] : [];
      const expectedOwner = name === 'owner-a' ? ['a_empty', 'a_expired', 'a_other', 'a_owned']
        : name === 'owner-b' ? ['b_empty', 'b_owned'] : [];
      const member = nativeSelect(model.memberSQL, actor);
      assert.deepEqual(member, expectedMember, `native member SELECT: ${name}`);
      assert.deepEqual(nativeSelect(model.centerAdminSQL, actor), expectedAdmin, `center admin: ${name}`);
      assert.deepEqual(nativeSelect(model.schemeAdminSQL, actor), expectedOwner, `scheme admin: ${name}`);
      const structuredResult = schemes.filter(([id, dc]) => dc === center && person !== null
        && grants.some(([, sln, user]) => sln === id && user === person)).map(([id]) => id).sort();
      assert.deepEqual(member, structuredResult, `structured/native member equivalence: ${name}`);
      const sqls = ['centerAdminSQL', 'schemeAdminSQL', 'memberSQL'].map(key => model[key]);
      const values = [];
      const unionSQL = sqls.map(sql => {
        const conds = sql.getPSDEDataQueryCodeConds.map(cond => `(${cond.customCond})`).join(' AND ');
        return `${sql.queryCode} WHERE ${conds}`.replace(
          /#\{ctx\.(sessioncontext\.srfpersonid|datacontext\.psdevcenterid)\}/g,
          (_, key) => { values.push(key.startsWith('sessioncontext') ? person : center); return '?'; });
      }).join('\nUNION\n');
      assert.doesNotMatch(unionSQL, /#\{|;/);
      assert.deepEqual(db.prepare(unionSQL).all(...values).map(row => row.PSDEVSLNID).sort(),
        [...new Set([...expectedAdmin, ...expectedOwner, ...expectedMember])].sort(), `published union: ${name}`);
      if (['nonmember', 'missing-person', 'empty-person', 'injected-person'].includes(name)) {
        assert.deepEqual(nativeSelect(legacySQL, actor), ['a_expired', 'a_other', 'a_owned'],
          `Explicit 96e any-member negative control reproduces disclosure: ${name}`);
      }
    }
    assert.deepEqual(nativeSelect(model.memberSQL, { person: 'person_member_a', center: 'center_a' }),
      ['a_expired', 'a_owned'], 'Expiry and access-mode enforcement remain visibly unaccepted');
    assert.equal(snapshot(), before, 'All fixture columns remain unchanged by predicate validation');
  } finally { db.close(); }
});

test('only newly generated public models are nginx-readable even with a private umask', () => {
  withCandidateWorkspace(({ workspace, output, fixture }) => {
    const fixtureMode = statSync(fixture).mode;
    const previous = process.umask(0o077);
    try { prepareNativeServiceCandidate({ workspace, output }); }
    finally { process.umask(previous); }
    assert.equal(statSync(join(output, 'model', contract.files.view.path)).mode & 0o777, 0o644);
    assert.equal(statSync(join(output, 'receipt.json')).mode & 0o777, 0o600);
    assert.equal(statSync(fixture).mode, fixtureMode);
  });
});

test('original broken pair migrates only both fetch references and leaves all inputs intact', () => {
  const model = originalDocuments();
  const before = structuredClone(model);
  const result = rewriteCentralSchemeFetch(model);
  assert.equal(result.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id, 'FetchCurDCSLNUser');
  assert.equal(result.getPSControls[2].getPSControlHandler.getPSHandlerActions[5]
    .getPSAppDEMethod.id, 'FetchCurDCSLNUser');
  result.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchDefault';
  result.getPSControls[2].getPSControlHandler.getPSHandlerActions[5]
    .getPSAppDEMethod.id = 'FetchDefault';
  assert.deepEqual(result, before.view);
  assert.deepEqual(model, before);
});

for (const [name, mutate] of [
  ['wrong view', model => { model.view.codeName = 'OtherGridView'; }],
  ['wrong entity', model => { model.view.getPSAppDataEntity.path = 'OtherEntity.json'; }],
  ['wrong control', model => { model.view.getPSControls[2].controlType = 'TREEVIEW'; }],
  ['already changed fetch', model => {
    model.view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchCurDC';
  }],
  ['already migrated primary fetch', model => {
    model.view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchCurDCSLNUser';
  }],
  ['missing primary method reference', model => {
    delete model.view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod;
  }],
  ['non-reference primary method', model => {
    model.view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.modelref = false;
  }],
  ['wrong primary fetch identity', model => {
    model.view.getPSControls[2].getFetchPSControlAction.name = 'load';
  }],
  ['missing handler', model => { delete model.view.getPSControls[2].getPSControlHandler; }],
  ['missing handler actions', model => {
    delete model.view.getPSControls[2].getPSControlHandler.getPSHandlerActions;
  }],
  ['changed handler READ action', model => {
    model.view.getPSControls[2].getPSControlHandler.userDRAction = 'UPDATE';
  }],
  ['already migrated handler fetch', model => {
    handlerFetch(model).getPSAppDEMethod.id = 'FetchCurDCSLNUser';
  }],
  ['unrelated grid metadata', model => { model.view.caption = 'Other caption'; }],
  ['different handler dataset', model => { handlerFetch(model).getPSAppDEMethod.id = 'FetchCurDC'; }],
  ['missing handler method reference', model => { delete handlerFetch(model).getPSAppDEMethod; }],
  ['non-reference handler method', model => { handlerFetch(model).getPSAppDEMethod.modelref = false; }],
  ['wrong handler fetch type', model => { handlerFetch(model).actionType = 'DEACTION'; }],
  ['wrong handler fetch entity', model => {
    handlerFetch(model).getPSAppDataEntity.path = 'OtherEntity.json';
  }],
  ['missing handler fetch', model => {
    model.view.getPSControls[2].getPSControlHandler.getPSHandlerActions.pop();
  }],
  ['duplicate handler fetch', model => {
    model.view.getPSControls[2].getPSControlHandler.getPSHandlerActions
      .push(structuredClone(handlerFetch(model)));
  }],
  ['moved handler fetch', model => {
    model.view.getPSControls[2].getPSControlHandler.getPSHandlerActions.reverse();
  }],
  ['unpublished target', model => { backendFetch(model).codeName = 'OtherFetch'; }],
  ['wrong request verb', model => { backendFetch(model).requestMethod = 'GET'; }],
  ['missing READ action', model => { delete backendFetch(model).dataAccessAction; }],
  ['changed READ action', model => { backendFetch(model).dataAccessAction = 'UPDATE'; }],
  ['unfiltered backend dataset', model => { backendFetch(model).getPSDEDataSet.id = 'Default'; }],
  ['unfiltered app method', model => {
    model.entity.getAllPSAppDEMethods.find(method => method.codeName === 'FetchCurDCSLNUser')
      .requestPath = '/fetchdefault';
  }],
  ['changed published query union', model => {
    model.backendEntity.getAllPSDEDataSets.find(dataset => dataset.codeName === 'CurDCSLNUser')
      .getPSDEDataQueries = [{ id: 'Default' }];
  }],
  ['newly published default', model => {
    model.service.getPSDEServiceAPIs.find(api => api.name === 'PSDEVSLN')
      .getPSDEServiceAPIMethods.push({ codeName: 'FetchDefault' });
  }],
  ['missing current center publication', model => {
    model.service.getPSDEServiceAPIs.find(api => api.name === 'PSDEVCENTER')
      .getPSDEServiceAPIMethods = [];
  }],
  ['changed center publication verb', model => { centerFetch(model).requestMethod = 'GET'; }],
  ['changed center publication READ', model => { centerFetch(model).dataAccessAction = 'UPDATE'; }],
  ['changed center publication dataset', model => { centerFetch(model).getPSDEDataSet.id = 'Other'; }],
]) {
  test(`migration refuses ${name}`, () => {
    const model = originalDocuments();
    mutate(model);
    const before = structuredClone(model);
    assert.throws(() => rewriteCentralSchemeFetch(model), assert.AssertionError);
    assert.deepEqual(model, before, 'Rejected migrations must not partially mutate either reference');
  });
}

test('original-source candidate binds both diffs and hashes without accepting permissions or overwriting evidence', () => {
  withCandidateWorkspace(({ workspace, fixture, output }) => {
    const receipt = prepareNativeServiceCandidate({ workspace, output });
    assert.equal(receipt.contract, 'native-central-published-query-candidate');
    assert.equal(receipt.acceptedForProduction, false);
    assert.equal(receipt.status, 'prepared-not-accepted');
    assert.equal(receipt.schemaVersion, 5);
    assert.deepEqual(receipt.fetchCorrection, { status: 'applied', sourceState: 'original-broken-pair' });
    assert.deepEqual(receipt.permissionAcceptance, {
      status: 'not-accepted', rowIsolationVerified: false, readActionProvesRowIsolation: false,
    });
    assert.match(receipt.semantics, /both bind trusted SESSIONCONTEXT SRFPERSONID/);
    assert.match(receipt.semantics, /READ is not proof of row isolation/);
    assert.ok(receipt.remainingAcceptance.includes(
      'current-user row isolation and cross-center permission negative cases'));
    assert.deepEqual(receipt.fixture, { path: fixturePath, sha256: hash(readFileSync(fixture)) });
    assert.equal(receipt.inputs.length, 7);
    assert.equal(receipt.sourceCommit, contract.sourceCommit);
    assert.deepEqual(receipt.sourceRevisions, contract.sourceRevisions);
    assert.equal(receipt.sourceCoherence.sqlRewritten, false);
    assert.equal(receipt.outputs.length, 1);
    assert.deepEqual(receipt.changes, contract.changes.map(change =>
      ({ path: contract.files.view.path, ...change })));
    assert.equal(receipt.changes.length, 2);
    const original = JSON.parse(readFileSync(join(workspace, contract.sourceModelRoot, contract.files.view.path)));
    const candidate = JSON.parse(readFileSync(join(output, 'model', contract.files.view.path)));
    for (const change of receipt.changes) {
      assert.equal(change.from, readPointer(original, change.location));
      assert.equal(change.to, readPointer(candidate, change.location));
      assert.notEqual(change.from, change.to);
    }
    const restored = structuredClone(candidate);
    restored.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchDefault';
    restored.getPSControls[2].getPSControlHandler.getPSHandlerActions[5]
      .getPSAppDEMethod.id = 'FetchDefault';
    assert.deepEqual(restored, original, 'Receipt must account for every semantic output change');
    for (const input of receipt.inputs) {
      assert.equal(hash(readFileSync(join(workspace, contract.sourceModelRoot, input.path))), input.sha256);
    }
    const target = receipt.outputs[0];
    assert.equal(hash(readFileSync(join(output, 'model', target.path))), target.sha256);
    assert.deepEqual(JSON.parse(readFileSync(join(output, 'receipt.json'))), receipt);
    assert.throws(() => prepareNativeServiceCandidate({ workspace, output }), /must not be overwritten/);
    assert.throws(() => prepareNativeServiceCandidate({ workspace, output: join(workspace, 'plm/model') }),
      /must stay under/);
  }, { originalView: true });
});

test('maintained source is exactly the two-reference repair over the pinned original bytes', () => {
  const oldBytes = revisionBytes(contract.sourceCommit, contract.files.view.path);
  assert.equal(hash(oldBytes), contract.files.view.sha256);
  const before = originalDocuments();
  const maintained = documents();
  const corrected = rewriteCentralSchemeFetch(before);
  assert.deepEqual(maintained.view, corrected, 'Every unrelated field, metadata and ID must be preserved');
  assert.deepEqual(rewriteCentralSchemeFetch(maintained), maintained.view,
    'The maintained pair is already coherent and must remain unchanged');
  const restored = structuredClone(maintained.view);
  for (const change of contract.changes) {
    const keys = change.location.slice(1).split('/');
    const target = keys.slice(0, -1).reduce((value, key) => value[key], restored);
    target[keys.at(-1)] = change.from;
  }
  assert.deepEqual(restored, before.view);
  const maintainedBytes = readFileSync(join(WORKSPACE, contract.sourceModelRoot, contract.files.view.path));
  assert.equal(hash(maintainedBytes), 'c1de5099097206d8395b61819d6c76cfea6cd595b5ce2704bd5f9eca97a699f7');
});

for (const memberBinding of [false, true]) {
  test(`maintained pair copies bytes without an invented overlay diff in ${memberBinding ? 'full' : 'view'} mode`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      const receipt = prepareNativeServiceCandidate({ workspace, output, memberBinding });
      assert.equal(receipt.schemaVersion, 5);
      assert.deepEqual(receipt.fetchCorrection, {
        status: 'already-present', sourceState: 'corrected-maintained-pair',
      });
      assert.deepEqual(receipt.changes, []);
      assert.ok(readFileSync(join(output, 'model', contract.files.view.path)).equals(
        readFileSync(join(workspace, contract.sourceModelRoot, contract.files.view.path))));
      assert.equal(receipt.inputs.find(row => row.path === contract.files.view.path).sha256,
        receipt.outputs.find(row => row.path === contract.files.view.path).sha256);
      const verified = verifyNativeServiceCandidate({ workspace, receiptPath: join(output, 'receipt.json') });
      assert.deepEqual(verified.fetchCorrection, receipt.fetchCorrection);
      assert.deepEqual(verified.sourceCompatibility, { legacyViewSourceAdvanced: false });
    });
  });

  test(`original pair remains a supported source in ${memberBinding ? 'full' : 'view'} mode`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      const receipt = prepareNativeServiceCandidate({ workspace, output, memberBinding });
      assert.deepEqual(receipt.fetchCorrection, { status: 'applied', sourceState: 'original-broken-pair' });
      assert.deepEqual(receipt.changes, contract.changes.map(change => ({ path: contract.files.view.path, ...change })));
      assert.equal(verifyNativeServiceCandidate({ workspace, receiptPath: join(output, 'receipt.json') })
        .receiptSchemaVersion, 5);
    }, { originalView: true });
  });

  for (const [name, mutate] of [
    ['primary-only repair', view => { handlerFetch({ view }).getPSAppDEMethod.id = 'FetchDefault'; }],
    ['handler-only repair', view => {
      view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchDefault';
    }],
    ['unrelated metadata', view => { view.caption = 'Other caption'; }],
    ['unrelated target pair', view => {
      view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchCurDC';
      handlerFetch({ view }).getPSAppDEMethod.id = 'FetchCurDC';
    }],
  ]) {
    test(`preparation rejects ${name} in ${memberBinding ? 'full' : 'view'} mode before writing`, () => {
      withCandidateWorkspace(({ workspace, output }) => {
        const path = join(workspace, contract.sourceModelRoot, contract.files.view.path);
        const view = JSON.parse(readFileSync(path));
        mutate(view);
        writeFileSync(path, `${JSON.stringify(view, null, 2)}\n`);
        assert.throws(() => prepareNativeServiceCandidate({ workspace, output, memberBinding }),
          /Pinned native source changed/);
        assert.equal(existsSync(output), false);
      });
    });
  }

  test(`actual version 4 ${memberBinding ? 'full' : 'view'} receipt verifies unchanged before and after the exact maintained repair`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      const cli = join(workspace, 'scripts/prepare-native-service-candidate.mjs');
      writeFileSync(cli, execFileSync('git', ['show',
        '29022e350b74171c560e09f6ce29ce26679b2eec:prepare-native-service-candidate.mjs'], {
        cwd: join(WORKSPACE, 'scripts'), timeout: 30_000,
      }));
      execFileSync(process.execPath, [cli, ...(memberBinding ? ['--member-binding'] : []), '--output', output],
        { cwd: workspace, encoding: 'utf8', timeout: 30_000, stdio: 'pipe' });
      const path = join(output, 'receipt.json');
      const receiptBytes = readFileSync(path);
      assert.equal(JSON.parse(receiptBytes).schemaVersion, 4);
      assert.deepEqual(verifyNativeServiceCandidate({ workspace, receiptPath: path }).sourceCompatibility,
        { legacyViewSourceAdvanced: false });
      copyFileSync(join(WORKSPACE, contract.sourceModelRoot, contract.files.view.path),
        join(workspace, contract.sourceModelRoot, contract.files.view.path));
      const snapshot = fileSnapshots(output, candidatePaths(output));
      const verified = verifyNativeServiceCandidate({ workspace, receiptPath: path });
      assert.equal(verified.receiptSchemaVersion, 4);
      assert.deepEqual(verified.sourceCompatibility, { legacyViewSourceAdvanced: true });
      assert.equal(verified.acceptedForProduction, false);
      assert.ok(readFileSync(path).equals(receiptBytes), 'Historical receipts must never be rewritten');
      assert.deepEqual(fileSnapshots(output, candidatePaths(output)), snapshot);
    }, { originalView: true });
  });
}

test('version 5 never reclassifies a stale original-source receipt after maintained source repair', () => {
  withCandidateWorkspace(({ workspace, output }) => {
    prepareNativeServiceCandidate({ workspace, output });
    copyFileSync(join(WORKSPACE, contract.sourceModelRoot, contract.files.view.path),
      join(workspace, contract.sourceModelRoot, contract.files.view.path));
    assert.throws(() => verifyNativeServiceCandidate({ workspace, receiptPath: join(output, 'receipt.json') }),
      /Receipt must match/);
  }, { originalView: true });
});

for (const [name, mutate] of [
  ['old authorized contract', fixture => { fixture.contract = 'native-central-authorized-scheme-fetch'; }],
  ['obsolete single-reference declaration', fixture => { fixture.change = fixture.changes[0]; }],
  ['missing change list', fixture => { delete fixture.changes; }],
  ['only one declared reference', fixture => { fixture.changes.pop(); }],
  ['duplicate diff pointer', fixture => { fixture.changes[1] = structuredClone(fixture.changes[0]); }],
  ['wrong primary diff pointer', fixture => { fixture.changes[0].location = '/other/id'; }],
  ['wrong handler diff pointer', fixture => { fixture.changes[1].location = '/other/id'; }],
  ['wrong primary original value', fixture => { fixture.changes[0].from = 'FetchCurDC'; }],
  ['wrong handler original value', fixture => { fixture.changes[1].from = 'FetchCurDC'; }],
  ['wrong primary target value', fixture => { fixture.changes[0].to = 'FetchDefault'; }],
  ['wrong handler target value', fixture => { fixture.changes[1].to = 'FetchDefault'; }],
  ['wrong request method', fixture => { fixture.request.method = 'GET'; }],
  ['wrong request path', fixture => { fixture.request.path = '/api/other/fetchdefault'; }],
  ['wrong backend request path', fixture => { fixture.request.backendPath = '/serviceapi/psdevslns/fetchdefault'; }],
  ['wrong request READ action', fixture => { fixture.request.dataAccessAction = 'UPDATE'; }],
  ['wrong request dataset', fixture => { fixture.request.dataset = 'Default'; }],
  ['claimed permission acceptance', fixture => { fixture.permissionAcceptance.status = 'accepted'; }],
  ['claimed row isolation', fixture => { fixture.permissionAcceptance.rowIsolationVerified = true; }],
  ['READ claimed as row-isolation proof', fixture => {
    fixture.permissionAcceptance.readActionProvesRowIsolation = true;
  }],
  ['claimed current-user-only semantics', fixture => {
    fixture.semantics = 'The scheme grid only lists schemes accessible to the current user.';
  }],
  ['missing pinned source', fixture => { delete fixture.files.backendEntity; }],
  ['wrong pinned view path', fixture => { fixture.files.view.path = 'OtherGridView.json'; }],
  ['changed source root', fixture => { fixture.sourceModelRoot = '../outside'; }],
  ['changed source commit', fixture => { fixture.sourceCommit = 'other'; }],
  ['changed canonical source revision', fixture => { fixture.sourceRevision = 'uncanonical-r4'; }],
  ['changed canonical provenance', fixture => {
    fixture.sourceRevisions.canonicalVendorObservation.model.sha256 = '0'.repeat(64);
  }],
  ['concealed local source patch', fixture => { fixture.sourceRevisions.localChanges = []; }],
  ['concealed publication revision', fixture => { fixture.sourceRevisions.servicePublicationCommit = 'other'; }],
  ['historical input reclassified as current', fixture => {
    fixture.historicalNegativeControl.use = 'Accepted current input';
  }],
  ['forged original source hash', fixture => { fixture.files.backendEntity.sha256 = '0'.repeat(64); }],
]) {
  test(`prepare fails before writing for ${name}`, () => {
    withCandidateWorkspace(({ workspace, fixture, output }) => {
      const changed = structuredClone(contract);
      mutate(changed);
      writeFileSync(fixture, `${JSON.stringify(changed, null, 2)}\n`);
      assert.throws(() => prepareNativeServiceCandidate({ workspace, output }), assert.AssertionError);
      assert.equal(existsSync(output), false, 'Invalid evidence must not produce a candidate or receipt');
    });
  });
}

for (const [key, file] of Object.entries(contract.files)) {
  test(`prepare fails before writing when pinned ${key} bytes change`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      const source = join(workspace, contract.sourceModelRoot, file.path);
      writeFileSync(source, Buffer.concat([readFileSync(source), Buffer.from('\n')]));
      assert.throws(() => prepareNativeServiceCandidate({ workspace, output }),
        /Pinned native source changed/);
      assert.equal(existsSync(output), false, 'Hash mismatches must leave no candidate or receipt');
    });
  });
}

test('service overlay source declares only the Central candidate view read-only without invoking Docker', () => {
  const source = readFileSync(join(WORKSPACE,
    'plm/deploy/compose/docker-compose-modeling-native-service-candidate.yml'), 'utf8');
  const target = `/app/model/${contract.files.view.path}`;
  assert.deepEqual(source.split('\n').filter(line => line && !line.startsWith('#')), [
    'services:', '  modelingweb-candidate-central:', '    volumes:',
    '      - ${NATIVE_SERVICE_CANDIDATE_ROOT:?Generate a native service candidate first}'
      + `/model/${contract.files.view.path}:${target}:ro`,
  ], 'This checks the source overlay only, not merged Compose or a running mount');
});

const memberJoin = model => model.backendEntity.getAllPSDEDataQueries[3]
  .getPSDEDQMain.getChildPSDEDQJoins[0];
const memberSQLCond = model => model.memberSQL.getPSDEDataQueryCodeConds[0];
const bindingSourceFiles = { ...contract.files, ...contract.memberBinding.files };
const receiptPath = output => join(output, 'receipt.json');
const readCandidate = (output, path) => JSON.parse(readFileSync(join(output, 'model', path)));

function fileSnapshots(workspace, paths) {
  return paths.map(path => {
    const absolute = join(workspace, path);
    const stat = statSync(absolute);
    return { path, sha256: hash(readFileSync(absolute)), size: stat.size,
      mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, ino: stat.ino };
  });
}

function candidatePaths(output) {
  const result = ['receipt.json'];
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else result.push(path.slice(output.length + 1));
    }
  }
  walk(join(output, 'model'));
  return result;
}

test('current member candidate preserves the already coherent maintained grid and query sources', () => {
  const model = bindingDocuments();
  const before = structuredClone(model);
  const candidate = rewriteCentralMemberSessionBinding(model);
  assert.deepEqual(model, before, 'All original model objects must remain read-only');
  assert.deepEqual(memberJoin(candidate).getPSDEDQGroupCondition, contract.memberBinding.structuredCondition.value);
  assert.equal(memberSQLCond(candidate).customCond, contract.memberBinding.nativeCondition.value);
  assert.match(memberSQLCond(candidate).customCond, /#\{ctx\.sessioncontext\.srfpersonid\}/);
  assert.doesNotMatch(memberSQLCond(candidate).customCond, /datacontext\.srfpersonid/);
  assert.deepEqual(candidate.backendEntity.getAllPSDEDataQueries.slice(0, 3),
    before.backendEntity.getAllPSDEDataQueries.slice(0, 3), 'Center/admin queries must remain unchanged');
  assert.deepEqual(candidate.backendEntity.getAllPSDEDataSets, before.backendEntity.getAllPSDEDataSets);
  assert.equal(backendFetch(model).dataAccessAction, 'READ');
  assert.equal(candidate.view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id,
    'FetchCurDCSLNUser');
  assert.equal(handlerFetch(candidate).getPSAppDEMethod.id, 'FetchCurDCSLNUser');
  assert.deepEqual(candidate.backendEntity, before.backendEntity);
  assert.deepEqual(candidate.memberSQL, before.memberSQL);
  assert.deepEqual(centerFetch(model), centerFetch(before), 'The current center publication survives');
  assert.deepEqual(candidate, {
    view: before.view, backendEntity: before.backendEntity, memberSQL: before.memberSQL,
  }, 'The corrected maintained input needs no model changes');
});

for (const [name, mutate] of [
  ['duplicated member conditions', model => {
    memberJoin(model).getPSDEDQGroupCondition.getPSDEDQConditions
      .push(structuredClone(contract.memberBinding.structuredCondition.value.getPSDEDQConditions[0]));
  }],
  ['missing current member conditions', model => { delete memberJoin(model).getPSDEDQGroupCondition; }],
  ['optional member identity', model => {
    memberJoin(model).getPSDEDQGroupCondition.getPSDEDQConditions[0].ignoreEmpty = true;
  }],
  ['request-controlled structured identity', model => {
    memberJoin(model).getPSDEDQGroupCondition.getPSDEDQConditions[0].getPSVARTypeId = 'DATACONTEXT';
  }],
  ['different structured identity field', model => {
    memberJoin(model).getPSDEDQGroupCondition.getPSDEDQConditions[0].fieldName = 'LOGINNAME';
  }],
  ['different structured session value', model => {
    memberJoin(model).getPSDEDQGroupCondition.getPSDEDQConditions[0].condValue = 'SRFUSERID';
  }],
  ['weakened member group', model => { memberJoin(model).getPSDEDQGroupCondition.condOp = 'OR'; }],
  ['null member conditions', model => { memberJoin(model).getPSDEDQGroupCondition = null; }],
  ['empty member conditions', model => { memberJoin(model).getPSDEDQGroupCondition = {}; }],
  ['changed member join', model => { memberJoin(model).joinType = 'N1'; }],
  ['changed center scope', model => {
    model.backendEntity.getAllPSDEDataQueries[3].getPSDEDQMain
      .getPSDEDQGroupCondition.getPSDEDQConditions[0].condValue = 'other-center';
  }],
  ['changed center admin conditions', model => {
    model.backendEntity.getAllPSDEDataQueries[1].getPSDEDQMain.getChildPSDEDQJoins[0]
      .getChildPSDEDQJoins[0].getChildPSDEDQJoins[0]
      .getPSDEDQGroupCondition.getPSDEDQConditions[1].getPSVARTypeId = 'DATACONTEXT';
  }],
  ['changed scheme admin conditions', model => {
    model.backendEntity.getAllPSDEDataQueries[2].getPSDEDQMain
      .getPSDEDQGroupCondition.getPSDEDQConditions[1].condValue = 'other-user';
  }],
  ['missing admin branch', model => {
    model.backendEntity.getAllPSDEDataSets[1].getPSDEDataQueries.shift();
  }],
  ['duplicate structured member query', model => {
    model.backendEntity.getAllPSDEDataQueries.push(structuredClone(model.backendEntity.getAllPSDEDataQueries[3]));
  }],
  ['different actual SQL reference', model => {
    model.backendEntity.getAllPSDEDataQueries[3].getAllPSDEDataQueryCodes[0].path = 'other-sql.json';
  }],
  ['additional SQL reference', model => {
    model.backendEntity.getAllPSDEDataQueries[3].getAllPSDEDataQueryCodes.push({ path: 'other-sql.json' });
  }],
  ['wrong member SQL identity', model => { model.memberSQL.id = 'other-sql.json'; }],
  ['wrong SQL dialect', model => { model.memberSQL.dBType = 'POSTGRESQL'; }],
  ['reformatted original SQL', model => { memberSQLCond(model).customCond += ' '; }],
  ['duplicated member SQL binding', model => {
    memberSQLCond(model).customCond = contract.memberBinding.nativeCondition.value
      .replace(' )', ' AND t41.`PSDEVUSEROBJID` = #{ctx.sessioncontext.srfpersonid} )');
  }],
  ['request-controlled identity binding', model => {
    memberSQLCond(model).customCond = contract.memberBinding.nativeCondition.value
      .replace('sessioncontext.srfpersonid', 'datacontext.srfpersonid');
  }],
  ['SQL center scope removed', model => { model.memberSQL.getPSDEDataQueryCodeConds.pop(); }],
  ['SQL center-admin identity removed', model => {
    model.centerAdminSQL.getPSDEDataQueryCodeConds[0].customCond = '1=1';
  }],
  ['SQL scheme-admin identity removed', model => {
    model.schemeAdminSQL.getPSDEDataQueryCodeConds[0].customCond = '1=1';
  }],
  ['changed backend READ', model => { backendFetch(model).dataAccessAction = 'NONE'; }],
  ['changed handler READ', model => { model.view.getPSControls[2].getPSControlHandler.userDRAction = 'NONE'; }],
  ['inconsistent primary fetch', model => {
    model.view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchCurDC';
  }],
  ['inconsistent handler fetch', model => { handlerFetch(model).getPSAppDEMethod.id = 'FetchCurDC'; }],
]) {
  test(`member-binding rewrite fails closed for ${name}`, () => {
    const model = bindingDocuments();
    mutate(model);
    const before = structuredClone(model);
    assert.throws(() => rewriteCentralMemberSessionBinding(model), assert.AssertionError);
    assert.deepEqual(model, before, 'Rejected inputs must not be partially patched');
  });
}

test('member receipt pins all actual referenced SQL before/after and verifies without touching originals or artifacts', () => {
  withCandidateWorkspace(({ workspace, output }) => {
    const originals = [fixturePath, ...Object.values(bindingSourceFiles)
      .map(file => join(contract.sourceModelRoot, file.path))];
    const originalSnapshot = fileSnapshots(workspace, originals);
    const receipt = prepareNativeServiceCandidate({ workspace, output, memberBinding: true });
    assert.equal(receipt.schemaVersion, 5);
    assert.equal(receipt.sourceRevision, 'central-member-vendor-canonical-sql-v1');
    assert.equal(receipt.contract, contract.memberBinding.contract);
    assert.equal(receipt.status, 'prepared-member-binding-not-accepted');
    assert.equal(receipt.nativeAccepted, false);
    assert.equal(receipt.acceptedForProduction, false);
    assert.equal(receipt.originalsReadOnly, true);
    assert.deepEqual(receipt.permissionAcceptance, contract.permissionAcceptance);
    assert.equal(receipt.inputs.length, 7);
    assert.equal(receipt.outputs.length, 5);
    assert.deepEqual(receipt.changes, []);
    assert.deepEqual(receipt.fetchCorrection, {
      status: 'already-present', sourceState: 'corrected-maintained-pair',
    });
    assert.match(receipt.semantics, /Identity binding is not complete permission parity/);
    assert.match(receipt.trustBoundary, /writable-group/);
    assert.match(receipt.trustBoundary, /not an atomic multi-file snapshot/);
    assert.deepEqual(receipt.sourceRevisions, contract.sourceRevisions);
    assert.deepEqual(receipt.sourceCoherence, {
      status: 'validated-current-source', structuredNativePredicateMatch: true,
      memberIdentityBindingCount: 1, sqlRewritten: false, vendorSQLGeneratorExecuted: false,
    });
    assert.deepEqual(fileSnapshots(workspace, originals), originalSnapshot);
    const backend = readCandidate(output, contract.files.backendEntity.path);
    const originalBackend = JSON.parse(readFileSync(join(workspace, contract.sourceModelRoot,
      contract.files.backendEntity.path)));
    assert.ok(readFileSync(join(output, 'model', contract.files.backendEntity.path)).equals(
      readFileSync(join(workspace, contract.sourceModelRoot, contract.files.backendEntity.path))));
    for (const binding of receipt.sqlBindings) {
      assert.equal(readPointer(originalBackend, binding.reference.location), binding.path);
      assert.equal(readPointer(backend, binding.reference.location), binding.path);
      assert.equal(binding.reference.from, binding.path);
      assert.equal(binding.reference.to, binding.path);
      assert.equal(binding.sourceSha256,
        hash(readFileSync(join(workspace, contract.sourceModelRoot, binding.path))));
      assert.equal(binding.candidateSha256, hash(readFileSync(join(output, 'model', binding.path))));
      assert.equal(binding.changed, false);
      assert.equal(binding.sourceSha256 === binding.candidateSha256, !binding.changed);
      if (!binding.changed) {
        assert.ok(readFileSync(join(output, 'model', binding.path))
          .equals(readFileSync(join(workspace, contract.sourceModelRoot, binding.path))),
        'All current SQL files must be copied byte-for-byte');
      }
    }
    const candidateSnapshot = fileSnapshots(output, candidatePaths(output));
    const verified = verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) });
    assert.equal(verified.status, 'verified-member-binding-candidate-not-accepted');
    assert.equal(verified.nativeAccepted, false);
    assert.equal(verified.acceptedForProduction, false);
    assert.deepEqual(verified.permissionAcceptance, contract.permissionAcceptance);
    assert.deepEqual(fileSnapshots(workspace, originals), originalSnapshot);
    assert.deepEqual(fileSnapshots(output, candidatePaths(output)), candidateSnapshot);
    assert.throws(() => prepareNativeServiceCandidate({ workspace, output, memberBinding: true }),
      /must not be overwritten/);
    assert.deepEqual(fileSnapshots(output, candidatePaths(output)), candidateSnapshot);
  });
});

test('view-only current candidate verifies all seven inputs without claiming a backend overlay', () => {
  withCandidateWorkspace(({ workspace, output }) => {
    const receipt = prepareNativeServiceCandidate({ workspace, output });
    assert.equal(receipt.outputs.length, 1);
    assert.equal(receipt.sqlBindings, undefined);
    assert.equal(receipt.inputs.length, 7);
    assert.equal(receipt.sourceCoherence.sqlRewritten, false);
    const snapshot = fileSnapshots(output, candidatePaths(output));
    const verified = verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) });
    assert.equal(verified.status, 'verified-published-query-candidate-not-accepted');
    assert.equal(verified.permissionAcceptance.rowIsolationVerified, false);
    assert.deepEqual(fileSnapshots(output, candidatePaths(output)), snapshot);
  });
});

for (const [name, mutate] of [
  ['missing member-binding contract', fixture => { delete fixture.memberBinding; }],
  ['authorized contract name', fixture => { fixture.memberBinding.contract = 'authorized-current-user'; }],
  ['missing actual member SQL', fixture => { delete fixture.memberBinding.files.memberSQL; }],
  ['missing admin SQL', fixture => { delete fixture.memberBinding.files.centerAdminSQL; }],
  ['extra SQL source', fixture => { fixture.memberBinding.files.otherSQL = fixture.memberBinding.files.memberSQL; }],
  ['changed SQL path', fixture => { fixture.memberBinding.files.memberSQL.path = '../other.json'; }],
  ['forged SQL hash', fixture => { fixture.memberBinding.files.memberSQL.sha256 = '0'.repeat(64); }],
  ['wrong structured condition path', fixture => { fixture.memberBinding.structuredCondition.location = '/other'; }],
  ['invented original conditions', fixture => { fixture.memberBinding.changes.push({ op: 'add' }); }],
  ['weakened structured operator', fixture => { fixture.memberBinding.structuredCondition.value.condOp = 'OR'; }],
  ['request-controlled structured identity', fixture => {
    fixture.memberBinding.structuredCondition.value.getPSDEDQConditions[0].getPSVARTypeId = 'DATACONTEXT';
  }],
  ['wrong SQL condition path', fixture => { fixture.memberBinding.nativeCondition.location = '/queryCode'; }],
  ['forged current SQL', fixture => { fixture.memberBinding.nativeCondition.value = '1=1'; }],
  ['request-controlled SQL target', fixture => {
    fixture.memberBinding.nativeCondition.value = fixture.memberBinding.nativeCondition.value
      .replace('sessioncontext', 'datacontext');
  }],
  ['claimed member-binding acceptance', fixture => { fixture.memberBinding.acceptance = 'accepted'; }],
  ['claimed member-binding permissions', fixture => { fixture.memberBinding.semantics = 'Current user only'; }],
  ['weakened trust boundary', fixture => { fixture.memberBinding.trustBoundary = 'Safe against every writer'; }],
  ['claimed legacy acceptance', fixture => { fixture.acceptance = 'accepted'; }],
]) {
  test(`member-binding prepare refuses ${name} before any output`, () => {
    withCandidateWorkspace(({ workspace, fixture, output }) => {
      const changed = structuredClone(contract);
      mutate(changed);
      writeFileSync(fixture, `${JSON.stringify(changed, null, 2)}\n`);
      assert.throws(() => prepareNativeServiceCandidate({ workspace, output, memberBinding: true }),
        assert.AssertionError);
      assert.equal(existsSync(output), false);
    });
  });
}

for (const [key, file] of Object.entries(bindingSourceFiles)) {
  test(`member-binding prepare refuses changed ${key} source bytes`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      const source = join(workspace, contract.sourceModelRoot, file.path);
      writeFileSync(source, Buffer.concat([readFileSync(source), Buffer.from('\n')]));
      assert.throws(() => prepareNativeServiceCandidate({ workspace, output, memberBinding: true }),
        /Pinned native source changed/);
      assert.equal(existsSync(output), false);
    });
  });
}

const outputTamperCases = [
  ['member SQL identity binding', 'memberSQL', sql => {
    sql.getPSDEDataQueryCodeConds[0].customCond = 'EXISTS(SELECT 1 FROM `T_SRFPSDEVSLNUSER`)';
  }],
  ['member SQL center scope', 'memberSQL', sql => { sql.getPSDEDataQueryCodeConds.pop(); }],
  ['center-admin SQL', 'centerAdminSQL', sql => { sql.getPSDEDataQueryCodeConds[0].customCond = '1=1'; }],
  ['scheme-admin SQL', 'schemeAdminSQL', sql => { sql.getPSDEDataQueryCodeConds[0].customCond = '1=1'; }],
  ['structured member condition', 'backendEntity', backend => {
    backend.getAllPSDEDataQueries[3].getPSDEDQMain.getChildPSDEDQJoins[0]
      .getPSDEDQGroupCondition.getPSDEDQConditions[0].getPSVARTypeId = 'DATACONTEXT';
  }],
  ['structured member condition removed', 'backendEntity', backend => {
    delete backend.getAllPSDEDataQueries[3].getPSDEDQMain.getChildPSDEDQJoins[0].getPSDEDQGroupCondition;
  }],
  ['structured center scope', 'backendEntity', backend => {
    backend.getAllPSDEDataQueries[3].getPSDEDQMain.getPSDEDQGroupCondition.getPSDEDQConditions[0]
      .condValue = 'other-center';
  }],
  ['structured admin branch', 'backendEntity', backend => {
    backend.getAllPSDEDataQueries[2].getPSDEDQMain.getPSDEDQGroupCondition.getPSDEDQConditions.pop();
  }],
  ['dataset admin union', 'backendEntity', backend => { backend.getAllPSDEDataSets[1].getPSDEDataQueries.shift(); }],
  ['actual SQL reference', 'backendEntity', backend => {
    backend.getAllPSDEDataQueries[3].getAllPSDEDataQueryCodes[0].path = 'other.json';
  }],
  ['primary fetch consistency', 'view', view => {
    view.getPSControls[2].getFetchPSControlAction.getPSAppDEMethod.id = 'FetchDefault';
  }],
  ['handler fetch consistency', 'view', view => {
    view.getPSControls[2].getPSControlHandler.getPSHandlerActions[5].getPSAppDEMethod.id = 'FetchDefault';
  }],
  ['handler READ', 'view', view => { view.getPSControls[2].getPSControlHandler.userDRAction = 'NONE'; }],
];

for (const [name, key, mutate] of outputTamperCases) {
  for (const forgeHashes of [false, true]) {
    test(`verifier refuses altered ${name}${forgeHashes ? ' even with rewritten receipt hashes' : ''}`, () => {
      withCandidateWorkspace(({ workspace, output }) => {
        prepareNativeServiceCandidate({ workspace, output, memberBinding: true });
        const file = bindingSourceFiles[key];
        const candidate = readCandidate(output, file.path);
        mutate(candidate);
        const bytes = Buffer.from(`${JSON.stringify(candidate, null, 2)}\n`);
        writeFileSync(join(output, 'model', file.path), bytes);
        if (forgeHashes) {
          const receipt = JSON.parse(readFileSync(receiptPath(output)));
          receipt.outputs.find(item => item.path === file.path).sha256 = hash(bytes);
          for (const binding of receipt.sqlBindings.filter(item => item.path === file.path)) {
            binding.candidateSha256 = hash(bytes);
          }
          writeFileSync(receiptPath(output), `${JSON.stringify(receipt, null, 2)}\n`);
        }
        const snapshot = fileSnapshots(output, candidatePaths(output));
        assert.throws(() => verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) }),
          forgeHashes ? /Receipt must match/ : /Candidate output changed/);
        assert.deepEqual(fileSnapshots(output, candidatePaths(output)), snapshot,
          'Verification failure must preserve the candidate, never rewrite or remove it');
      });
    });
  }
}

for (const [name, mutate] of [
  ['production acceptance', receipt => { receipt.acceptedForProduction = true; }],
  ['native acceptance', receipt => { receipt.nativeAccepted = true; }],
  ['row isolation acceptance', receipt => { receipt.permissionAcceptance.rowIsolationVerified = true; }],
  ['permission acceptance', receipt => { receipt.permissionAcceptance.status = 'accepted'; }],
  ['source writable claim', receipt => { receipt.originalsReadOnly = false; }],
  ['accepted status', receipt => { receipt.status = 'accepted'; }],
  ['SQL binding source hash', receipt => { receipt.sqlBindings[2].sourceSha256 = '0'.repeat(64); }],
  ['SQL binding candidate hash', receipt => { receipt.sqlBindings[2].candidateSha256 = '0'.repeat(64); }],
  ['SQL binding reference pointer', receipt => { receipt.sqlBindings[2].reference.location = '/other'; }],
  ['SQL binding reference target', receipt => { receipt.sqlBindings[2].reference.to = '../other.json'; }],
  ['admin SQL falsely changed', receipt => { receipt.sqlBindings[0].changed = true; }],
  ['SQL binding omitted', receipt => { receipt.sqlBindings.pop(); }],
  ['source correction state omitted', receipt => { delete receipt.fetchCorrection; }],
  ['invented correction', receipt => { receipt.fetchCorrection.status = 'applied'; }],
  ['invented source state', receipt => { receipt.fetchCorrection.sourceState = 'original-broken-pair'; }],
  ['unsupported receipt version', receipt => { receipt.schemaVersion = 6; }],
  ['incorrect legacy receipt version', receipt => { receipt.schemaVersion = 4; }],
  ['SQL rewrite invented', receipt => {
    receipt.changes.push({ path: contract.files.memberSQL.path, op: 'replace', to: '1=1' });
  }],
  ['vendor generator execution invented', receipt => { receipt.sourceCoherence.vendorSQLGeneratorExecuted = true; }],
  ['SQL source falsely changed', receipt => { receipt.sqlBindings[2].changed = true; }],
  ['local source patch omitted', receipt => { receipt.sourceRevisions.localChanges = []; }],
  ['extra diff', receipt => {
    receipt.changes.push({ path: contract.files.view.path, ...contract.changes[0] });
  }],
  ['undeclared output', receipt => { receipt.outputs.push({ path: '../other', sha256: '0'.repeat(64) }); }],
  ['stale fixture hash', receipt => { receipt.fixture.sha256 = '0'.repeat(64); }],
  ['extra success claim', receipt => { receipt.rowIsolationVerified = true; }],
  ['invalid timestamp', receipt => { receipt.generatedAt = 'not-a-date'; }],
]) {
  test(`verifier refuses forged ${name} without writing`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      prepareNativeServiceCandidate({ workspace, output, memberBinding: true });
      const receipt = JSON.parse(readFileSync(receiptPath(output)));
      mutate(receipt);
      writeFileSync(receiptPath(output), `${JSON.stringify(receipt, null, 2)}\n`);
      const snapshot = fileSnapshots(output, candidatePaths(output));
      assert.throws(() => verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) }),
        assert.AssertionError);
      assert.deepEqual(fileSnapshots(output, candidatePaths(output)), snapshot);
    });
  });
}

for (const [key, file] of Object.entries(bindingSourceFiles)) {
  test(`verifier rejects stale ${key} original rather than accepting old candidate evidence`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      prepareNativeServiceCandidate({ workspace, output, memberBinding: true });
      const source = join(workspace, contract.sourceModelRoot, file.path);
      writeFileSync(source, Buffer.concat([readFileSync(source), Buffer.from('\n')]));
      const snapshot = fileSnapshots(output, candidatePaths(output));
      assert.throws(() => verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) }),
        /Pinned native source changed/);
      assert.deepEqual(fileSnapshots(output, candidatePaths(output)), snapshot);
    });
  });
}

for (const kind of ['file', 'empty directory']) {
  test(`verifier rejects an undeclared ${kind}`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      prepareNativeServiceCandidate({ workspace, output, memberBinding: true });
      if (kind === 'file') writeFileSync(join(output, 'other.json'), '{}');
      else mkdirSync(join(output, 'unexpected'));
      assert.throws(() => verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) }),
        /Exactly the declared|Undeclared empty/);
      assert.equal(existsSync(join(output, kind === 'file' ? 'other.json' : 'unexpected')), true);
    });
  });
}

test('verifier rejects missing member SQL and preserves the failed candidate receipt', () => {
  withCandidateWorkspace(({ workspace, output }) => {
    prepareNativeServiceCandidate({ workspace, output, memberBinding: true });
    rmSync(join(output, 'model', contract.memberBinding.files.memberSQL.path));
    const before = readFileSync(receiptPath(output));
    assert.throws(() => verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) }));
    assert.ok(readFileSync(receiptPath(output)).equals(before));
  });
});

test('generation rejects a symlinked artifact ancestor without writing into the original model', () => {
  withCandidateWorkspace(({ workspace, output }) => {
    const originalRoot = join(workspace, contract.sourceModelRoot);
    const snapshot = fileSnapshots(workspace, Object.values(bindingSourceFiles)
      .map(file => join(contract.sourceModelRoot, file.path)));
    mkdirSync(join(workspace, '.artifacts'));
    symlinkSync(originalRoot, dirname(output), 'dir');
    assert.throws(() => prepareNativeServiceCandidate({ workspace, output, memberBinding: true }),
      /ancestors must be real directories/);
    assert.equal(existsSync(join(originalRoot, 'candidate')), false);
    assert.deepEqual(fileSnapshots(workspace, Object.values(bindingSourceFiles)
      .map(file => join(contract.sourceModelRoot, file.path))), snapshot);
  });
});

test('verifier rejects a symlinked SQL output without touching its original target', () => {
  withCandidateWorkspace(({ workspace, output }) => {
    prepareNativeServiceCandidate({ workspace, output, memberBinding: true });
    const path = contract.memberBinding.files.memberSQL.path;
    const original = join(workspace, contract.sourceModelRoot, path);
    const snapshot = fileSnapshots(workspace, [join(contract.sourceModelRoot, path)]);
    const candidate = join(output, 'model', path);
    rmSync(candidate);
    symlinkSync(original, candidate);
    assert.throws(() => verifyNativeServiceCandidate({ workspace, receiptPath: receiptPath(output) }),
      /must not be symlinks/);
    assert.deepEqual(fileSnapshots(workspace, [join(contract.sourceModelRoot, path)]), snapshot);
  });
});

test('CLI generates and verifies a fresh member-binding candidate without deploying or granting acceptance', () => {
  withCandidateWorkspace(({ workspace, output }) => {
    const cli = join(workspace, 'scripts/prepare-native-service-candidate.mjs');
    copyFileSync(join(WORKSPACE, 'scripts/prepare-native-service-candidate.mjs'), cli);
    const generated = execFileSync(process.execPath, [cli, '--member-binding', '--output', output],
      { cwd: workspace, encoding: 'utf8', timeout: 30_000 });
    assert.match(generated, /Prepared Central service candidate/);
    assert.ok(generated.includes(receiptPath(output)));
    const verified = JSON.parse(execFileSync(process.execPath,
      [cli, '--verify-receipt', receiptPath(output)],
      { cwd: workspace, encoding: 'utf8', timeout: 30_000 }));
    assert.equal(verified.status, 'verified-member-binding-candidate-not-accepted');
    assert.equal(verified.nativeAccepted, false);
    const second = execFileSync(process.execPath, [cli, '--member-binding'],
      { cwd: workspace, encoding: 'utf8', timeout: 30_000 });
    assert.match(second, /member-session-binding-\d{4}-.*[a-f0-9-]{36}/);
    assert.equal(readdirSync(dirname(output)).length, 2, 'Default member-binding generation needs a fresh destination');
  });
});

for (const args of [
  ['--verify-receipt'], ['--output'], ['--member-binding', '--member-binding'],
  ['--unknown'], ['--output', '--member-binding'],
  ['--verify-receipt', 'receipt.json', '--member-binding'],
  ['--verify-receipt', 'receipt.json', '--output', 'other'],
]) {
  test(`CLI fails closed for invalid arguments ${args.join(' ')}`, () => {
    withCandidateWorkspace(({ workspace, output }) => {
      const cli = join(workspace, 'scripts/prepare-native-service-candidate.mjs');
      copyFileSync(join(WORKSPACE, 'scripts/prepare-native-service-candidate.mjs'), cli);
      assert.throws(() => execFileSync(process.execPath, [cli, ...args],
        { cwd: workspace, encoding: 'utf8', timeout: 30_000, stdio: 'pipe' }),
      error => error.status === 1 && /Usage:/.test(error.stderr));
      assert.equal(existsSync(output), false);
      assert.equal(existsSync(join(workspace, '.artifacts')), false);
    });
  });
}
