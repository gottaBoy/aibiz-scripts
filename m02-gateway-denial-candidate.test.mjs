import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareM02GatewayDenialCandidate, validateM02GatewayProbeStages } from './m02-prepare-gateway-denial-candidate.mjs';

const fixture = () => Object.fromEntries(['sealed', 'gatewayOnly', 'combined'].map(name => [name, {
  httpExecuted: false,
  nativeAuthenticationExecuted: false,
  controlledServiceHub: true,
  rows: [
    { name: 'denied', calls: 1, status: name === 'combined' ? 403 : 500,
      sameException: name !== 'sealed', errorCode: name === 'sealed' ? 1 : 2 },
    ...['ordinary-gateway', 'ordinary-runtime', 'message-only']
      .map(id => ({ name: id, calls: 1, status: 500 })),
    { name: 'success', calls: 1, status: 200 },
  ],
}]));

test('two-class private candidate is distinguished from gateway-only and sealed negative controls', () => {
  const report = validateM02GatewayProbeStages(fixture());
  assert.equal(report.combinationPreserves403, true);
  assert.equal(report.gatewayOnlyStillReturns500, true);
  assert.equal(report.HTTPAcceptance, false);
  assert.equal(report.deployed, false);
});

for (const [name, mutate] of [
  ['gateway-only is falsely claimed repaired', stages => { stages.gatewayOnly.rows[0].status = 403; }],
  ['combined still masks denial', stages => { stages.combined.rows[0].status = 500; }],
  ['ordinary error is broadened to authorization', stages => { stages.combined.rows[1].status = 403; }],
  ['authorization text is interpreted as authority', stages => { stages.combined.rows[3].status = 403; }],
  ['controller wraps original denial', stages => { stages.combined.rows[0].sameException = false; }],
  ['explicit ACCESSDENY code is lost', stages => { stages.combined.rows[0].errorCode = 1; }],
  ['service is called twice', stages => { stages.combined.rows[0].calls = 2; }],
  ['successful service result fails', stages => { stages.combined.rows[4].status = 500; }],
  ['an incomplete roster is accepted', stages => { stages.combined.rows.pop(); }],
  ['native HTTP is invented', stages => { stages.combined.httpExecuted = true; }],
  ['native authentication is invented', stages => { stages.combined.nativeAuthenticationExecuted = true; }],
  ['controlled fixture is relabeled live', stages => { stages.combined.controlledServiceHub = false; }],
  ['sealed negative control is removed', stages => { delete stages.sealed; }],
  ['duplicate case replaces a negative control', stages => { stages.combined.rows[1].name = 'denied'; }],
]) {
  test(`private candidate validator refuses ${name}`, () => {
    const stages = fixture();
    mutate(stages);
    assert.throws(() => validateM02GatewayProbeStages(stages));
  });
}

test('candidate preparation rejects shared or traversal outputs before any invocation', async () => {
  for (const output of [
    '/tmp/m02-gateway-denial-candidate-test',
    '/home/my/workspace/ainfra/aibiz/ibiz-service-hub/ibiz-service-runner',
    '/home/my/workspace/ainfra/aibiz/.artifacts/../m02-gateway-denial-candidate-test',
  ]) await assert.rejects(prepareM02GatewayDenialCandidate(output));
});
