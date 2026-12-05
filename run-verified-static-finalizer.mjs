#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';
import workerThreads from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const self = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(self), '..');
const digest = value => createHash('sha256').update(value).digest('hex');
const encode = value => JSON.stringify(value, null, 2) + '\n';
const same = (a, b) => assert.deepEqual(a, b);
export const FINALIZER_LIMITS = Object.freeze({
  wholeMs: 90000, cleanupReserveMs: 15000, sampleMs: 100, heapMiB: 96, finalizerKiB: 448 * 1024,
  observerKiB: 128 * 1024, otherKiB: 512 * 1024, aggregateBytes: 768 * 1024 ** 2,
  streamBytes: 4 * 1024 ** 2, traceBytes: 512 * 1024, guardBytes: 65536,
  manifestBytes: 16 * 1024 ** 2, factsBytes: 512 * 1024,
  evidenceBytes: 32 * 1024 ** 2, sampleBytes: 4 * 1024 ** 2, receiptBytes: 1024 * 1024,
  resourceReceiptBytes: 65536,
  nativeMs: 5000, nativeBuffer: 65536, nativeCalls: 408, tasks: 96,
});
export const FINALIZER_TARGET = path.join(workspace,
  '.artifacts/l02-materialized-export-audit-20261204-continuation-r6-segment-00002');
export const FINALIZER_RANGE = Object.freeze({
  segment: 2, startBatch: 15, endBatch: 18, maxBatches: 4,
  facts: 152, batches: 19, nextBatch: 19, nextSegment: 3,
});
export const FINALIZER_RECEIPT_PROTOCOL = 'externally-closed-static-finalizer-v2';
const provisionalStatus = 'PROVISIONAL_STATIC_FINALIZER_RECEIPT';
const closeRequirement = 'EXTERNAL_ORIGINAL_CLOSE_AND_PINNED_CLI_OUTPUT_REQUIRED';
const runSuccess = 'FINALIZER_CLOSED_INDEPENDENT_VERIFICATION_PENDING';
const verificationSuccess = 'VERIFIED_FINITE_CONTINUATION_SEGMENT_ONLY';
const expectedSources = Object.freeze({
  'audit-vue3-materialized-exports.mjs': '0c400994b889bee297ea76cfb1b1b6214dbd6d95812065b3e151aebcef19e516',
  'observe-static-finalizer-native-calls.mjs': 'f4c84cb45213bf4eee96d627c5ac1836b154abba89447bb86f6b1f2a8c4bfc2d',
  'build-vue3-components-linked-candidate.mjs': 'ad9448352f11ca158054596eda22ded5bc6262a07d13aaa10ec4748b80b0e706',
  'build-vue3-components-runtime-candidate.mjs': '6b3e1ffa7afae22e88fafa62be767964b776015f8de9100ce7de5990f289fc14',
  'probe-vue3-linker-parity.mjs': '876acf0886f507c2116dba2545a61874c9e940b7178b0136049672e1d85e4497',
  'probe-vue3-forwarding-maps.mjs': 'a921b77921d4de47344f5ff0645dee18d68e966597be8f9380eb837657ed8788',
});
const nodeRole = Object.freeze({
  file: '/home/my/.nvm/versions/node/v24.21.0/bin/node', bytes: 122893672,
  sha256: '0f8949d1028f6d61506b2d5bc57e7e6fe893d7b1997509b7847294fc9c616584',
});
const systemctlRole = Object.freeze({
  file: '/usr/bin/systemctl', bytes: 1585008,
  sha256: '1bf2f1e98c533b0313a78143ffcda2690116d90d76816dc7b74df79c4767aa95',
});
export const FINALIZER_SOURCE_PINS = expectedSources;
export const FINALIZER_TOOL_PINS = Object.freeze({ node: nodeRole, systemctl: systemctlRole });
const showProperties = ['--property=MainPID', '--property=ControlGroup', '--property=LoadState',
  '--property=ActiveState', '--property=Result'];
const childApis = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];
const errorData = error => {
  const message = String(error.message ?? error);
  return { code: String(error.code ?? error.name ?? 'ERROR'), name: error.name ?? null,
    message: message.slice(0, 4096), messageTruncated: message.length > 4096,
    ...(error.cleanupEvidence ? { cleanupEvidence: error.cleanupEvidence } : {}),
    ...(error.unitObservation ? { unitObservation: error.unitObservation } : {}) };
};

