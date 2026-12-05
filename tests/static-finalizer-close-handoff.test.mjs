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
import * as wrapperAPI from '../run-verified-static-finalizer.mjs';
import * as collector from '../collect-static-finalizer-close-handoff.mjs';
import { createNativeCallObserver } from '../observe-static-finalizer-native-calls.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const self = path.join(workspace, 'scripts/run-verified-static-finalizer.mjs');
const collectorFile = path.join(workspace, 'scripts/collect-static-finalizer-close-handoff.mjs');
const hash = value => createHash('sha256').update(value).digest('hex');
const encode = value => JSON.stringify(value, null, 2) + '\n';
const first = capture();
assert.deepEqual(process.execArgv.slice(0, 2), ['--max-old-space-size=192', '--max-semi-space-size=4']);
assert(process.execArgv.includes('--test-isolation=none'));
const root = process.env.AIBIZ_STATIC_CLOSE_TEST_EVIDENCE;
assert(root && path.dirname(root) === path.join(workspace, '.artifacts'));
const own = fs.mkdtempSync(path.join(root, 'controls-')); fs.chmodSync(own, 0o700);
const names = [], observations = [];
function test(name, ...args) { names.push(name); return nodeTest(name, ...args); }
function capture() {
  const raw = fs.readFileSync('/proc/self/stat', 'utf8');
  return { pid: process.pid, startTicks: raw.slice(raw.lastIndexOf(')') + 2).trim().split(/\s+/)[19],
    exe: fs.readlinkSync('/proc/self/exe'), hwmKiB: Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^VmHWM:\s+(\d+)/m)[1]),
    children: fs.readFileSync(`/proc/self/task/${process.pid}/children`, 'utf8').trim() };
}
const childKeys = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];
const before = Object.fromEntries(childKeys.map(key => [key, childProcess[key]]));
const oldExecve = process.execve, oldWorker = workerThreads.Worker, oldClose = fs.closeSync;
const oldSpawn = childProcess.ChildProcess.prototype.spawn, oldDlopen = process.dlopen, oldKill = process.kill;
const oldWrites = { stdout: process.stdout.write, stderr: process.stderr.write };
let nativeAttempts = 0, resourceFailure = null;
const deny = () => { nativeAttempts++; throw Error('STATIC_CLOSE_TEST_NATIVE_REFUSED'); };
for (const key of childKeys) childProcess[key] = deny;
childProcess.ChildProcess.prototype.spawn = deny; process.dlopen = deny; process.kill = deny;
process.execve = deny; workerThreads.Worker = class { constructor() { deny(); } }; syncBuiltinESMExports();
const streamBytes = { stdout: 0, stderr: 0 };
for (const name of ['stdout', 'stderr']) process[name].write = function(data, encoding, callback) {
  streamBytes[name] += Buffer.byteLength(data, typeof encoding === 'string' ? encoding : undefined);
  if (streamBytes[name] > 2 * 1024 ** 2) { resourceFailure = 'STREAM_BOUND'; process.exit(1); }
  return Reflect.apply(oldWrites[name], this, [data, encoding, callback]);
};
const monitor = setInterval(() => {
  const row = capture();
  if (row.children || row.hwmKiB > 448 * 1024) { resourceFailure = 'HWM_OR_CHILD_BOUND'; process.exit(1); }
}, 20); monitor.unref();
const watchdog = setTimeout(() => { resourceFailure = '60S_BOUND'; process.exit(1); }, 59000); watchdog.unref();
process.once('exit', code => {
  clearInterval(monitor); clearTimeout(watchdog);
  Object.assign(childProcess, before); process.execve = oldExecve; workerThreads.Worker = oldWorker;
  childProcess.ChildProcess.prototype.spawn = oldSpawn; process.dlopen = oldDlopen; process.kill = oldKill;
  fs.closeSync = oldClose; syncBuiltinESMExports();
  for (const name of ['stdout', 'stderr']) process[name].write = oldWrites[name];
  const last = capture();
  if (nativeAttempts || last.children || last.hwmKiB > 448 * 1024) resourceFailure ??= 'EXIT_RESOURCE_BOUND';
  if (resourceFailure && code === 0) process.exitCode = 1;
  fs.writeFileSync(path.join(own, 'exit.private.json'), encode({ atUtc: new Date().toISOString(), first, last,
    exitEventCode: code, effectiveExitCode: process.exitCode ?? code, resourceFailure, nativeAttempts, streamBytes,
    declarations: names.length, hooksRestored: childKeys.every(key => childProcess[key] === before[key])
      && process.execve === oldExecve && workerThreads.Worker === oldWorker && fs.closeSync === oldClose
      && childProcess.ChildProcess.prototype.spawn === oldSpawn && process.dlopen === oldDlopen && process.kill === oldKill }),
  { flag: 'wx', mode: 0o600 });
});

// This frozen fixture supplies complete tiny authority; only its cgroup data prefix is adapted.
const fixtureSource = fs.readFileSync(path.join(workspace, 'scripts/tests/verified-static-finalizer.test.mjs'), 'utf8');
assert.equal(hash(fixtureSource), 'af802b6e8ad0eda9af4001a4badfa90d1a7b691da46e69c4781470840895f9b7');
const begin = fixtureSource.indexOf('const absentState = ');
const end = fixtureSource.indexOf("\ntest('normal fresh wrapper import", begin);
assert(begin > 0 && end > begin);
const originalExcerpt = fixtureSource.slice(begin, end);
const needle = "cgroup: '/user.slice/' + (verification ? plan.verificationUnit : plan.allocationUnit)";
assert.equal(originalExcerpt.split(needle).length, 2);
const excerpt = originalExcerpt.replace(needle,
  "cgroup: (options.groupPrefix ?? '/user.slice/') + (verification ? plan.verificationUnit : plan.allocationUnit)");
const fixture = new Function('scope', 'with(scope){' + excerpt + '\nreturn fixture;}')({
  assert, fs, path, EventEmitter, randomUUID, hash, encode, workspace, self, createNativeCallObserver, ...wrapperAPI,
});
fs.writeFileSync(path.join(own, 'fixture-adaptation.private.json'), encode({
  originalFixtureSha256: hash(fixtureSource), originalExcerptSha256: hash(originalExcerpt),
  adaptedExcerptSha256: hash(excerpt), onlyChange: needle + ' -> options.groupPrefix ?? /user.slice/',
  productionWrapperAndCollectorBodiesUnmodified: true }), { flag: 'wx', mode: 0o600 });

