#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PinnedDirectories, readPinnedFile } from './native-candidate-files.mjs';
import { measureRuntimePath } from './runtime-input-manifest.mjs';

const workspaceDefault = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const imagePattern = /^sha256:[a-f0-9]{64}$/;
const commitPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const lockPath = 'scripts/records/aibiz-runtime-images-20261113.compose.json';
const retentionPath = 'scripts/records/aibiz-image-retention-20261113.json';
const sourceLimits = Object.freeze({ maxBytes: 512 * 1024 ** 2, maxEntries: 100000 });
const runtimeLimits = Object.freeze({ maxBytes: 2 * 1024 ** 3, maxEntries: 150000 });
const omittedParts = new Set(['.git', '.artifacts', 'node_modules', 'target', 'coverage']);
const cliBuild = '.artifacts/native-cli-source-build/build-2b86c020-aa9a-4c8c-9245-a8620bff240d';
const implementationPaths = [
  'scripts/d03-version-runtime-audit.mjs', 'scripts/native-candidate-files.mjs',
  'scripts/runtime-input-manifest.mjs', 'scripts/audit-aibiz-docker-inventory.mjs',
  'scripts/harness-required-source-gates.mjs',
];

export const COMPONENTS = Object.freeze([
  { id: 'uaa-standalone', path: 'standalone-uaa', services: ['ibizlab-uaa-api'],
    origin: 'maintained-reconstruction', generation: ['standalone-uaa/provenance.json', 'standalone-uaa/tools/build.mjs'] },
  { id: 'task', path: 'task7', services: ['task'], origin: 'recovered-source',
    generation: ['task7/SAPAAS/resources/classes/build.xml', 'task7/Dockerfile.source'] },
  { id: 'modeling-backend', path: 'ibiz-service-hub', services: ['modelingservice'],
    generation: ['ibiz-service-hub/pom.xml'] },
  { id: 'plm-backend', path: 'plm/backend', services: ['plmservice'],
    generation: ['plm/backend/pom.xml', 'plm/model/PSSYSTEM.json'] },
  { id: 'allinone', path: 'ibiz-service-hub/ibiz-ebsx-runtime', services: ['ibiz-ebsx-allinone'],
    generation: ['ibiz-service-hub/ibiz-ebsx-runtime/pom.xml'] },
  { id: 'gateway', path: 'ibiz-service-hub/ibiz-ebsx-gateway', services: ['ibiz-ebsx-gateway'],
    generation: ['ibiz-service-hub/ibiz-ebsx-gateway/pom.xml'] },
  { id: 'plm-frontend', path: 'plm-web', services: ['plmweb'],
    generation: ['plm-web/package.json', 'plm-web/tools/build-local-ibiz-plugins.mjs', 'plm/model/PSSYSTEM.json'] },
  { id: 'modeling-frontend', path: 'modelingweb/app',
    services: ['modelingweb', 'modelingweb-candidate-central', 'modelingweb-candidate-modeldesign'],
    generation: ['modelingweb/app/package.json', 'modelingweb/app/vite.config.ts'] },
  { id: 'app-framework', path: 'ibiz-app-hub', services: [], consumers: ['plmweb', 'modelingweb'],
    generation: ['ibiz-app-hub/package.json', 'ibiz-app-hub/pnpm-lock.yaml'] },
  { id: 'modeling-plugins', path: 'modelingweb/local-plugins', services: ['modeling-plugins'],
    generation: ['modelingweb/app/package.json', 'modelingweb/app/scripts/modeling-plugins.mjs'] },
  { id: 'runtime-model', path: 'modelingweb/local-plugins/runtime-model-next', services: [],
    consumers: ['modelingweb', 'modelingweb-candidate-central', 'modelingweb-candidate-modeldesign'],
    origin: 'local-replacement',
    generation: ['modelingweb/local-plugins/runtime-model-next/package.json',
      'modelingweb/local-plugins/runtime-model-next/stencil.config.ts'] },
  { id: 'native-cli', path: `${cliBuild}/source`, services: [], origin: 'materialized-source',
    generation: [`${cliBuild}/report.json`, `${cliBuild}/source/package.json`] },
]);

