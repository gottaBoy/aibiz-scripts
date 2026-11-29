import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { validatePackagedSourceFixBehavior } from '../inspect-plm-packaged-source-fixes.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const receipt = '.artifacts/plm-packaged-source-fixes-20261129-r1/report.private.json';
const bytes = fs.readFileSync(path.join(workspace, receipt));
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  '4b4eef08deca47589558c8afd0a0d50f1e0a4b9e996a6e83d3d11a3310c777f3');
const report = JSON.parse(bytes);
const { old, candidate } = report.observed;

test('sealed packaged-class replay verifies all five fixes and retains its source-only scope', () => {
  assert.equal(report.status, 'PASS-PACKAGED-FIVE-FIXES-NATIVE-BEHAVIOR-NOT-HTTP');
  assert.deepEqual(validatePackagedSourceFixBehavior(old, candidate), report.validation);
  assert.equal(report.inputBytesStable, true);
  for (const field of ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'businessAcceptance', 'deployed']) {
    assert.equal(report[field], false);
  }
  assert.equal(report.commands.length, 8);
  assert.ok(report.commands.every(command => command.status === 0 && command.signal === null));
  assert.equal(createHash('sha256').update(fs.readFileSync(report.candidate.path)).digest('hex'),
    report.candidate.sha256);
});

test('changed mapped errors, operator leakage, DTO return or Unicode proof cannot pass', () => {
  for (const mutate of [
    value => { value.mapped.rows.find(row => row.id === 'missing').status = 500; },
    value => { value.mapped.rows.find(row => row.id === 'foreign-missing').status = 404; },
    value => { value.mapped.rows.find(row => row.id === 'denied').originalCausePreserved = false; },
    value => { value.mapped.directHandler.gateway.status = 500; },
    value => { value.operator.rows[0].actual = 'foreign-person'; },
    value => { value.dto.calculation.rows[0].resultIsOriginalDTO = false; },
    value => { value.dto.calculation.rows[0].serializedFields.customer_score = 'changed'; },
    value => { value.dto.mapper.nestedTypedListRoundtrip = false; },
    value => { value.fill.returnsOriginalDTO = false; },
    value => { value.fill.explicitNullPreserved = false; },
  ]) {
    const changed = structuredClone(candidate);
    mutate(changed);
    assert.throws(() => validatePackagedSourceFixBehavior(old, changed));
  }
});

test('old negative controls must retain the observed missing-data, cache and return failures', () => {
  for (const mutate of [
    value => { value.mapped.rows.find(row => row.id === 'missing').status = 404; },
    value => { value.mapped.directHandler.gateway.status = 403; },
    value => { value.operator.rows = structuredClone(candidate.operator.rows); },
    value => { value.dto.calculation.rows[0].resultNull = false; },
    value => { value.fill.resultNull = false; },
  ]) {
    const changed = structuredClone(old);
    mutate(changed);
    assert.throws(() => validatePackagedSourceFixBehavior(changed, candidate));
  }
});
