#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelRelative = 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling';
const providerRelative = 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const writePrivate = (file, value) => fs.writeFileSync(file, value, { flag: 'wx', mode: 0o600 });

async function hashFile(file) {
  const digest = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}

export async function inventoryM02Tree(root) {
  const entries = [];
  async function visit(relative) {
    const source = path.join(root, relative);
    const stat = fs.lstatSync(source);
    assert.equal(stat.isSymbolicLink(), false, 'Model input symlinks require separate review');
    assert.ok(stat.isDirectory() || stat.isFile(), 'Only regular files and directories are supported');
    const entry = { path: relative || '.', kind: stat.isDirectory() ? 'directory' : 'file',
      mode: stat.mode & 0o7777, uid: stat.uid, gid: stat.gid };
    if (stat.isFile()) Object.assign(entry, { bytes: stat.size, sha256: await hashFile(source) });
    entries.push(entry);
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(source).sort()) await visit(path.join(relative, child));
    }
  }
  await visit('');
  return entries;
}

export function compareM02Content(before, after) {
  const project = rows => new Map(rows.map(({ path: name, kind, bytes, sha256 }) =>
    [name, { kind, ...(kind === 'file' ? { bytes, sha256 } : {}) }]));
  const a = project(before);
  const b = project(after);
  return {
    added: [...b.keys()].filter(name => !a.has(name)).sort(),
    removed: [...a.keys()].filter(name => !b.has(name)).sort(),
    changed: [...a.keys()].filter(name => b.has(name) &&
      JSON.stringify(a.get(name)) !== JSON.stringify(b.get(name))).sort(),
  };
}

function run(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8', timeout: 30000,
    maxBuffer: 8 * 1024 * 1024 });
  assert.equal(result.status, 0, 'Read-only Docker input observation failed');
  return result.stdout;
}

export function m02BackupRuntimeIdentity(row) {
  return { id: row.Id, imageId: row.Image, startedAt: row.State.StartedAt,
    restartCount: row.RestartCount, configSha256: hash(json(row.Config)),
    hostConfigSha256: hash(json(row.HostConfig)),
    mountsSha256: hash(json([...row.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)))),
    networkSha256: hash(json(row.NetworkSettings.Networks)) };
}