export function readStableFinalizerFile(file, { sha256, bytes, maximum = 256 * 1024 ** 2,
  json = false, privateFile = false, inspect = value => value } = {}) {
  assert.equal(path.resolve(file), file, 'CANONICAL_FILE_REQUIRED');
  assert.equal(fs.realpathSync(file), file, 'SYMLINK_FILE_REFUSED');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd, { bigint: true });
    assert(before.isFile() && before.nlink === 1n && before.size <= BigInt(maximum), 'INPUT_KIND_OR_BOUND');
    if (privateFile) assert(before.uid === BigInt(process.geteuid())
      && (before.mode & 0o7777n) === 0o600n, 'PRIVATE_INPUT_REQUIRED');
    const stable = () => {
      const after = fs.fstatSync(fd, { bigint: true }), named = fs.lstatSync(file, { bigint: true });
      for (const key of ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'mode', 'uid', 'gid', 'nlink']) {
        assert.equal(after[key], before[key], 'INPUT_FD_DRIFT');
        assert.equal(named[key], before[key], 'INPUT_NAME_DRIFT');
      }
    };
    const hash = createHash('sha256'), buffer = Buffer.alloc(65536), chunks = [];
    let total = 0, count;
    while ((count = fs.readSync(fd, buffer, 0, Math.min(buffer.length, maximum - total + 1), null))) {
      total += count; assert(total <= maximum, 'INPUT_READ_BOUND');
      hash.update(buffer.subarray(0, count));
      if (json) chunks.push(Buffer.from(buffer.subarray(0, count)));
    }
    assert.equal(BigInt(total), before.size); stable();
    const pin = { file, bytes: total, sha256: hash.digest('hex') };
    if (sha256 !== undefined) assert.equal(pin.sha256, sha256, 'INPUT_PIN_DRIFT');
    if (bytes !== undefined) assert.equal(total, bytes, 'INPUT_SIZE_DRIFT');
    const result = inspect(json ? { pin, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) } : pin);
    stable(); return result;
  } finally { fs.closeSync(fd); }
}
function assertPinRole(row, maximum) {
  same(Object.keys(row).sort(), ['bytes', 'file', 'sha256']);
  assert.equal(path.resolve(row.file), row.file);
  assert(row.file.length <= 4096 && Number.isSafeInteger(row.bytes) && row.bytes >= 0 && row.bytes <= maximum);
  assert.match(row.sha256, /^[a-f0-9]{64}$/);
}
function writePrivate(root, name, value, maximum = FINALIZER_LIMITS.receiptBytes) {
  assert(!path.isAbsolute(name) && name.split('/').every(part => part && !['.', '..'].includes(part)));
  const file = path.join(root, name), data = Buffer.isBuffer(value) || typeof value === 'string' ? value : encode(value);
  assert(Buffer.byteLength(data) <= maximum, 'EVIDENCE_WRITE_BOUND');
  fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 });
  return readStableFinalizerFile(file, { maximum });
}
export function finalizerProcessImage(pid) {
  let stat;
  try { stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); }
  catch (error) { if (['ENOENT', 'ESRCH'].includes(error.code)) return null; throw error; }
  const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
  const row = { pid, startTicks: fields[19], parentPid: Number(fields[1]), processGroup: Number(fields[2]), state: fields[0] };
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8'), argv = fs.readFileSync(`/proc/${pid}/cmdline`);
    return { ...row, exe: fs.readlinkSync(`/proc/${pid}/exe`), argv: argv.toString().split('\0').filter(Boolean),
      argvSha256: digest(argv), rssKiB: Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0),
      hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)?.[1] ?? 0),
      children: fs.readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number),
      cgroup: fs.readFileSync(`/proc/${pid}/cgroup`, 'utf8').match(/^0::(.+)$/m)?.[1] };
  } catch (error) { return { ...row, incomplete: errorData(error) }; }
}
export function staticFinalizerUnits(manifest) {
  const match = /^aibiz-l02-export-audit-([a-f0-9]{32})\.service$/.exec(manifest.compileUnit);
  assert(match, 'AUDIT_UNIT_ROLE');
  const units = [manifest.compileUnit, 'aibiz-l02-export-audit-controller-' + match[1] + '.service'];
  assert.equal(manifest.controllerUnit, units[1], 'CONTROLLER_UNIT_ROLE');
  return units;
}
export function staticFinalizerShowArgs(unit) {
  return ['--user', 'show', unit, ...showProperties];
}
export function parseAbsentFinalizerUnit(result) {
  assert(!result.error && result.signal === null && [0, 1].includes(result.status), 'UNIT_QUERY_FAILED');
  assert(Buffer.byteLength(result.stdout ?? '') <= 65536 && Buffer.byteLength(result.stderr ?? '') <= 65536);
  const state = {};
  for (const line of String(result.stdout).trim().split('\n')) {
    const at = line.indexOf('=');
    assert(at > 0 && !Object.hasOwn(state, line.slice(0, at)), 'UNIT_QUERY_FORMAT');
    state[line.slice(0, at)] = line.slice(at + 1);
  }
  same(Object.keys(state).sort(), ['MainPID', 'ControlGroup', 'LoadState', 'ActiveState', 'Result'].sort());
  assert(state.MainPID === '0' && state.ControlGroup === '' && state.LoadState === 'not-found'
    && state.ActiveState === 'inactive', 'EXACT_UNIT_NOT_ABSENT');
  return state;
}
function privateDirectory(directory) {
  assert.equal(fs.realpathSync(directory), directory);
  const stat = fs.lstatSync(directory);
  assert(stat.isDirectory() && stat.uid === process.geteuid() && (stat.mode & 0o777) === 0o700, 'PRIVATE_DIRECTORY_REQUIRED');
}
function evidencePath(file) {
  assert.equal(path.resolve(file), file);
  assert.equal(path.dirname(file), path.join(workspace, '.artifacts'));
  assert.match(path.basename(file), /^static-finalizer-wrapper-20261205-[a-z0-9-]{8,80}$/);
}
const metadataNames = Object.freeze({
  manifest: 'build-inputs.private.json', controller: 'controller-result.private.json',
  gate: 'compile-gate.private.json', command: 'controller-command.private.json',
  basis: 'checkpoints/continuation-basis.json', ledger: 'continuation-inputs.private.jsonl',
  executor: 'executor.private.mjs', r11Plan: 'r11-plan.private.json',
});
export function validateFinalizerMetadata(plan, data) {
  assert.equal(plan.output, FINALIZER_TARGET, 'EXACT_NEXT_RANGE_OUTPUT_REQUIRED');
  const { manifest, controller, gate, command, basis } = data;
  assert(manifest.output === plan.output && manifest.workspace === workspace && manifest.mode === 'compile'
    && manifest.auditMode === 'STATIC_EXPORT_AUDIT_ONLY', 'FINALIZER_MANIFEST_ROLE');
  assert.equal(manifest.builderSha256, expectedSources['audit-vue3-materialized-exports.mjs']);
  assert.equal(plan.metadata.r11Plan.sha256, 'b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc');
  assert(manifest.continuation?.version === 'heterogeneous-static-continuation-v6'
    && manifest.continuation.implementationSha256 === '8e2794cbfcc948e0453582557b0ed0f0670d8df39c8531236b0f47b1d863f170',
  'EXACT_CONTINUATION_PROTOCOL_REQUIRED');
  same(manifest.node, nodeRole); same(plan.units, staticFinalizerUnits(manifest));
  const range = basis.data.plan;
  for (const key of ['segment', 'startBatch', 'endBatch', 'maxBatches', 'nextBatch', 'nextSegment'])
    assert.equal(range[key], FINALIZER_RANGE[key], 'NEXT_RANGE_PLAN_DRIFT');
  assert.equal(range.finalSegment, false); assert.equal(range.jobs, 1401);
  same(range.expectedIndices, Array.from({ length: 32 }, (_, index) => 120 + index));
  same(range.newIndices, range.expectedIndices);
  same(range.phases.slice(-4), [15, 16, 17, 18].map(batch => 'extract-' + String(batch).padStart(5, '0')));
  assert(!range.phases.includes('resolve'), 'NEXT_RANGE_MUST_NOT_RESOLVE');
  same(basis.binding, { builder: manifest.builderSha256, manifest: plan.metadata.manifest.sha256 });
  same(basis.data.ledger, plan.metadata.ledger);
  assert(controller.execution?.closeObserved === true && Number.isInteger(controller.execution.pid)
    && controller.execution.pid > 0, 'EXECUTION_WAITER_NOT_CLOSED');
  assert.equal(controller.execution.executable, '/usr/bin/systemd-run');
  assert(controller.execution.args.includes('--unit=' + manifest.compileUnit));
  same(controller.units, { controller: manifest.controllerUnit, compile: manifest.compileUnit });
  assert.equal(command.executable, '/usr/bin/systemd-run');
  assert(command.args.includes('--unit=' + manifest.controllerUnit));
  assert(command.args.includes(path.join(plan.output, 'executor.private.mjs')));
  assert.equal(gate.memoryMax, 576 * 1024 ** 2); assert.equal(gate.memorySwapMax, 0);
  assert.equal(gate.controllerMemoryMax, 160 * 1024 ** 2); assert.equal(gate.controllerSwapMax, 0);
  assert(typeof gate.compileGroup === 'string' && gate.compileGroup.startsWith('/sys/fs/cgroup/user.slice/')
    && path.posix.normalize(gate.compileGroup) === gate.compileGroup
    && path.basename(gate.compileGroup) === manifest.compileUnit, 'EXACT_COMPILE_GROUP_REQUIRED');
  if (controller.compileCgroup?.path) assert.equal(controller.compileCgroup.path, gate.compileGroup);
  const groups = [gate.compileGroup, path.join(path.dirname(gate.compileGroup), manifest.controllerUnit)];
  const images = [...Object.values(controller.processImages ?? {}), controller.controllerImage, manifest.launcherImage];
  assert(images.length >= 3 && images.every(row => row && Number.isInteger(row.pid) && row.pid > 0
    && /^\d+$/.test(String(row.startTicks)) && path.isAbsolute(row.exe)), 'RECORDED_HOST_IMAGES_REQUIRED');
  const supervision = data.supervision;
  assert.equal(supervision.schema, 'aibiz-static-audit-supervision-v1');
  assert.equal(supervision.output, plan.output);
  same(supervision.manifest, plan.metadata.manifest); same(supervision.controller, plan.metadata.controller);
  assert(supervision.execution?.closeObserved === true
    && supervision.execution.pid === manifest.launcherImage.pid
    && supervision.execution.startTicks === manifest.launcherImage.startTicks, 'EXECUTION_SUPERVISION_BINDING');
  assert(supervision.observer && Number.isInteger(supervision.observer.pid)
    && supervision.observer.pid > 0 && /^\d+$/.test(supervision.observer.startTicks) && path.isAbsolute(supervision.observer.exe),
  'INDEPENDENT_OBSERVER_IDENTITY_REQUIRED');
  images.push(supervision.observer, supervision.execution);
  assert(images.every(row => Number.isInteger(row.pid) && row.pid > 0 &&
    /^\d+$/.test(String(row.startTicks)) && path.isAbsolute(row.exe)), 'HOST_IMAGE_SCHEMA');
  assert(Object.hasOwn(supervision, 'primaryFailure') && Object.hasOwn(supervision, 'resourceFailure')
    && Array.isArray(supervision.recordingFailures), 'SUPERVISOR_FAILURE_SCOPE_REQUIRED');
  return { groups, images, units: plan.units, rawWaiterPid: controller.execution.pid, manifest, controller, basis };
}
export function observeFinalizerCleanup(authority, io) {
  const evidence = { independentlyObserved: false, queries: [], groups: [], images: [] };
  try {
    for (const unit of authority.units) {
      const observed = { unit, result: io.query(unit) }; evidence.queries.push(observed);
      try { observed.state = parseAbsentFinalizerUnit(observed.result); }
      catch (error) { error.unitObservation = observed; throw error; }
    }
    for (const file of authority.groups) {
      const exists = io.exists(file); evidence.groups.push({ file, absent: !exists });
      assert(!exists, 'EXACT_CGROUP_STILL_EXISTS');
    }
    for (const original of authority.images) {
      const current = io.image(original.pid), exited = !current || String(current.startTicks) !== String(original.startTicks);
      evidence.images.push({ original: { pid: original.pid, startTicks: original.startTicks, exe: original.exe }, current, exited });
      assert(exited, 'RECORDED_HOST_IDENTITY_STILL_LIVE');
    }
    const waiter = io.image(authority.rawWaiterPid);
    evidence.rawWaiter = { pid: authority.rawWaiterPid, source: 'original-spawn-result', current: waiter,
      absent: !waiter, startTicksObserved: false };
    assert(!waiter, 'UNSAMPLED_WAITER_PID_MUST_BE_ABSENT');
    return { ...evidence, independentlyObserved: true, declarationsUsedAsKernelProof: false };
  } catch (error) { error.cleanupEvidence = evidence; throw error; }
}
export function verifyFinalizerTrace(raw, descriptorPin, units, outcome) {
  assert(Buffer.isBuffer(raw) && raw.length <= FINALIZER_LIMITS.traceBytes && raw.length > 0);
  assert.equal(raw.at(-1), 10, 'NATIVE_TRACE_TRUNCATED');
  const lines = raw.toString('utf8').slice(0, -1).split('\n'); assert(lines.length <= 3 * 408 + 2);
  const records = []; let previous = null;
  for (const line of lines) {
    const row = JSON.parse(line); same(Object.keys(row).sort(), ['previous', 'value']);
    assert.equal(row.previous, previous, 'NATIVE_TRACE_CHAIN_DRIFT');
    previous = digest(line + '\n'); records.push(row.value);
  }
  const start = records.shift(), end = records.pop();
  assert.equal(start.event, 'observer-start'); same(start.descriptor, descriptorPin);
  assert.equal(start.pid, outcome.pid, 'TRACE_FINALIZER_PID_DRIFT');
  assert.equal(end?.event, 'observer-end', 'NATIVE_TRACE_FOOTER_MISSING');
  assert.equal(end.originalExitCode, outcome.code, 'TRACE_EXIT_DRIFT');
  assert(Number.isInteger(end.exitEventCode), 'TRACE_EXIT_EVENT_MISSING');
  assert.equal(end.stoppedOrResetAnyUnit, false);
  let active = null, calls = 0, refusals = 0, at = -Infinity;
  const native = [];
  for (const row of records) {
    assert(Number.isFinite(row.atMs) && row.atMs >= at, 'TRACE_CLOCK_DRIFT'); at = row.atMs;
    if (row.event === 'policy-refusal') { refusals++; assert(typeof row.api === 'string'); continue; }
    if (row.event === 'native-start') {
      assert(!active && ++calls <= 408 && row.sequence === calls, 'TRACE_CALL_SEQUENCE');
      assert.equal(row.command, '/usr/bin/systemctl');
      assert(units.includes(row.args?.[2])); same(row.args, staticFinalizerShowArgs(row.args[2]));
      assert.equal(row.timeoutMs, 5000); assert.equal(row.maxBufferBytes, 65536);
      active = row; continue;
    }
    assert(active && row.sequence === active.sequence, 'TRACE_UNMATCHED_RESULT');
    if (row.event === 'native-throw') {
      assert(typeof row.errorCode === 'string');
      native.push({ start: active, thrown: row }); active = null; continue;
    }
    assert.equal(row.event, 'native-end', 'TRACE_EVENT_REFUSED');
    assert(row.pid === null || Number.isInteger(row.pid) && row.pid > 0);
    assert(row.status === null || Number.isInteger(row.status));
    assert(row.signal === null || typeof row.signal === 'string');
    assert(row.errorCode === null || typeof row.errorCode === 'string');
    assert(row.elapsedMs >= 0 && row.elapsedMs <= 5000);
    for (const key of ['stdoutBytes', 'stderrBytes']) assert(Number.isInteger(row[key]) && row[key] >= 0 && row[key] <= 65536);
    for (const key of ['stdoutSha256', 'stderrSha256']) assert.match(row[key], /^[a-f0-9]{64}$/);
    assert.equal(row.startTicksObserved, false); assert.equal(row.executableObservedWhileAlive, false);
    assert.equal(row.identityEvidence, row.pid ? 'native-spawn-result-pid' : 'no-child-pid-returned');
    assert(row.pid || row.errorCode, 'NATIVE_RESULT_PID_MISSING');
    native.push({ start: active, result: row }); active = null;
  }
  assert(!active, 'NATIVE_TRACE_INCOMPLETE_CALL');
  assert.equal(end.calls, calls); assert.equal(end.violations, refusals);
  assert.equal(end.complete, refusals === 0);
  return { descriptor: descriptorPin, calls, refusals, policyComplete: end.complete, native,
    footer: end, traceSha256: digest(raw), nativeSucceeded: refusals === 0
      && native.every(row => row.result?.pid && !row.result.errorCode && row.result.signal === null
        && [0, 1].includes(row.result.status)) };
}

