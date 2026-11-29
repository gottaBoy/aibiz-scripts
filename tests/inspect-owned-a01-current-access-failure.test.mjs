import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  A01_FAILURE_INPUTS, inspectA01CurrentAccessFailure, probePreDispatchWindow, tokenWindowUpperBound,
} from '../inspect-owned-a01-current-access-failure.mjs';
import { createFixture } from '../prepare-run-owned-native-nonadmin-fixture.mjs';
import { a01InvalidRootRequest, createA01RootPlan, requestOwnedA01, verifyA01BackendToken } from '../owned-a01-root-http.mjs';

test('receipt timing gives an issuance upper bound, never claims to recover a private JWT', () => {
  const window = tokenWindowUpperBound({ after: { startedAtMs: 1795975363512 } },
    { capturedAtMs: 1795975377572 });
  assert.deepEqual(window, { latestExpiryMs: 1795975383000, latestFreshnessCutoffMs: 1795975378000,
    maximumMsUntilFreshnessCutoff: 428, actualTokenClaimsAvailable: false, issuanceIsUpperBound: true });
  assert.equal(tokenWindowUpperBound({ after: { startedAtMs: 1795969177185 } },
    { capturedAtMs: 1795969190869 }).maximumMsUntilFreshnessCutoff, 1131);
  for (const [login, snapshot, seconds] of [
    [{}, { capturedAtMs: 10 }, 20],
    [{ after: { startedAtMs: 11 } }, { capturedAtMs: 10 }, 20],
    [{ after: { startedAtMs: 10 } }, { capturedAtMs: '11' }, 20],
    [{ after: { startedAtMs: 10 } }, { capturedAtMs: 11 }, 3600],
  ]) assert.throws(() => tokenWindowUpperBound(login, snapshot, seconds));
});

test('the focused native request probe stops before fetch and returns only bounded token-free preflight metadata', async () => {
  const { manifest } = createFixture({ runId: 'abcdef012345', scenario: 'two-center',
    modelVersion: 816, uaaSchemaMode: 'legacy-views', passwordStorageMode: 'sm3', secret: () => 'a'.repeat(36) });
  const selected = createA01RootPlan(manifest, { includeParentlessAbsent: true });
  const row = selected.invalidRootCases.find(row => row.rootKind === 'whitespace' && row.accessAction === 'UPDATE');
  const request = { ...a01InvalidRootRequest(manifest, row, { includeParentlessAbsent: true }),
    applicationContext: { system: 'ibizmodeling', organization: `${manifest.roots[0].centerId}_org` } };
  const result = await probePreDispatchWindow(requestOwnedA01, verifyA01BackendToken, manifest, request);
  assert.equal(result.failure.name, 'A01PreDispatchTokenError');
  assert.equal(result.fetchCalls, 0);
  assert.equal(result.actualNetworkUsed, false);
  assert.equal(result.realProviderInvoked, false);
  assert.equal(result.stages.at(-1).requestAttempted, false);
  assert.ok(!JSON.stringify(result).includes('e30.'));
  await assert.rejects(probePreDispatchWindow(async (_context, _request, options) => {
    await options.fetchImplementation();
  }, verifyA01BackendToken, manifest, request), /strictly equal/);
});

test('fabricated successful observations cannot enter the hash-bound historical diagnosis', async t => {
  const workspace = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-a01-diagnosis-negative-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const directory = join(workspace, A01_FAILURE_INPUTS.failed);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(join(directory, 'report.private.json'), JSON.stringify({
    status: 'PASS', currentAccess: true, physicalModelsUnchanged: true,
  }));
  await assert.rejects(inspectA01CurrentAccessFailure({ workspace }), /Historical input drift/);
});

test('ordinary source tests neither require private inputs nor silently accept missing evidence', async t => {
  const workspace = fs.mkdtempSync(join(os.tmpdir(), 'aibiz-a01-diagnosis-absent-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  await assert.rejects(inspectA01CurrentAccessFailure({ workspace }), { code: 'ENOENT' });
  assert.equal(Object.keys(A01_FAILURE_INPUTS).length, 9);
});

if (process.env.A01_FAILURE_EVIDENCE === '1') {
  test('explicit integration evidence verifies immutable failed/r7 bytes, actual package selection and native negative control', async () => {
    const result = await inspectA01CurrentAccessFailure();
    assert.equal(result.comparison.completedHTTPBoundariesVerifiedPerRun, 18);
    assert.equal(result.comparison.identicalModelRequestsAndResponseBytes, 7);
    assert.equal(result.comparison.baselineHTTPBoundaries, 166);
    assert.equal(result.historicalFailure.exactHistoricalAssertionCauseProven, false);
    assert.equal(result.historicalFailure.candidateRuntimeOriginsVerified, false);
    assert.equal(result.historicalFailure.physicalModelsUnchanged, false);
    assert.equal(result.controlledProbe.sealedOldDriver.failure.code, 'ERR_ASSERTION');
    assert.equal(result.controlledProbe.currentDriver.failure.name, 'A01PreDispatchTokenError');
    assert.equal(result.logs.failed.whitespaceUpdateHandlerLogged, false);
    assert.equal(result.logs.baseline.whitespaceUpdateHandlerLogged, true);
    assert.equal(result.cleanup.newServiceProcessesStarted, 0);
    assert.equal(result.cleanup.oldReceiptsChanged, false);
  });
}
