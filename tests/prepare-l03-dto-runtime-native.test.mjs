import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { prepareL03DtoRuntimeCandidate } from '../prepare-l03-dto-runtime-candidate.mjs';

test('sealed local native old/current dispatch, mapper, errors and response sender preserve the L03 boundaries', () => {
  const report = prepareL03DtoRuntimeCandidate({
    native: true, output: path.resolve(import.meta.dirname,
      `../../.artifacts/l03-dto-runtime-tests-${randomBytes(6).toString('hex')}`),
  });
  assert.equal(report.status, 'PREPARED-NATIVE-DTO-AND-RESPONSE-VERIFIED-NOT-HTTP');
  assert.equal(report.nativeReports.length, 3);
  assert.equal(report.nativeSourceCandidateVerified, true);
  assert.equal(report.responseSink.nullReturnBytes, 0);
  assert.equal(report.responseSink.emptyOpenDtoJSON, '{}');
  assert.ok(report.responseSink.score.bytes > 0);
  assert.equal(report.responseSink.score.explicitNullPreserved, true);
  assert.equal(report.responseSink.nested.typedItems, 2);
  assert.deepEqual(report.responseSink.errors.map(row => [row.status, row.code]),
    [[404, 3], [403, 2], [500, 1]]);
  assert.equal(report.inputBytesStable, true);
  for (const key of ['HTTPExecuted', 'databaseExecuted', 'sharedRuntimeModified', 'deployed', 'businessAcceptance']) {
    assert.equal(report[key], false);
  }
});