export async function prepareM02CurrentInputBackup({ output }) {
  output = path.resolve(output);
  assert.equal(path.dirname(output), path.join(workspace, '.artifacts'));
  assert.match(path.basename(output), /^m02-current-input-backup-[A-Za-z0-9-]+$/);
  assert.equal(fs.existsSync(output), false, 'Preserve existing backup bundles');
  const before = JSON.parse(run(['inspect', 'modelingservice']))[0];
  assert.equal(before.Name, '/modelingservice');
  assert.equal(before.State.Running, true);
  const modelSource = path.join(workspace, modelRelative);
  const providerSource = path.join(workspace, providerRelative);
  for (const [target, source] of [['/app/model', modelSource],
    ['/ibizservicerunner-provider.jar', providerSource]]) {
    const mount = before.Mounts.find(row => row.Destination === target);
    assert.equal(mount?.Source, source);
    assert.equal(mount?.RW, false);
  }
  const env = Object.fromEntries(before.Config.Env.map(text => {
    const at = text.indexOf('=');
    return [text.slice(0, at), text.slice(at + 1)];
  }));
  assert.equal(env.IBIZ_SERVICEHUB_LOCALMODE, 'true');
  assert.equal(env.IBIZ_DEPLOYSYSTEMS_IBIZMODELING_MODELPATH, '/app/model');
  fs.mkdirSync(output, { mode: 0o700 });
  writePrivate(path.join(output, 'runtime.inspect.private.json'), json(before));
  const first = await inventoryM02Tree(modelSource);
  const modelBackup = path.join(output, 'model-current');
  fs.mkdirSync(modelBackup, { mode: 0o700 });
  for (const entry of first) {
    const destination = path.join(modelBackup, entry.path);
    if (entry.path === '.') continue;
    if (entry.kind === 'directory') fs.mkdirSync(destination, { mode: 0o700 });
    else {
      fs.copyFileSync(path.join(modelSource, entry.path), destination, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(destination, 0o600);
    }
  }
  const providerBackup = path.join(output, 'provider-current.jar');
  const providerBefore = await hashFile(providerSource);
  fs.copyFileSync(providerSource, providerBackup, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(providerBackup, 0o600);
  assert.equal(await hashFile(providerBackup), providerBefore);
  assert.equal(await hashFile(providerSource), providerBefore);
  const second = await inventoryM02Tree(modelSource);
  assert.deepEqual(second, first, 'Source metadata/content changed during the backup');
  const copied = await inventoryM02Tree(modelBackup);
  assert.deepEqual(compareM02Content(first, copied), { added: [], removed: [], changed: [] });
  const modelManifestBytes = json(first);
  writePrivate(path.join(output, 'model-current.manifest.private.json'), modelManifestBytes);
  const configuration = [];
  for (const dataId of ['servicehub-ibizmodelingservice', 'deploysystem-ibizmodeling',
    'deploysystem-ibizmodeling-ver']) {
    const url = `http://127.0.0.1:8848/nacos/v1/cs/configs?${new URLSearchParams({
      dataId, group: env.SPRING_CLOUD_NACOS_CONFIG_GROUP })}`;
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    const bytes = Buffer.from(await response.arrayBuffer());
    const file = `${dataId}.private.yaml`;
    writePrivate(path.join(output, file), bytes);
    const recheck = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    assert.equal(recheck.status, response.status);
    assert.equal(hash(Buffer.from(await recheck.arrayBuffer())), hash(bytes));
    configuration.push({ dataId, group: env.SPRING_CLOUD_NACOS_CONFIG_GROUP,
      status: response.status, bytes: bytes.length, sha256: hash(bytes), file,
      effectiveDeploymentConfigurationProven: false });
  }
  const observed = run(['exec', before.Id, 'sha256sum', '/app/model/PSSYSTEM.json',
    '/app/model/PSSYSSERVICEAPIS/ModelAPI.json',
    '/app/model/PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt', '/ibizservicerunner-provider.jar'])
    .trim().split('\n').map(line => line.split(/\s+/, 2));
  const expectedMounted = ['PSSYSTEM.json', 'PSSYSSERVICEAPIS/ModelAPI.json',
    'PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt'].map(name =>
    [first.find(row => row.path === name).sha256, `/app/model/${name}`]);
  assert.deepEqual(observed, [...expectedMounted, [providerBefore, '/ibizservicerunner-provider.jar']]);
  const oldPath = '.artifacts/runtime-inputs-all25-20261122-r1/report.json';
  const oldBytes = fs.readFileSync(path.join(workspace, oldPath));
  const oldReport = JSON.parse(oldBytes);
  const oldInput = oldReport.inputs.find(row => row.path === modelRelative);
  assert.ok(Array.isArray(oldInput?.entries));
  const comparison = compareM02Content(oldInput.entries, first);
  const after = JSON.parse(run(['inspect', before.Id]))[0];
  assert.deepEqual(m02BackupRuntimeIdentity(after), m02BackupRuntimeIdentity(before));
  const report = {
    contract: 'm02-complete-current-disk-input-backup-v1',
    generatedAt: new Date().toISOString(), status: 'PASS_COMPLETE_CURRENT_DISK_BACKUP_ONLY',
    generator: { path: 'scripts/prepare-m02-current-input-backup.mjs',
      sha256: hash(fs.readFileSync(fileURLToPath(import.meta.url))) },
    runtime: m02BackupRuntimeIdentity(before), runtimeUnchanged: true,
    model: { source: modelRelative, folder: 'model-current', files: first.filter(row => row.kind === 'file').length,
      bytes: first.reduce((sum, row) => sum + (row.bytes ?? 0), 0),
      manifest: 'model-current.manifest.private.json', manifestSha256: hash(modelManifestBytes),
      sourceTwoPassMetadataAndContentStable: true, copyContentVerified: true,
      originalOwnershipAndModesRecorded: true, copyModesPrivate: true },
    provider: { source: providerRelative, file: 'provider-current.jar',
      bytes: fs.statSync(providerBackup).size, sha256: providerBefore,
      mode: fs.statSync(providerSource).mode & 0o7777,
      uid: fs.statSync(providerSource).uid, gid: fs.statSync(providerSource).gid },
    configuration, mountedKeyFileReadback: observed,
    priorDiskObservation: { path: oldPath, sha256: hash(oldBytes), generatedAt: oldReport.generatedAt,
      atomicSnapshot: oldReport.atomicSnapshot, contentsFrozen: oldReport.contentsFrozen,
      modelContentDifference: comparison, loadedJvmByteEquivalenceProven: false },
    rollback: { executable: false, restores: 'Current disk model/provider bytes and recorded metadata only',
      oldLoadedJvmRuntimeRecoveryProven: false,
      requiredBeforeReload: [
        'Bind a previously known working complete model input to the currently loaded runtime, or explicitly review the recovery limitation.',
        'Review actual loaded deployment settings and every initialization/installData side effect.',
        'Bind a database recovery point if any initializer may write persistent data.',
        'Restore only the exact changed owned files and recheck all hashes before a reviewed standard reload.',
      ] },
    boundaries: { dockerMutation: false, networkChange: false, configWrite: false,
      sqlWrite: false, modelReload: false, loadedMemorySnapshot: false, parentAcceptance: false },
  };
  writePrivate(path.join(output, 'report.private.json'), json(report));
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3);
  const report = await prepareM02CurrentInputBackup({ output: process.argv[2] });
  console.log(JSON.stringify({ status: report.status, files: report.model.files,
    modelBytes: report.model.bytes, providerSha256: report.provider.sha256,
    diskChangesSincePriorObservation: report.priorDiskObservation.modelContentDifference,
    oldLoadedJvmRuntimeRecoveryProven: report.rollback.oldLoadedJvmRuntimeRecoveryProven }));
}
