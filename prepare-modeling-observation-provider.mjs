#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const self = fileURLToPath(import.meta.url), workspace = path.resolve(path.dirname(self), '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const sourceBase = 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/sysutil/';
const classBase = 'net/ibizsys/modeling/core/sysutil/';
export const MODELING_PROVIDER = Object.freeze({
  provider: 'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar',
  sha256: 'b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c',
  bytes: 325037966, module: 'BOOT-INF/lib/ibiz-modeling-core-8.1.0.584.1.jar',
  moduleSha256: 'a92ca5b0aaed4670c1ee85bf3cfae2c12aea6dd94cb8e0712fd6ea98995998af',
});
export const MODELING_PRODUCTION = Object.freeze([
  Object.freeze({ path: sourceBase + 'ModelingNativeProvisioningSysUtilRuntime.java',
    sha256: '6bb8a77d0b42d3c45328c1b83068c6d0a0606bb73f81d0be3638b2535d469dd4',
    entry: classBase + 'ModelingNativeProvisioningSysUtilRuntime.class',
    classSha256: 'ed8bbc6b907a5d370f62d1b53c8231fd40169a57f1e937a94d95d96275f4c20d', classBytes: 31031 }),
  Object.freeze({ path: sourceBase + 'ModelingNativeProvisioningDevOpsUtilRuntime.java',
    sha256: 'e1ffda4a294c9d2e6c42b74af4ab9c2cde9a02ab359d0876fec1901aec183274',
    entry: classBase + 'ModelingNativeProvisioningDevOpsUtilRuntime.class',
    classSha256: '26f7aebc722dc605cde5e4c1d3c7929f37b2c8240bb0ba9397c240d998c5d6e9', classBytes: 5646 }),
]);
export const MODELING_LIMITS = Object.freeze({ memory: 448 * 1024 ** 2, aggregateKiB: 640 * 1024,
  nodeKiB: 192 * 1024, tasks: 64, output: 1024 ** 3, stream: 2 * 1024 ** 2,
  overallMs: 180000, workMs: 165000, commandMs: 60000, maxHelperCommands: 7 });
const helper = 'scripts/fixtures/PrepareModelingObservationProvider.java';
const testSource = 'scripts/tests/modeling-observation-provider.test.mjs';
const authorPlan = '.artifacts/modeling-native-own-session-20261204-b04d470c/native-plan.private.json';
const reviewRoot = '.artifacts/modeling-native-observation-review-20261205-r2-fa3c302b';
const evidence = Object.freeze([
  { path: authorPlan, sha256: 'f329d2da5dc5cdcfc603a1e0624682a8d626e54c4ce20a0856eb31cc07881e92' },
  { path: reviewRoot + '/derived-plan.private.json', sha256: '2279e4327bd565a62ccd163b367f42905a872a7cb29734d51d631db647f87079' },
  { path: reviewRoot + '/class-test-retention.private.json', sha256: '62657b8cf0377ef361a5122585e4ae72ca9a808e5f1cff5c270564691a1394bd' },
  { path: reviewRoot + '/report.private.md', sha256: '8685a7f14864ee6185692dcb6d105a2f9e2d909b48bb9ba6a8def7301ac7f830' },
]);