export function installFinalizerExecveGuard(target, emit, observe) {
  let refusals = 0, ended = false;
  const record = row => emit(row);
  record({ event: 'guard-start', image: observe() });
  target.execve = () => {
    refusals++; target.exitCode = 1;
    record({ event: 'guard-refusal', api: 'process.execve' });
    throw new Error('FINALIZER_EXECVE_REFUSED');
  };
  const finish = code => {
    assert(!ended, 'GUARD_FOOTER_DUPLICATE'); ended = true;
    const image = observe();
    if (!image || image.incomplete || image.hwmKiB > FINALIZER_LIMITS.finalizerKiB) target.exitCode = 1;
    record({ event: 'guard-end', image, refusals, originalExitCode: target.exitCode ?? code,
      exitEventCode: code, complete: refusals === 0 && image && !image.incomplete
        && image.hwmKiB <= FINALIZER_LIMITS.finalizerKiB });
  };
  target.on('exit', finish);
  const nativeEmit = target.emit;
  target.emit = function(event, ...args) {
    if (this === target && event === 'exit') {
      target.removeListener('exit', finish); target.on('exit', finish);
    }
    return Reflect.apply(nativeEmit, this, [event, ...args]);
  };
}
export function verifyFinalizerGuard(raw, outcome, expectedNode) {
  assert(raw.length > 0 && raw.length <= FINALIZER_LIMITS.guardBytes && raw.at(-1) === 10, 'GUARD_TRACE_INCOMPLETE');
  const rows = raw.toString('utf8').trimEnd().split('\n').map(JSON.parse);
  assert(rows.length >= 2 && rows.length <= 130);
  const first = rows[0], last = rows.at(-1);
  assert.equal(first.event, 'guard-start'); assert.equal(last.event, 'guard-end');
  for (const row of [first.image, last.image]) assert(row && row.pid === outcome.pid
    && /^\d+$/.test(row.startTicks) && row.exe === expectedNode && !row.incomplete, 'FINALIZER_SELF_IDENTITY_REQUIRED');
  assert.equal(first.image.startTicks, last.image.startTicks);
  const refused = rows.slice(1, -1);
  assert(refused.every(row => row.event === 'guard-refusal' && row.api === 'process.execve'));
  assert.equal(last.refusals, refused.length);
  assert.equal(last.originalExitCode, outcome.code);
  assert(Number.isInteger(last.exitEventCode));
  assert.equal(last.complete, refused.length === 0 && last.image.hwmKiB <= FINALIZER_LIMITS.finalizerKiB);
  return { first: first.image, last: last.image, refusals: refused.length, complete: last.complete,
    sha256: digest(raw), identitySource: 'pinned-preload-self-kernel-observation' };
}
export function validateFinalizerSelfIdentity(plan, observer, outcome, guard) {
  const argv = [plan.node.file, '--max-old-space-size=96', '--import', plan.observer.file,
    '--import', plan.wrapper.file, plan.auditSource.file, '--finalize', plan.output];
  for (const row of [guard.first, guard.last]) {
    assert(row.pid === outcome.pid && row.parentPid === observer.pid && row.processGroup === row.pid
      && row.cgroup === observer.cgroup && row.exe === plan.node.file, 'FINALIZER_GUARD_PROCESS_BINDING');
    same(row.argv, argv);
  }
}
export function refuseFinalizerNativeWork(target = childProcess, proc = process, workers = workerThreads) {
  const saved = Object.fromEntries(childApis.map(key => [key, target[key]]));
  const before = { execve: proc.execve, Worker: workers.Worker }, refusals = [];
  const deny = api => () => { refusals.push(api); throw new Error('INDEPENDENT_READER_NATIVE_REFUSED: ' + api); };
  for (const key of childApis) target[key] = deny(key);
  proc.execve = deny('execve'); workers.Worker = class { constructor() { deny('Worker')(); } };
  syncBuiltinESMExports();
  return { refusals, restore() {
    Object.assign(target, saved); proc.execve = before.execve; workers.Worker = before.Worker;
    syncBuiltinESMExports();
  } };
}
export async function readExactFinalizerContinuation(plan, load = file => import(pathToFileURL(file).href)) {
  const guard = refuseFinalizerNativeWork();
  try {
    const api = await load(plan.auditSource.file);
    const expected = await api.continuationExpectedReference();
    await api.loadContinuationPredecessor();
    const result = api.continuationResume(plan.output, expected);
    assert.equal(guard.refusals.length, 0, 'PUBLIC_READER_NATIVE_ATTEMPT');
    return result;
  } finally { guard.restore(); }
}
function guardPreload() {
  const descriptorFile = process.env.AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR;
  const expected = process.env.AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR_SHA256;
  const descriptor = readStableFinalizerFile(descriptorFile, { sha256: expected, maximum: 65536, json: true, privateFile: true,
    inspect({ value: descriptor }) {
      assert.equal(descriptor.wrapper.file, self); readStableFinalizerFile(self, descriptor.wrapper);
      same(process.execArgv, descriptor.execArgv);
      assert.equal(process.argv[1], descriptor.auditSource.file);
      same(process.argv.slice(2), ['--finalize', descriptor.output]);
      assert.equal(path.dirname(descriptor.guardFile), path.dirname(descriptorFile));
      privateDirectory(path.dirname(descriptorFile));
      return descriptor;
    } });
  const fd = fs.openSync(descriptor.guardFile, fs.constants.O_WRONLY | fs.constants.O_CREAT |
    fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  let bytes = 0;
  const emit = row => {
    const data = Buffer.from(JSON.stringify(row) + '\n'); bytes += data.length;
    assert(bytes <= FINALIZER_LIMITS.guardBytes, 'GUARD_TRACE_BOUND');
    let offset = 0;
    while (offset < data.length) {
      const written = fs.writeSync(fd, data, offset, data.length - offset); assert(written > 0); offset += written;
    }
    if (row.event === 'guard-end') { try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } }
  };
  installFinalizerExecveGuard(process, emit, () => finalizerProcessImage(process.pid));
}
function rawFile(file, maximum) {
  const pin = readStableFinalizerFile(file, { maximum, privateFile: true });
  const bytes = fs.readFileSync(file);
  assert.equal(digest(bytes), pin.sha256, 'RAW_READ_DRIFT');
  return bytes;
}
function diskBytes(root) {
  let bytes = 0;
  for (const row of fs.readdirSync(root, { withFileTypes: true })) {
    assert(!row.isSymbolicLink(), 'EVIDENCE_SYMLINK');
    const file = path.join(root, row.name);
    if (row.isDirectory()) bytes += diskBytes(file);
    else {
      const stat = fs.lstatSync(file); assert(stat.isFile() && stat.nlink === 1);
      bytes += stat.size;
    }
  }
  return bytes;
}
export function createFinalizerIO() {
  const native = childProcess.spawnSync.bind(childProcess);
  const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8',
    XDG_RUNTIME_DIR: '/run/user/' + process.geteuid(),
    DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/' + process.geteuid() + '/bus' };
  return {
    pin: readStableFinalizerFile,
    read: (row, maximum = FINALIZER_LIMITS.manifestBytes) =>
      readStableFinalizerFile(row.file, { ...row, maximum, json: true, privateFile: true }).value,
    raw: rawFile, exists(file) {
      try { fs.lstatSync(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    },
    write: writePrivate, image: finalizerProcessImage, now: () => performance.now(), wall: () => Date.now(),
    selfPid: process.pid, env,
    query(unit) {
      const startedAtMs = Date.now();
      const result = native('/usr/bin/systemctl', staticFinalizerShowArgs(unit),
        { encoding: 'utf8', timeout: 5000, maxBuffer: 65536, env });
      return { pid: result.pid ?? null, status: result.status ?? null, signal: result.signal ?? null,
        error: result.error ? errorData(result.error) : null, stdout: result.stdout ?? '', stderr: result.stderr ?? '',
        startedAtMs, endedAtMs: Date.now(), startTicksObserved: false, executableObservedWhileAlive: false };
    },
    createEvidence(file) { evidencePath(file); fs.mkdirSync(file, { mode: 0o700 }); privateDirectory(file); },
    assertPrivate: privateDirectory,
    spawn: (command, args, options) => childProcess.spawn(command, args, options),
    killGroup: pid => process.kill(-pid, 'SIGKILL'),
    onSignal(handler) {
      const term = () => handler('SIGTERM'), interrupt = () => handler('SIGINT');
      process.on('SIGTERM', term); process.on('SIGINT', interrupt);
      return () => { process.off('SIGTERM', term); process.off('SIGINT', interrupt); };
    },
    interval: setInterval, clearInterval, timer: setTimeout, clearTimer: clearTimeout,
    openLog(file) {
      const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL |
        fs.constants.O_NOFOLLOW, 0o600);
      return { write: data => fs.writeSync(fd, data), close: () => fs.closeSync(fd) };
    },
    diskBytes,
    kernel(image) {
      assert(image?.cgroup?.startsWith('/user.slice/'), 'OWN_ALLOCATION_CGROUP_REQUIRED');
      const group = '/sys/fs/cgroup' + image.cgroup;
      const fields = ['memory.max', 'memory.swap.max', 'memory.current', 'memory.peak',
        'memory.events', 'memory.swap.current', 'pids.max', 'pids.events', 'cpu.max'];
      return { group, ...Object.fromEntries(fields.map(name => [name, fs.readFileSync(path.join(group, name), 'utf8').trim()])),
        processLimits: fs.readFileSync('/proc/self/limits', 'utf8'),
        noNewPrivileges: Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^NoNewPrivs:\s+(\d+)/m)?.[1]) };
    },
    publicReader: readExactFinalizerContinuation,
  };
}
export function createFinalizerPlan(output, evidence, supervisionPin, io = createFinalizerIO()) {
  assert.equal(output, FINALIZER_TARGET); evidencePath(evidence);
  assert(!io.exists(evidence), 'EVIDENCE_NOT_FRESH');
  const sources = Object.entries(expectedSources).map(([name, sha256]) =>
    io.pin(path.join(workspace, 'scripts', name), { sha256, maximum: 1024 * 1024 }));
  sources.push(io.pin(self, { maximum: 1024 * 1024 }));
  const metadata = Object.fromEntries(Object.entries(metadataNames).map(([role, name]) =>
    [role, io.pin(path.join(output, name), { maximum: FINALIZER_LIMITS.manifestBytes, privateFile: true })]));
  assert.equal(metadata.executor.sha256, expectedSources['audit-vue3-materialized-exports.mjs']);
  const manifest = io.read(metadata.manifest);
  const token = digest(evidence).slice(0, 32);
  const plan = { schema: 'aibiz-verified-static-finalizer-v2', receiptProtocol: FINALIZER_RECEIPT_PROTOCOL, output, evidence,
    units: staticFinalizerUnits(manifest), metadata,
    supervision: io.pin(supervisionPin.file, { ...supervisionPin, privateFile: true }),
    sources, auditSource: sources[0], observer: sources[1], wrapper: sources.at(-1),
    node: io.pin(nodeRole.file, nodeRole), systemctl: io.pin(systemctlRole.file, systemctlRole),
    allocationUnit: 'aibiz-l02-finalizer-wrapper-' + token + '.service',
    verificationUnit: 'aibiz-l02-finalizer-verifier-' + token + '.service',
    limits: FINALIZER_LIMITS, range: FINALIZER_RANGE, nativeAcceptance: false,
    executionAuthority: 'EXPLICIT_SEPARATE_ROOT_GRANT_REQUIRED',
    observerMode: 'read-only-after-independent-cleanup',
  };
  validateFinalizerMetadata(plan, readPlanData(plan, io));
  return plan;
}
function readPlanData(plan, io) {
  return { ...Object.fromEntries(Object.entries(plan.metadata).filter(([role]) => !['ledger', 'executor', 'r11Plan'].includes(role))
    .map(([role, row]) => [role, io.read(row)])), supervision: io.read(plan.supervision) };
}
export function admitFinalizerPlan(plan, io = createFinalizerIO()) {
  assert.equal(plan.schema, 'aibiz-verified-static-finalizer-v2');
  assert.equal(plan.receiptProtocol, FINALIZER_RECEIPT_PROTOCOL);
  same(plan.limits, FINALIZER_LIMITS); same(plan.range, FINALIZER_RANGE);
  assert.equal(plan.nativeAcceptance, false);
  assert.equal(plan.observerMode, 'read-only-after-independent-cleanup');
  evidencePath(plan.evidence);
  io.assertPrivate(plan.output);
  assert.equal(plan.output, FINALIZER_TARGET);
  const allocationToken = digest(plan.evidence).slice(0, 32);
  assert.equal(plan.allocationUnit, 'aibiz-l02-finalizer-wrapper-' + allocationToken + '.service');
  assert.equal(plan.verificationUnit, 'aibiz-l02-finalizer-verifier-' + allocationToken + '.service');
  assert.equal(plan.wrapper.file, self); assert.equal(plan.auditSource.file, path.join(workspace, 'scripts/audit-vue3-materialized-exports.mjs'));
  assert.equal(plan.observer.file, path.join(workspace, 'scripts/observe-static-finalizer-native-calls.mjs'));
  same(plan.node, nodeRole); same(plan.systemctl, systemctlRole);
  const expectedNames = [...Object.keys(expectedSources).map(name => path.join(workspace, 'scripts', name)), self];
  same(plan.sources.map(row => row.file), expectedNames);
  for (const row of plan.sources) { assertPinRole(row, 1024 * 1024); io.pin(row.file, row); }
  for (const row of [plan.node, plan.systemctl]) { assertPinRole(row, 256 * 1024 ** 2); io.pin(row.file, row); }
  for (const [name, sha256] of Object.entries(expectedSources)) {
    assert.equal(plan.sources.find(row => row.file === path.join(workspace, 'scripts', name)).sha256, sha256);
  }
  same(plan.auditSource, plan.sources[0]); same(plan.observer, plan.sources[1]); same(plan.wrapper, plan.sources.at(-1));
  for (const [role, name] of Object.entries(metadataNames)) {
    assertPinRole(plan.metadata[role], FINALIZER_LIMITS.manifestBytes);
    assert.equal(plan.metadata[role]?.file, path.join(plan.output, name));
    io.pin(plan.metadata[role].file, { ...plan.metadata[role], maximum: FINALIZER_LIMITS.manifestBytes, privateFile: true });
  }
  assert.equal(plan.metadata.executor.sha256, expectedSources['audit-vue3-materialized-exports.mjs']);
  assertPinRole(plan.supervision, FINALIZER_LIMITS.manifestBytes);
  io.pin(plan.supervision.file, plan.supervision);
  const data = readPlanData(plan, io), authority = validateFinalizerMetadata(plan, data);
  return { data, authority };
}
export function assertFinalizerAllocation(plan, image, kernel, verification = false) {
  const unit = verification ? plan.verificationUnit : plan.allocationUnit;
  assert.match(unit, /^aibiz-l02-finalizer-(?:wrapper|verifier)-[a-f0-9]{32}\.service$/);
  assert(image && !image.incomplete && image.exe === plan.node.file
    && image.cgroup?.endsWith('/' + unit), 'EXACT_FINALIZER_ALLOCATION_REQUIRED');
  assert.equal(Number(kernel['memory.max']), FINALIZER_LIMITS.aggregateBytes);
  assert.equal(Number(kernel['memory.swap.max']), 0);
  assert.equal(Number(kernel['pids.max']), FINALIZER_LIMITS.tasks);
  const [quota, period] = String(kernel['cpu.max']).split(/\s+/).map(Number);
  assert(quota === 2 * period && period > 0, 'ALLOCATION_CPU_BOUND');
  assert.equal(kernel.noNewPrivileges, 1);
  assert.match(kernel.processLimits, /^Max core file size\s+0\s+0\s+/m);
}
export function checkFinalizerResources(plan, root, processes, kernel, observer, verification = false) {
  assertFinalizerAllocation(plan, observer, kernel, verification);
  assert(observer.hwmKiB <= (verification ? FINALIZER_LIMITS.finalizerKiB : FINALIZER_LIMITS.observerKiB), 'OBSERVER_HWM_BOUND');
  assert((observer.children ?? []).every(pid => pid === root?.pid), 'UNRELATED_OBSERVER_CHILD');
  assert(Number(kernel['memory.peak']) <= FINALIZER_LIMITS.aggregateBytes
    && Number(kernel['memory.swap.current']) === 0, 'FINALIZER_AGGREGATE_OR_SWAP_BOUND');
  assert(!/^(?:oom|oom_kill|oom_group_kill)\s+[1-9]/m.test(kernel['memory.events']), 'FINALIZER_CGROUP_OOM');
  assert(!/^max\s+[1-9]/m.test(kernel['pids.events']), 'FINALIZER_CGROUP_TASK_BOUND');
  if (root) {
    assert(root.exe === plan.node.file && root.cgroup === observer.cgroup, 'FINALIZER_ROOT_PROCESS_DRIFT');
    assert(root.hwmKiB <= FINALIZER_LIMITS.finalizerKiB && root.children.length <= 1, 'FINALIZER_HWM_OR_PARALLEL_CHILD');
  }
  assert(processes.length <= 1, 'FINALIZER_PARALLEL_NATIVE_CHILD');
  for (const row of processes) {
    assert(root && row.parentPid === root.pid && row.cgroup === root.cgroup
      && row.exe === '/usr/bin/systemctl' && row.children.length === 0, 'UNRELATED_FINALIZER_PROCESS');
    assert(row.hwmKiB <= FINALIZER_LIMITS.otherKiB);
    assert(plan.units.includes(row.argv?.[3])); same(row.argv.slice(1), staticFinalizerShowArgs(row.argv[3]));
  }
  const sampledRssKiB = observer.rssKiB + (root?.rssKiB ?? 0) + processes.reduce((sum, row) => sum + row.rssKiB, 0);
  assert(sampledRssKiB * 1024 <= FINALIZER_LIMITS.aggregateBytes, 'SAMPLED_AGGREGATE_BOUND');
  return { kernel, sampledRssKiB, nativeImages: processes, nativeIdentityCoverage: 'actually sampled live images only' };
}
export function finalizerDescriptor(plan, cleanup) {
  assert.equal(cleanup.independentlyObserved, true);
  return {
    schema: 'aibiz-static-finalizer-native-observer-v1',
    mode: 'read-only-after-independent-cleanup', cleanupIndependentlyVerified: true,
    observer: plan.observer, auditSource: plan.auditSource, systemctl: plan.systemctl,
    wrapper: plan.wrapper, execArgv: ['--max-old-space-size=96', '--import', plan.observer.file, '--import', plan.wrapper.file],
    output: plan.output, manifestSha256: plan.metadata.manifest.sha256, units: plan.units,
    traceFile: path.join(plan.evidence, 'native-calls.private.jsonl'),
    guardFile: path.join(plan.evidence, 'execve-guard.private.jsonl'),
    independentCleanupReceipt: path.join(plan.evidence, 'cleanup-before.private.json'),
  };
}
export function signalOwnedFinalizer(plan, first, current, observerPid, killGroup) {
  if (!current) return { signaled: false, alreadyAbsent: true };
  assert(first && current.pid === first.pid && current.startTicks === first.startTicks
    && current.exe === plan.node.file && current.parentPid === observerPid
    && current.processGroup === current.pid && current.cgroup === first.cgroup, 'OWN_FINALIZER_SIGNAL_WITHHELD');
  killGroup(current.pid);
  return { signaled: true, pid: current.pid, startTicks: current.startTicks, exe: current.exe, signal: 'SIGKILL' };
}
function publishProvisionalFinalizerResult(plan, phase, result, io) {
  const primary = phase === 'run' ? 'run-result.private.json' : 'verification-result.private.json';
  const fallback = phase === 'run' ? 'run-recording-failure.private.json' : 'verification-recording-failure.private.json';
  result.receipt = null;
  const write = name => {
    const saved = { ...result, status: provisionalStatus, intendedStatus: result.status,
      publication: { protocol: FINALIZER_RECEIPT_PROTOCOL, phase, completion: closeRequirement } };
    const expected = { file: path.join(plan.evidence, name), bytes: Buffer.byteLength(encode(saved)), sha256: digest(encode(saved)) };
    const pin = io.write(plan.evidence, name, saved);
    same(pin, expected);
    io.pin(pin.file, { ...pin, maximum: FINALIZER_LIMITS.receiptBytes, privateFile: true });
    return pin;
  };
  try { result.receipt = write(primary); }
  catch (error) {
    result.status = 'FAILED';
    result.recordingFailures.push({ stage: primary, ...errorData(error) });
    try { result.receipt = write(fallback); }
    catch (secondary) { result.recordingFailures.push({ stage: fallback, ...errorData(secondary) }); }
  }
}
function readProvisionalFinalizerResult(plan, phase, expected, io) {
  assert(expected && /^[a-f0-9]{64}$/.test(expected.sha256), 'EXACT_PHASE_RECEIPT_PIN_REQUIRED');
  const names = phase === 'run' ? ['run-result.private.json', 'run-recording-failure.private.json']
    : ['verification-result.private.json', 'verification-recording-failure.private.json'];
  assert.equal(path.dirname(expected.file), plan.evidence);
  assert(names.includes(path.basename(expected.file)), 'EXACT_PHASE_RECEIPT_ROLE_REQUIRED');
  const pin = io.pin(expected.file, { ...expected, maximum: FINALIZER_LIMITS.receiptBytes, privateFile: true });
  const value = io.read(pin, FINALIZER_LIMITS.receiptBytes);
  assert.equal(value.schema, phase === 'run' ? 'aibiz-static-finalizer-run-v2' : 'aibiz-static-finalizer-verification-v2');
  assert.equal(value.status, provisionalStatus, 'PROVISIONAL_RECEIPT_PROTOCOL_REQUIRED');
  same(value.publication, { protocol: FINALIZER_RECEIPT_PROTOCOL, phase, completion: closeRequirement });
  assert.equal(value.receipt, null, 'DURABLE_RECEIPT_CANNOT_ACK_ITS_OWN_PUBLICATION');
  assert.equal(value.output, plan.output); assert.equal(value.planSha256, digest(encode(plan)));
  return { pin, value };
}
export function finalizerCLIMessage(plan, mode, result) {
  return { schema: 'aibiz-static-finalizer-cli-v2', receiptProtocol: FINALIZER_RECEIPT_PROTOCOL,
    mode, planSha256: digest(encode(plan)), status: result.status,
    producer: mode === '--run' ? result.observer : result.verifier,
    originalOutcome: result.outcome ?? result.originalOutcome ?? null,
    failure: result.failure ?? result.primaryFailure ?? null,
    recordingFailures: result.recordingFailures,
    receipt: result.receipt ?? null, completion: closeRequirement,
    nativeAcceptance: false, parentAccepted: false };
}
function closedFinalizerImage(original, io) {
  assert(original && Number.isInteger(original.pid) && original.pid > 0
    && /^\d+$/.test(String(original.startTicks)) && path.isAbsolute(original.exe), 'ORIGINAL_CLOSE_IDENTITY_REQUIRED');
  const current = io.image(original.pid);
  assert(!current || /^\d+$/.test(String(current.startTicks)), 'ORIGINAL_CLOSE_IDENTITY_UNAVAILABLE');
  assert(!current || String(current.startTicks) !== String(original.startTicks), 'ORIGINAL_HANDOFF_IDENTITY_STILL_LIVE');
  return { pid: original.pid, startTicks: original.startTicks, exe: original.exe, current, exited: true };
}
function finalizerPhaseArguments(plan, phase, references = {}) {
  const values = { '--plan': path.join(plan.evidence, 'plan.private.json'), '--plan-sha256': digest(encode(plan)) };
  if (phase === 'verify') Object.assign(values, {
    '--run-receipt': references.run.file, '--run-sha256': references.run.sha256,
    '--producer-handoff': references.producerHandoff.file, '--producer-handoff-sha256': references.producerHandoff.sha256,
  });
  return values;
}
export function validateFinalizerCloseHandoff(plan, phase, expected, receipt, io, references = {}) {
  assert(['run', 'verify'].includes(phase), 'EXACT_HANDOFF_PHASE_REQUIRED');
  assert(expected && /^[a-f0-9]{64}$/.test(expected.sha256), 'EXTERNAL_ORIGINAL_CLOSE_HANDOFF_REQUIRED');
  const role = phase === 'run' ? 'producer' : 'verifier';
  assert.equal(expected.file, path.join(plan.evidence, role + '-close.private.json'), 'EXACT_EXTERNAL_HANDOFF_ROLE_REQUIRED');
  const pin = io.pin(expected.file, { ...expected, maximum: FINALIZER_LIMITS.receiptBytes, privateFile: true });
  const handoff = io.read(pin, FINALIZER_LIMITS.receiptBytes);
  assert.equal(handoff.schema, 'aibiz-static-finalizer-external-close-v2');
  assert.equal(handoff.protocol, FINALIZER_RECEIPT_PROTOCOL);
  assert.equal(handoff.phase, phase); assert.equal(handoff.output, plan.output);
  assert.equal(handoff.planSha256, digest(encode(plan)));
  same(handoff.receipt, receipt.pin);
  assert(handoff.execution?.closeObserved === true && handoff.execution.code === 0
    && handoff.execution.signal === null && handoff.execution.launchError === null, 'ORIGINAL_PRODUCER_CLOSE_FAILED');
  assert(handoff.primaryFailure === null && handoff.resourceFailure === null
    && Array.isArray(handoff.recordingFailures) && handoff.recordingFailures.length === 0, 'EXTERNAL_HANDOFF_FAILED');
  const producer = phase === 'run' ? receipt.value.observer : receipt.value.verifier;
  for (const key of ['pid', 'startTicks', 'exe', 'argv', 'cgroup'])
    same(handoff.execution.image?.[key], producer?.[key]);
  assert(producer.exe === plan.node.file && !producer.incomplete, 'EXACT_HANDOFF_EXECUTABLE_REQUIRED');
  const heap = phase === 'run' ? 48 : 96, unit = phase === 'run' ? plan.allocationUnit : plan.verificationUnit;
  assert(producer.cgroup?.endsWith('/' + unit), 'EXACT_HANDOFF_ALLOCATION_REQUIRED');
  same(producer.argv.slice(0, 4), [plan.node.file, '--max-old-space-size=' + heap, '--max-semi-space-size=4', plan.wrapper.file]);
  const parsed = parseVerifiedFinalizerArguments(producer.argv.slice(4));
  assert.equal(parsed.mode, phase === 'run' ? '--run' : '--verify');
  same(parsed.values, finalizerPhaseArguments(plan, phase, references));
  same(handoff.execution.command, { executable: plan.node.file, args: producer.argv.slice(1) });
  const exits = [closedFinalizerImage(producer, io)];
  assert(handoff.supervisor && handoff.supervisor.pid !== producer.pid
    && handoff.supervisor.pid !== io.selfPid, 'INDEPENDENT_CLOSE_SUPERVISOR_REQUIRED');
  exits.push(closedFinalizerImage(handoff.supervisor, io));
  const group = '/sys/fs/cgroup' + producer.cgroup;
  assert(!io.exists(group), 'ORIGINAL_PRODUCER_ALLOCATION_STILL_EXISTS');
  for (const name of ['stdout', 'stderr']) {
    const stream = handoff.streams?.[name];
    assertPinRole(stream, FINALIZER_LIMITS.streamBytes);
    assert.equal(stream.file, path.join(plan.evidence, role + '-cli.' + name + '.private.log'));
    io.pin(stream.file, { ...stream, maximum: FINALIZER_LIMITS.streamBytes, privateFile: true });
  }
  const stdout = io.raw(handoff.streams.stdout.file, FINALIZER_LIMITS.receiptBytes);
  assert.equal(stdout.length, handoff.streams.stdout.bytes);
  assert.equal(digest(stdout), handoff.streams.stdout.sha256, 'ORIGINAL_CLI_STDOUT_DRIFT');
  const message = JSON.parse(stdout.toString('utf8'));
  const intended = phase === 'run' ? runSuccess : verificationSuccess;
  assert.equal(receipt.value.intendedStatus, intended, 'ORIGINAL_PRODUCER_RESULT_FAILED');
  assert(Array.isArray(receipt.value.recordingFailures) && receipt.value.recordingFailures.length === 0,
    'ORIGINAL_PRODUCER_RECORDING_FAILED');
  same(message, finalizerCLIMessage(plan, phase === 'run' ? '--run' : '--verify',
    { ...receipt.value, status: intended, receipt: receipt.pin }));
  assert.equal(message.failure, null, 'ORIGINAL_CLI_RESULT_FAILED');
  return { pin, originalExecution: handoff.execution, streams: handoff.streams, exits,
    authority: 'externally pinned independent original close/streams; no file-only completion claim' };
}
export async function runVerifiedStaticFinalizer(plan, io = createFinalizerIO()) {
  evidencePath(plan.evidence); io.assertPrivate(plan.evidence);
  assert(!io.exists(path.join(plan.evidence, 'run-intent.private.json')), 'FINALIZER_ATTEMPT_ALREADY_CONSUMED');
  const began = io.now(), deadline = began + FINALIZER_LIMITS.wholeMs;
  const result = { schema: 'aibiz-static-finalizer-run-v2', status: 'FAILED', output: plan.output,
    planSha256: digest(encode(plan)), observer: io.image(io.selfPid),
    outcome: { pid: null, code: null, signal: null, closeObserved: false, launchError: null },
    admissionFailure: null, primaryFailure: null, callbackFailure: null, resourceFailure: null,
    cleanupFailure: null, traceFailure: null, guardFailure: null, recordingFailures: [],
    inputFailure: null, nativeAcceptance: false, certification: 'INDEPENDENT_PUBLIC_VERIFICATION_REQUIRED',
    sampledIdentities: [], sampleCount: 0, sampledNativeIdentityCompletenessClaimed: false };
  const logs = {}, lengths = { stdout: 0, stderr: 0, samples: 0 }, observed = new Map();
  const writtenBytes = { stdout: 0, stderr: 0, samples: 0 }, remainders = { stdout: [], stderr: [], samples: [] };
  const prefixHashes = Object.fromEntries(['stdout', 'stderr', 'samples'].map(name => [name, createHash('sha256')]));
  const broken = new Set();
  let authority, child, first, timer, interval, descriptor, descriptorPin, closing, restoreSignals;
  const remember = row => {
    if (!row) return;
    const key = row.pid + ':' + row.startTicks, previous = observed.get(key);
    if (previous) previous.last = row; else observed.set(key, { first: row, last: row });
  };
  const stop = () => {
    if (!child?.pid || result.outcome.closeObserved) return;
    try { result.termination = signalOwnedFinalizer(plan, first, io.image(child.pid), io.selfPid, io.killGroup); }
    catch (error) { result.cleanupFailure ??= errorData(error); }
  };
  const recordChunk = (name, chunk, maximum) => {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    const available = Math.max(0, maximum - lengths[name]);
    lengths[name] += data.length;
    let offset = 0, end = Math.min(data.length, available);
    prefixHashes[name].update(data.subarray(0, end));
    if (broken.has(name)) {
      if (end) remainders[name].push(Buffer.from(data.subarray(0, end)));
      offset = end;
    }
    try {
      while (offset < end) {
        const written = logs[name].write(data.subarray(offset, end));
        assert(written > 0, 'LOG_WRITE_ZERO'); offset += written; writtenBytes[name] += written;
      }
    } catch (error) {
      broken.add(name);
      if (offset < end) remainders[name].push(Buffer.from(data.subarray(offset, end)));
      result.recordingFailures.push({ stream: name, writtenBeforeError: offset, ...errorData(error) });
      result.callbackFailure ??= { code: 'RECORDER_CALLBACK_FAILED', stream: name };
      stop();
    }
    if (lengths[name] > maximum) {
      result.resourceFailure ??= { code: 'FINALIZER_STREAM_BOUND', stream: name, observedBytes: lengths[name], maximum };
      stop();
    }
  };
  const sample = () => {
    try {
      assert(io.now() < deadline, 'WHOLE_FINALIZER_DEADLINE');
      const observer = io.image(io.selfPid), root = child?.pid ? io.image(child.pid) : null;
      if (root) {
        assert(!root.incomplete); first ??= root; remember(root);
        assert(root.startTicks === first.startTicks && root.processGroup === root.pid, 'FINALIZER_PID_DRIFT');
      }
      const descendants = (root?.children ?? []).map(pid => io.image(pid)).filter(Boolean);
      descendants.forEach(remember);
      const kernel = io.kernel(observer);
      const resources = checkFinalizerResources(plan, root, descendants, kernel, observer);
      assert(io.diskBytes(plan.evidence) <= FINALIZER_LIMITS.evidenceBytes, 'FINALIZER_EVIDENCE_BOUND');
      result.lastResources = resources; result.sampleCount++;
      if (logs.samples) recordChunk('samples', encode({ atMs: io.now() - began, ...resources }),
        FINALIZER_LIMITS.sampleBytes);
    } catch (error) { result.resourceFailure ??= errorData(error); stop(); }
  };
  restoreSignals = io.onSignal(signal => {
    result.resourceFailure ??= { code: 'EXTERNAL_FINALIZER_INTERRUPT', signal }; stop();
  });
  try {
    io.write(plan.evidence, 'run-intent.private.json', { planSha256: result.planSha256, output: plan.output,
      observer: result.observer, atMs: io.wall(), noAutomaticRetry: true });
    ({ authority } = admitFinalizerPlan(plan, io));
    try { checkFinalizerResources(plan, null, [], io.kernel(result.observer), result.observer); }
    catch (error) { result.resourceFailure = errorData(error); throw error; }
    for (const name of ['final.private.json', 'audit-final.private.json', 'continuation-final.private.json',
      'continuation-final-failure.private.json', 'audit-final-failure.private.json'])
      assert(!io.exists(path.join(plan.output, name)), 'FINALIZER_OUTPUT_COLLISION: ' + name);
    result.cleanupBefore = observeFinalizerCleanup(authority, io);
    io.write(plan.evidence, 'cleanup-before.private.json', result.cleanupBefore);
    descriptor = finalizerDescriptor(plan, result.cleanupBefore);
    descriptorPin = io.write(plan.evidence, 'descriptor.private.json', descriptor, 65536);
    result.descriptor = descriptorPin;
    for (const name of ['stdout', 'stderr', 'samples'])
      logs[name] = io.openLog(path.join(plan.evidence, name + '.private.log'));
    assert(io.now() < deadline - FINALIZER_LIMITS.cleanupReserveMs, 'FINALIZER_PREFLIGHT_DEADLINE');
    const args = [...descriptor.execArgv, plan.auditSource.file, '--finalize', plan.output];
    result.command = { executable: plan.node.file, args, shell: false };
    child = io.spawn(plan.node.file, args, {
      cwd: workspace, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...io.env, NODE_OPTIONS: '', AIBIZ_STATIC_FINALIZER_WRAPPER_GUARD: '1',
        AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR: descriptorPin.file,
        AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR_SHA256: descriptorPin.sha256 },
    });
    result.outcome.pid = child.pid ?? null;
    closing = new Promise(resolve => {
      child.once('error', error => { result.outcome.launchError = errorData(error); });
      child.once('close', (code, signal) => {
        result.outcome.code = code; result.outcome.signal = signal;
        result.outcome.closeObserved = true; resolve();
      });
    });
    first = child.pid ? io.image(child.pid) : null; remember(first);
    child.stdout.on('data', data => recordChunk('stdout', data, FINALIZER_LIMITS.streamBytes));
    child.stderr.on('data', data => recordChunk('stderr', data, FINALIZER_LIMITS.streamBytes));
    timer = io.timer(() => {
      result.resourceFailure ??= { code: 'FINALIZER_WORK_DEADLINE_WITH_CLEANUP_RESERVE' }; stop();
    }, Math.max(1, deadline - FINALIZER_LIMITS.cleanupReserveMs - io.now()));
    interval = io.interval(sample, FINALIZER_LIMITS.sampleMs);
    await closing;
    io.clearTimer(timer); timer = null; io.clearInterval(interval); interval = null;
    if (result.outcome.code !== 0 || result.outcome.signal !== null || result.outcome.launchError)
      result.primaryFailure = { code: 'SUPPORTED_FINALIZER_FAILED', original: { ...result.outcome } };
    sample();
  } catch (error) {
    if (!child) result.admissionFailure = errorData(error);
    else result.callbackFailure ??= errorData(error);
    stop();
    if (closing && !result.outcome.closeObserved) await closing;
  } finally {
    restoreSignals?.();
    if (timer) io.clearTimer(timer);
    if (interval) io.clearInterval(interval);
    if (result.outcome.closeObserved && (result.outcome.code !== 0 || result.outcome.signal !== null || result.outcome.launchError))
      result.primaryFailure ??= { code: 'SUPPORTED_FINALIZER_FAILED', original: { ...result.outcome } };
    for (const [name, log] of Object.entries(logs)) {
      try { log.close(); result[name] = io.pin(path.join(plan.evidence, name + '.private.log')); }
      catch (error) { result.recordingFailures.push({ stream: name, ...errorData(error) }); }
    }
    result.streamEvidence = {};
    for (const name of Object.keys(logs)) {
      const maximum = name === 'samples' ? FINALIZER_LIMITS.sampleBytes : FINALIZER_LIMITS.streamBytes;
      const prefixSha256 = prefixHashes[name].digest('hex');
      const record = { observedBytes: lengths[name], primaryPrefixBytes: writtenBytes[name],
        retainedPrefixBytes: Math.min(maximum, lengths[name]), retainedPrefixSha256: prefixSha256,
        truncatedAtBound: lengths[name] > maximum, storageVerified: false };
      result.streamEvidence[name] = record;
      try {
        if (remainders[name].length) record.unwrittenRemainder = io.write(plan.evidence,
          name + '-recorder-remainder.private.bin', Buffer.concat(remainders[name]), maximum);
        const primary = io.raw(path.join(plan.evidence, name + '.private.log'), maximum);
        const suffix = record.unwrittenRemainder ? io.raw(record.unwrittenRemainder.file, maximum) : Buffer.alloc(0);
        assert.equal(primary.length, writtenBytes[name]);
        assert.equal(primary.length + suffix.length, record.retainedPrefixBytes);
        assert.equal(digest(Buffer.concat([primary, suffix])), prefixSha256, 'RECORDED_STREAM_CONTENT_DRIFT');
        record.storageVerified = true;
      } catch (error) { result.recordingFailures.push({ stream: name, stage: 'stream-preservation', ...errorData(error) }); }
    }
    result.observedStreamBytes = lengths;
    if (authority) {
      try { result.cleanupAfter = observeFinalizerCleanup(authority, io); }
      catch (error) { result.cleanupFailure ??= errorData(error); }
    }
    if (descriptorPin) {
      try {
        const raw = io.raw(descriptor.traceFile, FINALIZER_LIMITS.traceBytes);
        result.nativeTracePin = { file: descriptor.traceFile, bytes: raw.length, sha256: digest(raw) };
        result.trace = verifyFinalizerTrace(raw, descriptorPin, plan.units, result.outcome);
        assert(result.trace.policyComplete && result.trace.nativeSucceeded, 'FINALIZER_NATIVE_POLICY_OR_OUTCOME_FAILED');
      } catch (error) { result.traceFailure = errorData(error); }
      try {
        const raw = io.raw(descriptor.guardFile, FINALIZER_LIMITS.guardBytes);
        result.guardTracePin = { file: descriptor.guardFile, bytes: raw.length, sha256: digest(raw) };
        result.guard = verifyFinalizerGuard(raw, result.outcome, plan.node.file);
        if (result.guard.last.hwmKiB > FINALIZER_LIMITS.finalizerKiB)
          result.resourceFailure ??= { code: 'FINALIZER_SELF_HWM_BOUND', image: result.guard.last };
        assert(result.guard.complete, 'FINALIZER_GUARD_REFUSAL_OR_RESOURCE');
        validateFinalizerSelfIdentity(plan, result.observer, result.outcome, result.guard);
        if (first) assert.equal(first.startTicks, result.guard.first.startTicks);
        first ??= result.guard.first;
      } catch (error) { result.guardFailure = errorData(error); }
    }
    result.finalizerIdentity = first ?? null;
    result.sampledIdentities = [...observed.values()].map(row => {
      const current = io.image(row.first.pid);
      return { ...row, exited: !current || current.startTicks !== row.first.startTicks };
    });
    if (result.sampledIdentities.some(row => !row.exited))
      result.cleanupFailure ??= { code: 'SAMPLED_FINALIZER_IDENTITY_STILL_LIVE' };
    if (authority) {
      try { admitFinalizerPlan(plan, io); }
      catch (error) { result.inputFailure = errorData(error); }
      try {
        const kernel = io.kernel(io.image(io.selfPid));
        result.finalKernel = kernel;
        checkFinalizerResources(plan, null, [], kernel, io.image(io.selfPid));
      } catch (error) { result.resourceFailure ??= errorData(error); }
    }
    result.elapsedMs = io.now() - began;
    if (result.elapsedMs >= FINALIZER_LIMITS.wholeMs) result.resourceFailure ??= { code: 'WHOLE_FINALIZER_DEADLINE' };
    const failures = ['admissionFailure', 'primaryFailure', 'callbackFailure', 'resourceFailure',
      'cleanupFailure', 'traceFailure', 'guardFailure', 'inputFailure'];
    if (!failures.some(key => result[key]) && result.recordingFailures.length === 0
        && result.outcome.closeObserved && first) result.status = runSuccess;
    result.observerFinal = io.image(io.selfPid); result.observerExitRequiresIndependentVerification = true;
    try {
      result.resourceReceipt = io.write(plan.evidence, 'resource-summary.private.json', {
        limits: FINALIZER_LIMITS, elapsedMs: result.elapsedMs, finalKernel: result.finalKernel ?? null,
        observer: result.observer, observerFinal: result.observerFinal,
        finalizer: first ?? null, finalizerFinal: result.guard?.last ?? null,
        sampleCount: result.sampleCount, sampledIdentities: result.sampledIdentities.length,
        resourceFailure: result.resourceFailure, nativeIdentityCompletenessClaimed: false,
        aggregateKernelCountsAllDescendantsIncludingUnsampledShortCalls: true,
        zeroMemoryMaxEventsClaimed: false,
      }, FINALIZER_LIMITS.resourceReceiptBytes);
    } catch (error) {
      result.status = 'FAILED'; result.recordingFailures.push({ stage: 'resource-summary', ...errorData(error) });
    }
    publishProvisionalFinalizerResult(plan, 'run', result, io);
  }
  return result;
}
export function verifyFinalizerCertificate(plan, authority, io, nativeTrace, outcome) {
  assert(outcome.code === 0 && outcome.signal === null && outcome.closeObserved && !outcome.launchError);
  assert(nativeTrace.policyComplete && nativeTrace.nativeSucceeded, 'NATIVE_TRACE_NOT_ACCEPTABLE');
  const load = name => {
    const pin = io.pin(path.join(plan.output, name), { maximum: FINALIZER_LIMITS.manifestBytes, privateFile: true });
    return { pin, value: io.read(pin) };
  };
  const owned = load('final.private.json'), generic = load('audit-final.private.json');
  const final = load('continuation-final.private.json'), state = load('segment-state.private.json');
  const { manifest, controller, basis } = authority;
  assert(owned.value.compileAccepted === false && owned.value.allOwnedUnitsProcessesExited === true);
  same(owned.value.originalController, plan.metadata.controller);
  same(owned.value.originalExecution, controller.execution);
  for (const key of ['primaryFailure', 'resourceViolation', 'originalCleanupFailure']) assert(!owned.value[key], 'ORIGINAL_AUDIT_FAILED');
  assert(controller.execution.code === 0 && controller.execution.signal === null && !controller.execution.timedOut);
  const rawImages = [...Object.values(controller.processImages ?? {}), controller.controllerImage, manifest.launcherImage];
  same(owned.value.cleanupSpecification, { units: authority.units, groups: authority.groups, images: rawImages });
  const cleanup = owned.value.cleanup;
  assert(cleanup.exactUnitsUnloaded && cleanup.exactCgroupsAbsent && cleanup.allRecordedProcessImagesExited
    && cleanup.originalHistoricalCleanupFlagsUsedAsEvidence === false);
  assert(Number.isInteger(cleanup.attempts) && cleanup.attempts >= 1 && cleanup.attempts <= 200);
  assert.equal(cleanup.observations.length, cleanup.attempts);
  const inspections = cleanup.observations.flatMap(row => {
    same(row.units.map(unit => unit.unit), authority.units);
    return row.units;
  });
  assert.equal(nativeTrace.native.length, inspections.length, 'UNTRACED_FINALIZER_NATIVE_CALL');
  for (const [index, unit] of inspections.entries()) {
    const call = nativeTrace.native[index];
    assert.equal(call.start.args[2], unit.unit);
    assert(call.result?.pid && !call.result.errorCode && call.result.signal === null);
    const text = Object.entries(unit.state).map(([key, value]) => key + '=' + value).join('\n') + '\n';
    assert.equal(digest(text), call.result.stdoutSha256, 'NATIVE_STDOUT_CLEANUP_RECEIPT_DRIFT');
    assert.equal(Buffer.byteLength(text), call.result.stdoutBytes);
    assert(unit.state.MainPID === '0' && unit.state.ControlGroup === '' &&
      unit.state.LoadState === 'not-found' && unit.state.ActiveState === 'inactive', 'FINALIZER_UNIT_NOT_ABSENT');
  }
  assert(owned.value.inputStability.stable);
  assert.equal(owned.value.inputStability.files, manifest.files.length);
  assert.equal(owned.value.inputStability.immutableSources, manifest.sources.length);
  assert.equal(owned.value.inputStability.filesFingerprint, digest(JSON.stringify(manifest.files)));
  assert.equal(owned.value.inputStability.sourcesFingerprint, digest(JSON.stringify(manifest.sources)));
  same(generic.value.cleanup, owned.pin);
  assert(generic.value.inputStability.stable && generic.value.allOwnedUnitsProcessesExited);
  assert.equal(generic.value.compileAccepted, false); assert.equal(generic.value.staticProofComplete, false);
  same(final.value.cleanup, generic.pin); same(final.value.protocol, manifest.continuation);
  same(final.value.state, state.pin); same(final.value.history, generic.value.phaseHistory);
  assert(final.value.history.integrity && final.value.history.complete && final.value.history.successfulTerminal);
  assert(final.value.segmentComplete && final.value.nativeSuccess);
  same(final.value.nativeExecution, controller.execution);
  for (const field of ['compileAccepted', 'successfulCompilation', 'providerAcceptance', 'browserAcceptance', 'adopted', 'staticProofComplete'])
    assert.equal(final.value[field], false, 'UNAUTHORIZED_ACCEPTANCE_FIELD: ' + field);
  assert.equal(final.value.resolved, null);
  assert(!final.value.originalPrimaryFailure && !final.value.originalResourceViolation);
  assert(final.value.inputs.stable && final.value.inputs.complete && Number.isInteger(final.value.inputs.records)
    && final.value.inputs.records > 0);
  same(final.value.inputs.ledger, plan.metadata.ledger);
  same(final.value.inputs.runtime.expected, manifest.node);
  assert(final.value.inputs.runtime.stable && final.value.inputs.runtime.records === 1);
  assert.equal(final.value.inputs.assets.records + 1, final.value.inputs.records);
  assert.equal(final.value.inputs.runtime.bytesHashed, manifest.node.bytes);
  for (const field of ['segment', 'nextBatch', 'nextSegment']) {
    assert.equal(final.value[field], FINALIZER_RANGE[field]); assert.equal(state.value[field], FINALIZER_RANGE[field]);
  }
  assert.equal(state.value.facts.length, FINALIZER_RANGE.facts);
  assert.equal(state.value.batches.length, FINALIZER_RANGE.batches);
  assert(state.value.facts.every((row, index) => row.index === index));
  assert(state.value.batches.every((row, index) => row.batch === index));
  same(state.value.protocol, manifest.continuation);
  const supervisor = io.read(plan.supervision);
  assert(supervisor.execution.code === 0 && supervisor.execution.signal === null
    && !supervisor.primaryFailure && !supervisor.resourceFailure && supervisor.recordingFailures.length === 0,
  'EXECUTION_SUPERVISION_FAILED');
  same(basis.data.plan.nextBatch, final.value.nextBatch);
  return { final: final.pin, owned: owned.pin, generic: generic.pin, state: state.pin, certificate: final.value };
}
export async function verifyStaticFinalizerResult(plan, io = createFinalizerIO(), expectedRunSha256,
  runReceiptFile = path.join(plan.evidence, 'run-result.private.json'), producerHandoff) {
  assert.match(expectedRunSha256, /^[a-f0-9]{64}$/, 'EXACT_RUN_RECEIPT_PIN_REQUIRED');
  assert.equal(path.dirname(runReceiptFile), plan.evidence);
  assert(['run-result.private.json', 'run-recording-failure.private.json'].includes(path.basename(runReceiptFile)),
    'EXACT_RUN_RECEIPT_ROLE_REQUIRED');
  io.assertPrivate(plan.evidence);
  for (const name of ['verification-result.private.json', 'verification-recording-failure.private.json'])
    assert(!io.exists(path.join(plan.evidence, name)), 'VERIFICATION_RECEIPT_IMMUTABLE');
  const began = io.now();
  const result = { schema: 'aibiz-static-finalizer-verification-v2', status: 'FAILED',
    output: plan.output, planSha256: digest(encode(plan)), nativeAcceptance: false,
    parentAccepted: false, staticProofComplete: false, compileAccepted: false,
    originalOutcome: null, runFailures: null, cleanupFailure: null, traceFailure: null,
    certificateFailure: null, resourceFailure: null, recordingFailures: [],
    verifier: io.image(io.selfPid), verifierExitRequiresExternalObservation: true };
  result.expectedRunReceipt = { file: runReceiptFile, sha256: expectedRunSha256 };
  let authority, run, checked;
  try {
    ({ authority } = admitFinalizerPlan(plan, io));
    try { checkFinalizerResources(plan, null, [], io.kernel(result.verifier), result.verifier, true); }
    catch (error) { result.resourceFailure = errorData(error); throw error; }
    const original = readProvisionalFinalizerResult(plan, 'run', { file: runReceiptFile, sha256: expectedRunSha256 }, io);
    run = original.value; result.originalRun = original.pin;
    result.originalOutcome = run.outcome;
    result.runFailures = Object.fromEntries(['admissionFailure', 'primaryFailure', 'callbackFailure', 'resourceFailure',
      'cleanupFailure', 'traceFailure', 'guardFailure', 'inputFailure', 'recordingFailures'].map(key => [key, run[key]]));
    result.producerHandoff = validateFinalizerCloseHandoff(plan, 'run', producerHandoff, original, io);
    assert.equal(run.resourceReceipt?.file, path.join(plan.evidence, 'resource-summary.private.json'));
    io.pin(run.resourceReceipt.file, { ...run.resourceReceipt, maximum: FINALIZER_LIMITS.resourceReceiptBytes });
    const resourceSummary = io.read(run.resourceReceipt, FINALIZER_LIMITS.resourceReceiptBytes);
    same(resourceSummary.finalKernel, run.finalKernel ?? null);
    assert(run.observer && run.observer.pid !== io.selfPid);
    const identities = [run.observer, ...(run.sampledIdentities ?? []).map(row => row.first),
      ...(run.finalizerIdentity ? [run.finalizerIdentity] : [])];
    result.recordedExits = identities.map(original => {
      const current = io.image(original.pid);
      assert(!current || current.startTicks !== original.startTicks, 'RUN_RECORDED_IDENTITY_STILL_LIVE');
      return { pid: original.pid, startTicks: original.startTicks, exe: original.exe, exited: true };
    });
    assert(run.finalKernel?.group && run.finalKernel.group.endsWith('/' + plan.allocationUnit));
    assert(!io.exists(run.finalKernel.group), 'FINALIZER_ALLOCATION_CGROUP_STILL_EXISTS');
    result.cleanupBeforeVerification = observeFinalizerCleanup(authority, io);
    for (const name of ['stdout', 'stderr', 'samples']) {
      assert.equal(run[name]?.file, path.join(plan.evidence, name + '.private.log'));
      io.pin(run[name].file, { ...run[name], maximum: FINALIZER_LIMITS.streamBytes });
      assert(run.streamEvidence[name].storageVerified && !run.streamEvidence[name].truncatedAtBound);
      assert.equal(run.streamEvidence[name].retainedPrefixSha256, run[name].sha256);
      assert.equal(run.streamEvidence[name].retainedPrefixBytes, run[name].bytes);
    }
    assert.equal(run.descriptor.file, path.join(plan.evidence, 'descriptor.private.json'));
    const descriptor = io.read(run.descriptor, 65536);
    same(descriptor, finalizerDescriptor(plan, { independentlyObserved: true }));
    let trace, guard;
    try {
      assert.equal(run.nativeTracePin.file, descriptor.traceFile);
      assert.equal(run.guardTracePin.file, descriptor.guardFile);
      io.pin(run.nativeTracePin.file, { ...run.nativeTracePin, maximum: FINALIZER_LIMITS.traceBytes });
      io.pin(run.guardTracePin.file, { ...run.guardTracePin, maximum: FINALIZER_LIMITS.guardBytes });
      trace = verifyFinalizerTrace(io.raw(descriptor.traceFile, FINALIZER_LIMITS.traceBytes),
        run.descriptor, plan.units, run.outcome);
      guard = verifyFinalizerGuard(io.raw(descriptor.guardFile, FINALIZER_LIMITS.guardBytes), run.outcome, plan.node.file);
      assert(trace.policyComplete && trace.nativeSucceeded && guard.complete);
      same(trace, run.trace); same(guard, run.guard);
      validateFinalizerSelfIdentity(plan, run.observer, run.outcome, guard);
      assert.equal(guard.first.pid, run.outcome.pid);
      result.nativeTrace = trace; result.execveGuard = guard;
    } catch (error) { result.traceFailure = errorData(error); throw error; }
    assert(run.intendedStatus === runSuccess
      && !Object.entries(result.runFailures).some(([key, value]) => key === 'recordingFailures' ? value?.length : value),
    'ORIGINAL_RUN_NOT_SUCCESSFUL');
    try {
      checked = verifyFinalizerCertificate(plan, authority, io, trace, run.outcome);
      same(JSON.parse(io.raw(run.stdout.file, FINALIZER_LIMITS.streamBytes).toString('utf8')), checked.certificate);
      const resumed = await io.publicReader(plan);
      same(resumed.finalPin, checked.final); same(resumed.statePin, checked.state);
      same(resumed.genericPin, checked.generic); same(resumed.ownedPin, checked.owned);
      same(resumed.final, checked.certificate); same(resumed.manifest, authority.manifest);
      same(resumed.basis.plan, authority.basis.data.plan);
      assert.equal(resumed.state.facts.length, FINALIZER_RANGE.facts);
      assert.equal(resumed.state.batches.length, FINALIZER_RANGE.batches);
      result.publicVerification = { scope: 'complete continuationExpectedReference, exact predecessor load and public continuationResume',
        final: resumed.finalPin, state: resumed.statePin, generic: resumed.genericPin, owned: resumed.ownedPin,
        reconstructionSha256: resumed.reconstructionSha256, inputs: resumed.final.inputs,
        facts: resumed.state.facts.length, batches: resumed.state.batches.length,
        nextBatch: resumed.state.nextBatch, nextSegment: resumed.state.nextSegment,
        staticProofComplete: false, compileAccepted: false, parentAccepted: false };
    } catch (error) { result.certificateFailure = errorData(error); throw error; }
    result.cleanupAfterVerification = observeFinalizerCleanup(authority, io);
    admitFinalizerPlan(plan, io);
    const current = io.image(io.selfPid), kernel = io.kernel(current);
    try { checkFinalizerResources(plan, null, [], kernel, current, true); }
    catch (error) { result.resourceFailure = errorData(error); throw error; }
    result.kernel = kernel; result.verifierFinal = current;
    assert(io.now() - began < FINALIZER_LIMITS.wholeMs, 'INDEPENDENT_VERIFICATION_DEADLINE');
    result.status = verificationSuccess;
  } catch (error) {
    result.failure = errorData(error);
    if (error.cleanupEvidence) result.cleanupFailure = errorData(error);
  } finally {
    result.elapsedMs = io.now() - began;
    if (result.elapsedMs >= FINALIZER_LIMITS.wholeMs) {
      result.status = 'FAILED'; result.resourceFailure = { code: 'INDEPENDENT_VERIFICATION_DEADLINE' };
    }
    publishProvisionalFinalizerResult(plan, 'verify', result, io);
  }
  return result;
}
export function consumeVerifiedStaticFinalizer(plan, references, io = createFinalizerIO()) {
  admitFinalizerPlan(plan, io);
  const original = readProvisionalFinalizerResult(plan, 'run', references.run, io);
  const producer = validateFinalizerCloseHandoff(plan, 'run', references.producerHandoff, original, io);
  for (const [key, name, maximum] of [
    ['resourceReceipt', 'resource-summary.private.json', FINALIZER_LIMITS.resourceReceiptBytes],
    ['stdout', 'stdout.private.log', FINALIZER_LIMITS.streamBytes],
    ['stderr', 'stderr.private.log', FINALIZER_LIMITS.streamBytes],
    ['samples', 'samples.private.log', FINALIZER_LIMITS.sampleBytes],
    ['descriptor', 'descriptor.private.json', 65536],
    ['nativeTracePin', 'native-calls.private.jsonl', FINALIZER_LIMITS.traceBytes],
    ['guardTracePin', 'execve-guard.private.jsonl', FINALIZER_LIMITS.guardBytes],
  ]) {
    const row = original.value[key];
    assert.equal(row?.file, path.join(plan.evidence, name), 'EXACT_CONSUMER_RUN_EVIDENCE_REQUIRED');
    io.pin(row.file, { ...row, maximum, privateFile: true });
  }
  const verification = readProvisionalFinalizerResult(plan, 'verify', references.verification, io);
  const value = verification.value;
  same(value.originalRun, original.pin);
  same(value.producerHandoff.pin, producer.pin);
  const verifier = validateFinalizerCloseHandoff(plan, 'verify', references.verifierHandoff, verification, io,
    { run: original.pin, producerHandoff: producer.pin });
  assert.equal(value.intendedStatus, verificationSuccess);
  for (const key of ['failure', 'cleanupFailure', 'traceFailure', 'certificateFailure', 'resourceFailure'])
    assert(!value[key], 'VERIFICATION_FAILURE_CANNOT_BE_CONSUMED');
  assert(value.recordingFailures.length === 0 && value.publicVerification, 'VERIFICATION_NOT_COMPLETE');
  for (const key of ['nativeAcceptance', 'parentAccepted', 'staticProofComplete', 'compileAccepted'])
    assert.equal(value[key], false, 'UNAUTHORIZED_CONSUMER_ACCEPTANCE_FIELD');
  for (const row of Object.values(value.publicVerification).filter(row => row?.file && row?.sha256))
    io.pin(row.file, { ...row, maximum: FINALIZER_LIMITS.manifestBytes, privateFile: true });
  return { schema: 'aibiz-static-finalizer-consumption-v2',
    status: 'FINITE_SEGMENT_EVIDENCE_ELIGIBLE_AFTER_CONSUMER_CLOSE',
    receiptProtocol: FINALIZER_RECEIPT_PROTOCOL, originalRun: original.pin,
    verification: verification.pin, producerHandoff: producer.pin, verifierHandoff: verifier.pin,
    publicVerification: value.publicVerification, originalOutcome: value.originalOutcome,
    nativeAcceptance: false, parentAccepted: false, staticProofComplete: false, compileAccepted: false,
    durableAcceptanceReceiptPublished: false,
    completion: 'CALLER_MUST_OBSERVE_THIS_READONLY_CONSUMER_RETURN_AND_ORIGINAL_EXIT0' };
}
export function parseVerifiedFinalizerArguments(args) {
  const [mode, ...rest] = args;
  assert(['--prepare', '--run', '--verify', '--consume'].includes(mode), 'EXPLICIT_FINALIZER_MODE_REQUIRED');
  const pairs = {};
  assert(rest.length % 2 === 0);
  for (let index = 0; index < rest.length; index += 2) {
    const name = rest[index], value = rest[index + 1];
    assert(name.startsWith('--') && value && !Object.hasOwn(pairs, name), 'DUPLICATE_OR_MISSING_ARGUMENT');
    pairs[name] = value;
  }
  const expected = mode === '--prepare' ? ['--output', '--evidence', '--supervision', '--supervision-sha256']
    : mode === '--run' ? ['--plan', '--plan-sha256']
      : ['--plan', '--plan-sha256', '--run-receipt', '--run-sha256', '--producer-handoff', '--producer-handoff-sha256',
        ...(mode === '--consume' ? ['--verification-receipt', '--verification-sha256',
          '--verifier-handoff', '--verifier-handoff-sha256'] : [])];
  same(Object.keys(pairs).sort(), expected.sort());
  for (const [key, value] of Object.entries(pairs)) {
    if (key.endsWith('sha256')) assert.match(value, /^[a-f0-9]{64}$/);
    else assert.equal(path.resolve(value), value, 'ABSOLUTE_CANONICAL_ARGUMENT_REQUIRED');
  }
  return { mode, values: pairs };
}
export async function runVerifiedFinalizerCLI(args, io = createFinalizerIO(),
  runtime = { execArgv: process.execArgv, env: process.env }) {
  assert(!runtime.env.NODE_OPTIONS?.trim(), 'UNREVIEWED_NODE_OPTIONS');
  const { mode, values } = parseVerifiedFinalizerArguments(args);
  const heap = ['--verify', '--consume'].includes(mode) ? 96 : 48;
  same(runtime.execArgv, ['--max-old-space-size=' + heap, '--max-semi-space-size=4']);
  if (mode === '--prepare') {
    const plan = createFinalizerPlan(values['--output'], values['--evidence'],
      { file: values['--supervision'], sha256: values['--supervision-sha256'] }, io);
    io.createEvidence(plan.evidence);
    const pin = io.write(plan.evidence, 'plan.private.json', plan);
    return { exitCode: 0, message: { preparedOnly: true, plan: pin, executionAuthorized: false,
      allocationUnit: plan.allocationUnit, verificationUnit: plan.verificationUnit } };
  }
  const planPin = io.pin(values['--plan'], { sha256: values['--plan-sha256'],
    maximum: 1024 * 1024, privateFile: true });
  const plan = io.read(planPin, 1024 * 1024);
  assert.equal(digest(encode(plan)), values['--plan-sha256'], 'CANONICAL_PLAN_SERIALIZATION_REQUIRED');
  assert.equal(values['--plan'], path.join(plan.evidence, 'plan.private.json'));
  const producerHandoff = { file: values['--producer-handoff'], sha256: values['--producer-handoff-sha256'] };
  if (mode === '--consume') {
    const result = consumeVerifiedStaticFinalizer(plan, {
      run: { file: values['--run-receipt'], sha256: values['--run-sha256'] }, producerHandoff,
      verification: { file: values['--verification-receipt'], sha256: values['--verification-sha256'] },
      verifierHandoff: { file: values['--verifier-handoff'], sha256: values['--verifier-handoff-sha256'] },
    }, io);
    return { exitCode: 0, result, message: result };
  }
  const result = mode === '--run' ? await runVerifiedStaticFinalizer(plan, io)
    : await verifyStaticFinalizerResult(plan, io, values['--run-sha256'], values['--run-receipt'], producerHandoff);
  const passed = result.status === (mode === '--run' ? runSuccess : verificationSuccess) && result.receipt !== null;
  return { exitCode: passed ? 0 : 2, result, message: finalizerCLIMessage(plan, mode, result) };
}
if (process.env.AIBIZ_STATIC_FINALIZER_WRAPPER_GUARD === '1') guardPreload();
if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  runVerifiedFinalizerCLI(process.argv.slice(2)).then(result => {
    process.exitCode = result.exitCode;
    console.log(JSON.stringify(result.message));
  }).catch(error => { console.error(error.stack); process.exitCode = 2; });
}