function harness(flags = {}) {
  const fixtureOptions = { groupPrefix: '/user.slice/' }, f = fixture(fixtureOptions);
  f.plan.wrapper.sha256 = 'bfb7307da05f48a3a936c9cfb99db203cbd2b86ae14832670c19b3b9322fc66b';
  f.pins.set(self, { ...f.pins.get(self), sha256: f.plan.wrapper.sha256 });
  f.put(f.plan.evidence + '/plan.private.json', f.plan);
  f.pins.set(collectorFile, { file: collectorFile, bytes: 100, sha256: 'e'.repeat(64) });
  f.pins.set(collector.STATIC_CLOSE_MANAGER.file, collector.STATIC_CLOSE_MANAGER);
  let clock = 1000, serial = 0, rng = 0, current, roleImages = new Map(), phaseState, phaseGroup, stageFaultApplied = false;
  const transports = new Map(), managers = [], actions = [], signals = [], launches = [], queue = new Map(), waiters = new Map();
  const scheduled = [], intervals = [], executions = [], returned = [], sourceBefore = f.io.image, sourceExists = f.io.exists;
  let innerChannelKey;
  const wrapperKernel = f.io.kernel, sourceWrite = f.io.write;
  const actor = (pid, exe, args, group, parentPid, hwmKiB = 1024) => ({
    pid, exe, argv: [exe, ...args], cgroup: group, parentPid, processGroup: pid, startTicks: String(serial * 100 + pid),
    children: [], rssKiB: 1024, hwmKiB,
  });
  const lookup = pid => roleImages.has(pid) ? structuredClone(roleImages.get(pid))
    : [500, 501, 502, 503, 9000, 9002, 9003].includes(pid) ? null : sourceBefore(pid);
  const exists = file => file === phaseGroup && Boolean(phaseState && phaseState.LoadState !== 'not-found') || sourceExists(file);
  f.io.image = lookup; f.io.exists = exists;
  f.io.kernel = row => ({ ...wrapperKernel(row), group: '/sys/fs/cgroup' + row.cgroup });
  const absent = unit => ({ Id: unit, LoadState: 'not-found', ActiveState: 'inactive', MainPID: '0',
    ControlGroup: '', InvocationID: '', Description: '', Result: '' });
  const manager = (r, main) => ({ Id: r.collectorUnit, LoadState: 'loaded', ActiveState: 'active',
    MainPID: String(main.pid), ControlGroup: main.cgroup, InvocationID: 'a'.repeat(32),
    Description: r.collectorDescription, Result: 'success' });
  function kernel(group) {
    const cap = group.endsWith('/' + current.request.collectorUnit)
      ? collector.STATIC_CLOSE_LIMITS.collectorUnitBytes : collector.STATIC_CLOSE_LIMITS.aggregateBytes;
    return { 'memory.max': String(cap), 'memory.swap.max': '0', 'pids.max': '96', 'cpu.max': '200000 100000',
      'memory.current': '4096', 'memory.peak': flags.oom ? String(cap) : '4096', 'memory.swap.current': flags.swap ? '1' : '0',
      'memory.events': flags.oom ? 'max 9\noom 1\noom_kill 1\n' : 'max 3\noom 0\noom_kill 0\n',
      'pids.events': flags.tasks ? 'max 1\n' : 'max 0\n' };
  }
  function deliver(pid, packet) {
    const waiting = waiters.get(pid);
    if (waiting) { waiters.delete(pid); waiting.resolve(packet); }
    else { const rows = queue.get(pid) ?? []; rows.push(packet); queue.set(pid, rows); }
  }
  function receive(pid, ms) {
    const rows = queue.get(pid) ?? [];
    if (rows.length) return Promise.resolve(rows.shift());
    return new Promise((resolve, reject) => {
      const value = { resolve, reject }; waiters.set(pid, value);
      setImmediate(() => {
        if (waiters.get(pid) === value) {
          waiters.delete(pid); clock += ms;
          reject(Error('CONTROLLED_ORIGINAL_CHANNEL_DEADLINE'));
        }
      });
    });
  }
  const runtime = mode => ({ execArgv: ['--max-old-space-size=' + (['--launch', '--inner'].includes(mode) ? 32 : 48),
    '--max-semi-space-size=4'], env: {} });
  function transport(pid, image, run, receiverPid, managerTransport = false) {
    const child = new EventEmitter();
    child.pid = pid; child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.stdin = new EventEmitter();
    child.stdin.write = text => {
      const packet = JSON.parse(text);
      if (flags.badAck && packet.payload?.stage === 'inner-ack') packet.mac = '0'.repeat(64);
      if (flags.badInnerRoot && packet.protocol === 'aibiz-static-close-intro-v1') packet.rootKey = 'f'.repeat(64);
      if (packet.protocol === 'aibiz-static-close-intro-v1') innerChannelKey = packet.key;
      deliver(receiverPid, packet); return true;
    };
    child.closed = false;
    child.finish = (code, signal = null) => {
      if (child.closed) return;
      child.closed = true; roleImages.delete(pid);
      if (managerTransport) {
        roleImages.delete(502);
        phaseState = absent(current.request.unit);
      }
      child.emit('close', code, signal);
    };
    roleImages.set(pid, image); transports.set(pid, child);
    const running = new Promise(resolve => queueMicrotask(async () => {
      try {
        const output = await run();
        returned.push({ pid, output });
        if (output.message && !child.closed) {
          const bytes = Buffer.from(JSON.stringify(output.message) + '\n');
          for (const chunk of (pid === 501 ? flags.frameChunks?.('collector', bytes) : null) ?? [bytes])
            child.stdout.emit('data', chunk);
        }
        child.finish(output.exitCode, null);
      } catch (error) {
        if (!child.closed) child.stderr.emit('data', Buffer.from(error.stack + '\n'));
        child.finish(2, null);
      } finally { resolve(); }
    }));
    executions.push(running);
    return child;
  }
  function ioFor(pid) {
    const local = {
      ...f.io, pid, selfPid: pid, invocation: 'a'.repeat(32), env: {}, now: () => clock, wall: () => 1000,
      random: () => (++rng).toString(16).padStart(64, '0'), assertPrivate: () => {}, createEvidence: () => {},
      image(pidToRead) {
        const row = lookup(pidToRead);
        if (flags.identityDrift && pidToRead === 9000 && row) {
          flags.wrapperImageReads = (flags.wrapperImageReads ?? 0) + 1;
          if (flags.wrapperImageReads >= 2) return { ...row, startTicks: '999999' };
        }
        return row;
      },
      exists, kernel(group) {
        if (flags.innerFinalResource && pid === 502 && launches.some(row => row.parent === 502) && !lookup(9000))
          throw Object.assign(Error('CONTROLLED_INNER_FINAL_RESOURCE'), { staticCloseResourceFailure: true });
        return kernel(group);
      }, processLimits: () => ({ noNewPrivileges: 1, core: 'Max core file size 0 0 bytes\n' }),
      pin(file, options) {
        if (flags.manyStreamFailures && pid === 502 && /producer-cli\.(stdout|stderr)\.private\.log$/.test(file))
          throw Error('CONTROLLED_STREAM_PIN_UNAVAILABLE');
        return f.io.pin(file, options);
      },
      groupPids: group => [...roleImages.values()].filter(row => '/sys/fs/cgroup' + row.cgroup === group).map(row => row.pid),
      receive: ms => receive(pid, ms),
      emit(packet) {
        const target = transports.get(pid === 502 ? 503 : pid);
        assert(target && !target.closed);
        if (flags.badStart && packet.payload.stage === 'inner-start') packet.mac = '0'.repeat(64);
        if (flags.lateStart && packet.payload.stage === 'inner-start') clock += 5001;
        if (packet.payload.stage === 'inner-result') {
          if (flags.innerEmitFailure) throw Object.assign(Error('CONTROLLED_INNER_TRANSPORT_UNAVAILABLE'), { code: 'EPIPE' });
          if (flags.innerPacketFault) {
            const summary = packet.payload.failures;
            switch (flags.innerPacketFault) {
              case 'missing': delete packet.payload.failures; break;
              case 'schema': summary.schema = 'borrowed'; break;
              case 'count': summary.publicationFailures.total++; break;
              case 'entry': summary.publicationFailures.entries[0].code = {}; break;
              case 'extra': summary.accepted = true; break;
              case 'text': summary.publicationFailures.entries[0].message = 'x'.repeat(2048); break;
              case 'summary-bound': summary.unrelated = 'x'.repeat(33000); break;
              case 'channel-bound': summary.unrelated = 'x'.repeat(66000); break;
              case 'truncation': summary.publicationFailures.entries[0].truncations = { message: { sha256: 'not-a-hash', originalBytes: 9999 } }; break;
              case 'truncation-type': summary.publicationFailures.entries[0].truncations = 1; break;
              case 'receipt-mismatch': summary.primaryFailure = { code: 'CONTROLLED_DIAGNOSTIC_MISMATCH', message: null,
                category: null, stream: null, signal: null, observedBytes: null, omittedFieldCount: 0, truncations: {} }; break;
              case 'mac': break;
              default: throw Error('UNKNOWN_CONTROL_FAULT');
            }
            packet = collector.staticCloseSignedPacket(innerChannelKey, packet.payload);
            if (flags.innerPacketFault === 'mac') packet.mac = '0'.repeat(64);
          }
        }
        const bytes = Buffer.from('AIBIZ_STATIC_CLOSE_CHANNEL ' + JSON.stringify(packet) + '\n');
        if (flags.innerTruncatedTransport && packet.payload.stage === 'inner-result') {
          target.stdout.emit('data', bytes.subarray(0, 40)); return;
        }
        const midpoint = Math.floor(bytes.length / 2);
        for (const chunk of flags.frameChunks?.('inner', bytes)
          ?? [bytes.subarray(0, midpoint), bytes.subarray(midpoint)]) target.stdout.emit('data', chunk);
      },
      send: (child, packet) => child.stdin.write(JSON.stringify(packet) + '\n'),
      onSignal: handler => { local.signalHandler = handler; return () => { local.signalHandler = null; }; },
      timer(callback, ms) { const value = { callback, at: clock + ms, active: true }; scheduled.push(value); return value; },
      clearTimer: value => { value.active = false; },
      interval(callback, ms) { const value = { callback, next: clock + ms, ms, active: true }; intervals.push(value); return value; },
      clearInterval: value => { value.active = false; },
      async wait(ms) {
        clock += ms;
        if (flags.timeout && !stageFaultApplied && roleImages.has(502)) { stageFaultApplied = true; clock += 75000; }
        for (const item of scheduled) if (item.active && clock >= item.at) { item.active = false; item.callback(); }
        for (const item of intervals) if (item.active && clock >= item.next) { item.next = clock + item.ms; item.callback(); }
        await new Promise(resolve => setImmediate(resolve));
      },
      diskBytes: () => flags.disk || flags.postPublicationDisk
        && f.files.has(current.request.evidence + '/root-result.private.json')
        ? collector.STATIC_CLOSE_LIMITS.evidenceBytes + 1 : 4096,
      write(...args) {
        const name = args[1];
        if (flags.fallbackUnavailable && /recording-failure/.test(name)) throw Error('CONTROLLED_FALLBACK_UNAVAILABLE');
        if (flags.preWrite === name) throw Object.assign(Error(flags.innerErrorText ?? (flags.longInnerError
          ? 'CONTROLLED_PRE_WRITE:' + '"\n\u{1f600}'.repeat(1500) : 'CONTROLLED_PRE_WRITE')), { code: 'EIO',
          ...(flags.longInnerError ? { managerObservation: { raw: 'omitted'.repeat(1000) } } : {}) });
        const pin = sourceWrite(...args);
        if (flags.fakeHandoffPin && name === 'producer-close.private.json') return { ...pin, sha256: '0'.repeat(64) };
        if (flags.reappearAfterHandoff && name === 'producer-close.private.json') phaseState = {
          ...manager(current.request, { pid: 9900, cgroup: current.phaseCgroup }), Id: current.request.unit,
          Description: current.request.description, InvocationID: 'f'.repeat(32) };
        if (flags.postWrite === name) throw Object.assign(Error('CONTROLLED_POST_WRITE'), { code: 'EIO' });
        return pin;
      },
      openLog(file) {
        if (flags.captureFailure && file.includes(flags.captureFailure)) throw Error('CONTROLLED_CAPTURE_OPEN');
        const handle = f.io.openLog(file);
        return { write(bytes) {
          if (flags.stdoutWriteFailure && file.endsWith('producer-cli.stdout.private.log')) throw Error('CONTROLLED_STDOUT_WRITE');
          if (flags.rawStorageDrift && file.endsWith('producer-cli.stdout.private.log')) {
            const changed = Buffer.from(bytes);
            if (changed.at(-1) === 10) changed[changed.length - 1] = 32;
            return handle.write(changed);
          }
          return handle.write(bytes);
        }, close() {
          handle.close();
          if (flags.manyStreamFailures && file.includes('producer-cli.')) throw Error('CONTROLLED_STREAM_CLOSE');
        } };
      },
      query(unit) {
        managers.push(unit);
        let state = unit === current.request.collectorUnit ? manager(current.request, roleImages.get(500))
          : structuredClone(phaseState ?? absent(unit));
        if (flags.foreignUnit && unit === current.request.unit) state = {
          ...absent(unit), LoadState: 'loaded', ActiveState: 'active', MainPID: '9900',
          ControlGroup: '/user.slice/foreign.service', Description: 'foreign', InvocationID: 'f'.repeat(32) };
        const raw = { status: 0, signal: null, error: null, stdout: Object.entries(state).map(([k, v]) => k + '=' + v).join('\n') + '\n',
          stderr: '', pid: 12000 + managers.length };
        return { unit, state: collector.parseStaticCloseUnit(raw, unit), raw };
      },
      action(unit, action) {
        actions.push({ unit, action });
        assert.equal(unit, current.request.unit);
        const waiting = waiters.get(502);
        if (waiting) { waiters.delete(502); waiting.reject(Error('CONTROLLED_OWN_UNIT_TERMINATED')); }
        transports.get(503)?.finish(1, 'SIGTERM');
        phaseState = absent(unit); roleImages.delete(502);
        return { unit, action, status: 0, signal: null, error: null };
      },
      signal(target, signal) {
        signals.push({ pid: target, signal });
        if (target === 9000 || target === 9002 || target === 9003) {
          transports.get(target)?.finish(null, signal);
        } else transports.get(target)?.finish(null, signal);
      },
      spawn(command, args) {
        launches.push({ parent: pid, command, args });
        if (pid === 500) {
          sameCommand(command, args, current.request.node.file, 48, '--collect');
          const image = actor(501, command, args, current.rootGroup, 500);
          const child = transport(501, image, () => collector.runStaticCloseCollectorCLI(args.slice(3),
            ioFor(501), runtime('--collect')), 501);
          if (flags.earlyCollector) roleImages.delete(501);
          return child;
        }
        if (pid === 501) {
          assert.equal(command, collector.STATIC_CLOSE_MANAGER.file);
          const seconds = Number(args.find(arg => arg.startsWith('--property=RuntimeMaxSec=')).split('=')[2]);
          assert(seconds > 0 && seconds <= 75);
          const image = actor(503, command, args, current.rootGroup, 501);
          if (flags.failedLaunchForeign) return transport(503, image, async () => {
            phaseState = { ...manager(current.request, { pid: 9900, cgroup: current.phaseCgroup }),
              Id: current.request.unit, Description: current.request.description };
            return { exitCode: 1, message: null };
          }, 502);
          const innerArgv = ['--max-old-space-size=32', '--max-semi-space-size=4', collectorFile,
            '--inner', '--request', current.requestPin.file, '--request-sha256', current.requestPin.sha256];
          roleImages.set(502, actor(502, current.request.node.file, innerArgv, current.phaseCgroup, 1));
          phaseState = { ...manager(current.request, roleImages.get(502)), Id: current.request.unit,
            Description: current.request.description };
          const child = transport(503, image, () => collector.runStaticCloseCollectorCLI(innerArgv.slice(3),
            ioFor(502), runtime('--inner')), 502, true);
          if (flags.earlyWaiter) roleImages.delete(503);
          return child;
        }
        assert.equal(pid, 502); assert.equal(command, current.request.command.executable);
        assert.deepEqual(args, current.request.command.args);
        const wrapperPid = current.request.phase === 'run' ? 9000 : current.request.phase === 'verify' ? 9002 : 9003;
        const image = actor(wrapperPid, command, args, current.phaseCgroup, 502);
        const child = transport(wrapperPid, image, async () => {
          f.io.selfPid = wrapperPid;
          const result = await wrapperAPI.runVerifiedFinalizerCLI(args.slice(3), f.io, {
            execArgv: args.slice(0, 2), env: {} });
          if (flags.wrapperCode !== undefined) result.exitCode = flags.wrapperCode;
          if (flags.wrapperSignal) {
            child.stdout.emit('data', Buffer.from(JSON.stringify(result.message) + '\n'));
            child.finish(null, flags.wrapperSignal); return { exitCode: 2, message: null };
          }
          return result;
        }, wrapperPid);
        if (flags.earlyWrapper) roleImages.delete(wrapperPid);
        return child;
      },
    };
    return local;
  }
  function sameCommand(command, args, expected, heap, mode) {
    assert.equal(command, expected);
    assert.deepEqual(args.slice(0, 3), ['--max-old-space-size=' + heap, '--max-semi-space-size=4', collectorFile]);
    assert.equal(args[3], mode);
  }
  async function phase(phase, references = {}) {
    serial++; stageFaultApplied = false;
    const evidence = path.join(workspace, '.artifacts/static-close-collector-20261206-fixture-' + randomUUID());
    const planPin = f.put(f.plan.evidence + '/plan.private.json', f.plan);
    const io = ioFor(500), token = serial.toString(16).padStart(32, '0');
    const request = collector.buildStaticCloseRequest({ phase, plan: planPin, evidence, references, token }, io);
    if (flags.mutateRequest === 'command') request.command.args.push('--skip-reader');
    if (flags.mutateRequest === 'phase') request.phase = 'verify';
    if (flags.mutateRequest === 'source') request.wrapper.sha256 = '0'.repeat(64);
    if (flags.mutateRequest === 'references') request.references.run = { file: '/foreign/run.json', bytes: 1, sha256: '0'.repeat(64) };
    const requestPin = f.put(evidence + '/request.private.json', request);
    const grant = { schema: 'aibiz-static-close-root-grant-v1', authorized: true, scope: 'ONE_EXACT_STATIC_CLOSE_PHASE',
      requestSha256: requestPin.sha256, collectorSha256: request.collector.sha256, phase,
      collectorUnit: request.collectorUnit, slice: request.slice, unit: request.unit,
      launchKeySha256: hash('2'.repeat(64)), expiresAtUtc: new Date(61000).toISOString() };
    if (flags.grantFalse) grant.authorized = false;
    if (flags.grantExpired) grant.expiresAtUtc = new Date(500).toISOString();
    const grantPin = f.put(evidence + '/grant.private.json', grant);
    const rootGroup = '/user.slice/' + request.slice + '/' + request.collectorUnit;
    const phaseCgroup = '/user.slice/' + request.slice + '/' + request.unit;
    current = { request, requestPin, grantPin, rootGroup, phaseCgroup };
    phaseGroup = '/sys/fs/cgroup' + phaseCgroup; fixtureOptions.groupPrefix = '/user.slice/' + request.slice + '/';
    phaseState = absent(request.unit);
    const args = ['--launch', '--request', requestPin.file, '--request-sha256', requestPin.sha256,
      '--grant', grantPin.file, '--grant-sha256', grantPin.sha256];
    roleImages.set(500, actor(500, request.node.file, ['--max-old-space-size=32', '--max-semi-space-size=4',
      collectorFile, ...args], rootGroup, 1));
    deliver(500, { protocol: 'aibiz-static-close-root-key-v1', key: '2'.repeat(64) });
    const value = await collector.runStaticCloseCollectorCLI(args, ioFor(500), runtime('--launch'));
    await Promise.allSettled([...executions]);
    observations.push({ fixtureOnly: true, phase, exitCode: value.exitCode, status: value.result.status,
      handoff: value.result.handoff, originalCollectorOutcome: value.result.collectorOutcome,
      primaryFailure: value.result.primaryFailure, resourceFailure: value.result.resourceFailure,
      streamFailures: value.result.streamFailures, publicationFailures: value.result.publicationFailures,
      cleanupFailure: value.result.cleanupFailure, originalWrapperOutcome: value.message.originalWrapperOutcome,
      collectorFailures: value.message.collectorFailures, innerFailureSummary: value.message.innerFailureSummary,
      innerLocalPublicationFailures: returned.findLast(row => row.pid === 503)?.output.result?.publicationFailures ?? null });
    roleImages.delete(500);
    return { ...value, request, requestPin, grantPin };
  }
  return { f, phase, ioFor, actions, signals, managers, roleImages, launches, returned, get current() { return current; } };
}

