import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import test, { after } from 'node:test';
import { pathToFileURL } from 'node:url';
import { prepareCandidate } from '../prepare-native-scoped-admin-source-candidate.mjs';
import {
  ownedProperties, validateOwnedProperties, namespaceCommand, limits,
  preflightOwnedScopedAdminHttp,
  scopedProcessIdentity, readScopedPrivateFile, readScopedLaunchPacket, publishScopedLaunchPacket,
  runOwnedScopedAdminNamespace, claimScopedDirectory, validateScopedDirectory,
  validateScopedDirectoryName, readScopedAdminReceipt,
} from '../rehearse-owned-scoped-admin-http.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const schema = 'scoped_admin_012345abcdef';
const properties = () => ownedProperties(schema, 'a'.repeat(128));
const privateRoot = fs.mkdtempSync(path.join(root, '.artifacts/scoped-admin-runner-correction-tests-'));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const ownedPins = () => ['scripts/rehearse-owned-scoped-admin-http.mjs', 'scripts/tests/rehearse-owned-scoped-admin-http.test.mjs']
  .map(file => ({ path: file, sha256: sha256(fs.readFileSync(path.join(root, file))) }));
const beginPins = ownedPins();
const preparerCheckpoint = sha256(fs.readFileSync(path.join(root, 'scripts/prepare-native-scoped-admin-source-candidate.mjs')));
const creatorBody = prepareCandidate.toString().split('  assertAnchors(root);')[0];
const nativeHooks = Object.fromEntries(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']
  .map(name => [name, childProcess[name]]));
let nativeAttempts = 0;
for (const name of Object.keys(nativeHooks)) childProcess[name] = () => { nativeAttempts++; throw Error('NATIVE_TEST_TRIPWIRE'); };
syncBuiltinESMExports();
const firstStat = fs.readFileSync('/proc/self/stat', 'utf8');
const first = { atUtc: new Date().toISOString(), pid: process.pid,
  startTicks: firstStat.slice(firstStat.lastIndexOf(')') + 2).split(' ')[19], exe: fs.readlinkSync('/proc/self/exe') };
