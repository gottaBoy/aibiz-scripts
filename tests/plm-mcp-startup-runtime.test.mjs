import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  mcpMetadataSQL, mcpRelatedRowsSQL, mcpRowsSQL, nativeProbe, validateControlledRecovery,
  validateMcpBackupPlan, validateMcpMetadata, validateNativeMcpMatrix,
} from '../inspect-plm-mcp-startup-runtime.mjs';

const authority = { table: 'AI_TOOL', columns: ['ID','TOOL_TAG','ACTIVE'], modelSaaSMode: 0 };
const rows = [{ kind: 'table', schema: 'owned_schema', table: 'AI_TOOL', engine: 'InnoDB' },
  ...authority.columns.map((column, ordinal) => ({ kind: 'column', schema: 'owned_schema',
    table: 'AI_TOOL', column, ordinal, type: 'varchar(100)' })),
  { kind: 'index', schema: 'owned_schema', table: 'AI_TOOL', index: 'PRIMARY', column: 'ID',
    position: 1, nonUnique: 0 }];
const metadata = validateMcpMetadata(rows, authority, 'owned_schema');
const binding = { mainSystemId: null, systemId: 'owned-tag', tag: 'owned-tag', saasDCColumn: null,
  saasDataColumn: null, schema: 'owned_schema', datasourceTag: 'owned-datasource' };
const backupRow = { kind: 'row', values: { ID: 'owned-key', TOOL_TAG: 'owned-tag', ACTIVE: 0 },
  hex: { ID: '6F776E65642D6B6579', TOOL_TAG: '6F776E65642D746167', ACTIVE: '30' } };

test('metadata binds exact physical table, columns, primary key and uniqueness', () => {
  assert.equal(metadata.tagUnique, false);
  for (const mutate of [
    value => { value[0].schema = 'wrong'; },
    value => { value[0].engine = 'MyISAM'; },
    value => value.splice(1,1),
    value => { value.at(-1).column = 'TOOL_TAG'; },
    value => value.push({ kind: 'unreviewed' }),
  ]) {
    const next = structuredClone(rows);
    mutate(next);
    assert.throws(() => validateMcpMetadata(next, authority, 'owned_schema'));
  }
});

