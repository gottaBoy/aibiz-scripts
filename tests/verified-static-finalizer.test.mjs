import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';
import workerThreads from 'node:worker_threads';
import { EventEmitter } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { pathToFileURL } from 'node:url';
import { test as nodeTest, after } from 'node:test';
import {
  FINALIZER_LIMITS, FINALIZER_TARGET, FINALIZER_RANGE, FINALIZER_SOURCE_PINS, FINALIZER_TOOL_PINS,
  FINALIZER_RECEIPT_PROTOCOL,
  readStableFinalizerFile, createFinalizerPlan, admitFinalizerPlan, observeFinalizerCleanup,
  staticFinalizerShowArgs, parseAbsentFinalizerUnit, verifyFinalizerTrace, installFinalizerExecveGuard,
  verifyFinalizerGuard, signalOwnedFinalizer, checkFinalizerResources, runVerifiedStaticFinalizer,
  verifyStaticFinalizerResult, verifyFinalizerCertificate, readExactFinalizerContinuation,
  parseVerifiedFinalizerArguments,
  createFinalizerIO, finalizerCLIMessage, consumeVerifiedStaticFinalizer, runVerifiedFinalizerCLI,
} from '../run-verified-static-finalizer.mjs';
import { createNativeCallObserver } from '../observe-static-finalizer-native-calls.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const self = path.join(workspace, 'scripts/run-verified-static-finalizer.mjs');
const hash = value => createHash('sha256').update(value).digest('hex');
const encode = value => JSON.stringify(value, null, 2) + '\n';
const capture = () => {
  const stat = fs.readFileSync('/proc/self/stat', 'utf8'), status = fs.readFileSync('/proc/self/status', 'utf8');
  return { pid: process.pid, startTicks: stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/)[19],
    exe: fs.readlinkSync('/proc/self/exe'), hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)[1]),
    children: fs.readFileSync(`/proc/self/task/${process.pid}/children`, 'utf8').trim() };
};
assert(process.execArgv.includes('--max-old-space-size=192') && process.execArgv.includes('--max-semi-space-size=4'));
assert(process.execArgv.includes('--test-isolation=none'));
const first = capture(); assert.equal(first.children, '');
const directory = fs.mkdtempSync(process.env.AIBIZ_FINALIZER_TEST_EVIDENCE
  ? path.join(process.env.AIBIZ_FINALIZER_TEST_EVIDENCE, 'controls-')
  : path.join(workspace, '.artifacts/static-finalizer-wrapper-20261205-tests-'));
fs.chmodSync(directory, 0o700);
const childKeys = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];
const baselineChildren = Object.fromEntries(childKeys.map(key => [key, childProcess[key]]));
const baselineExecve = process.execve, baselineWorker = workerThreads.Worker;
let nativeAttempts = 0;
const denyNative = () => { nativeAttempts++; throw Error('UNCONTROLLED_NATIVE_BOUNDARY'); };
for (const key of childKeys) childProcess[key] = denyNative;
process.execve = denyNative;
workerThreads.Worker = class { constructor() { denyNative(); } };
syncBuiltinESMExports();
const savedChildren = Object.fromEntries(childKeys.map(key => [key, childProcess[key]]));
const savedFs = Object.fromEntries(['readFileSync', 'openSync', 'readSync', 'lstatSync', 'mkdirSync', 'writeFileSync', 'closeSync']
  .map(key => [key, fs[key]]));
const originalExecve = process.execve, originalWorker = workerThreads.Worker;
let resourceFailure = null;
const streamBytes = { stdout: 0, stderr: 0 };
const originalStreams = { stdout: process.stdout.write, stderr: process.stderr.write };
for (const name of ['stdout', 'stderr']) process[name].write = function(chunk, encoding, callback) {
  streamBytes[name] += Buffer.byteLength(chunk, typeof encoding === 'string' ? encoding : undefined);
  if (streamBytes[name] > 2 * 1024 ** 2) { resourceFailure = 'CONTROL_STREAM_BOUND'; process.exit(1); }
  return Reflect.apply(originalStreams[name], this, [chunk, encoding, callback]);
};
const monitor = setInterval(() => {
  const current = capture();
  if (current.children || current.hwmKiB > 448 * 1024) { resourceFailure = 'CONTROL_RESOURCE_BOUND'; process.exit(1); }
}, 20);
monitor.unref();
const watchdog = setTimeout(() => {
  resourceFailure = 'CONTROL_DEADLINE'; console.error('VERIFIED_FINALIZER_CONTROL_DEADLINE'); process.exit(1);
}, 59000);
watchdog.unref();
const declaredNames = [];
function test(name, ...args) { declaredNames.push(name); return nodeTest(name, ...args); }
process.once('exit', code => {
  clearTimeout(watchdog); clearInterval(monitor);
  const last = capture();
  Object.assign(childProcess, baselineChildren); process.execve = baselineExecve; workerThreads.Worker = baselineWorker;
  syncBuiltinESMExports();
  for (const name of ['stdout', 'stderr']) process[name].write = originalStreams[name];
  if (nativeAttempts || last.children || last.hwmKiB > 448 * 1024) resourceFailure ??= 'CONTROL_EXIT_RESOURCE_BOUND';
  if (resourceFailure && code === 0) process.exitCode = 1;
  fs.writeFileSync(path.join(directory, 'exit.private.json'), encode({ atUtc: new Date().toISOString(),
    first, last, exitEventCode: code, effectiveExitCode: process.exitCode ?? code, resourceFailure, nativeAttempts,
    declaredControls: declaredNames.length, streamBytes,
    hooksRestored: childKeys.every(key => childProcess[key] === baselineChildren[key])
      && process.execve === baselineExecve && workerThreads.Worker === baselineWorker
      && process.stdout.write === originalStreams.stdout && process.stderr.write === originalStreams.stderr }),
  { flag: 'wx', mode: 0o600 });
});

const absentState = { MainPID: '0', ControlGroup: '', LoadState: 'not-found', ActiveState: 'inactive', Result: 'success' };
const unitStdout = state => Object.entries(state).map(([key, value]) => key + '=' + value).join('\n') + '\n';
const absentResult = (state = absentState) => ({ pid: 8001, status: 0, signal: null, error: null,
  stdout: unitStdout(state), stderr: '', startedAtMs: 0, endedAtMs: 1, startTicksObserved: false });