export const SERVICES = Object.freeze([
  ['ibizlab-uaa-api', 'ibizlab-uaa-api'], ['task', 'task'], ['modelingservice', 'modelingservice'],
  ['plmservice', 'plmservice'], ['ibiz-ebsx-allinone', 'ibiz-ebsx-allinone'],
  ['ibiz-ebsx-gateway', 'ibiz-ebsx-gateway'], ['plmweb', 'plmweb'], ['modelingweb', 'modelingweb'],
  ['modeling-plugins', 'modeling-plugins'], ['nacos', 'nacos'],
  ['modelingweb-candidate-central', 'compose-modelingweb-candidate-central-1'],
  ['modelingweb-candidate-modeldesign', 'compose-modelingweb-candidate-modeldesign-1'],
].map(([service, container]) => Object.freeze({ service, container })));

export function safePath(workspace, path) {
  assert.ok(typeof path === 'string' && path && !isAbsolute(path)
    && !/[:\\\x00-\x1f\x7f]/.test(path)
    && path.split('/').every(part => part && part !== '.' && part !== '..'), 'UNSAFE_PATH');
  const absolute = resolve(workspace, path);
  assert.equal(relative(resolve(workspace), absolute), path, 'UNSAFE_PATH');
  return absolute;
}

function errorCode(error) {
  if (/UNSAFE_PATH/.test(error?.message || '')) return 'UNSAFE_PATH';
  if (['ENOENT', 'ENOTDIR'].includes(error?.code)) return 'INPUT_ABSENT';
  if (error?.code === 'EACCES') return 'INPUT_UNREADABLE';
  if (/budget/i.test(error?.message || '')) return 'BUDGET_EXCEEDED';
  if (/symlink|directory changed|descriptor changed/i.test(error?.message || '')) return 'UNSAFE_OR_CHANGED_PATH';
  if (/changed|differ|drift/i.test(error?.message || '')) return 'INPUT_DRIFT';
  return 'INPUT_CONTRACT_FAILED';
}

function attempt(run) {
  try { return { status: 'proven', value: run() }; }
  catch (error) {
    const code = errorCode(error);
    return { status: code === 'INPUT_DRIFT' ? 'contradiction' : 'missing', code };
  }
}

function read(workspace, path) {
  const absolute = safePath(workspace, path);
  const directories = new PinnedDirectories();
  try {
    return readPinnedFile(directories, directories.open(dirname(absolute)), basename(absolute)).data;
  } finally { directories.close(); }
}

