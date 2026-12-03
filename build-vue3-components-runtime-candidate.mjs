#!/usr/bin/env node
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const BASIS = Object.freeze({
  commit: 'fc676e034f83bf680aae79f5d7eed8bbcb6ee41f',
  plan: '.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json',
  planSha256: 'b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc',
  planner: 'scripts/prepare-vue3-components-runtime-candidate.mjs',
  plannerSha256: '90cd547ea9c234fff0e6de1a98c09f58bbc27ecdfcc8ef23fbf14a47c6eefc9e',
  sourceFingerprint: '03a99b1a98b0d6197af0efb32ce932c1f693e87ae412b6914c943391d7c8d627',
  guard: '.artifacts/offline-network-guard-20261122-7owT5G/offline-network-guard',
  guardSha256: 'e4b2281ed0eeeaebc71e456b5f33b1170366d6270f25663244f9caf97bc95024',
});
export const CAPS = Object.freeze({
  controllerBytes: 160 * 1024 ** 2, compileBytes: 576 * 1024 ** 2,
  aggregateBytes: 768 * 1024 ** 2, mainRssKiB: 448 * 1024,
  childRssKiB: 256 * 1024, everyProcessKiB: 512 * 1024,
  controllerRssKiB: 160 * 1024, deadlineMs: 590000,
  files: 20000, bytes: 320 * 1024 ** 2, perFile: 32 * 1024 ** 2,
  modules: 4000, sourceModule: 256 * 1024, dependencyModule: 2 * 1024 ** 2,
  outputBytes: 48 * 1024 ** 2, childOutputBytes: 8 * 1024 ** 2,
});
export const RESOLVE_EXTENSIONS = Object.freeze(['.cjs', '.mjs', '.js', '.ts', '.tsx']);
const workspace = resolve(import.meta.dirname, '..');
const scriptFile = fileURLToPath(import.meta.url);
const component = 'components/ibiz-next-vue3';
const nativeSpawn = childProcess.spawn.bind(childProcess);
const nativeSpawnSync = childProcess.spawnSync.bind(childProcess);
const readOriginal = fs.readFileSync.bind(fs);
const openOriginal = fs.openSync.bind(fs);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const within = (root, file) => {
  const path = relative(root, file);
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`));
};
const pause = ms => new Promise(done => setTimeout(done, ms));
const json = file => JSON.parse(readOriginal(file, 'utf8'));
function write(file, value) {
  fs.writeFileSync(file, encode(value), { flag: 'wx', mode: 0o600 });
}
function stage(output, name, detail = {}) {
  fs.appendFileSync(join(output, 'stages.private.jsonl'), JSON.stringify({
    at: new Date().toISOString(), name, ...detail,
  }) + '\n', { mode: 0o600 });
}
function phaseProgress(output, phase, detail = {}) {
  const file = join(output, 'phase-progress.private.jsonl');
  assert.ok(!fs.existsSync(file) || fs.statSync(file).size < 4 * 1024 ** 2, 'Phase progress bound');
  const memory = process.memoryUsage();
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), phase, ...detail,
    heapUsed: memory.heapUsed, rss: memory.rss, imageVmHwmKiB: processImage(process.pid).hwmKiB }) + '\n',
  { mode: 0o600 });
}
export function readLastPhaseProgress(output) {
  const file = join(output, 'phase-progress.private.jsonl');
  if (!fs.existsSync(file)) return null;
  const fd = openOriginal(file, 'r');
  try {
    const stat = fs.fstatSync(fd); assert.ok(stat.size <= 4 * 1024 ** 2, 'Phase progress bound');
    const start = Math.max(0, stat.size - 65536), buffer = Buffer.alloc(stat.size - start);
    fs.readSync(fd, buffer, 0, buffer.length, start);
    const lines = buffer.toString().split('\n');
    lines.pop();
    if (start > 0) lines.shift();
    const row = lines.filter(Boolean).at(-1);
    return row ? JSON.parse(row) : null;
  } finally { fs.closeSync(fd); }
}
export function diagnoseNativeFailure(log, exitCode, progress) {
  if (exitCode === 0) return null;
  const heapFailure = log.match(/(?:Reached heap limit|Ineffective mark-compacts near heap limit)[^\n]*JavaScript heap out of memory/);
  if (heapFailure)
    return { message: heapFailure[0],
      code: 'V8_HEAP_EXHAUSTED', phase: progress?.phase ?? 'UNKNOWN', exitCode };
  return { message: 'Native process exited without a final compile receipt',
    code: 'NATIVE_EXIT_WITHOUT_RECEIPT', phase: progress?.phase ?? 'UNKNOWN', exitCode };
}
export function boundedHash(file, maxBytes = CAPS.perFile) {
  const real = fs.realpathSync(file);
  const fd = openOriginal(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd);
    assert.ok(before.isFile() && before.size <= maxBytes, `File type/size bound: ${real}`);
    assert.equal(fs.realpathSync(`/proc/self/fd/${fd}`), real);
    const digest = createHash('sha256'), buffer = Buffer.alloc(65536);
    let count, total = 0;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null))) {
      digest.update(buffer.subarray(0, count)); total += count;
    }
    const after = fs.fstatSync(fd);
    assert.equal(total, before.size); assert.equal(after.size, before.size);
    assert.equal(after.mtimeMs, before.mtimeMs); assert.equal(after.ino, before.ino);
    return { file: real, bytes: total, sha256: digest.digest('hex') };
  } finally { fs.closeSync(fd); }
}
export function assertFreshOutput(output, root = join(workspace, '.artifacts')) {
  const path = resolve(output), realRoot = fs.realpathSync(root);
  assert.equal(dirname(path), realRoot, 'Output must be a direct child of owned .artifacts');
  assert.match(path.split(sep).at(-1), /^l02-shared-components-build-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(path), false, 'Output is not fresh');
  return path;
}
export function readFrozenBasis(root = workspace) {
  const input = boundedHash(join(root, BASIS.plan), 6 * 1024 ** 2);
  assert.equal(input.sha256, BASIS.planSha256, 'Frozen r11 plan drift');
  assert.equal(boundedHash(join(root, BASIS.planner)).sha256, BASIS.plannerSha256, 'Frozen planner drift');
  const plan = json(input.file);
  assert.equal(plan.sourceCommit, BASIS.commit);
  assert.equal(plan.source.fingerprint, BASIS.sourceFingerprint);
  assert.equal(plan.sourceEntry, `${component}/src/index.ts`);
  assert.equal(plan.externalPolicy.values.length, 38);
  assert.equal(new Set(plan.externalPolicy.values).size, 38);
  assert.equal(plan.externalPolicy.originalNodeResolveBrowserOption, false);
  return plan;
}
export function exportPinnedSources(plan, repo, destination) {
  const gitEnv = { PATH: process.env.PATH, LANG: 'C', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' };
  const result = nativeSpawnSync('/usr/bin/git', ['--no-pager', '-C', repo, 'cat-file', '--batch'], {
    input: plan.source.inputs.map(row => row.gitOid).join('\n') + '\n',
    env: gitEnv, maxBuffer: 24 * 1024 ** 2, timeout: 10000,
  });
  assert.equal(result.status, 0, result.stderr?.toString());
  const files = []; let offset = 0;
  for (const row of plan.source.inputs) {
    assert.equal(row.mode, '100644');
    assert.ok(!isAbsolute(row.path) && !row.path.includes('\\') && within(destination, resolve(destination, row.path)));
    const newline = result.stdout.indexOf(10, offset);
    assert.equal(result.stdout.subarray(offset, newline).toString(), `${row.gitOid} blob ${row.bytes}`);
    const bytes = result.stdout.subarray(newline + 1, newline + 1 + row.bytes);
    assert.equal(hash(bytes), row.sha256);
    const file = join(destination, row.path);
    fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, bytes, { mode: 0o400, flag: 'wx' });
    files.push({ file, bytes: row.bytes, sha256: row.sha256, origin: 'IMMUTABLE_GIT_BLOB' });
    offset = newline + 1 + row.bytes; assert.equal(result.stdout[offset++], 10);
  }
  assert.equal(offset, result.stdout.length);
  return files;
}
function inventory(root, files, budget, full = true) {
  const queue = [root];
  while (queue.length) {
    const directory = queue.pop();
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (['node_modules', '.git'].includes(entry.name)) continue;
      const file = join(directory, entry.name);
      assert.equal(entry.isSymbolicLink(), false, `Unexpected package-internal symlink: ${file}`);
      if (entry.isDirectory()) queue.push(file);
      else {
        assert.ok(entry.isFile());
        if (!full && (!/\.(?:[cm]?[jt]sx?|json|css|scss|sass|node|wasm)$/.test(entry.name) ||
            /\.d\.[cm]?ts$/.test(entry.name)) &&
            !/^(?:licen[cs]e|notice|copying|thirdpartynotices)/i.test(entry.name)) continue;
        if (files.has(file)) continue;
        const input = boundedHash(file);
        budget.files += 1; budget.bytes += input.bytes;
        assert.ok(budget.files <= CAPS.files && budget.bytes <= CAPS.bytes,
          `Sealed input aggregate bound: ${budget.files} files/${budget.bytes} bytes at ${file}`);
        files.set(input.file, { ...input, origin: 'PINNED_R11_PACKAGE_SCOPE_BYTES' });
      }
    }
  }
}
export function sealBuildInputs(plan, root = workspace) {
  const files = new Map(), budget = { files: 0, bytes: 0 };
  const packageRoots = [...new Set(plan.packages.map(row => row.root))];
  const approved = [join(root, 'ibiz-app-hub/node_modules'), join(root, 'plm-web/node_modules'),
    join(root, 'ibiz-app-hub/models/model-core')];
  const manifests = [];
  for (const record of plan.packages) {
    assert.ok(approved.some(path => within(fs.realpathSync(path), record.root)), 'Unapproved package root');
    assert.equal(boundedHash(record.manifestPath).sha256, record.manifestSha256, 'r11 package manifest drift');
    for (const row of record.inventory?.files ?? [])
      assert.equal(boundedHash(join(record.root, row.path)).sha256, row.sha256, 'r11 package inventory drift');
    inventory(record.root, files, budget, record.fullInventory === true);
    manifests.push({ name: record.name, version: record.version, file: record.manifestPath,
      sha256: record.manifestSha256, lockCandidates: record.lockCandidates.map(row => row.key),
      root: record.root, peerDependencies: record.peerDependencies });
  }
  // The r11 required edge was blocked by root exports, rather than an absent local package.
  // Resolve its explicit exported plugins subpath from its recorded declaring tool only.
  const compatEdge = plan.declaredDependencyEdges.filter(row => row.name === '@babel/compat-data' && !row.resolved);
  assert.equal(compatEdge.length, 1);
  const compatEntry = createRequire(compatEdge[0].from).resolve('@babel/compat-data/plugins');
  let compatRoot = dirname(compatEntry);
  while (!fs.existsSync(join(compatRoot, 'package.json'))) {
    const parent = dirname(compatRoot); assert.notEqual(parent, compatRoot); compatRoot = parent;
  }
  assert.ok(approved.some(path => within(fs.realpathSync(path), compatRoot)));
  const compatManifestFile = join(compatRoot, 'package.json'), compat = json(compatManifestFile);
  assert.equal(compat.name, '@babel/compat-data');
  const parent = plan.packages.find(row => row.manifestPath === compatEdge[0].from);
  const parentLocks = parent.lockCandidates.length ? parent.lockCandidates : parent.alternateLocalLockCandidates;
  assert.equal(parentLocks.length, 1);
  const expected = parentLocks[0].dependencies['@babel/compat-data'];
  assert.equal(expected.split('(')[0], compat.version, 'Supplemental required tool dependency lock drift');
  inventory(compatRoot, files, budget); packageRoots.push(compatRoot);
  manifests.push({ name: compat.name, version: compat.version, file: compatManifestFile,
    sha256: boundedHash(compatManifestFile).sha256, origin: 'R11_REQUIRED_EDGE_EXPORTED_SUBPATH_RESOLUTION',
    lockScope: parent.lockScope, lockedReference: expected });
  for (const row of plan.dependencyGraph.inputs)
    assert.equal(files.get(row.file)?.sha256, row.sha256, 'r11 selected module drift');
  for (const row of plan.tools) assert.equal(files.get(row.entry)?.sha256, row.entrySha256);
  for (const row of [plan.localLock, plan.applicationToolLock])
    assert.equal(boundedHash(row.file).sha256, row.sha256, 'r11 local lock drift');
  const node = boundedHash(process.execPath, 256 * 1024 ** 2);
  assert.equal(node.sha256, plan.platform.nodeExecutableSha256);
  const guard = boundedHash(join(root, BASIS.guard));
  assert.equal(guard.sha256, BASIS.guardSha256);
  const native = plan.packages.find(row => row.name === '@esbuild/linux-arm64');
  assert.ok(native && native.version === '0.24.2');
  const esbuild = files.get(join(native.root, 'bin/esbuild')); assert.ok(esbuild);
  return { files: [...files.values()].sort((a, b) => a.file.localeCompare(b.file)),
    packageRoots, manifests, budget, node, guard, esbuild };
}
export function sandboxArguments(output, manifest, mode = 'inner') {
  return ['--unshare-all', '--die-with-parent', '--new-session', '--cap-drop', 'ALL',
    '--ro-bind', '/', '/', '--bind', output, output,
    '--ro-bind', join(output, 'empty'), '/run', '--ro-bind', join(output, 'empty'), '/tmp',
    '--proc', '/proc', '--dev', '/dev', '--clearenv',
    '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
    '--setenv', 'TMPDIR', join(output, 'tmp'), '--setenv', 'NODE_ENV', 'production',
    '--setenv', 'GOMAXPROCS', '2', '--setenv', 'UV_THREADPOOL_SIZE', '2',
    '--chdir', join(output, 'source', component), '--',
    manifest.guard.file, manifest.node.file, '--max-old-space-size=256',
    join(output, 'executor.private.mjs'), `--${mode}`, output];
}
export function compileUnitArguments(output, manifest) {
  return ['--user', `--unit=${manifest.compileUnit}`, '--wait', '--pipe',
    '--property=Type=exec', `--property=MemoryMax=${CAPS.compileBytes}`, '--property=MemorySwapMax=0',
    '--property=TasksMax=96', '--property=LimitCORE=0', '--property=KillMode=control-group',
    '--property=TimeoutStopSec=5', '--property=RuntimeMaxSec=580',
    '--property=NoNewPrivileges=yes', '--property=MemoryAccounting=yes',
    '/usr/bin/bwrap', ...sandboxArguments(output, manifest)];
}
export function parseStatus(text, stat, exe, cmdline, pid) {
  const right = stat.lastIndexOf(')');
  assert.ok(right > 0);
  const fields = stat.slice(right + 2).trim().split(/\s+/);
  const value = name => Number(text.match(new RegExp(`^${name}:\\s+(\\d+) kB$`, 'm'))?.[1] ?? 0);
  return { pid, startTicks: fields[19], exe, rssKiB: value('VmRSS'), hwmKiB: value('VmHWM'),
    state: fields[0], cmdline: cmdline.split('\0').filter(Boolean) };
}
function processImage(pid) {
  return parseStatus(readOriginal(`/proc/${pid}/status`, 'utf8'), readOriginal(`/proc/${pid}/stat`, 'utf8'),
    fs.readlinkSync(`/proc/${pid}/exe`), readOriginal(`/proc/${pid}/cmdline`, 'utf8'), pid);
}
export function assertMemoryImage(image, mainPid) {
  const child = image.cmdline.includes('--transform') || /\/bin\/esbuild$/.test(image.exe);
  const cap = image.pid === mainPid ? CAPS.mainRssKiB : child ? CAPS.childRssKiB : CAPS.everyProcessKiB;
  assert.ok(image.hwmKiB <= cap && image.rssKiB <= cap, `Owned process RSS/VmHWM bound: ${image.pid}`);
  return child;
}
function executeSync(executable, args, options = {}) {
  const result = nativeSpawnSync(executable, args, { encoding: 'utf8', timeout: 10000,
    maxBuffer: 1024 * 1024, ...options });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}
function unitState(unit) {
  const result = nativeSpawnSync('/usr/bin/systemctl', ['--user', 'show', unit, '--property=LoadState',
    '--property=ActiveState', '--property=SubState', '--property=MainPID', '--property=ControlGroup',
    '--property=MemoryMax', '--property=MemorySwapMax', '--property=Result', '--property=ExecMainStatus'],
  { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
  if (result.error) throw result.error;
  assert.ok(result.status === 0 || (result.status === 1 && /^LoadState=not-found$/m.test(result.stdout)),
    result.stderr || 'Unable to inspect owned unit');
  const text = result.stdout;
  return Object.fromEntries(text.trim().split('\n').map(row => { const i = row.indexOf('='); return [row.slice(0, i), row.slice(i + 1)]; }));
}
function cgroupSnapshot(path) {
  const integer = name => Number(readOriginal(join(path, name), 'utf8').trim());
  return { max: integer('memory.max'), swapMax: integer('memory.swap.max'),
    current: integer('memory.current'), peak: integer('memory.peak'),
    events: readOriginal(join(path, 'memory.events'), 'utf8'),
    pids: readOriginal(join(path, 'cgroup.procs'), 'utf8').trim().split('\n').filter(Boolean).map(Number) };
}
export function observeCompileCgroup(path, snapshot, inspectUnit) {
  try { return { snapshot: snapshot(path), removedAfterExit: false }; }
  catch (error) {
    const files = ['memory.max', 'memory.swap.max', 'memory.current', 'memory.peak', 'memory.events', 'cgroup.procs'];
    const compileFile = typeof error.path === 'string' && files.some(name => error.path === join(path, name));
    if (error.code !== 'ENOENT' || !compileFile) throw error;
    let state;
    try { state = inspectUnit(); }
    catch (inspectionError) {
      error.exitInspectionFailure = { message: inspectionError.message, code: inspectionError.code };
      throw error;
    }
    if ((state.MainPID === '0' || state.MainPID === 0) && ['inactive', 'failed'].includes(state.ActiveState))
      return { snapshot: null, removedAfterExit: true, unitState: state };
    throw error;
  }
}
function ownCgroup() {
  const row = readOriginal('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/m);
  assert.ok(row); return join('/sys/fs/cgroup', row[1]);
}
export async function runObserved(executable, args, { output, label, timeoutMs = 30000, env = process.env } = {}) {
  const log = openOriginal(join(output, `${label}.private.log`), 'wx', 0o600);
  let child, timer, forceTimer;
  const observation = { executable, args, timedOut: false, pid: null, closeObserved: false };
  try {
    return await new Promise((done, reject) => {
      child = nativeSpawn(executable, args, { env, stdio: ['ignore', log, log] });
      observation.pid = child.pid ?? null;
      timer = setTimeout(() => {
        observation.timedOut = true;
        child.kill('SIGTERM'); forceTimer = setTimeout(() => child.kill('SIGKILL'), 2000);
      }, timeoutMs);
      child.once('error', error => { observation.launchError = error.message; });
      child.once('close', (code, signal) => {
        clearTimeout(timer); clearTimeout(forceTimer);
        Object.assign(observation, { code, signal, closeObserved: true });
        write(join(output, `${label}-process.private.json`), observation);
        if (observation.launchError) reject(Object.assign(new Error(observation.launchError), { observation }));
        else done(observation);
      });
    });
  } finally { clearTimeout(timer); clearTimeout(forceTimer); fs.closeSync(log); }
}
export function prepareBuild(output, root = workspace, mode = 'compile') {
  assert.ok(['compile', 'isolation-probe'].includes(mode));
  const directory = assertFreshOutput(output, join(root, '.artifacts'));
  fs.mkdirSync(directory, { mode: 0o700 });
  const receipt = { contract: 'l02-original-entry-private-build-v1', status: 'PREPARATION_FAILED',
    startedAt: new Date().toISOString(), compileAttempted: false, deployed: false,
    sourceServerSelected: false, releaseAccepted: false, parentGateClosed: false };
  try {
    stage(directory, 'verify-frozen-r11');
    const plan = readFrozenBasis(root), sealed = sealBuildInputs(plan, root);
    const sources = exportPinnedSources(plan, join(root, 'ibiz-app-hub'), join(directory, 'source'));
    fs.symlinkSync(join(root, 'ibiz-app-hub', component, 'node_modules'),
      join(directory, 'source', component, 'node_modules'));
    for (const name of ['tmp', 'cache', 'jobs', 'output', 'empty']) fs.mkdirSync(join(directory, name), { mode: 0o700 });
    const copy = readOriginal(scriptFile);
    fs.writeFileSync(join(directory, 'executor.private.mjs'), copy, { flag: 'wx', mode: 0o400 });
    fs.writeFileSync(join(directory, 'r11-plan.private.json'), readOriginal(join(root, BASIS.plan)), { flag: 'wx', mode: 0o400 });
    const suffix = randomUUID().replaceAll('-', '');
    const manifest = { ...sealed, sources, basis: BASIS, caps: CAPS, mode, output: directory, workspace: root,
      toolEntries: plan.tools.map(({ name, entry, entrySha256 }) => ({ name, entry, entrySha256 })),
      sourceCodeModules: plan.source.runtimeCandidateGraph.map(({ path, sha256, bytes }) =>
        ({ file: join(directory, 'source', path), sha256, bytes })),
      sourceEntry: join(directory, 'source', plan.sourceEntry), external: plan.externalPolicy.values,
      styleInputs: plan.source.directStyles.map(row => join(directory, 'source', row.path)),
      theme: join(directory, 'source/packages/theme/style/global.scss'),
      builderSha256: hash(copy), sourceFingerprint: plan.source.fingerprint,
      compileUnit: `aibiz-l02-build-${suffix}.service`, controllerUnit: `aibiz-l02-controller-${suffix}.service`,
      launcherImage: processImage(process.pid),
      outerNamespaces: Object.fromEntries(['mnt', 'net', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
      releaseGates: plan.blockers.filter(row => /LICENSE|AUTHENTIC|AMAP|ASSET|ERASURE|RUNTIME_LOADING/.test(row.code)) };
    write(join(directory, 'build-inputs.private.json'), manifest);
    write(join(directory, 'preparation.private.json'), { ...receipt, status: 'PREPARED_NOT_COMPILED',
      sourceFingerprint: plan.source.fingerprint, sealedInputFingerprint: hash(JSON.stringify(sealed.files)),
      builderSha256: manifest.builderSha256, sources: sources.length, sealedFiles: sealed.files.length,
      packageInventory: sealed.budget, controllerLauncherPeakKiB: processImage(process.pid).hwmKiB });
    assert.ok(processImage(process.pid).hwmKiB < 192 * 1024, 'Preparation controller exceeds 192 MiB');
    return manifest;
  } catch (error) {
    write(join(directory, 'preparation-failure.private.json'), { ...receipt,
      failure: { message: error.message, stack: error.stack }, finishedAt: new Date().toISOString() });
    throw error;
  }
}
export function validateSandbox(status, mounts, namespaces, manifest, routes, interfaces) {
  assert.match(status, /^NoNewPrivs:\s+1$/m);
  assert.match(status, /^Seccomp:\s+2$/m);
  for (const name of ['net', 'mnt', 'pid']) assert.notEqual(namespaces[name], manifest.outerNamespaces[name]);
  const rows = mounts.trim().split('\n').map(row => row.split(' '));
  assert.ok(rows.some(row => row[4] === '/' && row[5].split(',').includes('ro')), 'Host root is not read-only');
  assert.ok(rows.some(row => row[4] === manifest.output && row[5].split(',').includes('rw')), 'Private output not writable');
  assert.equal(routes.trim().split('\n').length, 1, 'External IPv4 route in namespace');
  assert.ok(interfaces.every(name => name === 'lo'), 'Non-loopback network interface');
  return { hostRootReadOnly: true, ownedOutputWritable: true, separateMountNetworkPidNamespaces: true,
    noExternalIPv4Routes: true, onlyPrivateLoopbackInterface: true, seccompMode2: true, noNewPrivileges: true };
}
function installInputGuard(manifest, used) {
  const pins = new Map([...manifest.files, ...manifest.sources, manifest.node, manifest.guard]
    .map(row => [row.file, row]));
  const checked = new Map();
  const inspect = file => {
    if (typeof file === 'number') return;
    if (file instanceof URL) file = fileURLToPath(file);
    if (Buffer.isBuffer(file)) file = file.toString();
    if (typeof file !== 'string' || file.startsWith('/proc/') || file.startsWith('/sys/')) return;
    const path = resolve(file);
    if (!fs.existsSync(path) || !fs.statSync(path).isFile()) return;
    const real = fs.realpathSync(path), pin = pins.get(real);
    if (within(manifest.output, real)) return;
    assert.ok(pin, `UNEXPECTED_FILE_INPUT: ${real}`);
    const stat = fs.statSync(real), previous = checked.get(real);
    if (previous) {
      assert.equal(stat.size, previous.size); assert.equal(stat.mtimeMs, previous.mtimeMs); return;
    }
    assert.equal(boundedHash(real, real === manifest.node.file ? 256 * 1024 ** 2 : CAPS.perFile).sha256,
      pin.sha256, `DRIFTING_FILE_INPUT: ${real}`);
    checked.set(real, stat); used.set(real, pin);
  };
  fs.readFileSync = function (file, ...args) { inspect(file); return readOriginal(file, ...args); };
  fs.openSync = function (file, ...args) { inspect(file); return openOriginal(file, ...args); };
  for (const key of ['readFile', 'open']) {
    const original = fs[key].bind(fs);
    fs[key] = function (file, ...args) { inspect(file); return original(file, ...args); };
    const originalPromise = fs.promises[key].bind(fs.promises);
    fs.promises[key] = function (file, ...args) { inspect(file); return originalPromise(file, ...args); };
  }
  for (const extension of ['.js', '.json', '.node']) {
    const load = Module._extensions[extension];
    Module._extensions[extension] = function (module, file) { inspect(file); return load(module, file); };
  }
  const rejectSpawn = () => { throw new Error('UNEXPECTED_TOOL_CHILD_OR_WORKER'); };
  for (const key of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'])
    childProcess[key] = rejectSpawn;
  const require = createRequire(import.meta.url);
  require('node:worker_threads').Worker = class { constructor() { rejectSpawn(); } };
  syncBuiltinESMExports();
  return inspect;
}
function tool(manifest, name) {
  const record = manifest.toolEntries.find(row => row.name === name);
  assert.ok(record); return createRequire(record.entry)(record.entry);
}
function checkManifest(output) {
  const manifest = json(join(output, 'build-inputs.private.json'));
  assert.equal(manifest.output, output);
  assert.equal(boundedHash(join(output, 'executor.private.mjs')).sha256, manifest.builderSha256);
  assert.equal(boundedHash(join(output, 'r11-plan.private.json'), 6 * 1024 ** 2).sha256, BASIS.planSha256);
  return manifest;
}
function jobSassImporter(url, previous) {
  if (url.startsWith('.') || url.startsWith('url') || url.startsWith('http')) return null;
  const clean = url.startsWith('~') ? url.slice(1) : url;
  try { return { file: createRequire(previous && previous !== 'stdin' ? previous : import.meta.url).resolve(clean) }; }
  catch (error) { if (['MODULE_NOT_FOUND', 'ERR_PACKAGE_PATH_NOT_EXPORTED'].includes(error.code)) return null; throw error; }
}
export function networkInterfacesFromProc(text) {
  const rows = text.trim().split('\n').slice(2).map(row => row.trim().split(':')[0]);
  assert.ok(rows.length > 0 && rows.every(row => /^[a-zA-Z0-9_-]+$/.test(row)), 'Malformed network device table');
  return rows;
}
async function transformJob(output, jobFile) {
  const manifest = checkManifest(output), job = json(jobFile), used = new Map();
  assert.ok(within(join(output, 'jobs'), jobFile));
  assert.equal(manifest.mode, 'compile');
  validateSandbox(readOriginal('/proc/self/status', 'utf8'), readOriginal('/proc/self/mountinfo', 'utf8'),
    Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
    manifest, readOriginal('/proc/net/route', 'utf8'), networkInterfacesFromProc(readOriginal('/proc/net/dev', 'utf8')));
  assert.ok(process.execArgv.includes('--max-old-space-size=128'), 'Transform heap cap not selected');
  installInputGuard(manifest, used);
  let result;
  try {
    if (job.kind === 'babel') {
      const babel = tool(manifest, '@babel/core'), loaded = tool(manifest, '@vue/babel-plugin-jsx');
      const transformed = babel.transformSync(readOriginal(job.input, 'utf8'), {
        filename: job.filename, configFile: false, babelrc: false, sourceMaps: true,
        inputSourceMap: job.inputMap ? json(job.inputMap) : undefined,
        plugins: [[loaded.default ?? loaded, { isCustomElement: tag => tag.startsWith('ion-') }]],
      });
      assert.ok(transformed?.code);
      fs.writeFileSync(job.destination, transformed.code, { mode: 0o600, flag: 'wx' });
      fs.writeFileSync(job.destination + '.map', encode(transformed.map), { mode: 0o600, flag: 'wx' });
      result = { kind: job.kind, bytes: transformed.code.length };
    } else if (job.kind === 'sass') {
      const sass = tool(manifest, 'sass');
      const rendered = sass.renderSync({ ...job.options, importer: jobSassImporter, sourceMap: true,
        outFile: join(output, 'output/index.css') });
      for (const file of rendered.stats.includedFiles) {
        const pin = [...manifest.sources, ...manifest.files].find(row => row.file === fs.realpathSync(file));
        assert.ok(pin, `UNEXPECTED_SASS_INPUT: ${file}`);
        assert.equal(boundedHash(file).sha256, pin.sha256);
      }
      fs.writeFileSync(job.destination, rendered.css, { flag: 'wx', mode: 0o600 });
      fs.writeFileSync(job.destination + '.map', rendered.map ?? '', { flag: 'wx', mode: 0o600 });
      result = { kind: job.kind, includedFiles: rendered.stats.includedFiles, cssSha256: hash(rendered.css),
        cssBytes: rendered.css.length };
    } else throw new Error('Unsupported transform job');
    result.ok = true;
  } catch (error) {
    result = { ok: false, kind: job.kind, failure: { message: error.message, stack: error.stack } };
    process.exitCode = 1;
  } finally {
    const image = processImage(process.pid);
    assert.ok(image.hwmKiB <= CAPS.childRssKiB, 'Transform child VmHWM bound');
    write(job.receipt, { ...result, image, usedInputs: [...used.values()] });
  }
}
export function serialTasks() {
  let tail = Promise.resolve(), failed;
  const enqueue = task => {
    const next = tail.then(() => { if (failed) throw failed; return task(); });
    tail = next.catch(error => { failed = error; });
    return next;
  };
  enqueue.abort = error => { failed ??= error; };
  enqueue.drain = () => tail;
  return enqueue;
}
export function moduleCacheKey(file, sourceSha256, builderSha256) {
  return hash(JSON.stringify({ file, sourceSha256, builderSha256, sourceFingerprint: BASIS.sourceFingerprint,
    target: 'es2020,edge79,firefox67,chrome64,safari12', jsx: 'preserve-then-pinned-vue-jsx-ion',
    browser: false, extensions: RESOLVE_EXTENSIONS }));
}
export function readModuleCache(output, row, builderSha256) {
  const key = moduleCacheKey(row.file, row.sha256, builderSha256);
  const record = json(join(output, 'cache', `${key}.module.json`));
  assert.equal(record.file, row.file); assert.equal(record.sourceSha256, row.sha256);
  assert.equal(record.builderSha256, builderSha256);
  for (const input of [record.code, record.map]) {
    assert.ok(within(join(output, 'cache'), input.file), 'Cache path escape');
    assert.equal(fs.realpathSync(input.file), input.file, 'Cache symlink escape');
    assert.equal(boundedHash(input.file, CAPS.childOutputBytes).sha256, input.sha256, 'Cache drift');
  }
  return record;
}
export async function forEachSequential(items, operation) {
  let completed = 0;
  for (const item of items) { await operation(item, completed); completed += 1; }
  return completed;
}
function phaseExec(output, phase, manifest) {
  assertMemoryImage(processImage(process.pid), process.pid);
  phaseProgress(output, phase, { event: 'exec-fresh-image' });
  process.execve(manifest.node.file, [manifest.node.file, '--max-old-space-size=256',
    join(output, 'executor.private.mjs'), '--phase', phase, '--phase-output', output], process.env);
}
export async function pretransformModule(output, manifest, row, index, execute = runObserved) {
  assert.equal(boundedHash(row.file).sha256, row.sha256);
  assert.ok(row.bytes <= CAPS.sourceModule);
  const key = moduleCacheKey(row.file, row.sha256, manifest.builderSha256);
  const base = join(output, 'cache', key), esbuildFile = base + '.esbuild.js';
  const label = `prepass-${String(index + 1).padStart(5, '0')}`;
  const run = await execute(manifest.esbuild.file, [
    '--loader:.tsx=tsx', '--loader:.jsx=jsx', '--loader:.ts=ts',
    '--jsx=preserve', '--target=es2020,edge79,firefox67,chrome64,safari12', '--format=esm',
    '--sourcemap=external', `--outfile=${esbuildFile}`, row.file,
  ], { output, label: label + '-esbuild', timeoutMs: 30000,
    env: { PATH: '/usr/bin:/bin', GOMAXPROCS: '2', TMPDIR: join(output, 'tmp') } });
  assert.equal(run.code, 0, `Source prepass esbuild failed: ${row.file}`);
  assert.equal(run.signal, null); assert.equal(run.timedOut, false);
  let code = esbuildFile, map = esbuildFile + '.map', babelReceipt = null;
  if (/\.[jt]sx$/.test(row.file)) {
    const jobFile = join(output, 'jobs', label + '.job.json');
    const destination = base + '.jsx.js', receipt = join(output, 'jobs', label + '.receipt.json');
    write(jobFile, { kind: 'babel', input: esbuildFile, filename: row.file,
      destination, inputMap: map, receipt });
    const transformed = await execute(manifest.node.file, ['--max-old-space-size=128',
      join(output, 'executor.private.mjs'), '--transform', output, '--job', jobFile],
    { output, label: label + '-babel', timeoutMs: 30000 });
    assert.equal(transformed.code, 0, `Source prepass Babel failed: ${row.file}`);
    assert.equal(transformed.signal, null); assert.equal(transformed.timedOut, false);
    const result = json(receipt); assert.equal(result.ok, true);
    // Keep full diagnostics on disk; the main phase retains only receipt hashes.
    babelReceipt = boundedHash(receipt, CAPS.childOutputBytes);
    code = destination; map = destination + '.map';
  }
  const record = { key, file: row.file, sourceSha256: row.sha256, builderSha256: manifest.builderSha256,
    code: boundedHash(code, CAPS.childOutputBytes), map: boundedHash(map, CAPS.childOutputBytes),
    esbuildProcessReceipt: boundedHash(join(output, label + '-esbuild-process.private.json')),
    babelReceipt };
  write(base + '.module.json', record);
  return record;
}
async function pretransformSources(output, manifest) {
  const report = { phase: 'source-prepass', status: 'FAILED', completed: 0,
    total: manifest.sourceCodeModules.length, startedAt: new Date().toISOString() };
  let used = new Map();
  const inspect = installInputGuard(manifest, used);
  try {
    phaseProgress(output, 'source-prepass', { event: 'start', modules: report.total });
    await forEachSequential(manifest.sourceCodeModules, async (row, index) => {
      inspect(row.file);
      const record = await pretransformModule(output, manifest, row, index);
      const compact = { file: row.file, key: record.key, sourceSha256: row.sha256,
        codeSha256: record.code.sha256, mapSha256: record.map.sha256 };
      fs.appendFileSync(join(output, 'source-cache-index.private.jsonl'), JSON.stringify(compact) + '\n',
        { mode: 0o600 });
      report.completed += 1;
      phaseProgress(output, 'source-prepass', { event: 'module-cached', completed: report.completed,
        total: report.total, file: row.file, codeBytes: record.code.bytes, mapBytes: record.map.bytes });
    });
    report.status = 'SOURCE_PREPASS_COMPLETE';
    report.index = boundedHash(join(output, 'source-cache-index.private.jsonl'), 2 * 1024 ** 2);
  } catch (error) {
    report.failure = { message: error.message, stack: error.stack }; process.exitCode = 1;
  } finally {
    report.image = processImage(process.pid);
    try { assertMemoryImage(report.image, process.pid); }
    catch (error) {
      report.resourceFailure = { message: error.message, code: 'MAIN_PHASE_MEMORY_BOUND' };
      report.failure ??= report.resourceFailure; report.status = 'FAILED'; process.exitCode = 1;
    }
    report.finishedAt = new Date().toISOString();
    write(join(output, 'source-prepass-result.private.json'), report);
    used.clear(); used = null;
  }
  if (report.status === 'SOURCE_PREPASS_COMPLETE') phaseExec(output, 'link', manifest);
}
export async function compileInner(output) {
  const manifest = checkManifest(output);
  const isolation = validateSandbox(readOriginal('/proc/self/status', 'utf8'),
    readOriginal('/proc/self/mountinfo', 'utf8'),
    Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
    manifest, readOriginal('/proc/net/route', 'utf8'), networkInterfacesFromProc(readOriginal('/proc/net/dev', 'utf8')));
  write(join(output, 'sandbox-ready.private.json'), { ...isolation, image: processImage(process.pid),
    networkIpv6Routes: readOriginal('/proc/net/ipv6_route', 'utf8') });
  const until = Date.now() + 15000;
  while (!fs.existsSync(join(output, 'compile-gate.private.json'))) {
    assert.ok(Date.now() < until, 'Kernel cgroup gate was not released'); await pause(25);
  }
  const gate = json(join(output, 'compile-gate.private.json'));
  assert.equal(gate.memoryMax, CAPS.compileBytes); assert.equal(gate.memorySwapMax, 0);
  if (manifest.mode === 'isolation-probe') {
    write(join(output, 'compile-result.private.json'), { status: 'ISOLATION_PREFLIGHT_ONLY_NO_COMPILE',
      isolation, image: processImage(process.pid), compileExecuted: false });
    return;
  }
  phaseExec(output, 'source-prepass', manifest);
}
export async function compilePhase(output, phase) {
  assert.ok(['source-prepass', 'link'].includes(phase), 'Unsupported compiler phase');
  const manifest = checkManifest(output);
  assert.equal(manifest.mode, 'compile');
  const isolation = validateSandbox(readOriginal('/proc/self/status', 'utf8'), readOriginal('/proc/self/mountinfo', 'utf8'),
    Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
    manifest, readOriginal('/proc/net/route', 'utf8'), networkInterfacesFromProc(readOriginal('/proc/net/dev', 'utf8')));
  assert.ok(process.execArgv.includes('--max-old-space-size=256'), 'Phase main heap cap not selected');
  const gate = json(join(output, 'compile-gate.private.json'));
  assert.equal(gate.memoryMax, CAPS.compileBytes); assert.equal(gate.memorySwapMax, 0);
  if (phase === 'source-prepass') { await pretransformSources(output, manifest); return; }
  const prepass = json(join(output, 'source-prepass-result.private.json'));
  assert.equal(prepass.status, 'SOURCE_PREPASS_COMPLETE');
  assert.equal(prepass.completed, manifest.sourceCodeModules.length);
  assert.equal(boundedHash(prepass.index.file, 2 * 1024 ** 2).sha256, prepass.index.sha256);
  phaseProgress(output, 'link', { event: 'start', sourceCacheIndexSha256: prepass.index.sha256 });
  const used = new Map(), inspect = installInputGuard(manifest, used);
  const report = { status: 'COMPILE_FAILED', inputPlanSha256: BASIS.planSha256,
    sourceFingerprint: manifest.sourceFingerprint, isolation, startedAt: new Date().toISOString(),
    resolutions: [], modules: [], transforms: [], warnings: [], outputs: [], externalStrings: manifest.external };
  const serial = serialTasks();
  let jobCount = 0, bundle;
  const pinned = new Map([...manifest.sources, ...manifest.files].map(row => [row.file, row]));
  const safeModule = id => {
    if (id.startsWith('\0')) return null;
    const file = fs.realpathSync(id.split('?')[0]), pin = pinned.get(file);
    assert.ok(pin, `UNEXPECTED_MODULE_INPUT: ${file}`); inspect(file);
    assert.equal(boundedHash(file).sha256, pin.sha256, `DRIFTING_MODULE_INPUT: ${file}`);
    if (/\.[cm]?[jt]sx?$/.test(file))
      assert.ok(pin.bytes <= (within(join(output, 'source'), file) ? CAPS.sourceModule : CAPS.dependencyModule),
        `Per-module transform input bound: ${file}`);
    return { ...pin, file };
  };
  try {
    stage(output, 'load-pinned-rollup-and-plugins');
    const rollup = tool(manifest, 'rollup'), resolver = tool(manifest, '@rollup/plugin-node-resolve');
    const common = tool(manifest, '@rollup/plugin-commonjs'), jsonPlugin = tool(manifest, '@rollup/plugin-json');
    const scss = tool(manifest, 'rollup-plugin-scss');
    const sourceRoot = join(output, 'source', component, 'src');
    const transformPlugin = {
      name: 'owned-sequential-pinned-transform',
      async transform(code, id) {
        if (id.startsWith('\0') || !/\.[cm]?[jt]sx?$/.test(id)) return null;
        const input = safeModule(id);
        report.modules.push({ ...input, kind: 'code' });
        assert.ok(report.modules.length <= CAPS.modules);
        if (!within(sourceRoot, input.file)) return null;
        assert.ok(input.bytes <= CAPS.sourceModule);
        const cached = readModuleCache(output, input, manifest.builderSha256);
        report.transforms.push({ filename: id, kind: 'verified-disk-cache',
          codeSha256: cached.code.sha256, mapSha256: cached.map.sha256 });
        if (report.transforms.length % 20 === 0) phaseProgress(output, 'link', {
          event: 'cached-source-loaded', completed: report.transforms.length, file: id });
        return { code: readOriginal(cached.code.file, 'utf8'), map: json(cached.map.file) };
      },
    };
    const authority = {
      name: 'owned-exact-external-and-input-audit',
      async resolveId(source, importer, options) {
        if (manifest.external.includes(source)) return { id: source, external: true };
        if (source.startsWith('\0')) return null;
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
        report.resolutions.push({ source, importer: importer ?? null, resolved });
        assert.ok(report.resolutions.length <= 24000);
        if (!resolved) {
          const error = new Error(`UNRESOLVED_IMPORT: ${source} from ${importer}`);
          serial.abort(error); throw error;
        }
        if (resolved.external) throw new Error(`UNEXPECTED_EXTERNAL_IMPORT: ${source}`);
        if (!resolved.id.startsWith('\0')) safeModule(resolved.id);
        return resolved;
      },
      load(id) {
        if (id.startsWith('\0')) return null;
        const row = safeModule(id);
        if (row && !report.modules.some(value => value.file === row.file)) report.modules.push({ ...row, kind: 'loaded' });
        return null;
      },
    };
    const sassAdapter = { renderSync(options) {
      phaseProgress(output, 'style', { event: 'sass-start', bytes: Buffer.byteLength(options.data) });
      const suffix = String(++jobCount).padStart(5, '0'), base = join(output, 'jobs', suffix);
      const job = { kind: 'sass', destination: base + '.css', receipt: base + '.receipt.json',
        options: { data: options.data, includePaths: options.includePaths, outputStyle: options.outputStyle } };
      write(base + '.job.json', job);
      const log = openOriginal(base + '.private.log', 'wx', 0o600);
      let run;
      try {
        run = nativeSpawnSync(manifest.node.file, ['--max-old-space-size=128',
          join(output, 'executor.private.mjs'), '--transform', output, '--job', base + '.job.json'],
        { stdio: ['ignore', log, log], timeout: 60000 });
      } finally { fs.closeSync(log); }
      assert.equal(run.status, 0, `Sass transform failed: ${job.receipt}`);
      assert.equal(run.signal, null);
      const result = json(job.receipt); assert.equal(result.ok, true);
      report.transforms.push({ kind: 'sass', result });
      phaseProgress(output, 'style', { event: 'sass-complete', cssBytes: result.cssBytes });
      return { css: readOriginal(job.destination), map: readOriginal(job.destination + '.map') };
    } };
    stage(output, 'rollup-original-entry');
    bundle = await rollup.rollup({
      input: manifest.sourceEntry, external: id => manifest.external.includes(id),
      maxParallelFileOps: 1, preserveEntrySignatures: 'strict',
      plugins: [authority, jsonPlugin.default ? jsonPlugin.default() : jsonPlugin(),
        transformPlugin, resolver.nodeResolve({ browser: false, extensions: RESOLVE_EXTENSIONS }),
        (common.default ?? common)(),
        (scss.default ?? scss)({ sass: sassAdapter, prefix: `@import "${manifest.theme}";`,
          fileName: 'index.css', outputStyle: 'compressed', sourceMap: true, failOnError: true })],
      onwarn(warning) {
        report.warnings.push({ code: warning.code, message: warning.message, id: warning.id });
        if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message);
      },
    });
    stage(output, 'write-system-register-output');
    const built = await bundle.write({ format: 'system', dir: join(output, 'output'),
      entryFileNames: 'index.system.js', chunkFileNames: '[name]-[hash].system.js',
      assetFileNames: '[name][extname]', sourcemap: true, exports: 'named' });
    report.outputs = built.output.map(row => ({
      fileName: row.fileName, type: row.type, bytes: Buffer.byteLength(row.type === 'chunk' ? row.code : row.source),
      sha256: hash(row.type === 'chunk' ? row.code : row.source),
      ...(row.type === 'chunk' ? { imports: row.imports, dynamicImports: row.dynamicImports,
        exports: row.exports, isEntry: row.isEntry } : {}),
    }));
    validateBuildOutputs(report.outputs, name => readOriginal(join(output, 'output', name)), manifest.external);
    assert.ok(report.outputs.reduce((sum, row) => sum + row.bytes, 0) <= CAPS.outputBytes, 'Output byte bound');
    report.status = 'PRIVATE_SYSTEMJS_CANDIDATE_BUILT_NOT_ACCEPTED';
  } catch (error) {
    serial.abort(error);
    report.failure = { message: error.message, stack: error.stack, code: error.code };
    process.exitCode = 1;
  } finally {
    await serial.drain();
    if (bundle) {
      try { await bundle.close(); }
      catch (error) { report.closeFailure = { message: error.message, stack: error.stack };
        report.status = 'COMPILE_FAILED'; process.exitCode = 1; }
    }
    report.usedToolInputs = [...used.values()];
    report.moduleFingerprint = hash(JSON.stringify(report.modules));
    report.outputFingerprint = hash(JSON.stringify(report.outputs));
    report.resolverPolicy = { browser: false, extensions: RESOLVE_EXTENSIONS,
      change: 'REVIEWED_TSX_ONLY_APPEND_AFTER_ORIGINAL_FOUR_EXTENSIONS',
      actualResolutionFingerprint: hash(JSON.stringify(report.resolutions)) };
    report.importExportFingerprint = hash(JSON.stringify(report.outputs.map(row =>
      ({ fileName: row.fileName, imports: row.imports, dynamicImports: row.dynamicImports, exports: row.exports }))));
    report.image = processImage(process.pid);
    assert.ok(report.image.hwmKiB <= CAPS.mainRssKiB, 'Main process final VmHWM bound');
    report.finishedAt = new Date().toISOString();
    write(join(output, 'compile-result.private.json'), report);
    phaseProgress(output, 'link', { event: 'exit', status: report.status, modules: report.modules.length,
      sourceCacheLoads: report.transforms.filter(row => row.kind === 'verified-disk-cache').length });
  }
}
export function validateBuildOutputs(outputs, read, external) {
  const entry = outputs.find(row => row.type === 'chunk' && row.isEntry);
  assert.ok(entry && entry.exports.includes('IBizVue3') && entry.exports.includes('i18n'), 'Original namespace exports missing');
  assert.match(read(entry.fileName).toString(), /System\.register\s*\(/);
  const names = new Set(outputs.map(row => row.fileName));
  for (const row of outputs) for (const specifier of [...row.imports ?? [], ...row.dynamicImports ?? []])
    assert.ok(external.includes(specifier) || names.has(specifier.replace(/^\.\//, '')),
      `Unexpected output import: ${specifier}`);
  assert.ok(outputs.some(row => row.type === 'asset' && row.fileName === 'index.css' && row.bytes > 0),
    'Missing complete compiled CSS output');
}
export async function controlBuild(output) {
  const manifest = checkManifest(output), report = { status: 'FAILED', compileAttempted: false,
    startedAt: new Date().toISOString(), units: { controller: manifest.controllerUnit, compile: manifest.compileUnit },
    samples: 0, processImages: {}, cleanup: {}, deadlineMs: CAPS.deadlineMs };
  const controlGroup = ownCgroup(), controller = cgroupSnapshot(controlGroup);
  assert.equal(controller.max, CAPS.controllerBytes); assert.equal(controller.swapMax, 0);
  let compileGroup, execution, failure, monitorTimer, deadlineTimer, lastStage = Date.now(), executionClosed = false;
  let mainNodePid = null;
  const samplesFile = join(output, 'memory.private.jsonl'), seen = new Map();
  const stop = () => {
    nativeSpawnSync('/usr/bin/systemctl', ['--user', 'kill', '--kill-whom=all', '--signal=SIGKILL', manifest.compileUnit],
      { timeout: 5000, stdio: 'ignore' });
  };
  const sample = () => {
    try {
      const own = processImage(process.pid);
      assert.ok(own.hwmKiB <= CAPS.controllerRssKiB, 'Outer controller RSS/VmHWM bound');
      const launcher = processImage(manifest.launcherImage.pid);
      assert.equal(launcher.startTicks, manifest.launcherImage.startTicks);
      assert.equal(launcher.exe, '/usr/bin/systemd-run');
      assert.ok(launcher.hwmKiB <= 32 * 1024, 'Outer launcher exceeds reserved 32 MiB');
      const observed = observeCompileCgroup(compileGroup, cgroupSnapshot, () => unitState(manifest.compileUnit));
      if (observed.removedAfterExit) {
        report.monitorObservedCgroupRemovalAfterExit = observed.unitState; return;
      }
      const current = observed.snapshot;
      assert.equal(current.max, CAPS.compileBytes); assert.equal(current.swapMax, 0);
      assert.ok(current.peak <= CAPS.compileBytes, 'Compile cgroup peak over hard limit');
      let children = 0, sum = own.rssKiB + launcher.rssKiB;
      const images = [];
      for (const pid of current.pids) {
        try {
          const image = processImage(pid);
          if (!mainNodePid && image.exe === manifest.node.file &&
              (image.cmdline.includes('--inner') || image.cmdline.includes('--phase'))) mainNodePid = pid;
          if (image.pid === mainNodePid) {
            const index = image.cmdline.indexOf('--phase');
            image.phase = index >= 0 ? image.cmdline[index + 1] : 'bootstrap';
            report.lastObservedMainPhase = image.phase;
          }
          images.push(image); seen.set(`${pid}:${image.startTicks}`, image); sum += image.rssKiB;
        } catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error; }
      }
      for (const image of images) if (assertMemoryImage(image, mainNodePid)) children += 1;
      assert.ok(children <= 1, 'More than one owned transform child');
      assert.ok(sum <= CAPS.aggregateBytes / 1024, 'Aggregate owned RSS bound');
      report.samples += 1;
      if (report.samples % 50 === 0) report.lastPhaseProgress = readLastPhaseProgress(output);
      report.compileCgroup = current;
      report.controllerCgroupPeak = cgroupSnapshot(controlGroup).peak;
      report.maxSampledAggregateKiB = Math.max(report.maxSampledAggregateKiB ?? 0, sum);
      for (const image of images) {
        const key = `${image.pid}:${image.startTicks}:${image.exe}:${image.phase ?? 'child'}`, prior = report.processImages[key];
        report.processImages[key] = { ...image, hwmKiB: Math.max(image.hwmKiB, prior?.hwmKiB ?? 0),
          rssPeakKiB: Math.max(image.rssKiB, prior?.rssPeakKiB ?? 0) };
      }
      if (report.samples % 10 === 0) fs.appendFileSync(samplesFile,
        JSON.stringify({ at: Date.now(), current, own, images }) + '\n', { mode: 0o600 });
      if (Date.now() - lastStage > 25000) { console.log('Owned L02 compile running; bounded memory monitoring active'); lastStage = Date.now(); }
    } catch (error) {
      if (error.exitInspectionFailure) report.exitInspectionFailure = error.exitInspectionFailure;
      failure ??= error; stop();
    }
  };
  try {
    stage(output, 'controller-kernel-cap-verified', { controller });
    report.compileCommand = ['/usr/bin/systemd-run', ...compileUnitArguments(output, manifest)];
    execution = runObserved('/usr/bin/systemd-run', compileUnitArguments(output, manifest),
      { output, label: 'compile-unit', timeoutMs: CAPS.deadlineMs })
      .then(value => { executionClosed = true; return value; },
        error => { executionClosed = true; throw error; });
    report.compileAttempted = true;
    deadlineTimer = setTimeout(() => { failure ??= new Error('Total build deadline exceeded'); stop(); }, CAPS.deadlineMs);
    const startupDeadline = Date.now() + 12000;
    let state;
    while (Date.now() < startupDeadline) {
      try {
        state = unitState(manifest.compileUnit);
        if (state.ControlGroup && Number(state.MainPID) > 0) break;
      } catch (error) { report.startupDiagnostic = error.message; }
      await pause(30);
    }
    assert.ok(state?.ControlGroup && Number(state.MainPID) > 0, 'Owned compile unit did not start');
    assert.equal(Number(state.MemoryMax), CAPS.compileBytes); assert.equal(Number(state.MemorySwapMax), 0);
    compileGroup = join('/sys/fs/cgroup', state.ControlGroup);
    const cap = cgroupSnapshot(compileGroup);
    assert.equal(cap.max, CAPS.compileBytes); assert.equal(cap.swapMax, 0);
    monitorTimer = setInterval(sample, 20); sample();
    const readyDeadline = Date.now() + 12000;
    while (!fs.existsSync(join(output, 'sandbox-ready.private.json'))) {
      assert.ok(Date.now() < readyDeadline && !failure && !executionClosed, 'Sandbox readiness failed'); await pause(25);
    }
    if (!mainNodePid) sample();
    assert.ok(mainNodePid, 'Owned main Node identity not observed before compile gate');
    write(join(output, 'compile-gate.private.json'), { memoryMax: cap.max, memorySwapMax: cap.swapMax,
      controllerMemoryMax: controller.max, controllerSwapMax: controller.swapMax,
      compileGroup, at: new Date().toISOString() });
    report.execution = await execution;
    sample();
    let compiledFailure;
    report.lastPhaseProgress = readLastPhaseProgress(output);
    for (const name of ['compile-result.private.json', 'source-prepass-result.private.json'])
      if (fs.existsSync(join(output, name))) compiledFailure ??= json(join(output, name)).failure;
    if (!compiledFailure && report.execution.code !== 0) {
      const log = join(output, 'compile-unit.private.log');
      assert.ok(fs.statSync(log).size <= 8 * 1024 ** 2, 'Native diagnostic log bound');
      compiledFailure = diagnoseNativeFailure(readOriginal(log, 'utf8'), report.execution.code, report.lastPhaseProgress);
    }
    const failures = prioritizeFailures(compiledFailure, failure);
    if (failures) {
      Object.assign(report, failures);
      throw new Error(failures.primaryFailure.message);
    }
    assert.equal(report.execution.code, 0, 'Owned compile failed; inspect compile-result or compile-unit log');
    assert.equal(report.execution.signal, null); assert.equal(report.execution.timedOut, false);
    report.status = json(join(output, 'compile-result.private.json')).status;
  } catch (error) {
    failure ??= error; report.failure = { message: error.message, stack: error.stack };
    stop();
    if (execution) {
      try { report.execution = await execution; } catch (launchError) { report.launchFailure = launchError.message; }
    }
  } finally {
    clearInterval(monitorTimer); clearTimeout(deadlineTimer);
    try {
      const state = unitState(manifest.compileUnit); report.finalUnitState = state;
      if (!['inactive', 'failed'].includes(state.ActiveState) || Number(state.MainPID) !== 0) {
        executeSync('/usr/bin/systemctl', ['--user', 'stop', manifest.compileUnit]); report.finalUnitState = unitState(manifest.compileUnit);
      }
      assert.equal(Number(report.finalUnitState.MainPID), 0);
      assert.ok(['inactive', 'failed'].includes(report.finalUnitState.ActiveState));
      if (compileGroup && fs.existsSync(compileGroup)) {
        report.finalCompileCgroup = cgroupSnapshot(compileGroup);
        assert.equal(report.finalCompileCgroup.pids.length, 0);
      }
      for (const image of seen.values()) {
        try { assert.notEqual(processImage(image.pid).startTicks, image.startTicks, 'Owned process still alive'); }
        catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error; }
      }
      if (report.finalUnitState.LoadState !== 'not-found') {
        const reset = nativeSpawnSync('/usr/bin/systemctl', ['--user', 'reset-failed', manifest.compileUnit],
          { timeout: 5000, encoding: 'utf8' });
        assert.ok(reset.status === 0 || unitState(manifest.compileUnit).LoadState === 'not-found');
      }
      report.cleanup.compileUnitStoppedAndUnloaded = unitState(manifest.compileUnit).ControlGroup === '';
      report.cleanup.compileCgroupAbsent = !compileGroup || !fs.existsSync(compileGroup);
      assert.ok(report.cleanup.compileUnitStoppedAndUnloaded && report.cleanup.compileCgroupAbsent);
      report.cleanup.allObservedOwnedCompileImagesExited = true;
      report.cleanup.compileWaiterClosed = report.execution?.closeObserved === true;
    } catch (error) {
      report.cleanup.failure = { message: error.message, stack: error.stack }; report.status = 'CLEANUP_FAILED';
      failure ??= error;
    }
    report.controllerImage = processImage(process.pid);
    report.controllerCgroupFinal = cgroupSnapshot(controlGroup);
    try { report.inputStability = verifyFinalInputs(output); }
    catch (error) { report.inputStabilityFailure = error.message; failure ??= error; report.status = 'INPUT_STABILITY_FAILED'; }
    report.finishedAt = new Date().toISOString();
    write(join(output, 'controller-result.private.json'), report);
  }
  if (failure) process.exitCode = 1;
  return report;
}
export function prioritizeFailures(compileFailure, monitorFailure) {
  if (!compileFailure && !monitorFailure) return null;
  const monitored = monitorFailure && { message: monitorFailure.message, stack: monitorFailure.stack, code: monitorFailure.code };
  return { primaryFailure: compileFailure ?? monitored,
    nativeCompileFailure: compileFailure ?? null, monitorFailure: monitored ?? null };
}
export function verifyFinalInputs(output) {
  const manifest = checkManifest(output), failures = [];
  for (const pin of [...manifest.files, ...manifest.sources, manifest.node, manifest.guard]) {
    try { assert.equal(boundedHash(pin.file, pin === manifest.node ? 256 * 1024 ** 2 : CAPS.perFile).sha256, pin.sha256); }
    catch (error) { failures.push({ file: pin.file, reason: error.message }); }
  }
  assert.equal(failures.length, 0, encode(failures));
  return { files: manifest.files.length, immutableSources: manifest.sources.length, stable: true,
    filesFingerprint: hash(JSON.stringify(manifest.files)), sourcesFingerprint: hash(JSON.stringify(manifest.sources)) };
}
export function launchBuild(output, mode = 'compile') {
  const manifest = prepareBuild(output, workspace, mode);
  const args = ['--user', `--unit=${manifest.controllerUnit}`, '--wait', '--pipe', '--collect',
    `--property=MemoryMax=${CAPS.controllerBytes}`, '--property=MemorySwapMax=0',
    '--property=TasksMax=48', '--property=LimitCORE=0', '--property=KillMode=control-group',
    '--property=TimeoutStopSec=5', '--property=RuntimeMaxSec=605',
    manifest.node.file, '--max-old-space-size=96', join(output, 'executor.private.mjs'), '--controller', output];
  write(join(output, 'controller-command.private.json'), { executable: '/usr/bin/systemd-run', args });
  // Replace the preparation image: no unbounded waiting Node overlaps compilation.
  process.execve('/usr/bin/systemd-run', ['/usr/bin/systemd-run', ...args], {
    PATH: process.env.PATH, LANG: process.env.LANG ?? 'C.UTF-8',
    XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`,
    DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS ?? `unix:path=/run/user/${process.getuid()}/bus`,
  });
}
export function finalizeBuild(output) {
  const manifest = checkManifest(output), result = { cleanup: {}, at: new Date().toISOString() };
  for (const [kind, unit] of [['compile', manifest.compileUnit], ['controller', manifest.controllerUnit]]) {
    const state = unitState(unit);
    assert.equal(Number(state.MainPID), 0);
    assert.ok(['inactive', 'failed'].includes(state.ActiveState));
    if (state.ControlGroup) {
      const path = join('/sys/fs/cgroup', state.ControlGroup);
      if (fs.existsSync(path)) assert.equal(cgroupSnapshot(path).pids.length, 0);
    }
    if (state.LoadState !== 'not-found') {
      executeSync('/usr/bin/systemctl', ['--user', 'stop', unit]);
      const reset = nativeSpawnSync('/usr/bin/systemctl', ['--user', 'reset-failed', unit],
        { timeout: 5000, encoding: 'utf8' });
      assert.ok(reset.status === 0 || unitState(unit).LoadState === 'not-found');
    }
    result.cleanup[kind] = unitState(unit);
    assert.equal(result.cleanup[kind].ControlGroup, '');
  }
  const controlled = json(join(output, 'controller-result.private.json'));
  assert.equal(controlled.cleanup.allObservedOwnedCompileImagesExited, true);
  for (const image of Object.values(controlled.processImages)) {
    try { assert.notEqual(processImage(image.pid).startTicks, image.startTicks); }
    catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error; }
  }
  result.inputStability = verifyFinalInputs(output);
  result.compileStatus = controlled.status;
  result.allOwnedUnitsProcessesExited = true;
  write(join(output, 'final.private.json'), result);
  return result;
}
if (process.argv[1] && resolve(process.argv[1]) === scriptFile) {
  try {
    const { values } = parseArgs({ strict: true, options: {
      output: { type: 'string' }, execute: { type: 'boolean' }, probe: { type: 'boolean' },
      controller: { type: 'string' }, inner: { type: 'string' }, phase: { type: 'string' },
      'phase-output': { type: 'string' },
      transform: { type: 'string' }, job: { type: 'string' }, finalize: { type: 'string' },
    } });
    if (values.controller) await controlBuild(resolve(values.controller));
    else if (values.inner) await compileInner(resolve(values.inner));
    else if (values.phase) await compilePhase(resolve(values['phase-output']), values.phase);
    else if (values.transform) await transformJob(resolve(values.transform), resolve(values.job));
    else if (values.finalize) console.log(JSON.stringify(finalizeBuild(resolve(values.finalize))));
    else {
      assert.ok(values.output, '--output is required');
      const output = resolve(values.output);
      assert.ok(!values.probe || values.execute, '--probe requires --execute');
      const result = values.execute ? launchBuild(output, values.probe ? 'isolation-probe' : 'compile') : prepareBuild(output);
      console.log(JSON.stringify({ prepared: true, executed: !!values.execute, output,
        status: result.status ?? 'RECEIPTS_WRITTEN', accepted: false }));
    }
  } catch (error) { console.error(error.stack); process.exitCode = 1; }
}
