#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { prepareCandidate } from './prepare-native-scoped-admin-source-candidate.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(workspace, '.artifacts');
export const limits = Object.freeze({
  memory: 2 * 1024 ** 3, cpuQuota: 200, disk: 2 * 1024 ** 3,
  runtimeDisk: 1536 * 1024 ** 2, receiptDisk: 32 * 1024 ** 2,
});
export const retained = Object.freeze({
  java: '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk',
  mysql: '.artifacts/a01-host-followup-20261125-r1/mysql',
  redis: '.artifacts/a01-host-followup-20261125-r1',
  archive: 'runtime-jars/ibizlab-uaa-api.jar',
  dependencies: 'runtime-analysis/extracted/ibizlab-uaa-api',
  schema: '.artifacts/native-nonadmin-fixtures/6189aef47735/00-schema-only.sql',
  binaryReceipt: '.artifacts/a01-host-followup-20261125-r1/report-r4.private.json',
});
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = file => sha256(fs.readFileSync(file));
const loadNamespace = href => import(href);

export function ownedProperties(schema, secret) {
  assert.match(schema, /^scoped_admin_[a-f0-9]{12}$/);
  assert.match(secret, /^[a-f0-9]{128}$/);
  const url = `jdbc:mysql://127.0.0.1:13306/${schema}?useUnicode=true&characterEncoding=UTF-8&useSSL=false`;
  return {
    'eureka.client.enabled': 'false',
    'spring.cloud.bootstrap.enabled': 'false',
    'spring.cloud.discovery.enabled': 'false',
    'spring.cloud.nacos.config.enabled': 'false',
    'spring.cloud.nacos.discovery.enabled': 'false',
    'ibiz.auth.imageCaptcha.enable': 'false',
    'ibiz.auth.passwordEncryptMode': 'none',
    'ibiz.auth.passwordStorageMode': 'sm3',
    'ibiz.auth.security': 'oauth2',
    'ibiz.cacheLevel': 'L2',
    'ibiz.enablePermissionValid': 'true',
    'ibiz.jwt.expiration': '600000',
    'ibiz.jwt.secret': secret,
    'ibiz.jwt.signature': 'MAC',
    'ibiz.systemid': 'uaa',
    'jobs.enabled': 'false',
    'server.address': '127.0.0.1',
    'server.port': '13666',
    'server.uaa.port': '13666',
    'spring.datasource.driver-class-name': 'com.mysql.jdbc.Driver',
    'spring.datasource.url': url,
    'spring.datasource.username': 'owned',
    'spring.datasource.password': '',
    'spring.datasource.defaultSchema': schema,
    'spring.datasource.isSyncDBSchema': 'false',
    'spring.datasource.dynamic.datasource.master.isSyncDBSchema': 'false',
    'spring.datasource.dynamic.primary': 'master',
    'spring.datasource.dynamic.strict': 'true',
    'spring.datasource.dynamic.druid.filters': 'stat,slf4j',
    'spring.datasource.dynamic.datasource.master.driver-class-name': 'com.mysql.jdbc.Driver',
    'spring.datasource.dynamic.datasource.master.url': url,
    'spring.datasource.dynamic.datasource.master.username': 'owned',
    'spring.datasource.dynamic.datasource.master.password': '',
    'spring.datasource.dynamic.datasource.master.hikari.maximum-pool-size': '4',
    'spring.datasource.hikari.maximum-pool-size': '4',
    'spring.liquibase.enabled': 'false',
    'spring.main.allow-bean-definition-overriding': 'true',
    'spring.main.allow-circular-references': 'true',
    'spring.redis.database': '0',
    'spring.redis.host': '127.0.0.1',
    'spring.redis.port': '16379',
    'spring.servlet.multipart.max-file-size': '10MB',
    'spring.servlet.multipart.max-request-size': '20MB',
    'logging.level.root': 'WARN',
    'logging.level.liquibase': 'WARN',
    'logging.level.cn.ibizlab.util.security.ScopedOrganizationAdminPolicy': 'DEBUG',
    'logging.file.max-size': '2MB',
    'logging.file.max-history': '1',
  };
}

export function validateOwnedProperties(properties, schema) {
  assert.match(schema, /^scoped_admin_[a-f0-9]{12}$/);
  const urls = Object.entries(properties).filter(([key]) => /datasource.*\.url$/.test(key));
  assert.equal(urls.length, 2);
  for (const [, url] of urls) {
    const parsed = new URL(url.slice(5));
    assert.equal(parsed.protocol, 'mysql:');
    assert.equal(parsed.hostname, '127.0.0.1');
    assert.equal(parsed.port, '13306');
    assert.equal(parsed.pathname, `/${schema}`);
  }
  assert.equal(properties['spring.datasource.defaultSchema'], schema);
  assert.equal(properties['spring.datasource.dynamic.primary'], 'master');
  assert.equal(properties['spring.datasource.dynamic.strict'], 'true');
  assert.equal(properties['spring.redis.host'], '127.0.0.1');
  assert.equal(properties['spring.redis.port'], '16379');
  assert.equal(properties['ibiz.enablePermissionValid'], 'true');
  return true;
}

