#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
export const runtimeContainerId = '70327c269425370bed8648bcaa90feadf441ff7a6c5f75b975889cf4c5416612';
const imageId = 'sha256:027de06a1f8d8d5e44e17b849d44d39a421c6fe0787433b5e229ba00655ca99c';
export const runtimeAssetPaths = Object.freeze({
  vue3Util: 'extras/js/@ibiz-template/vue3-util/index.system.min.js',
  runtime: 'extras/js/@ibiz-template/runtime/index.system.min.js',
  lifecycle: 'extras/js/@ibiz-template/runtime/lifecycle-529c247dced450f2/index.system.min.js',
});
const targets = Object.values(runtimeAssetPaths).map(relative => `/dist/${relative}`);
const baseUrl = 'http://127.0.0.1:30250/ibizplm-plmweb/';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const statFormat = '%d:%i:%u:%g:%a:%s';
const contract = 'aibiz-existing-plm-vue3-util-readonly-v2';

export function refuseRuntimeMutation(command) {
  const error = new Error(`Runtime mutation command "${command ?? '(default)'}" is retired; use the reviewed deployment executor with a new sealed candidate.`);
  error.code = 'ERR_RUNTIME_MUTATION_RETIRED';
  throw error;
}

export function runtimeAssetMode(value) {
  assert.equal(typeof value, 'string');
  assert.match(value, /^[0-7]{3,4}$/, 'File mode must be an octal string');
  const bits = Number.parseInt(value, 8);
  assert.ok(bits <= 0o7777);
  return { bits, mode: bits.toString(8).padStart(3, '0') };
}

export function parseRuntimeAssetMetadata(raw, bytes) {
  assert.ok(Buffer.isBuffer(bytes));
  const fields = raw.toString('utf8').trim().split(':');
  assert.equal(fields.length, 6);
  for (const index of [0, 1, 2, 3, 5]) assert.match(fields[index], /^\d+$/);
  assert.equal(Number(fields[5]), bytes.length);
  return { device: fields[0], inode: fields[1], uid: fields[2], gid: fields[3],
    mode: runtimeAssetMode(fields[4]).mode, bytes: bytes.length, sha256: digest(bytes) };
}

export function validateReadOnlyRuntimeDockerArgs(args) {
  assert.ok(Array.isArray(args));
  if (args.length === 2 && args[0] === 'inspect' && args[1] === runtimeContainerId) return;
  assert.equal(args[0], 'exec');
  assert.equal(args[1], runtimeContainerId);
  assert.ok(
    (args.length === 4 && args[2] === 'cat' && targets.includes(args[3])) ||
    (args.length === 6 && args[2] === 'stat' && args[3] === '-c' &&
      args[4] === statFormat && targets.includes(args[5])),
    'Only exact runtime inspect, stat and cat commands are allowed',
  );
}

export function readOnlyRuntimeDocker(args, execute = execFileSync) {
  validateReadOnlyRuntimeDockerArgs(args);
  return Buffer.from(execute('docker', args, { timeout: 15_000, maxBuffer: 64 * 1024 * 1024 }));
}

function runtimeWitness(value) {
  assert.equal(value.Id, runtimeContainerId);
  assert.equal(value.Image, imageId);
  assert.equal(value.Name, '/plmweb');
  assert.equal(value.State.Status, 'running');
  const mounts = [...value.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination));
  for (const [source, destination] of [
    ['plm-web/dist', '/opt/aibiz/local-dist'],
    ['plm-web/public/plugins', '/opt/aibiz/local-plugins'],
    ['plm/model', '/app/model'],
  ]) {
    const rows = mounts.filter(row => row.Destination === destination);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].Type, 'bind');
    assert.equal(rows[0].Source, path.join(workspace, source));
    assert.equal(rows[0].RW, false);
  }
  return { id: value.Id, image: value.Image, startedAt: value.State.StartedAt,
    restartCount: value.RestartCount, configurationSha256: digest(json(value.Config)),
    mountsSha256: digest(json(mounts)) };
}

export async function inspectExistingRuntimeAsset(relative, {
  dockerRead = readOnlyRuntimeDocker,
  httpGet = async url => {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
    return { status: response.status, bytes: Buffer.from(await response.arrayBuffer()) };
  },
} = {}) {
  assert.ok(Object.values(runtimeAssetPaths).includes(relative));
  const target = `/dist/${relative}`;
  const inspect = () => runtimeWitness(JSON.parse(dockerRead(['inspect', runtimeContainerId]))[0]);
  const before = inspect();
  const metadata = dockerRead(['exec', runtimeContainerId, 'stat', '-c', statFormat, target]);
  const bytes = dockerRead(['exec', runtimeContainerId, 'cat', target]);
  assert.deepEqual(dockerRead(['exec', runtimeContainerId, 'stat', '-c', statFormat, target]), metadata,
    'Runtime asset changed while being read');
  const current = parseRuntimeAssetMetadata(metadata, bytes);
  const response = await httpGet(new URL(relative, baseUrl).href);
  assert.equal(response.status, 200);
  assert.deepEqual(response.bytes, bytes, 'HTTP and container runtime bytes differ');
  assert.deepEqual(dockerRead(['exec', runtimeContainerId, 'stat', '-c', statFormat, target]), metadata,
    'Runtime asset metadata changed during HTTP readback');
  assert.deepEqual(inspect(), before, 'Container identity or lifetime changed during observation');
  return { contract, status: 'OBSERVED-READONLY-NOT-FUNCTIONALLY-ACCEPTED',
    runtime: before, target: { relative, path: target, current },
    http: { status: response.status, bytes: bytes.length, sha256: digest(bytes) },
    sharedOutputChanged: false, functionalAcceptance: false, sourceEquivalenceClaimed: false,
    restartRequests: 0, imagePullRequests: 0, containerCreateRequests: 0 };
}

