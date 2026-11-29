import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { observePlatformTransactions, validateObservedGuardPipeline }
  from '../rehearse-owned-mcp-transaction-guard.mjs';

test('observation delegates to the actual platform manager and unwraps invocation failures', () => {
  const source = observePlatformTransactions(
    "spring.beanFactory.registerSingleton('ownedTransactionManager', new DataSourceTransactionManager(nativeDatasource))");
  assert.match(source, /method\.invoke\(actualTransactionManager,arguments\)/);
  assert.match(source, /throw failure\.targetException/);
  assert.match(source, /completedBefore:status\?\.isCompleted\(\)/);
  assert.throws(() => observePlatformTransactions('unreviewed'));
});

test('actual observed receipt proves zero completed rollback attempts at the manager interface',
  { skip: !process.env.MCP_TRANSACTION_GUARD_REPORT }, () => {
    const core = JSON.parse(fs.readFileSync(process.env.MCP_TRANSACTION_GUARD_REPORT));
    const native = core.inner.native;
    assert.equal(validateObservedGuardPipeline(native).completedRollbackAttempts, 0);
    for (const mutate of [
      value => value.modes[0].cases.find(row => row.scenario === 'create-after-commit').events[0].trace.push({
        op: 'platform-transaction-call', action: 'rollback', completedBefore: true,
      }),
      value => { value.modes[0].transactionGuardControls.find(row => row.probe === 'unfinished-transaction-rolls-back')
        .trace.find(call => call.op === 'platform-transaction-call' && call.action === 'rollback').completedBefore = true; },
      value => value.modes[0].cases.find(row => row.scenario === 'update-after-sql').events[0].trace.push({
        op: 'platform-transaction-call', action: 'getTransaction',
      }),
    ]) {
      const changed = structuredClone(native);
      mutate(changed);
      assert.throws(() => validateObservedGuardPipeline(changed));
    }
  });
