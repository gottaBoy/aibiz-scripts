import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  BINDER_INPUT,
  MODEL_MANIFEST,
  OSS_BOUNDARY,
  PROVIDER_REPORT,
  PRODUCTION_RUNTIME,
  SOURCE_PATHS,
  TRANSACTION_EVIDENCE,
} from '../inspect-plm-full-startup-hooks.mjs';

test('full startup inspector pins six-fix provider, real transaction receipt, and sealed model inventory', () => {
  assert.equal(PROVIDER_REPORT.sha256,
    'e551e86accffee81336856a23c4df1d66095b1753fb1da2f024c53ce239a4aab');
  assert.equal(PROVIDER_REPORT.candidateSha256,
    'bfddc5e6c022b8905b7a1e28c38e5ba999a5b24cdca3c871542611e3913263cd');
  assert.equal(TRANSACTION_EVIDENCE.observerSha256,
    '4965431df8b4edc90d7c8510d7ebd33a49a7503645fad7e8215e20a4eb257211');
  assert.equal(TRANSACTION_EVIDENCE.nativeReportSha256,
    '09a3b64e2485117986ab7ee03e0ea81f5a7550eebad24a7128bb01218b641f0b');
  assert.equal(BINDER_INPUT.sha256,
    '0caa95335d292e0acd199336bf80087f44a53b7587e378b2dc39c39b6cea9b0f');
  assert.equal(PRODUCTION_RUNTIME.className,
    'cn.ibizlab.runner.servicerunner.runtime.SystemRuntime');
  assert.equal(MODEL_MANIFEST.files, 13725);
  assert.ok(SOURCE_PATHS.includes(
    'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/SystemRuntime.java'));
});

test('startup order preserves install phases and keeps installData conditional', () => {
  const source = fs.readFileSync(new URL('../inspect-plm-full-startup-hooks.mjs', import.meta.url), 'utf8');
  assert.match(source, /SystemRuntime\.onStart: DB schemes/);
  assert.match(source, /SystemRuntime\.onStart: system utilities/);
  assert.match(source, /conditionalAtServiceHubRegistration/);
  assert.match(source, /full-startup/);
});

test('inspector is read-only and cannot claim full startup acceptance', () => {
  const source = fs.readFileSync(new URL('../inspect-plm-full-startup-hooks.mjs', import.meta.url), 'utf8');
  assert.match(source, /preparedNotDeployed: true/);
  assert.match(source, /databaseWrites: 0/);
  assert.match(source, /sharedCacheOperations: 0/);
  assert.match(source, /fullStartupAccepted: false/);
  assert.equal(/docker.*(?:create|recreate|restart|pull|stop|rm)/.test(source), false);
});

test('the bounded BI observation is explicitly classified and covers all 11 cubes', () => {
  const source = fs.readFileSync(new URL('../inspect-plm-full-startup-hooks.mjs', import.meta.url), 'utf8');
  assert.match(source, /PASS-CONTROLLED-BI-BASE-CLASS-INIT-INSTALL-UNINSTALL/);
  assert.match(source, /assert\.equal\(parsed\.cubeCount, 11\)/);
  assert.match(source, /SysBISchemeRuntime/);
  assert.match(source, /setUpdateSchema\(false\)/);
});

test('production runtime probe uses Binder settings, actual subclass and enforced limits', () => {
  const source = fs.readFileSync(new URL('../inspect-plm-full-startup-hooks.mjs', import.meta.url), 'utf8');
  assert.match(source, /PASS-REAL-BINDER-EFFECTIVE-SETTINGS/);
  assert.match(source, /cn\.ibizlab\.runner\.servicerunner\.runtime\.SystemRuntime/);
  assert.match(source, /MemoryMax=4G/);
  assert.match(source, /MemorySwapMax=0/);
  assert.match(source, /CPUQuota=200%/);
  assert.match(source, /TasksMax=1024/);
  assert.match(source, /pluginRegistryResolutionAttempted/);
  assert.match(source, /productionServiceHubSingletonInstalled/);
  assert.match(source, /sysSFPluginRuntimeMap/);
  assert.match(source, /PASS-ACTUAL-PRODUCTION-SERVICERUNTIME-INIT-ONSTART/);
});

test('OSS boundary audit binds retained classes and model-input diagnosis without startup rerun', () => {
  const source = fs.readFileSync(new URL('../inspect-plm-full-startup-hooks.mjs', import.meta.url), 'utf8');
  assert.equal(OSS_BOUNDARY.ossClassSha256,
    '61794138fdbd5f4f3a47e06e2d234a7ee91e49801b525710a7c21dd56735286c');
  assert.equal(OSS_BOUNDARY.cloudClientClassSha256,
    'e4ec56a07b5bc3a037da17f2a35ea3f9e9dded2337d2163c85469616e0012ba9');
  assert.match(source, /PASS-OSS-BOUNDARY-CLASS-FACTORY-AND-MODEL-EVIDENCE/);
  assert.match(source, /PSSysUtil USER:CLOUDCLIENT/);
  assert.match(source, /PSSysUtil USER:OSS/);
  assert.match(source, /fullStartupRerun: false/);
  assert.match(source, /--oss-boundary/);
});

test('startup receipt keeps explicit unresolved gates', () => {
  const source = fs.readFileSync(new URL('../inspect-plm-full-startup-hooks.mjs', import.meta.url), 'utf8');
  for (const gate of [
    'SystemRuntime.onStart DB/module/template/BI/utility installs after the onInit gate',
    'all three DB schemes with per-scheme schema flags',
    'extension module install/uninstall',
    'listener/thread-pool/file/cache initialization',
    'actual production subclass',
  ]) assert.match(source, new RegExp(gate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});