function regularRead(filename, privateFile = false) {
  assert.equal(fs.realpathSync(filename), filename);
  const before = fs.lstatSync(filename);
  assert.ok(before.isFile() && before.nlink === 1);
  if (privateFile) assert.ok(before.uid === process.geteuid() && (before.mode & 0o077) === 0);
  const bytes = fs.readFileSync(filename);
  const after = fs.lstatSync(filename);
  for (const key of ['dev', 'ino', 'mtimeMs', 'ctimeMs', 'size']) assert.equal(after[key], before[key]);
  return bytes;
}

function sourceSeal() {
  return [
    'scripts/deploy-existing-plm-vue3-util-runtime.mjs',
    'ibiz-app-hub/packages/vue3-util/src/panel-component/single-data-container/single-data-container.controller.ts',
    'ibiz-app-hub/packages/vue3-util/src/panel-component/multi-data-container/multi-data-container.controller.ts',
    'ibiz-app-hub/packages/vue3-util/src/panel-component/multi-data-container-raw/multi-data-container-raw.controller.ts',
  ].map(relative => ({ path: relative, sha256: digest(regularRead(path.join(workspace, relative))) }));
}

function candidateDirectory(directory, mustBeNew = false) {
  assert.equal(typeof directory, 'string');
  const resolved = path.resolve(directory);
  assert.equal(path.dirname(resolved), artifacts);
  assert.match(path.basename(resolved), /^vue3-util-runtime-prepare-[a-z0-9-]+$/);
  for (let current = artifacts; ; current = path.dirname(current)) {
    const stat = fs.lstatSync(current);
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink());
    if (current === path.dirname(current)) break;
  }
  if (mustBeNew) assert.equal(fs.existsSync(resolved), false);
  else assert.equal(fs.realpathSync(resolved), resolved);
  return resolved;
}

async function prepare(directory, dependencies) {
  const output = candidateDirectory(directory, true);
  const sources = sourceSeal();
  const candidate = regularRead(path.join(workspace, 'plm-web/dist', runtimeAssetPaths.vue3Util));
  const observation = await inspectExistingRuntimeAsset(runtimeAssetPaths.vue3Util, dependencies);
  assert.deepEqual(sourceSeal(), sources);
  fs.mkdirSync(output, { mode: 0o700 });
  fs.writeFileSync(path.join(output, 'candidate.private.js'), candidate, { flag: 'wx', mode: 0o600 });
  const plan = { contract, status: 'PREPARED-READONLY-NOT-DEPLOYABLE', sources, observation,
    candidate: { path: 'candidate.private.js', bytes: candidate.length, sha256: digest(candidate) },
    sharedOutputChanged: false, executableMutationToolProvided: false,
    inputClosureClaimed: false, functionalAcceptance: false };
  const bytes = json(plan);
  fs.writeFileSync(path.join(output, 'plan.private.json'), bytes, { flag: 'wx', mode: 0o600 });
  return { status: plan.status, directory: output, planSha256: digest(bytes), sharedOutputChanged: false };
}

async function observe(directory, expectedSha256, dependencies) {
  const output = candidateDirectory(directory);
  assert.match(expectedSha256 ?? '', /^[a-f0-9]{64}$/);
  const bytes = regularRead(path.join(output, 'plan.private.json'), true);
  assert.equal(digest(bytes), expectedSha256);
  const plan = JSON.parse(bytes);
  assert.equal(plan.contract, contract, 'Historical mutation plans cannot authorize this observer');
  assert.equal(plan.status, 'PREPARED-READONLY-NOT-DEPLOYABLE');
  assert.deepEqual(sourceSeal(), plan.sources);
  const candidate = regularRead(path.join(output, 'candidate.private.js'), true);
  assert.equal(candidate.length, plan.candidate.bytes);
  assert.equal(digest(candidate), plan.candidate.sha256);
  const result = await inspectExistingRuntimeAsset(runtimeAssetPaths.vue3Util, dependencies);
  assert.deepEqual(result.runtime, plan.observation.runtime);
  return { ...result, planSha256: expectedSha256,
    matchesPreparedCandidate: result.target.current.sha256 === plan.candidate.sha256 };
}

export async function main(argv = process.argv.slice(2), dependencies) {
  const [command, directory, expectedSha256] = argv;
  if (command === 'prepare' && argv.length === 2) return prepare(directory, dependencies);
  if (command === 'observe' && argv.length === 3) return observe(directory, expectedSha256, dependencies);
  return refuseRuntimeMutation(command);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then(report => console.log(JSON.stringify(report)))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
