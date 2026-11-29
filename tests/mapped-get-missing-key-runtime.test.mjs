import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { inspectMappedGetMissingKey, mappedGetAuthority } from '../inspect-mapped-get-missing-key-runtime.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const entityPath = 'PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json';
const targetPath = 'PSSYSMODELGROUPS/ebsx/PSMODULES/ebsx/PSDATAENTITIES/app_view_theme.json';
const model = relative => JSON.parse(fs.readFileSync(path.join(workspace, 'plm/model', relative)));
const authority = () => ({ entity: model(entityPath), destination: model(targetPath),
  sourceGet: model(entityPath.replace('.json', '/PSDEACTIONS/Get.json')),
  destinationGet: model(targetPath.replace('.json', '/PSDEACTIONS/Get.json')) });
let evidence;
let executionError;
const inspect = () => {
  if (executionError) throw executionError;
  if (evidence) return evidence;
  try {
    return evidence = inspectMappedGetMissingKey({
      output: path.join(workspace, '.artifacts', `mapped-get-missing-key-tests-${randomBytes(6).toString('hex')}`),
    });
  } catch (error) { executionError = error; throw error; }
};
const row = (report, mode, id) => report.observed[mode].rows.find(item => item.id === id);

test('actual model declares the native keyed Get-to-Get mapping and rejects changed authority', () => {
  assert.equal(mappedGetAuthority(authority()).actionModelsDeclaredByProbe, false);
  for (const change of [
    value => { value.entity.getAllPSDEMaps[0].getDstPSDE.path = 'foreign.json'; },
    value => { value.entity.getAllPSDEMaps[0].enableBackend = false; },
    value => { value.sourceGet.getPSDEActionInput.type = 'DTO'; },
    value => { value.destinationGet.getPSDEActionReturn.type = 'VOID'; },
  ]) { const value = authority(); change(value); assert.throws(() => mappedGetAuthority(value)); }
});

test('exact sealed old native mapping reproduces 500; current mapping yields typed 404 with either handler', () => {
  const report = inspect();
  for (const mode of ['sealed-old', 'current-handler']) {
    assert.equal(row(report, mode, 'missing').status, 500);
    assert.equal(row(report, mode, 'missing').code, report.observed[mode].internalCode);
  }
  for (const mode of ['current-mapping', 'current-mapping-and-handler']) {
    for (const id of ['missing', 'reflected-missing', 'double-reflected-missing']) {
      assert.equal(row(report, mode, id).status, 404);
      assert.equal(row(report, mode, id).code, report.observed[mode].invalidDataCode);
      assert.equal(row(report, mode, id).originalCausePreserved, true);
    }
    assert.equal(row(report, mode, 'missing').nativeCauseType, 'net.ibizsys.runtime.dataentity.DataEntityRuntimeException');
    assert.equal(row(report, mode, 'missing').nativeCauseCode, report.observed[mode].invalidDataCode);
  }
});

test('authoritative native and script permission denials stay distinct from absent data', () => {
  const report = inspect();
  for (const mode of ['current-mapping', 'current-mapping-and-handler']) {
    for (const id of ['denied', 'script-denied', 'denied-missing-cause', 'reflected-denied',
      'double-reflected-denied', 'reflected-script-denied']) {
      assert.equal(row(report, mode, id).status, 403);
      assert.equal(row(report, mode, id).code, report.observed[mode].accessDenyCode);
    }
  }
});

test('ordinary failures, foreign owners, opaque causes and error-looking text remain internal', () => {
  const report = inspect();
  for (const id of ['internal', 'message-only', 'typed-internal', 'other-code', 'foreign-missing',
    'foreign-denied', 'unowned-missing', 'script-missing', 'internal-missing-cause', 'internal-denied-cause',
    'opaque-missing']) {
    assert.deepEqual(row(report, 'current-mapping', id), row(report, 'sealed-old', id));
    assert.equal(row(report, 'current-mapping', id).status, 500);
  }
});

test('native found/output/list/scalar/invalid-input mapping behavior remains unchanged', () => {
  const report = inspect();
  for (const mode of Object.keys(report.observed)) {
    assert.deepEqual(row(report, mode, 'found'), row(report, 'sealed-old', 'found'));
    assert.deepEqual(report.observed[mode].controls, report.observed['sealed-old'].controls);
    assert.equal(report.observed[mode].controls.Create.destinationInputCopied, true);
    assert.equal(report.observed[mode].controls.Update.resultNull, true);
    assert.equal(report.observed[mode].controls.invalidArgumentsInternal, true);
    assert.equal(report.observed[mode].controls.unmappedActionInternal, true);
  }
});

test('unchanged old/current handlers independently honor native codes; gateway fix alone does not repair mapping', () => {
  const report = inspect();
  for (const mode of Object.keys(report.observed)) {
    assert.equal(report.observed[mode].directHandler.missing.status, 404);
    assert.equal(report.observed[mode].directHandler.denied.status, 403);
    assert.equal(report.observed[mode].directHandler.internal.status, 500);
  }
  assert.equal(report.observed['sealed-old'].directHandler.gateway.status, 500);
  assert.equal(report.observed['current-handler'].directHandler.gateway.status, 403);
  assert.equal(row(report, 'current-handler', 'missing').status, 500);
});

test('source, current provider, toolchain and exact native class hashes are bound without shared acceptance', () => {
  const report = inspect();
  assert.equal(report.status, 'PASS-NATIVE-MAPPED-MISSING-KEY-AND-BOUNDED-DENIAL');
  assert.equal(report.dependencies.length, 488);
  assert.equal(report.provider.dependencySource, 'exact-provider-classpath-index');
  assert.equal(report.sourceInputsStable, true);
  assert.equal(Object.keys(report.repositoryHeads).length, 3);
  assert.equal(report.sourceSnapshotsIncludeUncommittedChanges, true);
  assert.match(report.node.sha256, /^[a-f0-9]{64}$/);
  assert.equal(report.toolchain.length, 6);
  for (const role of ['entity', 'exception', 'error', 'unwrap', 'model', 'mappingLeaf']) {
    assert.deepEqual(report.observed['current-mapping'].classes[role], report.observed['sealed-old'].classes[role]);
  }
  assert.notEqual(report.observed['current-mapping'].classes.mapping.sha256,
    report.observed['sealed-old'].classes.mapping.sha256);
  assert.equal(report.observed['current-mapping'].classes.handler.sha256,
    report.observed['sealed-old'].classes.handler.sha256);
  for (const flag of ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'deployed', 'businessAcceptance']) {
    assert.equal(report[flag], false);
  }
});
