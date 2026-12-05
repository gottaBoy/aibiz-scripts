import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import {
  MODELING_PROVIDER, MODELING_PRODUCTION, MODELING_LIMITS, streamModelingPin,
  assertModelingArchiveName, validateModelingProduction, modelingClasspath, validateModelingDelta,
  validateModelingOutput, modelingBuildPlan, parseModelingBuildArguments,
  buildModelingObservationProvider, runModelingArtifactInner,
  readModelingLaunchPacket, publishModelingLaunchPacket,
} from '../prepare-modeling-observation-provider.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const root = fs.mkdtempSync(path.join(workspace, '.artifacts/modeling-provider-ack-deadline-fix-20261205-tests-'));
fs.chmodSync(root, 0o700);
const sha = data => createHash('sha256').update(data).digest('hex');
const children = `/proc/self/task/${process.pid}/children`;
const originalHooks = Object.fromEntries(['readFileSync', 'writeFileSync', 'mkdirSync', 'openSync'].map(key => [key, fs[key]]));
const originalChildren = Object.fromEntries(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']
  .map(key => [key, childProcess[key]]));
assert(process.execArgv.includes('--max-old-space-size=192'));
assert(process.execArgv.includes('--max-semi-space-size=4'));
assert(process.execArgv.includes('--test-isolation=none'));
assert.equal(fs.readFileSync(children, 'utf8').trim(), '');
const firstStat = fs.readFileSync('/proc/self/stat', 'utf8');
const first = { observedAtUtc: new Date().toISOString(), pid: process.pid,
  startTicks: firstStat.slice(firstStat.lastIndexOf(')') + 2).split(' ')[19], exe: fs.readlinkSync('/proc/self/exe') };
