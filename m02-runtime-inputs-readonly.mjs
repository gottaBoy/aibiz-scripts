#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelRoot = path.join(workspace,
  'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling');
const provider = path.join(workspace, 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const docker = args => {
  const result = spawnSync('docker', args, { encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024 });
  assert.equal(result.status, 0, 'Read-only Docker observation failed');
  return result.stdout;
};
const identity = container => ({
  id: container.Id, imageId: container.Image, startedAt: container.State.StartedAt,
  restartCount: container.RestartCount, running: container.State.Running,
  mounts: container.Mounts.map(({ Type, Source, Destination, RW }) => ({ Type, Source, Destination, RW })),
});

export async function collectM02RuntimeInputs({ output }) {
  output = path.resolve(output);
  assert.ok(output.startsWith(path.join(workspace, '.artifacts/m02-runtime-inputs-')));
  assert.equal(fs.existsSync(output), false, 'Preserve prior read-only receipts');
  const before = JSON.parse(docker(['inspect', 'modelingservice']))[0];
  assert.equal(before.Name, '/modelingservice');
  assert.equal(before.State.Running, true);
  const mount = target => before.Mounts.find(item => item.Destination === target);
  assert.equal(mount('/app/model')?.Source, modelRoot);
  assert.equal(mount('/app/model')?.RW, false);
  assert.equal(mount('/ibizservicerunner-provider.jar')?.Source, provider);
  assert.equal(mount('/ibizservicerunner-provider.jar')?.RW, false);
  const selectedNames = ['IBIZ_SERVICEHUB_ID', 'IBIZ_SERVICEHUB_LOCALMODE',
    'IBIZ_DEPLOYSYSTEMS_IBIZMODELING_MODELPATH', 'IBIZ_DEPLOYSYSTEMS_IBIZMODELING_EXTENSION',
    'IBIZ_SERVICEHUB_INITMODE', 'SYSTEM_MODEL_PROFILE', 'SPRING_CLOUD_NACOS_CONFIG_GROUP'];
  const env = Object.fromEntries(before.Config.Env.map(text => {
    const position = text.indexOf('=');
    return [text.slice(0, position), text.slice(position + 1)];
  }).filter(([key]) => selectedNames.includes(key)));
  assert.equal(env.IBIZ_DEPLOYSYSTEMS_IBIZMODELING_MODELPATH, '/app/model');
  assert.equal(env.IBIZ_SERVICEHUB_LOCALMODE, 'true');
  const local = {
    modelApiSha256: hash(fs.readFileSync(path.join(modelRoot, 'PSSYSSERVICEAPIS/ModelAPI.json'))),
    systemModelSha256: hash(fs.readFileSync(path.join(modelRoot, 'PSSYSTEM.json'))),
    providerSha256: hash(fs.readFileSync(provider)),
  };
  const observed = docker(['exec', before.Id, 'sha256sum',
    '/app/model/PSSYSSERVICEAPIS/ModelAPI.json', '/app/model/PSSYSTEM.json', '/ibizservicerunner-provider.jar'])
    .trim().split('\n').map(line => line.split(/\s+/, 2));
  assert.deepEqual(observed, [
    [local.modelApiSha256, '/app/model/PSSYSSERVICEAPIS/ModelAPI.json'],
    [local.systemModelSha256, '/app/model/PSSYSTEM.json'],
    [local.providerSha256, '/ibizservicerunner-provider.jar'],
  ]);
  const configuration = [];
  for (const dataId of ['servicehub-ibizmodelingservice', 'deploysystem-ibizmodeling',
    'deploysystem-ibizmodeling-ver']) {
    const response = await fetch(`http://127.0.0.1:8848/nacos/v1/cs/configs?${
      new URLSearchParams({ dataId, group: env.SPRING_CLOUD_NACOS_CONFIG_GROUP })}`,
    { signal: AbortSignal.timeout(10000) });
    const bytes = Buffer.from(await response.arrayBuffer());
    configuration.push({ dataId, status: response.status, bytes: bytes.length, sha256: hash(bytes),
      usedAsCurrentModelSource: false });
  }
  const after = JSON.parse(docker(['inspect', before.Id]))[0];
  assert.deepEqual(identity(after), identity(before), 'Container lifecycle or mounts changed during observation');
  const report = {
    contract: 'm02-current-mounted-inputs-readonly-v1', generatedAt: new Date().toISOString(),
    status: 'PASS_MOUNTED_INPUT_BYTES_ONLY', runtime: identity(before), env, local,
    configuration, runtimeUnchanged: true,
    boundaries: { readsOnly: true, sqlWriteCount: 0, modelReload: false, providerChanged: false,
      appHttpRequests: 0, nativeScopeAcceptance: false, liveObjectOriginVerified: false,
      note: 'Mounted file hashes and the sealed JAR are observed; the JVM object registry is not refreshed or introspected.' },
  };
  fs.mkdirSync(output, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
    { flag: 'wx', mode: 0o600 });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3, 'Pass a fresh private output directory');
  const report = await collectM02RuntimeInputs({ output: process.argv[2] });
  console.log(JSON.stringify({ status: report.status, runtimeUnchanged: report.runtimeUnchanged,
    modelApiSha256: report.local.modelApiSha256, providerSha256: report.local.providerSha256 }));
}
