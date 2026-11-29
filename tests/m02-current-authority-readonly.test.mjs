import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyM02AuthorityLifecycle, projectM02LoadedRuntimeMetadata,
  m02NativeDeveloperLookup } from '../m02-current-authority-readonly.mjs';

function evidence() {
  const staticInputs = { containerId: 'owned-uaa', imageId: 'sealed-image',
    configSha256: 'static-config', mounts: ['same-classpath'] };
  return {
    basis: { runtimeClassContractVerified: true,
      runtime: { ...staticInputs, startedAt: 'old-start', restartCount: 284 } },
    recovery: { status: 'PASS_RESTART_CONFIG_LOG_REPAIR_READINESS_ONLY',
      after: { id: 'owned-uaa', imageId: 'sealed-image', startedAt: 'authorized-start', restartCount: 0 } },
    identity: { ...staticInputs, startedAt: 'authorized-start', restartCount: 0 },
  };
}

test('only the explicitly recorded UAA recovery bridges prior class verification', () => {
  verifyM02AuthorityLifecycle(evidence());
  for (const mutate of [
    input => { input.basis.runtimeClassContractVerified = false; },
    input => { input.recovery.status = 'FAILED'; },
    input => { input.identity.startedAt = 'unrecorded-restart'; },
    input => { input.identity.restartCount = 1; },
    input => { input.identity.imageId = 'other-image'; },
    input => { input.identity.mounts = ['changed-classpath']; },
    input => { input.identity.configSha256 = 'changed-config'; },
  ]) {
    const input = evidence();
    mutate(input);
    assert.throws(() => verifyM02AuthorityLifecycle(input));
  }
});

test('runtime metadata cannot establish loaded-byte equivalence', () => {
  const native = { id: 'ibizmodeling', name: 'Modeling', loadeddate: '2026-11-22 11:38:09',
    modeldigest: null, psmodelenginever: 'model-engine', rtmodelenginever: 'runtime-engine' };
  assert.equal(projectM02LoadedRuntimeMetadata(native).loadedBytesProven, false);
  assert.throws(() => projectM02LoadedRuntimeMetadata({ ...native, id: 'other' }));
  assert.throws(() => projectM02LoadedRuntimeMetadata({ ...native, loadeddate: '' }));
  assert.throws(() => projectM02LoadedRuntimeMetadata({ ...native, sourceBytes: 'unverified' }));
});

test('developer mapping uses the native employee tenant independently from organization', () => {
  assert.deepEqual(m02NativeDeveloperLookup({ username: 'aibizhi', nativeTenantId: 'aibizhi',
    organizationId: 'unrelated-organization' }), { centerId: 'demo', login: 'demo_admin' });
  assert.deepEqual(m02NativeDeveloperLookup({ username: 'aibizhi', nativeTenantId: 'different-tenant',
    organizationId: 'aibizhi' }), { centerId: 'different-tenant', login: 'aibizhi' });
  assert.deepEqual(m02NativeDeveloperLookup({ username: 'member', nativeTenantId: 'aibizhi' }),
    { centerId: 'demo', login: 'member' });
  assert.throws(() => m02NativeDeveloperLookup({ username: 'member', organizationId: 'aibizhi' }));
});
