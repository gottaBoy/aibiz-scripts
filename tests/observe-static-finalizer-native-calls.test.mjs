import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import childProcess from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { createNativeCallObserver, installNativeCallObserver,
  prepareNativeTraceDescriptor } from '../observe-static-finalizer-native-calls.mjs';

const observerFile = fileURLToPath(new URL('../observe-static-finalizer-native-calls.mjs', import.meta.url));
const units = [
  'aibiz-l02-export-audit-' + '1'.repeat(32) + '.service',
  'aibiz-l02-export-audit-controller-' + '1'.repeat(32) + '.service',
];
const args = unit => ['--user', 'show', unit, '--property=MainPID', '--property=ControlGroup',
  '--property=LoadState', '--property=ActiveState', '--property=Result'];
const options = () => ({ encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
const stdout = 'MainPID=0\nControlGroup=\nLoadState=not-found\nActiveState=inactive\nResult=success\n';
const hash = value => createHash('sha256').update(value).digest('hex');
function fixture(native) {
  const events = [];
  const requests = [];
  let clock = 0;
  const observer = createNativeCallObserver({
    units, emit: value => events.push(structuredClone(value)), now: () => clock++,
    nativeSpawnSync(...request) {
      requests.push(request);
      return native ? native(...request) : { pid: 765432, status: 1, signal: null, stdout, stderr: '' };
    },
  });
  return { observer, events, requests };
}

function descriptorFixture(control) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-observer-descriptor-test-'));
  const saved = { argv: process.argv, execArgv: process.execArgv, nodeOptions: process.env.NODE_OPTIONS,
    lstat: fs.lstatSync, open: fs.openSync, read: fs.readSync, close: fs.closeSync };
  const auditor = path.join(directory, 'inert-audit-fixture.mjs');
  const manifest = path.join(directory, 'build-inputs.private.json');
  const descriptorFile = path.join(directory, 'descriptor.private.json');
  let descriptorFd;
  let descriptorClosed = false;
  try {
    fs.writeFileSync(auditor, '// Pin fixture only; never executed.\n', { mode: 0o600 });
    fs.writeFileSync(manifest, JSON.stringify({ output: directory, compileUnit: units[0], controllerUnit: units[1] }),
      { mode: 0o600 });
    const execArgv = ['--max-old-space-size=96', '--import', observerFile];
    const descriptor = {
      schema: 'aibiz-static-finalizer-native-observer-v1',
      mode: 'read-only-after-independent-cleanup', cleanupIndependentlyVerified: true,
      observer: { file: observerFile, sha256: hash(fs.readFileSync(observerFile)) },
      auditSource: { file: auditor, sha256: hash(fs.readFileSync(auditor)) },
      systemctl: { file: '/usr/bin/systemctl', sha256: hash(fs.readFileSync('/usr/bin/systemctl')) },
      execArgv, output: directory, manifestSha256: hash(fs.readFileSync(manifest)), units,
      traceFile: path.join(directory, 'native-calls.private.jsonl'),
    };
    fs.writeFileSync(descriptorFile, JSON.stringify(descriptor), { mode: 0o600 });
    fs.chmodSync(descriptorFile, 0o600);
    const expected = hash(fs.readFileSync(descriptorFile));
    // Model only validation arguments; these controls still run in the bounded heap192 test process.
    process.argv = [saved.argv[0], auditor, '--finalize', directory];
    process.execArgv = execArgv;
    process.env.NODE_OPTIONS = '';
    fs.openSync = function(file, ...args) {
      const fd = Reflect.apply(saved.open, this, [file, ...args]);
      if (file === descriptorFile && args[0] === (fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW))
        descriptorFd = fd;
      return fd;
    };
    fs.closeSync = function(fd) {
      const result = Reflect.apply(saved.close, this, [fd]);
      if (fd === descriptorFd) descriptorClosed = true;
      return result;
    };
    return control({ directory, descriptorFile, descriptor, expected, saved,
      descriptorFd: () => descriptorFd,
      prepare: () => prepareNativeTraceDescriptor(descriptorFile, expected) });
  } finally {
    process.argv = saved.argv;
    process.execArgv = saved.execArgv;
    if (saved.nodeOptions === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = saved.nodeOptions;
    fs.lstatSync = saved.lstat;
    fs.openSync = saved.open;
    fs.readSync = saved.read;
    fs.closeSync = saved.close;
    fs.rmSync(directory, { recursive: true, force: true });
    if (descriptorFd !== undefined) assert.equal(descriptorClosed, true, 'Descriptor fd must close on every outcome');
  }
}

for (const scenario of [
  { name: 'valid private descriptor', mode: 0o600, swap: false, accepts: true },
  { name: 'unchanged0644 descriptor', mode: 0o644, swap: false, accepts: false },
  { name: 'private inode replaced during privacy check', mode: 0o600, swap: true, accepts: false },
  { name: '0644 replaced by0600 during privacy check', mode: 0o644, swap: true, accepts: false },
]) {
  test(`descriptor privacy: ${scenario.name}`, () => descriptorFixture(f => {
    fs.chmodSync(f.descriptorFile, scenario.mode);
    let swaps = 0;
    fs.lstatSync = function(file, ...args) {
      if (scenario.swap && file === f.descriptorFile && swaps === 0) {
        swaps++;
        fs.renameSync(file, path.join(f.directory, 'original-verified.private.json'));
        fs.writeFileSync(file, '{"replacement":true}\n', { flag: 'wx', mode: 0o600 });
      }
      return Reflect.apply(f.saved.lstat, this, [file, ...args]);
    };
    if (scenario.accepts) {
      const result = f.prepare();
      assert.equal(result.descriptorPin.sha256, f.expected);
      assert.deepEqual(result.units, units);
    } else assert.throws(f.prepare, { code: 'ERR_ASSERTION' });
    if (scenario.swap && scenario.mode === 0o600) assert.equal(swaps, 1);
    assert.equal(fs.existsSync(f.descriptor.traceFile), false);
  }));
}

for (const mutation of ['replace', 'mode']) {
  test(`descriptor final check rejects ${mutation} drift during later preparation`, () => descriptorFixture(f => {
    let changed = false;
    fs.lstatSync = function(file, ...args) {
      if (file === f.directory && !changed) {
        changed = true;
        if (mutation === 'replace') {
          fs.renameSync(f.descriptorFile, path.join(f.directory, 'original-verified.private.json'));
          fs.writeFileSync(f.descriptorFile, '{"replacement":true}\n', { flag: 'wx', mode: 0o600 });
        } else fs.chmodSync(f.descriptorFile, 0o644);
      }
      return Reflect.apply(f.saved.lstat, this, [file, ...args]);
    };
    assert.throws(f.prepare, { code: 'ERR_ASSERTION' });
    assert.equal(changed, true);
    assert.equal(fs.existsSync(f.descriptor.traceFile), false);
  }));
}

test('descriptor incremental read cap refuses growth before hashing or retaining the excess', () => descriptorFixture(f => {
  let returnedBytes = 0;
  fs.readSync = function(fd, ...args) {
    if (fd === f.descriptorFd() && returnedBytes === 0)
      fs.appendFileSync(f.descriptorFile, ' '.repeat(65537));
    const count = Reflect.apply(f.saved.read, this, [fd, ...args]);
    if (fd === f.descriptorFd()) returnedBytes += count;
    return count;
  };
  assert.throws(f.prepare, /OBSERVER_INPUT_BYTE_BOUND/);
  assert.equal(returnedBytes, 65537);
  assert.equal(fs.existsSync(f.descriptor.traceFile), false);
}));

test('ordinary import leaves native child APIs unchanged', async () => {
  const before = Object.fromEntries(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']
    .map(key => [key, childProcess[key]]));
  await import(pathToFileURL(observerFile).href + '?inert');
  for (const [key, value] of Object.entries(before)) assert.equal(childProcess[key], value);
});

test('exact unit inspection outcomes are returned without converting native nonzero status to success', () => {
  const native = { pid: 765432, status: 1, signal: null, stdout, stderr: '' };
  const f = fixture(() => native);
  for (const unit of units) assert.equal(f.observer.spawnSync('/usr/bin/systemctl', args(unit), options()), native);
  assert.deepEqual(f.observer.finish(0), { calls: 2, violations: 0, complete: true });
  assert.equal(f.requests.length, 2);
  const ends = f.events.filter(row => row.event === 'native-end');
  assert(ends.every(row => row.status === 1 && row.pid === native.pid));
  assert(ends.every(row => row.startTicksObserved === false && row.executableObservedWhileAlive === false));
  assert(ends.every(row => row.stdoutSha256 === hash(stdout)));
});

test('foreign units, write actions, shells and unexpected options are refused before native invocation', () => {
  const changes = [
    ['/bin/sh', ['-c', 'secret'], options()],
    ['/usr/bin/systemctl', ['--user', 'stop', units[0]], options()],
    ['/usr/bin/systemctl', ['--user', 'reset-failed', units[0]], options()],
    ['/usr/bin/systemctl', args('foreign.service'), options()],
    ['/usr/bin/systemctl', [...args(units[0]), '--all'], options()],
    ['/usr/bin/systemctl', args(units[0]), { ...options(), shell: true }],
    ['/usr/bin/systemctl', args(units[0]), { ...options(), env: { SECRET: 'secret' } }],
    ['/usr/bin/systemctl', args(units[0]), { ...options(), timeout: 5001 }],
    ['/usr/bin/systemctl', args(units[0]), { ...options(), maxBuffer: 65537 }],
  ];
  for (const request of changes) {
    const f = fixture();
    assert.throws(() => f.observer.spawnSync(...request), /FINALIZER_NATIVE_CALL_NOT_ALLOWED/);
    assert.equal(f.requests.length, 0);
    assert.equal(f.observer.finish(1).complete, false);
    assert(!JSON.stringify(f.events).includes('secret'));
  }
});

test('missing native identity and excessive output retain the actual outcome but refuse acceptance', () => {
  for (const native of [
    { pid: 0, status: 0, signal: null, stdout: '', stderr: '' },
    { pid: 765432, status: 0, signal: null, stdout: 'x'.repeat(65537), stderr: '' },
  ]) {
    const f = fixture(() => native);
    assert.throws(() => f.observer.spawnSync('/usr/bin/systemctl', args(units[0]), options()),
      /FINALIZER_NATIVE_CALL_NOT_ALLOWED/);
    const end = f.events.find(row => row.event === 'native-end');
    assert.equal(end.status, native.status);
    assert.equal(end.stdoutBytes, Buffer.byteLength(native.stdout));
    assert.equal(f.observer.finish(1).complete, false);
  }
});

test('native spawn failures are preserved and not reported as observed child identities', () => {
  const error = Object.assign(new Error('missing native executable'), { code: 'ENOENT' });
  const native = { pid: 0, status: null, signal: null, stdout: null, stderr: null, error };
  const f = fixture(() => native);
  assert.equal(f.observer.spawnSync('/usr/bin/systemctl', args(units[0]), options()), native);
  const end = f.events.find(row => row.event === 'native-end');
  assert.equal(end.errorCode, 'ENOENT');
  assert.equal(end.pid, null);
  assert.equal(end.identityEvidence, 'no-child-pid-returned');
  f.observer.finish(1);
});

test('native throws retain their failure while reentrant and post-finish calls are refused', () => {
  const error = Object.assign(new Error('native failure'), { code: 'EIO' });
  const throwing = fixture(() => { throw error; });
  assert.throws(() => throwing.observer.spawnSync('/usr/bin/systemctl', args(units[0]), options()),
    caught => caught === error);
  assert.equal(throwing.events.find(row => row.event === 'native-throw').errorCode, 'EIO');
  throwing.observer.finish(1);
  let recursive;
  recursive = fixture(() => recursive.observer.spawnSync('/usr/bin/systemctl', args(units[0]), options()));
  assert.throws(() => recursive.observer.spawnSync('/usr/bin/systemctl', args(units[0]), options()),
    /FINALIZER_NATIVE_CALL_NOT_ALLOWED/);
  assert.equal(recursive.requests.length, 1);
  assert.equal(recursive.observer.finish(1).complete, false);
  const closed = fixture();
  closed.observer.finish(0);
  assert.throws(() => closed.observer.spawnSync('/usr/bin/systemctl', args(units[0]), options()),
    /FINALIZER_NATIVE_CALL_NOT_ALLOWED/);
});

test('child API interposition restores exact functions and is idempotent', () => {
  const f = fixture();
  const target = Object.fromEntries(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']
    .map(key => [key, () => key]));
  const before = { ...target };
  let synchronizations = 0;
  const restore = installNativeCallObserver(f.observer, target, () => { synchronizations += 1; });
  assert.equal(target.spawnSync, f.observer.spawnSync);
  for (const key of Object.keys(target).filter(key => key !== 'spawnSync')) {
    assert.throws(() => target[key](), /FINALIZER_NATIVE_CALL_NOT_ALLOWED/);
  }
  restore();
  restore();
  assert.deepEqual(target, before);
  assert.equal(synchronizations, 2);
});

test('the unchanged linked helper reaches the observer through its real cached native alias', async () => {
  const f = fixture();
  const restore = installNativeCallObserver(f.observer);
  try {
    const helper = await import(new URL('../build-vue3-components-linked-candidate.mjs?native-observer-control', import.meta.url));
    const result = await helper.verifyOwnedCleanup({ units, groups: [], images: [] });
    assert.equal(result.exactUnitsUnloaded, true);
    assert.equal(result.exactCgroupsAbsent, true);
    assert.equal(result.allRecordedProcessImagesExited, true);
    assert.equal(f.requests.length, 2);
    assert.deepEqual(f.requests.map(row => row[1][2]), units);
    assert.equal(f.observer.finish(0).complete, true);
  } finally { restore(); }
});

test('a real private preload writes a bounded hash-linked trace and refuses a changed manifest before entry', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-finalizer-observer-test-'));
  try {
    const auditor = path.join(directory, 'audit-fixture.mjs');
    fs.writeFileSync(auditor, 'process.exitCode = 0;\n', { mode: 0o600 });
    const manifest = path.join(directory, 'build-inputs.private.json');
    fs.writeFileSync(manifest, JSON.stringify({ output: directory, compileUnit: units[0], controllerUnit: units[1] }),
      { mode: 0o600 });
    const descriptorFile = path.join(directory, 'descriptor.private.json');
    const trace = path.join(directory, 'native-calls.private.jsonl');
    const execArgv = ['--max-old-space-size=96', '--import', observerFile];
    const descriptor = {
      schema: 'aibiz-static-finalizer-native-observer-v1',
      mode: 'read-only-after-independent-cleanup', cleanupIndependentlyVerified: true,
      observer: { file: observerFile, sha256: hash(fs.readFileSync(observerFile)) },
      auditSource: { file: auditor, sha256: hash(fs.readFileSync(auditor)) },
      systemctl: { file: '/usr/bin/systemctl', sha256: hash(fs.readFileSync('/usr/bin/systemctl')) },
      execArgv, output: directory, manifestSha256: hash(fs.readFileSync(manifest)), units, traceFile: trace,
    };
    fs.writeFileSync(descriptorFile, JSON.stringify(descriptor), { mode: 0o600 });
    const invoke = () => childProcess.spawnSync(process.execPath,
      [...execArgv, auditor, '--finalize', directory], {
        encoding: 'utf8', timeout: 5000, maxBuffer: 65536,
        env: { ...process.env, NODE_OPTIONS: '', AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR: descriptorFile,
          AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR_SHA256: hash(fs.readFileSync(descriptorFile)) },
      });
    const result = invoke();
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    const lines = fs.readFileSync(trace, 'utf8').trimEnd().split('\n');
    const records = lines.map(JSON.parse);
    assert.equal(records[0].previous, null);
    assert.equal(records[1].previous, hash(lines[0] + '\n'));
    assert.equal(records[1].value.event, 'observer-end');
    assert.equal(records[1].value.calls, 0);
    assert.equal(records[1].value.complete, true);
    assert.equal(fs.statSync(trace).mode & 0o777, 0o600);
    fs.unlinkSync(trace);
    fs.appendFileSync(manifest, '\n ');
    const changed = invoke();
    assert.equal(changed.status, 1);
    assert(!fs.existsSync(trace));
    fs.writeFileSync(auditor,
      "import cp from 'node:child_process';\n" +
      "process.on('exit', () => { try { cp.execFileSync('/usr/bin/true'); } " +
      "catch { process.exitCode = 1; } });\n", { mode: 0o600 });
    descriptor.auditSource.sha256 = hash(fs.readFileSync(auditor));
    descriptor.manifestSha256 = hash(fs.readFileSync(manifest));
    fs.writeFileSync(descriptorFile, JSON.stringify(descriptor), { mode: 0o600 });
    const late = invoke();
    assert.ifError(late.error);
    assert.equal(late.status, 1, late.stderr);
    const lateLines = fs.readFileSync(trace, 'utf8').trimEnd().split('\n');
    const lateRows = lateLines.map(JSON.parse);
    assert.equal(lateRows.length, 3);
    assert.equal(lateRows[1].value.event, 'policy-refusal');
    assert.equal(lateRows[1].value.api, 'execFileSync');
    assert.equal(lateRows[2].previous, hash(lateLines[1] + '\n'));
    assert.equal(lateRows[2].value.event, 'observer-end');
    assert.equal(lateRows[2].value.violations, 1);
    assert.equal(lateRows[2].value.originalExitCode, 1);
    assert.equal(lateRows[2].value.exitEventCode, 0);
    assert.equal(lateRows[2].value.complete, false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