test('ordinary fresh collector import is inert with native and mutation tripwires', async () => {
  const write = fs.writeFileSync, mkdir = fs.mkdirSync;
  let mutations = 0;
  try {
    fs.writeFileSync = () => { mutations++; throw Error('NO_IMPORT_WRITE'); };
    fs.mkdirSync = () => { mutations++; throw Error('NO_IMPORT_MKDIR'); };
    syncBuiltinESMExports();
    await import(pathToFileURL(collectorFile).href + '?inert=' + randomUUID());
  } finally { fs.writeFileSync = write; fs.mkdirSync = mkdir; syncBuiltinESMExports(); }
  assert.equal(mutations, 0); assert.equal(nativeAttempts, 0);
});
test('actual complete run verifier consumer collection uses accepted v2 bodies and exact handoffs', async () => {
  const h = harness();
  const run = await h.phase('run');
  assert.equal(run.exitCode, 0, JSON.stringify(run.result));
  assert(run.result.handoff);
  const runPin = h.f.pins.get(h.f.plan.evidence + '/run-result.private.json');
  const verify = await h.phase('verify', { run: runPin, producerHandoff: run.result.handoff });
  assert.equal(verify.exitCode, 0, JSON.stringify(verify.result));
  assert(verify.result.handoff);
  const verification = h.f.pins.get(h.f.plan.evidence + '/verification-result.private.json');
  const consume = await h.phase('consume', { run: runPin, producerHandoff: run.result.handoff,
    verification, verifierHandoff: verify.result.handoff });
  assert.equal(consume.exitCode, 0, JSON.stringify(consume.result));
  assert.equal(consume.result.handoff, null);
  assert.equal(consume.result.consumerEvidence.durableAcceptanceFileCreated, false);
  assert.equal(h.f.counters().publicReads, 1);
  assert.equal(h.actions.length, 0);
  assert(run.result.managerQueries.length > 0);
  assert(run.result.originalCollectorMessage.managerQueries.length > 0);
  assert(run.result.originalCollectorMessage.innerManagerQueries.length > 0);
  for (const row of [...run.result.managerQueries, ...run.result.originalCollectorMessage.managerQueries,
    ...run.result.originalCollectorMessage.innerManagerQueries]) {
    assert.equal(row.startTicksObserved, false); assert.equal(row.executableObservedWhileAlive, false);
    assert(row.outcome.raw.pid > 0);
  }
  assert([...h.f.files.values()].every(raw => !raw.includes(Buffer.from('2'.repeat(64)))),
    'root channel secret must not appear in retained files');
});
for (const timing of ['preWrite', 'postWrite'])
  test('SC1 actual inner collector root CLI retains ' + timing + ' inner publication EIO without acknowledgment', async () => {
    const h = harness({ [timing]: 'inner-result.private.json', fallbackUnavailable: true }), value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null); assert.equal(value.result.consumerEvidence, null);
    assert.equal(value.message.originalWrapperOutcome.code, 0);
    assert.equal(value.message.originalWrapperOutcome.signal, null);
    assert.equal(value.message.originalWrapperOutcome.launchError, null);
    const summary = value.message.innerFailureSummary;
    assert.equal(summary.publicationFailures.total, 1);
    assert.equal(summary.publicationFailures.entries[0].code, 'EIO');
    assert.equal(summary.publicationFailures.entries[0].message, timing === 'preWrite' ? 'CONTROLLED_PRE_WRITE' : 'CONTROLLED_POST_WRITE');
    assert.deepEqual(value.result.originalCollectorMessage.innerFailureSummary, summary);
    const observation = JSON.parse(h.f.files.get(value.request.evidence + '/collector-result.private.json'));
    assert.deepEqual(observation.innerFailureSummary, summary);
    assert.match(observation.ownershipFailure.message, /ACKNOWLEDGED_ORIGINAL_INNER_RESULT_REQUIRED/);
    assert.equal(observation.innerPin, undefined);
    const orphan = h.f.files.get(value.request.evidence + '/inner-result.private.json');
    assert.equal(Boolean(orphan), timing === 'postWrite');
    if (orphan) {
      const original = JSON.parse(orphan);
      assert.deepEqual(original.publicationFailures, []);
      assert.equal(original.intendedStatus, 'ORIGINAL_WRAPPER_CLOSE_CAPTURED');
    }
    assert(JSON.stringify(value.message).includes('EIO'));
  });