fs.writeFileSync(path.join(root, 'start.private.json'), JSON.stringify(first, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const deadline = setTimeout(() => { console.error('FOCUSED_NODE_DEADLINE_60S'); process.exit(1); }, 60000);
deadline.unref();

test('normal fresh module imports perform no writes child launch baseline read or automatic activation', async () => {
  let calls = 0;
  const read = fs.readFileSync;
  try {
    for (const key of ['writeFileSync', 'mkdirSync']) fs[key] = () => { calls++; throw Error('Unexpected mutation'); };
    fs.readFileSync = (file, ...args) => {
      assert.notEqual(file, path.join(workspace, MODELING_PROVIDER.provider));
      return read(file, ...args);
    };
    for (const key of Object.keys(originalChildren)) childProcess[key] = () => { calls++; throw Error('Unexpected child'); };
    syncBuiltinESMExports();
    const imported = await import(pathToFileURL(path.join(workspace, 'scripts/prepare-modeling-observation-provider.mjs')).href
      + '?inert=' + randomUUID());
    assert.equal(imported.MODELING_PROVIDER.sha256, MODELING_PROVIDER.sha256);
  } finally {
    Object.assign(fs, originalHooks); Object.assign(childProcess, originalChildren); syncBuiltinESMExports();
  }
  assert.equal(calls, 0);
});
test('only the exact b8d provider and additions-only major61 reviewed production roles are selected', () => {
  assert.equal(MODELING_PROVIDER.bytes, 325037966);
  assert.equal(MODELING_PROVIDER.sha256, 'b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c');
  const rows = MODELING_PRODUCTION.map(row => ({ entry: row.entry, bytes: row.classBytes, sha256: row.classSha256, major: 61 }));
  validateModelingProduction(rows);
  for (const changed of [rows.slice(1), [...rows, rows[0]],
    rows.map((row, i) => i ? row : { ...row, entry: 'Witness.class' }),
    rows.map((row, i) => i ? row : { ...row, major: 55 }),
    rows.map((row, i) => i ? row : { ...row, sha256: '0'.repeat(64) }),
    rows.map((row, i) => i ? row : { ...row, bytes: row.bytes + 1 })])
    assert.throws(() => validateModelingProduction(changed));
});
test('streamed readonly input hashing preserves all input bytes and rejects hardlinks and symlinks', () => {
  const file = path.join(root, 'input.bin'), bytes = Buffer.alloc(200003, 39);
  fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
  const actual = streamModelingPin(file);
  assert.equal(actual.sha256, sha(bytes)); assert.equal(actual.bytes, bytes.length);
  assert.deepEqual(fs.readFileSync(file), bytes);
  const symlink = path.join(root, 'symlink.bin'); fs.symlinkSync(file, symlink);
  assert.throws(() => streamModelingPin(symlink), /SYMLINK/);
  const hardlink = path.join(root, 'hardlink.bin'); fs.linkSync(file, hardlink);
  assert.throws(() => streamModelingPin(hardlink), /SINGLE_LINK/);
  assert.throws(() => streamModelingPin(root), /SINGLE_LINK/);
  assert.throws(() => streamModelingPin(root + '/../' + path.basename(root) + '/input.bin'), /CANONICAL/);
});
test('fresh owner output creation refuses adoption overwrite traversal foreign parent and dangling links', () => {
  const base = path.join(root, 'workspace'); fs.mkdirSync(base); fs.mkdirSync(path.join(base, '.artifacts'));
  const output = path.join(base, '.artifacts/modeling-observation-provider-20261205-unit00001');
  validateModelingOutput(output, base, true);
  assert.equal(fs.statSync(output).uid, process.geteuid());
  assert.equal(fs.statSync(output).mode & 0o777, 0o700);
  assert.throws(() => validateModelingOutput(output, base), /OUTPUT_NOT_FRESH/);
  for (const value of [output + '/child', output + '/../escape', path.join(base, 'shared'),
    path.join(base, '.artifacts/modeling-observation-provider-20261204-old')])
    assert.throws(() => validateModelingOutput(value, base));
  const dangling = path.join(base, '.artifacts/modeling-observation-provider-20261205-dangling');
  fs.symlinkSync('/nonexistent-owned-modeling-test', dangling);
  assert.throws(() => validateModelingOutput(dangling, base));
});
test('classpath parsing retains actual index order for the exact 496 declared dependency set', () => {
  const dependencies = Array.from({ length: 496 }, (_, i) => ({ path: '/sealed/lib-' + i + '.jar' }));
  const names = dependencies.map(row => path.basename(row.path)).reverse();
  const index = names.map(name => '- "' + name + '"').join('\n') + '\n';
  assert.deepEqual(modelingClasspath(index, dependencies), names.map(name => 'BOOT-INF/lib/' + name));
  for (const changed of [index.replace('lib-495.jar', '../lib-495.jar'),
    index.replace('lib-494.jar', 'lib-495.jar'), index.split('\n').slice(1).join('\n'),
    index.replace('lib-495.jar', 'unknown.jar'), index.trimEnd() + ' '])
    assert.throws(() => modelingClasspath(changed, dependencies));
  assert.throws(() => modelingClasspath(index, dependencies.slice(1)));
});
function entry(name, sha256 = 'a'.repeat(64), method = 0) {
  return { entry: name, sha256, method, bytes: 3, compressedBytes: 3, crc: 4,
    time: 1, timeLocal: '1980-01-01T00:00', modified: '1980-01-01T00:00:00Z',
    access: null, created: null, comment: 'preserved', extra: 'yv4AAA==' };
}
function fixtures() {
  const before = { archiveComment: 'original', archiveCommentWasNull: false,
    entries: [entry('META-INF/MANIFEST.MF'), entry('old.class'), entry('config.properties')] };
  const targets = Object.fromEntries(MODELING_PRODUCTION.map(row => [row.entry, row.classSha256]));
  const after = { ...before, entries: [...before.entries,
    ...MODELING_PRODUCTION.map(row => entry(row.entry, row.classSha256, 8))] };
  return { before, after, targets };
}
test('addition delta preserves every original metadata payload and position without arbitrary replacement', () => {
  const { before, after, targets } = fixtures();
  assert.deepEqual(validateModelingDelta(before, after, 'additions', targets),
    { existingEntries: 3, added: 2, replaced: 0, completePayloadMetadataOrderVerified: true });
});
for (const [name, change] of [
  ['unrelated payload', f => { f.after.entries[1] = { ...f.after.entries[1], sha256: 'b'.repeat(64) }; }],
  ['entry order', f => { [f.after.entries[0], f.after.entries[1]] = [f.after.entries[1], f.after.entries[0]]; }],
  ['method', f => { f.after.entries[1] = { ...f.after.entries[1], method: 8 }; }],
  ['unsupported method', f => { f.after.entries[1] = { ...f.after.entries[1], method: 99 }; }],
  ['comment', f => { f.after.entries[1] = { ...f.after.entries[1], comment: 'changed' }; }],
  ['timestamp', f => { f.after.entries[1] = { ...f.after.entries[1], time: 5 }; }],
  ['extra', f => { f.after.entries[1] = { ...f.after.entries[1], extra: null }; }],
  ['missing metadata role', f => { f.after.entries[1] = { ...f.after.entries[1] }; delete f.after.entries[1].created; }],
  ['archive comment', f => { f.after.archiveComment = 'changed'; }],
  ['duplicate', f => { f.after.entries[1] = f.after.entries[0]; }],
  ['unknown added class', f => { f.after.entries[3] = { ...f.after.entries[3], entry: 'Witness.class' }; }],
  ['added class bytes', f => { f.after.entries[3] = { ...f.after.entries[3], sha256: 'b'.repeat(64) }; }],
  ['missing original', f => { f.after.entries.splice(1, 1); }],
]) test('complete delta refuses ' + name, () => {
  const f = fixtures(); change(f);
  assert.throws(() => validateModelingDelta(f.before, f.after, 'additions', f.targets));
});
test('outer delta permits exactly the nested module and preserves classpath manifest and unrelated libraries', () => {
  const before = { archiveComment: '', archiveCommentWasNull: true, entries: [
    entry('META-INF/MANIFEST.MF'), entry('BOOT-INF/classpath.idx'), entry(MODELING_PROVIDER.module),
    entry('BOOT-INF/lib/unrelated.jar')] };
  const after = structuredClone(before), digest = 'c'.repeat(64);
  Object.assign(after.entries[2], { sha256: digest, bytes: 9, compressedBytes: 9, crc: 99 });
  validateModelingDelta(before, after, 'module', { [MODELING_PROVIDER.module]: digest });
  for (const index of [0, 1, 3]) {
    const bad = structuredClone(after); bad.entries[index].sha256 = 'd'.repeat(64);
    assert.throws(() => validateModelingDelta(before, bad, 'module', { [MODELING_PROVIDER.module]: digest }));
  }
  assert.throws(() => validateModelingDelta(before, before, 'module', { [MODELING_PROVIDER.module]: digest }));
});
test('archive traversal signed path and unsupported replacement names refuse', () => {
  for (const name of ['../x', '/x', 'a//b', 'a\\b', 'a/./b', 'a/../b', 'C:/x', 'x\0',
    'META-INF/X.SF', 'META-INF/X.RSA', 'META-INF/SIG-X']) assert.throws(() => assertModelingArchiveName(name));
  for (const name of ['BOOT-INF/', 'META-INF/MANIFEST.MF', MODELING_PROVIDER.module]) assertModelingArchiveName(name);
});
test('build argument admission requires one explicit build exact output and frozen plan hash', () => {
  const args = ['--build', '--output', '/owned/fresh', '--plan-sha256', 'a'.repeat(64)];
  assert.deepEqual(parseModelingBuildArguments(args), { output: '/owned/fresh', planSha256: 'a'.repeat(64) });
  for (const bad of [[], args.slice(0, 3), [...args, '--deploy'], ['--activate', ...args.slice(1)],
    [...args.slice(0, 4), 'latest'], [...args.slice(0, 3), '--skip-checks', args[4]]])
    assert.throws(() => parseModelingBuildArguments(bad));
});
const scoped = (implementation, scope) =>
  new Function('scope', 'with(scope){return (' + implementation.toString() + '); }')(scope);
function packetAPIs(scope) {
  scope.readModelingLaunchPacket = scoped(readModelingLaunchPacket, scope);
  scope.publishModelingLaunchPacket = scoped(publishModelingLaunchPacket, scope);
}
for (const name of ['launch-start.private.json', 'launch-accepted.private.json'])
test('publication helper exposes readiness only after the complete single-link packet: ' + name, () => {
  const directory = fs.mkdtempSync(path.join(root, 'publication-'));
  const packet = path.join(directory, name), completion = packet + '.complete';
  const originalWrite = fs.writeFileSync, observations = [];
  const value = { payload: { unicode: '中文😀e\u0301' }, mac: 'a'.repeat(64) };
  try {
    fs.writeFileSync = (file, data, options) => {
      if (![packet, completion].includes(file)) return originalWrite(file, data, options);
      const fd = fs.openSync(file, options.flag, options.mode);
      try {
        if (file === packet) {
          observations.push(readModelingLaunchPacket(directory, name));
          assert.equal(observations.at(-1), null, 'visible in-progress packet must remain pending');
          originalWrite(fd, data);
        } else {
          assert.equal(data, '');
          observations.push(readModelingLaunchPacket(directory, name));
          assert.deepEqual(JSON.parse(observations.at(-1).text), value,
            'empty marker creation is already a complete publication boundary');
        }
      } finally { fs.closeSync(fd); }
    };
    const published = publishModelingLaunchPacket(directory, name, value);
    assert.equal(published.completion.bytes, 0);
    assert.equal(published.identity.nlink, 1); assert.equal(published.completion.identity.nlink, 1);
    assert.equal(observations.length, 2);
  } finally { fs.writeFileSync = originalWrite; }
  const before = fs.readFileSync(packet);
  assert.throws(() => publishModelingLaunchPacket(directory, name, {}), { code: 'EEXIST' });
  assert.deepEqual(fs.readFileSync(packet), before);
});
test('publication reader keeps incomplete bytes pending and refuses unsafe completion markers', () => {
  const directory = fs.mkdtempSync(path.join(root, 'publication-'));
  const name = 'launch-start.private.json', packet = path.join(directory, name), completion = packet + '.complete';
  fs.writeFileSync(packet, '{', { flag: 'wx', mode: 0o600 });
  assert.equal(readModelingLaunchPacket(directory, name), null);
  fs.symlinkSync(packet, completion);
  assert.throws(() => readModelingLaunchPacket(directory, name), /UNSAFE_LAUNCH_PACKET/);
  fs.unlinkSync(completion);
  fs.linkSync(packet, completion);
  assert.throws(() => readModelingLaunchPacket(directory, name), /UNSAFE_LAUNCH_PACKET/);
  fs.unlinkSync(completion);
  fs.writeFileSync(completion, 'unfinished', { flag: 'wx', mode: 0o600 });
  assert.throws(() => readModelingLaunchPacket(directory, name), /UNSAFE_LAUNCH_PACKET/);
});
export async function controlledOuter(options = {}, implementation = buildModelingObservationProvider) {
  const output = '/tiny/output', unit = 'aibiz-modeling-provider-' + 'a'.repeat(32) + '.service';
  const group = '/user.slice/' + unit, events = [], open = new Set();
  const files = new Map(), handles = new Map(), nonce = '37'.repeat(32);
  let stopped = false, closed = false, launched = false, fd = 100, clock = 100, round = 0, innerLive = true, activeQueries = 0;
  let intervalLive = true, completeWitness, completionGeneration = 0, validWitnessText;
  const waiter = new EventEmitter(); waiter.pid = 43;
  waiter.stdout = new EventEmitter(); waiter.stderr = new EventEmitter();
  const absent = { LoadState: 'not-found', ActiveState: 'inactive', MainPID: '0', ControlGroup: '', InvocationID: '' };
  const active = { LoadState: 'loaded', ActiveState: 'active', MainPID: '44', ControlGroup: group,
    InvocationID: 'b'.repeat(32), Description: 'tiny-description', ...options.state };
  const plan = { output, unit, description: 'tiny-description', reviewedFiles: [], sources: [], libraries: [],
    tools: [{ path: '/tiny/offline-network-guard', sha256: 'c'.repeat(64) }],
    provider: { path: '/tiny/provider', sha256: 'd'.repeat(64) }, tmp: output + '/tmp' };
  const planHash = sha(JSON.stringify(plan, null, 2) + '\n');
  const nodeArgv = sha(JSON.stringify(['/tiny/node', '--max-old-space-size=96', '--max-semi-space-size=4', output + '/inner.private.mjs']));
  const main = { pid: 44, startTicks: '200', exe: '/usr/bin/bwrap', cgroup: group, argvSha256: 'main-argv', parentPID: 1,
    namespacePids: [44], rssKiB: 1, hwmKiB: 1, children: [45], ...options.main };
  const child = { pid: 45, startTicks: '201', exe: '/usr/bin/bwrap', cgroup: group, argvSha256: 'child-argv', parentPID: 44,
    namespacePids: [45, 1], rssKiB: 1, hwmKiB: 1, children: [46] };
  const inner = { pid: 46, startTicks: '202', exe: '/tiny/node', cgroup: group, argvSha256: nodeArgv, parentPID: 45,
    namespacePids: [46, 2], rssKiB: 1, hwmKiB: 1, children: [], ...options.inner };
  const enoent = () => Object.assign(new Error('missing controlled file'), { code: 'ENOENT' });
  const stat = file => {
    if (!files.has(file)) throw enoent();
    return { dev: 1, ino: 20, size: Buffer.byteLength(files.get(file)), mtimeMs: 1, ctimeMs: 1,
      nlink: 1, uid: 1000, mode: 0o100600, isFile: () => true, isSymbolicLink: () => false,
      ...(file.endsWith('launch-start.private.json') ? options.witnessStat : {}),
      ...(file.endsWith('.complete') ? { ino: 30 + completionGeneration, ...options.completionStat } : {}) };
  };
  const pin = file => {
    if (!files.has(file)) throw enoent();
    return { path: file, bytes: Buffer.byteLength(files.get(file)), sha256: sha(files.get(file)) };
  };
  const write = (_root, name, value) => {
    const file = path.join(_root, name);
    assert(!files.has(file), 'controlled exclusive write');
    files.set(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
    if (name === 'launch-accepted.private.json.complete') events.push('accepted');
    return pin(file);
  };
  if (options.existingProof) files.set(output + '/launch-start.private.json', '{}');
  if (options.existingCompletion) files.set(output + '/launch-start.private.json.complete', '');
  function addWitness() {
    if (options.noWitness) return;
    const key = options.oldNonce ?? nonce;
    const payload = { contract: 'modeling-launch-start-v1', nonceId: sha(key),
      planSha256: options.oldPlan ? '0'.repeat(64) : planHash, unit, description: plan.description,
      identity: { pid: 2, startTicks: '202', exe: '/tiny/node', cgroup: group, argvSha256: nodeArgv,
        ...options.witnessIdentity } };
    const mac = options.badMac ? '0'.repeat(64) : createHmac('sha256', Buffer.from(key, 'hex')).update(JSON.stringify(payload)).digest('hex');
    validWitnessText = JSON.stringify({ payload, mac }, null, 2) + '\n';
    const text = options.malformedWitness ? '{' : validWitnessText;
    completeWitness = () => {
      files.set(output + '/launch-start.private.json', text);
      files.set(output + '/launch-start.private.json.complete', '');
      events.push('witness-completed');
    };
    if (options.delayedWitness || options.incompleteWitness) files.set(output + '/launch-start.private.json', '');
    else completeWitness();
  }
  const readFile = file => {
    if (typeof file === 'number') file = handles.get(file).file;
    if (files.has(file)) return files.get(file);
    if (file.endsWith('memory.events')) return 'max 0\noom 0\n';
    if (file.endsWith('pids.events')) return 'max 0\n';
    if (file.endsWith('cgroup.procs')) return innerLive ? '44\n45\n46\n' : '44\n45\n';
    return '0';
  };
  const image = pid => pid === 42 ? { pid: 42, startTicks: '100', exe: '/tiny/node', rssKiB: 1, hwmKiB: 1, children: [] }
    : pid === 43 ? closed ? null : { pid: 43, startTicks: '101', exe: '/usr/bin/systemd-run',
      rssKiB: 1, hwmKiB: 1, children: [], cgroup: '/outside' }
    : stopped ? null : pid === 44 ? main : pid === 45 ? child : pid === 46 && innerLive ? inner : null;
  const env = { assert, path, hash: sha, workspace: '/tiny', self: '/tiny/preparer.mjs', pathToFileURL,
    createHmac, timingSafeEqual, randomBytes: size => { assert.equal(size, 32); return Buffer.from(nonce, 'hex'); },
    process: { pid: 42, execPath: '/tiny/node', execArgv: ['--max-old-space-size=96', '--max-semi-space-size=4'], geteuid: () => 1000, umask() {} },
    performance: { now: () => clock += 100 }, MODELING_LIMITS: { ...MODELING_LIMITS,
      workMs: options.deadline ? 0 : options.incompleteWitness ? 1800 : 165000 },
    modelingBuildPlan: () => plan, validateModelingOutput() {},
    check: row => row, tree: () => [], write, streamModelingPin: pin, image,
    fs: { constants: fs.constants, mkdirSync() {},
      existsSync: file => files.has(file) || file === '/sys/fs/cgroup' + group && launched && !stopped,
      lstatSync: stat, fstatSync: value => stat(handles.get(value).file), readFileSync: readFile,
      openSync(file, flags) {
        if (flags === 'wx') { assert(!files.has(file)); files.set(file, ''); }
        else if (!files.has(file)) throw enoent();
        const value = ++fd; open.add(value); handles.set(value, { file, offset: 0 }); return value;
      },
      readSync(value, buffer, offset, length) {
        const handle = handles.get(value), bytes = Buffer.from(files.get(handle.file));
        const count = Math.min(length, bytes.length - handle.offset);
        bytes.copy(buffer, offset, handle.offset, handle.offset + count); handle.offset += count; return count;
      },
      writeSync(value, data) {
        assert(open.has(value), 'late data must reach an open log'); events.push('late-data');
        const file = handles.get(value).file; files.set(file, files.get(file) + data.toString());
      },
      closeSync(value) { assert(open.delete(value)); handles.delete(value); events.push('descriptor-close'); } },
    unitState: () => {
      if (stopped || !launched && !options.preexisting) return { state: { ...absent } };
      activeQueries++;
      return { state: { ...active, ...(options.changeDuringStart && activeQueries >= 2 ? { InvocationID: 'e'.repeat(32) } : {}) } };
    },
    unitAbsent: state => state.LoadState === 'not-found',
    spawn: () => { launched = true; addWitness(); return waiter; },
    spawnSync(command, args) {
      assert.equal(command, '/usr/bin/systemctl'); assert.deepEqual(args, ['--user', 'stop', unit]);
      events.push('owned-stop'); stopped = true;
      if (!closed) {
        waiter.stdout.emit('data', Buffer.from('late output'));
        queueMicrotask(() => { events.push('waiter-close'); closed = true; waiter.emit('close', 1, null); });
      }
      return { status: 0 };
    },
    setInterval(callback) {
      const tick = () => {
        if (!intervalLive) return;
        if (options.launchAlreadyFailed) { closed = true; waiter.emit('close', 1, null); }
        const completing = options.delayedWitness && round === 1;
        if (completing) completeWitness();
        if (round > 0 && !completing && !options.incompleteWitness && !options.deadline) {
          if (options.driftStart) main.startTicks = '999';
          if (options.driftInvocation) active.InvocationID = 'd'.repeat(32);
          if (options.tamperWitness) files.set(output + '/launch-start.private.json', '{}');
          if (options.replaceCompletion) completionGeneration++;
          innerLive = false;
          if (options.success) stopped = true;
          if (!closed) { closed = true; events.push('waiter-close'); waiter.emit('close', options.success ? 0 : 1, null); }
        }
        callback(); round++;
        if (options.replaceRejectedProof && round === 1) {
          files.set(output + '/launch-start.private.json', validWitnessText);
          events.push('rejected-proof-replaced');
        }
        assert(round <= 12, 'controlled timer must terminate');
        if (intervalLive) queueMicrotask(tick);
      };
      queueMicrotask(tick);
      return 1;
    }, clearInterval() { intervalLive = false; },
    setTimeout, clearTimeout, console: { log() {} },
  };
  files.set(output + '/inner-result.private.json', JSON.stringify({ status: options.success
    ? 'PASS_PRIVATE_ARTIFACT_DELTA_AND_DETERMINISTIC_REPLAY' : 'FAILED' }));
  packetAPIs(env);
  const fn = scoped(implementation, env);
  const result = await fn({ output, planSha256: planHash });
  return { result, events, open, files, rounds: round };
}
test('publication actual outer waits for a visible incomplete witness then accepts the same completed packet', async () => {
  const { result, events, rounds } = await controlledOuter({ delayedWitness: true });
  assert(result.launchOwnership); assert.equal(result.stop, 0);
  assert.equal(result.ownershipRefusal, undefined);
  assert.equal(rounds, 3);
  assert(events.indexOf('witness-completed') < events.indexOf('accepted'));
});
test('publication actual outer leaves an uncompleted witness pending until the unchanged work deadline', async () => {
  const { result, events, rounds } = await controlledOuter({ incompleteWitness: true });
  assert.equal(result.launchOwnership, undefined); assert.equal(result.stop, undefined);
  assert.equal(result.ownershipRefusal, undefined);
  assert.match(result.cleanupFailure.message, /OWNERSHIP_UNCERTAIN_STOP_WITHHELD/);
  assert(!events.includes('accepted')); assert(rounds > 1);
});
test('publication actual outer latches rejection of a completed malformed witness despite later valid replacement', async () => {
  const { result, events, rounds } = await controlledOuter({ malformedWitness: true, replaceRejectedProof: true });
  assert.equal(rounds, 1); assert.match(result.ownershipRefusal, /JSON/);
  assert.equal(result.launchOwnership, undefined); assert.equal(result.stop, undefined);
  assert(events.includes('rejected-proof-replaced')); assert(!events.includes('accepted'));
});
test('actual outer body withholds adoption and stop when a failed launch is followed by a matching foreign unit', async () => {
  const { result, events } = await controlledOuter({ noWitness: true, launchAlreadyFailed: true });
  assert.equal(result.status, 'FAILED');
  assert.equal(result.ownedObservation, undefined);
  assert.equal(result.stop, undefined);
  assert(!events.includes('owned-stop'));
  assert.match(result.cleanupFailure.message, /OWNERSHIP_UNCERTAIN_STOP_WITHHELD/);
});
for (const [name, options] of [
  ['preexisting unit', { preexisting: true }],
  ['wrong description', { state: { Description: 'foreign' } }],
  ['wrong invocation', { state: { InvocationID: 'invalid' } }],
  ['invocation changes during start proof', { changeDuringStart: true }],
  ['wrong cgroup', { state: { ControlGroup: '/user.slice/foreign.service' } }],
  ['wrong main PID', { state: { MainPID: '99' } }],
  ['stale main start', { main: { startTicks: '99' } }],
  ['wrong main exe', { main: { exe: '/foreign/tool' } }],
  ['wrong inner start', { witnessIdentity: { startTicks: '203' } }],
  ['wrong inner exe', { inner: { exe: '/foreign/node' } }],
  ['wrong namespace PID', { inner: { namespacePids: [46, 3] } }],
  ['wrong ancestry', { inner: { parentPID: 99 } }],
  ['wrong argv', { inner: { argvSha256: 'foreign' } }],
  ['bad signature', { badMac: true }],
  ['stale or cross-run nonce', { oldNonce: '19'.repeat(32) }],
  ['stale plan', { oldPlan: true }],
  ['preexisting proof file', { existingProof: true }],
  ['preexisting completion marker', { existingCompletion: true }],
  ['malformed completed witness', { malformedWitness: true }],
  ['symlink completion marker', { completionStat: { isSymbolicLink: () => true } }],
  ['hardlink completion marker', { completionStat: { nlink: 2 } }],
  ['public completion marker', { completionStat: { mode: 0o100644 } }],
  ['nonempty completion marker', { completionStat: { size: 1 } }],
  ['symlink witness', { witnessStat: { isSymbolicLink: () => true } }],
  ['hardlink witness', { witnessStat: { nlink: 2 } }],
  ['foreign witness owner', { witnessStat: { uid: 99 } }],
  ['public witness mode', { witnessStat: { mode: 0o100644 } }],
]) test('actual ownership and cleanup branches refuse ' + name, async () => {
  const { result, events } = await controlledOuter(options);
  assert.equal(result.ownedObservation, undefined);
  assert.equal(result.stop, undefined);
  assert(!events.includes('owned-stop'));
});
for (const [name, options] of [['main PID reuse', { driftStart: true }],
  ['invocation reuse', { driftInvocation: true }], ['changed witness', { tamperWitness: true }],
  ['replaced completion marker', { replaceCompletion: true }]])
test('cleanup withholds stop after proven start followed by ' + name, async () => {
  const { result, events } = await controlledOuter(options);
  assert(result.ownedObservation);
  assert.equal(result.stop, undefined);
  assert(!events.includes('owned-stop'));
  assert.match(result.cleanupFailure.message, /OWNERSHIP_UNCERTAIN_STOP_WITHHELD/);
});
test('proven own start permits exact cleanup after inner failure and nonzero waiter, retaining the primary failure', async () => {
  const { result, events, open, files } = await controlledOuter();
  assert(result.launchOwnership);
  assert.equal(result.status, 'FAILED'); assert.equal(result.failure.message, 'WINDOW_FAILED');
  assert.equal(result.waiterCode, 1); assert.equal(result.stop, 0);
  assert(events.includes('accepted') && events.includes('owned-stop'));
  assert.equal(result.cleanupFailure, undefined); assert.equal(open.size, 0);
  assert.equal(JSON.parse(files.get('/tiny/output/inner-result.private.json')).status, 'FAILED');
  const ack = JSON.parse(files.get('/tiny/output/launch-accepted.private.json'));
  assert.equal(ack.mac, createHmac('sha256', Buffer.from('37'.repeat(32), 'hex')).update(JSON.stringify(ack.payload)).digest('hex'));
  assert.equal(ack.payload.main.pid, 44); assert.equal(ack.payload.main.startTicks, '200');
  assert.equal(ack.payload.inner.pid, 46); assert.equal(ack.payload.inner.namespacePID, 2);
  assert.equal(ack.payload.invocationId, 'b'.repeat(32));
});
test('actual outer body preserves late output and close after proven-owned deadline cleanup', async () => {
  const { result, events, open } = await controlledOuter({ deadline: true });
  assert.equal(result.status, 'FAILED'); assert.equal(result.resources.monitorFailure, 'OVERALL_WORK_DEADLINE');
  assert.equal(result.waiterDone, true); assert.equal(result.waiterCode, 1); assert.equal(open.size, 0);
  assert(events.indexOf('late-data') > events.indexOf('owned-stop'));
  assert(events.lastIndexOf('descriptor-close') > events.indexOf('waiter-close'));
  assert.equal(result.cleanupFailure, undefined);
});
test('genuine successful proof and inner result retain the same bounded artifact contract without cleanup stop', async () => {
  const { result, events, open } = await controlledOuter({ success: true });
  assert.equal(result.status, 'PASS_PRIVATE_ARTIFACT_DELTA_AND_DETERMINISTIC_REPLAY');
  assert(result.launchOwnership && result.cleanup.unitAbsent && result.cleanup.cgroupAbsent);
  assert(!events.includes('owned-stop')); assert.equal(open.size, 0);
});
export async function controlledInner(options = {}) {
  const output = '/inside/output', unit = 'aibiz-modeling-provider-' + 'a'.repeat(32) + '.service';
  const group = '/user.slice/' + unit, nonce = '37'.repeat(32), planSha256 = 'a'.repeat(64), files = new Map();
  const identity = { pid: 2, startTicks: '202', exe: '/tiny/node', cgroup: group, argvSha256: 'node-argv' };
  const plan = { output, unit, description: 'tiny-description', reviewedFiles: [], sources: [],
    namespaces: Object.fromEntries(['net', 'pid', 'mnt', 'user', 'ipc', 'uts'].map(name => [name, 'host-' + name])),
    tmp: output + '/tmp', classes: output + '/classes', compile: { command: '/never/execute/javac', args: [] } };
  let compileCalls = 0, clock = 1000, waits = 0, fd = 100, finishAck, ackReads = 0;
  const handles = new Map(), timing = [];
  const pin = file => ({ path: file, sha256: sha(files.get(file)), bytes: Buffer.byteLength(files.get(file)) });
  const stat = file => {
    if (!files.has(file)) throw Object.assign(new Error('controlled missing packet'), { code: 'ENOENT' });
    return { dev: 1, ino: file.endsWith('.complete') ? 30 : 20, mtimeMs: 1, ctimeMs: 1,
      isFile: () => true, isSymbolicLink: () => false, nlink: 1, uid: 1000,
      mode: file.includes('launch-accepted') && options.publicAck ? 0o100644 : 0o100600,
      size: Buffer.byteLength(files.get(file)),
      ...(file.endsWith('launch-accepted.private.json.complete') ? options.completionStat : {}) };
  };
  const write = (_root, name, value) => {
    const file = path.join(_root, name);
    assert(!files.has(file)); files.set(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
    if (name === 'launch-start.private.json.complete') {
      const witness = JSON.parse(files.get(output + '/launch-start.private.json'));
      assert.equal(witness.mac, createHmac('sha256', Buffer.from(nonce, 'hex'))
        .update(JSON.stringify(witness.payload)).digest('hex'));
      const payload = { contract: 'modeling-launch-accepted-v1', nonceId: options.staleNonce ? '0'.repeat(64) : sha(nonce),
        planSha256, unit, description: plan.description, invocationId: 'b'.repeat(32), group,
        main: { pid: 44 }, inner: { pid: 46, namespacePID: 2, startTicks: '202', exe: identity.exe, argvSha256: identity.argvSha256 },
        witnessSha256: pin(output + '/launch-start.private.json').sha256 };
      const mac = options.badMac ? '0'.repeat(64) : createHmac('sha256', Buffer.from(nonce, 'hex')).update(JSON.stringify(payload)).digest('hex');
      finishAck = () => {
        files.set(output + '/launch-accepted.private.json', options.malformedAck ? '{' : JSON.stringify({ payload, mac }) + '\n');
        files.set(output + '/launch-accepted.private.json.complete', '');
        timing.push({ phase: 'completion', at: clock });
      };
      if (options.delayedAck || options.incompleteAck) files.set(output + '/launch-accepted.private.json', '');
      else finishAck();
    }
    return pin(file);
  };
  const nativeRead = file => {
    if (files.has(file)) return files.get(file);
    if (file.endsWith('/memory.max')) return String(MODELING_LIMITS.memory);
    if (file.endsWith('/memory.swap.max')) return '0';
    if (file.endsWith('/pids.max')) return '64';
    if (file.endsWith('/cpu.max')) return '200000 100000';
    if (file === '/proc/self/limits') return 'Max core file size        0        0        bytes\n';
    if (file === '/proc/self/status') return 'NoNewPrivs:\t1\nSeccomp:\t2\n';
    if (file === '/proc/net/dev') return 'header1\nheader2\n lo: 0\n';
    if (file === '/proc/net/route') return 'Iface Destination\n';
    if (file === '/proc/self/mountinfo') return ['/', output, plan.tmp, '/tmp', '/run']
      .map((name, i) => `1 0 0:1 / ${name} ${i ? 'rw' : 'ro'} - tmpfs root rw`).join('\n');
    throw Error('unexpected controlled read ' + file);
  };
  const env = { assert, fs: { constants: fs.constants, readFileSync: nativeRead, existsSync: file => files.has(file),
    readlinkSync: file => 'inner-' + path.basename(file),
    lstatSync: stat, fstatSync: value => stat(handles.get(value).file),
    openSync(file) { stat(file); const value = ++fd; handles.set(value, { file, offset: 0 }); return value; },
    readSync(value, buffer, offset, length) {
      const handle = handles.get(value), bytes = Buffer.from(files.get(handle.file));
      if (handle.file.endsWith('launch-accepted.private.json') && handle.offset === 0) {
        ackReads++;
        if (options.readCrossesDeadline && ackReads === 1
          || options.repeatedReadCrossesDeadline && ackReads === 2) clock = 6000;
        timing.push({ phase: 'packet-read', number: ackReads, at: clock });
      }
      const count = Math.min(length, bytes.length - handle.offset);
      bytes.copy(buffer, offset, handle.offset, handle.offset + count); handle.offset += count; return count;
    },
    closeSync(value) { assert(handles.delete(value)); },
    mkdirSync() {
      if (options.precompileCrossesDeadline) clock = 6000;
      timing.push({ phase: 'classes-directory', at: clock });
    } },
    process: { pid: 2, execPath: '/tiny/node', geteuid: () => 1000 }, path, hash: sha, createHmac,
    timingSafeEqual(left, right) {
      const authenticated = timingSafeEqual(left, right);
      if (options.authenticationCrossesDeadline) clock = 6000;
      timing.push({ phase: 'authentication', at: clock });
      return authenticated;
    },
    performance: { now: () => clock }, MODELING_LIMITS, check: row => row,
    image: () => identity, write, streamModelingPin: pin,
    bounded: async () => {
      compileCalls++; timing.push({ phase: 'compile-callback', at: clock });
      return { closeObserved: true, code: 7, signal: null };
    },
    setTimeout(callback, delay) {
      assert.equal(delay, 10); waits++; assert(waits <= 5);
      clock += 1000;
      if (options.delayedAck && waits === 1) { clock = options.ackCompleteAt ?? clock; finishAck(); }
      queueMicrotask(callback); return 1;
    }, clearTimeout,
  };
  packetAPIs(env);
  const actual = scoped(runModelingArtifactInner, env);
  const result = await actual(plan, planSha256, nonce);
  assert.equal(handles.size, 0);
  return { result, files, compileCalls, waits, timing };
}
for (const [name, at, expected] of [['just before deadline', 5999, 1],
  ['at exact deadline', 6000, 0], ['after deadline', 6001, 0]])
test('ack admission ' + name + ' uses a strict monotonic boundary', async () => {
  const { result, compileCalls, timing } = await controlledInner({ delayedAck: true, ackCompleteAt: at });
  assert.equal(timing.find(row => row.phase === 'completion').at, at);
  assert.equal(compileCalls, expected);
  assert.equal(Boolean(result.launchAccepted), Boolean(expected));
  if (expected) {
    assert.equal(timing.find(row => row.phase === 'compile-callback').at, 5999);
    assert.match(result.failure.message, /COMMAND_FAILED: compile/);
  } else assert.match(result.failure.message, /LAUNCH_ACCEPTANCE_DEADLINE/);
});
for (const [name, options, phase] of [
  ['packet read', { readCrossesDeadline: true }, 'packet-read'],
  ['authentication', { authenticationCrossesDeadline: true }, 'authentication'],
  ['repeated pin read', { repeatedReadCrossesDeadline: true }, 'packet-read'],
  ['precompile preparation', { precompileCrossesDeadline: true }, 'classes-directory'],
])
test('ack admission refuses when ' + name + ' crosses the deadline', async () => {
  const { result, compileCalls, timing } = await controlledInner(options);
  assert.equal(compileCalls, 0);
  assert.match(result.failure.message, /LAUNCH_ACCEPTANCE_DEADLINE/);
  assert(timing.some(row => row.phase === phase && row.at === 6000));
  assert(!timing.some(row => row.phase === 'compile-callback'));
});
test('publication actual inner waits for an incomplete ACK then accepts the same completed packet', async () => {
  const { result, compileCalls, waits } = await controlledInner({ delayedAck: true });
  assert.equal(waits, 1); assert.equal(compileCalls, 1); assert(result.launchAccepted);
  assert.match(result.failure.message, /COMMAND_FAILED: compile/);
});
test('publication actual inner keeps an uncompleted ACK pending until the unchanged five-second deadline', async () => {
  const { result, compileCalls, waits } = await controlledInner({ incompleteAck: true });
  assert.equal(compileCalls, 0); assert(waits > 1);
  assert.match(result.failure.message, /LAUNCH_ACCEPTANCE_DEADLINE/);
});
test('actual inner witness authenticates the outer ACK before reaching a controlled compile failure', async () => {
  const { result, files, compileCalls } = await controlledInner();
  assert.equal(compileCalls, 1); assert.equal(result.status, 'FAILED');
  assert.match(result.failure.message, /COMMAND_FAILED: compile/);
  assert(result.launchAccepted && files.has('/inside/output/launch-start.private.json'));
});
for (const [name, options, failure] of [['signature', { badMac: true }, /LAUNCH_ACK_AUTHENTICATION/],
  ['stale nonce binding', { staleNonce: true }, /LAUNCH_ACK_BINDING/],
  ['public ACK mode', { publicAck: true }, /UNSAFE_LAUNCH_PACKET/],
  ['malformed completed ACK', { malformedAck: true }, /JSON/],
  ['symlink completion', { completionStat: { isSymbolicLink: () => true } }, /UNSAFE_LAUNCH_PACKET/],
  ['hardlink completion', { completionStat: { nlink: 2 } }, /UNSAFE_LAUNCH_PACKET/],
  ['nonempty completion', { completionStat: { size: 1 } }, /UNSAFE_LAUNCH_PACKET/]])
test('actual inner function rejects ' + name + ' before any compile', async () => {
  const { result, compileCalls } = await controlledInner(options);
  assert.equal(compileCalls, 0); assert.equal(result.status, 'FAILED');
  assert.match(result.failure.message, failure);
});
test('actual frozen plan compiles only two production sources and helper with exact prior classpath and no activation', () => {
  const output = path.join(workspace, '.artifacts/modeling-observation-provider-20261205-node-plan-' + randomUUID());
  const plan = modelingBuildPlan(output);
  assert.equal(fs.existsSync(output), false);
  assert.equal(plan.libraries.length, 496); assert.equal(plan.tools.length, 8);
  assert.equal(plan.sources.length, 3);
  assert(plan.sources.every(row => !row.path.includes('/src/test/') && !row.path.endsWith('pom.xml')));
  assert.deepEqual(plan.compile.args.slice(-3), plan.sources.map(row => row.snapshot));
  assert.equal(plan.compile.args[plan.compile.args.indexOf('-classpath') + 1], plan.libraries.map(row => row.path).join(':'));
  for (const value of ['--release', '17', '-proc:none', '-implicit:none', '-sourcepath']) assert(plan.compile.args.includes(value));
  assert.equal(plan.compile.args[plan.compile.args.indexOf('-sourcepath') + 1], '');
  assert.equal(plan.automaticActivation, false); assert.equal(plan.loadedTargetJdkOrRoleAcceptance, false);
  assert.deepEqual(plan.helperCommands.map(row => row.label), ['tiny-zip', 'build-a', 'build-b', 'verify-artifacts']);
  assert(plan.helperCommands.length <= 7);
  assert.equal(MODELING_LIMITS.memory, 448 * 1024 ** 2);
  assert.equal(MODELING_LIMITS.output, 1024 ** 3);
  assert.equal(MODELING_LIMITS.aggregateKiB, 640 * 1024);
  const java = fs.readFileSync(path.join(workspace, 'scripts/fixtures/PrepareModelingObservationProvider.java'), 'utf8');
  assert(java.includes('new ZipFile(') && java.includes('new ZipOutputStream(') && java.includes('Files.mismatch('));
  assert(!java.includes('Class.forName(') && !java.includes('readAllBytes()'));
  for (const row of MODELING_PRODUCTION) assert(java.includes(row.classSha256));
});
after(() => {
  clearTimeout(deadline);
  for (const [key, value] of Object.entries(originalHooks)) assert.equal(fs[key], value);
  for (const [key, value] of Object.entries(originalChildren)) assert.equal(childProcess[key], value);
  assert.equal(fs.readFileSync(children, 'utf8').trim(), '');
  const stat = fs.readFileSync('/proc/self/stat', 'utf8'), status = fs.readFileSync('/proc/self/status', 'utf8');
  const result = { root, first, pid: process.pid, startTicks: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19],
    observedAtUtc: new Date().toISOString(), heapMiB: 192, semiSpaceMiB: 4,
    rssKiB: Number(status.match(/^VmRSS:\s+(\d+)/m)[1]),
    hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)[1]), children: '', hooksRestored: true,
    jvmArchiveOrProductionBuildInvoked: false, newOwnershipProtocolNativeRun: false,
    oldArtifactRunBoundToOriginalPreparer: true, completedPublicationBoundary: true,
    monotonicAckAdmissionDeadline: true };
  assert(result.hwmKiB <= 448 * 1024);
  fs.writeFileSync(path.join(root, 'result.private.json'), JSON.stringify(result, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(result));
});