test('generated SQL is read only, exact scoped and preserves every column as binary hex', () => {
  const sql = mcpMetadataSQL('owned_schema') + mcpRowsSQL(metadata, "owned-tag'\\\n");
  assert.match(sql, /START TRANSACTION READ ONLY/);
  assert.match(sql, /WHERE `TOOL_TAG`=CONVERT\(0x/);
  assert.match(sql, /HEX\(CAST\(`ID` AS BINARY\)\)/);
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|REPLACE)\b/i);
  assert.doesNotMatch(sql, /owned-tag'/);
  assert.throws(() => mcpRowsSQL({ ...metadata, schema: 'bad`schema' }, 'owned'));
  assert.match(mcpRelatedRowsSQL(metadata, ['owned-key']), /WHERE `AI_TOOL_ID` IN \(CONVERT\(0x/);
  assert.match(mcpRelatedRowsSQL(metadata, []), /WHERE 1=0/);
  assert.throws(() => mcpRelatedRowsSQL(metadata, ['duplicate','duplicate']));
});

test('backup plan distinguishes existing-row restoration from created-row compensation', () => {
  const existing = validateMcpBackupPlan({ metadata, rows: [backupRow], binding, authority });
  assert.equal(existing.baselineAbsent, false);
  assert.equal(existing.neverDeleteByTag, true);
  assert.equal(existing.realDatabaseRecoveryExecuted, false);
  const absent = validateMcpBackupPlan({ metadata, rows: [], binding, authority });
  assert.equal(absent.baselineAbsent, true);
  assert.match(absent.recovery, /newly-created ID/);
});

test('ambiguous tags, changed scope, incomplete values and invalid hex block a recovery plan', () => {
  for (const change of [
    value => { value.rows.push(backupRow); },
    value => { value.binding.mainSystemId = 'unresolved-main'; },
    value => { value.binding.saasDCColumn = 'TENANT_ID'; },
    value => { value.binding.schema = 'other_schema'; },
    value => { value.rows[0].values.TOOL_TAG = 'other-tag'; },
    value => { delete value.rows[0].hex.ACTIVE; },
    value => { value.rows[0].hex.ID = 'odd'; },
    value => { value.rows[0].hex.ID = '0000'; },
  ]) {
    const value = structuredClone({ metadata, rows: [backupRow], binding, authority });
    change(value);
    assert.throws(() => validateMcpBackupPlan(value));
  }
});

test('real unmodified plugin and provider framework pass both native lifecycle and exact persistence matrices', () => {
  const workspace = path.resolve(import.meta.dirname, '../..');
  const candidate = path.join(workspace, '.artifacts/plm-no-install-data-provider-20261129-r2');
  const directory = fs.mkdtempSync(path.join(workspace, '.artifacts/plm-mcp-native-test-'));
  fs.chmodSync(directory, 0o700);
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  try {
    const receiptBytes = fs.readFileSync(path.join(candidate, 'report.private.json'));
    assert.equal(digest(receiptBytes), '31b0e495ecd283c4ee745414f944d90f99618cd6d4eec812823a10ba8b140931');
    const receipt = JSON.parse(receiptBytes);
    for (const row of receipt.dependencies) assert.equal(digest(fs.readFileSync(row.file)), row.sha256);
    const system = JSON.parse(fs.readFileSync(path.join(workspace, 'plm/model/PSSYSTEM.json')));
    const plugin = system.getAllPSSysSFPlugins.find(row => row.codeName === 'PlmSysMcpServerUtilRuntime');
    assert.equal(digest(plugin.templCode), '17430b5e3a3c2a48bb464fa6060df4e13ffb4b635735a62de7260e66c57e42ed');
    fs.writeFileSync(path.join(directory, 'PlmSysMcpServerUtilRuntime.groovy'), plugin.templCode, { mode: 0o600 });
    fs.writeFileSync(path.join(directory, 'native.groovy'), nativeProbe, { mode: 0o600 });
    const classes = path.join(directory, 'classes');
    fs.mkdirSync(classes, { mode: 0o700 });
    const java = path.join(candidate, 'toolchain/openjdk/bin/java');
    const classpath = receipt.dependencies.map(row => row.file).join(path.delimiter);
    const options = { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 };
    const jvm = ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Dgroovy.grape.enable=false'];
    execFileSync(java, [...jvm, '-Dgroovy.target.bytecode=1.8', '-cp', classpath,
      'org.codehaus.groovy.tools.FileSystemCompiler', '--classpath', classpath, '-d', classes,
      path.join(directory, 'PlmSysMcpServerUtilRuntime.groovy')], options);
    const output = execFileSync(java, [...jvm, '-cp', [classes, classpath].join(path.delimiter),
      'groovy.ui.GroovyMain', path.join(directory, 'native.groovy'), path.join(candidate, 'recovery/current-model')], options);
    const observed = JSON.parse(output.trim().split('\n').at(-1));
    assert.deepEqual(validateNativeMcpMatrix(observed), {
      configurations: 2, casesPerConfiguration: 18, exactPersistenceTraces: true, realDatabaseRehearsal: false,
    });
    for (const mutate of [
      cases => cases.find(row => row.scenario === 'active').events[0].trace
        .push({ op: 'remove', input: 'unreviewed' }),
      cases => { cases.find(row => row.scenario === 'absent').events[0].trace
        .find(call => call.op === 'create').input.api_url = 'http://owned.invalid/wrong'; },
      cases => { cases.find(row => row.scenario === 'inactive').events[0].trace
        .find(call => call.op === 'update').input.id = 'wrong-primary-key'; },
      cases => { cases.find(row => row.scenario === 'owned-main').events[3].trace
        .find(call => call.op === 'update').systemMode = false; },
      cases => { const event = cases.find(row => row.scenario === 'create-after').events[0];
        event.after = event.before; },
      cases => { cases.find(row => row.scenario === 'uninstall-update-after').events[1].installed = false; },
      cases => { cases.find(row => row.scenario === 'controlled-remove-before').after = []; },
    ]) {
      const tampered = structuredClone(observed);
      for (const mode of tampered.modes) mutate(mode.cases);
      assert.throws(() => validateNativeMcpMatrix(tampered));
    }
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('controlled compensation requires exact expected-after bytes and stable primary keys', () => {
  const created = [{ id: 'owned-created', tool_tag: 'owned-tag', active: 1 }];
  assert.deepEqual(validateControlledRecovery({ before: [], after: created, current: created,
    createdKey: 'owned-created' }), { operation: 'remove', id: 'owned-created' });
  const original = [{ id: 'owned-existing', tool_tag: 'owned-tag', active: 0, name: 'preserved' }];
  const updated = [{ ...original[0], active: 1 }];
  assert.deepEqual(validateControlledRecovery({ before: original, after: updated, current: updated }),
    { operation: 'restore', id: 'owned-existing', values: original[0] });
  assert.throws(() => validateControlledRecovery({ before: [], after: created, current: created, createdKey: 'other' }));
  assert.throws(() => validateControlledRecovery({ before: [], after: created, current: [] }));
  assert.throws(() => validateControlledRecovery({ before: original, after: created, current: created }));
  assert.throws(() => validateControlledRecovery({ before: original, after: updated,
    current: [{ ...updated[0], name: 'concurrent edit' }] }));
  for (const row of [{ tool_tag: 'owned-tag' }, { id: 'owned-key' }, { id: '', tool_tag: 'owned-tag' }]) {
    assert.throws(() => validateControlledRecovery({ before: [row], after: [row], current: [row] }));
  }
});