for (const recorder of ['collector-result.private.json', 'root-result.private.json'])
  test('SC1 retains inner cause alongside post-write ' + recorder + ' and unavailable fallback', async () => {
    const h = harness({ preWrite: 'inner-result.private.json', postWrite: recorder, fallbackUnavailable: true });
    const value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
    assert.equal(value.message.innerFailureSummary.publicationFailures.entries[0].message, 'CONTROLLED_PRE_WRITE');
    const failures = recorder.startsWith('collector') ? value.message.collectorFailures.publicationFailures
      : value.message.publicationFailures;
    assert(failures.some(row => row.code === 'EIO' && row.message === 'CONTROLLED_POST_WRITE'));
    assert(failures.some(row => row.message === 'CONTROLLED_FALLBACK_UNAVAILABLE'));
  });
for (const [name, flags, field] of [
  ['primary original wrapper failure', { wrapperCode: 7 }, 'primaryFailure'],
  ['stream storage failure', { stdoutWriteFailure: true }, 'streamFailures'],
  ['resource and final cleanup failure', { innerFinalResource: true }, 'resourceFailure'],
]) test('SC1 authenticated summary retains ' + name + ' when receipt storage also fails', async () => {
  const h = harness({ ...flags, preWrite: 'inner-result.private.json' }), value = await h.phase('run');
  assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
  const summary = value.message.innerFailureSummary;
  assert(summary[field]);
  if (field === 'streamFailures') assert(summary[field].total > 0);
  if (field === 'resourceFailure') {
    assert.match(summary.resourceFailure.message, /CONTROLLED_INNER_FINAL_RESOURCE/);
    assert.equal(summary.resourceFailure.category, 'resource');
    assert.match(summary.cleanupFailure.message, /CONTROLLED_INNER_FINAL_RESOURCE/);
  }
  assert.equal(summary.publicationFailures.entries[0].code, 'EIO');
});
test('SC1 long error projection marks exact captured message truncation and omitted detail fields', async () => {
  const h = harness({ preWrite: 'inner-result.private.json', longInnerError: true }), value = await h.phase('run');
  const row = value.message.innerFailureSummary.publicationFailures.entries[0];
  const capturedMessage = ('CONTROLLED_PRE_WRITE:' + '"\n\u{1f600}'.repeat(1500)).slice(0, 4096);
  assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
  assert.match(row.message, /^CONTROLLED_PRE_WRITE:/);
  assert(Buffer.byteLength(JSON.stringify(row.message)) <= 1024);
  assert.deepEqual(row.truncations.message, { originalBytes: Buffer.byteLength(capturedMessage), sha256: hash(capturedMessage) });
  assert.equal(row.omittedFieldCount, 1);
  assert(Buffer.byteLength(JSON.stringify(value.message.innerFailureSummary)) <= 32768);
});
test('SC1 bounded error arrays retain first causes and report omitted original entry counts', async () => {
  const h = harness({ preWrite: 'inner-result.private.json', stdoutWriteFailure: true, manyStreamFailures: true });
  const value = await h.phase('run'), rows = value.message.innerFailureSummary.streamFailures;
  assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
  assert.equal(rows.total, 5); assert.equal(rows.entries.length, 4); assert.equal(rows.omitted, 1);
  assert.equal(rows.entries[0].message, 'CONTROLLED_STDOUT_WRITE');
  assert.equal(value.message.innerFailureSummary.publicationFailures.entries[0].code, 'EIO');
});
for (const fault of ['missing', 'schema', 'count', 'entry', 'extra', 'text', 'summary-bound', 'channel-bound', 'truncation', 'truncation-type', 'mac'])
  test('SC1 actual receiver refuses authenticated malformed or unauthenticated failure packet: ' + fault, async () => {
    const h = harness({ preWrite: 'inner-result.private.json', innerPacketFault: fault }), value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
    assert.equal(value.message.innerFailureSummary, null);
    assert(value.message.collectorFailures.ownershipFailure);
    const raw = h.f.files.get(value.request.evidence + '/manager.stdout.private.log');
    assert(raw.includes(Buffer.from('inner-result')), 'actual malformed bytes remain in manager capture');
    assert(raw.length <= collector.STATIC_CLOSE_LIMITS.streamBytes);
  });