export function namespaceCommand({ directory, unit, description, launcher }) {
  return [
    '--user', `--unit=${unit}`, '--wait', '--collect',
    ...(description ? [`--description=${description}`] : []),
    `--property=MemoryMax=${limits.memory}`, '--property=MemorySwapMax=0',
    `--property=CPUQuota=${limits.cpuQuota}%`, '--property=TasksMax=128',
    '--property=RuntimeMaxSec=360', '--property=TimeoutStopSec=5', '--property=KillMode=control-group',
    '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid',
    '--unshare-ipc', '--unshare-uts', '--new-session', '--die-with-parent',
    '--ro-bind', '/', '/', '--bind', directory, directory,
    '--proc', '/proc', '--dev', '/dev',
    '--size', String(limits.runtimeDisk), '--tmpfs', '/tmp',
    '--chdir', '/tmp', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
    '--setenv', 'HOME', '/tmp', '--setenv', 'LANG', 'C.UTF-8',
    process.execPath, launcher ?? path.join(workspace, 'scripts/fixtures/OwnedScopedAdminNamespace.mjs'),
    directory, workspace,
  ];
}

export function scopedProcessIdentity(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    const argv = fs.readFileSync(`/proc/${pid}/cmdline`).toString().split('\0').filter(Boolean);
    return { pid, parentPID: Number(fields[1]), startTicks: fields[19],
      exe: fs.readlinkSync(`/proc/${pid}/exe`), argvSha256: sha256(JSON.stringify(argv)),
      namespacePids: (status.match(/^NSpid:\s+(.+)$/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean).map(Number),
      cgroup: fs.readFileSync(`/proc/${pid}/cgroup`, 'utf8').match(/^0::(.+)$/m)?.[1] };
  } catch (error) {
    if (['ENOENT', 'ESRCH', 'EACCES', 'EINVAL'].includes(error.code)) return null;
    throw error;
  }
}
export function readScopedPrivateFile(file, bound) {
  const keys = ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs', 'uid', 'mode', 'nlink'];
  const identity = stat => Object.fromEntries(keys.map(key => [key, stat[key]]));
  const before = fs.lstatSync(file);
  assert(before.isFile() && !before.isSymbolicLink() && before.nlink === 1 && before.uid === process.geteuid()
    && (before.mode & 0o077) === 0 && before.size <= bound, 'UNSAFE_PRIVATE_FILE');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    assert.deepEqual(identity(fs.fstatSync(fd)), identity(before), 'PRIVATE_FILE_CHANGED');
    const bytes = Buffer.alloc(before.size + 1); let length = 0, count;
    while (length < bytes.length && (count = fs.readSync(fd, bytes, length, bytes.length - length, null))) length += count;
    assert(length === before.size && length <= bound, 'PRIVATE_FILE_BOUND');
    assert.deepEqual(identity(fs.fstatSync(fd)), identity(before), 'PRIVATE_FILE_CHANGED');
    assert.deepEqual(identity(fs.lstatSync(file)), identity(before), 'PRIVATE_FILE_CHANGED');
    const value = bytes.subarray(0, length);
    return { path: file, bytes: length, sha256: sha256(value), identity: identity(before), text: value.toString('utf8') };
  } finally { fs.closeSync(fd); }
}
export function readScopedLaunchPacket(directory, name) {
  assert(['launch-start.private.json', 'launch-accepted.private.json'].includes(name));
  const file = path.join(directory, name), marker = file + '.complete';
  try { fs.lstatSync(marker); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const { text: empty, ...completion } = readScopedPrivateFile(marker, 0);
  assert.equal(empty, '');
  const packet = readScopedPrivateFile(file, 16384);
  const { text, ...again } = readScopedPrivateFile(marker, 0);
  assert.deepEqual(again, completion, 'COMPLETION_CHANGED');
  return { ...packet, completion };
}
export function publishScopedLaunchPacket(directory, name, packet) {
  assert(['launch-start.private.json', 'launch-accepted.private.json'].includes(name));
  const text = JSON.stringify(packet, null, 2) + '\n';
  assert(Buffer.byteLength(text) <= 16384, 'LAUNCH_PACKET_BOUND');
  fs.writeFileSync(path.join(directory, name), text, { flag: 'wx', mode: 0o600 });
  readScopedPrivateFile(path.join(directory, name), 16384);
  fs.writeFileSync(path.join(directory, name + '.complete'), '', { flag: 'wx', mode: 0o600 });
  const { text: recorded, ...pin } = readScopedLaunchPacket(directory, name);
  assert.equal(recorded, text, 'LAUNCH_PACKET_CHANGED');
  return pin;
}
export async function runOwnedScopedAdminNamespace({ directory, rootWorkspace, nonce, inputSha256 }) {
  assert.match(nonce, /^[a-f0-9]{64}$/);
  const inputFile = readScopedPrivateFile(path.join(directory, 'input.private.json'), 2 * 1024 ** 2);
  assert.equal(inputFile.sha256, inputSha256, 'INPUT_CHANGED');
  const input = JSON.parse(inputFile.text), current = scopedProcessIdentity(process.pid);
  assert.equal(input.directory, directory); assert.equal(input.workspace, rootWorkspace);
  assert.deepEqual(process.argv.slice(2), [directory, rootWorkspace]);
  assert(current && current.exe === process.execPath && current.cgroup?.endsWith('/' + input.unit), 'INNER_IDENTITY');
  for (const name of ['net', 'mnt', 'pid'])
    assert.notEqual(fs.readlinkSync('/proc/self/ns/' + name), input.hostNamespaces[name]);
  for (const row of input.sourceBindings)
    assert.equal(sha256(fs.readFileSync(path.join(rootWorkspace, row.path))), row.sha256, 'SOURCE_CHANGED');
  const payload = { contract: 'scoped-admin-launch-v1', nonceId: sha256(nonce), inputSha256,
    unit: input.unit, description: input.description,
    identity: { pid: current.pid, startTicks: current.startTicks, exe: current.exe,
      argvSha256: current.argvSha256, cgroup: current.cgroup } };
  const signature = value => createHmac('sha256', Buffer.from(nonce, 'hex')).update(JSON.stringify(value)).digest('hex');
  const witness = publishScopedLaunchPacket(directory, 'launch-start.private.json', { payload, mac: signature(payload) });
  const deadline = performance.now() + 5000;
  const checkDeadline = () => assert(performance.now() < deadline, 'LAUNCH_ACK_DEADLINE');
  let received;
  for (;;) {
    checkDeadline(); received = readScopedLaunchPacket(directory, 'launch-accepted.private.json');
    if (received) break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  const { text, ...pin } = received, ack = JSON.parse(text);
  assert.deepEqual(Object.keys(ack).sort(), ['mac', 'payload']);
  assert.match(ack.mac, /^[a-f0-9]{64}$/);
  assert(timingSafeEqual(Buffer.from(signature(ack.payload), 'hex'), Buffer.from(ack.mac, 'hex')), 'ACK_AUTHENTICATION');
  assert(ack.payload.contract === 'scoped-admin-accepted-v1' && ack.payload.nonceId === payload.nonceId
    && ack.payload.inputSha256 === inputSha256 && ack.payload.unit === input.unit
    && ack.payload.description === input.description && /^[a-f0-9]{32}$/.test(ack.payload.invocationId)
    && ack.payload.group === current.cgroup && ack.payload.inner.namespacePID === current.pid
    && ack.payload.inner.startTicks === current.startTicks && ack.payload.inner.exe === current.exe
    && ack.payload.inner.argvSha256 === current.argvSha256 && ack.payload.witnessSha256 === witness.sha256,
  'ACK_BINDING');
  const { text: repeated, ...again } = readScopedLaunchPacket(directory, 'launch-accepted.private.json') ?? {};
  assert.deepEqual(again, pin, 'ACK_CHANGED'); assert.equal(repeated, text);
  checkDeadline();
  await loadNamespace(pathToFileURL(path.join(rootWorkspace, 'scripts/fixtures/OwnedScopedAdminNamespace.mjs')).href);
}

export function claimScopedDirectory(directory, ownerId) {
  const fd = fs.openSync(directory, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd), named = fs.lstatSync(directory);
    assert(stat.isDirectory() && !named.isSymbolicLink() && stat.uid === process.geteuid()
      && (stat.mode & 0o077) === 0 && stat.dev === named.dev && stat.ino === named.ino, 'UNSAFE_OWNED_DIRECTORY');
    const identity = { dev: stat.dev, ino: stat.ino, uid: stat.uid, mode: stat.mode, birthtimeMs: stat.birthtimeMs };
    const marker = path.join(directory, '.runner-owner.private.json');
    fs.writeFileSync(marker, JSON.stringify({ ownerId, directory }) + '\n', { flag: 'wx', mode: 0o600 });
    const { text, ...pin } = readScopedPrivateFile(marker, 4096);
    return { directory, fd, identity, marker: pin };
  } catch (error) { fs.closeSync(fd); throw error; }
}
export function validateScopedDirectoryName(lease) {
  assert(lease && fs.realpathSync(lease.directory) === lease.directory, 'DIRECTORY_OWNERSHIP_UNPROVEN');
  const stat = fs.lstatSync(lease.directory);
  assert(stat.isDirectory() && !stat.isSymbolicLink(), 'DIRECTORY_REPLACED');
  for (const [key, value] of Object.entries(lease.identity)) assert.equal(stat[key], value, 'DIRECTORY_REPLACED');
  const { text, ...pin } = readScopedPrivateFile(lease.marker.path, 4096);
  assert.deepEqual(pin, lease.marker, 'DIRECTORY_CLAIM_CHANGED');
  return true;
}
export function validateScopedDirectory(lease) {
  const stat = fs.fstatSync(lease.fd);
  assert(stat.isDirectory(), 'DIRECTORY_REPLACED');
  for (const [key, value] of Object.entries(lease.identity)) assert.equal(stat[key], value, 'DIRECTORY_REPLACED');
  return validateScopedDirectoryName(lease);
}
export function readScopedAdminReceipt(directory) {
  const reportFile = readScopedPrivateFile(path.join(directory, 'report.private.json'), limits.receiptDisk);
  const report = JSON.parse(reportFile.text), publication = report.publication;
  assert(report.contract === 'owned-scoped-admin-native-http-v4'
    && report.status === 'PROVISIONAL-OWNED-SCOPED-ADMIN-HTTP'
    && publication?.protocol === 'scoped-admin-final-directory-v1'
    && publication.state === 'provisional', 'FINAL_RECEIPT_REQUIRED');
  assert.match(publication.intendedStatus, /^(?:PASS-NATIVE-SCOPED-ADMIN-HTTP|FAILED-[A-Z0-9-]+)$/);
  assert.equal(publication.directoryClaim.path, path.join(directory, '.runner-owner.private.json'));
  validateScopedDirectoryName({ directory, identity: publication.directoryIdentity, marker: publication.directoryClaim });
  const noFailure = () => {
    try { fs.lstatSync(path.join(directory, 'report-recording-failure.private.json')); assert.fail('RECORDING_FAILURE_RECORDED'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  };
  noFailure();
  const completion = path.join(directory, `report-${reportFile.sha256}.complete`);
  const before = fs.lstatSync(completion);
  assert(before.isDirectory() && !before.isSymbolicLink() && before.uid === process.geteuid()
    && (before.mode & 0o077) === 0 && fs.readdirSync(completion).length === 0, 'UNSAFE_FINAL_COMPLETION');
  const { text, ...repeated } = readScopedPrivateFile(reportFile.path, limits.receiptDisk);
  const { text: ignored, ...original } = reportFile;
  assert.deepEqual(repeated, original, 'FINAL_REPORT_CHANGED');
  const after = fs.lstatSync(completion);
  for (const key of ['dev', 'ino', 'uid', 'mode', 'birthtimeMs', 'mtimeMs', 'ctimeMs', 'nlink'])
    assert.equal(after[key], before[key], 'FINAL_COMPLETION_CHANGED');
  assert.equal(fs.readdirSync(completion).length, 0);
  noFailure();
  return { status: publication.intendedStatus, report, reportSha256: reportFile.sha256, completion };
}

function bindings() {
  const archive = path.join(workspace, retained.archive);
  const result = spawnSync('/usr/bin/unzip', ['-p', archive, 'BOOT-INF/classpath.idx'],
    { encoding: 'utf8', maxBuffer: 1024 ** 2 });
  assert.equal(result.status, 0, 'Cannot read retained native dependency order');
  const names = result.stdout.trim().split('\n').map(line => {
    const match = line.match(/^- "BOOT-INF\/lib\/([A-Za-z0-9_.-]+\.jar)"$/);
    assert.ok(match, 'Unrecognized native dependency entry');
    return match[1];
  });
  const dependencies = names.map(name => {
    const file = path.join(workspace, retained.dependencies, name);
    const original = spawnSync('/usr/bin/unzip', ['-p', archive, `BOOT-INF/lib/${name}`],
      { maxBuffer: 64 * 1024 ** 2 });
    assert.equal(original.status, 0);
    assert.equal(sha256(original.stdout), digest(file), 'Extracted dependency differs from archive');
    return { path: path.relative(workspace, file), sha256: digest(file) };
  });
  const javaManifest = path.join(workspace,
    '.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk-manifest.private.json');
  const manifest = JSON.parse(fs.readFileSync(javaManifest));
  for (const item of manifest) {
    assert.ok(!path.isAbsolute(item.path) && !item.path.split('/').includes('..'));
    assert.equal(digest(path.join(workspace, retained.java, item.path)), item.sha256);
  }
  const receipt = JSON.parse(fs.readFileSync(path.join(workspace, retained.binaryReceipt)));
  const mysql = path.join(workspace, retained.mysql, 'bin/mysqld');
  const redis = path.join(workspace, retained.redis, 'redis-server');
  assert.equal(digest(mysql), receipt.mysql.inputs.find(item => item.path.endsWith('/mysql/bin/mysqld')).sha256);
  assert.equal(digest(redis), receipt.redis.inputs.find(item => item.path.endsWith('/redis-server')).sha256);
  return {
    archive: { path: retained.archive, sha256: digest(archive) },
    schemaReference: { path: retained.schema, sha256: digest(path.join(workspace, retained.schema)) },
    dependencyIndexSha256: sha256(result.stdout), dependencies,
    jdkManifestSha256: digest(javaManifest), jdkEntriesMatched: manifest.length,
    mysql: { sha256: digest(mysql), receiptMatches: true },
    redis: { sha256: digest(redis), receiptMatches: true },
  };
}

export async function preflightOwnedScopedAdminHttp({ output } = {}) {
  assert.ok(output, '--output is required');
  const directory = path.resolve(output);
  assert.equal(fs.realpathSync(path.dirname(directory)), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^scoped-admin-http-owned-[a-z0-9-]+$/);
  try { fs.lstatSync(directory); assert.fail('Existing receipts must be preserved'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  fs.mkdirSync(directory, { mode: 0o700 });
  const ownerId = randomUUID(), outputLease = claimScopedDirectory(directory, ownerId);
  const unit = `scoped-admin-http-${randomUUID().replaceAll('-', '')}.service`;
  const description = `scoped-admin-owned-${randomUUID().replaceAll('-', '')}`;
  const candidateDirectory = path.join(artifacts, `scoped-admin-candidate-${randomUUID()}`);
  const report = {
    contract: 'owned-scoped-admin-native-http-v4',
    status: 'FAILED-PREFLIGHT', startedAt: new Date().toISOString(), limits, unit, description,
    sharedWrites: false, dockerLifecycle: false, networkExternal: false,
    bootstrapAuthority: 'native-global-bootstrap-only', organizationOwnerAccepted: false,
    parentClosed: false, httpExecuted: false, startupAttempted: false,
    managerCalls: [], recordingFailures: [],
    hostNamespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(name =>
      [name, fs.readlinkSync(`/proc/self/ns/${name}`)])),
  };
  const identity = scopedProcessIdentity(process.pid);
  let candidateLease, nonce, inputSha256, launcher, args, ownership, waiter, done = false;
  let launchAttempted = false, exitCode, exitSignal, spawnError, primaryError, monitorError;
  const descriptors = {}, streamBytes = { stdout: 0, stderr: 0 };
  const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
  const recordError = error => {
    report.status = 'FAILED-RECORDING';
    if (report.recordingFailures.length < 16)
      report.recordingFailures.push({ code: error.code, message: error.message.slice(0, 1000) });
    monitorError ??= error;
  };
  function manager(action) {
    assert.match(unit, /^scoped-admin-http-[a-f0-9]{32}\.service$/);
    assert(['show', 'stop'].includes(action));
    assert(report.managerCalls.length < 2048, 'MANAGER_CALL_BOUND');
    const commandArgs = ['--user', action, unit, ...(action === 'show'
      ? ['--property=LoadState,ActiveState,MainPID,ControlGroup,InvocationID,Description'] : [])];
    const result = spawnSync('/usr/bin/systemctl', commandArgs,
      { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
    report.managerCalls.push({ action, unit, pid: result.pid, startNotSampled: true,
      status: result.status, signal: result.signal, error: result.error?.code });
    assert.equal(result.status, 0, 'MANAGER_FAILED'); assert.equal(result.signal, null); assert(!result.error);
    if (action === 'stop') return result.status;
    const state = {};
    for (const line of result.stdout.trim().split('\n')) {
      const at = line.indexOf('=');
      assert(at > 0 && !Object.hasOwn(state, line.slice(0, at)), 'INVALID_UNIT_STATE');
      state[line.slice(0, at)] = line.slice(at + 1);
    }
    return state;
  }
  const absent = state => state.LoadState === 'not-found' && state.ActiveState === 'inactive'
    && state.MainPID === '0' && state.ControlGroup === '' && state.InvocationID === '';
  const shape = state => state.LoadState === 'loaded' && ['active', 'activating', 'deactivating'].includes(state.ActiveState)
    && state.Description === description && /^[a-f0-9]{32}$/.test(state.InvocationID)
    && /^[1-9]\d*$/.test(state.MainPID) && state.ControlGroup.startsWith('/user.slice/')
    && path.posix.normalize(state.ControlGroup) === state.ControlGroup && state.ControlGroup.endsWith('/' + unit);
  const stableProcess = (actual, expected) => actual && ['pid', 'startTicks', 'exe', 'argvSha256', 'cgroup']
    .every(key => actual[key] === expected[key]);
  function witness() {
    const received = readScopedLaunchPacket(directory, 'launch-start.private.json');
    if (!received) return null;
    const { text, ...pin } = received, packet = JSON.parse(text);
    assert.deepEqual(Object.keys(packet).sort(), ['mac', 'payload']);
    assert.match(packet.mac, /^[a-f0-9]{64}$/);
    const mac = createHmac('sha256', Buffer.from(nonce, 'hex')).update(JSON.stringify(packet.payload)).digest();
    assert(timingSafeEqual(mac, Buffer.from(packet.mac, 'hex')), 'WITNESS_AUTHENTICATION');
    return { ...pin, payload: packet.payload };
  }
  function establish(state) {
    if (!launchAttempted || spawnError || done && (exitCode !== 0 || exitSignal) || !shape(state)) return null;
    const packet = witness(); if (!packet) return null;
    const payload = packet.payload, innerIdentity = payload.identity;
    assert(payload.contract === 'scoped-admin-launch-v1' && payload.nonceId === sha256(nonce)
      && payload.inputSha256 === inputSha256 && payload.unit === unit && payload.description === description, 'WITNESS_BINDING');
    const nodeArgv = sha256(JSON.stringify([process.execPath, launcher, directory, workspace]));
    assert(innerIdentity && Number.isSafeInteger(innerIdentity.pid) && innerIdentity.pid > 0
      && /^\d+$/.test(innerIdentity.startTicks) && innerIdentity.exe === process.execPath
      && innerIdentity.argvSha256 === nodeArgv && innerIdentity.cgroup === state.ControlGroup, 'INNER_IDENTITY');
    const main = scopedProcessIdentity(Number(state.MainPID));
    const index = args.indexOf('/usr/bin/bwrap');
    const bwrapArgv = sha256(JSON.stringify(args.slice(index)));
    assert(main && main.cgroup === state.ControlGroup && BigInt(main.startTicks) >= BigInt(identity.startTicks)
      && (main.exe === '/usr/bin/bwrap' && main.argvSha256 === bwrapArgv
        || main.exe === process.execPath && main.argvSha256 === nodeArgv), 'MAIN_IDENTITY');
    const candidates = fs.readFileSync('/sys/fs/cgroup' + state.ControlGroup + '/cgroup.procs', 'utf8')
      .trim().split(/\s+/).filter(Boolean).map(Number).map(scopedProcessIdentity).filter(Boolean)
      .filter(row => row.cgroup === state.ControlGroup && row.startTicks === innerIdentity.startTicks
        && row.exe === innerIdentity.exe && row.argvSha256 === nodeArgv && row.namespacePids.at(-1) === innerIdentity.pid);
    assert.equal(candidates.length, 1, 'INNER_HOST_MAPPING');
    const inner = candidates[0], seen = new Set(); let cursor = inner;
    for (let depth = 0; cursor && cursor.pid !== main.pid && depth < 8; depth++) {
      assert(!seen.has(cursor.pid) && cursor.cgroup === main.cgroup, 'LAUNCH_ANCESTRY');
      seen.add(cursor.pid); cursor = scopedProcessIdentity(cursor.parentPID);
    }
    assert(stableProcess(cursor, main), 'LAUNCH_ANCESTRY');
    assert.deepEqual(manager('show'), state, 'LAUNCH_UNIT_CHANGED');
    assert(stableProcess(scopedProcessIdentity(main.pid), main)
      && stableProcess(scopedProcessIdentity(inner.pid), inner), 'LAUNCH_PROCESS_CHANGED');
    const accepted = { contract: 'scoped-admin-accepted-v1', nonceId: sha256(nonce), inputSha256,
      unit, description, invocationId: state.InvocationID, group: state.ControlGroup,
      main: Object.freeze({ ...main }),
      inner: Object.freeze({ ...inner, namespacePID: innerIdentity.pid }), witnessSha256: packet.sha256 };
    const mac = createHmac('sha256', Buffer.from(nonce, 'hex')).update(JSON.stringify(accepted)).digest('hex');
    const ack = publishScopedLaunchPacket(directory, 'launch-accepted.private.json', { payload: accepted, mac });
    return { accepted, packet, ack };
  }
  function owned(state) {
    assert(ownership && shape(state), 'OWNERSHIP_UNCERTAIN_STOP_WITHHELD');
    const proof = ownership.accepted;
    assert(state.InvocationID === proof.invocationId && state.ControlGroup === proof.group
      && Number(state.MainPID) === proof.main.pid && stableProcess(scopedProcessIdentity(proof.main.pid), proof.main),
    'OWNERSHIP_CHANGED_STOP_WITHHELD');
    assert.deepEqual(witness(), ownership.packet, 'WITNESS_CHANGED');
    const { text, ...ack } = readScopedLaunchPacket(directory, 'launch-accepted.private.json') ?? {};
    assert.deepEqual(ack, ownership.ack, 'ACK_CHANGED');
  }
  try {
    report.unitBeforeLaunch = manager('show');
    assert(absent(report.unitBeforeLaunch), 'UNIT_NOT_FRESH');
    const head = spawnSync('/usr/bin/git', ['-C', path.join(workspace, 'scripts'), 'rev-parse', 'HEAD'],
      { encoding: 'utf8', timeout: 5000, maxBuffer: 65536 });
    assert.equal(head.status, 0, 'Cannot bind the scripts repository revision');
    report.repository = { path: 'scripts', head: head.stdout.trim(), uncommittedCandidate: true };
    report.inputs = bindings();
    report.candidate = prepareCandidate({ output: candidateDirectory, onOutputCreated(created) {
      assert.equal(created, candidateDirectory); assert(!candidateLease, 'DUPLICATE_CREATION_CALLBACK');
      candidateLease = claimScopedDirectory(created, ownerId);
    } });
    assert(candidateLease, 'CANDIDATE_CREATION_PROOF_MISSING');
    validateScopedDirectory(candidateLease);
    report.sourceBindings = [
      'scripts/rehearse-owned-scoped-admin-http.mjs',
      'scripts/prepare-native-scoped-admin-source-candidate.mjs',
      'scripts/fixtures/OwnedScopedAdminNamespace.mjs',
      'scripts/fixtures/OwnedScopedAdminBootstrap.groovy',
      'scripts/fixtures/OwnedScopedAdminApplication.java',
      'scripts/tests/rehearse-owned-scoped-admin-http.test.mjs',
      'scripts/tests/native-scoped-admin-source-candidate.test.mjs',
    ].map(relative => ({ path: relative, sha256: digest(path.join(workspace, relative)) }));
    for (const name of ['launch-start.private.json', 'launch-accepted.private.json'])
      for (const suffix of ['', '.complete']) {
        try { fs.lstatSync(path.join(directory, name + suffix)); assert.fail('PROOF_NOT_FRESH'); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    nonce = randomBytes(32).toString('hex');
    const input = JSON.stringify({ directory, workspace, candidateDirectory, unit, description, retained, limits,
      hostNamespaces: report.hostNamespaces, sourceBindings: report.sourceBindings });
    inputSha256 = sha256(input);
    fs.writeFileSync(path.join(directory, 'input.private.json'), input, { flag: 'wx', mode: 0o600 });
    launcher = path.join(directory, 'launcher.private.mjs');
    fs.writeFileSync(launcher, `import {runOwnedScopedAdminNamespace} from ${JSON.stringify(pathToFileURL(path.join(workspace,
      'scripts/rehearse-owned-scoped-admin-http.mjs')).href)};\n`
      + `try { await runOwnedScopedAdminNamespace(${JSON.stringify({ directory, rootWorkspace: workspace, nonce, inputSha256 })}); }\n`
      + `catch(error) { console.error(error.stack); process.exitCode=1; }\n`, { flag: 'wx', mode: 0o600 });
    args = namespaceCommand({ directory, unit, description, launcher });
    report.command = { executable: '/usr/bin/systemd-run', args };
    for (const name of ['stdout', 'stderr'])
      descriptors[name] = fs.openSync(path.join(directory, `waiter.${name}.private.log`), 'wx', 0o600);
    const deadline = performance.now() + 390_000;
    waiter = spawn('/usr/bin/systemd-run', args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: directory });
    launchAttempted = true;
    report.waiterFirst = scopedProcessIdentity(waiter.pid);
    for (const name of ['stdout', 'stderr']) waiter[name].on('data', bytes => {
      try {
        const available = Math.max(0, 1024 ** 2 - streamBytes[name]);
        if (available) fs.writeSync(descriptors[name], bytes.subarray(0, available));
        streamBytes[name] += bytes.length;
        assert(streamBytes[name] <= 1024 ** 2, 'WAITER_STREAM_BOUND');
      } catch (error) { recordError(error); }
    });
    waiter.once('error', error => { spawnError = error; monitorError ??= error; });
    waiter.once('close', (code, signal) => {
      exitCode = code; exitSignal = signal; done = true;
      for (const name of ['stdout', 'stderr']) {
        try { fs.closeSync(descriptors[name]); delete descriptors[name]; } catch (error) { recordError(error); }
      }
    });
    while (!done && !monitorError) {
      assert(performance.now() < deadline, 'OUTER_DEADLINE');
      if (!ownership) {
        ownership = establish(manager('show'));
        if (ownership) report.launchOwnership = ownership;
      }
      if (!done && !monitorError) await wait(200);
    }
    report.execution = { status: exitCode, signal: exitSignal, error: spawnError?.code, streamBytes };
    if (done && (exitCode !== 0 || exitSignal)) throw spawnError ?? new Error('NAMESPACE_EXIT_FAILED');
    if (monitorError) throw monitorError;
    assert(done && exitCode === 0 && exitSignal === null, 'NAMESPACE_EXIT_FAILED');
    assert(ownership, 'OWN_START_NOT_PROVEN');
    const innerPath = path.join(directory, 'namespace-report.private.json');
    if (fs.existsSync(innerPath)) {
      report.inner = JSON.parse(readScopedPrivateFile(innerPath, 2 * 1024 ** 2).text);
      report.status = report.inner.status;
      report.httpExecuted = report.inner.httpExecuted;
      report.startupAttempted = report.inner.startupAttempted;
      if (report.inner.isolation) {
        assert.notEqual(report.inner.isolation.network, report.hostNamespaces.net);
        assert.notEqual(report.inner.isolation.mount, report.hostNamespaces.mnt);
        assert.notEqual(report.inner.isolation.pid, report.hostNamespaces.pid);
      }
    }
    assert.equal(report.status, 'PASS-NATIVE-SCOPED-ADMIN-HTTP', report.inner?.failure?.code ?? 'NAMESPACE_RESULT_FAILED');
  } catch (error) {
    primaryError = error;
    report.status = 'FAILED-PREFLIGHT-OR-ISOLATION';
    report.failure = error.message;
  } finally {
    report.execution ??= { status: exitCode, signal: exitSignal, error: spawnError?.code, streamBytes };
    report.cleanup = { unitInactive: false, cgroupRemoved: false, releaseProven: false, candidateRemoved: false };
    try {
      let state = manager('show');
      report.unitAfterExecution = state;
      if (launchAttempted && ['active', 'activating', 'deactivating'].includes(state.ActiveState)) {
        owned(state); assert.deepEqual(manager('show'), state, 'UNIT_CHANGED_BEFORE_STOP'); owned(state);
        report.ownedUnitStopStatus = manager('stop');
      }
      const stopDeadline = performance.now() + 5000;
      while (!absent(state)) {
        assert(performance.now() < stopDeadline, 'UNIT_EXIT_NOT_PROVEN');
        await wait(100); state = manager('show');
      }
      const group = ownership?.accepted.group;
      assert(!launchAttempted || group, 'UNPROVEN_LAUNCH_CGROUP');
      assert(!group || !fs.existsSync('/sys/fs/cgroup' + group), 'CGROUP_EXIT_NOT_PROVEN');
      if (waiter && !done) {
        const waiterDeadline = performance.now() + 5000;
        while (!done) { assert(performance.now() < waiterDeadline, 'WAITER_EXIT_NOT_PROVEN'); await wait(10); }
      }
      const processes = (ownership ? [ownership.accepted.main, ownership.accepted.inner] : []).map(value => {
        const current = scopedProcessIdentity(value.pid);
        return { expected: value, current, exited: !current || current.startTicks !== value.startTicks };
      });
      assert(processes.every(value => value.exited), 'OWNED_PROCESS_EXIT_NOT_PROVEN');
      report.cleanup.unitInactive = true; report.cleanup.cgroupRemoved = Boolean(group && !fs.existsSync('/sys/fs/cgroup' + group));
      report.cleanup.ephemeralDataRemovedWithNamespace = report.cleanup.unitInactive && report.cleanup.cgroupRemoved;
      report.cleanup.releaseEvidence = { unit: { ...state }, group, processes, waiterDone: done,
        cgroupAbsent: report.cleanup.cgroupRemoved };
      report.cleanup.releaseProven = Boolean(launchAttempted && ownership && done
        && report.cleanup.unitInactive && report.cleanup.cgroupRemoved);
    } catch (error) {
      report.cleanupFailure = { code: error.code, message: error.message };
      report.status = 'FAILED-OWNED-RESOURCE-CLEANUP';
    }
    try {
      if (candidateLease) {
        assert(!launchAttempted || report.cleanup.releaseProven, 'CANDIDATE_STILL_IN_USE');
        validateScopedDirectory(candidateLease); validateScopedDirectory(candidateLease);
        fs.rmSync(candidateDirectory, { recursive: true });
      } else assert(!fs.existsSync(candidateDirectory), 'CANDIDATE_OWNERSHIP_UNPROVEN');
      report.cleanup.candidateRemoved = !fs.existsSync(candidateDirectory);
    } catch (error) {
      report.candidateCleanupFailure = { code: error.code, message: error.message };
      report.status = 'FAILED-OWNED-RESOURCE-CLEANUP';
    } finally {
      if (candidateLease) try { fs.closeSync(candidateLease.fd); } catch (error) { recordError(error); }
    }
    if (!launchAttempted || done)
      for (const name of Object.keys(descriptors)) {
        try { fs.closeSync(descriptors[name]); delete descriptors[name]; } catch (error) { recordError(error); }
      }
    if (report.status === 'PASS-NATIVE-SCOPED-ADMIN-HTTP'
      && (!report.cleanup.ephemeralDataRemovedWithNamespace
        || !report.cleanup.candidateRemoved || !report.inner?.dataCleanup?.exactOwnedSchemasDropped
        || !Array.isArray(report.inner?.cleanup) || !report.inner.cleanup.every(item => item.exited))) {
      report.status = 'FAILED-OWNED-RESOURCE-CLEANUP';
    }
    report.finishedAt = new Date().toISOString();
    report.waiterDone = done;
    report.execution = { status: exitCode, signal: exitSignal, error: spawnError?.code, streamBytes };
    Object.defineProperty(report, 'primaryError', { value: primaryError, enumerable: false });
    report.publication = { protocol: 'scoped-admin-final-directory-v1', committed: false };
    let provisionalPin;
    const failureReceipt = () => {
      validateScopedDirectoryName(outputLease);
      const fallback = JSON.stringify({ status: 'FAILED-RECORDING', failure: report.failure,
        cleanupFailure: report.cleanupFailure, candidateCleanupFailure: report.candidateCleanupFailure,
        recordingFailures: report.recordingFailures }) + '\n';
      assert(Buffer.byteLength(fallback) <= 16384);
      const files = fs.readdirSync(directory); assert(files.length < 4096);
      assert(files.reduce((sum, name) => sum + fs.lstatSync(path.join(directory, name)).size, 0)
        + Buffer.byteLength(fallback) <= limits.receiptDisk, 'RECEIPT_DISK_BOUND');
      fs.writeFileSync(path.join(directory, 'report-recording-failure.private.json'), fallback,
        { flag: 'wx', mode: 0o600 });
    };
    try {
      validateScopedDirectory(outputLease);
      const files = fs.readdirSync(directory);
      assert(files.length <= 4094, 'RECEIPT_FILE_COUNT_BOUND');
      assert(!files.includes('report-recording-failure.private.json'), 'RECORDING_FAILURE_RECORDED');
      const evidence = files.map(name => {
        const stat = fs.lstatSync(path.join(directory, name));
        assert(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1, 'UNSAFE_RECEIPT_FILE');
        return { path: name, bytes: stat.size };
      });
      const total = evidence.reduce((sum, row) => sum + row.bytes, 0);
      assert(total <= limits.receiptDisk, 'RECEIPT_DISK_BOUND');
      report.evidence = evidence.map(row => ({ ...row, sha256: digest(path.join(directory, row.path)) }));
      if (report.recordingFailures.length) report.status = 'FAILED-RECORDING';
      const provisional = { ...report, status: 'PROVISIONAL-OWNED-SCOPED-ADMIN-HTTP',
        publication: { protocol: report.publication.protocol, state: 'provisional', intendedStatus: report.status,
          directoryIdentity: outputLease.identity, directoryClaim: outputLease.marker } };
      const text = JSON.stringify(provisional, null, 2) + '\n';
      assert(total + Buffer.byteLength(text) + 4096 <= limits.receiptDisk, 'RECEIPT_DISK_BOUND');
      fs.writeFileSync(path.join(directory, 'report.private.json'), text, { flag: 'wx', mode: 0o600 });
      const { text: recorded, ...pin } = readScopedPrivateFile(path.join(directory, 'report.private.json'), limits.receiptDisk);
      assert.equal(recorded, text, 'PROVISIONAL_REPORT_CHANGED');
      provisionalPin = pin;
    } catch (error) {
      recordError(error);
    }
    let outputClosed = false;
    try { fs.closeSync(outputLease.fd); outputClosed = true; }
    catch (error) { recordError(error); }
    if (outputClosed && provisionalPin && report.recordingFailures.length === 0 && Object.keys(descriptors).length === 0) {
      try {
        validateScopedDirectoryName(outputLease);
        const { text, ...current } = readScopedPrivateFile(provisionalPin.path, limits.receiptDisk);
        assert.deepEqual(current, provisionalPin, 'PROVISIONAL_REPORT_CHANGED');
        const completion = path.join(directory, `report-${provisionalPin.sha256}.complete`);
        report.publication = { protocol: report.publication.protocol, committed: false,
          reportSha256: provisionalPin.sha256, completion };
        // The exclusive empty directory is the final I/O; no handle closes follow acceptance.
        fs.mkdirSync(completion, { mode: 0o700 });
        report.publication.committed = true;
      } catch (error) { recordError(error); }
    }
    if (report.recordingFailures.length) {
      try { failureReceipt(); } catch (error) { recordError(error); }
    }
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } } });
    const report = await preflightOwnedScopedAdminHttp({ output: values.output });
    const receipt = report.publication?.committed ? readScopedAdminReceipt(path.resolve(values.output)) : null;
    if (receipt) assert.equal(receipt.status, report.status, 'FINAL_STATUS_MISMATCH');
    if (report.status === 'PASS-NATIVE-SCOPED-ADMIN-HTTP')
      assert.equal(receipt?.status, report.status, 'FINAL_RECEIPT_REQUIRED');
    console.log(JSON.stringify({
      status: receipt?.status ?? report.status, receiptCommitted: Boolean(receipt),
      completion: receipt?.completion, httpExecuted: report.httpExecuted,
      stage: report.inner?.stage, failure: report.inner?.failure?.code ?? report.failure,
      recordingFailures: report.recordingFailures,
      cleanup: report.cleanup, report: path.join(path.resolve(values.output), 'report.private.json'),
    }, null, 2));
    if (report.status !== 'PASS-NATIVE-SCOPED-ADMIN-HTTP') process.exitCode = 1;
  } catch (error) {
    console.error(`Owned native HTTP rehearsal refused: ${error.message}`);
    process.exitCode = 1;
  }
}
