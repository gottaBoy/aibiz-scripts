import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import workerThreads from 'node:worker_threads';

const SHOW_PROPERTIES = [
  '--property=MainPID', '--property=ControlGroup', '--property=LoadState',
  '--property=ActiveState', '--property=Result',
];
const CHILD_APIS = ['spawn', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];
const TRACE_LIMIT = 512 * 1024;
const digest = value => createHash('sha256').update(value).digest('hex');

export function createNativeCallObserver({
  units, nativeSpawnSync, emit, now = Date.now, maxCalls = 408,
}) {
  assert.equal(units.length, 2);
  assert.equal(new Set(units).size, 2);
  assert(units.every(unit => typeof unit === 'string' && unit.length <= 160));
  const allowedUnits = new Set(units);
  assert(Number.isInteger(maxCalls) && maxCalls > 0 && maxCalls <= 408);
  let calls = 0;
  let violations = 0;
  let active = false;
  let finished = false;
  const record = value => emit({ ...value, atMs: now() });
  function reject(api) {
    violations += 1;
    record({ event: 'policy-refusal', api });
    throw new Error('FINALIZER_NATIVE_CALL_NOT_ALLOWED');
  }
  function spawnSync(command, args, options) {
    if (finished || active || calls >= maxCalls ||
        command !== '/usr/bin/systemctl' || !Array.isArray(args) ||
        args.length !== 8 || args[0] !== '--user' || args[1] !== 'show' ||
        !allowedUnits.has(args[2]) ||
        !SHOW_PROPERTIES.every((property, index) => args[index + 3] === property) ||
        !options || options.encoding !== 'utf8' || options.timeout !== 5000 ||
        options.maxBuffer !== 65536 ||
        Object.keys(options).some(key => !['encoding', 'timeout', 'maxBuffer'].includes(key))) {
      return reject('spawnSync');
    }
    calls += 1;
    const sequence = calls;
    const startedAtMs = now();
    active = true;
    try {
      record({ event: 'native-start', sequence, command, args, timeoutMs: 5000, maxBufferBytes: 65536 });
      let result;
      try {
        result = nativeSpawnSync(command, args, options);
      } catch (error) {
        record({ event: 'native-throw', sequence, errorCode: String(error.code || 'NATIVE_THROW') });
        throw error;
      }
      const stdout = result.stdout ?? '';
      const stderr = result.stderr ?? '';
      const stdoutBytes = Buffer.byteLength(stdout);
      const stderrBytes = Buffer.byteLength(stderr);
      const elapsedMs = now() - startedAtMs;
      const validPid = Number.isInteger(result.pid) && result.pid > 0;
      record({
        event: 'native-end', sequence,
        pid: validPid ? result.pid : null,
        status: result.status ?? null, signal: result.signal ?? null,
        errorCode: result.error ? String(result.error.code || 'NATIVE_ERROR') : null,
        elapsedMs, stdoutBytes, stderrBytes,
        stdoutSha256: digest(stdout), stderrSha256: digest(stderr),
        startTicksObserved: false, executableObservedWhileAlive: false,
        identityEvidence: validPid ? 'native-spawn-result-pid' : 'no-child-pid-returned',
      });
      if (stdoutBytes > 65536 || stderrBytes > 65536 || elapsedMs < 0 || elapsedMs > 5000 ||
          (!validPid && !result.error)) {
        return reject('native-result');
      }
      return result;
    } finally {
      active = false;
    }
  }
  return Object.freeze({
    spawnSync,
    deny: reject,
    finish(originalExitCode, exitEventCode = originalExitCode) {
      assert(!finished && !active, 'OBSERVER_FINISH_STATE');
      record({
        event: 'observer-end', calls, violations, originalExitCode, exitEventCode,
        complete: violations === 0, stoppedOrResetAnyUnit: false,
      });
      finished = true;
      return { calls, violations, complete: violations === 0 };
    },
  });
}

export function installNativeCallObserver(observer, target = childProcess, synchronize = syncBuiltinESMExports,
  workers = workerThreads) {
  const keys = ['spawnSync', ...CHILD_APIS];
  const before = Object.fromEntries(keys.map(key => [key, target[key]]));
  target.spawnSync = observer.spawnSync;
  for (const key of CHILD_APIS) target[key] = () => observer.deny(key);
  const originalWorker = workers?.Worker;
  if (workers) workers.Worker = class { constructor() { observer.deny('Worker'); } };
  synchronize();
  let restored = false;
  return () => {
    if (restored) return;
    for (const key of keys) target[key] = before[key];
    if (workers) workers.Worker = originalWorker;
    synchronize();
    restored = true;
  };
}