test('SC1 valid authenticated diagnostic cannot disagree with an acknowledged original inner receipt', async () => {
  const h = harness({ innerPacketFault: 'receipt-mismatch' }), value = await h.phase('run');
  assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
  assert.equal(value.message.innerFailureSummary.primaryFailure.code, 'CONTROLLED_DIAGNOSTIC_MISMATCH');
  assert.equal(value.message.originalWrapperOutcome.code, 0);
  assert(value.message.collectorFailures.primaryFailure);
});
for (const transport of ['innerEmitFailure', 'innerTruncatedTransport'])
  test('SC1 unavailable or truncated failure transport refuses without claiming uncaptured cause: ' + transport, async () => {
    const h = harness({ preWrite: 'inner-result.private.json', [transport]: true }), value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
    assert.equal(value.message.innerFailureSummary, null);
    assert(value.message.collectorFailures.primaryFailure);
    const inner = h.returned.find(row => row.pid === 503).output.result;
    assert.equal(inner.publicationFailures[0].code, 'EIO');
    if (transport === 'innerEmitFailure') {
      assert.equal(inner.publicationFailures[1].code, 'EPIPE');
      assert.equal(inner.status, 'FAILED');
    }
    assert.equal(h.f.files.has(value.request.evidence + '/inner-result.private.json'), false);
  });
