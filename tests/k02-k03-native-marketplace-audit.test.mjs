import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildReport, markdown } from '../k02-k03-native-marketplace-audit.mjs';

test('binds current native marketplace source bytes and method signatures', () => {
  const report = buildReport();
  assert.equal(report.bindings.length, 22);
  for (const binding of report.bindings) {
    assert.match(binding.sha256, /^[0-9a-f]{64}$/);
    assert.ok(binding.signature.length > 0);
    assert.ok(binding.gitHead === null || /^[0-9a-f]{40}$/.test(binding.gitHead));
  }
  assert.equal(report.bindings.find((item) => item.id === 'cloud-extension-client').repo, 'ibiz-service-hub');
  assert.equal(report.bindings.find((item) => item.id === 'extension-gateway-route').repo, 'modelingservice');
  assert.equal(report.bindings.find((item) => item.id === 'modelingweb-market-config').repo, 'modelingweb');
  assert.equal(report.bindings.find((item) => item.id === 'plm-service-api-model').repo, 'plm');
});

test('reports reusable native registration, merge, build and reload paths', () => {
  const report = buildReport();
  const client = report.bindings.find((item) => item.id === 'cloud-extension-client');
  const install = report.bindings.find((item) => item.id === 'market-function-service');
  const version = report.bindings.find((item) => item.id === 'market-version-service');
  const runtime = report.bindings.find((item) => item.id === 'runtime-reload');
  assert.equal(client.signature, 'V2System getSystem(@PathVariable("key") String key);');
  assert.equal(install.signature, 'protected Object doInstall(PSCorePrdFunc m) throws Exception');
  assert.equal(version.signature, 'public Object createMergeVersion(PSCorePrdVer m) throws Exception');
  assert.equal(runtime.signature, 'public void reloadExtension(String strExtensionId)');
  assert.match(report.findings.K02.reusablePath.join('\n'), /V2SystemMerge/);
  assert.match(report.findings.K02.routeOptions.join('\n'), /superuser/);
});

test('keeps K03 rollback and execution boundaries explicit', () => {
  const report = buildReport();
  assert.equal(report.findings.K03.classification, 'OPEN-NATIVE-UPDATE-ROLLBACK-ENTRY-PARTIAL');
  assert.match(report.findings.K03.missingOrUnsafeForClosure.join('\n'), /no method named rollback/i);
  assert.equal(report.executionBoundary.nativeMarketplaceRegistration, false);
  assert.equal(report.executionBoundary.nativeOSSUpload, false);
  assert.equal(report.executionBoundary.nativeUpdate, false);
  assert.equal(report.executionBoundary.nativeRollback, false);
  assert.equal(report.executionBoundary.nativeRuntimeReload, false);
  assert.equal(report.executionBoundary.realMarketplaceAcceptance, false);
  const packageReceipt = report.receipts.find((item) => item.path.includes('real-marketplace-package'));
  assert.equal(packageReceipt.nativeMarketplaceAcceptance, false);
  const offlineReceipt = report.receipts.find((item) => item.path.includes('offline-implementation'));
  assert.equal(offlineReceipt.nativeMarketplaceAcceptance, false);
});

test('renders a reviewable report without network or mutation hooks', () => {
  const report = buildReport();
  const output = markdown(report);
  assert.match(output, /K02\/K03 Native Marketplace Audit/);
  assert.match(output, /ICloudExtensionClient\.java/);
  assert.match(output, /PSCorePrdFuncRTService\.java/);
  assert.match(output, /nativeMarketplaceRegistration.*false/);
});
