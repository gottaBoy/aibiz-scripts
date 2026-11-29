import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { deriveNativeProbe, deriveRuntime, replaceOne, validateNativePipelineResults }
  from '../rehearse-owned-mcp-native-pipeline.mjs';

test('controlled derivation rejects anchor ambiguity and changed preceding source', () => {
  assert.equal(replaceOne('one target', 'target', 'value', 'test'), 'one value');
  assert.throws(() => replaceOne('target target', 'target', '', 'duplicate'));
  assert.throws(() => replaceOne('none', 'target', '', 'missing'));
  assert.throws(() => deriveRuntime('changed', []));
});

test('native probe retains actual mapper, DBDataService, action and production transaction paths', () => {
  const source = deriveNativeProbe();
  assert.match(source, /spring\.register\(MybatisDbDataService, TransactionalUtil\)/);
  assert.match(source, /new SysDBPersistentAdapter\(\)/);
  assert.match(source, /super\.onExecuteAction\(name, action, values, data\)/);
  assert.match(source, /entity\.init\(owner\.context\(\), model, null\)/);
  assert.doesNotMatch(source, /class OwnedAdapter|protected Object executeInsert|protected Object executeUpdate/);
  assert.doesNotMatch(source, /protected Object onExecute\(IAction|boolean fillEntityKeyValue/);
  assert.match(source, /frameworkDbDataService:true/);
  assert.match(source, /externalSynchronization:false/);
  assert.match(source, /org\.apache\.ibatis\.cache\.CacheKey,org\.apache\.ibatis\.mapping\.BoundSql/);
  assert.match(source, /scopedModelRegistry:true/);
});

test('native result refuses absent proof and whole-stack substitution', () => {
  assert.throws(() => validateNativePipelineResults({}));
  assert.throws(() => validateNativePipelineResults({
    status: 'PASS-OWNED-MCP-NATIVE-PIPELINE', actualDatabasePersistence: true,
    frameworkDbDataService: false,
  }));
});

test('actual isolated receipt validates native mapper and failure semantics',
  { skip: !process.env.MCP_NATIVE_PIPELINE_REPORT }, () => {
    const report = JSON.parse(fs.readFileSync(process.env.MCP_NATIVE_PIPELINE_REPORT));
    const native = report.inner.native;
    assert.equal(validateNativePipelineResults(native).nativeDbDataService, true);
    assert.equal(report.inner.processExited, true);
    assert.equal(report.inner.ownedDatadirRemoved, true);
    assert.equal(report.ownedUnitExited, true);
    for (const mutate of [
      value => { value.frameworkDbDataService = false; },
      value => { value.productionTransactionalUtil = false; },
      value => { value.fullReachableActionPipeline = false; },
      value => { value.modes[0].cases.find(row => row.scenario === 'update-after-sql').persistenceRetained = false; },
      value => { value.modes[0].cases.find(row => row.scenario === 'remove-after-sql').transactionRolledBack = false; },
    ]) {
      const altered = structuredClone(native);
      mutate(altered);
      assert.throws(() => validateNativePipelineResults(altered));
    }
  });