for (const [name, flags] of [
  ['original nonzero wrapper', { wrapperCode: 7 }],
  ['original signaled wrapper', { wrapperSignal: 'SIGTERM' }],
  ['early wrapper image unavailable', { earlyWrapper: true }],
  ['early collector image unavailable', { earlyCollector: true }],
  ['early manager waiter image unavailable', { earlyWaiter: true }],
  ['wrapper live identity drifts', { identityDrift: true }],
  ['stdout capture open failure', { captureFailure: 'producer-cli.stdout' }],
  ['stdout capture write failure', { stdoutWriteFailure: true }],
  ['raw capture drift preserving JSON and length', { rawStorageDrift: true }],
  ['post-write handoff with unavailable fallback', { postWrite: 'producer-close.private.json', fallbackUnavailable: true }],
  ['post-write collector receipt', { postWrite: 'collector-result.private.json', fallbackUnavailable: true }],
  ['post-write root receipt', { postWrite: 'root-result.private.json', fallbackUnavailable: true }],
  ['foreign phase unit', { foreignUnit: true }],
  ['failed launch followed by matching foreign unit', { failedLaunchForeign: true }],
  ['unit reappears after handoff storage', { reappearAfterHandoff: true }],
  ['wrong authenticated start', { badStart: true }],
  ['wrong original ACK', { badAck: true }],
  ['wrong inner root authority', { badInnerRoot: true }],
  ['forged handoff writer return', { fakeHandoffPin: true, fallbackUnavailable: true }],
  ['late authenticated original start', { lateStart: true }],
  ['resource OOM event', { oom: true }],
  ['resource swap', { swap: true }],
  ['resource task event', { tasks: true }],
  ['retained disk bound', { disk: true }],
  ['post-publication retained disk bound', { postPublicationDisk: true }],
  ['monotonic whole/work deadline', { timeout: true }],
]) test('actual collector fails closed: ' + name, async () => {
  const h = harness(flags), value = await h.phase('run');
  assert.equal(value.exitCode, 2, name);
  assert.equal(value.result.handoff, null, name);
  assert.equal(value.result.consumerEvidence, null, name);
  if (flags.foreignUnit || flags.badStart || flags.failedLaunchForeign)
    assert.equal(h.actions.length, 0, 'foreign/unproven unit must not be mutated');
  if (flags.lateStart) {
    const observed = JSON.parse(h.f.files.get(value.request.evidence + '/collector-result.private.json'));
    assert.equal(observed.originalLaunch.invocation, 'a'.repeat(32));
    assert.equal(observed.cleanup.originalInvocation, observed.originalLaunch.invocation);
    assert.equal(observed.cleanup.exactUnitAbsent, true);
    assert.equal(h.launches.filter(row => row.parent === 502).length, 0, 'late work must never start a wrapper');
  }
  if (flags.wrapperCode !== undefined) assert.equal(value.message.originalWrapperOutcome?.code, flags.wrapperCode);
  if (flags.wrapperSignal) assert.equal(value.message.originalWrapperOutcome?.signal, flags.wrapperSignal);
  if (flags.badInnerRoot) assert.equal(h.launches.filter(row => row.parent === 502).length, 0);
  if (flags.oom || flags.swap || flags.tasks) assert(value.result.resourceFailure, 'kernel failure retains its resource category');
});
test('ownership proof permits exact own cleanup but cannot be reconstructed from saved JSON', () => {
  const node = wrapperAPI.FINALIZER_TOOL_PINS.node.file, manager = collector.STATIC_CLOSE_MANAGER.file;
  const requestPin = { file: '/owned/request.private.json', sha256: '3'.repeat(64) };
  const request = { unit: 'owned.service', slice: 'owned.slice', description: 'owned-description',
    node: { file: node }, manager: { file: manager } };
  const main = { pid: 12, startTicks: '100', exe: node, cgroup: '/user.slice/owned.slice/owned.service',
    argv: [node, '--max-old-space-size=32', '--max-semi-space-size=4', collectorFile,
      '--inner', '--request', requestPin.file, '--request-sha256', requestPin.sha256] };
  const waiter = { pid: 11, startTicks: '99', exe: manager, argv: [manager, '--user'], cgroup: '/user.slice/owned.slice/client.service' };
  const state = { Id: request.unit, LoadState: 'loaded', ActiveState: 'active', MainPID: '12',
    ControlGroup: main.cgroup, InvocationID: 'a'.repeat(32), Description: request.description, Result: 'success' };
  const io = { now: () => 1000, image: pid => pid === 12 ? main : waiter, query: () => ({ state }) };
  const channel = { key: '4'.repeat(64), deadline: 10000, ackDeadline: 2000, closed: false, error: null, waiter, ticket: null };
  const packet = collector.staticCloseSignedPacket(channel.key, { contract: 'aibiz-static-close-channel-v1',
    stage: 'inner-start', requestSha256: requestPin.sha256, keyId: hash(channel.key),
    identity: main, invocation: state.InvocationID, deadline: channel.deadline });
  const ticket = collector.authorizeStaticCloseStart(request, requestPin, channel, packet, state, main, io);
  assert.equal(collector.staticCloseCleanupDecision(request, ticket, state, main).action, 'stop');
  assert.equal(collector.staticCloseCleanupDecision(request, JSON.parse(JSON.stringify(ticket)), state, main).action, 'withhold');
  assert.equal(collector.staticCloseCleanupDecision(request, ticket, { ...state, InvocationID: 'b'.repeat(32) }, main).action, 'withhold');
  assert.equal(collector.staticCloseCleanupDecision(request, ticket, state, { ...main, startTicks: '101' }).action, 'withhold');
  assert.equal(collector.staticCloseCleanupDecision(request, ticket,
    { ...state, MainPID: '0', ControlGroup: '', ActiveState: 'failed' }, null).action, 'reset-failed');
});
test('complete wrong-role receipt and handoff references are refused even when their bytes are valid', async () => {
  const h = harness(), run = await h.phase('run');
  const row = h.f.pins.get(h.f.plan.evidence + '/run-result.private.json');
  const wrong = h.f.put(h.f.plan.evidence + '/verification-result.private.json', h.f.files.get(row.file));
  const planPin = h.f.pins.get(h.f.plan.evidence + '/plan.private.json');
  assert.throws(() => collector.staticClosePhaseArguments('verify', h.f.plan, planPin,
    { run: wrong, producerHandoff: run.result.handoff }), /EXACT_PHASE_REFERENCE_ROLE_REQUIRED/);
  const wrongHandoff = h.f.put(h.f.plan.evidence + '/borrowed-close.private.json', h.f.files.get(run.result.handoff.file));
  assert.throws(() => collector.staticClosePhaseArguments('verify', h.f.plan, planPin,
    { run: row, producerHandoff: wrongHandoff }), /EXACT_PHASE_REFERENCE_ROLE_REQUIRED/);
});
test('fresh collector evidence creation refuses adoption of an existing owned directory', () => {
  const mkdir = fs.mkdirSync;
  try {
    // Map only the exclusive mkdir boundary to this task's real existing private fixture.
    fs.mkdirSync = (file, options) => {
      assert.match(file, /^\/proc\/self\/fd\/\d+\/static-close-collector-20261206-fixture-owned$/);
      return mkdir(root, options);
    };
    assert.throws(() => collector.createStaticCloseIO().createEvidence(
      path.join(workspace, '.artifacts/static-close-collector-20261206-fixture-owned')), { code: 'EEXIST' });
  } finally { fs.mkdirSync = mkdir; }
});
for (const fault of ['command', 'phase', 'source', 'references'])
  test('actual root admission refuses changed ' + fault, async () => {
    const h = harness({ mutateRequest: fault }), value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.collectorOutcome.pid, null);
    assert.equal(value.result.handoff, null); assert.equal(h.actions.length, 0);
  });