function readPin(file, expected, maximum, json = false, { privateFile = false, inspect } = {}) {
  assert.equal(fs.realpathSync(file), file, 'NONCANONICAL_OBSERVER_INPUT');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd, { bigint: true });
    assert(before.isFile() && before.size <= BigInt(maximum), 'OBSERVER_INPUT_BYTE_BOUND');
    if (privateFile) {
      assert.equal(before.uid, BigInt(process.getuid()), 'PRIVATE_OBSERVER_DESCRIPTOR_OWNER');
      assert.equal(before.nlink, 1n, 'PRIVATE_OBSERVER_DESCRIPTOR_LINKS');
      assert.equal(before.mode & 0o7777n, 0o600n, 'PRIVATE_OBSERVER_DESCRIPTOR_MODE');
    }
    const stable = () => {
      const after = fs.fstatSync(fd, { bigint: true });
      const named = fs.lstatSync(file, { bigint: true });
      assert(after.isFile() && named.isFile(), 'OBSERVER_INPUT_KIND_DRIFT');
      for (const key of ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'uid', 'gid', 'mode', 'nlink']) {
        assert.equal(after[key], before[key], 'OBSERVER_INPUT_FD_DRIFT: ' + key);
        assert.equal(named[key], before[key], 'OBSERVER_INPUT_NAME_DRIFT: ' + key);
      }
    };
    const hash = createHash('sha256');
    const buffer = Buffer.alloc(256 * 1024);
    const chunks = [];
    let bytes = 0;
    for (;;) {
      const count = fs.readSync(fd, buffer, 0, Math.min(buffer.length, maximum - bytes + 1), null);
      if (!count) break;
      bytes += count;
      assert(bytes <= maximum, 'OBSERVER_INPUT_BYTE_BOUND');
      hash.update(buffer.subarray(0, count));
      if (json) chunks.push(Buffer.from(buffer.subarray(0, count)));
    }
    assert.equal(BigInt(bytes), before.size, 'OBSERVER_INPUT_READ_SIZE_DRIFT');
    stable();
    const sha256 = hash.digest('hex');
    assert.equal(sha256, expected);
    const pin = { file, bytes, sha256 };
    const result = json ? { pin, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) } : pin;
    const inspected = inspect ? inspect(result) : result;
    stable();
    return inspected;
  } finally { fs.closeSync(fd); }
}

export function prepareNativeTraceDescriptor(file, expectedSha256) {
  return readPin(file, expectedSha256, 65536, true, {
    privateFile: true,
    inspect({ pin: descriptorPin, value: descriptor }) {
      assert.equal(descriptor.schema, 'aibiz-static-finalizer-native-observer-v1');
      assert.equal(descriptor.mode, 'read-only-after-independent-cleanup');
      assert.equal(descriptor.cleanupIndependentlyVerified, true);
      assert(!process.env.NODE_OPTIONS?.trim(), 'UNREVIEWED_NODE_OPTIONS');
      assert.deepEqual(process.execArgv, descriptor.execArgv);
      assert(descriptor.execArgv.includes('--max-old-space-size=96'));
      const self = fileURLToPath(import.meta.url);
      assert.equal(descriptor.observer.file, self);
      readPin(self, descriptor.observer.sha256, 65536);
      assert.equal(process.argv[1], descriptor.auditSource.file);
      assert.deepEqual(process.argv.slice(2), ['--finalize', descriptor.output]);
      readPin(descriptor.auditSource.file, descriptor.auditSource.sha256, 1024 * 1024);
      readPin(descriptor.systemctl.file, descriptor.systemctl.sha256, 8 * 1024 * 1024);
      assert.equal(descriptor.systemctl.file, '/usr/bin/systemctl');
      assert.equal(fs.realpathSync(descriptor.output), descriptor.output);
      const manifestFile = path.join(descriptor.output, 'build-inputs.private.json');
      const { value: manifest } = readPin(manifestFile, descriptor.manifestSha256, 16 * 1024 * 1024, true);
      assert.equal(manifest.output, descriptor.output);
      const match = /^aibiz-l02-export-audit-([a-f0-9]{32})\.service$/.exec(manifest.compileUnit);
      assert(match);
      const units = [manifest.compileUnit, 'aibiz-l02-export-audit-controller-' + match[1] + '.service'];
      assert.equal(manifest.controllerUnit, units[1]);
      assert.deepEqual(descriptor.units, units);
      assert.equal(path.dirname(descriptor.traceFile), path.dirname(file));
      const parent = fs.lstatSync(path.dirname(file));
      assert(parent.isDirectory() && parent.uid === process.getuid() && (parent.mode & 0o777) === 0o700);
      assert(!fs.existsSync(descriptor.traceFile));
      return { descriptorPin, traceFile: descriptor.traceFile, units };
    },
  });
}

export function activateNativeCallTrace(file, expectedSha256) {
  const prepared = prepareNativeTraceDescriptor(file, expectedSha256);
  const fd = fs.openSync(prepared.traceFile, fs.constants.O_WRONLY | fs.constants.O_CREAT |
    fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  let bytes = 0;
  let previous = null;
  function emit(value) {
    const row = { previous, value };
    const data = Buffer.from(JSON.stringify(row) + '\n');
    assert(bytes + data.length <= TRACE_LIMIT, 'NATIVE_TRACE_BYTE_BOUND');
    let written = 0;
    while (written < data.length) {
      const count = fs.writeSync(fd, data, written, data.length - written);
      assert(count > 0, 'NATIVE_TRACE_WRITE_FAILED');
      written += count;
    }
    bytes += data.length;
    previous = digest(data);
  }
  emit({ event: 'observer-start', descriptor: prepared.descriptorPin, pid: process.pid });
  const observer = createNativeCallObserver({
    units: prepared.units, nativeSpawnSync: childProcess.spawnSync, emit,
  });
  installNativeCallObserver(observer);
  const finish = code => {
    try {
      observer.finish(process.exitCode ?? code, code);
      fs.fsyncSync(fd);
    } catch {
      process.exitCode = 1;
    } finally {
      fs.closeSync(fd);
    }
  };
  process.on('exit', finish);
  const nativeEmit = process.emit;
  process.emit = function(event, ...args) {
    if (this === process && event === 'exit') {
      process.removeListener('exit', finish);
      process.on('exit', finish);
    }
    return Reflect.apply(nativeEmit, this, [event, ...args]);
  };
}

if (process.env.AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR) {
  activateNativeCallTrace(process.env.AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR,
    process.env.AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR_SHA256);
}
