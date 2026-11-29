import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import fs from 'node:fs';
import {
  limits, ownedMysqldArguments, ownedTableDDL, validateOwnedConnection, validateOwnedResults,
} from '../rehearse-owned-mcp-persistence.mjs';

const directory = path.resolve(import.meta.dirname, '../../.artifacts/plm-mcp-owned-contract');
const metadata = { table: 'AI_TOOL', columns: [{ column: 'ID', ordinal: 1, type: 'varchar(100)',
  nullable: 'NO', default: null, extra: '', collation: 'utf8mb4_general_ci' },
{ column: 'ACTIVE', ordinal: 2, type: 'int(11)', nullable: 'YES', default: null, extra: '', collation: null }],
indexes: [{ index: 'PRIMARY', column: 'ID', position: 1, nonUnique: 0 }], triggers: [], foreignKeys: [] };

test('owned DDL retains NULL, physical types, primary key and collation without live schema names', () => {
  const sql = ownedTableDDL(metadata, 'AI_TOOL');
  assert.match(sql, /`ID` varchar\(100\) COLLATE utf8mb4_general_ci NOT NULL/);
  assert.match(sql, /`ACTIVE` int\(11\) NULL/);
  assert.match(sql, /PRIMARY KEY \(`ID`\)/);
  assert.match(ownedTableDDL({ ...metadata, table: 'ai_tool', indexes: [...metadata.indexes,
    { index: 'owned_active', column: 'ACTIVE', position: 1, nonUnique: 1 }] }, 'AI_TOOL'),
  /KEY `owned_active` \(`ACTIVE`\)/);
  for (const mutate of [
    value => { value.table = 'other'; },
    value => { value.columns[0].type = 'varchar(1)); DROP TABLE AI_TOOL'; },
    value => { value.columns[0].extra = 'auto_increment'; },
    value => { value.columns[0].default = 'unreviewed'; },
    value => { value.indexes.push({ index: 'other' }); },
    value => { value.triggers.push({ name: 'unreviewed' }); },
    value => { value.foreignKeys.push({ name: 'unreviewed' }); },
  ]) {
    const value = structuredClone(metadata);
    mutate(value);
    assert.throws(() => ownedTableDDL(value, 'AI_TOOL'));
  }
});

test('mysqld has no defaults, TCP or shared path and fits a hard bounded resource envelope', () => {
  const args = ownedMysqldArguments(directory);
  assert.equal(args[0], '--no-defaults');
  assert.ok(args.includes('--skip-networking') && args.includes('--skip-log-bin'));
  for (const prefix of ['--datadir=', '--socket=', '--tmpdir=', '--pid-file=', '--log-error=', '--secure-file-priv=']) {
    assert.ok(args.find(row => row.startsWith(prefix)).startsWith(`${prefix}${directory}/runtime/`));
  }
  assert.ok(limits.memory <= 512 * 1024 ** 2);
  assert.ok(limits.tmpfs + limits.copiedInputs + limits.retainedOutputs < limits.disk);
  assert.throws(() => ownedMysqldArguments('/tmp/not-owned'));
});

test('connection verification refuses a foreign socket, datadir, pid, network mode or schema', () => {
  const valid = { socket: `${directory}/runtime/m.sock`, datadir: `${directory}/runtime/data/`,
    pidFile: `${directory}/runtime/m.pid`, pid: 123, skipNetworking: 1, schema: 'owned_mcp', version: '5.7.41' };
  assert.equal(validateOwnedConnection(valid, directory, 123), true);
  for (const field of ['socket', 'datadir', 'pidFile', 'pid', 'skipNetworking', 'schema', 'version']) {
    assert.throws(() => validateOwnedConnection({ ...valid, [field]: 'wrong' }, directory, 123));
  }
});

test('result validator refuses missing native execution and false whole-stack acceptance claims', () => {
  for (const result of [{}, { status: 'PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE' },
    { status: 'PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE', actualDatabasePersistence: true,
      fullSystemInitialization: true }]) assert.throws(() => validateOwnedResults(result));
});

test('real private receipt validates committed rollback cases and rejects changed evidence',
  { skip: !process.env.MCP_OWNED_REPORT }, () => {
    const report = JSON.parse(fs.readFileSync(process.env.MCP_OWNED_REPORT));
    const observed = report.inner.native;
    assert.deepEqual(validateOwnedResults(observed), {
      configurations: 2, casesPerConfiguration: 23, actualDatabasePersistence: true, wholeStackAcceptance: false,
    });
    assert.equal(report.inner.processExited, true);
    assert.equal(report.inner.ownedDatadirRemoved, true);
    assert.equal(report.ownedUnitExited, true);
    for (const mutate of [
      value => { value.fullSystemInitialization = true; },
      value => { value.externalSynchronization = true; },
      value => { value.independentCommittedReadback = false; },
      value => value.modes[0].cases.pop(),
      value => { value.modes[0].cases.find(row => row.scenario === 'create-after-sql').persistenceRetained = true; },
      value => { value.modes[0].cases.find(row => row.scenario === 'update-after-commit').persistenceRetained = false; },
      value => { value.modes[0].cases.find(row => row.scenario === 'conditional-created-remove').repeatRecoveryRefused = false; },
      value => { value.modes[0].cases[0].comparison.installed = []; },
    ]) {
      const tampered = structuredClone(observed);
      mutate(tampered);
      assert.throws(() => validateOwnedResults(tampered));
    }
  });