test('actual false or expired root grant cannot launch a collector or phase', async () => {
  for (const flags of [{ grantFalse: true }, { grantExpired: true }]) {
    const h = harness(flags), value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.collectorOutcome.pid, null);
    assert.equal(h.actions.length, 0);
  }
});
test('manager parser preserves native errors raw outcomes and partial-output bounds', () => {
  for (const status of [3, null]) {
    const original = { status, signal: status === null ? 'SIGTERM' : null, pid: 1122,
      error: status === null ? { code: 'ETIMEDOUT' } : null,
      stdout: 'original stdout\n', stderr: 'original stderr\n' };
    assert.throws(() => collector.parseStaticCloseUnit(original, 'owned.service'), error => {
      assert.equal(error.managerObservation.result.status, status);
      assert.equal(error.managerObservation.result.stdout, original.stdout);
      assert.equal(error.managerObservation.result.stderr, original.stderr);
      assert.equal(error.managerObservation.result.rawTruncated, false);
      return true;
    });
  }
});
test('own exit guard refuses unavailable or over-budget images without relabeling an original failure', () => {
  const good = { hwmKiB: 1024, children: [] };
  for (const role of ['--launch', '--collect', '--inner']) {
    assert.equal(collector.staticCloseExitDecision(role, good, 0).effectiveCode, 0);
    assert.equal(collector.staticCloseExitDecision(role, null, 0).effectiveCode, 2);
    assert.equal(collector.staticCloseExitDecision(role, { ...good, hwmKiB: 9999999 }, 0).effectiveCode, 2);
    assert.equal(collector.staticCloseExitDecision(role, null, 7).effectiveCode, 7);
  }
});
test('actual private writer post-write close error retains original bytes and throws', () => {
  const io = collector.createStaticCloseIO();
  try {
    fs.closeSync = fd => { oldClose(fd); throw Object.assign(Error('POST_WRITE_CLOSE'), { code: 'EIO' }); };
    assert.throws(() => io.write(own, 'post-write.private.json', { status: 'PROVISIONAL_ONLY' }), { code: 'EIO' });
  } finally { fs.closeSync = oldClose; }
  assert.equal(JSON.parse(fs.readFileSync(path.join(own, 'post-write.private.json'))).status, 'PROVISIONAL_ONLY');
});
test('collector parser and phase command refuse arbitrary role references targets and cap flags', () => {
  const h = harness();
  const planPin = h.f.pins.get(h.f.plan.evidence + '/plan.private.json');
  for (const phase of ['exec', 'constructor', 'read']) assert.throws(() =>
    collector.staticClosePhaseArguments(phase, h.f.plan, planPin, {}));
  assert.throws(() => collector.staticClosePhaseArguments('verify', h.f.plan, planPin, {}));
  assert.throws(() => collector.parseStaticCloseCollectorArguments(['--launch', '--request', '/a',
    '--request-sha256', 'a'.repeat(64), '--grant', '/g', '--grant-sha256', 'b'.repeat(64), '--timeout', '99999']));
});
const unicodeToken = '\u00e9\u4e2d\u{1f600}e\u0301\u{20000}';
const unicodeBytes = Buffer.from(unicodeToken);
const unicodeError = 'CONTROLLED_PRE_WRITE:' + unicodeToken + '"\\\n' + 'x'.repeat(6000);
const unicodeCuts = [...unicodeBytes.keys()].filter(at => (unicodeBytes[at] & 0xc0) === 0x80);
const framingObservations = [];
function diagnosticFrames(channel, transform, observations) {
  return (stage, bytes) => {
    if (stage !== channel || stage === 'inner' && !bytes.includes(Buffer.from('"stage":"inner-result"'))) return;
    const at = bytes.indexOf(unicodeBytes);
    assert(at >= 0, 'CONTROL_DIAGNOSTIC_UNICODE_REQUIRED');
    const chunks = transform(bytes, at);
    observations.push({ originalSha256: hash(bytes), receivedSha256: hash(Buffer.concat(chunks)),
      originalBytes: bytes.length, receivedBytes: chunks.reduce((sum, chunk) => sum + chunk.length, 0) });
    return chunks;
  };
}
function assertLosslessDiagnostic(h, value) {
  assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
  assert.equal(value.result.consumerEvidence, null); assert.equal(value.message.originalWrapperOutcome.code, 0);
  const inner = h.returned.find(row => row.pid === 503).output.result;
  const manager = h.f.files.get(value.request.evidence + '/manager.stdout.private.log');
  const packet = manager.toString('utf8').trim().split('\n').map(line =>
    JSON.parse(line.slice('AIBIZ_STATIC_CLOSE_CHANNEL '.length))).find(row => row.payload.stage === 'inner-result');
  assert.deepEqual(value.message.innerFailureSummary, inner.failureSummary);
  assert.deepEqual(value.message.innerFailureSummary, packet.payload.failures);
  assert.deepEqual(value.result.originalCollectorMessage.innerFailureSummary, packet.payload.failures);
  const collectorRaw = h.f.files.get(value.request.evidence + '/collector-process.stdout.private.log');
  const collectorMessage = JSON.parse(collectorRaw.toString('utf8').trim().split('\n').at(-1));
  assert.deepEqual(collectorMessage.innerFailureSummary, packet.payload.failures);
  const row = value.message.innerFailureSummary.publicationFailures.entries[0];
  assert.equal(row.code, 'EIO'); assert(row.message.includes(unicodeToken)); assert(!row.message.includes('\ufffd'));
  assert.deepEqual(row.truncations.message, {
    originalBytes: Buffer.byteLength(unicodeError.slice(0, 4096)), sha256: hash(unicodeError.slice(0, 4096)),
  });
  assert.equal(hash(collectorRaw), value.result.capture.expectations.stdout.prefixSha256);
}
for (const channel of ['inner', 'collector']) {
  for (const cut of unicodeCuts) test('SC1-R1 lossless ' + channel + ' diagnostic UTF8 continuation boundary ' + cut, async () => {
    const splits = [];
    const h = harness({ preWrite: 'inner-result.private.json', longInnerError: true, innerErrorText: unicodeError,
      frameChunks: diagnosticFrames(channel, (bytes, at) => [bytes.subarray(0, at + cut), bytes.subarray(at + cut)], splits) });
    const value = await h.phase('run');
    assertLosslessDiagnostic(h, value);
    assert.equal(splits.length, 1); assert.equal(splits[0].originalSha256, splits[0].receivedSha256);
    framingObservations.push({ channel, cut, splits, lossless: true });
  });
  test('SC1-R1 lossless ' + channel + ' complete diagnostic delivered one byte per chunk', async () => {
    const splits = [];
    const h = harness({ preWrite: 'inner-result.private.json', longInnerError: true, innerErrorText: unicodeError,
      frameChunks: diagnosticFrames(channel, bytes => [...bytes].map(byte => Buffer.from([byte])), splits) });
    const value = await h.phase('run');
    assertLosslessDiagnostic(h, value);
    assert.equal(splits.length, 1); assert.equal(splits[0].originalSha256, splits[0].receivedSha256);
    framingObservations.push({ channel, schedule: 'one-byte-chunks', splits, lossless: true });
  });
}
const invalidUTF8 = [
  ['invalid-lead', [0xff]], ['lone-continuation', [0x80]], ['overlong', [0xc0, 0xaf]],
  ['surrogate', [0xed, 0xa0, 0x80]], ['out-of-range', [0xf4, 0x90, 0x80, 0x80]],
  ['incomplete-scalar-before-delimiter', [0xf0, 0x9f]],
];
for (const channel of ['inner', 'collector']) {
  for (const [name, bad] of invalidUTF8) test('SC1-R1 actual ' + channel + ' receiver refuses ' + name, async () => {
    const splits = [];
    const h = harness({ preWrite: 'inner-result.private.json', longInnerError: true, innerErrorText: unicodeError,
      frameChunks: diagnosticFrames(channel, (bytes, at) => [Buffer.concat([
        bytes.subarray(0, at), Buffer.from(bad), bytes.subarray(at + unicodeBytes.length),
      ])], splits) });
    const value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
    assert.equal(value.result.consumerEvidence, null); assert.equal(value.message.innerFailureSummary, null);
    const failure = channel === 'inner' ? value.message.collectorFailures.ownershipFailure : value.message.primaryFailure;
    assert.equal(failure.code, 'ERR_ENCODING_INVALID_ENCODED_DATA');
    assert.equal(h.returned.find(row => row.pid === 503).output.result.execution.code, 0);
    assert.equal(splits.length, 1);
    framingObservations.push({ channel, invalid: name, splits, failure });
  });
  test('SC1-R1 actual ' + channel + ' receiver refuses EOF during a multibyte diagnostic frame', async () => {
    const splits = [];
    const h = harness({ preWrite: 'inner-result.private.json', longInnerError: true, innerErrorText: unicodeError,
      frameChunks: diagnosticFrames(channel, (bytes, at) => [bytes.subarray(0, at + 1)], splits) });
    const value = await h.phase('run');
    assert.equal(value.exitCode, 2); assert.equal(value.result.handoff, null);
    assert.equal(value.message.innerFailureSummary, null);
    const failure = channel === 'inner' ? value.message.collectorFailures.primaryFailure : value.message.primaryFailure;
    assert.match(failure.message, channel === 'inner' ? /TRUNCATED_CONTROL_CHANNEL/ : /COLLECTOR_RAW_RESULT_INCOMPLETE/);
    framingObservations.push({ channel, incomplete: true, splits, failure });
  });
}
async function withControlledStdin(body) {
  const original = Object.getOwnPropertyDescriptor(process, 'stdin'), input = new EventEmitter();
  input.pause = () => input; input.resume = () => input;
  Object.defineProperty(process, 'stdin', { configurable: true, value: input });
  try { return await body(collector.createStaticCloseIO(), input); }
  finally { Object.defineProperty(process, 'stdin', original); }
}
for (const cut of unicodeCuts) test('SC1-R1 actual stdin preserves UTF8 continuation boundary ' + cut, async () => {
  await withControlledStdin(async (io, input) => {
    const packet = { fixtureOnly: true, text: unicodeToken }, raw = Buffer.from(JSON.stringify(packet) + '\n');
    const at = raw.indexOf(unicodeBytes), pending = io.receive(1000);
    input.emit('data', raw.subarray(0, at + cut)); input.emit('data', raw.subarray(at + cut));
    assert.deepEqual(await pending, packet);
    assert.equal(input.listenerCount('data'), 0); assert.equal(input.listenerCount('end'), 0);
    framingObservations.push({ channel: 'stdin', cut, rawSha256: hash(raw), lossless: true });
  });
});
for (const [name, bad] of invalidUTF8) test('SC1-R1 actual stdin refuses ' + name, async () => {
  await withControlledStdin(async (io, input) => {
    const pending = io.receive(1000);
    input.emit('data', Buffer.concat([Buffer.from('{"text":"'), Buffer.from(bad), Buffer.from('"}\n')]));
    await assert.rejects(pending, { code: 'ERR_ENCODING_INVALID_ENCODED_DATA' });
    assert.equal(input.listenerCount('data'), 0); assert.equal(input.listenerCount('end'), 0);
  });
});
test('SC1-R1 actual stdin keeps coalesced complete Unicode frames for sequential receives', async () => {
  await withControlledStdin(async (io, input) => {
    const firstPacket = { text: unicodeToken }, secondPacket = { text: '\ufffd', fixtureOnly: true };
    const pending = io.receive(1000);
    input.emit('data', Buffer.from(JSON.stringify(firstPacket) + '\n' + JSON.stringify(secondPacket) + '\n'));
    assert.deepEqual(await pending, firstPacket); assert.deepEqual(await io.receive(1000), secondPacket);
  });
});
test('SC1-R1 actual stdin compacts bounded pending bytes without losing the next frame', async () => {
  await withControlledStdin(async (io, input) => {
    const firstPacket = { text: 'a'.repeat(22000) }, secondPacket = { text: unicodeToken + 'b'.repeat(46000) };
    const firstRaw = Buffer.from(JSON.stringify(firstPacket) + '\n'), secondRaw = Buffer.from(JSON.stringify(secondPacket) + '\n');
    const pending = io.receive(1000);
    input.emit('data', Buffer.concat([firstRaw, secondRaw.subarray(0, 35000)]));
    assert.deepEqual(await pending, firstPacket);
    const next = io.receive(1000);
    input.emit('data', secondRaw.subarray(35000));
    assert.deepEqual(await next, secondPacket);
  });
});
for (const raw of [Buffer.from('{"text":"\u{1f600}"}'), Buffer.from([0x7b, 0x22, 0xf0, 0x9f])])
  test('SC1-R1 actual stdin refuses EOF with incomplete raw frame ' + raw.toString('hex'), async () => {
    await withControlledStdin(async (io, input) => {
      const pending = io.receive(1000);
      input.emit('data', raw); input.emit('end');
      await assert.rejects(pending, /ORIGINAL_STDIN_CHANNEL_EOF/);
    });
  });
