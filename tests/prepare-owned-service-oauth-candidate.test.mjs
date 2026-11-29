import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import {
  CONFIG_PATHS, JAR_PATHS, RECEIPT_PATHS, SOURCE_PATHS,
  buildCandidateRequestPlan, buildOwnedServiceOAuthCandidate,
  negativeControls, writeOwnedServiceOAuthCandidate,
} from '../prepare-owned-service-oauth-candidate.mjs';

const root = resolve(new URL('../..', import.meta.url).pathname);

test('source-bound candidate observes native registration, Cloud grant, bridge and current PASSWORD gap', () => {
  const report = buildOwnedServiceOAuthCandidate({ root, env: {} });
  assert.equal(report.status, 'CANDIDATE_BLOCKED_NO_PRIVATE_OWNED_CLOUD_CLIENT');
  assert.equal(report.localImplementation.model.authMode, 'PASSWORD');
  assert.equal(report.localImplementation.nativeRegistration.create.path, '/oauth_client_details');
  assert.equal(report.localImplementation.nativeRegistration.recommendedGrant, 'client_credentials');
  assert.equal(report.localImplementation.nativeRegistration.recommendedScope, 'all');
  assert.equal(report.localImplementation.nativeRegistration.physicalDelete, true);
  assert.equal(report.localImplementation.cloudToken.path, '/uaa/oauth/token');
  assert.equal(report.localImplementation.cloudToken.clientMustHaveApiuser, true);
  assert.equal(report.localImplementation.serviceBridge.prefix, 'oauth__');
  assert.equal(report.currentConfiguration.privateServiceOAuthInput.status, 'absent');
  assert.equal(report.claims.realNativeCloudHttpExecuted, false);
  assert.equal(report.claims.fullA04HttpAcceptance, false);
  assert.ok(report.blockers.some(value => /nativeApiRoleCount=0/.test(value)));
  assert.ok(report.sourceBindings.every(binding => binding.exists));
  assert.ok(report.jarBindings.every(binding => binding.exists));
});

test('historical receipts are metadata-only and never expose credentials or token values', () => {
  const report = buildOwnedServiceOAuthCandidate({ root, env: {} });
  const serialized = JSON.stringify(report);
  assert.doesNotMatch(serialized, /123456|aibizhi|private-service-secret/i);
  assert.equal(report.historicalReceipts.existingServiceOAuth.fullA04Acceptance, false);
  assert.equal(report.historicalReceipts.existingServiceClassification.services.length, 2);
  assert.ok(report.historicalReceipts.nativeClientFinal.status.startsWith('PASS_NATIVE_CLIENT_'));
});

test('candidate plan and negative controls remain bounded to a future owned run', () => {
  const plan = buildCandidateRequestPlan();
  assert.deepEqual(plan.map(row => row.id), [
    'registration', 'registration-readback', 'cloud-token', 'wrong-basic',
    'downstream-userinfo', 'natural-expiry', 'registration-delete', 'post-delete-token',
  ]);
  assert.equal(plan.filter(row => row.writesSharedState).length, 2);
  assert.ok(plan.every(row => !JSON.stringify(row).includes('aibizhi')));
  const controls = negativeControls();
  assert.ok(controls.some(row => row.id === 'missing-api-role'));
  assert.ok(controls.some(row => row.id === 'late-revocation-check'));
  assert.ok(controls.some(row => row.id === 'logout-is-not-client-revoke'));
});

test('partial private service input stays fail-closed and no value is persisted', () => {
  const report = buildOwnedServiceOAuthCandidate({
    root, env: { AIBIZ_OAUTH_CLIENT_ID: 'owned-id' },
  });
  assert.equal(report.currentConfiguration.privateServiceOAuthInput.status, 'partial-and-refused');
  assert.equal(report.currentConfiguration.privateServiceOAuthInput.exchangePermittedByThisPlan, false);
  assert.doesNotMatch(JSON.stringify(report), /owned-id/);
});

test('receipt writer is immutable and confined to scripts/records', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'a04-owned-service-oauth-'));
  try {
    for (const path of Object.values(SOURCE_PATHS)) {
      const destination = join(workspace, path);
      const parent = destination.slice(0, destination.lastIndexOf('/'));
      mkdirSync(parent, { recursive: true });
      writeFileSync(destination, '{}\n');
    }
    const report = { status: 'test' };
    const output = 'scripts/records/a04-owned-service-oauth-test.json';
    const binding = writeOwnedServiceOAuthCandidate(report, { root: workspace, output });
    assert.equal(JSON.parse(readFileSync(binding.path, 'utf8')).status, 'test');
    assert.throws(() => writeOwnedServiceOAuthCandidate(report, { root: workspace, output }));
    assert.throws(() => writeOwnedServiceOAuthCandidate(report, {
      root: workspace, output: '/tmp/a04-owned-service-oauth.json',
    }));
  } finally { rmSync(workspace, { recursive: true, force: true }); }
});

test('source and config path sets include provider configs, native source, JARs and historical receipts', () => {
  assert.ok(Object.values(CONFIG_PATHS).some(path => path.includes('nacos-configs')));
  assert.ok(Object.values(SOURCE_PATHS).some(path => path.includes('OauthClientDetails')));
  assert.ok(Object.values(JAR_PATHS).every(path => path.endsWith('.jar')));
  assert.ok(Object.values(RECEIPT_PATHS).every(path => path.endsWith('report.private.json')));
});