fs.writeFileSync(path.join(privateRoot, 'first.private.json'), JSON.stringify(first, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
assert(process.execArgv.includes('--max-old-space-size=192') && process.execArgv.includes('--max-semi-space-size=4'));
assert(process.execArgv.includes('--test-isolation=none'));
const deadline = setTimeout(() => { console.error('OWNERSHIP_TEST_60S'); process.exit(1); }, 60000);
deadline.unref();
const scoped = (body, env) => new Function('scope', 'with(scope){return (' + body.toString() + '); }')(env);
function helpers(env) {
  for (const body of [readScopedPrivateFile, readScopedLaunchPacket, publishScopedLaunchPacket,
    claimScopedDirectory, validateScopedDirectoryName, validateScopedDirectory, readScopedAdminReceipt])
    env[body.name] = scoped(body, env);
}
function store() {
  const nodes = new Map(), handles = new Map(); let ino = 10, fd = 100;
  const missing = () => Object.assign(new Error('controlled missing'), { code: 'ENOENT' });
  const add = (file, type, value = '') => {
    const node = { type, value: Buffer.from(value), dev: 1, ino: ++ino, uid: 1000,
      mode: type === 'directory' ? 0o40700 : 0o100600, nlink: 1, birthtimeMs: ino, mtimeMs: 1, ctimeMs: 1 };
    nodes.set(file, node); return node;
  };
  const stat = node => {
    if (!node) throw missing();
    return { ...node, size: node.value.length, isFile: () => node.type === 'file',
      isDirectory: () => node.type === 'directory', isSymbolicLink: () => node.type === 'symlink' };
  };
  const fsMock = {
    constants: fs.constants, realpathSync: file => file,
    existsSync: file => nodes.has(file),
    lstatSync: file => stat(nodes.get(file)), fstatSync: value => stat(handles.get(value)?.node),
    mkdirSync(file) {
      if (nodes.has(file)) throw Object.assign(new Error('exists'), { code: 'EEXIST' }); add(file, 'directory');
    },
    writeFileSync(file, value, options) {
      assert.equal(options.flag, 'wx');
      if (nodes.has(file)) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
      add(file, 'file', value);
    },
    openSync(file, flags, mode) {
      if (flags === 'wx') this.writeFileSync(file, '', { flag: flags, mode });
      if (!nodes.has(file)) throw missing();
      handles.set(++fd, { file, node: nodes.get(file), offset: 0 }); return fd;
    },
    readSync(value, target, offset, length) {
      const handle = handles.get(value), bytes = handle.node.value;
      const count = Math.min(length, bytes.length - handle.offset);
      bytes.copy(target, offset, handle.offset, handle.offset + count); handle.offset += count; return count;
    },
    writeSync(value, bytes) {
      const handle = handles.get(value); assert(handle);
      handle.node.value = Buffer.concat([handle.node.value, bytes]); return bytes.length;
    },
    closeSync(value) { assert(handles.delete(value)); },
    readFileSync(file, encoding) {
      if (!nodes.has(file)) throw missing();
      return encoding ? nodes.get(file).value.toString(encoding) : nodes.get(file).value;
    },
    readlinkSync: file => 'host-' + path.basename(file),
    readdirSync: directory => [...nodes.keys()].filter(file => path.dirname(file) === directory).map(file => path.basename(file)),
    rmSync(directory) {
      for (const file of nodes.keys()) if (file === directory || file.startsWith(directory + '/')) nodes.delete(file);
    },
  };
  return { nodes, handles, add, fs: fsMock };
}
export async function controlledOuter(options = {}) {
  const memory = store(), workspace = '/controlled', artifacts = workspace + '/.artifacts';
  const output = artifacts + '/scoped-admin-http-owned-control', calls = [], events = [];
  memory.add(artifacts, 'directory');
  let ids = 0, launched = false, accepted = false, stopped = false, closed = false, clock = 0, shows = 0, innerLive = true;
  let args, unit, description, candidate, main, inner;
  const waiter = new EventEmitter(); waiter.pid = 43;
  waiter.stdout = new EventEmitter(); waiter.stderr = new EventEmitter();
  const primary = new Error('CONTROLLED_INPUT_FAILURE');
  const absent = { LoadState: 'not-found', ActiveState: 'inactive', MainPID: '0', ControlGroup: '', InvocationID: '' };
  const fsMock = { ...memory.fs,
    existsSync(file) {
      if (options.keepCgroup && file.startsWith('/sys/fs/cgroup/')) return true;
      return memory.fs.existsSync(file);
    },
    writeFileSync(file, bytes, config) {
      memory.fs.writeFileSync(file, bytes, config);
      if (file.endsWith('launch-accepted.private.json.complete')) { accepted = true; events.push('accepted'); }
      if (file === output + '/.runner-owner.private.json' && options.reportCollision)
        memory.add(output + '/report.private.json', 'file', 'original collision');
    },
    readFileSync(file, encoding) {
      if (file.endsWith('/cgroup.procs')) return innerLive ? '44\n45\n46\n' : '44\n45\n';
      return memory.fs.readFileSync(file, encoding);
    },
    rmSync(file, config) { events.push('remove-candidate'); memory.fs.rmSync(file, config); },
    writeSync(value, bytes) {
      assert(memory.handles.has(value)); events.push('stream-write');
      if (options.streamRecordingFailure) throw Object.assign(new Error('recording failed'), { code: 'EIO' });
      return memory.fs.writeSync(value, bytes);
    },
    closeSync(value) {
      const handle = memory.handles.get(value);
      memory.fs.closeSync(value);
      if (options.outputCloseFailure && handle.file === output)
        throw Object.assign(new Error('CONTROLLED_OUTPUT_LEASE_CLOSE_FAILURE'), { code: 'EIO' });
    },
    mkdirSync(file, config) {
      if (options.completionFailure && /^report-[a-f0-9]{64}\.complete$/.test(path.basename(file)))
        throw Object.assign(new Error('CONTROLLED_COMPLETION_FAILURE'), { code: 'EIO' });
      memory.fs.mkdirSync(file, config);
    },
  };
  const processImage = pid => pid === 42 ? { pid, startTicks: '100', exe: '/fake/node' }
    : stopped || options.success && closed && !options.keepRecordedProcess ? null : pid === 44 ? main
      : pid === 45 ? { pid, startTicks: '201', exe: '/usr/bin/bwrap', cgroup: main.cgroup, parentPID: 44 }
        : pid === 46 && innerLive ? inner : pid === 43 && !closed ? { pid, startTicks: '101', exe: '/usr/bin/systemd-run' } : null;
  const env = { assert, fs: fsMock, path, workspace, artifacts, limits, retained: {}, sha256, createHmac, timingSafeEqual,
    pathToFileURL, process: { pid: 42, execPath: '/fake/node', geteuid: () => 1000 },
    performance: { now: () => clock }, scopedProcessIdentity: processImage,
    randomUUID: () => (++ids).toString(16).padStart(32, '0'),
    randomBytes: () => Buffer.from('37'.repeat(32), 'hex'), digest: () => 'c'.repeat(64),
    namespaceCommand: config => scoped(namespaceCommand, env)(config),
    bindings() {
      if (options.replaceOutput) memory.add(output, 'directory');
      if (options.inputFailure) throw primary; return {};
    },
    prepareCandidate(config) {
      candidate = config.output;
      if (options.preexistingCandidate) memory.add(candidate, 'directory');
      fsMock.mkdirSync(candidate);
      if (!options.missingCallback) config.onOutputCreated(candidate);
      if (options.replaceCandidate) memory.add(candidate, 'directory');
      if (options.prepareFailure) throw primary;
      return { controlled: true };
    },
    spawnSync(command, nativeArgs, config) {
      calls.push({ command, args: nativeArgs });
      assert(config.timeout <= 5000 && config.maxBuffer <= 65536);
      if (command === '/usr/bin/git') return { status: 0, signal: null, stdout: 'controlled-head\n' };
      assert.equal(command, '/usr/bin/systemctl');
      assert.equal(nativeArgs[2], unit ?? 'scoped-admin-http-' + '2'.padStart(32, '0') + '.service');
      if (nativeArgs[1] === 'stop') {
        events.push('stop'); stopped = true;
        if (!closed) { waiter.stdout.emit('data', Buffer.from('late controlled output')); closed = true; waiter.emit('close', 1, null); }
        return { status: 0, signal: null, stdout: '' };
      }
      assert.equal(nativeArgs[1], 'show'); shows++;
      if (shows === 1 && !options.preexistingUnit || stopped || options.success && closed)
        return { status: 0, signal: null, stdout: Object.entries(absent).map(([key, value]) => `${key}=${value}`).join('\n') };
      if (options.failedLaunch && launched && !closed) { closed = true; waiter.emit('close', 1, null); }
      const current = { LoadState: 'loaded', ActiveState: 'active', MainPID: '44',
        ControlGroup: '/user.slice/' + (unit ?? nativeArgs[2]), InvocationID: 'b'.repeat(32),
        Description: description ?? 'foreign', ...options.state };
      if (accepted && options.driftInvocation) current.InvocationID = 'd'.repeat(32);
      if (accepted && options.driftGroup) current.ControlGroup = '/user.slice/foreign.service';
      if (accepted && options.driftDescription) current.Description = 'foreign';
      if (accepted && options.driftPID) current.MainPID = '99';
      return { status: 0, signal: null, stdout: Object.entries(current).map(([key, value]) => `${key}=${value}`).join('\n') };
    },
    spawn(command, nativeArgs) {
      assert.equal(command, '/usr/bin/systemd-run'); args = nativeArgs; launched = true;
      unit = args.find(value => value.startsWith('--unit=')).slice(7);
      description = args.find(value => value.startsWith('--description=')).slice(14);
      const group = '/user.slice/' + unit;
      const launcher = args[args.length - 3];
      main = { pid: 44, startTicks: '200', exe: '/usr/bin/bwrap', cgroup: group, parentPID: 1,
        argvSha256: sha256(JSON.stringify(args.slice(args.indexOf('/usr/bin/bwrap')))) };
      inner = { pid: 46, startTicks: '202', exe: '/fake/node', cgroup: group, parentPID: 45,
        namespacePids: [46, 2], argvSha256: sha256(JSON.stringify(['/fake/node', launcher, output, workspace])) };
      if ((!options.failedLaunch || options.signedFailedLaunch) && !options.noWitness) {
        const input = JSON.parse(memory.nodes.get(output + '/input.private.json').value);
        const payload = { contract: 'scoped-admin-launch-v1', nonceId: sha256('37'.repeat(32)),
          inputSha256: sha256(memory.nodes.get(output + '/input.private.json').value), unit, description,
          identity: { pid: 2, startTicks: inner.startTicks, exe: inner.exe, argvSha256: inner.argvSha256, cgroup: group } };
        const mac = options.badMac ? '0'.repeat(64) : createHmac('sha256', Buffer.from('37'.repeat(32), 'hex'))
          .update(JSON.stringify(payload)).digest('hex');
        env.publishScopedLaunchPacket(output, 'launch-start.private.json', { payload, mac });
        memory.add(output + '/namespace-report.private.json', 'file', JSON.stringify({
          status: options.success ? 'PASS-NATIVE-SCOPED-ADMIN-HTTP' : 'FAILED-CONTROLLED-INNER',
          failure: { code: 'CONTROLLED_INNER_FAILURE' }, httpExecuted: Boolean(options.success), startupAttempted: true,
          isolation: { cgroup: group, network: 'inner-net', mount: 'inner-mnt', pid: 'inner-pid' },
          dataCleanup: { exactOwnedSchemasDropped: true }, cleanup: [{ exited: true }],
        }));
      }
      return waiter;
    },
    setTimeout(callback) {
      clock += 1000;
      queueMicrotask(() => {
        if (accepted && !closed) {
          if (options.driftStart) main.startTicks = '999';
          if (options.driftExe) main.exe = '/foreign/tool';
          if (options.streamRecordingFailure) waiter.stdout.emit('data', Buffer.from('controlled data'));
          else { innerLive = false; closed = true; waiter.emit('close', options.success ? 0 : 1, null); }
        }
        callback();
      }); return 1;
    },
  };
  helpers(env);
  const result = await scoped(preflightOwnedScopedAdminHttp, env)({ output });
  return { result, calls, events, memory, candidate, primary, readReceipt: () => env.readScopedAdminReceipt(output) };
}

test('ownership actual preparer callback captures an exclusive partial directory before any baseline work', () => {
  const fakeRoot = fs.mkdtempSync(path.join(privateRoot, 'actual-callback-'));
  fs.mkdirSync(path.join(fakeRoot, '.artifacts'));
  const output = path.join(fakeRoot, '.artifacts/candidate'), sentinel = new Error('STOP_BEFORE_BASELINE');
  let lease, callbacks = 0;
  assert.throws(() => prepareCandidate({ root: fakeRoot, output, onOutputCreated(created) {
    callbacks++; assert.equal(created, output); lease = claimScopedDirectory(created, 'controlled-owner'); throw sentinel;
  } }), error => error === sentinel);
  assert.equal(callbacks, 1); assert(validateScopedDirectory(lease));
  assert.throws(() => prepareCandidate({ root: fakeRoot, output, onOutputCreated() { callbacks++; } }));
  assert.equal(callbacks, 1);
  validateScopedDirectory(lease); fs.rmSync(output, { recursive: true }); fs.closeSync(lease.fd);
});
for (const [name, options] of [
  ['no launch before input failure', { inputFailure: true }],
  ['failed launch then matching foreign unit', { failedLaunch: true }],
  ['already failed launch despite a signed witness', { failedLaunch: true, signedFailedLaunch: true }],
  ['preexisting unit', { preexistingUnit: true }],
  ['invalid authenticated witness', { badMac: true }],
])
test('ownership actual outer withholds stop for ' + name, async () => {
  const { result, calls, memory, candidate, events } = await controlledOuter(options);
  assert(!result.launchOwnership); assert.equal(calls.filter(row => row.args[1] === 'stop').length, 0);
  assert.notEqual(result.status, 'PASS-NATIVE-SCOPED-ADMIN-HTTP');
  if (options.failedLaunch || options.badMac) {
    assert.equal(result.cleanup.releaseProven, false);
    assert(memory.nodes.has(candidate)); assert(!events.includes('remove-candidate'));
    assert.match(result.candidateCleanupFailure.message, /CANDIDATE_STILL_IN_USE/);
  }
});
for (const [name, option] of [['PID', 'driftPID'], ['start', 'driftStart'], ['executable', 'driftExe'],
  ['invocation', 'driftInvocation'], ['cgroup', 'driftGroup'], ['Description', 'driftDescription']])
test('ownership actual outer refuses cleanup after ' + name + ' drift', async () => {
  const { result, events, memory, candidate } = await controlledOuter({ [option]: true });
  assert(result.launchOwnership); assert(!events.includes('stop')); assert(result.cleanupFailure);
  assert.equal(result.failure, 'NAMESPACE_EXIT_FAILED');
  assert.equal(result.cleanup.releaseProven, false);
  assert(memory.nodes.has(candidate)); assert(!events.includes('remove-candidate'));
});
test('ownership proven own failed run receives exact cleanup and preserves its primary failure', async () => {
  const { result, events } = await controlledOuter();
  assert(result.launchOwnership); assert(events.includes('stop'));
  assert.equal(result.failure, 'NAMESPACE_EXIT_FAILED'); assert.equal(result.execution.status, 1);
  assert.equal(result.cleanupFailure, undefined); assert.equal(result.cleanup.candidateRemoved, true);
  assert.equal(result.cleanup.releaseProven, true);
});
for (const [name, options] of [
  ['cgroup persists after unit exit', { success: true, keepCgroup: true }],
  ['recorded process persists after unit exit', { success: true, keepRecordedProcess: true }],
])
test('ownership retains the candidate when ' + name, async () => {
  const { result, events, memory, candidate } = await controlledOuter(options);
  assert(result.launchOwnership); assert(result.cleanupFailure);
  assert.equal(result.cleanup.releaseProven, false);
  assert(memory.nodes.has(candidate)); assert(!events.includes('remove-candidate'));
  assert.notEqual(result.status, 'PASS-NATIVE-SCOPED-ADMIN-HTTP');
});
for (const [name, options, removed] of [
  ['creation followed by preparation failure', { prepareFailure: true }, true],
  ['preexisting candidate', { preexistingCandidate: true }, false],
  ['replaced candidate', { replaceCandidate: true }, false],
  ['missing creation callback', { missingCallback: true }, false],
])
test('ownership candidate directory handling: ' + name, async () => {
  const { result, events, primary } = await controlledOuter(options);
  assert.equal(events.includes('remove-candidate'), removed);
  if (options.prepareFailure) assert.equal(result.primaryError, primary);
  else assert(result.candidateCleanupFailure);
});
test('ownership report collision is preserved separately from the original failure', async () => {
  const { result, primary, memory } = await controlledOuter({ inputFailure: true, reportCollision: true });
  assert.equal(result.primaryError, primary); assert.equal(result.failure, primary.message);
  assert(result.recordingFailures.some(row => row.code === 'EEXIST'));
  const original = [...memory.nodes].find(([file]) => file.endsWith('/report.private.json'))[1];
  assert.equal(original.value.toString(), 'original collision');
  assert([...memory.nodes.keys()].some(file => file.endsWith('/report-recording-failure.private.json')));
  assert.notEqual(result.status, 'PASS-NATIVE-SCOPED-ADMIN-HTTP');
});
test('ownership failed command stays primary when final report recording collides', async () => {
  const { result } = await controlledOuter({ reportCollision: true });
  assert.equal(result.failure, 'NAMESPACE_EXIT_FAILED'); assert.equal(result.execution.status, 1);
  assert(result.recordingFailures.some(row => row.code === 'EEXIST'));
  assert.equal(result.status, 'FAILED-RECORDING');
});
test('ownership output replacement withholds recording into the uncertain directory', async () => {
  const { result, primary, memory } = await controlledOuter({ inputFailure: true, replaceOutput: true });
  assert.equal(result.primaryError, primary);
  assert(![...memory.nodes.keys()].some(file => /report(?:-recording-failure)?\.private\.json$/.test(file)));
  assert.equal(result.status, 'FAILED-RECORDING');
});
test('ownership recording failure preserves late output handling until proven own stop and waiter close', async () => {
  const { result, events, memory } = await controlledOuter({ streamRecordingFailure: true });
  assert(result.launchOwnership && events.includes('stop'));
  assert(events.lastIndexOf('stream-write') > events.indexOf('stop'));
  assert.equal(result.waiterDone, true); assert.equal(memory.handles.size, 0);
  assert(result.recordingFailures.some(row => row.code === 'EIO'));
  assert.equal(result.status, 'FAILED-RECORDING');
});
test('ownership controlled successful result needs owned unit, exited cgroup and candidate removal', async () => {
  const { result, events, memory, readReceipt } = await controlledOuter({ success: true });
  assert.equal(result.status, 'PASS-NATIVE-SCOPED-ADMIN-HTTP');
  assert(result.cleanup.ephemeralDataRemovedWithNamespace && result.cleanup.candidateRemoved);
  assert(result.cleanup.releaseProven && result.publication.committed);
  assert.equal(readReceipt().status, result.status);
  const persisted = [...memory.nodes].find(([file]) => file.endsWith('/report.private.json'))[1];
  assert.equal(JSON.parse(persisted.value).status, 'PROVISIONAL-OWNED-SCOPED-ADMIN-HTTP');
  assert(!events.includes('stop'));
});
test('ownership final output close EIO cannot publish standalone durable acceptance', async () => {
  const { result, memory, readReceipt } = await controlledOuter({ success: true, outputCloseFailure: true });
  assert.equal(result.status, 'FAILED-RECORDING');
  assert(result.recordingFailures.some(row => row.code === 'EIO'));
  const persisted = [...memory.nodes].find(([file]) => file.endsWith('/report.private.json'))[1];
  assert.equal(JSON.parse(persisted.value).status, 'PROVISIONAL-OWNED-SCOPED-ADMIN-HTTP');
  assert(!result.publication.committed);
  assert(![...memory.nodes.keys()].some(file => /^report-[a-f0-9]{64}\.complete$/.test(path.basename(file))));
  assert.throws(readReceipt);
});
test('ownership final output close failure preserves an earlier primary Error', async () => {
  const { result, primary, readReceipt } = await controlledOuter({ inputFailure: true, outputCloseFailure: true });
  assert.equal(result.primaryError, primary); assert.equal(result.failure, primary.message);
  assert(result.recordingFailures.some(row => row.code === 'EIO'));
  assert(!result.publication.committed); assert.throws(readReceipt);
});
test('ownership failed final completion leaves a provisional report and no acceptance', async () => {
  const { result, readReceipt } = await controlledOuter({ success: true, completionFailure: true });
  assert.equal(result.status, 'FAILED-RECORDING'); assert(!result.publication.committed);
  assert.throws(readReceipt);
});
for (const name of ['missing completion', 'nonempty completion', 'failure verdict', 'changed report', 'standalone PASS header'])
test('ownership receipt consumer refuses ' + name, async () => {
  const { result, memory, readReceipt } = await controlledOuter({ success: true });
  assert.equal(readReceipt().status, 'PASS-NATIVE-SCOPED-ADMIN-HTTP');
  if (name === 'missing completion') memory.nodes.delete(result.publication.completion);
  if (name === 'nonempty completion') memory.add(result.publication.completion + '/foreign', 'file', '');
  if (name === 'failure verdict') memory.add(path.dirname(result.publication.completion)
    + '/report-recording-failure.private.json', 'file', '{"status":"FAILED-RECORDING"}');
  if (name === 'changed report') {
    const node = [...memory.nodes].find(([file]) => file.endsWith('/report.private.json'))[1];
    node.value = Buffer.concat([node.value, Buffer.from(' ')]);
  }
  if (name === 'standalone PASS header') {
    const node = [...memory.nodes].find(([file]) => file.endsWith('/report.private.json'))[1];
    const report = JSON.parse(node.value); report.status = 'PASS-NATIVE-SCOPED-ADMIN-HTTP';
    node.value = Buffer.from(JSON.stringify(report));
  }
  assert.throws(readReceipt);
});
async function controlledLauncher(options = {}) {
  const memory = store(), directory = '/controlled/output', rootWorkspace = '/controlled', nonce = '37'.repeat(32);
  memory.add(directory, 'directory');
  const unit = 'scoped-admin-http-' + 'a'.repeat(32) + '.service', group = '/user.slice/' + unit;
  const input = { directory, workspace: rootWorkspace, unit, description: 'owned',
    hostNamespaces: { net: 'host-net', mnt: 'host-mnt', pid: 'host-pid' }, sourceBindings: [] };
  const text = JSON.stringify(input), inputSha256 = sha256(text);
  memory.add(directory + '/input.private.json', 'file', text);
  let calls = 0, clock = 1000;
  const sentinel = new Error('CONTROLLED_NAMESPACE_IMPORT');
  const env = { assert, path, sha256, createHmac, timingSafeEqual, pathToFileURL,
    process: { pid: 2, execPath: '/fake/node', geteuid: () => 1000,
      argv: ['/fake/node', directory + '/launcher.private.mjs', directory, rootWorkspace] },
    performance: { now: () => clock },
    scopedProcessIdentity: () => ({ pid: 2, startTicks: '202', exe: '/fake/node', cgroup: group, argvSha256: 'argv' }),
    loadNamespace: async () => { calls++; throw sentinel; },
    setTimeout(callback) { clock += 1000; queueMicrotask(callback); },
    fs: { ...memory.fs, readlinkSync: file => 'inner-' + path.basename(file),
      writeFileSync(file, bytes, config) {
        memory.fs.writeFileSync(file, bytes, config);
        if (file.endsWith('launch-start.private.json.complete') && !options.noAck) {
          const witness = env.readScopedLaunchPacket(directory, 'launch-start.private.json');
          const payload = { contract: 'scoped-admin-accepted-v1', nonceId: sha256(nonce), inputSha256,
            unit, description: input.description, invocationId: 'b'.repeat(32), group,
            inner: { namespacePID: options.wrongIdentity ? 3 : 2, startTicks: '202', exe: '/fake/node', argvSha256: 'argv' },
            witnessSha256: witness.sha256 };
          const mac = options.badMac ? '0'.repeat(64)
            : createHmac('sha256', Buffer.from(nonce, 'hex')).update(JSON.stringify(payload)).digest('hex');
          if (options.malformed) {
            memory.fs.writeFileSync(directory + '/launch-accepted.private.json', '{', config);
            memory.fs.writeFileSync(directory + '/launch-accepted.private.json.complete', '', config);
          } else env.publishScopedLaunchPacket(directory, 'launch-accepted.private.json', { payload, mac });
        }
      } },
  };
  helpers(env);
  let failure;
  try { await scoped(runOwnedScopedAdminNamespace, env)({ directory, rootWorkspace, nonce, inputSha256 }); }
  catch (error) { failure = error; }
  assert.equal(memory.handles.size, 0);
  return { calls, failure, sentinel };
}
test('ownership actual launcher authenticates ACK before the controlled Namespace import boundary', async () => {
  const { calls, failure, sentinel } = await controlledLauncher();
  assert.equal(calls, 1); assert.equal(failure, sentinel);
});
for (const [name, options, expected] of [
  ['signature', { badMac: true }, /ACK_AUTHENTICATION/],
  ['identity', { wrongIdentity: true }, /ACK_BINDING/],
  ['malformed completed ACK', { malformed: true }, /JSON/],
  ['missing ACK deadline', { noAck: true }, /LAUNCH_ACK_DEADLINE/],
])
test('ownership actual launcher refuses ' + name + ' before Namespace import', async () => {
  const { calls, failure } = await controlledLauncher(options);
  assert.equal(calls, 0); assert.match(failure.message, expected);
});

test('datasource gate rejects a shared host, schema, additional datasource, or permissive fallback', () => {
  assert.equal(validateOwnedProperties(properties(), schema), true);
  for (const [key, value] of [
    ['spring.datasource.url', 'jdbc:mysql://shared:3306/ibizapi'],
    ['spring.datasource.dynamic.datasource.master.url', 'jdbc:mysql://127.0.0.1:13306/ibizapi'],
    ['spring.datasource.dynamic.datasource.secondary.url', properties()['spring.datasource.url']],
    ['spring.datasource.defaultSchema', 'public'],
    ['spring.datasource.dynamic.strict', 'false'],
    ['spring.redis.host', 'shared'],
    ['ibiz.enablePermissionValid', 'false'],
  ]) assert.throws(() => validateOwnedProperties({ ...properties(), [key]: value }, schema), key);
  assert.throws(() => ownedProperties('ibizapi', 'a'.repeat(128)));
});

test('one namespace enforces aggregate runtime storage, cgroup limits, and a readonly host', () => {
  const command = namespaceCommand({ directory: '/private/receipt', unit: 'scoped-admin-test' });
  assert.ok(command.includes('--unshare-net'));
  assert.ok(command.includes('--unshare-pid'));
  assert.ok(command.includes(`--property=MemoryMax=${2 * 1024 ** 3}`));
  assert.ok(command.includes('--property=CPUQuota=200%'));
  assert.ok(command.includes('--property=MemorySwapMax=0'));
  assert.ok(command.includes('--property=RuntimeMaxSec=360'));
  assert.deepEqual(command.slice(command.indexOf('--ro-bind'), command.indexOf('--ro-bind') + 3),
    ['--ro-bind', '/', '/']);
  assert.deepEqual(command.slice(command.indexOf('--size'), command.indexOf('--size') + 4),
    ['--size', String(limits.runtimeDisk), '--tmpfs', '/tmp']);
  assert.ok(limits.runtimeDisk + limits.receiptDisk < limits.disk);
  assert.doesNotMatch(command.join(' '), /docker|password|token|secret/);
});

test('rehearsal refuses existing receipts and paths outside its exclusive artifact prefix', async () => {
  await assert.rejects(preflightOwnedScopedAdminHttp({ output: root }));
  await assert.rejects(preflightOwnedScopedAdminHttp({ output: path.join(root, '.artifacts/other') }));
});

test('explicit live run requires genuine bootstrap, login, readback, and complete cleanup', {
  skip: process.env.AIBIZ_RUN_OWNED_SCOPED_ADMIN_HTTP !== '1',
  timeout: 420_000,
}, async () => {
  const output = path.join(root, '.artifacts', `scoped-admin-http-owned-test-${randomUUID()}`);
  const report = await preflightOwnedScopedAdminHttp({ output });
  assert.equal(report.inner.bootstrap.status, 'PASS-NATIVE-LIQUIBASE-BOOTSTRAP');
  assert.equal(report.inner.bootstrap.organizationOwner, false);
  assert.equal(report.status, 'PASS-NATIVE-SCOPED-ADMIN-HTTP');
  assert.equal(readScopedAdminReceipt(output).status, report.status);
  assert.equal(report.httpExecuted, true);
  assert.ok(report.inner.checks.some(item => item.name === 'same-token-revocation'
    && item.pass && item.noPersistence));
  assert.ok(report.inner.checks.some(item => item.name === 'fresh-revoked-read'
    && item.pass && item.noPersistence));
  assert.ok(report.inner.cleanup.every(item => item.exited));
  assert.equal(report.cleanup.unitInactive, true);
  assert.equal(report.cleanup.candidateRemoved, true);
  assert.equal(fs.existsSync(path.join(output, 'report.private.json')), true);
});
after(() => {
  clearTimeout(deadline);
  Object.assign(childProcess, nativeHooks); syncBuiltinESMExports();
  const stat = fs.readFileSync('/proc/self/stat', 'utf8'), status = fs.readFileSync('/proc/self/status', 'utf8');
  const result = { first, pid: process.pid, startTicks: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19],
    atUtc: new Date().toISOString(), hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)[1]),
    children: fs.readFileSync(`/proc/self/task/${process.pid}/children`, 'utf8').trim(), nativeAttempts,
    hooksRestored: Object.entries(nativeHooks).every(([name, value]) => childProcess[name] === value),
    actualNativeHttpRun: false, beginPins, endPins: ownedPins(),
    actualPreparerCheckpoint: preparerCheckpoint,
    finalPreparerCheckpoint: sha256(fs.readFileSync(path.join(root, 'scripts/prepare-native-scoped-admin-source-candidate.mjs'))),
    actualCreatorBodySha256: sha256(creatorBody) };
  fs.writeFileSync(path.join(privateRoot, 'result.private.json'), JSON.stringify(result, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ privateRoot, ...result }));
  assert.equal(nativeAttempts, 0); assert.equal(result.children, ''); assert(result.hwmKiB <= 448 * 1024);
  assert.deepEqual(result.endPins, beginPins);
});