test('SC1-R1 actual stdin keeps the raw byte cap and rejects BOM JSON and malformed JSON', async () => {
  for (const [raw, message] of [
    [Buffer.alloc(collector.STATIC_CLOSE_LIMITS.channelBytes + 1, 97), /STDIN_CHANNEL_BOUND/],
    [Buffer.from('\ufeff{}\n'), /STDIN_CHANNEL_JSON_INVALID/],
    [Buffer.from('{broken}\n'), /STDIN_CHANNEL_JSON_INVALID/],
  ]) await withControlledStdin(async (io, input) => {
    const pending = io.receive(1000); input.emit('data', raw);
    await assert.rejects(pending, message);
  });
});
after(() => {
  clearInterval(monitor); clearTimeout(watchdog);
  assert.equal(nativeAttempts, 0); assert.equal(capture().children, '');
  assert.equal(fs.closeSync, oldClose);
  const result = { atUtc: new Date().toISOString(), first, last: capture(), directory: own,
    declaredControls: names.length, declaredNames: names, nativeAttempts,
    actualCollectorAndAcceptedWrapperBodies: true, onlyAuthorityAndNativeBoundariesControlled: true,
    noRealAuditFinalizerPublicResumeRuntimeScanAllocationOrNativeWork: true, observations, framingObservations,
    collector: wrapperAPI.readStableFinalizerFile(collectorFile, { maximum: 1024 * 1024 }) };
  fs.writeFileSync(path.join(own, 'result.private.json'), encode(result), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(result));
});
