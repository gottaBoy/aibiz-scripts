#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import {
  FINALIZER_LIMITS, FINALIZER_TOOL_PINS, FINALIZER_RECEIPT_PROTOCOL,
  readStableFinalizerFile, finalizerProcessImage, admitFinalizerPlan,
  parseVerifiedFinalizerArguments, finalizerCLIMessage,
  validateFinalizerCloseHandoff, consumeVerifiedStaticFinalizer, createFinalizerIO,
} from './run-verified-static-finalizer.mjs';

const self = fileURLToPath(import.meta.url), workspace = path.resolve(path.dirname(self), '..');
const wrapper = path.join(workspace, 'scripts/run-verified-static-finalizer.mjs');
const wrapperSha256 = 'bfb7307da05f48a3a936c9cfb99db203cbd2b86ae14832670c19b3b9322fc66b';
const encode = value => JSON.stringify(value, null, 2) + '\n';
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (a, b) => assert.deepEqual(a, b);
const prefix = 'AIBIZ_STATIC_CLOSE_CHANNEL ';
const tickets = new WeakSet();
export const STATIC_CLOSE_LIMITS = Object.freeze({
  wholeMs: 90000, reserveMs: 15000, ackMs: 5000, sampleMs: 100,
  aggregateBytes: 768 * 1024 ** 2, collectorUnitBytes: 192 * 1024 ** 2,
  rootKiB: 64 * 1024, collectorKiB: 128 * 1024, innerKiB: 96 * 1024,
  tasks: 96, streamBytes: 4 * 1024 ** 2, channelBytes: 65536,
  samplesBytes: 4 * 1024 ** 2, receiptBytes: 1024 * 1024, evidenceBytes: 16 * 1024 ** 2,
  managerMs: 2000, cleanupMs: 5000, queries: 128, cleanupAttempts: 6,
});
export const STATIC_CLOSE_MANAGER = Object.freeze({ file: '/usr/bin/systemd-run', bytes: 68256,
  sha256: '0253595d482ea0aa9c4bf2e58080e9615bc59a51e29dbe1cebd14145b92bd8fc' });
const properties = ['Id', 'LoadState', 'ActiveState', 'MainPID', 'ControlGroup', 'InvocationID', 'Description', 'Result'];
const messageError = error => ({ code: String(error.code ?? error.name ?? 'ERROR'),
  message: String(error.message ?? error).slice(0, 4096),
  ...(error.staticCloseResourceFailure ? { category: 'resource' } : {}),
  ...(error.managerObservation ? { managerObservation: error.managerObservation } : {}) });
const rootArgs = (r, grant) => ['--launch', '--request', r.file, '--request-sha256', r.sha256,
  '--grant', grant.file, '--grant-sha256', grant.sha256];
const collectArgs = (r, grant) => ['--collect', '--request', r.file, '--request-sha256', r.sha256,
  '--grant', grant.file, '--grant-sha256', grant.sha256];