function git(repository, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, { GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', LC_ALL: 'C' });
  return execFileSync('git', ['-C', repository, '-c', 'core.fsmonitor=false', ...args], {
    env, timeout: 30000, maxBuffer: 64 * 1024 ** 2, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function repositoryFor(workspace, source) {
  const directories = new PinnedDirectories();
  try { directories.open(source); } finally { directories.close(); }
  for (let current = source; current !== workspace; current = dirname(current)) {
    if (!fs.existsSync(join(current, '.git'))) continue;
    assert.equal(resolve(git(current, ['rev-parse', '--show-toplevel']).toString().trim()), current);
    return current;
  }
  return null;
}

function gitState(repository, prefix) {
  const head = git(repository, ['rev-parse', 'HEAD']).toString().trim();
  const tree = git(repository, ['rev-parse', 'HEAD^{tree}']).toString().trim();
  assert.match(head, commitPattern);
  assert.match(tree, commitPattern);
  const status = git(repository, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  const scopeStatus = git(repository, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', prefix]);
  const names = args => git(repository, [...args, '-z', '--', prefix]).toString().split('\0').filter(Boolean);
  const tracked = names(['ls-files', '--cached']);
  const untracked = names(['ls-files', '--others', '--exclude-standard']);
  const ignored = names(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory']);
  return { head, tree, dirty: !!status.length, statusSha256: sha256(status),
    scopeDirty: !!scopeStatus.length, scopeStatusSha256: sha256(scopeStatus),
    indexSha256: sha256(git(repository, ['ls-files', '--stage', '-z', '--', prefix])),
    tracked: [...new Set(tracked)].sort(compare), untracked: [...new Set(untracked)].sort(compare),
    ignored: [...new Set(ignored)].sort(compare) };
}

function walkNames(workspace, sourcePath, limits) {
  const directories = new PinnedDirectories();
  const names = [], excluded = [];
  const visit = path => {
    const directory = directories.open(safePath(workspace, path));
    const children = fs.readdirSync(directory.access, { withFileTypes: true }).sort((a, b) => compare(a.name, b.name));
    for (const child of children) {
      assert.ok(names.length + excluded.length < limits.maxEntries, 'Source entry budget exceeded');
      const next = `${path}/${child.name}`;
      safePath(workspace, next);
      if (omittedParts.has(child.name)) excluded.push(next);
      else if (child.isDirectory()) visit(next);
      else names.push(next);
    }
    directories.verify(directory);
    directories.release(directory);
  };
  try { visit(sourcePath); } finally { directories.close(); }
  return { names, excluded };
}

export function auditSource(workspace, sourcePath, { limits = sourceLimits } = {}) {
  workspace = resolve(workspace);
  const source = safePath(workspace, sourcePath);
  const repository = repositoryFor(workspace, source);
  const prefix = repository ? relative(repository, source) || '.' : null;
  const state = () => repository ? gitState(repository, prefix) : null;
  const firstState = state();
  const firstWalk = repository ? null : walkNames(workspace, sourcePath, limits);
  const names = repository ? [...new Set([...firstState.tracked, ...firstState.untracked])]
    .map(path => relative(workspace, join(repository, path))).sort(compare) : firstWalk.names;
  const untracked = new Set(repository ? firstState.untracked.map(path => relative(workspace, join(repository, path))) : []);
  const excluded = repository ? names.filter(path => relative(source, join(workspace, path)).split('/')
    .some(part => omittedParts.has(part))) : firstWalk.excluded;
  const excludedSet = new Set(excluded);
  const selected = names.filter(path => !excludedSet.has(path));
  assert.ok(selected.length <= limits.maxEntries, 'Source entry budget exceeded');
  const pass = () => {
    const entries = [];
    let bytes = 0;
    for (const path of selected) {
      const result = attempt(() => measureRuntimePath(safePath(workspace, path),
        { ...limits, maxBytes: Math.max(1, limits.maxBytes - bytes), bytes: 0, entries: 0 }));
      if (result.status === 'proven') {
        bytes += result.value.bytes;
        assert.ok(bytes <= limits.maxBytes, 'Source byte budget exceeded');
        entries.push({ path: relative(source, join(workspace, path)), untracked: untracked.has(path),
          bytes: result.value.bytes, fingerprint: result.value.fingerprint });
      } else entries.push({ path: relative(source, join(workspace, path)), untracked: untracked.has(path), ...result });
    }
    return entries;
  };
  const entries = pass();
  assert.deepEqual(pass(), entries, 'Source byte hashes changed between passes');
  assert.deepEqual(state(), firstState, 'Repository identity or membership changed between passes');
  if (!repository) assert.deepEqual(walkNames(workspace, sourcePath, limits), firstWalk, 'Source membership changed');
  return { sourcePath, repository: repository ? relative(workspace, repository) : null,
    head: firstState?.head ?? null, tree: firstState?.tree ?? null,
    dirty: firstState?.dirty ?? null, statusSha256: firstState?.statusSha256 ?? null,
    scopeDirty: firstState?.scopeDirty ?? null, scopeStatusSha256: firstState?.scopeStatusSha256 ?? null,
    indexSha256: firstState?.indexSha256 ?? null, tracked: firstState?.tracked.length ?? null,
    untracked: firstState?.untracked.length ?? null, ignored: firstState?.ignored ?? [],
    excluded, entries, limits, measuredFiles: entries.filter(row => row.fingerprint).length,
    incompleteFiles: entries.filter(row => !row.fingerprint).length,
    inventoryComplete: entries.length > 0 && entries.every(row => row.fingerprint) && excluded.length === 0,
    fingerprint: sha256(JSON.stringify({ state: firstState, entries, excluded })),
    authenticatedOriginalSource: false, fullEffectiveBuildInputs: false };
}

function generationInput(workspace, path) {
  const measured = measureRuntimePath(safePath(workspace, path),
    { maxBytes: 64 * 1024 ** 2, maxEntries: 1, bytes: 0, entries: 0 });
  let declarations;
  if (basename(path) === 'package.json') {
    const manifest = JSON.parse(read(workspace, path));
    declarations = Object.entries(manifest.scripts || {})
      .filter(([name]) => /build|generat|pub:code/.test(name))
      .map(([name, command]) => ({ name, commandSha256: sha256(String(command)) }));
  }
  let claimedCommit = null;
  if (path === `${cliBuild}/report.json`) {
    const receipt = JSON.parse(read(workspace, path));
    if (commitPattern.test(receipt?.source?.commit || '')) claimedCommit = receipt.source.commit;
  }
  return { path, ...measured, ...(declarations ? { declarations } : {}),
    ...(claimedCommit ? { claimedCommit } : {}), buildReplayed: false, outputEquivalenceProven: false };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort(compare)
    .map(key => [key, canonical(value[key])]));
  return value;
}
const canonicalHash = value => sha256(JSON.stringify(canonical(value)));

export function inspectExistingServices() {
  const rows = [];
  for (const { container } of SERVICES) {
    try {
      const output = execFileSync('docker', ['container', 'inspect', container], {
        timeout: 15000, maxBuffer: 8 * 1024 ** 2, stdio: ['ignore', 'pipe', 'pipe'],
      });
      const parsed = JSON.parse(output);
      assert.equal(parsed.length, 1);
      assert.equal(parsed[0].Name, `/${container}`);
      rows.push(parsed[0]);
    } catch { /* Missing/denied inspection is reported as missing evidence. */ }
  }
  return rows;
}

export function normalizeRuntime(raw) {
  const known = new Map(SERVICES.map(item => [item.container, item.service]));
  const seen = new Set();
  return raw.map(row => {
    const container = String(row.Name || '').replace(/^\//, '');
    assert.ok(known.has(container) && !seen.has(container), 'Unexpected or duplicate runtime scope');
    seen.add(container);
    assert.match(row.Id, /^[a-f0-9]{64}$/);
    assert.match(row.Image, imagePattern);
    const labels = row.Config?.Labels || {};
    const mounts = [...(row.Mounts || [])].map(canonical)
      .sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b)));
    return { container, expectedService: known.get(container), service: labels['com.docker.compose.service'] ?? null,
      project: labels['com.docker.compose.project'] ?? null, id: row.Id, imageId: row.Image,
      running: row.State?.Running === true, restartCount: row.RestartCount,
      startedAt: row.State?.StartedAt ?? null, configSha256: canonicalHash(row.Config),
      hostConfigSha256: canonicalHash(row.HostConfig), rawMountsSha256: sha256(JSON.stringify(row.Mounts || [])),
      mountsSha256: canonicalHash(mounts), mounts,
      composeFiles: String(labels['com.docker.compose.project.config_files'] || '').split(',').filter(Boolean),
      environmentFiles: String(labels['com.docker.compose.project.environment_file'] || '').split(',').filter(Boolean),
      workingDirectory: labels['com.docker.compose.project.working_dir'] ?? null };
  }).sort((a, b) => compare(a.container, b.container));
}

export function assessImageLock(lock, retention, runtime) {
  const findings = [];
  const add = (status, code, scope) => findings.push({ status, code, scope });
  const expected = SERVICES.map(row => row.service).sort(compare);
  if (JSON.stringify(Object.keys(lock?.services || {}).sort(compare)) !== JSON.stringify(expected)) {
    add('contradiction', 'LOCK_SERVICE_ROSTER_DIFFERS', 'image-lock');
  }
  const validRetention = retention?.contract === 'aibiz-reviewed-image-retention-v1'
    && retention.acceptedRelease === false && retention.runtimeLock === basename(lockPath)
    && Array.isArray(retention.images);
  add(validRetention ? 'proven' : 'contradiction',
    validRetention ? 'RETENTION_CONTRACT_BOUND' : 'RETENTION_CONTRACT_DIFFERS', 'image-lock');
  const retained = new Set((validRetention ? retention.images : []).filter(row => row.role === 'shared-runtime')
    .map(row => row.imageId));
  for (const { service } of SERVICES) {
    const item = lock?.services?.[service];
    const pinned = imagePattern.test(item?.image || '') && item.pull_policy === 'never';
    add(pinned ? 'proven' : 'contradiction', pinned ? 'LOCAL_IMAGE_PIN_DECLARED' : 'INVALID_LOCAL_IMAGE_PIN', service);
    add(retained.has(item?.image) ? 'proven' : 'contradiction',
      retained.has(item?.image) ? 'PIN_IN_RETAINED_BASELINE' : 'PIN_NOT_IN_RETAINED_BASELINE', service);
    const observed = runtime.find(row => row.expectedService === service);
    if (!observed) add('missing', 'CURRENT_RUNTIME_NOT_OBSERVED', service);
    else {
      const matches = observed.service === service && observed.project === 'compose' && observed.imageId === item?.image;
      add(matches ? 'proven' : 'contradiction', matches ? 'OBSERVED_IMAGE_MATCHES_LOCK' : 'RUNTIME_LOCK_BINDING_DIFFERS', service);
      if (!observed.running) add('contradiction', 'EXPECTED_SERVICE_NOT_RUNNING', service);
    }
  }
  return findings;
}

function runtimePlan(workspace, rows) {
  const sources = new Map(), rejected = [];
  const add = (path, use) => {
    const validation = attempt(() => {
      assert.ok(typeof path === 'string' && isAbsolute(path), 'UNSAFE_PATH');
      const child = relative(workspace, path);
      safePath(workspace, child);
      assert.equal(resolve(path), path, 'UNSAFE_PATH');
      return child;
    });
    if (validation.status !== 'proven') {
      rejected.push({ status: 'missing', code: validation.code, scope: use.service, kind: use.kind });
      return;
    }
    const entry = sources.get(validation.value) || { path: validation.value, uses: [] };
    entry.uses.push(use);
    sources.set(entry.path, entry);
  };
  for (const row of rows) {
    row.composeFiles.forEach((path, order) => add(path, { service: row.expectedService, kind: 'compose', order }));
    row.environmentFiles.forEach((path, order) => add(path, { service: row.expectedService, kind: 'environment', order }));
    row.mounts.filter(mount => mount.Type === 'bind').forEach(mount => add(mount.Source, {
      service: row.expectedService, kind: 'bind', destination: mount.Destination, writable: mount.RW,
    }));
  }
  return { inputs: [...sources.values()].sort((a, b) => compare(a.path, b.path)), rejected };
}

export function captureAudit({ workspace = workspaceDefault, liveDocker = false,
  inspect = inspectExistingServices, sourceBudget = sourceLimits, runtimeBudget = runtimeLimits,
  onProgress = () => {} } = {}) {
  workspace = resolve(workspace);
  const findings = [];
  const add = (status, code, scope) => findings.push({ status, code, scope });
  const implementationInputs = implementationPaths.map(path => ({ path,
    ...attempt(() => ({ sha256: sha256(read(workspace, path)) })) }));
  const components = COMPONENTS.map(component => {
    onProgress({ phase: 'source', component: component.id });
    const source = attempt(() => auditSource(workspace, component.path, { limits: sourceBudget }));
    add(source.status, source.status === 'proven' ? 'SOURCE_SNAPSHOT_OBSERVED' : source.code, component.id);
    if (source.value && !source.value.repository) add('missing', 'LOCAL_GIT_HEAD_UNAVAILABLE', component.id);
    if (source.value && !source.value.inventoryComplete) add('missing', 'SOURCE_INVENTORY_INCOMPLETE', component.id);
    add('missing', 'IGNORED_AND_RECURSIVE_BUILD_INPUTS_NOT_CLOSED', component.id);
    const generation = component.generation.map(path => ({ path, ...attempt(() => generationInput(workspace, path)) }));
    for (const input of generation) if (input.status !== 'proven') add(input.status, input.code, component.id);
    add('missing', 'GENERATION_INPUT_OUTPUT_EQUIVALENCE_NOT_PROVEN', component.id);
    add('missing', 'SOURCE_ARTIFACT_IMAGE_SERVED_BYTES_NOT_CLOSED', component.id);
    return { ...component, source, generation };
  });
  const lock = attempt(() => ({ path: lockPath, sha256: sha256(read(workspace, lockPath)),
    data: JSON.parse(read(workspace, lockPath)) }));
  const retention = attempt(() => ({ path: retentionPath, sha256: sha256(read(workspace, retentionPath)),
    data: JSON.parse(read(workspace, retentionPath)) }));
  onProgress({ phase: 'runtime' });
  const first = liveDocker ? attempt(() => normalizeRuntime(inspect())) : { status: 'missing', code: 'LIVE_INSPECTION_NOT_REQUESTED' };
  const runtime = first.value || [];
  if (first.status !== 'proven') add(first.status, first.code, 'runtime');
  const plan = runtimePlan(workspace, runtime);
  findings.push(...plan.rejected);
  const inputs = plan.inputs.map(input => {
    onProgress({ phase: 'runtime-input', input: sha256(input.path) });
    const measurement = attempt(() => {
      const path = safePath(workspace, input.path);
      const firstPass = measureRuntimePath(path, { ...runtimeBudget, bytes: 0, entries: 0 });
      const secondPass = measureRuntimePath(path, { ...runtimeBudget, bytes: 0, entries: 0 });
      assert.deepEqual(secondPass, firstPass, 'Runtime input hashes changed between passes');
      return firstPass;
    });
    add(measurement.status, measurement.status === 'proven' ? 'RUNTIME_INPUT_BYTES_OBSERVED' : measurement.code,
      `input:${sha256(input.path)}`);
    return { ...input, measurement };
  });
  if (liveDocker && first.status === 'proven') {
    const second = attempt(() => normalizeRuntime(inspect()));
    const binding = rows => rows.map(({ rawMountsSha256, ...row }) => row);
    const stable = second.status === 'proven' && JSON.stringify(binding(second.value)) === JSON.stringify(binding(runtime));
    add(stable ? 'proven' : 'contradiction', stable ? 'RUNTIME_METADATA_STABLE' : 'RUNTIME_METADATA_DRIFT', 'runtime');
  }
  for (const row of runtime) {
    if (row.composeFiles.length === 0) add('missing', 'COMPOSE_FILE_ORDER_NOT_OBSERVED', row.expectedService);
    add('missing', 'COMPOSE_INTERPOLATION_AND_AUTODISCOVERED_ENV_NOT_REPLAYED', row.expectedService);
    if (row.mounts.some(mount => mount.Type === 'volume')) add('missing', 'VOLUME_AND_DYNAMIC_STATE_NOT_BOUND', row.expectedService);
  }
  if (lock.status === 'proven' && retention.status === 'proven') {
    findings.push(...assessImageLock(lock.value.data, retention.value.data, runtime));
  } else {
    if (lock.status !== 'proven') add(lock.status, lock.code, 'image-lock');
    if (retention.status !== 'proven') add(retention.status, retention.code, 'image-retention');
  }
  for (const [path, original] of [[lockPath, lock], [retentionPath, retention]]) {
    if (original.status === 'proven') {
      const reread = attempt(() => {
        assert.equal(sha256(read(workspace, path)), original.value.sha256, 'Image lock input changed');
      });
      if (reread.status !== 'proven') add(reread.status, reread.code, 'image-lock');
    }
  }
  for (const item of implementationInputs) {
    if (item.status !== 'proven') add(item.status, item.code, 'audit-implementation');
    else {
      const stable = attempt(() => {
        assert.equal(sha256(read(workspace, item.path)), item.value.sha256, 'Audit implementation bytes changed');
      });
      if (stable.status !== 'proven') add(stable.status, stable.code, 'audit-implementation');
    }
  }
  const binding = { implementationInputs, components, lock, retention, runtime, inputs, findings };
  return { contract: 'aibiz-d03-version-runtime-audit-v1', generatedAt: new Date().toISOString(),
    status: findings.some(row => row.status === 'contradiction') ? 'CONTRADICTIONS' : 'INCOMPLETE',
    acceptedRelease: false, runtimePassed: false, fullSourceClosure: false, servedHTTPBytesVerified: false,
    atomicSnapshot: false, liveDocker, ...binding, fingerprint: sha256(JSON.stringify(binding)) };
}

function validHash(value) { return /^[a-f0-9]{64}$/.test(value || '') ? value : null; }
function validCommit(value) { return commitPattern.test(value || '') ? value : null; }
function count(value) { return Number.isSafeInteger(value) && value >= 0 ? value : 0; }

// This allowlist is the only public projection. Paths, commands, errors and Docker fields stay private.
export function publicSummary(report) {
  assert.equal(report.contract, 'aibiz-d03-version-runtime-audit-v1');
  for (const key of ['acceptedRelease', 'runtimePassed', 'fullSourceClosure', 'servedHTTPBytesVerified', 'atomicSnapshot']) {
    assert.equal(report[key], false, 'Unsupported acceptance claim');
  }
  assert.deepEqual(report.components.map(row => row.id), COMPONENTS.map(row => row.id), 'Component roster differs');
  const tally = Object.fromEntries(['proven', 'missing', 'contradiction']
    .map(status => [status, report.findings.filter(row => row.status === status).length]));
  return { contract: report.contract, status: tally.contradiction ? 'CONTRADICTIONS' : 'INCOMPLETE',
    acceptedRelease: false, runtimePassed: false, fullSourceClosure: false, servedHTTPBytesVerified: false,
    atomicSnapshot: false, liveDocker: report.liveDocker === true, fingerprint: validHash(report.fingerprint),
    findings: tally, components: report.components.map(row => ({
      id: row.id, sourceStatus: ['proven', 'missing', 'contradiction'].includes(row.source.status) ? row.source.status : 'missing',
      head: validCommit(row.source.value?.head), dirty: typeof row.source.value?.dirty === 'boolean' ? row.source.value.dirty : null,
      sourceFingerprint: validHash(row.source.value?.fingerprint),
      measuredFiles: count(row.source.value?.measuredFiles), incompleteFiles: count(row.source.value?.incompleteFiles),
      untracked: count(row.source.value?.untracked), excluded: count(row.source.value?.excluded.length),
      ignoredEntries: count(row.source.value?.ignored.length),
      generationInputs: row.generation.filter(input => input.status === 'proven').length,
      generationExpected: row.generation.length,
    })), runtime: { servicesObserved: report.runtime.length, expectedServices: SERVICES.length,
      measuredInputs: report.inputs.filter(row => row.measurement.status === 'proven').length,
      incompleteInputs: report.inputs.filter(row => row.measurement.status !== 'proven').length,
      composeUses: report.inputs.reduce((sum, row) => sum + row.uses.filter(use => use.kind === 'compose').length, 0),
      environmentUses: report.inputs.reduce((sum, row) => sum + row.uses.filter(use => use.kind === 'environment').length, 0),
      bindUses: report.inputs.reduce((sum, row) => sum + row.uses.filter(use => use.kind === 'bind').length, 0),
    }, imageLockSha256: validHash(report.lock.value?.sha256), retentionSha256: validHash(report.retention.value?.sha256) };
}

export function compareAudits(recorded, current) {
  publicSummary(recorded);
  publicSummary(current);
  const bind = report => ({ implementationInputs: report.implementationInputs, components: report.components,
    lock: report.lock, retention: report.retention, runtime: report.runtime, inputs: report.inputs, findings: report.findings });
  assert.equal(recorded.fingerprint, sha256(JSON.stringify(bind(recorded))), 'Recorded audit fingerprint differs');
  assert.equal(current.fingerprint, sha256(JSON.stringify(bind(current))), 'Current audit fingerprint differs');
  return { status: recorded.fingerprint === current.fingerprint ? 'MATCH' : 'DRIFT',
    acceptedRelease: false, runtimePassed: false, recordedFingerprint: recorded.fingerprint, currentFingerprint: current.fingerprint };
}

export function writePrivateReport(workspace, output, report) {
  assert.match(output, /^\.artifacts\/d03-audit-[A-Za-z0-9][A-Za-z0-9-]*$/);
  const target = safePath(workspace, output);
  const directories = new PinnedDirectories();
  const summary = publicSummary(report);
  try {
    const parent = directories.open(dirname(target));
    assert.equal(fs.fstatSync(parent.descriptor).uid, process.geteuid(), 'Evidence parent owner differs');
    const destination = directories.open(target, { create: true, exclusive: true });
    directories.write(destination, 'report.private.json', encode(report));
    directories.write(destination, 'summary.json', encode(summary));
    return { ...summary, privateReportSha256: sha256(encode(report)), summarySha256: sha256(encode(summary)) };
  } finally { directories.close(); }
}

export function main(argv = process.argv.slice(2), { workspace = workspaceDefault, inspect, log = console.log } = {}) {
  const { values } = parseArgs({ args: argv, options: {
    'live-docker': { type: 'boolean', default: false }, output: { type: 'string' },
    verify: { type: 'string' }, help: { type: 'boolean', default: false },
  } });
  if (values.help) {
    log('Usage: node scripts/d03-version-runtime-audit.mjs [--live-docker] [--output=.artifacts/d03-audit-ID] [--verify=.artifacts/d03-audit-ID/report.private.json]');
    return 0;
  }
  let recorded;
  if (values.verify) {
    assert.match(values.verify, /^\.artifacts\/d03-audit-[A-Za-z0-9][A-Za-z0-9-]*\/report\.private\.json$/);
    recorded = JSON.parse(read(workspace, values.verify));
    assert.equal(recorded.liveDocker, values['live-docker'], 'Verification inspection mode differs');
  }
  const report = captureAudit({ workspace, liveDocker: values['live-docker'], inspect });
  const result = values.output ? writePrivateReport(workspace, values.output, report) : publicSummary(report);
  if (recorded) result.verification = compareAudits(recorded, report);
  log(encode(result).trimEnd());
  return result.verification?.status === 'DRIFT' || report.status === 'CONTRADICTIONS' ? 3 : 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); }
  catch (error) {
    console.error(encode({ status: 'AUDIT_FAILED', code: errorCode(error), acceptedRelease: false }).trimEnd());
    process.exitCode = 1;
  }
}
