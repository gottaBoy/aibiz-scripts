import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  allowedClasses, deriveTransactionGuardProbe, deriveTransactionGuardRunner,
  validateCompiledClasses, validateDiskBudget, validateGuardSourceDelta, validateTransactionGuardPipelineResults,
} from '../prepare-plm-transaction-guard-provider.mjs';
import { deriveNativeProbe } from '../rehearse-owned-mcp-native-pipeline.mjs';

test('only the reviewed primary and existing context companion may be emitted', () => {
  validateCompiledClasses(allowedClasses);
  assert.throws(() => validateCompiledClasses([...allowedClasses, 'extra/Unreviewed.class']));
  assert.throws(() => validateCompiledClasses(allowedClasses.slice(0, 1)));
});

test('source validation allows only the existing guard and final newline', () => {
  const before = 'class Owned {\n\t        if (transactionStatus != null)\n'
    + '\t            platformTransactionManager.rollback(transactionStatus);\n}';
  const after = 'class Owned {\n\t        if (transactionStatus != null && !transactionStatus.isCompleted()) {\n'
    + '\t            try {\n\t                platformTransactionManager.rollback(transactionStatus);\n'
    + '\t            } catch (Throwable rollbackFailure) {\n'
    + '\t                if (rollbackFailure != e) e.addSuppressed(rollbackFailure);\n'
    + '\t            }\n\t        }\n}\n';
  assert.equal(validateGuardSourceDelta(before, after), 'guard-and-final-newline-only');
  assert.equal(validateGuardSourceDelta(after, after), 'already-in-head');
  assert.throws(() => validateGuardSourceDelta(before, after.replace('class Owned', 'class Other')));
});

test('archive copies and the bounded native runtime fit within the combined 1 GiB envelope', () => {
  assert.ok(validateDiskBudget(273856217, 560000000).runtimeBytes < 400 * 1024 ** 2);
  assert.throws(() => validateDiskBudget(400000000, 560000000));
  assert.throws(() => validateDiskBudget(273856217, 800000000));
});

test('derived native proof records original identities, actual rollback failures and preserved commit causes', () => {
  const source = deriveTransactionGuardProbe(deriveNativeProbe());
  assert.match(source, /caught\.is\(original\)/);
  assert.match(source, /guard-rollback-failure/);
  assert.match(source, /transactionGuardControls:controls/);
  assert.match(source, /errorEvidence:errorEvidence/);
  assert.throws(() => deriveTransactionGuardRunner('changed source', '/owned', 'a'.repeat(64), 'b'.repeat(64)));
});

test('the frozen complete runner derives without ambiguous anchors and parses as an ES module', () => {
  const original = fs.readFileSync(new URL('../rehearse-owned-mcp-native-pipeline.mjs', import.meta.url), 'utf8');
  const derived = deriveTransactionGuardRunner(original, '/owned/package', 'a'.repeat(64), 'b'.repeat(64));
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: derived, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(derived, /tmpfs: 256 \* 1024 \*\* 2/);
  assert.match(derived, /size=262144k/);
});

test('actual sixth-fix package and private native receipt prove the regression controls',
  { skip: !process.env.PLM_TRANSACTION_GUARD_REPORT }, () => {
    const report = JSON.parse(fs.readFileSync(process.env.PLM_TRANSACTION_GUARD_REPORT));
    const native = JSON.parse(fs.readFileSync(`${report.nativeEvidence.directory}/report.private.json`)).inner.native;
    const valid = validateTransactionGuardPipelineResults(native);
    assert.equal(valid.nativeCases, 46);
    assert.equal(valid.transactionGuardControls, 6);
    assert.equal(report.sysUpdatePolicyChanged, false);
    assert.equal(report.archiveReplayByteIdentical, true);
    assert.equal(report.oldNegativeControl.errorMaskingReproduced, true);
    for (const mutate of [
      value => { value.modes[0].cases.find(row => row.scenario === 'create-after-commit').events[0].error = 'Transaction is already completed'; },
      value => { value.modes[0].transactionGuardControls[0].originalIdentity = false; },
      value => { value.modes[0].transactionGuardControls[0].suppressedCount = 0; },
      value => { value.modes[0].transactionGuardControls[1].rollbackCalls = 0; },
      value => { value.modes[0].transactionGuardControls[2].rollbackCalls = 1; },
    ]) {
      const tampered = structuredClone(native);
      mutate(tampered);
      assert.throws(() => validateTransactionGuardPipelineResults(tampered));
    }
  });