const innerArgs = r => ['--inner', '--request', r.file, '--request-sha256', r.sha256];
const nodeArgs = (heap, args) => ['--max-old-space-size=' + heap, '--max-semi-space-size=4', self, ...args];
const exactIdentity = (a, b) => {
  assert(a && b && !a.incomplete && !b.incomplete, 'LIVE_IDENTITY_UNAVAILABLE');
  for (const key of ['pid', 'startTicks', 'exe', 'argv', 'cgroup']) same(a[key], b[key]);
};
function privatePath(directory) {
  assert.equal(path.resolve(directory), directory);
  assert.equal(path.dirname(directory), path.join(workspace, '.artifacts'));
  assert.match(path.basename(directory), /^static-close-collector-20261206-[a-z0-9-]{8,80}$/);
}
function pinCheck(io, row, maximum = STATIC_CLOSE_LIMITS.receiptBytes) {
  assert(row && path.resolve(row.file) === row.file && /^[a-f0-9]{64}$/.test(row.sha256), 'EXACT_PRIVATE_PIN_REQUIRED');
  return io.pin(row.file, { ...row, maximum, privateFile: true });
}
function readPin(io, row, maximum) { return io.read(pinCheck(io, row, maximum), maximum); }
function published(io, directory, name, value, maximum = STATIC_CLOSE_LIMITS.receiptBytes) {
  const raw = Buffer.isBuffer(value) || typeof value === 'string' ? value : encode(value);
  const expected = { file: path.join(directory, name), bytes: Buffer.byteLength(raw), sha256: hash(raw) };
  assert(expected.bytes <= maximum, 'COLLECTOR_PUBLICATION_BOUND');
  const pin = io.write(directory, name, value, maximum);
  same(pin, expected); pinCheck(io, pin, maximum); return pin;
}
function fresh(io, file) { assert(!io.exists(file), 'FRESH_EXCLUSIVE_ROLE_REQUIRED: ' + file); }
function deadline(io, at) {
  try { assert(io.now() < at, 'COLLECTOR_MONOTONIC_DEADLINE'); }
  catch (error) { error.staticCloseResourceFailure = true; throw error; }
}
function exited(io, original) {
  assert(original && /^[1-9]\d*$/.test(String(original.pid)) && /^\d+$/.test(String(original.startTicks)));
  const current = io.image(original.pid);
  assert(!current || /^\d+$/.test(String(current.startTicks)), 'EXIT_IDENTITY_UNAVAILABLE');
  assert(!current || String(current.startTicks) !== String(original.startTicks), 'RECORDED_IDENTITY_STILL_LIVE');
  return { original, current, exited: true };
}
export function staticClosePhaseArguments(phase, plan, planPin, references) {
  assert(['run', 'verify', 'consume'].includes(phase), 'EXACT_COLLECTOR_PHASE_REQUIRED');
  const args = ['--' + phase, '--plan', planPin.file, '--plan-sha256', planPin.sha256];
  const expected = phase === 'run' ? [] : phase === 'verify' ? ['run', 'producerHandoff']
    : ['run', 'producerHandoff', 'verification', 'verifierHandoff'];
  same(Object.keys(references).sort(), [...expected].sort());
  const flags = { run: ['--run-receipt', '--run-sha256'], producerHandoff: ['--producer-handoff', '--producer-handoff-sha256'],
    verification: ['--verification-receipt', '--verification-sha256'], verifierHandoff: ['--verifier-handoff', '--verifier-handoff-sha256'] };
  const names = { producerHandoff: ['producer-close.private.json'], verifierHandoff: ['verifier-close.private.json'],
    run: ['run-result.private.json', 'run-recording-failure.private.json'],
    verification: ['verification-result.private.json', 'verification-recording-failure.private.json'] };
  for (const role of expected) {
    const row = references[role];
    assert(row && /^[a-f0-9]{64}$/.test(row.sha256));
    assert.equal(path.dirname(row.file), plan.evidence);
    assert(names[role].includes(path.basename(row.file)), 'EXACT_PHASE_REFERENCE_ROLE_REQUIRED');
    args.push(flags[role][0], row.file, flags[role][1], row.sha256);
  }
  const parsed = parseVerifiedFinalizerArguments(args);
  assert.equal(parsed.mode, '--' + phase);
  return args;
}
export function buildStaticCloseRequest({ phase, plan: planPin, evidence, references = {}, token }, io = createStaticCloseIO()) {
  privatePath(evidence); fresh(io, evidence);
  assert.match(token, /^[a-f0-9]{32}$/);
  const actualPlan = pinCheck(io, planPin), plan = io.read(actualPlan);
  assert.equal(actualPlan.file, path.join(plan.evidence, 'plan.private.json'));
  assert.equal(hash(encode(plan)), actualPlan.sha256, 'CANONICAL_WRAPPER_PLAN_REQUIRED');
  io.pin(wrapper, { sha256: wrapperSha256, maximum: 1024 * 1024 });
  admitFinalizerPlan(plan, io);
  const args = staticClosePhaseArguments(phase, plan, actualPlan, references);
  const request = { schema: 'aibiz-static-close-collector-request-v1', phase, evidence, token, plan: actualPlan,
    references: Object.fromEntries(Object.entries(references).map(([role, row]) => [role, pinCheck(io, row)])),
    collector: io.pin(self, { maximum: 1024 * 1024 }), wrapper: io.pin(wrapper, { sha256: wrapperSha256, maximum: 1024 * 1024 }),
    node: FINALIZER_TOOL_PINS.node, systemctl: FINALIZER_TOOL_PINS.systemctl, manager: STATIC_CLOSE_MANAGER,
    slice: 'aibiz-static-close-' + token + '.slice', collectorUnit: 'aibiz-static-close-collector-' + token + '.service',
    collectorDescription: 'aibiz-static-close-collector-' + token,
    unit: phase === 'run' ? plan.allocationUnit : phase === 'verify' ? plan.verificationUnit
      : 'aibiz-static-close-consumer-' + token + '.service',
    description: 'aibiz-static-close-' + phase + '-' + token, limits: STATIC_CLOSE_LIMITS,
    command: { executable: plan.node.file, args: ['--max-old-space-size=' + (phase === 'run' ? 48 : 96),
      '--max-semi-space-size=4', wrapper, ...args] }, rootGrantRequired: true, nativeAcceptance: false };
  for (const row of [request.node, request.systemctl, request.manager]) io.pin(row.file, { ...row, maximum: 256 * 1024 ** 2 });
  return request;
}
export function admitStaticCloseRequest(request, io = createStaticCloseIO()) {
  privatePath(request.evidence); io.assertPrivate(request.evidence);
  assert.equal(request.schema, 'aibiz-static-close-collector-request-v1');
  assert(request.rootGrantRequired === true && request.nativeAcceptance === false);
  same(request.limits, STATIC_CLOSE_LIMITS);
  assert.match(request.token, /^[a-f0-9]{32}$/);
  assert.equal(request.slice, 'aibiz-static-close-' + request.token + '.slice');
  assert.equal(request.collectorUnit, 'aibiz-static-close-collector-' + request.token + '.service');
  assert.equal(request.collectorDescription, 'aibiz-static-close-collector-' + request.token);
  assert.equal(request.description, 'aibiz-static-close-' + request.phase + '-' + request.token);
  assert.equal(request.collector.file, self); assert.equal(request.wrapper.file, wrapper);
  assert.equal(request.wrapper.sha256, wrapperSha256);
  for (const row of [request.collector, request.wrapper]) io.pin(row.file, { ...row, maximum: 1024 * 1024 });
  same(request.node, FINALIZER_TOOL_PINS.node); same(request.systemctl, FINALIZER_TOOL_PINS.systemctl);
  same(request.manager, STATIC_CLOSE_MANAGER);
  for (const row of [request.node, request.systemctl, request.manager]) io.pin(row.file, { ...row, maximum: 256 * 1024 ** 2 });
  const plan = readPin(io, request.plan);
  assert.equal(request.plan.file, path.join(plan.evidence, 'plan.private.json'));
  assert.equal(hash(encode(plan)), request.plan.sha256);
  admitFinalizerPlan(plan, io);
  for (const row of Object.values(request.references)) pinCheck(io, row);
  const args = staticClosePhaseArguments(request.phase, plan, request.plan, request.references);
  same(request.command, { executable: plan.node.file, args: ['--max-old-space-size=' + (request.phase === 'run' ? 48 : 96),
    '--max-semi-space-size=4', wrapper, ...args] });
  assert.equal(request.unit, request.phase === 'run' ? plan.allocationUnit : request.phase === 'verify' ? plan.verificationUnit
    : 'aibiz-static-close-consumer-' + request.token + '.service');
  return plan;
}
export function staticCloseManagerArgs(unit) {
  return ['--user', 'show', unit, ...properties.map(name => '--property=' + name)];
}
export function parseStaticCloseUnit(result, unit) {
  try {
    assert(!result.error && result.signal === null && [0, 1].includes(result.status), 'MANAGER_QUERY_FAILED');
    assert(Buffer.byteLength(result.stdout) <= 65536 && Buffer.byteLength(result.stderr) <= 65536);
    const state = {};
    for (const line of result.stdout.trim().split('\n')) {
      const at = line.indexOf('=');
      assert(at > 0 && !Object.hasOwn(state, line.slice(0, at)), 'MANAGER_QUERY_FORMAT');
      state[line.slice(0, at)] = line.slice(at + 1);
    }
    same(Object.keys(state).sort(), [...properties].sort()); assert.equal(state.Id, unit); return state;
  } catch (error) {
    const stdout = Buffer.from(result.stdout ?? ''), stderr = Buffer.from(result.stderr ?? '');
    error.managerObservation = { unit, result: { ...result,
      stdout: stdout.subarray(0, 65536).toString('utf8'), stderr: stderr.subarray(0, 65536).toString('utf8'),
      stdoutBytes: stdout.length, stderrBytes: stderr.length,
      stdoutSha256: hash(stdout), stderrSha256: hash(stderr),
      rawTruncated: stdout.length > 65536 || stderr.length > 65536 } };
    throw error;
  }
}
export function staticCloseUnitAbsent(state) {
  return state.LoadState === 'not-found' && state.ActiveState === 'inactive' && state.MainPID === '0'
    && state.ControlGroup === '' && state.InvocationID === '';
}
function managerIdentity(request, state, image, collector = false) {
  const unit = collector ? request.collectorUnit : request.unit;
  assert(state.Id === unit && state.Description === (collector ? request.collectorDescription : request.description)
    && state.LoadState === 'loaded' && ['active', 'activating'].includes(state.ActiveState)
    && /^[a-f0-9]{32}$/.test(state.InvocationID) && state.MainPID === String(image?.pid), 'EXACT_LIVE_MANAGER_INVOCATION_REQUIRED');
  assert(image && !image.incomplete && image.exe === request.node.file && /^\d+$/.test(image.startTicks)
    && image.cgroup === state.ControlGroup && path.posix.normalize(image.cgroup) === image.cgroup
    && image.cgroup.startsWith('/user.slice/') && image.cgroup.endsWith('/' + request.slice + '/' + unit),
  'EXACT_LIVE_MANAGER_IMAGE_REQUIRED');
}
export function staticCloseSignedPacket(key, payload) {
  assert.match(key, /^[a-f0-9]{64}$/);
  return { payload, mac: createHmac('sha256', Buffer.from(key, 'hex')).update(JSON.stringify(payload)).digest('hex') };
}
export function verifyStaticClosePacket(key, packet, stage, requestPin) {
  same(Object.keys(packet).sort(), ['mac', 'payload']);
  assert.match(packet.mac, /^[a-f0-9]{64}$/);
  const expected = Buffer.from(staticCloseSignedPacket(key, packet.payload).mac, 'hex');
  assert(timingSafeEqual(expected, Buffer.from(packet.mac, 'hex')), 'DEDICATED_LAUNCH_CHANNEL_AUTHENTICATION');
  assert(packet.payload.contract === 'aibiz-static-close-channel-v1' && packet.payload.stage === stage
    && packet.payload.requestSha256 === requestPin.sha256 && packet.payload.keyId === hash(key), 'LAUNCH_PACKET_ROLE');
  return packet.payload;
}
function packetPayload(stage, requestPin, key, values) {
  return { contract: 'aibiz-static-close-channel-v1', stage, requestSha256: requestPin.sha256, keyId: hash(key), ...values };
}
export function authorizeStaticCloseStart(request, requestPin, channel, packet, state, live, io) {
  deadline(io, channel.deadline);
  assert(!channel.closed && !channel.error && !channel.ticket && channel.waiter, 'ORIGINAL_LAUNCH_CHANNEL_REQUIRED');
  exactIdentity(channel.waiter, io.image(channel.waiter.pid));
  const payload = verifyStaticClosePacket(channel.key, packet, 'inner-start', requestPin);
  exactIdentity(payload.identity, live); managerIdentity(request, state, live);
  same(live.argv, [request.node.file, ...nodeArgs(32, innerArgs(requestPin))]);
  assert.equal(payload.invocation, state.InvocationID);
  assert.equal(payload.deadline, channel.deadline);
  same(io.query(request.unit).state, state); exactIdentity(live, io.image(live.pid));
  const ticket = Object.freeze({ unit: request.unit, description: request.description, invocation: state.InvocationID,
    group: state.ControlGroup, main: live, requestSha256: requestPin.sha256,
    waiter: channel.waiter, keyId: hash(channel.key) });
  tickets.add(ticket); channel.ticket = ticket;
  // A genuine late start may authorize cleanup, while the work ACK must still refuse.
  deadline(io, channel.ackDeadline);
  return ticket;
}
export function staticCloseCleanupDecision(request, ticket, state, live) {
  if (staticCloseUnitAbsent(state)) return { action: 'none', absent: true };
  if (!ticket || !tickets.has(ticket)) return { action: 'withhold', reason: 'NO_AUTHENTICATED_ORIGINAL_LAUNCH' };
  if (state.Id !== request.unit || state.Description !== ticket.description || state.InvocationID !== ticket.invocation
    || state.ControlGroup && state.ControlGroup !== ticket.group)
    return { action: 'withhold', reason: 'ORIGINAL_INVOCATION_CHANGED' };
  if (state.MainPID !== '0') {
    try { exactIdentity(ticket.main, live); }
    catch { return { action: 'withhold', reason: 'ORIGINAL_MAIN_IDENTITY_CHANGED' }; }
    if (state.MainPID !== String(ticket.main.pid)) return { action: 'withhold', reason: 'MAIN_PID_CHANGED' };
  }
  if (['active', 'activating', 'deactivating'].includes(state.ActiveState)) return { action: 'stop' };
  if (state.MainPID === '0' && state.ActiveState === 'failed' && state.ControlGroup === ticket.group)
    return { action: 'stop' };
  if (state.MainPID === '0' && state.ActiveState === 'failed') return { action: 'reset-failed' };
  return { action: 'withhold', reason: 'UNEXPECTED_ORIGINAL_UNIT_STATE' };
}
export function checkStaticCloseKernel(kernel, memory) {
  try {
    assert.equal(Number(kernel['memory.max']), memory);
    assert.equal(Number(kernel['memory.swap.max']), 0);
    assert.equal(Number(kernel['pids.max']), STATIC_CLOSE_LIMITS.tasks);
    const [quota, period] = kernel['cpu.max'].split(/\s+/).map(Number);
    assert(period > 0 && quota === 2 * period, 'KERNEL_CPU_BOUND');
    assert(Number(kernel['memory.current']) <= memory && Number(kernel['memory.peak']) <= memory
      && Number(kernel['memory.swap.current']) === 0, 'KERNEL_MEMORY_OR_SWAP_BOUND');
    assert(!/^(?:oom|oom_kill|oom_group_kill)\s+[1-9]/m.test(kernel['memory.events']), 'ORIGINAL_KERNEL_OOM');
    assert(!/^max\s+[1-9]/m.test(kernel['pids.events']), 'ORIGINAL_KERNEL_TASK_EVENT');
  } catch (error) { error.staticCloseResourceFailure = true; throw error; }
}
function ownProcessLimits(io, maximumKiB) {
  try {
    const image = io.image(io.pid);
    assert(image && !image.incomplete && image.hwmKiB <= maximumKiB, 'COLLECTOR_PROCESS_HWM_OR_IDENTITY');
    const limits = io.processLimits();
    assert(limits.noNewPrivileges === 1); assert.match(limits.core, /^Max core file size\s+0\s+0\s+/m);
    return image;
  } catch (error) { error.staticCloseResourceFailure = true; throw error; }
}
function checkAllocation(request, root, io) {
  const group = '/sys/fs/cgroup' + path.posix.dirname(root.cgroup);
  assert(group.endsWith('/' + request.slice));
  const kernel = io.kernel(group); checkStaticCloseKernel(kernel, STATIC_CLOSE_LIMITS.aggregateBytes);
  const own = io.kernel('/sys/fs/cgroup' + root.cgroup);
  checkStaticCloseKernel(own, STATIC_CLOSE_LIMITS.collectorUnitBytes);
  return { group, kernel, own, memoryMaxEventsRetained: true, unsampledChildrenCountedByAncestor: true };
}
export function staticCloseServiceArgs(request, requestPin, seconds) {
  assert(Number.isInteger(seconds) && seconds > 0 && seconds <= 75, 'REMAINING_PHASE_DEADLINE');
  return ['--user', '--unit=' + request.unit, '--slice=' + request.slice, '--description=' + request.description,
    '--wait', '--pipe', '--service-type=exec',
    '--property=MemoryMax=' + STATIC_CLOSE_LIMITS.aggregateBytes, '--property=MemorySwapMax=0',
    '--property=CPUQuota=200%', '--property=TasksMax=96', '--property=LimitCORE=0',
    '--property=NoNewPrivileges=yes', '--property=KillMode=control-group',
    '--property=RuntimeMaxSec=' + seconds, '--property=TimeoutStopSec=5', '--property=UMask=0077',
    '--setenv=NODE_OPTIONS=', '--setenv=NODE_PATH=', '--setenv=AIBIZ_STATIC_FINALIZER_WRAPPER_GUARD=',
    '--setenv=AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR=', '--working-directory=' + workspace,
    request.node.file, ...nodeArgs(32, innerArgs(requestPin))];
}
function makeCapture(io, directory, basename, failures) {
  const handles = {}, observed = { stdout: 0, stderr: 0 }, stored = { stdout: 0, stderr: 0 };
  const hashes = { stdout: createHash('sha256'), stderr: createHash('sha256') };
  const remainder = { stdout: [], stderr: [] }, broken = new Set();
  try {
    for (const name of ['stdout', 'stderr']) handles[name] = io.openLog(path.join(directory, basename + '.' + name + '.private.log'));
  } catch (error) {
    for (const handle of Object.values(handles)) {
      try { handle.close(); } catch (closing) { failures.push(messageError(closing)); }
    }
    throw error;
  }
  return {
    feed(name, chunk) {
      const data = Buffer.from(chunk), available = Math.max(0, STATIC_CLOSE_LIMITS.streamBytes - observed[name]);
      observed[name] += data.length; const kept = data.subarray(0, available); let at = 0;
      hashes[name].update(kept);
      if (broken.has(name)) { remainder[name].push(Buffer.from(kept)); at = kept.length; }
      try {
        while (at < kept.length) {
          const n = handles[name].write(kept.subarray(at)); assert(n > 0); at += n; stored[name] += n;
        }
      } catch (error) {
        broken.add(name); if (at < kept.length) remainder[name].push(Buffer.from(kept.subarray(at)));
        failures.push({ stream: name, ...messageError(error) });
      }
      if (observed[name] > STATIC_CLOSE_LIMITS.streamBytes)
        failures.push({ stream: name, code: 'RAW_STREAM_BOUND', observedBytes: observed[name] });
    },
    finish() {
      const streams = {}, expectations = {};
      for (const name of ['stdout', 'stderr']) {
        const expected = { prefixBytes: Math.min(observed[name], STATIC_CLOSE_LIMITS.streamBytes),
          prefixSha256: hashes[name].digest('hex'), truncatedAtBound: observed[name] > STATIC_CLOSE_LIMITS.streamBytes,
          storageVerified: false };
        expectations[name] = expected;
        try { handles[name].close(); } catch (error) { failures.push({ stream: name, ...messageError(error) }); }
        try {
          const file = path.join(directory, basename + '.' + name + '.private.log');
          streams[name] = io.pin(file, { maximum: STATIC_CLOSE_LIMITS.streamBytes, privateFile: true });
          assert.equal(streams[name].bytes, stored[name]);
          if (remainder[name].length) expected.unwrittenRemainder = published(io, directory,
            basename + '.' + name + '.unwritten.private.bin', Buffer.concat(remainder[name]), STATIC_CLOSE_LIMITS.streamBytes);
          const primary = io.raw(file, STATIC_CLOSE_LIMITS.streamBytes);
          const suffix = expected.unwrittenRemainder
            ? io.raw(expected.unwrittenRemainder.file, STATIC_CLOSE_LIMITS.streamBytes) : Buffer.alloc(0);
          assert.equal(primary.length + suffix.length, expected.prefixBytes);
          assert.equal(createHash('sha256').update(primary).update(suffix).digest('hex'),
            expected.prefixSha256, 'ORIGINAL_RAW_CAPTURE_BYTES_DRIFT');
          expected.storageVerified = true;
        } catch (error) { failures.push({ stream: name, ...messageError(error) }); }
      }
      return { streams, observed, stored, expectations, complete: failures.length === 0
        && Object.values(expectations).every(row => row.storageVerified && !row.truncatedAtBound) };
    },
  };
}
async function waitClose(child, outcome) {
  return new Promise(resolve => {
    child.once('error', error => { outcome.launchError = messageError(error); });
    child.once('close', (code, signal) => { outcome.code = code; outcome.signal = signal; outcome.closeObserved = true; resolve(); });
  });
}
function stopDirectChild(request, first, io) {
  if (!first) throw Error('UNAUTHENTICATED_CHILD_SIGNAL_WITHHELD');
  const live = io.image(first.pid);
  if (!live) return { alreadyAbsent: true };
  exactIdentity(first, live); assert.equal(live.parentPid, io.pid);
  io.signal(live.pid, 'SIGKILL');
  return { pid: live.pid, startTicks: live.startTicks, signal: 'SIGKILL' };
}
function remember(map, row) {
  if (!row) return;
  assert(!row.incomplete && /^\d+$/.test(row.startTicks), 'SAMPLED_IDENTITY_UNAVAILABLE');
  const key = row.pid + ':' + row.startTicks, prior = map.get(key);
  if (prior) prior.last = row; else map.set(key, { first: row, last: row });
  assert(map.size <= 128, 'SAMPLED_IDENTITY_RECEIPT_BOUND');
}
function recordFailure(result, field, error) {
  if (error.staticCloseResourceFailure) result.resourceFailure ??= messageError(error);
  if (Array.isArray(result[field])) result[field].push(messageError(error));
  else result[field] ??= messageError(error);
}
const failureTextBytes = Object.freeze({ code: 128, message: 1024, category: 64, stream: 64, signal: 64 });
const failureFields = ['primaryFailure', 'resourceFailure', 'streamFailures', 'publicationFailures', 'cleanupFailure'];
function innerFailureEntry(error) {
  const row = { code: null, message: null, category: null, stream: null, signal: null,
    observedBytes: null, omittedFieldCount: 0, truncations: {} };
  for (const [name, maximum] of Object.entries(failureTextBytes)) {
    if (typeof error[name] !== 'string') continue;
    const text = error[name];
    let end = text.length;
    if (Buffer.byteLength(JSON.stringify(text)) > maximum) {
      let low = 0, high = end;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (Buffer.byteLength(JSON.stringify(text.slice(0, middle))) <= maximum) low = middle;
        else high = middle - 1;
      }
      end = low;
      row.truncations[name] = { originalBytes: Buffer.byteLength(text), sha256: hash(text) };
    }
    row[name] = text.slice(0, end);
  }
  if (Number.isSafeInteger(error.observedBytes) && error.observedBytes >= 0) row.observedBytes = error.observedBytes;
  row.omittedFieldCount = Object.keys(error).filter(name => name === 'observedBytes' ? row[name] === null
    : !Object.hasOwn(failureTextBytes, name) || typeof error[name] !== 'string').length;
  return row;
}
function innerFailureSummary(result) {
  const summary = { schema: 'aibiz-static-close-inner-failures-v1' };
  for (const name of failureFields) summary[name] = Array.isArray(result[name])
    ? { total: result[name].length, entries: result[name].slice(0, 4).map(innerFailureEntry),
      omitted: Math.max(0, result[name].length - 4) }
    : result[name] ? innerFailureEntry(result[name]) : null;
  return validateInnerFailureSummary(summary);
}
function validateInnerFailureSummary(summary) {
  assert(summary && Buffer.byteLength(JSON.stringify(summary)) <= STATIC_CLOSE_LIMITS.channelBytes / 2,
    'INNER_FAILURE_SUMMARY_BOUND');
  same(Object.keys(summary).sort(), ['schema', ...failureFields].sort());
  assert.equal(summary.schema, 'aibiz-static-close-inner-failures-v1');
  const entry = row => {
    assert(row && !Array.isArray(row), 'INNER_FAILURE_ENTRY_REQUIRED');
    same(Object.keys(row).sort(), [...Object.keys(failureTextBytes), 'observedBytes', 'omittedFieldCount', 'truncations'].sort());
    for (const [name, maximum] of Object.entries(failureTextBytes))
      assert(row[name] === null || typeof row[name] === 'string' && Buffer.byteLength(JSON.stringify(row[name])) <= maximum,
        'INNER_FAILURE_TEXT_BOUND');
    assert(row.code !== null || row.message !== null, 'INNER_FAILURE_CAUSE_REQUIRED');
    assert(row.observedBytes === null || Number.isSafeInteger(row.observedBytes) && row.observedBytes >= 0);
    assert(Number.isSafeInteger(row.omittedFieldCount) && row.omittedFieldCount >= 0);
    assert(row.truncations && typeof row.truncations === 'object' && !Array.isArray(row.truncations));
    for (const [name, value] of Object.entries(row.truncations)) {
      assert(Object.hasOwn(failureTextBytes, name) && typeof row[name] === 'string');
      same(Object.keys(value).sort(), ['originalBytes', 'sha256']);
      assert(Number.isSafeInteger(value.originalBytes) && value.originalBytes >= Buffer.byteLength(row[name]));
      assert.match(value.sha256, /^[a-f0-9]{64}$/);
    }
  };
  for (const name of failureFields) {
    if (name === 'streamFailures' || name === 'publicationFailures') {
      const rows = summary[name];
      assert(rows && !Array.isArray(rows));
      same(Object.keys(rows).sort(), ['entries', 'omitted', 'total']);
      assert(Number.isSafeInteger(rows.total) && rows.total >= 0 && Array.isArray(rows.entries)
        && rows.entries.length === Math.min(rows.total, 4) && rows.omitted === rows.total - rows.entries.length,
      'INNER_FAILURE_ENTRY_COUNT');
      rows.entries.forEach(entry);
    } else if (summary[name] !== null) entry(summary[name]);
  }
  return summary;
}
function tracedManagerIO(io, result) {
  result.managerQueries = []; result.managerActions = [];
  const call = (list, command, operation) => {
    assert(list.length < STATIC_CLOSE_LIMITS.queries, 'MANAGER_TRACE_CALL_BOUND');
    const row = { command, beganMs: io.now(), startTicksObserved: false, executableObservedWhileAlive: false,
      identityEvidence: 'native result PID only; no short-lived live identity invented' };
    list.push(row);
    try { row.outcome = operation(); return row.outcome; }
    catch (error) { row.failure = messageError(error); throw error; }
    finally { row.elapsedMs = io.now() - row.beganMs; }
  };
  return { ...io,
    query: unit => call(result.managerQueries, { executable: FINALIZER_TOOL_PINS.systemctl.file,
      args: staticCloseManagerArgs(unit) }, () => io.query(unit)),
    action: (unit, action, remaining) => call(result.managerActions, {
      executable: FINALIZER_TOOL_PINS.systemctl.file, args: ['--user', action, unit], timeoutMs: remaining },
    () => io.action(unit, action, remaining)),
  };
}
function enforceRetainedWindow(request, plan, at, result, io) {
  try {
    deadline(io, at);
    assert(io.diskBytes(request.evidence) <= STATIC_CLOSE_LIMITS.evidenceBytes, 'COLLECTOR_RETAINED_EVIDENCE_BOUND');
    if (plan) assert(io.diskBytes(plan.evidence) <= FINALIZER_LIMITS.evidenceBytes, 'ORIGINAL_WRAPPER_EVIDENCE_BOUND');
  } catch (error) { recordFailure(result, 'resourceFailure', error); throw error; }
}
function requestFiles(request, plan) {
  const role = request.phase === 'run' ? 'producer' : request.phase === 'verify' ? 'verifier' : 'consumer';
  return { role, directory: request.phase === 'consume' ? request.evidence : plan.evidence,
    basename: role + '-cli', closeFile: request.phase === 'consume' ? null : path.join(plan.evidence, role + '-close.private.json') };
}
function observePhaseReleased(request, root, io) {
  const query = io.query(request.unit);
  assert(staticCloseUnitAbsent(query.state), 'PHASE_REAPPEARED_BEFORE_ACKNOWLEDGMENT');
  const group = '/sys/fs/cgroup' + path.posix.dirname(root.cgroup) + '/' + request.unit;
  assert(!io.exists(group), 'PHASE_CGROUP_REAPPEARED_BEFORE_ACKNOWLEDGMENT');
  return { query, group, absent: true, readOnly: true };
}
function loadRequest(pin, io) {
  const request = readPin(io, pin);
  assert.equal(pin.file, path.join(request.evidence, 'request.private.json'));
  assert.equal(hash(encode(request)), pin.sha256, 'CANONICAL_COLLECTOR_REQUEST_REQUIRED');
  return request;
}
function loadGrant(request, requestPin, grantPin, io) {
  assert.equal(grantPin.file, path.join(request.evidence, 'grant.private.json'));
  const grant = readPin(io, grantPin);
  assert(grant.schema === 'aibiz-static-close-root-grant-v1' && grant.authorized === true
    && grant.scope === 'ONE_EXACT_STATIC_CLOSE_PHASE', 'FRESH_EXPLICIT_ROOT_GRANT_REQUIRED');
  assert.equal(grant.requestSha256, requestPin.sha256); assert.equal(grant.collectorSha256, request.collector.sha256);
  assert.equal(grant.phase, request.phase); assert.equal(grant.collectorUnit, request.collectorUnit);
  assert.equal(grant.slice, request.slice); assert.equal(grant.unit, request.unit);
  assert.match(grant.launchKeySha256, /^[a-f0-9]{64}$/);
  const expiry = Date.parse(grant.expiresAtUtc);
  assert(expiry > io.wall() && expiry - io.wall() <= 3600000, 'ROOT_GRANT_EXPIRED_OR_UNBOUNDED');
  return grant;
}
function originalProcessCommand(request, image, heap, args) {
  assert(image && !image.incomplete && image.exe === request.node.file);
  same(image.argv, [request.node.file, ...nodeArgs(heap, args)]);
}
function rootManagerProof(request, root, io) {
  const state = io.query(request.collectorUnit).state;
  managerIdentity(request, state, root, true);
  assert.equal(io.invocation, state.InvocationID, 'ORIGINAL_COLLECTOR_MANAGER_ENVIRONMENT');
  const kernel = checkAllocation(request, root, io);
  same(io.query(request.collectorUnit).state, state); exactIdentity(root, io.image(root.pid));
  return { state, root, kernel };
}
export function validateStaticCloseRootAck(request, requestPin, grantPin, key, hello, packet, own, io) {
  const ack = verifyStaticClosePacket(key, packet, 'root-ack', requestPin);
  same(ack.hello, hello);
  assert(Number.isFinite(ack.deadline) && io.now() < ack.deadline && ack.deadline - io.now() <= STATIC_CLOSE_LIMITS.wholeMs);
  const root = io.image(ack.root.pid);
  exactIdentity(ack.root, root);
  assert(own.parentPid === root.pid && own.cgroup === root.cgroup, 'ORIGINAL_DIRECT_COLLECTOR_PARENT_REQUIRED');
  originalProcessCommand(request, root, 32, rootArgs(requestPin, grantPin));
  originalProcessCommand(request, own, 48, collectArgs(requestPin, grantPin));
  const proof = rootManagerProof(request, root, io);
  assert.equal(proof.state.InvocationID, hello.invocation);
  return { ...proof, deadline: ack.deadline, rootAck: packet };
}
function validateInnerRootAuthority(request, requestPin, intro, io) {
  const grant = loadGrant(request, requestPin, intro.rootGrant, io);
  assert(/^[a-f0-9]{64}$/.test(intro.rootKey) && hash(intro.rootKey) === grant.launchKeySha256,
    'INNER_GENUINE_ROOT_GRANT_CHANNEL_REQUIRED');
  const ack = verifyStaticClosePacket(intro.rootKey, intro.rootAck, 'root-ack', requestPin);
  assert.equal(ack.deadline, intro.deadline);
  assert(ack.hello?.contract === 'aibiz-static-close-channel-v1' && ack.hello.stage === 'collector-start'
    && ack.hello.requestSha256 === requestPin.sha256 && ack.hello.keyId === hash(intro.rootKey));
  assert.equal(ack.hello.grantSha256, intro.rootGrant.sha256);
  assert.match(ack.hello.nonce, /^[a-f0-9]{64}$/);
  const root = io.image(ack.root.pid), outer = io.image(ack.hello.identity.pid);
  exactIdentity(ack.root, root); exactIdentity(ack.hello.identity, outer);
  originalProcessCommand(request, root, 32, rootArgs(requestPin, intro.rootGrant));
  originalProcessCommand(request, outer, 48, collectArgs(requestPin, intro.rootGrant));
  assert(outer.parentPid === root.pid && outer.cgroup === root.cgroup, 'INNER_ORIGINAL_ROOT_PARENT_CHAIN');
  const state = io.query(request.collectorUnit).state;
  managerIdentity(request, state, root, true);
  assert.equal(ack.hello.invocation, state.InvocationID);
  checkAllocation(request, root, io);
  return { grant: intro.rootGrant, root, outer, manager: state,
    rootAckSha256: hash(JSON.stringify(intro.rootAck)), keyPublishedOrRecorded: false };
}
function samplePhase(request, plan, inner, wrapperImage, io, map) {
  const phaseGroup = '/sys/fs/cgroup' + inner.cgroup;
  const kernel = io.kernel(phaseGroup);
  checkStaticCloseKernel(kernel, STATIC_CLOSE_LIMITS.aggregateBytes);
  const ancestor = io.kernel('/sys/fs/cgroup' + path.posix.dirname(inner.cgroup));
  checkStaticCloseKernel(ancestor, STATIC_CLOSE_LIMITS.aggregateBytes);
  const sampled = [];
  for (const pid of io.groupPids(phaseGroup)) {
    const row = io.image(pid);
    if (!row) continue;
    assert(!row.incomplete && row.cgroup === inner.cgroup, 'PHASE_SAMPLE_IDENTITY_UNAVAILABLE');
    let allowed = false;
    if (row.pid === inner.pid) {
      exactIdentity(inner, row); allowed = row.hwmKiB <= STATIC_CLOSE_LIMITS.innerKiB;
    } else if (wrapperImage && row.pid === wrapperImage.pid) {
      exactIdentity(wrapperImage, row);
      allowed = row.hwmKiB <= (request.phase === 'run' ? FINALIZER_LIMITS.observerKiB : FINALIZER_LIMITS.finalizerKiB);
    } else if (row.exe === request.node.file && request.phase === 'run') {
      same(row.argv, [request.node.file, '--max-old-space-size=96', '--import', plan.observer.file,
        '--import', plan.wrapper.file, plan.auditSource.file, '--finalize', plan.output]);
      allowed = row.parentPid === wrapperImage?.pid && row.hwmKiB <= FINALIZER_LIMITS.finalizerKiB;
    } else if (row.exe === request.systemctl.file) {
      assert(plan.units.includes(row.argv?.[3]));
      same(row.argv.slice(1), ['--user', 'show', row.argv[3], '--property=MainPID', '--property=ControlGroup',
        '--property=LoadState', '--property=ActiveState', '--property=Result']);
      allowed = row.hwmKiB <= FINALIZER_LIMITS.otherKiB && row.children.length === 0;
    }
    assert(allowed, 'UNRELATED_OR_OVER_BUDGET_PHASE_PROCESS');
    remember(map, row); sampled.push(row);
  }
  assert(io.diskBytes(request.evidence) <= STATIC_CLOSE_LIMITS.evidenceBytes
    && io.diskBytes(plan.evidence) <= FINALIZER_LIMITS.evidenceBytes, 'COLLECTOR_OR_WRAPPER_DISK_BOUND');
  return { kernel, ancestor, sampled, actuallySampledIdentitiesOnly: true, shortUnsampledIdentityNotInvented: true };
}
export async function runStaticCloseInner(request, requestPin, io = createStaticCloseIO()) {
  privatePath(request.evidence); io.assertPrivate(request.evidence);
  const result = { schema: 'aibiz-static-close-inner-v1', status: 'FAILED', requestSha256: requestPin.sha256,
    identity: io.image(io.pid), execution: { pid: null, code: null, signal: null, launchError: null, closeObserved: false },
    primaryFailure: null, resourceFailure: null, streamFailures: [], publicationFailures: [], cleanupFailure: null,
    sampledIdentities: [], nativeAcceptance: false };
  let child, first, done, capture, timer, interval, restore, key, context, rootAuthority;
  const sampled = new Map();
  io = tracedManagerIO(io, result);
  const stop = () => {
    if (result.execution.closeObserved || !child) return;
    try { result.termination = stopDirectChild(request, first, io); }
    catch (error) { recordFailure(result, 'cleanupFailure', error); }
  };
  try {
    const intro = await io.receive(STATIC_CLOSE_LIMITS.ackMs);
    assert(intro.protocol === 'aibiz-static-close-intro-v1' && /^[a-f0-9]{64}$/.test(intro.key));
    key = intro.key;
    assert(intro.requestSha256 === requestPin.sha256 && io.now() < intro.deadline
      && intro.deadline - io.now() <= STATIC_CLOSE_LIMITS.wholeMs, 'INNER_ORIGINAL_WINDOW_REQUIRED');
    const plan = admitStaticCloseRequest(request, io);
    rootAuthority = validateInnerRootAuthority(request, requestPin, intro, io);
    result.rootAuthority = rootAuthority;
    const own = ownProcessLimits(io, STATIC_CLOSE_LIMITS.innerKiB);
    result.identity = own;
    originalProcessCommand(request, own, 32, innerArgs(requestPin));
    assert(own.cgroup.endsWith('/' + request.slice + '/' + request.unit));
    assert.match(io.invocation, /^[a-f0-9]{32}$/);
    checkStaticCloseKernel(io.kernel('/sys/fs/cgroup' + own.cgroup), STATIC_CLOSE_LIMITS.aggregateBytes);
    checkStaticCloseKernel(io.kernel('/sys/fs/cgroup' + path.posix.dirname(own.cgroup)), STATIC_CLOSE_LIMITS.aggregateBytes);
    assert(Number.isFinite(intro.ackDeadline) && intro.ackDeadline <= io.now() + STATIC_CLOSE_LIMITS.ackMs);
    const ackDeadline = Math.min(intro.ackDeadline, intro.deadline - STATIC_CLOSE_LIMITS.reserveMs, io.now() + STATIC_CLOSE_LIMITS.ackMs);
    const start = packetPayload('inner-start', requestPin, key,
      { identity: own, invocation: io.invocation, deadline: intro.deadline });
    io.emit(staticCloseSignedPacket(key, start));
    deadline(io, ackDeadline);
    const ack = verifyStaticClosePacket(key, await io.receive(Math.max(1, ackDeadline - io.now())), 'inner-ack', requestPin);
    same(ack.start, start);
    deadline(io, ackDeadline);
    admitStaticCloseRequest(request, io);
    exactIdentity(own, io.image(io.pid));
    deadline(io, ackDeadline);
    const roles = requestFiles(request, plan);
    for (const name of ['stdout', 'stderr']) fresh(io, path.join(roles.directory, roles.basename + '.' + name + '.private.log'));
    try { capture = makeCapture(io, roles.directory, roles.basename, result.streamFailures); }
    catch (error) { recordFailure(result, 'streamFailures', error); throw error; }
    restore = io.onSignal(signal => { result.resourceFailure ??= { code: 'INNER_EXTERNAL_SIGNAL', signal }; stop(); });
    deadline(io, ackDeadline);
    child = io.spawn(request.command.executable, request.command.args,
      { cwd: workspace, detached: false, stdio: ['ignore', 'pipe', 'pipe'], env: io.env });
    result.execution.pid = child.pid ?? null;
    done = waitClose(child, result.execution);
    for (const name of ['stdout', 'stderr']) child[name].on('data', data => {
      try { capture.feed(name, data); if (result.streamFailures.length) stop(); }
      catch (error) { recordFailure(result, 'streamFailures', error); stop(); }
    });
    first = child.pid ? io.image(child.pid) : null;
    assert(first && !first.incomplete, 'ORIGINAL_WRAPPER_IMAGE_NOT_AUTHENTICATED');
    assert(first.parentPid === io.pid && first.cgroup === own.cgroup, 'ORIGINAL_WRAPPER_PARENT_OR_GROUP');
    same(first.argv, [request.command.executable, ...request.command.args]);
    assert.equal(first.exe, request.node.file); remember(sampled, first); result.wrapper = first;
    io.emit(staticCloseSignedPacket(key, packetPayload('wrapper-start', requestPin, key,
      { identity: first, supervisor: own, invocation: io.invocation })));
    const sample = () => {
      try {
        deadline(io, intro.deadline - STATIC_CLOSE_LIMITS.reserveMs);
        ownProcessLimits(io, STATIC_CLOSE_LIMITS.innerKiB);
        exactIdentity(rootAuthority.root, io.image(rootAuthority.root.pid));
        exactIdentity(rootAuthority.outer, io.image(rootAuthority.outer.pid));
        result.lastResources = samplePhase(request, plan, own, first, io, sampled);
      } catch (error) { recordFailure(result, 'resourceFailure', error); stop(); }
    };
    sample();
    timer = io.timer(() => { result.resourceFailure ??= { code: 'INNER_WORK_DEADLINE' }; stop(); },
      Math.max(1, intro.deadline - STATIC_CLOSE_LIMITS.reserveMs - io.now()));
    interval = io.interval(sample, STATIC_CLOSE_LIMITS.sampleMs);
    await done;
    if (result.execution.code !== 0 || result.execution.signal !== null || result.execution.launchError)
      result.primaryFailure = { code: 'ORIGINAL_WRAPPER_FAILED', original: { ...result.execution } };
    result.lastResources = samplePhase(request, plan, own, first, io, sampled);
    admitStaticCloseRequest(request, io);
    enforceRetainedWindow(request, plan, intro.deadline - STATIC_CLOSE_LIMITS.reserveMs, result, io);
    context = { key, intro };
  } catch (error) { recordFailure(result, 'primaryFailure', error); stop(); if (done) await done; }
  finally {
    if (timer) io.clearTimer(timer); if (interval) io.clearInterval(interval); restore?.();
    if (capture) result.capture = capture.finish();
    try {
      if (first) result.wrapperExit = exited(io, first);
      result.sampledIdentities = [...sampled.values()].map(row => ({ ...row, exit: row.first.pid === io.pid ? null : exited(io, row.first) }));
      result.finalIdentity = ownProcessLimits(io, STATIC_CLOSE_LIMITS.innerKiB);
      const group = '/sys/fs/cgroup' + result.identity.cgroup;
      result.finalKernel = io.kernel(group); checkStaticCloseKernel(result.finalKernel, STATIC_CLOSE_LIMITS.aggregateBytes);
      result.finalAncestor = io.kernel(path.posix.dirname(group));
      checkStaticCloseKernel(result.finalAncestor, STATIC_CLOSE_LIMITS.aggregateBytes);
    } catch (error) { recordFailure(result, 'cleanupFailure', error); }
    if (result.execution.closeObserved && result.execution.code === 0 && result.execution.signal === null
      && !result.execution.launchError && context && result.capture?.complete
      && !result.primaryFailure && !result.resourceFailure && !result.cleanupFailure
      && result.streamFailures.length === 0) result.status = 'ORIGINAL_WRAPPER_CLOSE_CAPTURED';
    try {
      const pin = published(io, request.evidence, 'inner-result.private.json', { ...result, status: 'PROVISIONAL_INNER_OBSERVATIONS',
        intendedStatus: result.status, completion: 'ORIGINAL_INNER_CLOSE_REQUIRED' });
      if (context) enforceRetainedWindow(request, null, context.intro.deadline, result, io);
      result.receipt = pin;
    } catch (error) { result.status = 'FAILED'; recordFailure(result, 'publicationFailures', error); }
  }
  if (key) {
    try {
      result.failureSummary = innerFailureSummary(result);
      const packet = staticCloseSignedPacket(key, packetPayload('inner-result', requestPin, key,
        { result: result.receipt ?? null, status: result.status, execution: result.execution,
          failures: result.failureSummary }));
      assert(Buffer.byteLength(prefix + JSON.stringify(packet) + '\n') <= STATIC_CLOSE_LIMITS.channelBytes,
        'INNER_RESULT_PACKET_BOUND');
      io.emit(packet);
    }
    catch (error) { result.status = 'FAILED'; recordFailure(result, 'publicationFailures', error); }
  }
  return result;
}
function boundedUTF8Lines(maximum, boundFailure, eofFailure) {
  const bytes = Buffer.alloc(maximum), decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let start = 0, end = 0, scan = 0;
  return {
    feed(data) {
      assert(Buffer.isBuffer(data), 'ORIGINAL_CHANNEL_BUFFER_REQUIRED');
      assert(end - start + data.length <= maximum, boundFailure);
      if (end + data.length > maximum) {
        bytes.copy(bytes, 0, start, end); end -= start; scan -= start; start = 0;
      }
      data.copy(bytes, end); end += data.length;
    },
    next() {
      const offset = bytes.subarray(scan, end).indexOf(10);
      if (offset < 0) { scan = end; return null; }
      const at = scan + offset, line = decoder.decode(bytes.subarray(start, at));
      start = scan = at + 1;
      if (start === end) start = end = scan = 0;
      return line;
    },
    finish() { assert.equal(end - start, 0, eofFailure); },
  };
}
function channelParser(onPacket) {
  const lines = boundedUTF8Lines(STATIC_CLOSE_LIMITS.channelBytes, 'CONTROL_CHANNEL_LINE_BOUND', 'TRUNCATED_CONTROL_CHANNEL');
  let count = 0;
  return {
    feed(data) {
      lines.feed(data);
      let line;
      while ((line = lines.next()) !== null) {
        assert(line.startsWith(prefix) && ++count <= 4, 'UNEXPECTED_CONTROL_CHANNEL_OUTPUT');
        let packet;
        try { packet = JSON.parse(line.slice(prefix.length)); } catch { throw Error('CONTROL_PACKET_JSON_INVALID'); }
        onPacket(packet);
      }
    },
    finish: () => lines.finish(),
  };
}
function inspectRoleMessage(request, plan, inner, io) {
  assert(inner.capture?.complete && inner.execution.closeObserved && inner.execution.code === 0
    && inner.execution.signal === null && inner.execution.launchError === null, 'ORIGINAL_WRAPPER_CLOSE_NOT_SUCCESSFUL');
  assert(inner.intendedStatus === 'ORIGINAL_WRAPPER_CLOSE_CAPTURED' && !inner.primaryFailure && !inner.resourceFailure
    && !inner.cleanupFailure && inner.streamFailures.length === 0 && inner.publicationFailures.length === 0,
  'INNER_OBSERVATION_FAILED');
  const roles = requestFiles(request, plan);
  for (const name of ['stdout', 'stderr']) {
    const row = inner.capture.streams[name];
    assert.equal(row.file, path.join(roles.directory, roles.basename + '.' + name + '.private.log'));
    pinCheck(io, row, STATIC_CLOSE_LIMITS.streamBytes);
  }
  const raw = io.raw(inner.capture.streams.stdout.file, STATIC_CLOSE_LIMITS.receiptBytes);
  assert.equal(hash(raw), inner.capture.streams.stdout.sha256);
  let message;
  try { message = JSON.parse(raw.toString('utf8')); } catch { throw Error('ORIGINAL_CLI_ENVELOPE_INVALID'); }
  if (request.phase === 'consume') {
    const expected = consumeVerifiedStaticFinalizer(plan, request.references, io);
    same(message, expected);
    assert(message.durableAcceptanceReceiptPublished === false);
    return { message, receipt: null };
  }
  const expectedStatus = request.phase === 'run' ? 'FINALIZER_CLOSED_INDEPENDENT_VERIFICATION_PENDING'
    : 'VERIFIED_FINITE_CONTINUATION_SEGMENT_ONLY';
  const receipt = message.receipt;
  assert(receipt && path.dirname(receipt.file) === plan.evidence, 'ORIGINAL_ACKNOWLEDGED_RECEIPT_REQUIRED');
  const name = request.phase === 'run' ? 'run-result.private.json' : 'verification-result.private.json';
  assert.equal(path.basename(receipt.file), name, 'SUCCESS_CANNOT_ADOPT_FAILURE_OR_ARBITRARY_RECEIPT');
  const value = readPin(io, receipt);
  assert(value.status === 'PROVISIONAL_STATIC_FINALIZER_RECEIPT' && value.intendedStatus === expectedStatus
    && value.receipt === null, 'ACTUAL_V2_PROVISIONAL_RECEIPT_REQUIRED');
  same(value.publication, { protocol: FINALIZER_RECEIPT_PROTOCOL, phase: request.phase,
    completion: 'EXTERNAL_ORIGINAL_CLOSE_AND_PINNED_CLI_OUTPUT_REQUIRED' });
  const producer = request.phase === 'run' ? value.observer : value.verifier;
  exactIdentity(inner.wrapper, producer);
  same(message, finalizerCLIMessage(plan, '--' + request.phase,
    { ...value, status: expectedStatus, receipt }));
  assert(message.status === expectedStatus && message.failure === null && message.recordingFailures.length === 0);
  if (request.phase === 'verify') {
    same(value.originalRun, request.references.run);
    same(value.producerHandoff.pin, request.references.producerHandoff);
  }
  return { message, receipt: pinCheck(io, receipt) };
}
async function cleanupPhase(request, channel, result, io) {
  for (let attempt = 0; attempt < STATIC_CLOSE_LIMITS.cleanupAttempts; attempt++) {
    deadline(io, channel.deadline);
    const observed = io.query(request.unit);
    result.cleanupObservations.push(observed);
    const state = observed.state, live = state.MainPID !== '0' ? io.image(Number(state.MainPID)) : null;
    const decision = staticCloseCleanupDecision(request, channel.ticket, state, live);
    if (decision.action === 'withhold') throw Error('OWNED_CLEANUP_WITHHELD: ' + decision.reason);
    if (decision.action === 'none') {
      if (channel.ticket) assert(!io.exists('/sys/fs/cgroup' + channel.ticket.group), 'ORIGINAL_PHASE_CGROUP_STILL_EXISTS');
      return { exactUnitAbsent: true, groupAbsent: channel.ticket ? true : null,
        noUnprovenMutation: true, originalInvocation: channel.ticket?.invocation ?? null };
    }
    const repeated = io.query(request.unit); result.cleanupObservations.push(repeated); same(repeated.state, state);
    same(staticCloseCleanupDecision(request, channel.ticket, repeated.state,
      state.MainPID !== '0' ? io.image(Number(state.MainPID)) : null), decision);
    deadline(io, channel.deadline);
    const action = io.action(request.unit, decision.action,
      Math.min(STATIC_CLOSE_LIMITS.cleanupMs, Math.max(1, channel.deadline - io.now())));
    result.cleanupActions.push(action);
    assert(action.status === 0 && action.signal === null && !action.error, 'OWNED_CLEANUP_COMMAND_FAILED');
    await io.wait(20);
  }
  throw Error('EXACT_PHASE_RELEASE_NOT_CONFIRMED');
}
export async function collectStaticFinalizerClose(request, requestPin, grantPin, io = createStaticCloseIO()) {
  privatePath(request.evidence); io.assertPrivate(request.evidence);
  const result = { schema: 'aibiz-static-close-collector-result-v1', status: 'FAILED',
    request: requestPin, collector: io.image(io.pid), primaryFailure: null, resourceFailure: null,
    streamFailures: [], publicationFailures: [], cleanupFailure: null, ownershipFailure: null,
    cleanupObservations: [], cleanupActions: [], sampledIdentities: [], nativeAcceptance: false,
    handoff: null, consumerEvidence: null };
  let rootProof, plan, channel, child, done, capture, timer, interval, restore, innerPacket, wrapperImage;
  const identities = new Map(), began = io.now();
  io = tracedManagerIO(io, result);
  let queryCount = 0;
  const control = { ...io, query(unit) {
    assert(++queryCount <= STATIC_CLOSE_LIMITS.queries, 'CONTROL_QUERY_COUNT_BOUND');
    return io.query(unit);
  } };
  const stopWaiter = () => {
    if (!child || result.waiter?.closeObserved) return;
    try { result.waiterTermination = stopDirectChild(request, channel?.waiter, io); }
    catch (error) { recordFailure(result, 'cleanupFailure', error); }
  };
  try {
    plan = admitStaticCloseRequest(request, io);
    const grant = loadGrant(request, requestPin, grantPin, io);
    const intro = await io.receive(STATIC_CLOSE_LIMITS.ackMs);
    assert(intro.protocol === 'aibiz-static-close-root-intro-v1' && /^[a-f0-9]{64}$/.test(intro.key)
      && hash(intro.key) === grant.launchKeySha256, 'ORIGINAL_ROOT_CHANNEL_REQUIRED');
    const own = ownProcessLimits(io, STATIC_CLOSE_LIMITS.collectorKiB);
    originalProcessCommand(request, own, 48, collectArgs(requestPin, grantPin));
    const rootState = control.query(request.collectorUnit).state;
    const hello = packetPayload('collector-start', requestPin, intro.key, {
      identity: own, invocation: rootState.InvocationID, nonce: io.random(), grantSha256: grantPin.sha256 });
    io.emit(staticCloseSignedPacket(intro.key, hello));
    const ackDeadline = io.now() + STATIC_CLOSE_LIMITS.ackMs;
    const rootAck = await io.receive(STATIC_CLOSE_LIMITS.ackMs);
    deadline(io, ackDeadline);
    rootProof = validateStaticCloseRootAck(request, requestPin, grantPin, intro.key, hello, rootAck, own, control);
    result.rootAdmission = rootProof; result.collector = own; remember(identities, own);
    const roles = requestFiles(request, plan);
    for (const name of ['stdout', 'stderr']) fresh(io, path.join(roles.directory, roles.basename + '.' + name + '.private.log'));
    if (roles.closeFile) fresh(io, roles.closeFile);
    result.beforeUnit = control.query(request.unit);
    assert(staticCloseUnitAbsent(result.beforeUnit.state), 'PHASE_UNIT_NOT_FRESH');
    fresh(io, path.join(request.evidence, 'collector-intent.private.json'));
    const key = io.random();
    channel = { key, deadline: rootProof.deadline, ackDeadline: Math.min(rootProof.deadline - STATIC_CLOSE_LIMITS.reserveMs,
      io.now() + STATIC_CLOSE_LIMITS.ackMs), closed: false, error: null, waiter: null, ticket: null };
    published(io, request.evidence, 'collector-intent.private.json', {
      request: requestPin, root: rootProof.root, grant: grantPin, keyId: hash(key), noAutomaticRetry: true });
    const remaining = Math.floor((channel.deadline - STATIC_CLOSE_LIMITS.reserveMs - io.now()) / 1000);
    deadline(io, channel.ackDeadline);
    const args = staticCloseServiceArgs(request, requestPin, remaining);
    result.managerCommand = { executable: request.manager.file, args };
    capture = makeCapture(io, request.evidence, 'manager', result.streamFailures);
    result.waiter = { pid: null, code: null, signal: null, closeObserved: false, launchError: null };
    child = io.spawn(request.manager.file, args, { cwd: workspace, stdio: ['pipe', 'pipe', 'pipe'], env: io.env });
    result.waiter.pid = child.pid ?? null;
    done = waitClose(child, result.waiter);
    done.then(() => { channel.closed = true; });
    channel.waiter = child.pid ? io.image(child.pid) : null;
    const parser = channelParser(packet => {
      const stage = packet.payload?.stage;
      if (stage === 'inner-start') {
        const payload = verifyStaticClosePacket(key, packet, stage, requestPin);
        const state = control.query(request.unit).state;
        const live = io.image(payload.identity.pid);
        channel.ticket = authorizeStaticCloseStart(request, requestPin, channel, packet, state, live, control);
        remember(identities, live);
        io.send(child, staticCloseSignedPacket(key, packetPayload('inner-ack', requestPin, key, { start: payload })));
      } else if (stage === 'wrapper-start') {
        const payload = verifyStaticClosePacket(key, packet, stage, requestPin);
        assert(channel.ticket && !wrapperImage, 'WRAPPER_START_ORDER');
        exactIdentity(channel.ticket.main, payload.supervisor);
        const state = control.query(request.unit).state;
        assert(state.InvocationID === channel.ticket.invocation && state.MainPID === String(channel.ticket.main.pid)
          && state.ControlGroup === channel.ticket.group, 'ORIGINAL_WRAPPER_MANAGER_CHANGED');
        wrapperImage = io.image(payload.identity.pid);
        exactIdentity(payload.identity, wrapperImage);
        assert(wrapperImage.parentPid === channel.ticket.main.pid && wrapperImage.cgroup === channel.ticket.group);
        same(wrapperImage.argv, [request.command.executable, ...request.command.args]);
        remember(identities, wrapperImage);
      } else {
        assert(stage === 'inner-result' && channel.ticket && !innerPacket, 'INNER_RESULT_ORDER');
        const payload = verifyStaticClosePacket(key, packet, stage, requestPin);
        innerPacket = payload; result.originalExecution = payload.execution;
        // Authenticated diagnostics survive even when receipt publication never acknowledged.
        result.innerFailureSummary = validateInnerFailureSummary(payload.failures);
        assert(payload.result && payload.result.file === path.join(request.evidence, 'inner-result.private.json'),
          'ACKNOWLEDGED_ORIGINAL_INNER_RESULT_REQUIRED');
      }
    });
    for (const name of ['stdout', 'stderr']) child[name].on('data', data => {
      try {
        capture.feed(name, data);
        if (name === 'stdout') parser.feed(data);
        if (result.streamFailures.length) throw Error('MANAGER_RAW_CAPTURE_FAILED');
      } catch (error) { channel.error = messageError(error); recordFailure(result, 'ownershipFailure', error); }
    });
    child.stdin.on('error', error => { channel.error = messageError(error); recordFailure(result, 'streamFailures', error); });
    assert(channel.waiter && !channel.waiter.incomplete, 'ORIGINAL_MANAGER_WAITER_IMAGE_REQUIRED');
    assert(channel.waiter.parentPid === io.pid && channel.waiter.exe === request.manager.file
      && channel.waiter.cgroup === own.cgroup, 'ORIGINAL_MANAGER_WAITER_BINDING');
    same(channel.waiter.argv, [request.manager.file, ...args]);
    remember(identities, channel.waiter);
    restore = io.onSignal(signal => { result.resourceFailure ??= { code: 'COLLECTOR_EXTERNAL_SIGNAL', signal }; });
    io.send(child, { protocol: 'aibiz-static-close-intro-v1', key, requestSha256: requestPin.sha256,
      deadline: channel.deadline, ackDeadline: channel.ackDeadline,
      rootKey: intro.key, rootGrant: grantPin, rootAck: rootProof.rootAck });
    const sample = () => {
      try {
        deadline(io, channel.deadline - STATIC_CLOSE_LIMITS.reserveMs);
        ownProcessLimits(io, STATIC_CLOSE_LIMITS.collectorKiB);
        exactIdentity(rootProof.root, io.image(rootProof.root.pid));
        result.lastAllocation = checkAllocation(request, rootProof.root, io);
        if (channel.ticket && io.exists('/sys/fs/cgroup' + channel.ticket.group)) {
          try { result.lastPhase = samplePhase(request, plan, channel.ticket.main, wrapperImage, io, identities); }
          catch (error) {
            if (error.code !== 'ENOENT' || !innerPacket?.result
              || io.exists('/sys/fs/cgroup' + channel.ticket.group)) throw error;
            result.phaseRemovedDuringRead = { code: error.code, path: error.path ?? null,
              authenticatedFinalObservation: innerPacket.result, exactGroupNowAbsent: true };
          }
        }
        assert(io.diskBytes(request.evidence) <= STATIC_CLOSE_LIMITS.evidenceBytes, 'COLLECTOR_EVIDENCE_BOUND');
      } catch (error) { recordFailure(result, 'resourceFailure', error); }
    };
    interval = io.interval(sample, STATIC_CLOSE_LIMITS.sampleMs);
    timer = io.timer(() => { result.resourceFailure ??= { code: 'COLLECTOR_WORK_DEADLINE' }; },
      Math.max(1, channel.deadline - STATIC_CLOSE_LIMITS.reserveMs - io.now()));
    while (!channel.closed && !channel.error && !result.resourceFailure && result.streamFailures.length === 0)
      await io.wait(10);
    if (interval) { io.clearInterval(interval); interval = null; }
    if (timer) { io.clearTimer(timer); timer = null; }
    assert(!channel.error && !result.resourceFailure && !result.streamFailures.length, 'ORIGINAL_MANAGER_WINDOW_FAILED');
    await done; parser.finish();
    if (innerPacket?.result) {
      result.inner = readPin(io, innerPacket.result);
      result.innerPin = innerPacket.result;
      same(result.inner.requestSha256, requestPin.sha256);
      same(result.inner.execution, innerPacket.execution);
      same(innerFailureSummary(result.inner), result.innerFailureSummary);
      result.originalExecution = result.inner.execution;
    }
    assert(result.waiter.code === 0 && result.waiter.signal === null && !result.waiter.launchError,
      'ORIGINAL_MANAGER_WAITER_FAILED');
    assert(channel.ticket && wrapperImage && result.inner, 'INCOMPLETE_OR_EARLY_ORIGINAL_LAUNCH');
    exactIdentity(channel.ticket.main, result.inner.identity);
    exactIdentity(wrapperImage, result.inner.wrapper);
  } catch (error) { recordFailure(result, 'primaryFailure', error); }
  finally {
    if (interval) io.clearInterval(interval); if (timer) io.clearTimer(timer); restore?.();
    result.originalLaunch = channel?.ticket ?? null;
    try {
      if (channel) result.cleanup = await cleanupPhase(request, channel, result, control);
      if (child && !result.waiter.closeObserved) {
        stopWaiter();
        const at = channel?.deadline ?? io.now() + STATIC_CLOSE_LIMITS.cleanupMs;
        while (!result.waiter.closeObserved && io.now() < at) await io.wait(10);
      }
      if (child) assert(result.waiter.closeObserved, 'ORIGINAL_MANAGER_WAITER_CLOSE_MISSING');
      result.sampledIdentities = [...identities.values()].map(row => ({
        ...row, exit: row.first.pid === io.pid || row.first.pid === rootProof?.root.pid ? null : exited(io, row.first) }));
      if (channel?.ticket) result.innerExit = exited(io, channel.ticket.main);
      if (wrapperImage) result.wrapperExit = exited(io, wrapperImage);
      if (rootProof) result.finalAllocation = checkAllocation(request, rootProof.root, io);
      if (plan) admitStaticCloseRequest(request, io);
      if (channel) deadline(io, channel.deadline);
    } catch (error) { recordFailure(result, 'cleanupFailure', error); }
    if (capture) result.managerCapture = capture.finish();
    result.elapsedMs = io.now() - began;
    if (rootProof && result.inner && result.cleanup?.exactUnitAbsent && result.managerCapture?.complete
      && !result.primaryFailure && !result.resourceFailure && !result.cleanupFailure
      && !result.ownershipFailure && result.streamFailures.length === 0) {
      try {
        const checked = inspectRoleMessage(request, plan, result.inner, io);
        result.status = 'ORIGINAL_CLOSE_AND_ALLOCATION_RELEASE_COLLECTED';
        result.originalMessage = checked.message;
        result.acknowledgedWrapperReceipt = checked.receipt;
      } catch (error) { result.status = 'FAILED'; recordFailure(result, 'primaryFailure', error); }
    }
    try {
      if (result.status === 'ORIGINAL_CLOSE_AND_ALLOCATION_RELEASE_COLLECTED')
        result.publicationRelease = observePhaseReleased(request, rootProof.root, control);
      result.observation = published(io, request.evidence, 'collector-result.private.json', {
        ...result, status: 'PROVISIONAL_COLLECTOR_OBSERVATIONS', intendedStatus: result.status,
        completion: 'ROOT_MUST_OBSERVE_ORIGINAL_COLLECTOR_RETURN_EXIT_AND_RECORDING' });
      if (rootProof) enforceRetainedWindow(request, plan, rootProof.deadline, result, io);
      if (result.status === 'ORIGINAL_CLOSE_AND_ALLOCATION_RELEASE_COLLECTED') {
        if (request.phase === 'consume') {
          result.consumerEvidence = { execution: result.originalExecution, streams: result.inner.capture.streams,
            observation: result.observation, eligibility: result.originalMessage,
            completion: 'ORIGINAL_ROOT_LAUNCHER_RETURN_AND_EXIT0_REQUIRED', durableAcceptanceFileCreated: false };
        } else {
          const roles = requestFiles(request, plan);
          const handoff = { schema: 'aibiz-static-finalizer-external-close-v2', protocol: FINALIZER_RECEIPT_PROTOCOL,
            phase: request.phase, output: plan.output, planSha256: request.plan.sha256,
            receipt: result.acknowledgedWrapperReceipt, execution: {
              image: wrapperImage, command: request.command, closeObserved: result.originalExecution.closeObserved,
              code: result.originalExecution.code, signal: result.originalExecution.signal,
              launchError: result.originalExecution.launchError },
            supervisor: channel.ticket.main, streams: result.inner.capture.streams,
            primaryFailure: null, resourceFailure: null, recordingFailures: [],
            collectorObservation: result.observation, originalManager: channel.ticket };
          const expected = { file: roles.closeFile, bytes: Buffer.byteLength(encode(handoff)), sha256: hash(encode(handoff)) };
          const pin = published(io, path.dirname(roles.closeFile), path.basename(roles.closeFile), handoff);
          same(pin, expected);
          const receipt = { pin: result.acknowledgedWrapperReceipt, value: readPin(io, result.acknowledgedWrapperReceipt) };
          validateFinalizerCloseHandoff(plan, request.phase, pin, receipt, io,
            { run: request.references.run, producerHandoff: request.references.producerHandoff });
          result.publicationRelease = observePhaseReleased(request, rootProof.root, control);
          enforceRetainedWindow(request, plan, rootProof.deadline, result, io);
          result.handoff = pin;
        }
      }
    } catch (error) {
      result.status = 'FAILED'; result.handoff = null; result.consumerEvidence = null;
      recordFailure(result, 'publicationFailures', error);
      try { published(io, request.evidence, 'collector-recording-failure.private.json', { ...result,
        status: 'PROVISIONAL_COLLECTOR_FAILURE', completion: 'NO_COMPLETED_HANDOFF' }); }
      catch (secondary) { recordFailure(result, 'publicationFailures', secondary); }
    }
  }
  return result;
}
function collectorMessage(result) {
  return { schema: 'aibiz-static-close-collector-cli-v1', status: result.status,
    request: result.request, observation: result.observation ?? null,
    handoff: result.handoff, consumerEvidence: result.consumerEvidence,
    originalWrapperOutcome: result.originalExecution ?? null,
    innerFailureSummary: result.innerFailureSummary ?? null,
    primaryFailure: result.primaryFailure, resourceFailure: result.resourceFailure,
    streamFailures: result.streamFailures, publicationFailures: result.publicationFailures,
    cleanupFailure: result.cleanupFailure, ownershipFailure: result.ownershipFailure,
    managerQueries: result.managerQueries, managerActions: result.managerActions,
    innerManagerQueries: result.inner?.managerQueries ?? [],
    completion: 'ROOT_MUST_OBSERVE_THIS_COLLECTOR_ORIGINAL_RETURN_EXIT_AND_RECORDING',
    nativeAcceptance: false, parentAccepted: false };
}
export async function launchStaticCloseCollector(request, requestPin, grantPin, io = createStaticCloseIO()) {
  privatePath(request.evidence); io.assertPrivate(request.evidence);
  const started = io.now(), at = started + STATIC_CLOSE_LIMITS.wholeMs;
  const result = { schema: 'aibiz-static-close-root-result-v1', status: 'FAILED', request: requestPin,
    root: io.image(io.pid), primaryFailure: null, resourceFailure: null, streamFailures: [],
    publicationFailures: [], cleanupFailure: null, handoff: null, consumerEvidence: null,
    collectorOutcome: { pid: null, code: null, signal: null, launchError: null, closeObserved: false },
    nativeAcceptance: false, parentAccepted: false };
  let child, first, done, timer, interval, restore, capture, key, message, hello, proof;
  io = tracedManagerIO(io, result);
  const stop = () => {
    if (!child || result.collectorOutcome.closeObserved) return;
    try { result.termination = stopDirectChild(request, first, io); }
    catch (error) { recordFailure(result, 'cleanupFailure', error); }
  };
  try {
    admitStaticCloseRequest(request, io);
    const grant = loadGrant(request, requestPin, grantPin, io);
    io.pin(request.collector.file, { ...request.collector, maximum: 1024 * 1024 });
    io.pin(request.wrapper.file, { ...request.wrapper, sha256: wrapperSha256, maximum: 1024 * 1024 });
    const introduction = await io.receive(STATIC_CLOSE_LIMITS.ackMs);
    assert(introduction.protocol === 'aibiz-static-close-root-key-v1' && /^[a-f0-9]{64}$/.test(introduction.key)
      && hash(introduction.key) === grant.launchKeySha256, 'DEDICATED_ORIGINAL_ROOT_KEY_REQUIRED');
    key = introduction.key;
    const root = ownProcessLimits(io, STATIC_CLOSE_LIMITS.rootKiB);
    originalProcessCommand(request, root, 32, rootArgs(requestPin, grantPin));
    proof = rootManagerProof(request, root, io);
    result.root = root; result.allocation = proof;
    fresh(io, path.join(request.evidence, 'root-launch-intent.private.json'));
    published(io, request.evidence, 'root-launch-intent.private.json', {
      request: requestPin, grant: grantPin, root, manager: proof.state, keyId: hash(key),
      originalCollectorLaunchRequired: true, noAutomaticRetry: true });
    capture = makeCapture(io, request.evidence, 'collector-process', result.streamFailures);
    const args = nodeArgs(48, collectArgs(requestPin, grantPin));
    result.command = { executable: request.node.file, args };
    deadline(io, at - STATIC_CLOSE_LIMITS.reserveMs);
    child = io.spawn(request.node.file, args, { cwd: workspace, stdio: ['pipe', 'pipe', 'pipe'], env: io.env });
    result.collectorOutcome.pid = child.pid ?? null;
    done = waitClose(child, result.collectorOutcome);
    first = child.pid ? io.image(child.pid) : null;
    const ackDeadline = io.now() + STATIC_CLOSE_LIMITS.ackMs;
    const lines = boundedUTF8Lines(STATIC_CLOSE_LIMITS.receiptBytes, 'COLLECTOR_ROOT_CHANNEL_BOUND', 'COLLECTOR_RAW_RESULT_INCOMPLETE');
    for (const name of ['stdout', 'stderr']) child[name].on('data', data => {
      try {
        capture.feed(name, data);
        if (name !== 'stdout') return;
        lines.feed(data);
        let line;
        while ((line = lines.next()) !== null) {
          if (line.startsWith(prefix)) {
            deadline(io, ackDeadline); assert(!hello && !message, 'ROOT_START_PACKET_REUSED');
            let packet;
            try { packet = JSON.parse(line.slice(prefix.length)); } catch { throw Error('ROOT_START_JSON_INVALID'); }
            hello = verifyStaticClosePacket(key, packet, 'collector-start', requestPin);
            exactIdentity(hello.identity, io.image(first.pid)); exactIdentity(first, hello.identity);
            assert.equal(hello.invocation, proof.state.InvocationID);
            assert.equal(hello.grantSha256, grantPin.sha256);
            assert.match(hello.nonce, /^[a-f0-9]{64}$/);
            const repeated = rootManagerProof(request, root, io);
            same(repeated.state, proof.state); deadline(io, ackDeadline);
            io.send(child, staticCloseSignedPacket(key, packetPayload('root-ack', requestPin, key,
              { hello, root, deadline: at })));
          } else {
            assert(hello && !message && line, 'ORIGINAL_COLLECTOR_RESULT_ORDER');
            try { message = JSON.parse(line); } catch { throw Error('COLLECTOR_RESULT_JSON_INVALID'); }
            assert(message.schema === 'aibiz-static-close-collector-cli-v1');
            same(message.request, requestPin);
            result.originalCollectorMessage = message;
          }
        }
        if (result.streamFailures.length) stop();
      } catch (error) { recordFailure(result, 'primaryFailure', error); stop(); }
    });
    child.stdin.on('error', error => { recordFailure(result, 'streamFailures', error); stop(); });
    assert(first && !first.incomplete && first.parentPid === io.pid && first.cgroup === root.cgroup,
      'ORIGINAL_DIRECT_COLLECTOR_IMAGE_REQUIRED');
    originalProcessCommand(request, first, 48, collectArgs(requestPin, grantPin));
    restore = io.onSignal(signal => { result.resourceFailure ??= { code: 'ROOT_EXTERNAL_SIGNAL', signal }; stop(); });
    io.send(child, { protocol: 'aibiz-static-close-root-intro-v1', key });
    timer = io.timer(() => { result.resourceFailure ??= { code: 'ROOT_WHOLE_DEADLINE' }; stop(); },
      Math.max(1, at - 1000 - io.now()));
    interval = io.interval(() => {
      try {
        deadline(io, at); ownProcessLimits(io, STATIC_CLOSE_LIMITS.rootKiB);
        result.lastAllocation = checkAllocation(request, root, io);
        const live = child.pid ? io.image(child.pid) : null;
        if (live) {
          exactIdentity(first, live); assert(live.hwmKiB <= STATIC_CLOSE_LIMITS.collectorKiB);
        }
        assert(io.diskBytes(request.evidence) <= STATIC_CLOSE_LIMITS.evidenceBytes);
      } catch (error) { recordFailure(result, 'resourceFailure', error); stop(); }
    }, STATIC_CLOSE_LIMITS.sampleMs);
    await done;
    lines.finish();
    assert(hello && message, 'COLLECTOR_RAW_RESULT_INCOMPLETE');
    assert(result.collectorOutcome.code === 0 && result.collectorOutcome.signal === null
      && !result.collectorOutcome.launchError, 'ORIGINAL_COLLECTOR_CLOSE_FAILED');
    assert(message.schema === 'aibiz-static-close-collector-cli-v1' && message.status === 'ORIGINAL_CLOSE_AND_ALLOCATION_RELEASE_COLLECTED');
    same(message.request, requestPin);
    for (const field of ['primaryFailure', 'resourceFailure', 'cleanupFailure', 'ownershipFailure']) assert(message[field] === null);
    assert(message.streamFailures.length === 0 && message.publicationFailures.length === 0);
    result.collectorAcknowledgmentVerified = true;
  } catch (error) { recordFailure(result, 'primaryFailure', error); stop(); if (done) await done; }
  finally {
    if (timer) io.clearTimer(timer); if (interval) io.clearInterval(interval); restore?.();
    if (capture) result.capture = capture.finish();
    try {
      if (first) result.collectorExit = exited(io, first);
      if (proof) result.finalAllocation = checkAllocation(request, proof.root, io);
      deadline(io, at);
      const final = ownProcessLimits(io, STATIC_CLOSE_LIMITS.rootKiB);
      result.rootFinal = final;
      if (message?.observation) pinCheck(io, message.observation);
      if (message?.handoff) pinCheck(io, message.handoff);
      if (result.collectorAcknowledgmentVerified) {
        admitStaticCloseRequest(request, io); pinCheck(io, requestPin);
        result.release = observePhaseReleased(request, proof.root, io);
      }
      assert(result.managerQueries.length + (message?.managerQueries?.length ?? 0)
        + (message?.innerManagerQueries?.length ?? 0) <= STATIC_CLOSE_LIMITS.queries, 'TOTAL_MANAGER_QUERY_TRACE_BOUND');
      enforceRetainedWindow(request, null, at, result, io);
    } catch (error) { recordFailure(result, 'cleanupFailure', error); }
    result.elapsedMs = io.now() - started;
    if (result.collectorAcknowledgmentVerified && result.capture?.complete && !result.primaryFailure
      && !result.resourceFailure && !result.cleanupFailure && result.streamFailures.length === 0) {
      result.status = 'ACKNOWLEDGED_ORIGINAL_CLOSE_EVIDENCE_REQUIRES_ROOT_EXIT';
    }
    try {
      result.observation = published(io, request.evidence, 'root-result.private.json', {
        ...result, status: 'PROVISIONAL_ROOT_OBSERVATIONS', intendedStatus: result.status,
        completion: 'EXTERNAL_COORDINATOR_MUST_OBSERVE_ORIGINAL_ROOT_RETURN_EXIT_AND_RECORDING' });
      enforceRetainedWindow(request, null, at, result, io);
      if (result.status === 'ACKNOWLEDGED_ORIGINAL_CLOSE_EVIDENCE_REQUIRES_ROOT_EXIT') {
        result.handoff = message.handoff;
        result.consumerEvidence = message.consumerEvidence;
        assert(request.phase === 'consume' ? result.handoff === null && result.consumerEvidence
          && result.consumerEvidence.durableAcceptanceFileCreated === false : result.handoff && result.consumerEvidence === null);
      }
    } catch (error) {
      result.status = 'FAILED'; result.handoff = null; result.consumerEvidence = null;
      recordFailure(result, 'publicationFailures', error);
      try { published(io, request.evidence, 'root-recording-failure.private.json', {
        ...result, status: 'PROVISIONAL_ROOT_FAILURE', completion: 'NO_ACKNOWLEDGED_ROOT_RETURN' }); }
      catch (secondary) { recordFailure(result, 'publicationFailures', secondary); }
    }
  }
  return result;
}
export function createStaticCloseIO() {
  const base = createFinalizerIO();
  const environment = { ...base.env, NODE_OPTIONS: '', NODE_PATH: '',
    AIBIZ_STATIC_FINALIZER_WRAPPER_GUARD: '', AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR: '' };
  if (process.env.INVOCATION_ID) environment.INVOCATION_ID = process.env.INVOCATION_ID;
  const incoming = boundedUTF8Lines(STATIC_CLOSE_LIMITS.channelBytes, 'STDIN_CHANNEL_BOUND', 'ORIGINAL_STDIN_CHANNEL_EOF');
  return {
    ...base, pid: process.pid, invocation: process.env.INVOCATION_ID, env: environment,
    now: () => Number(process.hrtime.bigint() / 1000000n),
    wall: () => Date.now(), random: () => randomBytes(32).toString('hex'),
    createEvidence(directory) {
      privatePath(directory);
      const parent = path.dirname(directory);
      assert.equal(fs.realpathSync(parent), parent, 'NONCANONICAL_COLLECTOR_EVIDENCE_PARENT');
      const fd = fs.openSync(parent, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
      try {
        const before = fs.fstatSync(fd, { bigint: true });
        assert(before.isDirectory() && before.uid === BigInt(process.geteuid()));
        fs.mkdirSync('/proc/self/fd/' + fd + '/' + path.basename(directory), { mode: 0o700 });
        const after = fs.fstatSync(fd, { bigint: true }), named = fs.lstatSync(parent, { bigint: true });
        for (const key of ['dev', 'ino', 'uid', 'gid', 'mode']) {
          assert.equal(after[key], before[key]); assert.equal(named[key], before[key]);
        }
        base.assertPrivate(directory);
      } finally { fs.closeSync(fd); }
    },
    processLimits: () => ({
      noNewPrivileges: Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^NoNewPrivs:\s+(\d+)/m)?.[1]),
      core: fs.readFileSync('/proc/self/limits', 'utf8'),
    }),
    kernel(group) {
      assert(group.startsWith('/sys/fs/cgroup/user.slice/') && path.posix.normalize(group) === group);
      return Object.fromEntries(['memory.max', 'memory.swap.max', 'pids.max', 'cpu.max', 'memory.current',
        'memory.peak', 'memory.swap.current', 'memory.events', 'pids.events']
        .map(name => [name, fs.readFileSync(path.join(group, name), 'utf8').trim()]));
    },
    groupPids(group) {
      assert(group.startsWith('/sys/fs/cgroup/user.slice/') && path.posix.normalize(group) === group);
      return fs.readFileSync(path.join(group, 'cgroup.procs'), 'utf8').trim().split(/\s+/).filter(Boolean).map(Number);
    },
    query(unit) {
      assert.match(unit, /^(?:aibiz-static-close-(?:collector|consumer)-|aibiz-l02-finalizer-(?:wrapper|verifier)-)[a-f0-9]{32}\.service$/);
      const result = childProcess.spawnSync(FINALIZER_TOOL_PINS.systemctl.file, staticCloseManagerArgs(unit),
        { encoding: 'utf8', timeout: STATIC_CLOSE_LIMITS.managerMs, maxBuffer: 65536, env: environment });
      const raw = { pid: result.pid ?? null, status: result.status ?? null, signal: result.signal ?? null,
        error: result.error ? messageError(result.error) : null, stdout: result.stdout ?? '', stderr: result.stderr ?? '',
        identityEvidence: 'native-result-pid; live start/exe not claimed' };
      return { unit, state: parseStaticCloseUnit(raw, unit), raw };
    },
    action(unit, action, remaining) {
      assert(['stop', 'reset-failed'].includes(action) && remaining > 0 && remaining <= STATIC_CLOSE_LIMITS.cleanupMs);
      assert.match(unit, /^(?:aibiz-static-close-consumer-|aibiz-l02-finalizer-(?:wrapper|verifier)-)[a-f0-9]{32}\.service$/);
      const result = childProcess.spawnSync(FINALIZER_TOOL_PINS.systemctl.file, ['--user', action, unit],
        { encoding: 'utf8', timeout: remaining, maxBuffer: 65536, env: environment });
      return { unit, action, pid: result.pid ?? null, status: result.status ?? null, signal: result.signal ?? null,
        error: result.error ? messageError(result.error) : null, stdout: result.stdout ?? '', stderr: result.stderr ?? '',
        identityEvidence: 'native-result-pid; live start/exe not claimed' };
    },
    signal: (pid, signal) => { assert.equal(signal, 'SIGKILL'); process.kill(pid, signal); },
    wait: ms => { assert(ms > 0 && ms <= 100); return new Promise(resolve => setTimeout(resolve, ms)); },
    receive(ms) {
      assert(ms > 0 && ms <= STATIC_CLOSE_LIMITS.ackMs);
      return new Promise((resolve, reject) => {
        let timer;
        const finish = (error, packet) => {
          clearTimeout(timer); process.stdin.off('data', data); process.stdin.off('end', ended); process.stdin.pause();
          error ? reject(error) : resolve(packet);
        };
        const parse = () => {
          try {
            const line = incoming.next();
            if (line === null) return;
            let packet;
            try { packet = JSON.parse(line); } catch { return finish(Error('STDIN_CHANNEL_JSON_INVALID')); }
            finish(null, packet);
          } catch (error) { finish(error); }
        };
        const data = chunk => {
          try { incoming.feed(chunk); parse(); } catch (error) { finish(error); }
        };
        const ended = () => finish(Error('ORIGINAL_STDIN_CHANNEL_EOF'));
        timer = setTimeout(() => finish(Error('STDIN_CHANNEL_DEADLINE')), ms);
        process.stdin.on('data', data); process.stdin.once('end', ended); process.stdin.resume(); parse();
      });
    },
    emit: packet => process.stdout.write(prefix + JSON.stringify(packet) + '\n'),
    send: (child, packet) => child.stdin.write(JSON.stringify(packet) + '\n'),
  };
}
export function parseStaticCloseCollectorArguments(args) {
  const [mode, ...rest] = args;
  assert(['--prepare', '--launch', '--collect', '--inner'].includes(mode), 'EXPLICIT_COLLECTOR_ROLE_REQUIRED');
  assert(rest.length % 2 === 0);
  const values = {};
  for (let at = 0; at < rest.length; at += 2) {
    assert(rest[at]?.startsWith('--') && rest[at + 1] && !Object.hasOwn(values, rest[at]), 'DUPLICATE_COLLECTOR_ARGUMENT');
    values[rest[at]] = rest[at + 1];
  }
  const common = ['--request', '--request-sha256'];
  if (mode !== '--prepare') {
    same(Object.keys(values).sort(), [...common, ...(mode === '--inner' ? [] : ['--grant', '--grant-sha256'])].sort());
  } else {
    assert(['run', 'verify', 'consume'].includes(values['--phase']));
    const fields = ['--phase', '--plan', '--plan-sha256', '--evidence'];
    if (values['--phase'] !== 'run') fields.push('--run-receipt', '--run-sha256', '--producer-handoff', '--producer-handoff-sha256');
    if (values['--phase'] === 'consume') fields.push('--verification-receipt', '--verification-sha256', '--verifier-handoff', '--verifier-handoff-sha256');
    same(Object.keys(values).sort(), fields.sort());
  }
  for (const [flag, value] of Object.entries(values)) {
    if (flag.endsWith('sha256')) assert.match(value, /^[a-f0-9]{64}$/);
    else if (flag !== '--phase') assert.equal(path.resolve(value), value);
  }
  return { mode, values };
}
export async function runStaticCloseCollectorCLI(args, io = createStaticCloseIO(),
  runtime = { execArgv: process.execArgv, env: process.env }) {
  const { mode, values } = parseStaticCloseCollectorArguments(args);
  assert(!runtime.env.NODE_OPTIONS?.trim() && !runtime.env.AIBIZ_STATIC_FINALIZER_TRACE_DESCRIPTOR
    && runtime.env.AIBIZ_STATIC_FINALIZER_WRAPPER_GUARD !== '1', 'UNREVIEWED_COLLECTOR_PRELOAD');
  same(runtime.execArgv, ['--max-old-space-size=' + (mode === '--launch' || mode === '--inner' ? 32 : 48), '--max-semi-space-size=4']);
  if (mode === '--prepare') {
    const references = {}, flags = { run: ['--run-receipt', '--run-sha256'],
      producerHandoff: ['--producer-handoff', '--producer-handoff-sha256'],
      verification: ['--verification-receipt', '--verification-sha256'], verifierHandoff: ['--verifier-handoff', '--verifier-handoff-sha256'] };
    for (const [name, pair] of Object.entries(flags))
      if (values[pair[0]]) references[name] = { file: values[pair[0]], sha256: values[pair[1]] };
    const request = buildStaticCloseRequest({ phase: values['--phase'],
      plan: { file: values['--plan'], sha256: values['--plan-sha256'] },
      evidence: values['--evidence'], references, token: io.random().slice(0, 32) }, io);
    io.createEvidence(request.evidence);
    const pin = published(io, request.evidence, 'request.private.json', request);
    return { exitCode: 0, message: { preparedOnly: true, request: pin, executionAuthorized: false,
      unit: request.unit, collectorUnit: request.collectorUnit, aggregateSlice: request.slice } };
  }
  const requestPin = pinCheck(io, { file: values['--request'], sha256: values['--request-sha256'] });
  const request = loadRequest(requestPin, io);
  const grant = mode === '--inner' ? null : { file: values['--grant'], sha256: values['--grant-sha256'] };
  const result = mode === '--inner' ? await runStaticCloseInner(request, requestPin, io)
    : mode === '--collect' ? await collectStaticFinalizerClose(request, requestPin, grant, io)
      : await launchStaticCloseCollector(request, requestPin, grant, io);
  const successful = mode === '--inner' ? result.status === 'ORIGINAL_WRAPPER_CLOSE_CAPTURED'
    : mode === '--collect' ? result.status === 'ORIGINAL_CLOSE_AND_ALLOCATION_RELEASE_COLLECTED'
      : result.status === 'ACKNOWLEDGED_ORIGINAL_CLOSE_EVIDENCE_REQUIRES_ROOT_EXIT';
  const message = mode === '--inner' ? null : mode === '--collect' ? collectorMessage(result)
    : { schema: 'aibiz-static-close-root-cli-v1', status: result.status, request: requestPin,
      handoff: result.handoff, consumerEvidence: result.consumerEvidence, observation: result.observation ?? null,
      originalCollectorOutcome: result.collectorOutcome, primaryFailure: result.primaryFailure,
      originalWrapperOutcome: result.originalCollectorMessage?.originalWrapperOutcome ?? null,
      innerFailureSummary: result.originalCollectorMessage?.innerFailureSummary ?? null,
      collectorFailures: result.originalCollectorMessage ? {
        primaryFailure: result.originalCollectorMessage.primaryFailure,
        resourceFailure: result.originalCollectorMessage.resourceFailure,
        streamFailures: result.originalCollectorMessage.streamFailures,
        publicationFailures: result.originalCollectorMessage.publicationFailures,
        cleanupFailure: result.originalCollectorMessage.cleanupFailure,
        ownershipFailure: result.originalCollectorMessage.ownershipFailure } : null,
      managerQueries: result.managerQueries, managerActions: result.managerActions,
      resourceFailure: result.resourceFailure, streamFailures: result.streamFailures,
      publicationFailures: result.publicationFailures, cleanupFailure: result.cleanupFailure,
      completion: 'EXTERNAL_COORDINATOR_MUST_OBSERVE_THIS_ORIGINAL_RETURN_EXIT_AND_RECORDING',
      nativeAcceptance: false, parentAccepted: false };
  return { exitCode: successful ? 0 : 2, message, result };
}
export function staticCloseExitDecision(mode, image, intendedCode) {
  assert(['--prepare', '--launch', '--collect', '--inner'].includes(mode));
  const maximum = mode === '--launch' ? STATIC_CLOSE_LIMITS.rootKiB
    : mode === '--inner' ? STATIC_CLOSE_LIMITS.innerKiB : STATIC_CLOSE_LIMITS.collectorKiB;
  const complete = image && !image.incomplete && image.hwmKiB <= maximum && image.children.length === 0;
  return { effectiveCode: complete ? intendedCode : intendedCode || 2, complete: Boolean(complete),
    maximumKiB: maximum, observed: image, identityScope: 'own live kernel image at actual exit event' };
}
if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  process.once('exit', code => {
    try {
      const decision = staticCloseExitDecision(process.argv[2], finalizerProcessImage(process.pid), process.exitCode ?? code);
      process.exitCode = decision.effectiveCode;
      if (!decision.complete) console.error('STATIC_CLOSE_OWN_EXIT_RESOURCE_OR_IDENTITY_FAILURE');
    } catch { process.exitCode ||= 2; }
  });
  runStaticCloseCollectorCLI(process.argv.slice(2)).then(({ exitCode, message }) => {
    process.exitCode = exitCode;
    if (message) {
      const raw = JSON.stringify(message);
      assert(Buffer.byteLength(raw) + 1 <= STATIC_CLOSE_LIMITS.streamBytes, 'COLLECTOR_FINAL_STDOUT_BOUND');
      console.log(raw);
    }
  }).catch(error => { console.error(error.stack); process.exitCode = 2; });
}
