import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';

let DatabaseSync;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch (error) {
  if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error;
}
const sqlOptions = { skip: !DatabaseSync && 'SQL execution requires node:sqlite; run on Node 24' };

const queryPath = new URL('../../vendor-upstream/ibizmodeling-standard/' +
  'modelapi-core/src/main/resources/model/net/ibizsys/modeling/' +
  'PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln/' +
  'PSDEDATAQUERIES/CurDCSLNUser/PSDEDQCODES/MYSQL5.json', import.meta.url);
const queryBytes = fs.readFileSync(queryPath, 'utf8');
const query = JSON.parse(queryBytes);
const binding = '  AND  ( t41.`PSDEVUSEROBJID` = #{ctx.sessioncontext.srfpersonid} )';
const originalSha256 = 'd3bd98b9670bab408a9f4f60e41b052574b9bc40a9a99b85bad7ed1935e81844';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE T_SRFPSDEVSLN (PSDEVSLNID TEXT PRIMARY KEY, PSDEVCENTERID TEXT);
    CREATE TABLE T_SRFPSDEVSLNUSER (PSDEVSLNID TEXT, PSDEVUSEROBJID TEXT);
    INSERT INTO T_SRFPSDEVSLN VALUES
      ('own', 'center-a'), ('other-user', 'center-a'),
      ('foreign', 'center-b'), ('unassigned', 'center-a');
    INSERT INTO T_SRFPSDEVSLNUSER VALUES
      ('own', 'member-a'), ('own', 'member-a'),
      ('other-user', 'member-b'), ('foreign', 'member-a');
  `);
  db.exec('PRAGMA query_only = ON');
  return db;
}

// Execute the maintained predicates verbatim; only framework placeholders become bound values.
function select(db, person, center, conditions = query.getPSDEDataQueryCodeConds) {
  const values = [];
  const predicates = conditions.map(row => {
    assert.equal(row.condType, 'CUSTOM');
    return `(${row.customCond.replace(/#\{([^}]+)\}/g, (_match, name) => {
      assert.ok(['ctx.sessioncontext.srfpersonid', 'ctx.datacontext.psdevcenterid'].includes(name));
      values.push(name === 'ctx.sessioncontext.srfpersonid' ? person : center);
      return '?';
    })})`;
  });
  return db.prepare(`SELECT t1.PSDEVSLNID FROM T_SRFPSDEVSLN t1
    WHERE ${predicates.join(' AND ')} ORDER BY t1.PSDEVSLNID`).all(...values)
    .map(row => row.PSDEVSLNID);
}

test('the only model change binds current membership to the native session person', () => {
  assert.equal(queryBytes.split(binding).length, 2);
  assert.ok(queryBytes.endsWith('}\n'));
  const restored = queryBytes.replace(binding, '').slice(0, -1);
  assert.equal(createHash('sha256').update(restored).digest('hex'), originalSha256);
  assert.equal(query.getPSDEDataQueryCodeConds.length, 2);
  assert.equal(query.getPSDEDataQueryCodeConds[1].customCond,
    '( t1.`PSDEVCENTERID` = #{ctx.datacontext.psdevcenterid} )');
});

test('a nonempty center returns only the current member solution without duplicate rows', sqlOptions, t => {
  const db = fixture(t);
  assert.deepEqual(select(db, 'member-a', 'center-a'), ['own']);
  assert.deepEqual(select(db, 'member-b', 'center-a'), ['other-user']);
  assert.deepEqual(select(db, 'member-a', 'center-b'), ['foreign']);
});

test('nonmembers, absent contexts and identity-shaped payloads cannot broaden results', sqlOptions, t => {
  const db = fixture(t);
  for (const [person, center] of [
    ['nonmember', 'center-a'], [null, 'center-a'], ['', 'center-a'],
    ['member-a', null], ['member-a', ''], ['member-a', 'unknown-center'],
    ["member-a' OR 1=1 --", 'center-a'], ['member-a', "center-a' OR 1=1 --"],
  ]) assert.deepEqual(select(db, person, center), []);
});

test('old query exposes another member solution and anonymous results as negative controls', sqlOptions, t => {
  const db = fixture(t);
  const oldConditions = JSON.parse(queryBytes.replace(binding, '')).getPSDEDataQueryCodeConds;
  assert.deepEqual(select(db, 'member-a', 'center-a', oldConditions), ['other-user', 'own']);
  assert.deepEqual(select(db, null, 'center-a', oldConditions), ['other-user', 'own']);
});

test('query execution leaves fixture rows unchanged and rejects accidental writes', sqlOptions, t => {
  const db = fixture(t);
  const snapshot = () => JSON.stringify({
    solutions: db.prepare('SELECT * FROM T_SRFPSDEVSLN ORDER BY PSDEVSLNID').all(),
    members: db.prepare('SELECT * FROM T_SRFPSDEVSLNUSER ORDER BY PSDEVSLNID, PSDEVUSEROBJID').all(),
  });
  const before = snapshot();
  select(db, 'member-a', 'center-a');
  select(db, 'nonmember', 'center-a');
  select(db, null, 'center-a');
  assert.equal(snapshot(), before);
  assert.throws(() => db.exec('DELETE FROM T_SRFPSDEVSLNUSER'), /readonly/);
});