function fixture(options = {}) {
  const files = new Map(), pins = new Map(), events = [], writes = [], sourcePins = [];
  const evidence = path.join(workspace, '.artifacts/static-finalizer-wrapper-20261205-control-' + randomUUID());
  const output = FINALIZER_TARGET, node = FINALIZER_TOOL_PINS.node;
  let plan, alive = false, clock = 0, timers = [], intervals = [], spawnCalls = 0, publicReads = 0, child, peakFaulted = false;
  let producerHandoff, verificationInput;
  const put = (file, value) => {
    const data = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : encode(value));
    files.set(file, data);
    const row = { file, bytes: data.length, sha256: hash(data) }; pins.set(file, row); return row;
  };
  for (const [name, sha256] of Object.entries(FINALIZER_SOURCE_PINS)) {
    const row = { file: path.join(workspace, 'scripts', name), bytes: 100, sha256 };
    pins.set(row.file, row); sourcePins.push(row);
  }
  pins.set(self, { file: self, bytes: 100, sha256: 'c'.repeat(64) });
  for (const role of Object.values(FINALIZER_TOOL_PINS)) pins.set(role.file, role);
  const unit = 'aibiz-l02-export-audit-' + '1'.repeat(32) + '.service';
  const controllerUnit = 'aibiz-l02-export-audit-controller-' + '1'.repeat(32) + '.service';
  const gateGroup = '/sys/fs/cgroup/user.slice/' + unit;
  const manifest = { output, workspace, mode: 'compile', auditMode: 'STATIC_EXPORT_AUDIT_ONLY',
    builderSha256: sourcePins[0].sha256, node, compileUnit: unit, controllerUnit,
    continuation: { version: 'heterogeneous-static-continuation-v6',
      implementationSha256: '8e2794cbfcc948e0453582557b0ed0f0670d8df39c8531236b0f47b1d863f170' },
    files: [], sources: [], launcherImage: { pid: 101, startTicks: '10', exe: node.file } };
  const manifestPin = put(output + '/build-inputs.private.json', manifest);
  const original = { units: { controller: controllerUnit, compile: unit },
    execution: { executable: '/usr/bin/systemd-run', args: ['--unit=' + unit], pid: 104,
      closeObserved: true, code: options.auditCode ?? 0, signal: null, timedOut: false },
    processImages: { first: { pid: 102, startTicks: '20', exe: node.file } },
    controllerImage: { pid: 103, startTicks: '30', exe: node.file }, compileCgroup: { path: gateGroup } };
  const originalPin = put(output + '/controller-result.private.json', original);
  put(output + '/compile-gate.private.json', { memoryMax: 576 * 1024 ** 2, memorySwapMax: 0,
    controllerMemoryMax: 160 * 1024 ** 2, controllerSwapMax: 0, compileGroup: gateGroup });
  put(output + '/controller-command.private.json', { executable: '/usr/bin/systemd-run',
    args: ['--unit=' + controllerUnit, output + '/executor.private.mjs'] });
  pins.set(output + '/executor.private.mjs', { file: output + '/executor.private.mjs', bytes: 100, sha256: sourcePins[0].sha256 });
  pins.set(output + '/r11-plan.private.json', { file: output + '/r11-plan.private.json', bytes: 100,
    sha256: 'b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc' });
  const ledger = put(output + '/continuation-inputs.private.jsonl', '{"tiny":"controlled descriptor only"}\n');
  const range = { ...FINALIZER_RANGE, jobs: 1401, finalSegment: false,
    expectedIndices: Array.from({ length: 32 }, (_, i) => 120 + i),
    newIndices: Array.from({ length: 32 }, (_, i) => 120 + i),
    phases: ['verify', 'reference-99999', ...[15, 16, 17, 18].map(batch => 'extract-' + String(batch).padStart(5, '0'))] };
  const basis = { binding: { builder: manifest.builderSha256, manifest: manifestPin.sha256 }, data: { plan: range, ledger } };
  put(output + '/checkpoints/continuation-basis.json', basis);
  const supervision = { schema: 'aibiz-static-audit-supervision-v1', output, manifest: manifestPin, controller: originalPin,
    execution: { ...manifest.launcherImage, code: options.auditCode ?? 0, signal: null, closeObserved: true },
    observer: { pid: 105, startTicks: '50', exe: node.file }, primaryFailure: null,
    resourceFailure: null, recordingFailures: [] };
  const supervisionPin = put(evidence + '-supervision.private.json', supervision);
  const phaseArgs = (mode, extra = []) => [mode, '--plan', plan.evidence + '/plan.private.json',
    '--plan-sha256', hash(encode(plan)), ...extra];
  const verificationArgs = () => phaseArgs('--verify', [
    '--run-receipt', verificationInput.file, '--run-sha256', verificationInput.sha256,
    '--producer-handoff', producerHandoff.file, '--producer-handoff-sha256', producerHandoff.sha256]);
  const processImage = (pid, verification = false) => ({
    pid, startTicks: pid === 9001 ? '901' : verification ? '902' : '900', exe: node.file,
    parentPid: pid === 9001 ? 9000 : 1, processGroup: pid,
    argv: pid === 9000 || pid === 9002 ? [node.file, '--max-old-space-size=' + (verification ? 96 : 48),
      '--max-semi-space-size=4', self, ...(verification ? verificationArgs() : phaseArgs('--run'))] : [],
    cgroup: '/user.slice/' + (verification ? plan.verificationUnit : plan.allocationUnit),
    rssKiB: 1024, hwmKiB: options.highHwm && pid === 9001 ? 449 * 1024 : 1024,
    children: pid === 9000 && alive ? [9001] : [],
  });
  const image = pid => {
    if (pid === io.selfPid) return processImage(pid, io.selfPid === 9002);
    if (pid === 9001 && alive) {
      const row = processImage(pid);
      row.argv = [node.file, '--max-old-space-size=96', '--import', plan.observer.file,
        '--import', self, plan.auditSource.file, '--finalize', output];
      if (options.foreignChild) row.children = [7000];
      return row;
    }
    if (pid === 7000 && alive) return { ...processImage(pid), exe: '/foreign/compiler', parentPid: 9001, children: [] };
    if (options.liveRecorded === pid) return { pid, startTicks: String(({ 101: 10, 102: 20, 103: 30, 105: 50 })[pid]), exe: node.file };
    return null;
  };
  let certified;
  function publishCertificate() {
    const groups = [gateGroup, path.join(path.dirname(gateGroup), controllerUnit)];
    const observations = [{ attempt: 0, units: [unit, controllerUnit].map(unit => ({ unit, state: { ...absentState } })),
      groups: groups.map(path => ({ path, exists: false, pids: [] })), processes: [] }];
    const owned = { compileAccepted: false, allOwnedUnitsProcessesExited: true,
      originalController: originalPin, originalExecution: original.execution,
      primaryFailure: null, resourceViolation: null, originalCleanupFailure: null,
      cleanupSpecification: { units: [unit, controllerUnit], groups,
        images: [...Object.values(original.processImages), original.controllerImage, manifest.launcherImage] },
      cleanup: { exactUnitsUnloaded: true, exactCgroupsAbsent: true, allRecordedProcessImagesExited: true,
        originalHistoricalCleanupFlagsUsedAsEvidence: false, attempts: 1, observations },
      inputStability: { stable: true, files: 0, immutableSources: 0,
        filesFingerprint: hash('[]'), sourcesFingerprint: hash('[]') } };
    const ownedPin = put(output + '/final.private.json', owned);
    const history = { integrity: true, complete: true, successfulTerminal: true,
      chain: { terminalPhase: 'extract-00018' } };
    const generic = { cleanup: ownedPin, inputStability: { stable: true, records: 0, verifiedSetComplete: false },
      allOwnedUnitsProcessesExited: true, compileAccepted: false, staticProofComplete: false, phaseHistory: history };
    const genericPin = put(output + '/audit-final.private.json', generic);
    const state = { protocol: manifest.continuation, segment: 2, nextBatch: 19, nextSegment: 3,
      facts: Array.from({ length: 152 }, (_, index) => ({ index })), batches: Array.from({ length: 19 }, (_, batch) => ({ batch })) };
    const statePin = put(output + '/segment-state.private.json', state);
    const final = { protocol: manifest.continuation, cleanup: genericPin, state: statePin, history,
      segmentComplete: true, nativeSuccess: true, nativeExecution: original.execution,
      compileAccepted: false, successfulCompilation: false, providerAcceptance: false,
      browserAcceptance: false, adopted: false, staticProofComplete: false, resolved: null,
      originalPrimaryFailure: null, originalResourceViolation: null, segment: 2, nextBatch: 19, nextSegment: 3,
      inputs: { stable: true, complete: true, records: 2, ledger,
        runtime: { expected: node, records: 1, stable: true, bytesHashed: node.bytes }, assets: { records: 1 } } };
    const finalPin = put(output + '/continuation-final.private.json', final);
    certified = { finalPin, statePin, genericPin, ownedPin, final, state, manifest, basis: basis.data,
      reconstructionSha256: 'a'.repeat(64) };
    return final;
  }
  function childWork() {
    if (!alive) return;
    const descriptorPin = pins.get(evidence + '/descriptor.private.json');
    const descriptor = JSON.parse(files.get(descriptorPin.file));
    const rows = [], emit = value => rows.push(value);
    emit({ event: 'observer-start', descriptor: descriptorPin, pid: 9001 });
    let nativePid = 10000, tick = 0;
    const observer = createNativeCallObserver({ units: plan.units, emit, now: () => ++tick,
      nativeSpawnSync: () => {
        if (options.nativeThrow) throw Object.assign(new Error('original native throw'), { code: 'EIO' });
        return { pid: options.missingNativePid ? 0 : ++nativePid, status: options.nativeStatus ?? 0, signal: null,
          stdout: unitStdout(absentState), stderr: '' };
      } });
    let nativeFailed = false;
    try {
      for (const unit of plan.units) observer.spawnSync('/usr/bin/systemctl', staticFinalizerShowArgs(unit),
        { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
      if (options.nativeRefusal) observer.spawnSync('/usr/bin/systemctl', ['--user', 'stop', plan.units[0]],
        { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
    } catch { nativeFailed = true; }
    let code = options.childCode ?? (nativeFailed ? 1 : 0), signal = options.childSignal ?? null;
    const guardRows = [], fakeProcess = new EventEmitter();
    fakeProcess.execve = () => { throw Error('MUST_NOT_REACH_NATIVE_EXECVE'); };
    installFinalizerExecveGuard(fakeProcess, row => guardRows.push(row), () => image(9001));
    if (options.lateExecve) fakeProcess.on('exit', () => { try { fakeProcess.execve('/forbidden'); } catch {} });
    if (!signal) {
      fakeProcess.emit('exit', code);
      code = fakeProcess.exitCode ?? code;
      observer.finish(code, options.childCode ?? 0);
    }
    const linked = []; let previous = null;
    for (const value of rows) {
      const line = JSON.stringify({ previous, value }) + '\n'; linked.push(line); previous = hash(line);
    }
    if (!options.missingTrace) put(descriptor.traceFile, linked.join('') + (options.traceTrailing ? 'partial' : ''));
    if (!options.missingGuard) put(descriptor.guardFile, guardRows.map(row => JSON.stringify(row) + '\n').join(''));
    const final = publishCertificate();
    child.stdout.emit('data', Buffer.from(encode(final)));
    child.stderr.emit('data', Buffer.from(options.stderr ?? ''));
    if (options.streamOverflow) child.stderr.emit('data', Buffer.alloc(FINALIZER_LIMITS.streamBytes + 1, 120));
    alive = false; child.emit('close', code, signal);
  }
  const io = {
    selfPid: 9000, env: {}, now: () => ++clock, wall: () => 1000 + clock,
    pin(file, expected = {}) {
      const row = pins.get(file); assert(row, 'CONTROLLED_MISSING_INPUT: ' + file);
      if (expected.sha256) assert.equal(row.sha256, expected.sha256, 'INPUT_PIN_DRIFT');
      if (expected.bytes !== undefined) assert.equal(row.bytes, expected.bytes);
      return structuredClone(row);
    },
    read: row => JSON.parse(files.get(row.file)),
    raw(file, max) { const bytes = files.get(file); assert(bytes && bytes.length <= max, 'CONTROLLED_MISSING_RAW'); return bytes; },
    exists: file => files.has(file) || options.groupExists && file === gateGroup,
    assertPrivate: () => {},
    write(_root, name, value) {
      const file = path.join(_root, name); assert(!files.has(file), 'CONTROLLED_IMMUTABLE_COLLISION');
      if (options.resultWriteFailure && name === 'run-result.private.json') throw Error('CONTROLLED_RESULT_RECORDER');
      writes.push(name); return put(file, value);
    },
    query(unit) {
      assert(plan.units.includes(unit)); events.push(['show', unit]);
      return absentResult(options.activeUnit ? { ...absentState, MainPID: '77', ActiveState: 'active', LoadState: 'loaded' } : absentState);
    },
    image, diskBytes: () => 10000, onSignal: () => () => {},
    kernel(observer) {
      if (options.aggregateOverflow && alive) peakFaulted = true;
      return { group: '/sys/fs/cgroup' + observer.cgroup,
      'memory.max': String(FINALIZER_LIMITS.aggregateBytes), 'memory.swap.max': '0', 'pids.max': '96',
      'memory.peak': String(peakFaulted ? FINALIZER_LIMITS.aggregateBytes + 1 : 1024),
      'memory.current': '1024', 'memory.swap.current': '0', 'memory.events': 'max 7\noom 0\noom_kill 0\noom_group_kill 0',
      'pids.events': 'max 0', 'cpu.max': '200000 100000', noNewPrivileges: 1,
      processLimits: 'Max core file size 0 0 bytes\n' }; },
    spawn(command, args, settings) {
      spawnCalls++; events.push(['spawn', command, args, settings]);
      assert.equal(command, node.file); assert.equal(settings.detached, true);
      child = new EventEmitter(); child.pid = 9001; child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
      alive = true;
      if (options.callbackSetupFailure) child.stderr.on = () => { throw new Error('CONTROLLED_STDERR_CALLBACK_SETUP'); };
      if (!options.timeout) queueMicrotask(() => {
        if (options.sampleFirst) intervals[0]?.();
        childWork();
      });
      return child;
    },
    killGroup(pid) {
      assert.equal(pid, 9001); events.push(['kill-own', pid]); alive = false;
      queueMicrotask(() => child.emit('close', null, 'SIGKILL'));
    },
    timer(callback) { timers.push(callback); if (options.timeout) queueMicrotask(callback); return callback; },
    clearTimer: () => {}, interval(callback) { intervals.push(callback); return callback; }, clearInterval: () => {},
    openLog(file) {
      assert(!files.has(file), 'CONTROLLED_LOG_COLLISION');
      put(file, Buffer.alloc(0));
      return { write(data) {
        if (options.logWriteFailure && file.endsWith('/stderr.private.log')) throw Error('CONTROLLED_LOG_RECORDER');
        const next = Buffer.concat([files.get(file), data]); put(file, next); return data.length;
      }, close() {} };
    },
    async publicReader() { publicReads++; if (options.readerFailure) throw Object.assign(new Error('CONTROLLED_PUBLIC_READER'), { code: 'READER_REFUSAL' }); return certified; },
  };
  plan = createFinalizerPlan(output, evidence, supervisionPin, io);
  put(plan.evidence + '/plan.private.json', plan);
  const handoff = (phase, result, edits = {}) => {
    const role = phase === 'run' ? 'producer' : 'verifier', image = phase === 'run' ? result.observer : result.verifier;
    const cli = finalizerCLIMessage(plan, phase === 'run' ? '--run' : '--verify', result);
    const streams = { stdout: put(evidence + '/' + role + '-cli.stdout.private.log', encode(cli)),
      stderr: put(evidence + '/' + role + '-cli.stderr.private.log', '') };
    const value = { schema: 'aibiz-static-finalizer-external-close-v2', protocol: FINALIZER_RECEIPT_PROTOCOL,
      phase, output, planSha256: hash(encode(plan)), receipt: result.receipt,
      execution: { image, command: { executable: node.file, args: image.argv.slice(1) },
        closeObserved: true, code: result.status === 'FAILED' ? 2 : 0, signal: null, launchError: null },
      supervisor: { pid: phase === 'run' ? 9100 : 9101, startTicks: '100', exe: node.file },
      streams, primaryFailure: null, resourceFailure: null, recordingFailures: [], ...edits };
    return put(evidence + '/' + role + '-close.private.json', value);
  };
  return { plan, io, files, pins, events, writes, put, manifest, original, basis, supervision,
    handoff, phaseArgs, verificationArgs,
    counters: () => ({ spawnCalls, publicReads }),
    setVerification(result, receipt = result.receipt) {
      verificationInput = receipt; producerHandoff = handoff('run', result); io.selfPid = 9002;
      return producerHandoff;
    },
    producerHandoff: () => producerHandoff,
    setConsumer() { io.selfPid = 9003; },
    certified: () => certified };
}

test('normal fresh wrapper import is inert with native and filesystem mutation hooks denied', async () => {
  let attempts = 0;
  try {
    for (const key of childKeys) childProcess[key] = () => { attempts++; throw Error('NO_NATIVE'); };
    for (const key of ['writeFileSync', 'mkdirSync']) fs[key] = () => { attempts++; throw Error('NO_MUTATION'); };
    syncBuiltinESMExports();
    await import(pathToFileURL(self).href + '?inert=' + randomUUID());
  } finally {
    Object.assign(childProcess, savedChildren); Object.assign(fs, savedFs); syncBuiltinESMExports();
  }
  assert.equal(attempts, 0);
});
test('actual readonly same-fd input reader binds privacy content and closes on all outcomes', () => {
  const file = path.join(directory, 'private.json'); fs.writeFileSync(file, '{"value":7}\n', { mode: 0o600 });
  const expected = hash(fs.readFileSync(file));
  assert.equal(readStableFinalizerFile(file, { sha256: expected, maximum: 64, json: true, privateFile: true }).value.value, 7);
  fs.chmodSync(file, 0o644);
  assert.throws(() => readStableFinalizerFile(file, { sha256: expected, privateFile: true }), /PRIVATE_INPUT_REQUIRED/);
  fs.chmodSync(file, 0o600);
  assert.throws(() => readStableFinalizerFile(file, { maximum: 1 }), /INPUT_KIND_OR_BOUND/);
  assert.throws(() => readStableFinalizerFile(file, { sha256: '0'.repeat(64) }), /INPUT_PIN_DRIFT/);
  const link = file + '.link'; fs.symlinkSync(file, link);
  assert.throws(() => readStableFinalizerFile(link), /SYMLINK/);
  assert.throws(() => readStableFinalizerFile(file, { json: true, inspect() {
    fs.renameSync(file, file + '.original'); fs.writeFileSync(file, '{}\n', { mode: 0o600 });
  } }), /INPUT_NAME_DRIFT/);
});
test('actual log opener uses exclusive creation and never overwrites a collision', () => {
  const io = createFinalizerIO(), file = path.join(directory, 'exclusive.log');
  const log = io.openLog(file); assert.equal(log.write(Buffer.from('original\n')), 9); log.close();
  assert.throws(() => io.openLog(file), { code: 'EEXIST' });
  assert.equal(fs.readFileSync(file, 'utf8'), 'original\n');
});
test('actual runner and independent verifier preserve the supported CLI and certify only the finite frontier', async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  assert.equal(run.status, 'FINALIZER_CLOSED_INDEPENDENT_VERIFICATION_PENDING');
  assert.equal(run.outcome.code, 0); assert.equal(run.nativeAcceptance, false);
  assert.equal(f.counters().spawnCalls, 1); assert.equal(run.trace.calls, 2);
  assert.equal(run.trace.native[0].result.identityEvidence, 'native-spawn-result-pid');
  const spawn = f.events.find(row => row[0] === 'spawn');
  assert.deepEqual(spawn[2], ['--max-old-space-size=96', '--import', f.plan.observer.file,
    '--import', self, f.plan.auditSource.file, '--finalize', f.plan.output]);
  assert(f.events.slice(0, 2).every(row => row[0] === 'show'));
  const handoff = f.setVerification(run);
  const verified = await verifyStaticFinalizerResult(f.plan, f.io, run.receipt.sha256, run.receipt.file, handoff);
  assert.equal(verified.status, 'VERIFIED_FINITE_CONTINUATION_SEGMENT_ONLY');
  assert.equal(verified.publicVerification.facts, 152); assert.equal(verified.publicVerification.batches, 19);
  assert.equal(verified.parentAccepted, false); assert.equal(verified.staticProofComplete, false);
  assert.equal(f.counters().publicReads, 1);
});
for (const [name, options, field] of [
  ['nonzero original child', { childCode: 7, stderr: 'original exact stderr\n' }, 'primaryFailure'],
  ['signaled child', { childSignal: 'SIGTERM' }, 'primaryFailure'],
  ['whole deadline', { timeout: true }, 'resourceFailure'],
  ['aggregate peak', { aggregateOverflow: true, sampleFirst: true }, 'resourceFailure'],
  ['per-finalizer HWM', { highHwm: true, sampleFirst: true }, 'resourceFailure'],
  ['foreign direct child', { foreignChild: true, sampleFirst: true }, 'resourceFailure'],
  ['stream overflow', { streamOverflow: true }, 'resourceFailure'],
  ['log recorder callback', { logWriteFailure: true, stderr: 'original stderr\n' }, 'recordingFailures'],
  ['trace missing', { missingTrace: true }, 'traceFailure'],
  ['trace truncated', { traceTrailing: true }, 'traceFailure'],
  ['guard missing', { missingGuard: true }, 'guardFailure'],
  ['late execve', { lateExecve: true }, 'guardFailure'],
  ['native status failure', { nativeStatus: 3 }, 'traceFailure'],
  ['run result recorder', { resultWriteFailure: true }, 'recordingFailures'],
  ['completed native throw', { nativeThrow: true }, 'traceFailure'],
  ['required native PID missing', { missingNativePid: true }, 'traceFailure'],
  ['native write action refusal', { nativeRefusal: true }, 'traceFailure'],
  ['callback setup failure after spawn', { callbackSetupFailure: true }, 'callbackFailure'],
]) test('actual runner retains failure separately: ' + name, async () => {
  const f = fixture(options), result = await runVerifiedStaticFinalizer(f.plan, f.io);
  assert.equal(result.status, 'FAILED');
  assert(Array.isArray(result[field]) ? result[field].length > 0 : result[field]);
  assert.equal(f.counters().spawnCalls, 1);
  assert.equal(result.outcome.closeObserved, true);
  assert.equal(result.nativeAcceptance, false);
  if (options.childCode !== undefined) assert.equal(result.outcome.code, options.childCode);
  if (options.childSignal) assert.equal(result.outcome.signal, options.childSignal);
  if (options.timeout) assert.equal(result.outcome.signal, 'SIGKILL');
  if (options.stderr && !options.logWriteFailure)
    assert.equal(f.files.get(result.stderr.file).toString(), options.stderr);
  if (options.logWriteFailure) {
    assert.equal(f.files.get(result.streamEvidence.stderr.unwrittenRemainder.file).toString(), options.stderr);
    assert.equal(result.streamEvidence.stderr.storageVerified, true);
  }
});
test('a native nonzero not-found result remains nonzero and can support the exact absence contract', async () => {
  const f = fixture({ nativeStatus: 1 }), result = await runVerifiedStaticFinalizer(f.plan, f.io);
  assert.equal(result.status, 'FINALIZER_CLOSED_INDEPENDENT_VERIFICATION_PENDING');
  assert(result.trace.native.every(row => row.result.status === 1));
  const handoff = f.setVerification(result);
  const verified = await verifyStaticFinalizerResult(f.plan, f.io, result.receipt.sha256, result.receipt.file, handoff);
  assert.equal(verified.status, 'VERIFIED_FINITE_CONTINUATION_SEGMENT_ONLY');
});
for (const [name, mutation] of [
  ['forged cleanup Boolean with live unit', f => { f.plan.cleanupIndependentlyVerified = true; f.io.query = () => absentResult({ ...absentState, MainPID: '99' }); }],
  ['forged cgroup absence', f => { f.io.exists = file => file === '/sys/fs/cgroup/user.slice/' + f.plan.units[0]; }],
  ['changed source pin', f => { f.plan.sources[0].sha256 = '0'.repeat(64); }],
  ['wrong output', f => { f.plan.output += '-wrong'; }],
  ['wrong unit', f => { f.plan.units[0] = 'foreign.service'; }],
  ['forged allocation unit', f => { f.plan.allocationUnit = 'aibiz-l02-finalizer-wrapper-' + '0'.repeat(32) + '.service'; }],
  ['missing observer identity', f => { delete f.supervision.observer; f.put(f.plan.supervision.file, f.supervision); f.plan.supervision = f.pins.get(f.plan.supervision.file); }],
  ['final output collision', f => { f.put(f.plan.output + '/final.private.json', '{}\n'); }],
]) test('actual admission refuses before child: ' + name, async () => {
  const f = fixture(); mutation(f);
  const result = await runVerifiedStaticFinalizer(f.plan, f.io);
  assert.equal(result.status, 'FAILED'); assert(result.admissionFailure);
  assert.equal(f.counters().spawnCalls, 0);
});
for (const [name, patch] of [
  ['hard memory cap', { 'memory.max': String(FINALIZER_LIMITS.aggregateBytes + 1) }],
  ['swap', { 'memory.swap.max': '1' }],
  ['task cap', { 'pids.max': '97' }],
  ['CPU quota', { 'cpu.max': '300000 100000' }],
  ['core limit', { processLimits: 'Max core file size unlimited unlimited bytes\n' }],
  ['NoNewPrivs', { noNewPrivileges: 0 }],
  ['original OOM event', { 'memory.events': 'max 1\noom_kill 1\n' }],
]) test('actual prelaunch resource admission refuses ' + name, async () => {
  const f = fixture(), originalKernel = f.io.kernel;
  f.io.kernel = image => ({ ...originalKernel(image), ...patch });
  const run = await runVerifiedStaticFinalizer(f.plan, f.io);
  assert.equal(run.status, 'FAILED'); assert(run.resourceFailure);
  assert.equal(f.counters().spawnCalls, 0);
});
test('recorded identity still alive and raw waiter still present both refuse cleanup', () => {
  for (const options of [{ liveRecorded: 102 }, {}]) {
    const f = fixture(options), admitted = admitFinalizerPlan(f.plan, f.io);
    if (!options.liveRecorded) f.io.image = pid => pid === 104 ? { pid, startTicks: 'unknown', exe: '/foreign' } : null;
    assert.throws(() => observeFinalizerCleanup(admitted.authority, f.io), /STILL_LIVE|MUST_BE_ABSENT/);
  }
});
test('failed independent unit query preserves its original status signal and raw output', async () => {
  const f = fixture();
  f.io.query = () => ({ pid: 887, status: 3, signal: null, error: null, stdout: 'original bad state\n', stderr: 'original query failure\n' });
  const result = await runVerifiedStaticFinalizer(f.plan, f.io);
  assert.equal(f.counters().spawnCalls, 0);
  const native = result.admissionFailure.cleanupEvidence.queries[0].result;
  assert.equal(native.status, 3); assert.equal(native.stderr, 'original query failure\n');
});
test('consumed run intent refuses replay without changing original evidence', async () => {
  const f = fixture(); await runVerifiedStaticFinalizer(f.plan, f.io);
  const original = f.files.get(f.plan.evidence + '/run-result.private.json');
  await assert.rejects(runVerifiedStaticFinalizer(f.plan, f.io), /ALREADY_CONSUMED/);
  assert.equal(f.counters().spawnCalls, 1);
  assert.equal(f.files.get(f.plan.evidence + '/run-result.private.json'), original);
});
for (const [name, mutate] of [
  ['chain tamper', rows => { rows[1].previous = '0'.repeat(64); }],
  ['missing footer', rows => { rows.pop(); }],
  ['wrong finalizer pid', rows => { rows[0].value.pid = 777; }],
  ['native executable substitution', rows => { rows[1].value.command = '/bin/sh'; }],
  ['foreign native unit', rows => { rows[1].value.args[2] = 'foreign.service'; }],
  ['wrong native call count', rows => { rows.at(-1).value.calls++; }],
  ['invented native start observation', rows => { rows[2].value.startTicksObserved = true; }],
]) test('independent trace parser refuses ' + name, async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  const raw = f.files.get(f.plan.evidence + '/native-calls.private.jsonl');
  const rows = raw.toString().trimEnd().split('\n').map(JSON.parse); mutate(rows);
  if (name !== 'chain tamper') {
    let previous = null;
    for (const row of rows) { row.previous = previous; previous = hash(JSON.stringify(row) + '\n'); }
  }
  const altered = Buffer.from(rows.map(row => JSON.stringify(row) + '\n').join(''));
  assert.throws(() => verifyFinalizerTrace(altered, run.descriptor, f.plan.units, run.outcome));
});
for (const [name, mutate] of [
  ['missing certificate', f => { f.files.delete(f.plan.output + '/continuation-final.private.json'); f.pins.delete(f.plan.output + '/continuation-final.private.json'); }],
  ['incomplete segment', f => { const c = f.certified(); c.final.segmentComplete = false; f.put(c.finalPin.file, c.final); }],
  ['wrong frontier', f => { const c = f.certified(); c.state.facts.pop(); c.statePin = f.put(c.statePin.file, c.state); c.final.state = c.statePin; c.finalPin = f.put(c.finalPin.file, c.final); }],
  ['global acceptance forged', f => { const c = f.certified(); c.final.staticProofComplete = true; c.finalPin = f.put(c.finalPin.file, c.final); }],
  ['input ledger incomplete', f => { const c = f.certified(); c.final.inputs.complete = false; c.finalPin = f.put(c.finalPin.file, c.final); }],
  ['public reconstruction refusal', f => { f.io.publicReader = async () => { throw new Error('ORIGINAL_RECONSTRUCTION_REFUSAL'); }; }],
]) test('independent result verification refuses ' + name, async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io); mutate(f);
  const handoff = f.setVerification(run);
  const result = await verifyStaticFinalizerResult(f.plan, f.io, run.receipt.sha256, run.receipt.file, handoff);
  assert.equal(result.status, 'FAILED'); assert(result.certificateFailure);
  assert.equal(result.parentAccepted, false); assert.equal(result.nativeAcceptance, false);
});
test('public verification calls the genuine complete-reference and fixed predecessor boundary without skip options', async () => {
  const expected = { spec: { extra: ['complete'] }, verified: { extra: 7 }, knownFacts: [{ full: true }], manifest: { node: { exact: true } } };
  const calls = [], value = { complete: true };
  const f = fixture();
  const result = await readExactFinalizerContinuation(f.plan, async file => {
    assert.equal(file, f.plan.auditSource.file);
    return { async continuationExpectedReference() { calls.push('reference'); return expected; },
      async loadContinuationPredecessor(...args) { assert.equal(args.length, 0); calls.push('fixed-predecessor'); },
      continuationResume(...args) { assert.equal(args.length, 2); assert.equal(args[1], expected);
        calls.push('public-resume'); return value; } };
  });
  assert.equal(result, value); assert.deepEqual(calls, ['reference', 'fixed-predecessor', 'public-resume']);
});
test('independent verifier requires the exact externally retained run-receipt pin', async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  const handoff = f.setVerification(run);
  await assert.rejects(verifyStaticFinalizerResult(f.plan, f.io), /EXACT_RUN_RECEIPT_PIN_REQUIRED/);
  const result = await verifyStaticFinalizerResult(f.plan, f.io, '0'.repeat(64), run.receipt.file, handoff);
  assert.equal(result.status, 'FAILED'); assert.equal(f.counters().publicReads, 0);
});
test('independent verifier refuses a rehashed trace even when the new chain is internally consistent', async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  const expected = f.pins.get(f.plan.evidence + '/run-result.private.json').sha256;
  const file = f.plan.evidence + '/native-calls.private.jsonl';
  const rows = f.files.get(file).toString().trimEnd().split('\n').map(JSON.parse);
  rows[2].value.pid = 77777;
  let previous = null;
  for (const row of rows) { row.previous = previous; previous = hash(JSON.stringify(row) + '\n'); }
  f.put(file, rows.map(row => JSON.stringify(row) + '\n').join(''));
  const handoff = f.setVerification(run);
  const result = await verifyStaticFinalizerResult(f.plan, f.io, expected, run.receipt.file, handoff);
  assert.equal(result.status, 'FAILED'); assert(result.traceFailure);
  assert.equal(f.counters().publicReads, 0);
});
test('a forged but re-pinned stdout cannot substitute for the actual certificate', async () => {
  const f = fixture(), produced = await runVerifiedStaticFinalizer(f.plan, f.io);
  const file = f.plan.evidence + '/run-result.private.json', run = JSON.parse(f.files.get(file));
  run.stdout = f.put(run.stdout.file, '{"forged":true}\n');
  run.streamEvidence.stdout.retainedPrefixSha256 = run.stdout.sha256;
  run.streamEvidence.stdout.retainedPrefixBytes = run.stdout.bytes;
  const altered = f.put(file, run);
  const handoff = f.setVerification({ ...produced, receipt: altered });
  const result = await verifyStaticFinalizerResult(f.plan, f.io, altered.sha256, file, handoff);
  assert.equal(result.status, 'FAILED'); assert(result.certificateFailure);
  assert.equal(f.counters().publicReads, 0);
});
test('an immutable recording-failure receipt retains the original outcome without becoming certification', async () => {
  const f = fixture({ resultWriteFailure: true }), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  const file = f.plan.evidence + '/run-recording-failure.private.json';
  assert.equal(run.status, 'FAILED'); assert.equal(run.outcome.code, 0); assert(f.pins.has(file));
  const handoff = f.setVerification(run);
  const result = await verifyStaticFinalizerResult(f.plan, f.io, f.pins.get(file).sha256, file, handoff);
  assert.equal(result.status, 'FAILED');
  assert.equal(result.originalOutcome.code, 0);
  assert(result.runFailures.recordingFailures.length > 0); assert.equal(f.counters().publicReads, 0);
});
test('a failed audit is never promoted when the finalizer exits0 and a forged certificate claims success', async () => {
  const f = fixture({ auditCode: 7 }), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  assert.equal(run.outcome.code, 0);
  const handoff = f.setVerification(run);
  const file = f.plan.evidence + '/run-result.private.json';
  const result = await verifyStaticFinalizerResult(f.plan, f.io, f.pins.get(file).sha256, file, handoff);
  assert.equal(result.status, 'FAILED'); assert(result.certificateFailure);
  assert.equal(result.originalOutcome.code, 0); assert.equal(f.counters().publicReads, 0);
  assert.equal(result.parentAccepted, false);
});
test('public-reader attempted native calls stay refused even when callback catches the error', async () => {
  const f = fixture();
  await assert.rejects(readExactFinalizerContinuation(f.plan, async () => ({
    async continuationExpectedReference() { try { childProcess.spawn('/forbidden'); } catch {} return {}; },
    async loadContinuationPredecessor() {}, continuationResume() { return {}; },
  })), /PUBLIC_READER_NATIVE_ATTEMPT/);
  for (const [key, value] of Object.entries(savedChildren)) assert.equal(childProcess[key], value);
});
test('trace verification preserves the max408 policy and refuses a409th native invocation', () => {
  const f = fixture(), descriptor = { file: '/controlled/descriptor.json', bytes: 1, sha256: 'a'.repeat(64) };
  for (const count of [408, 409]) {
    const values = [{ event: 'observer-start', descriptor, pid: 9001 }];
    for (let sequence = 1; sequence <= count; sequence++) values.push({
      event: 'native-start', sequence, command: '/usr/bin/systemctl', args: staticFinalizerShowArgs(f.plan.units[sequence % 2]),
      timeoutMs: 5000, maxBufferBytes: 65536, atMs: sequence * 2,
    }, { event: 'native-end', sequence, pid: 10000 + sequence, status: 0, signal: null, errorCode: null,
      elapsedMs: 0, stdoutBytes: 1, stderrBytes: 0, stdoutSha256: hash('x'), stderrSha256: hash(''),
      startTicksObserved: false, executableObservedWhileAlive: false, identityEvidence: 'native-spawn-result-pid', atMs: sequence * 2 + 1 });
    values.push({ event: 'observer-end', calls: count, violations: 0, complete: true, originalExitCode: 0,
      exitEventCode: 0, stoppedOrResetAnyUnit: false });
    let previous = null;
    const raw = Buffer.from(values.map(value => {
      const line = JSON.stringify({ previous, value }) + '\n'; previous = hash(line); return line;
    }).join(''));
    if (count === 408) assert.equal(verifyFinalizerTrace(raw, descriptor, f.plan.units, { pid: 9001, code: 0 }).calls, 408);
    else assert.throws(() => verifyFinalizerTrace(raw, descriptor, f.plan.units, { pid: 9001, code: 0 }));
  }
});
test('owned child signals refuse changed identity instead of guessing a PID or process group', () => {
  const f = fixture(), first = { pid: 9, startTicks: '8', exe: f.plan.node.file, parentPid: 1, processGroup: 9, cgroup: '/owned' };
  let signals = 0;
  signalOwnedFinalizer(f.plan, first, first, 1, () => signals++);
  for (const change of [{ startTicks: '9' }, { parentPid: 2 }, { processGroup: 1 }, { exe: '/foreign' }, { cgroup: '/foreign' }])
    assert.throws(() => signalOwnedFinalizer(f.plan, first, { ...first, ...change }, 1, () => signals++));
  assert.equal(signals, 1);
});
test('explicit CLI parser refuses duplicate fields unknown modes and arbitrary cleanup skip switches', () => {
  const args = ['--run', '--plan', '/private/plan.json', '--plan-sha256', 'a'.repeat(64)];
  assert.equal(parseVerifiedFinalizerArguments(args).mode, '--run');
  for (const bad of [[], ['--activate'], [...args, '--cleanup', 'true'],
    [...args, '--plan', '/other'], ['--run', '--plan', 'relative', '--plan-sha256', 'a'.repeat(64)]])
    assert.throws(() => parseVerifiedFinalizerArguments(bad));
});
test('actual default writer can leave complete provisional bytes after a close error', () => {
  const io = createFinalizerIO(), file = path.join(directory, 'post-write-writer.private.json');
  try {
    fs.closeSync = fd => { savedFs.closeSync(fd); throw Object.assign(Error('POST_WRITE_CLOSE'), { code: 'EIO' }); };
    assert.throws(() => io.write(directory, path.basename(file), { status: 'PROVISIONAL_STATIC_FINALIZER_RECEIPT' }),
      { code: 'EIO' });
  } finally { fs.closeSync = savedFs.closeSync; }
  assert.equal(JSON.parse(fs.readFileSync(file)).status, 'PROVISIONAL_STATIC_FINALIZER_RECEIPT');
});
const controlledRuntime = mode => ({ execArgv: ['--max-old-space-size=' + (mode === '--run' ? 48 : 96),
  '--max-semi-space-size=4'], env: {} });
