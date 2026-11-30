import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {
  auditB04, main, writePrivateAuditReport,
} from '../b04-mqtt-audit-current.mjs';
import path from 'node:path';
import os from 'node:os';

test('B04 source audit records the disabled native Modeling boundary and no-write policy', async () => {
  const report = await auditB04({ live: false });
  assert.equal(report.contract, 'b04-mqtt-current-source-runtime-audit-v2');
  assert.equal(report.status, 'SOURCE-BOUND-BLOCKED');
  assert.equal(report.mutationPolicy.sharedBusinessPublishes, false);
  assert.equal(report.mutationPolicy.dockerCreateRecreatePullStartRestart, false);
  assert.equal(report.observations.deployment.devAllowAnonymous, true);
  assert.deepEqual(report.observations.deployment.candidateEnableMqtt, ['false']);
  assert.equal(report.observations.deployment.plmNginxHasExactMqttRoute, true);
  assert.equal(report.observations.deployment.nativeNginxHasMqttRoute, false);
  assert.equal(report.observations.browser.usernameIsMqttTopic, true);
  assert.equal(report.observations.browser.passwordIsToken, true);
  assert.equal(report.observations.serverPublisher.providerNoCredentials, false);
  assert.equal(report.observations.serverPublisher.providerAutomaticReconnectConfigured, true);
  assert.equal(report.acceptance.sharedCurrentPublishReadback, false);
  assert.equal(report.acceptance.modelingNativeMqtt, false);
  assert.ok(report.blockers.length >= 3);
  assert.ok(report.missingInputs.some(item => /isolated broker/i.test(item)));
});

test('B04 audit defaults to source-only and writes exclusive private artifacts', async () => {
  const report = await auditB04();
  assert.equal(report.live.skipped, true);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b04-audit-'));
  try {
    const output = path.join(process.cwd(), '.artifacts', `b04-test-${Date.now()}`, 'report.json');
    const written = writePrivateAuditReport(output, report);
    assert.equal(written, output);
    assert.throws(() => writePrivateAuditReport(output, report), /EEXIST/);
    assert.throws(() => writePrivateAuditReport(path.join(root, 'report.json'), report),
      /inside \.artifacts/);
    const text = fs.readFileSync(output, 'utf8');
    assert.doesNotMatch(text, /EMQX_DASHBOARD__DEFAULT_PASSWORD|access_token|refresh_token|Bearer\s/i);
    fs.rmSync(path.dirname(output), { recursive: true, force: true });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('B04 audit source inventory contains exact byte hashes for the owned boundary', async () => {
  const report = await auditB04({ live: false });
  const byPath = new Map(report.sourceInventory.map(item => [item.path, item]));
  for (const relative of [
    'plm/deploy/compose/docker-compose-dev.yml',
    'plm/deploy/compose/docker-compose-modeling-native-candidate.yml',
    'plm-web/nginx-local.conf',
    'modelingweb/nginx-native.conf',
    'ibiz-app-hub/packages/runtime/src/service/mqtt/mqtt.service.ts',
    'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar',
  ]) {
    const item = byPath.get(relative);
    assert.ok(item);
    assert.equal(item.sha256, /^[a-f0-9]{64}$/.test(item.sha256) ? item.sha256 : '');
    assert.equal(item.bytes, fs.statSync(relative).size);
  }
});