export function streamModelingPin(file) {
  assert.equal(path.resolve(file), file, 'CANONICAL_INPUT_REQUIRED');
  assert.equal(fs.realpathSync(file), file, 'SYMLINK_INPUT_REFUSED');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd, { bigint: true });
    assert(before.isFile() && before.nlink === 1n, 'SINGLE_LINK_REGULAR_INPUT_REQUIRED');
    assert(before.size <= 512n * 1024n ** 2n, 'INPUT_BYTE_BOUND');
    const digest = createHash('sha256'), buffer = Buffer.alloc(65536);
    let bytes = 0, count;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null))) {
      bytes += count; digest.update(buffer.subarray(0, count));
    }
    const after = fs.fstatSync(fd, { bigint: true }), current = fs.lstatSync(file, { bigint: true });
    for (const key of ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'nlink']) {
      assert.equal(before[key], after[key], 'INPUT_CHANGED_DURING_HASH');
      assert.equal(before[key], current[key], 'INPUT_PATH_CHANGED_DURING_HASH');
    }
    assert.equal(BigInt(bytes), before.size);
    return { path: file, bytes, sha256: digest.digest('hex') };
  } finally { fs.closeSync(fd); }
}
function check(row) {
  const actual = streamModelingPin(path.resolve(workspace, row.path));
  assert.equal(actual.sha256, row.sha256, 'INPUT_PIN_DRIFT: ' + actual.path);
  if (row.bytes !== undefined) assert.equal(actual.bytes, row.bytes);
  return actual;
}
function readJson(row) {
  const actual = check(row); assert(actual.bytes <= 2 * 1024 ** 2);
  return JSON.parse(fs.readFileSync(actual.path, 'utf8'));
}
export function assertModelingArchiveName(name) {
  assert(typeof name === 'string' && name.length > 0 && name.length <= 4096);
  assert(!name.startsWith('/') && !/[\\:\x00-\x1f\x7f]/.test(name), 'UNSAFE_ARCHIVE_NAME');
  const parts = name.replace(/\/$/, '').split('/');
  assert(parts.every(part => part && part !== '.' && part !== '..'), 'UNSAFE_ARCHIVE_NAME');
  assert(!/^META-INF\/(?:[^/]+\.(SF|RSA|DSA|EC)|SIG-[^/]+)$/i.test(name), 'SIGNED_ARCHIVE_REQUIRES_REVIEW');
}
export function validateModelingProduction(rows) {
  assert.equal(rows.length, 2, 'EXACT_TWO_PRODUCTION_CLASSES');
  assert.equal(new Set(rows.map(row => row.entry)).size, 2, 'DUPLICATE_PRODUCTION_CLASS');
  for (const expected of MODELING_PRODUCTION) {
    const row = rows.find(value => value.entry === expected.entry);
    assert(row, 'UNREVIEWED_PRODUCTION_CLASS');
    assert.equal(row.sha256, expected.classSha256, 'COMPILED_BYTES_DIFFER_FROM_REVIEW');
    assert.equal(row.bytes, expected.classBytes);
    assert.equal(row.major, 61, 'PRODUCTION_CLASS_MAJOR61_REQUIRED');
  }
}
export function modelingClasspath(index, dependencies) {
  assert.equal(dependencies.length, 496, 'EXACT_496_DEPENDENCIES_REQUIRED');
  const known = new Set(dependencies.map(row => 'BOOT-INF/lib/' + path.basename(row.path)));
  assert.equal(known.size, 496);
  const names = index.replace(/\r?\n$/, '').split(/\r?\n/).map(line => {
    assert.match(line, /^- "(?:BOOT-INF\/lib\/)?[A-Za-z0-9_.+-]+\.jar"$/, 'CLASSPATH_INDEX_FORMAT');
    const value = JSON.parse(line.slice(2));
    return value.startsWith('BOOT-INF/lib/') ? value : 'BOOT-INF/lib/' + value;
  });
  assert.equal(names.length, 496); assert.equal(new Set(names).size, 496);
  for (const name of names) assert(known.has(name), 'CLASSPATH_INDEX_SUBSTITUTION');
  return names;
}
export function validateModelingDelta(before, after, mode, targets) {
  assert(['additions', 'module'].includes(mode));
  assert.equal(before.archiveComment, after.archiveComment);
  assert.equal(before.archiveCommentWasNull, after.archiveCommentWasNull);
  const originals = before.entries, next = after.entries;
  for (const rows of [originals, next]) {
    assert.equal(new Set(rows.map(row => row.entry)).size, rows.length, 'DUPLICATE_ARCHIVE_ENTRY');
    for (const row of rows) {
      assertModelingArchiveName(row.entry);
      for (const key of ['method', 'time', 'timeLocal', 'modified', 'access', 'created', 'comment',
        'extra', 'bytes', 'crc', 'sha256', 'compressedBytes']) assert(Object.hasOwn(row, key), 'INCOMPLETE_ENTRY_METADATA');
      assert([0, 8].includes(row.method));
      assert.match(row.sha256, /^[a-f0-9]{64}$/);
    }
  }
  const expectedNames = mode === 'additions' ? MODELING_PRODUCTION.map(row => row.entry) : [MODELING_PROVIDER.module];
  assert.deepEqual(Object.keys(targets), expectedNames);
  assert.equal(next.length, originals.length + (mode === 'additions' ? 2 : 0), 'ENTRY_SET_DRIFT');
  const comparable = (row, target) => Object.fromEntries(Object.entries(row).filter(([key]) =>
    key !== 'compressedBytes' && (!target || !['bytes', 'crc', 'sha256'].includes(key))));
  for (let i = 0; i < originals.length; i++) {
    const row = originals[i], actual = next[i], target = mode === 'module' && row.entry === MODELING_PROVIDER.module;
    assert.equal(actual.entry, row.entry, 'ENTRY_ORDER_DRIFT');
    assert.deepEqual(comparable(actual, target), comparable(row, target), 'PAYLOAD_OR_METADATA_DRIFT');
    if (target) {
      assert.equal(actual.sha256, targets[row.entry]);
      assert.notEqual(actual.sha256, row.sha256, 'UNCHANGED_REPLACEMENT');
    }
  }
  for (const [i, name] of expectedNames.entries()) {
    const row = mode === 'additions' ? next[originals.length + i] : next.find(value => value.entry === name);
    assert(row, 'MISSING_REQUIRED_DELTA'); assert.equal(row.entry, name);
    assert.equal(row.sha256, targets[name]);
    if (mode === 'additions') {
      assert(!originals.some(value => value.entry === name), 'ADDITION_ALREADY_EXISTS');
      assert.equal(row.method, 8);
    }
  }
  return { existingEntries: originals.length, added: mode === 'additions' ? 2 : 0,
    replaced: mode === 'module' ? 1 : 0, completePayloadMetadataOrderVerified: true };
}
export function validateModelingOutput(output, base = workspace, create = false) {
  assert.equal(path.resolve(output), output, 'CANONICAL_OUTPUT_REQUIRED');
  const parent = path.join(base, '.artifacts');
  assert.equal(path.dirname(output), parent, 'EXACT_PRIVATE_OUTPUT_PARENT_REQUIRED');
  assert.match(path.basename(output), /^modeling-observation-provider-20261205-[a-z0-9-]{8,80}$/);
  assert.equal(fs.realpathSync(parent), parent);
  assert(!fs.existsSync(output) && !fs.lstatSync(parent).isSymbolicLink(), 'OUTPUT_NOT_FRESH');
  try { fs.lstatSync(output); assert.fail('OUTPUT_NOT_FRESH'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (create) fs.mkdirSync(output, { mode: 0o700 });
  return output;
}
const caps = Object.freeze(['-Xmx192m', '-XX:MaxMetaspaceSize=128m', '-XX:ReservedCodeCacheSize=32m',
  '-XX:+UseSerialGC', '-XX:ActiveProcessorCount=2', '-Xss512k', '-XX:-UsePerfData']);
export function modelingBuildPlan(output) {
  validateModelingOutput(output);
  const original = readJson(evidence[0]), reviewed = readJson(evidence[1]), retained = readJson(evidence[2]);
  check(evidence[3]);
  assert.equal(original.originalLibraryPins.length, 496);
  const libraries = original.originalLibraryPins.map(row => {
    const actual = reviewed.inputPins.find(value => value.path === path.resolve(workspace, row.path));
    assert(actual && actual.sha256 === row.sha256 && actual.bytes > 0, 'REVIEWED_DEPENDENCY_ROLE_REQUIRED');
    return actual;
  });
  assert.equal(new Set(libraries.map(row => path.basename(row.path))).size, 496);
  for (const source of MODELING_PRODUCTION) {
    check(source);
    const row = retained.inventory.find(value => value.entry === source.entry);
    assert(row && row.bytes === source.classBytes && row.sha256 === source.classSha256);
  }
  const tools = reviewed.inputPins.filter(row => original.toolchain.some(item => item.path === row.path)
    || row.path.endsWith('/openjdk/lib/modules') || ['/usr/bin/bwrap', '/usr/bin/systemd-run', '/usr/bin/systemctl', '/usr/bin/time']
      .includes(row.path) || row.path.endsWith('/offline-network-guard'));
  assert.equal(tools.length, 8);
  const sources = [...MODELING_PRODUCTION.map(({ path: file, sha256 }) => ({ path: path.join(workspace, file), sha256 })),
    streamModelingPin(path.join(workspace, helper))];
  const reviewedFiles = [self, path.join(workspace, testSource)].map(streamModelingPin);
  const token = hash(output).slice(0, 32), unit = `aibiz-modeling-provider-${token}.service`;
  const description = 'aibiz-private-modeling-provider-' + hash(output + sources[2].sha256).slice(0, 32);
  const classes = path.join(output, 'classes'), tmp = path.join(output, 'tmp');
  const dependencies = path.join(output, 'dependency-pins.private.tsv');
  const java = original.toolchain.find(row => path.basename(row.path) === 'java').path;
  const javac = original.toolchain.find(row => path.basename(row.path) === 'javac').path;
  const snapshots = sources.map(row => ({ ...row, snapshot: path.join(output, 'source', path.basename(row.path)) }));
  const archiveArgs = args => [...caps, '-Djava.io.tmpdir=' + tmp, '-Duser.home=' + tmp, '-Duser.timezone=UTC',
    '-cp', classes, 'PrepareModelingObservationProvider', ...args];
  const provider = path.join(workspace, MODELING_PROVIDER.provider);
  return { contract: 'private-modeling-observation-provider-plan-v1', output, unit, description,
    limits: MODELING_LIMITS, evidence, sources: snapshots, reviewedFiles, libraries, tools,
    provider: { path: provider, sha256: MODELING_PROVIDER.sha256, bytes: MODELING_PROVIDER.bytes },
    namespaces: Object.fromEntries(['net', 'pid', 'mnt', 'user', 'ipc', 'uts']
      .map(name => [name, fs.readlinkSync('/proc/self/ns/' + name)])),
    classes, tmp, dependencies, java, javac,
    compile: { command: javac, args: [...caps.map(value => '-J' + value), '-encoding', 'UTF-8', '--release', '17',
      '-proc:none', '-implicit:none', '-sourcepath', '', '-classpath', libraries.map(row => row.path).join(path.delimiter),
      '-d', classes, ...snapshots.map(row => row.snapshot)] },
    helperCommands: [
      { label: 'tiny-zip', command: java, args: archiveArgs(['self-test', classes, path.join(output, 'tiny')]) },
      ...['build-a', 'build-b'].map(label => ({ label, command: java,
        args: archiveArgs(['build', provider, classes, path.join(output, label), dependencies]) })),
      { label: 'verify-artifacts', command: java, args: archiveArgs(['verify', provider, classes,
        path.join(output, 'build-a'), path.join(output, 'build-b'), dependencies]) },
    ], automaticActivation: false, loadedTargetJdkOrRoleAcceptance: false };
}
function write(root, name, value) {
  assert(!path.isAbsolute(name) && name.split('/').every(part => part && part !== '..' && part !== '.'));
  const file = path.join(root, name), data = typeof value === 'string' || Buffer.isBuffer(value) ? value :
    JSON.stringify(value, null, 2) + '\n';
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 });
  return streamModelingPin(file);
}
export function readModelingLaunchPacket(root, name) {
  assert(['launch-start.private.json', 'launch-accepted.private.json'].includes(name));
  const file = path.join(root, name), completionPath = file + '.complete';
  try { fs.lstatSync(completionPath); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const keys = ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs', 'uid', 'mode', 'nlink'];
  const identity = stat => Object.fromEntries(keys.map(key => [key, stat[key]]));
  function read(file, limit) {
    const before = fs.lstatSync(file);
    assert(before.isFile() && !before.isSymbolicLink() && before.nlink === 1
      && before.uid === process.geteuid() && (before.mode & 0o077) === 0 && before.size <= limit,
    'UNSAFE_LAUNCH_PACKET');
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let text;
    try {
      assert.deepEqual(identity(fs.fstatSync(fd)), identity(before), 'LAUNCH_PACKET_CHANGED');
      const bytes = Buffer.alloc(limit + 1); let offset = 0, count;
      while (offset < bytes.length && (count = fs.readSync(fd, bytes, offset, bytes.length - offset, null))) offset += count;
      assert(offset <= limit && offset === before.size, 'LAUNCH_PACKET_BYTE_BOUND');
      text = bytes.subarray(0, offset).toString('utf8');
      assert.deepEqual(identity(fs.fstatSync(fd)), identity(before), 'LAUNCH_PACKET_CHANGED');
      assert.deepEqual(identity(fs.lstatSync(file)), identity(before), 'LAUNCH_PACKET_CHANGED');
    } finally { fs.closeSync(fd); }
    return { path: file, bytes: before.size, sha256: hash(text), identity: identity(before), text };
  }
  // The empty exclusive marker has no partially written content to observe.
  const { text: empty, ...completion } = read(completionPath, 0);
  assert.equal(empty, '');
  const packet = read(file, 16384);
  assert.deepEqual(identity(fs.lstatSync(completionPath)), completion.identity, 'LAUNCH_COMPLETION_CHANGED');
  return { ...packet, completion };
}
export function publishModelingLaunchPacket(root, name, value) {
  assert(['launch-start.private.json', 'launch-accepted.private.json'].includes(name));
  const text = JSON.stringify(value, null, 2) + '\n';
  assert(Buffer.byteLength(text) <= 16384, 'LAUNCH_PACKET_BYTE_BOUND');
  const packet = write(root, name, text);
  // Publish readiness only after the packet is closed and stably pinned.
  write(root, name + '.complete', '');
  const { text: recorded, ...published } = readModelingLaunchPacket(root, name);
  assert.equal(published.sha256, packet.sha256, 'LAUNCH_PACKET_CHANGED');
  assert.equal(recorded, text, 'LAUNCH_PACKET_CHANGED');
  return published;
}
function image(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'), status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const argv = fs.readFileSync(`/proc/${pid}/cmdline`).toString().split('\0').filter(Boolean);
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return { pid, startTicks: fields[19], parentPID: Number(fields[1]),
      exe: fs.readlinkSync(`/proc/${pid}/exe`),
      namespacePids: (status.match(/^NSpid:\s+(.+)$/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean).map(Number),
      argvSha256: hash(JSON.stringify(argv)),
      argvPrefix: argv.slice(0, 4), argvTail: argv.slice(-8),
      rssKiB: Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0),
      hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)?.[1] ?? 0),
      children: fs.readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number),
      cgroup: fs.readFileSync(`/proc/${pid}/cgroup`, 'utf8').match(/^0::(.+)$/m)?.[1] };
  } catch (error) { if (['ENOENT', 'ESRCH', 'EACCES', 'EINVAL'].includes(error.code)) return null; throw error; }
}
function tree(root, prefix = '') {
  return fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    assert(!entry.isSymbolicLink(), 'OUTPUT_SYMLINK_REFUSED');
    const name = prefix ? prefix + '/' + entry.name : entry.name, file = path.join(root, entry.name);
    if (entry.isDirectory()) return tree(file, name);
    const stat = fs.lstatSync(file); assert(stat.isFile() && stat.nlink === 1, 'OUTPUT_HARDLINK_REFUSED');
    return [{ entry: name, path: file, bytes: stat.size }];
  });
}
async function bounded(root, command, args, label, timeout) {
  const firstAt = new Date().toISOString(), streams = {}, sizes = { stdout: 0, stderr: 0 };
  for (const name of ['stdout', 'stderr'])
    streams[name] = fs.openSync(path.join(root, label + '.' + name + '.private.log'), 'wx', 0o600);
  const child = spawn(command, args, { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: path.join(root, 'tmp'), TMPDIR: path.join(root, 'tmp') } });
  const result = { label, command, args, startedAtUtc: firstAt, first: image(child.pid) };
  const stop = () => {
    const current = image(child.pid);
    if (current && current.startTicks === result.first?.startTicks) process.kill(-child.pid, 'SIGKILL');
  };
  const timer = setTimeout(() => { result.failure = 'COMMAND_TIMEOUT'; stop(); }, timeout);
  const sample = setInterval(() => { const value = image(child.pid); if (value) result.last = value; }, 10);
  for (const name of ['stdout', 'stderr']) child[name].on('data', data => {
    const available = Math.max(0, MODELING_LIMITS.stream - sizes[name]);
    if (available) fs.writeSync(streams[name], data.subarray(0, available));
    sizes[name] += data.length;
    if (sizes[name] > MODELING_LIMITS.stream) { result.failure = 'STREAM_BYTE_BOUND'; stop(); }
  });
  await new Promise(resolve => {
    child.once('error', error => { result.failure = { code: error.code, message: error.message }; });
    child.once('close', (code, signal) => { result.code = code; result.signal = signal; result.closeObserved = true; resolve(); });
  });
  clearTimeout(timer); clearInterval(sample);
  result.endedAtUtc = new Date().toISOString(); result.streamBytes = sizes;
  for (const name of ['stdout', 'stderr']) {
    fs.closeSync(streams[name]); result[name] = streamModelingPin(path.join(root, label + '.' + name + '.private.log'));
  }
  write(root, label + '.command.private.json', result);
  return result;
}
export async function runModelingArtifactInner(plan, planSha256, launchNonce) {
  const root = plan.output, result = { status: 'FAILED', startedAtUtc: new Date().toISOString(), commands: [] };
  try {
    check({ path: path.join(root, 'plan.private.json'), sha256: planSha256 });
    plan.reviewedFiles.forEach(check); plan.sources.forEach(row => check({ path: row.snapshot, sha256: row.sha256 }));
    const current = image(process.pid), cg = '/sys/fs/cgroup' + current.cgroup;
    result.identity = current; assert(current.cgroup.endsWith('/' + plan.unit));
    result.namespaces = Object.fromEntries(Object.keys(plan.namespaces).map(name => [name, fs.readlinkSync('/proc/self/ns/' + name)]));
    for (const name of Object.keys(plan.namespaces)) assert.notEqual(result.namespaces[name], plan.namespaces[name]);
    assert.equal(Number(fs.readFileSync(cg + '/memory.max')), MODELING_LIMITS.memory);
    assert.equal(Number(fs.readFileSync(cg + '/memory.swap.max')), 0);
    assert.equal(Number(fs.readFileSync(cg + '/pids.max')), 64);
    result.cpuMax = fs.readFileSync(cg + '/cpu.max', 'utf8').trim();
    const [quota, period] = result.cpuMax.split(/\s+/).map(Number);
    assert.equal(quota, period * 2);
    result.processLimits = fs.readFileSync('/proc/self/limits', 'utf8');
    assert.match(result.processLimits, /^Max core file size\s+0\s+0\s+/m);
    const status = fs.readFileSync('/proc/self/status', 'utf8');
    assert.match(status, /^NoNewPrivs:\s+1$/m); assert.match(status, /^Seccomp:\s+2$/m);
    result.statusFields = status.split('\n').filter(line => /^(NoNewPrivs|Seccomp):/.test(line));
    result.networkDeviceEvidence = fs.readFileSync('/proc/net/dev', 'utf8');
    result.interfaces = result.networkDeviceEvidence.split('\n').slice(2).map(line => line.split(':')[0].trim()).filter(Boolean).sort();
    assert.deepEqual(result.interfaces, ['lo']);
    result.routes = fs.readFileSync('/proc/net/route', 'utf8');
    assert(!result.routes.split('\n').slice(1).some(line => line.trim().split(/\s+/)[1] === '00000000'));
    result.mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n')
      .filter(line => ['/', root, plan.tmp, '/tmp', '/run'].includes(line.split(' ')[4]));
    assert(result.mounts.some(line => line.split(' ')[4] === '/' && line.split(' ')[5].split(',').includes('ro')));
    assert(result.mounts.some(line => line.split(' ')[4] === root && line.split(' ')[5].split(',').includes('rw')));
    for (const writable of [plan.tmp, '/tmp', '/run'])
      assert(result.mounts.some(line => line.split(' ')[4] === writable && line.split(' ')[5].split(',').includes('rw')));
    assert.match(launchNonce, /^[a-f0-9]{64}$/);
    assert(current.exe === process.execPath && /^\d+$/.test(current.startTicks));
    const payload = { contract: 'modeling-launch-start-v1', nonceId: hash(launchNonce), planSha256,
      unit: plan.unit, description: plan.description,
      identity: { pid: current.pid, startTicks: current.startTicks, exe: current.exe,
        cgroup: current.cgroup, argvSha256: current.argvSha256 } };
    const mac = createHmac('sha256', Buffer.from(launchNonce, 'hex')).update(JSON.stringify(payload)).digest('hex');
    result.launchStart = publishModelingLaunchPacket(root, 'launch-start.private.json', { payload, mac });
    const ackDeadline = performance.now() + 5000;
    const assertAckDeadline = () => assert(performance.now() < ackDeadline, 'LAUNCH_ACCEPTANCE_DEADLINE');
    let received;
    for (;;) {
      assertAckDeadline();
      received = readModelingLaunchPacket(root, 'launch-accepted.private.json');
      if (received) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const { text: ackText, ...ackPin } = received, ack = JSON.parse(ackText);
    assert.deepEqual(Object.keys(ack).sort(), ['mac', 'payload']);
    assert.match(ack.mac, /^[a-f0-9]{64}$/);
    const expectedMac = createHmac('sha256', Buffer.from(launchNonce, 'hex')).update(JSON.stringify(ack.payload)).digest();
    assert(timingSafeEqual(expectedMac, Buffer.from(ack.mac, 'hex')), 'LAUNCH_ACK_AUTHENTICATION');
    assert(ack.payload.contract === 'modeling-launch-accepted-v1' && ack.payload.nonceId === payload.nonceId
      && ack.payload.planSha256 === planSha256 && ack.payload.unit === plan.unit
      && ack.payload.description === plan.description && /^[a-f0-9]{32}$/.test(ack.payload.invocationId)
      && ack.payload.group === current.cgroup && ack.payload.inner.namespacePID === current.pid
      && ack.payload.inner.startTicks === current.startTicks && ack.payload.inner.exe === current.exe
      && ack.payload.inner.argvSha256 === current.argvSha256 && ack.payload.witnessSha256 === result.launchStart.sha256,
    'LAUNCH_ACK_BINDING');
    const { text: repeatedAck, ...repeatedPin } = readModelingLaunchPacket(root, 'launch-accepted.private.json') ?? {};
    assert.deepEqual(repeatedPin, ackPin, 'LAUNCH_ACK_CHANGED');
    assert.equal(repeatedAck, ackText, 'LAUNCH_ACK_CHANGED');
    assertAckDeadline();
    result.launchAccepted = { ...ackPin, invocationId: ack.payload.invocationId,
      hostMainPID: ack.payload.main.pid, hostInnerPID: ack.payload.inner.pid };
    fs.mkdirSync(plan.classes, { mode: 0o700 });
    const start = performance.now();
    async function command(row) {
      const remaining = MODELING_LIMITS.workMs - (performance.now() - start) - 10000;
      assert(remaining > 0, 'OVERALL_DEADLINE');
      if (row.label === 'compile') assertAckDeadline();
      const actual = await bounded(root, '/usr/bin/time', ['-v', '-o', path.join(root, row.label + '.time.private.log'),
        row.command, ...row.args], row.label, Math.min(MODELING_LIMITS.commandMs, remaining));
      result.commands.push(actual);
      assert(actual.closeObserved && actual.code === 0 && actual.signal === null && !actual.failure, 'COMMAND_FAILED: ' + row.label);
    }
    await command({ label: 'compile', ...plan.compile });
    const compiled = tree(plan.classes).map(row => {
      const actual = streamModelingPin(row.path), header = Buffer.alloc(8), fd = fs.openSync(row.path, 'r');
      try { assert.equal(fs.readSync(fd, header, 0, 8, 0), 8); } finally { fs.closeSync(fd); }
      assert.equal(header.readUInt32BE(0), 0xcafebabe);
      return { ...row, ...actual, major: header.readUInt16BE(6) };
    });
    validateModelingProduction(compiled.filter(row => row.entry.startsWith(classBase)));
    assert.deepEqual(compiled.filter(row => !row.entry.startsWith(classBase)).map(row => row.entry).sort(), [
      'PrepareModelingObservationProvider$Checked.class', 'PrepareModelingObservationProvider$Inventory.class',
      'PrepareModelingObservationProvider$Sum.class', 'PrepareModelingObservationProvider.class',
    ].sort());
    write(root, 'compiled-inventory.private.json', compiled);
    assert(plan.helperCommands.length <= MODELING_LIMITS.maxHelperCommands);
    for (const row of plan.helperCommands) {
      await command(row);
      assert(tree(root).reduce((sum, file) => sum + file.bytes, 0) <= MODELING_LIMITS.output, 'TOTAL_PRIVATE_OUTPUT_BOUND');
    }
    const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
    const added = Object.fromEntries(MODELING_PRODUCTION.map(row => [row.entry, row.classSha256]));
    result.deltas = [];
    for (const name of ['build-a', 'build-b']) {
      const directory = path.join(root, name), built = read(path.join(directory, 'result.private.json'));
      const moduleDelta = validateModelingDelta(read(path.join(directory, 'module-before.private.json')),
        read(path.join(directory, 'module-after.private.json')), 'additions', added);
      const providerDelta = validateModelingDelta(read(path.join(directory, 'outer-before.private.json')),
        read(path.join(directory, 'outer-after.private.json')), 'module', { [MODELING_PROVIDER.module]: built.module.sha256 });
      result.deltas.push({ name, moduleDelta, providerDelta, built });
    }
    assert.equal(result.deltas[0].built.candidate.sha256, result.deltas[1].built.candidate.sha256);
    assert.equal(result.deltas[0].built.module.sha256, result.deltas[1].built.module.sha256);
    const verification = read(path.join(root, 'artifact-verification.private.json')); assert.equal(verification.byteEquality, true);
    result.verification = streamModelingPin(path.join(root, 'artifact-verification.private.json'));
    result.status = 'PASS_PRIVATE_ARTIFACT_DELTA_AND_DETERMINISTIC_REPLAY';
  } catch (error) { result.failure = { code: error.code, message: error.message, stack: error.stack }; }
  finally {
    result.endedAtUtc = new Date().toISOString(); result.finalIdentity = image(process.pid);
    write(root, 'inner-result.private.json', result);
  }
  return result;
}
function unitState(unit) {
  const result = spawnSync('/usr/bin/systemctl', ['--user', 'show', unit,
    '--property=LoadState,ActiveState,MainPID,ControlGroup,InvocationID,Description'],
  { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
  assert.equal(result.status, 0); assert.equal(result.signal, null); assert(!result.error);
  const state = {};
  for (const line of result.stdout.trim().split('\n')) {
    const at = line.indexOf('='); assert(at > 0 && !Object.hasOwn(state, line.slice(0, at)));
    state[line.slice(0, at)] = line.slice(at + 1);
  }
  return { state, pid: result.pid, exit: result.status, startNotSampled: true };
}
function unitAbsent(state) {
  return state.LoadState === 'not-found' && state.ActiveState === 'inactive' && state.MainPID === '0'
    && state.ControlGroup === '' && state.InvocationID === '';
}
export function parseModelingBuildArguments(args) {
  assert.equal(args.length, 5, 'EXPLICIT_BUILD_OUTPUT_AND_PLAN_HASH_REQUIRED');
  assert.equal(args[0], '--build'); assert.equal(args[1], '--output'); assert.equal(args[3], '--plan-sha256');
  assert.match(args[4], /^[a-f0-9]{64}$/);
  return { output: args[2], planSha256: args[4] };
}
export async function buildModelingObservationProvider({ output, planSha256 }) {
  assert(process.execArgv.includes('--max-old-space-size=96') && process.execArgv.includes('--max-semi-space-size=4'));
  process.umask(0o077);
  const started = performance.now(), plan = modelingBuildPlan(output);
  const text = JSON.stringify(plan, null, 2) + '\n'; assert.equal(hash(text), planSha256, 'FROZEN_PLAN_DRIFT');
  validateModelingOutput(output, workspace, true);
  const result = { status: 'FAILED', startedAtUtc: new Date().toISOString(), unit: plan.unit,
    description: plan.description, identity: image(process.pid), queries: [], samples: [] };
  const observed = new Map(), inputs = []; let group = null, invocation = null, waiter, done = false;
  let ownership = null, launchNonce = null, launcher = null;
  let waiterCompletion = null;
  let waiterCode, waiterSignal, monitorFailure = null, interval, outsidePeakKiB = 0, unitPeakBytes = 0, launched = false;
  const remember = value => {
    if (!value) return;
    const key = value.pid + ':' + value.startTicks, row = observed.get(key);
    if (row) row.last = value; else observed.set(key, { first: value, last: value });
  };
  const query = () => { const value = unitState(plan.unit); result.queries.push(value); return value.state; };
  function readLaunchPacket() {
    const received = readModelingLaunchPacket(output, 'launch-start.private.json');
    if (!received) return null;
    const { text, ...pin } = received;
    const packet = JSON.parse(text);
    assert.deepEqual(Object.keys(packet).sort(), ['mac', 'payload']);
    assert.match(packet.mac, /^[a-f0-9]{64}$/);
    const expected = createHmac('sha256', Buffer.from(launchNonce, 'hex')).update(JSON.stringify(packet.payload)).digest();
    assert(timingSafeEqual(expected, Buffer.from(packet.mac, 'hex')), 'LAUNCH_WITNESS_AUTHENTICATION');
    return { ...pin, payload: packet.payload };
  }
  const stateShape = state => state.LoadState === 'loaded' && ['active', 'activating', 'deactivating'].includes(state.ActiveState)
    && state.Description === plan.description && /^[a-f0-9]{32}$/.test(state.InvocationID)
    && /^[1-9]\d*$/.test(state.MainPID) && state.ControlGroup.startsWith('/user.slice/')
    && path.posix.normalize(state.ControlGroup) === state.ControlGroup && state.ControlGroup.endsWith('/' + plan.unit);
  function establishOwnership(state) {
    try {
      if (!launchNonce || !launcher || !stateShape(state)) return null;
      const witness = readLaunchPacket(); if (!witness) return null;
      const payload = witness.payload, identity = payload.identity;
      assert(payload.contract === 'modeling-launch-start-v1' && payload.nonceId === hash(launchNonce)
        && payload.planSha256 === planSha256 && payload.unit === plan.unit && payload.description === plan.description,
      'LAUNCH_WITNESS_BINDING');
      const expectedArgv = hash(JSON.stringify([process.execPath, '--max-old-space-size=96', '--max-semi-space-size=4', launcher.path]));
      assert(identity && Number.isSafeInteger(identity.pid) && identity.pid > 0 && /^\d+$/.test(identity.startTicks)
        && identity.exe === process.execPath && identity.cgroup === state.ControlGroup
        && identity.argvSha256 === expectedArgv, 'LAUNCH_WITNESS_IDENTITY');
      const main = image(Number(state.MainPID));
      assert(main && main.exe === '/usr/bin/bwrap' && main.cgroup === state.ControlGroup
        && BigInt(main.startTicks) >= BigInt(result.identity.startTicks), 'LAUNCH_MAIN_IDENTITY');
      const candidates = fs.readFileSync('/sys/fs/cgroup' + state.ControlGroup + '/cgroup.procs', 'utf8')
        .trim().split(/\s+/).filter(Boolean).map(Number).map(image).filter(Boolean).filter(row =>
          row.cgroup === identity.cgroup && row.exe === identity.exe && row.startTicks === identity.startTicks
          && row.namespacePids?.at(-1) === identity.pid && row.argvSha256 === expectedArgv);
      assert.equal(candidates.length, 1, 'LAUNCH_INNER_IDENTITY');
      const inner = candidates[0], seen = new Set(); let cursor = inner;
      for (let depth = 0; cursor && cursor.pid !== main.pid && depth < 8; depth++) {
        assert(!seen.has(cursor.pid) && cursor.cgroup === main.cgroup, 'LAUNCH_ANCESTRY');
        seen.add(cursor.pid); remember(cursor); cursor = image(cursor.parentPID);
      }
      assert(cursor && cursor.pid === main.pid && cursor.startTicks === main.startTicks
        && cursor.exe === main.exe && cursor.cgroup === main.cgroup, 'LAUNCH_ANCESTRY');
      assert.deepEqual(query(), state, 'LAUNCH_UNIT_CHANGED');
      const finalMain = image(main.pid), finalInner = image(inner.pid);
      assert(finalMain && finalMain.startTicks === main.startTicks && finalMain.exe === main.exe
        && finalMain.cgroup === main.cgroup && finalMain.argvSha256 === main.argvSha256
        && finalInner && finalInner.startTicks === inner.startTicks && finalInner.cgroup === inner.cgroup
        && finalInner.exe === inner.exe && finalInner.argvSha256 === inner.argvSha256, 'LAUNCH_PROCESS_CHANGED');
      remember(main); remember(inner);
      const accepted = { contract: 'modeling-launch-accepted-v1', nonceId: hash(launchNonce), planSha256,
        unit: plan.unit, description: plan.description, invocationId: state.InvocationID, group: state.ControlGroup,
        main: { pid: main.pid, startTicks: main.startTicks, exe: main.exe, argvSha256: main.argvSha256 },
        inner: { pid: inner.pid, namespacePID: identity.pid, startTicks: inner.startTicks, exe: inner.exe, argvSha256: inner.argvSha256 },
        witnessSha256: witness.sha256 };
      const mac = createHmac('sha256', Buffer.from(launchNonce, 'hex')).update(JSON.stringify(accepted)).digest('hex');
      const ack = publishModelingLaunchPacket(output, 'launch-accepted.private.json', { payload: accepted, mac });
      return { accepted, witness, ack };
    } catch (error) {
      result.ownershipRefusal = error.message;
      monitorFailure ??= 'LAUNCH_OWNERSHIP_REJECTED';
      return null;
    }
  }
  function owned(state) {
    try {
      if (!ownership || !stateShape(state)) return false;
      const proof = ownership.accepted, main = image(Number(state.MainPID)), witness = readLaunchPacket();
      assert(state.InvocationID === proof.invocationId && state.ControlGroup === proof.group
        && Number(state.MainPID) === proof.main.pid && main && main.startTicks === proof.main.startTicks
        && main.exe === proof.main.exe && main.cgroup === proof.group && main.argvSha256 === proof.main.argvSha256
        && witness?.sha256 === proof.witnessSha256, 'OWNED_LAUNCH_IDENTITY_CHANGED');
      assert.deepEqual(witness.identity, ownership.witness.identity, 'LAUNCH_WITNESS_CHANGED');
      assert.deepEqual(witness.completion, ownership.witness.completion, 'LAUNCH_COMPLETION_CHANGED');
      const { text, ...ack } = readModelingLaunchPacket(output, 'launch-accepted.private.json') ?? {};
      assert.deepEqual(ack, ownership.ack, 'LAUNCH_ACK_CHANGED');
      return true;
    } catch (error) { result.ownershipRefusal = error.message; return false; }
  }
  function sample() {
    const own = image(process.pid); remember(own); assert(own && own.hwmKiB <= MODELING_LIMITS.nodeKiB, 'OBSERVER_RSS_HWM_BOUND');
    let outside = own.rssKiB, current = 0;
    const pending = waiter?.pid ? [waiter.pid] : [], seen = new Set([process.pid]);
    while (pending.length) {
      const pid = pending.pop(); if (seen.has(pid)) continue; seen.add(pid);
      const row = image(pid); if (!row) continue; remember(row); pending.push(...row.children);
      if (!group || row.cgroup !== group) outside += row.rssKiB;
    }
    if (group && fs.existsSync('/sys/fs/cgroup' + group)) {
      const cg = '/sys/fs/cgroup' + group;
      current = Number(fs.readFileSync(cg + '/memory.current'));
      unitPeakBytes = Math.max(unitPeakBytes, Number(fs.readFileSync(cg + '/memory.peak')));
      result.memoryEvents = fs.readFileSync(cg + '/memory.events', 'utf8');
      result.pidsEvents = fs.readFileSync(cg + '/pids.events', 'utf8');
      result.swapPeakBytes = Math.max(result.swapPeakBytes ?? 0, Number(fs.readFileSync(cg + '/memory.swap.current')));
      assert(unitPeakBytes <= MODELING_LIMITS.memory && result.swapPeakBytes === 0, 'CGROUP_MEMORY_OR_SWAP_BOUND');
      assert(!/^(?:oom|oom_kill|oom_group_kill)\s+[1-9]/m.test(result.memoryEvents), 'CGROUP_OOM_EVENT');
      assert(!/^max\s+[1-9]/m.test(result.pidsEvents), 'CGROUP_TASK_EVENT');
      for (const value of fs.readFileSync(cg + '/cgroup.procs', 'utf8').trim().split(/\s+/).filter(Boolean)) {
        const row = image(Number(value)); if (!row) continue; remember(row);
        assert.equal(row.cgroup, group);
        assert(row.hwmKiB <= MODELING_LIMITS.memory / 1024, 'PROCESS_RSS_HWM_BOUND');
        if (row.exe === process.execPath) assert(row.hwmKiB <= MODELING_LIMITS.nodeKiB, 'INNER_NODE_RSS_HWM_BOUND');
      }
    }
    const disk = tree(output).reduce((sum, row) => sum + row.bytes, 0);
    result.diskPeakBytes = Math.max(result.diskPeakBytes ?? 0, disk);
    assert(disk <= MODELING_LIMITS.output, 'TOTAL_PRIVATE_OUTPUT_BOUND');
    outsidePeakKiB = Math.max(outsidePeakKiB, outside, own.hwmKiB);
    assert(outside + Math.ceil(current / 1024) <= MODELING_LIMITS.aggregateKiB, 'AGGREGATE_MEMORY_BOUND');
    result.samples.push({ atMs: performance.now() - started, outsideKiB: outside, unitBytes: current, disk });
  }
  try {
    result.beforeUnit = query(); assert(unitAbsent(result.beforeUnit), 'UNIT_NOT_FRESH');
    write(output, 'plan.private.json', text);
    for (const row of [...plan.sources, ...plan.reviewedFiles, ...plan.libraries, ...plan.tools, plan.provider]) {
      inputs.push(check(row)); sample();
    }
    result.inputsBefore = inputs;
    for (const row of plan.sources) {
      write(output, 'source/' + path.basename(row.path), fs.readFileSync(row.path));
      check({ path: row.snapshot, sha256: row.sha256 });
    }
    write(output, 'dependency-pins.private.tsv', plan.libraries
      .map(row => 'BOOT-INF/lib/' + path.basename(row.path) + '\t' + row.sha256).join('\n') + '\n');
    for (const name of ['launch-start.private.json', 'launch-accepted.private.json'])
      for (const suffix of ['', '.complete']) {
        try { fs.lstatSync(path.join(output, name + suffix)); assert.fail('LAUNCH_PROOF_NOT_FRESH'); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    launchNonce = randomBytes(32).toString('hex');
    result.launchNonceId = hash(launchNonce);
    const innerText = `import fs from 'node:fs';\nimport {runModelingArtifactInner} from ${JSON.stringify(pathToFileURL(self).href)};\n`
      + `const plan=JSON.parse(fs.readFileSync(${JSON.stringify(path.join(output, 'plan.private.json'))},'utf8'));\n`
      + `const result=await runModelingArtifactInner(plan,${JSON.stringify(planSha256)},${JSON.stringify(launchNonce)});\n`
      + `process.exitCode=result.status==='PASS_PRIVATE_ARTIFACT_DELTA_AND_DETERMINISTIC_REPLAY'?0:1;\n`;
    launcher = write(output, 'inner.private.mjs', innerText);
    fs.mkdirSync(plan.tmp, { mode: 0o700 });
    const guard = plan.tools.find(row => row.path.endsWith('/offline-network-guard')).path;
    const args = ['--user', '--unit=' + plan.unit, '--description=' + plan.description, '--wait', '--pipe', '--collect',
      '--property=MemoryMax=' + MODELING_LIMITS.memory, '--property=MemorySwapMax=0', '--property=CPUQuota=200%',
      '--property=TasksMax=64', '--property=LimitCORE=0', '--property=NoNewPrivileges=yes',
      '--property=KillMode=control-group', '--property=RuntimeMaxSec=180', '--property=TimeoutStopSec=5',
      '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid', '--unshare-ipc', '--unshare-uts',
      '--new-session', '--die-with-parent', '--ro-bind', '/', '/', '--bind', output, output, '--proc', '/proc', '--dev', '/dev',
      '--size', String(32 * 1024 ** 2), '--tmpfs', plan.tmp, '--tmpfs', '/tmp', '--tmpfs', '/run',
      '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
      '--setenv', 'HOME', plan.tmp, '--setenv', 'TMPDIR', plan.tmp,
      guard, process.execPath, '--max-old-space-size=96', '--max-semi-space-size=4', launcher.path];
    result.launch = write(output, 'frozen-launch.private.json',
      { unit: plan.unit, description: plan.description, executable: '/usr/bin/systemd-run', args, launcher });
    write(output, 'execute-intent.private.json', { atUtc: new Date().toISOString(), planSha256, launch: result.launch });
    waiter = spawn('/usr/bin/systemd-run', args, { cwd: output, stdio: ['ignore', 'pipe', 'pipe'] });
    launched = true; result.waiterFirst = image(waiter.pid); remember(result.waiterFirst);
    const descriptors = {}, sizes = { stdout: 0, stderr: 0 };
    for (const name of ['stdout', 'stderr']) {
      descriptors[name] = fs.openSync(path.join(output, 'waiter.' + name + '.private.log'), 'wx', 0o600);
      waiter[name].on('data', data => {
        const available = Math.max(0, MODELING_LIMITS.stream - sizes[name]);
        if (available) fs.writeSync(descriptors[name], data.subarray(0, available));
        sizes[name] += data.length;
        if (sizes[name] > MODELING_LIMITS.stream) monitorFailure ??= 'WAITER_STREAM_BOUND';
      });
    }
    waiter.once('error', error => { monitorFailure = error.message; });
    waiterCompletion = new Promise(resolve => waiter.once('close', (code, signal) => {
      done = true; waiterCode = code; waiterSignal = signal;
      for (const name of ['stdout', 'stderr']) fs.closeSync(descriptors[name]);
      resolve();
    }));
    let queryAt = 0;
    await new Promise(resolve => {
      interval = setInterval(() => {
        try {
          if (!group && performance.now() - queryAt > 50) {
            queryAt = performance.now(); const state = query();
            const proof = establishOwnership(state);
            if (proof) {
              ownership = proof; group = state.ControlGroup; invocation = state.InvocationID; result.ownedObservation = state;
              result.launchOwnership = proof;
            }
          }
          sample();
          if (performance.now() - started >= MODELING_LIMITS.workMs) monitorFailure ??= 'OVERALL_WORK_DEADLINE';
          if (done || monitorFailure) { clearInterval(interval); resolve(); }
        } catch (error) { monitorFailure = error.message; clearInterval(interval); resolve(); }
      }, 50);
    });
    result.waiterCode = waiterCode; result.waiterSignal = waiterSignal; result.waiterDone = done;
    assert(!monitorFailure && done && waiterCode === 0 && waiterSignal === null, 'WINDOW_FAILED');
    result.inner = JSON.parse(fs.readFileSync(path.join(output, 'inner-result.private.json')));
    assert.equal(result.inner.status, 'PASS_PRIVATE_ARTIFACT_DELTA_AND_DETERMINISTIC_REPLAY');
    result.status = result.inner.status;
  } catch (error) { result.failure = { code: error.code, message: error.message, stack: error.stack }; }
  finally {
    if (interval) clearInterval(interval);
    try {
      let state = query();
      if (launched && ['active', 'activating', 'deactivating'].includes(state.ActiveState)) {
        assert(owned(state), 'OWNERSHIP_UNCERTAIN_STOP_WITHHELD');
        assert.deepEqual(query(), state, 'OWNERSHIP_CHANGED_STOP_WITHHELD');
        assert(owned(state), 'OWNERSHIP_CHANGED_STOP_WITHHELD');
        result.stop = spawnSync('/usr/bin/systemctl', ['--user', 'stop', plan.unit],
          { encoding: 'utf8', timeout: 7000, maxBuffer: 65536 }).status;
        assert.equal(result.stop, 0); state = query();
      }
      result.afterUnit = state; assert(unitAbsent(state), 'UNIT_EXIT_NOT_PROVEN');
      if (launched) assert(group && !fs.existsSync('/sys/fs/cgroup' + group), 'CGROUP_EXIT_NOT_PROVEN');
      if (waiterCompletion && !done) await new Promise(resolve => {
        const timer = setTimeout(resolve, 5000);
        waiterCompletion.then(() => { clearTimeout(timer); resolve(); });
      });
      if (launched) {
        assert(done, 'WAITER_EXIT_NOT_OBSERVED');
        result.waiterCode = waiterCode; result.waiterSignal = waiterSignal; result.waiterDone = done;
        result.waiterLogs = ['stdout', 'stderr'].map(name =>
          streamModelingPin(path.join(output, 'waiter.' + name + '.private.log')));
      }
      result.inputsAfter = inputs.map(check);
      result.snapshotsAfter = plan.sources.map(row => check({ path: row.snapshot, sha256: row.sha256 }));
      result.identities = [...observed.values()].map(row => {
        const current = image(row.first.pid);
        return { ...row, exited: row.first.pid === process.pid ? null : !current || current.startTicks !== row.first.startTicks };
      });
      assert(result.identities.every(row => row.first.pid === process.pid || row.exited), 'RECORDED_IDENTITY_STILL_LIVE');
      result.resources = { unitPeakBytes, outsidePeakKiB, aggregateUpperBoundKiB: outsidePeakKiB + Math.ceil(unitPeakBytes / 1024),
        elapsedMs: performance.now() - started, monitorFailure, diskPeakBytes: result.diskPeakBytes };
      assert(result.resources.aggregateUpperBoundKiB <= MODELING_LIMITS.aggregateKiB);
      if (fs.existsSync(plan.tmp)) {
        assert.equal(fs.readdirSync(plan.tmp).length, 0, 'OWN_TEMP_NOT_EMPTY');
        fs.rmdirSync(plan.tmp);
      }
      result.cleanup = { unitAbsent: true, cgroupAbsent: Boolean(group && !fs.existsSync('/sys/fs/cgroup' + group)),
        temporaryAbsent: !fs.existsSync(plan.tmp), observerExitRequiresIndependentVerification: true };
    } catch (error) { result.cleanupFailure = { message: error.message, stack: error.stack }; result.status = 'FAILED'; }
    result.endedAtUtc = new Date().toISOString(); result.finalIdentity = image(process.pid);
    write(output, 'outer-result.private.json', result);
  }
  console.log(JSON.stringify({ status: result.status, output, unit: plan.unit, resources: result.resources,
    failure: result.failure, cleanupFailure: result.cleanupFailure }));
  return result;
}
if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  buildModelingObservationProvider(parseModelingBuildArguments(process.argv.slice(2)))
    .then(result => { process.exitCode = result.status === 'PASS_PRIVATE_ARTIFACT_DELTA_AND_DETERMINISTIC_REPLAY' ? 0 : 1; })
    .catch(error => { console.error(error.stack); process.exitCode = 1; });
}