const failAfterWrite = (f, phase, fallbackUnavailable = true) => {
  const original = f.io.write;
  const primary = phase === 'run' ? 'run-result.private.json' : 'verification-result.private.json';
  const fallback = phase === 'run' ? 'run-recording-failure.private.json' : 'verification-recording-failure.private.json';
  f.io.write = (...args) => {
    if (args[1] === fallback && fallbackUnavailable) throw Object.assign(Error('FALLBACK_UNAVAILABLE'), { code: 'EIO' });
    const pin = original(...args);
    if (args[1] === primary) throw Object.assign(Error('POST_WRITE_' + phase), { code: 'EIO' });
    return pin;
  };
};
test('SF1 actual CLI exposes no orphan receipt when post-write failure and fallback both fail', async () => {
  const f = fixture(); failAfterWrite(f, 'run');
  const cli = await runVerifiedFinalizerCLI(f.phaseArgs('--run'), f.io, controlledRuntime('--run'));
  assert.equal(cli.exitCode, 2); assert.equal(cli.message.status, 'FAILED');
  assert.equal(cli.message.receipt, null); assert.equal(cli.result.receipt, null);
  assert.equal(cli.message.recordingFailures.length, 2);
  const orphan = f.pins.get(f.plan.evidence + '/run-result.private.json');
  const durable = JSON.parse(f.files.get(orphan.file));
  assert.equal(durable.status, 'PROVISIONAL_STATIC_FINALIZER_RECEIPT');
  assert.equal(durable.intendedStatus, 'FINALIZER_CLOSED_INDEPENDENT_VERIFICATION_PENDING');
  assert.equal(durable.receipt, null);
  assert(!f.files.has(f.plan.evidence + '/run-recording-failure.private.json'));
  const handoff = f.setVerification(cli.result, orphan);
  const result = await verifyStaticFinalizerResult(f.plan, f.io, orphan.sha256, orphan.file, handoff);
  assert.equal(result.status, 'FAILED'); assert.equal(f.counters().publicReads, 0);
  assert.equal(result.originalOutcome.code, 0);
});
test('SF1 original success-shaped bytes cannot be admitted without any external close handoff', async () => {
  const f = fixture(); failAfterWrite(f, 'run');
  const produced = await runVerifiedStaticFinalizer(f.plan, f.io);
  const orphan = f.pins.get(f.plan.evidence + '/run-result.private.json');
  f.setVerification(produced, orphan);
  const result = await verifyStaticFinalizerResult(f.plan, f.io, orphan.sha256, orphan.file);
  assert.equal(result.status, 'FAILED'); assert.match(result.failure.message, /EXTERNAL_ORIGINAL_CLOSE_HANDOFF_REQUIRED/);
  assert.equal(f.counters().publicReads, 0);
});
test('post-write failure with a stored fallback preserves both files and only returns its failed receipt', async () => {
  const f = fixture(); failAfterWrite(f, 'run', false);
  const cli = await runVerifiedFinalizerCLI(f.phaseArgs('--run'), f.io, controlledRuntime('--run'));
  assert.equal(cli.exitCode, 2); assert.equal(cli.message.status, 'FAILED');
  assert.equal(cli.message.receipt.file, f.plan.evidence + '/run-recording-failure.private.json');
  assert(f.files.has(f.plan.evidence + '/run-result.private.json'));
  const failed = JSON.parse(f.files.get(cli.message.receipt.file));
  assert.equal(failed.status, 'PROVISIONAL_STATIC_FINALIZER_RECEIPT');
  assert.equal(failed.intendedStatus, 'FAILED'); assert.equal(failed.recordingFailures.length, 1);
});
test('a writer-return pin or a post-write pin-check failure cannot acknowledge orphan bytes', async () => {
  for (const fault of ['wrong-return-pin', 'post-write-pin-check']) {
    const f = fixture(), writer = f.io.write, pin = f.io.pin;
    f.io.write = (...args) => {
      if (args[1] === 'run-recording-failure.private.json') throw Error('FALLBACK_UNAVAILABLE');
      const row = writer(...args);
      return args[1] === 'run-result.private.json' && fault === 'wrong-return-pin' ? { ...row, sha256: '0'.repeat(64) } : row;
    };
    f.io.pin = (...args) => {
      if (fault === 'post-write-pin-check' && args[0].endsWith('/run-result.private.json'))
        throw Error('POST_WRITE_PIN_CHECK');
      return pin(...args);
    };
    const cli = await runVerifiedFinalizerCLI(f.phaseArgs('--run'), f.io, controlledRuntime('--run'));
    assert.equal(cli.exitCode, 2); assert.equal(cli.message.receipt, null);
    assert(f.files.has(f.plan.evidence + '/run-result.private.json'));
  }
});
test('SF2 actual verifier CLI leaves only provisional bytes and rejects their failed original handoff', async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  f.setVerification(run); failAfterWrite(f, 'verify');
  const cli = await runVerifiedFinalizerCLI(f.verificationArgs(), f.io, controlledRuntime('--verify'));
  assert.equal(cli.exitCode, 2); assert.equal(cli.message.status, 'FAILED');
  assert.equal(cli.message.receipt, null); assert.equal(cli.message.recordingFailures.length, 2);
  const orphan = f.pins.get(f.plan.evidence + '/verification-result.private.json');
  const durable = JSON.parse(f.files.get(orphan.file));
  assert.equal(durable.status, 'PROVISIONAL_STATIC_FINALIZER_RECEIPT');
  assert.equal(durable.intendedStatus, 'VERIFIED_FINITE_CONTINUATION_SEGMENT_ONLY');
  assert.equal(durable.recordingFailures.length, 0);
  assert(!f.files.has(f.plan.evidence + '/verification-recording-failure.private.json'));
  const verifierHandoff = f.handoff('verify', cli.result);
  f.setConsumer();
  assert.throws(() => consumeVerifiedStaticFinalizer(f.plan, { run: run.receipt, producerHandoff: f.producerHandoff(),
    verification: orphan, verifierHandoff }, f.io));
  assert.equal(f.counters().publicReads, 1);
});
test('SF2 a fallback write that also stores then throws still leaves no completed verifier verdict', async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
  const producer = f.setVerification(run), writer = f.io.write;
  f.io.write = (...args) => {
    const row = writer(...args);
    if (args[1].startsWith('verification-')) throw Error('EVERY_VERIFIER_PUBLICATION_THROWS_AFTER_STORAGE');
    return row;
  };
  const result = await verifyStaticFinalizerResult(f.plan, f.io, run.receipt.sha256, run.receipt.file, producer);
  assert.equal(result.status, 'FAILED'); assert.equal(result.receipt, null);
  for (const name of ['verification-result.private.json', 'verification-recording-failure.private.json']) {
    const durable = JSON.parse(f.files.get(f.plan.evidence + '/' + name));
    assert.equal(durable.status, 'PROVISIONAL_STATIC_FINALIZER_RECEIPT');
    assert.equal(durable.receipt, null);
  }
});
test('actual run verify consume CLI paths require independent closed outcomes and never write acceptance', async () => {
  const f = fixture();
  const produced = await runVerifiedFinalizerCLI(f.phaseArgs('--run'), f.io, controlledRuntime('--run'));
  assert.equal(produced.exitCode, 0); assert.deepEqual(produced.message.receipt, produced.result.receipt);
  f.setVerification(produced.result);
  const verified = await runVerifiedFinalizerCLI(f.verificationArgs(), f.io, controlledRuntime('--verify'));
  assert.equal(verified.exitCode, 0); assert.equal(f.counters().publicReads, 1);
  assert.equal(JSON.parse(f.files.get(verified.message.receipt.file)).status, 'PROVISIONAL_STATIC_FINALIZER_RECEIPT');
  const verifier = f.handoff('verify', verified.result);
  f.setConsumer();
  for (const name of ['write', 'query', 'spawn', 'publicReader']) f.io[name] = () => { throw Error('CONSUMER_BOUNDARY_' + name); };
  const args = f.phaseArgs('--consume', ['--run-receipt', produced.message.receipt.file,
    '--run-sha256', produced.message.receipt.sha256, '--producer-handoff', f.producerHandoff().file,
    '--producer-handoff-sha256', f.producerHandoff().sha256,
    '--verification-receipt', verified.message.receipt.file, '--verification-sha256', verified.message.receipt.sha256,
    '--verifier-handoff', verifier.file, '--verifier-handoff-sha256', verifier.sha256]);
  const consumed = await runVerifiedFinalizerCLI(args, f.io, controlledRuntime('--consume'));
  assert.equal(consumed.exitCode, 0);
  assert.equal(consumed.message.status, 'FINITE_SEGMENT_EVIDENCE_ELIGIBLE_AFTER_CONSUMER_CLOSE');
  assert.equal(consumed.message.durableAcceptanceReceiptPublished, false);
  assert.equal(consumed.message.parentAccepted, false);
  assert.equal(f.counters().publicReads, 1);
});
for (const [name, change] of [
  ['missing original close', row => { row.execution.closeObserved = false; }],
  ['original code failure', row => { row.execution.code = 2; }],
  ['original signal', row => { row.execution.code = null; row.execution.signal = 'SIGTERM'; }],
  ['external recorder failed', row => { row.recordingFailures.push({ code: 'EIO' }); }],
  ['wrong process start', row => { row.execution.image.startTicks = '999'; }],
  ['wrong executable', row => { row.execution.image.exe = '/foreign'; }],
  ['wrong command', row => { row.execution.command.args.push('--skip'); }],
  ['wrong receipt pin', row => { row.receipt.sha256 = '0'.repeat(64); }],
  ['wrong phase', row => { row.phase = 'verify'; }],
  ['missing independent supervisor', row => { row.supervisor = row.execution.image; }],
]) test('actual verifier CLI refuses external handoff: ' + name, async () => {
  const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io), handoff = f.setVerification(run);
  const changed = JSON.parse(f.files.get(handoff.file)); change(changed);
  const updated = f.put(handoff.file, changed);
  const args = f.verificationArgs(), at = args.indexOf('--producer-handoff-sha256');
  args[at + 1] = updated.sha256;
  const cli = await runVerifiedFinalizerCLI(args, f.io, controlledRuntime('--verify'));
  assert.equal(cli.exitCode, 2); assert.equal(cli.result.status, 'FAILED');
  assert.equal(f.counters().publicReads, 0);
});
test('original CLI failure cannot be hidden by a forged success close or a completion marker', async () => {
  const f = fixture(); failAfterWrite(f, 'run');
  const cli = await runVerifiedFinalizerCLI(f.phaseArgs('--run'), f.io, controlledRuntime('--run'));
  const orphan = f.pins.get(f.plan.evidence + '/run-result.private.json'), handoff = f.setVerification(cli.result, orphan);
  const changed = JSON.parse(f.files.get(handoff.file)); changed.execution.code = 0; changed.receipt = orphan;
  const updated = f.put(handoff.file, changed);
  f.put(f.plan.evidence + '/run.complete', '');
  const result = await verifyStaticFinalizerResult(f.plan, f.io, orphan.sha256, orphan.file, updated);
  assert.equal(result.status, 'FAILED'); assert.equal(f.counters().publicReads, 0);
});
test('verifier refuses missing changed or same-file substituted close evidence before public reconstruction', async () => {
  for (const fault of ['missing', 'changed-sha', 'wrong-path', 'stdout-missing', 'stdout-tamper',
    'stdout-read-race', 'live-producer', 'unavailable-producer', 'live-supervisor', 'live-cgroup']) {
    const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
    let handoff = f.setVerification(run);
    const row = JSON.parse(f.files.get(handoff.file));
    if (fault === 'missing') handoff = undefined;
    if (fault === 'changed-sha') handoff = { ...handoff, sha256: '0'.repeat(64) };
    if (fault === 'wrong-path') handoff = { ...handoff, file: f.plan.evidence + '/arbitrary-close.json' };
    if (fault === 'stdout-missing') { f.files.delete(row.streams.stdout.file); f.pins.delete(row.streams.stdout.file); }
    if (fault === 'stdout-tamper') f.put(row.streams.stdout.file, '{"status":"forged"}\n');
    if (fault === 'stdout-read-race') {
      const raw = f.io.raw;
      f.io.raw = (file, maximum) => file === row.streams.stdout.file
        ? Buffer.concat([raw(file, maximum), Buffer.from(' ')]) : raw(file, maximum);
    }
    if (fault === 'live-producer' || fault === 'live-supervisor') {
      const originalImage = f.io.image, live = fault === 'live-producer' ? run.observer : row.supervisor;
      f.io.image = pid => pid === live.pid ? live : originalImage(pid);
    }
    if (fault === 'unavailable-producer') {
      const image = f.io.image;
      f.io.image = pid => pid === run.observer.pid ? { pid, incomplete: { code: 'EACCES' } } : image(pid);
    }
    if (fault === 'live-cgroup') {
      const exists = f.io.exists;
      f.io.exists = file => file === '/sys/fs/cgroup' + run.observer.cgroup || exists(file);
    }
    const result = await verifyStaticFinalizerResult(f.plan, f.io, run.receipt.sha256, run.receipt.file, handoff);
    assert.equal(result.status, 'FAILED', fault); assert.equal(f.counters().publicReads, 0, fault);
  }
});
test('consumer rechecks every originally pinned trace stream resource and certificate artifact', async () => {
  for (const role of ['nativeTracePin', 'guardTracePin', 'stdout', 'stderr', 'samples', 'descriptor', 'resourceReceipt', 'certificate']) {
    const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
    const producer = f.setVerification(run);
    const verified = await verifyStaticFinalizerResult(f.plan, f.io, run.receipt.sha256, run.receipt.file, producer);
    const verifier = f.handoff('verify', verified);
    const file = role === 'certificate' ? verified.publicVerification.final.file : run[role].file;
    f.put(file, '{}\n'); f.setConsumer();
    assert.throws(() => consumeVerifiedStaticFinalizer(f.plan, { run: run.receipt, producerHandoff: producer,
      verification: verified.receipt, verifierHandoff: verifier }, f.io), undefined, role);
    assert.equal(f.counters().publicReads, 1);
  }
});
test('read-only consumer rejects missing failed or signaled verifier completion at the genuine boundary', async () => {
  for (const fault of ['missing', 'failed-close', 'signaled-close', 'wrong-receipt', 'original-cli-failed', 'live-verifier']) {
    const f = fixture(), run = await runVerifiedStaticFinalizer(f.plan, f.io);
    const producer = f.setVerification(run);
    const verified = await verifyStaticFinalizerResult(f.plan, f.io, run.receipt.sha256, run.receipt.file, producer);
    let verifier = f.handoff('verify', verified);
    const row = JSON.parse(f.files.get(verifier.file));
    if (fault === 'missing') verifier = undefined;
    if (fault === 'failed-close') row.execution.code = 2;
    if (fault === 'signaled-close') { row.execution.code = null; row.execution.signal = 'SIGTERM'; }
    if (fault === 'wrong-receipt') row.receipt.sha256 = '0'.repeat(64);
    if (fault === 'original-cli-failed') {
      const message = JSON.parse(f.files.get(row.streams.stdout.file)); message.status = 'FAILED';
      row.streams.stdout = f.put(row.streams.stdout.file, encode(message));
    }
    if (fault !== 'missing') verifier = f.put(verifier.file, row);
    f.setConsumer();
    if (fault === 'live-verifier') {
      const image = f.io.image;
      f.io.image = pid => pid === verified.verifier.pid ? verified.verifier : image(pid);
    }
    assert.throws(() => consumeVerifiedStaticFinalizer(f.plan, { run: run.receipt, producerHandoff: producer,
      verification: verified.receipt, verifierHandoff: verifier }, f.io), undefined, fault);
  }
});
test('old plans and old CLI receipt-only verification cannot be silently adopted', async () => {
  const f = fixture();
  assert.throws(() => parseVerifiedFinalizerArguments(f.phaseArgs('--verify',
    ['--run-receipt', f.plan.evidence + '/run-result.private.json', '--run-sha256', 'a'.repeat(64)])));
  f.plan.schema = 'aibiz-verified-static-finalizer-v1';
  assert.throws(() => admitFinalizerPlan(f.plan, f.io));
  assert.equal(f.counters().spawnCalls, 0);
});
after(() => {
  clearTimeout(watchdog); clearInterval(monitor);
  for (const [key, value] of Object.entries(savedChildren)) assert.equal(childProcess[key], value);
  for (const [key, value] of Object.entries(savedFs)) assert.equal(fs[key], value);
  assert.equal(process.execve, originalExecve); assert.equal(workerThreads.Worker, originalWorker);
  const last = capture(); assert.equal(last.children, ''); assert(last.hwmKiB <= 448 * 1024);
  assert.equal(nativeAttempts, 0);
  Object.assign(childProcess, baselineChildren); process.execve = baselineExecve; workerThreads.Worker = baselineWorker;
  syncBuiltinESMExports();
  const result = { atUtc: new Date().toISOString(), first, last, directory,
    allNativeBoundariesControlled: true, noRealAuditorFinalizerConstructorOrLedgerHash: true,
    hooksRestored: childKeys.every(key => childProcess[key] === baselineChildren[key])
      && process.execve === baselineExecve && workerThreads.Worker === baselineWorker,
    declaredControls: declaredNames.length, declaredNames, nativeAttempts,
    actualOriginalObserverFactoryAndWrapperBodies: true,
    source: readStableFinalizerFile(self, { maximum: 1024 * 1024 }) };
  fs.writeFileSync(path.join(directory, 'result.private.json'), encode(result), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(result));
});
