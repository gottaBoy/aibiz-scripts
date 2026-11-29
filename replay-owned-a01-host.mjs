#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { validateOwnedHostA01Plan } from './run-owned-host-a01.mjs';
import {
  validateA01CurrentAccessSelection, verifyOwnedA01CurrentAccessProvider,
} from './prepare-owned-a01-current-access-provider.mjs';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(import.meta.dirname, '..');
const artifacts = path.join(workspace, '.artifacts');
const baselineRoot = path.join(artifacts, 'a01-host-followup-20261125-r1');
const baselinePlan = path.join(baselineRoot, 'plan-a01-sealed-r3.private.json');
const baselinePlanSha = '68b0cb53b30082203e51a44748e0a474ded136fc43f321c6515cf7de321c438a';
const oldSnapshotSha = '6f251fa7ec627e467af01a8c82566d2fa2ec5f637df62261cf3edad069823765';
const coldDirectory = path.join(artifacts,
  'native-nonadmin-fixtures/6189aef47735/backend-host-a01-20261125-r1/mysql-data');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

export function inventory(directory) {
  const rows = [];
  const visit = relative => {
    for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
      const name = path.posix.join(relative, entry.name);
      assert.equal(entry.isSymbolicLink(), false, 'A01 inputs must not contain symlinks');
      if (entry.isDirectory()) visit(name);
      else {
        assert.ok(entry.isFile(), 'A01 inputs must be regular files');
        const bytes = fs.readFileSync(path.join(directory, name));
        rows.push({ path: name, bytes: bytes.length, sha256: hash(bytes) });
      }
    }
  };
  visit('');
  return rows.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

export function matchingDatadirProcesses(directory, proc = '/proc') {
  const argument = `--datadir=${path.resolve(directory)}`;
  const found = [];
  for (const pid of fs.readdirSync(proc).filter(name => /^\d+$/.test(name))) {
    try {
      if (fs.readFileSync(path.join(proc, pid, 'cmdline')).toString().split('\0').includes(argument)) {
        found.push(Number(pid));
      }
    } catch (error) {
      assert.ok(['ENOENT', 'ESRCH', 'EACCES', 'EPERM'].includes(error.code));
    }
  }
  return found;
}

function write(directory, name, value) {
  const target = path.join(directory, name);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const bytes = Buffer.isBuffer(value) ? value : encode(value);
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  return { path: name, bytes: bytes.length, sha256: hash(bytes) };
}

export function bindA01CurrentAccessPlan(plan, { receiptPath, receiptSha256 }, root = workspace, {
  verify = verifyOwnedA01CurrentAccessProvider,
} = {}) {
  assert.equal(plan.stage, 'a01');
  assert.equal(plan.currentAccessProvider, undefined, 'An existing candidate selection cannot be replaced');
  const verified = verify({ workspace: root, receiptPath, receiptSha256 });
  validateA01CurrentAccessSelection(verified.selection, root);
  const selected = structuredClone(plan);
  selected.currentAccessProvider = verified.selection;
  for (const input of verified.inputs.filter(row => row.path.startsWith('.artifacts/'))) {
    const previous = selected.inputHashes[input.path] ?? selected.inputHashes[path.resolve(root, input.path)];
    assert.ok(previous === undefined || previous === input.sha256, 'Candidate cannot overwrite an original plan lock');
    selected.inputHashes[input.path] = input.sha256;
  }
  for (const [name, hash] of Object.entries(plan.inputHashes)) assert.equal(selected.inputHashes[name], hash);
  return selected;
}

function prepare(directory, label, currentAccess) {
  const originalBytes = fs.readFileSync(baselinePlan);
  assert.equal(hash(originalBytes), baselinePlanSha);
  let plan = JSON.parse(originalBytes);
  const oldSnapshot = JSON.parse(fs.readFileSync(path.resolve(workspace, plan.executionSnapshotPath)));
  assert.equal(hash(fs.readFileSync(path.resolve(workspace, plan.executionSnapshotPath))), oldSnapshotSha);
  for (const [name, expected] of Object.entries(plan.inputHashes)) {
    assert.equal(hash(fs.readFileSync(path.resolve(workspace, name))), expected);
  }
  if (currentAccess) plan = bindA01CurrentAccessPlan(plan, currentAccess);
  assert.deepEqual(matchingDatadirProcesses(coldDirectory), [], 'The retained owned datadir is in use');
  const cold = inventory(coldDirectory);
  assert.ok(cold.some(row => row.path === 'ibdata1'));
  assert.ok(cold.reduce((total, row) => total + row.bytes, 0) < 512 * 1024 ** 2);
  write(directory, 'cold-input.private.json', cold);
  const require = createRequire(path.join(workspace, 'modelingweb/app/package.json'));
  const ts = require('typescript');
  const expectedTypeScript = oldSnapshot.externalPackages.find(row => row.name === 'typescript');
  assert.equal(ts.version, expectedTypeScript.version);
  assert.equal(hash(fs.readFileSync(require.resolve('typescript'))), expectedTypeScript.entrySha256);
  assert.equal(hash(fs.readFileSync(require.resolve('typescript/package.json'))), expectedTypeScript.packageSha256);
  const copied = new Map();
  const copy = relative => {
    if (copied.has(relative)) return;
    assert.ok(!relative.startsWith('../') && !path.isAbsolute(relative));
    const origin = path.join(workspace, relative);
    assert.equal(fs.realpathSync(origin), origin);
    const bytes = fs.readFileSync(origin);
    copied.set(relative, { source: relative, target: relative,
      path: path.relative(workspace, path.join(directory, 'workspace', relative)),
      bytes: bytes.length, sha256: hash(bytes) });
    write(directory, `workspace/${relative}`, bytes);
    if (!/\.(?:mjs|js|ts)$/.test(relative)) return;
    for (const item of ts.preProcessFile(bytes.toString(), true, true).importedFiles) {
      if (!item.fileName.startsWith('.')) continue;
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relative), item.fileName));
      copy(resolved);
    }
  };
  for (const input of oldSnapshot.files) copy(input.source);
  copy('scripts/tests/owned-a01-root-http.test.mjs');
  const snapshotRoot = path.join(directory, 'workspace');
  const typeRoot = path.dirname(require.resolve('typescript/package.json'));
  fs.mkdirSync(path.join(snapshotRoot, 'node_modules'), { mode: 0o700 });
  fs.symlinkSync(typeRoot, path.join(snapshotRoot, 'node_modules/typescript'));
  for (const row of copied.values()) {
    assert.equal(hash(fs.readFileSync(path.join(workspace, row.source))), row.sha256,
      'A source changed while sealing the execution closure');
  }
  const snapshot = write(directory, 'execution.private.json', {
    contract: 'owned-host-a01-execution-snapshot-v1', sourceWorkspace: workspace,
    createdAt: new Date().toISOString(), nodeVersion: process.version,
    entry: path.relative(workspace, path.join(snapshotRoot, 'scripts/run-owned-host-a01.mjs')),
    files: [...copied.values()], externalSpecifiers: oldSnapshot.externalSpecifiers,
    externalPackages: [{ name: 'typescript', root: typeRoot,
      packageSha256: hash(fs.readFileSync(path.join(typeRoot, 'package.json'))),
      entrySha256: hash(fs.readFileSync(require.resolve('typescript'))) }],
  });
  delete plan.inputHashes[plan.executionSnapshotPath];
  plan.label = label;
  plan.executionSnapshotPath = path.relative(workspace, path.join(directory, snapshot.path));
  plan.inputHashes[plan.executionSnapshotPath] = snapshot.sha256;
  const paths = validateOwnedHostA01Plan(plan, workspace);
  assert.equal(fs.existsSync(paths.directory), false, 'A new owned runtime directory is required');
  fs.mkdirSync(paths.directory, { mode: 0o700 });
  write(directory, 'plan.private.json', plan);
  const prepared = {
    contract: 'owned-a01-private-cold-replay-v1', workspace, runtime: paths.directory,
    producerSha256: hash(fs.readFileSync(filename)), coldSource: coldDirectory,
    coldInventorySha256: hash(fs.readFileSync(path.join(directory, 'cold-input.private.json'))),
    snapshotPath: path.join(directory, snapshot.path), snapshotSha256: snapshot.sha256,
    memoryLimitBytes: 8 * 1024 ** 3, runtimeDiskLimitBytes: 2 * 1024 ** 3, tasksLimit: 1024,
    maxRuntimeSeconds: 720,
    outerNetworkNamespace: fs.readlinkSync('/proc/self/ns/net'),
    outerMountNamespace: fs.readlinkSync('/proc/self/ns/mnt'),
    baselinePlanSha256: baselinePlanSha, baselineSnapshotSha256: oldSnapshotSha,
    dockerLifecycle: false, sharedWrites: false, fullA01Acceptance: false,
    ...(plan.currentAccessProvider ? { currentAccessProvider: plan.currentAccessProvider } : {}),
  };
  write(directory, 'executed-replayer.private.mjs', fs.readFileSync(filename));
  write(directory, 'prepared.private.json', prepared);
  return prepared;
}

async function inner(directory) {
  const prepared = JSON.parse(fs.readFileSync(path.join(directory, 'prepared.private.json')));
  assert.equal(hash(fs.readFileSync(filename)), prepared.producerSha256);
  assert.notEqual(fs.readlinkSync('/proc/self/ns/net'), prepared.outerNetworkNamespace);
  assert.notEqual(fs.readlinkSync('/proc/self/ns/mnt'), prepared.outerMountNamespace);
  assert.match(fs.readFileSync('/proc/self/mountinfo', 'utf8'), / \/ ro[,\s]/);
  const group = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/)[1];
  assert.equal(Number(fs.readFileSync(`/sys/fs/cgroup${group}/memory.max`)), prepared.memoryLimitBytes);
  assert.equal(Number(fs.readFileSync(`/sys/fs/cgroup${group}/memory.swap.max`)), 0);
  assert.equal(Number(fs.readFileSync(`/sys/fs/cgroup${group}/pids.max`)), prepared.tasksLimit);
  const cold = JSON.parse(fs.readFileSync(path.join(directory, 'cold-input.private.json')));
  assert.deepEqual(inventory(prepared.coldSource), cold);
  fs.cpSync(prepared.coldSource, path.join(prepared.runtime, 'mysql-data'),
    { recursive: true, errorOnExist: true, force: false });
  assert.deepEqual(inventory(path.join(prepared.runtime, 'mysql-data')), cold);
  write(directory, 'isolation.private.json', {
    separateNetworkAndMountNamespaces: true, hostRootReadOnly: true,
    privateTmpfsRuntime: true, coldCopyHashesVerified: cold.length,
  });
  const snapshot = JSON.parse(fs.readFileSync(prepared.snapshotPath));
  assert.equal(hash(fs.readFileSync(prepared.snapshotPath)), prepared.snapshotSha256);
  try {
    const entry = await import(pathToFileURL(path.join(prepared.workspace, snapshot.entry)).href);
    const result = await entry.executeOwnedHostA01({
      workspace: prepared.workspace, executeOwned: true,
      plan: JSON.parse(fs.readFileSync(path.join(directory, 'plan.private.json'))),
    });
    write(directory, 'campaign-result.private.json', { ...result.report,
      originalPrivatePath: result.path, originalReportSha256: result.sha256 });
  } finally {
    const evidence = path.join(directory, 'runtime-evidence');
    fs.mkdirSync(evidence, { mode: 0o700 });
    for (const item of fs.readdirSync(prepared.runtime, { withFileTypes: true })) {
      if (item.isFile() && /\.(?:log|json)$/.test(item.name)) {
        fs.copyFileSync(path.join(prepared.runtime, item.name), path.join(evidence, item.name),
          fs.constants.COPYFILE_EXCL);
        fs.chmodSync(path.join(evidence, item.name), 0o600);
      }
    }
    const http = path.join(prepared.runtime, 'a01-http-evidence');
    if (fs.existsSync(http)) fs.cpSync(http, path.join(evidence, 'a01-http-evidence'),
      { recursive: true, errorOnExist: true, force: false });
    assert.deepEqual(inventory(prepared.coldSource), cold, 'Original cold input changed');
    write(directory, 'inner-completion.private.json', { originalColdInputUnchanged: true,
      memoryPeakBytes: Number(fs.readFileSync(`/sys/fs/cgroup${group}/memory.peak`)),
      memoryEvents: fs.readFileSync(`/sys/fs/cgroup${group}/memory.events`, 'utf8'),
      pidsEvents: fs.readFileSync(`/sys/fs/cgroup${group}/pids.events`, 'utf8'),
      pidsPeak: fs.existsSync(`/sys/fs/cgroup${group}/pids.peak`)
        ? Number(fs.readFileSync(`/sys/fs/cgroup${group}/pids.peak`)) : null });
  }
}

export async function replayOwnedA01Host({
  output, label, execute = false, currentAccessProviderReceipt, currentAccessProviderSha256,
}) {
  assert.equal(execute, true, 'Explicit owned A01 replay execution is required');
  assert.equal(Boolean(currentAccessProviderReceipt), Boolean(currentAccessProviderSha256),
    'Candidate receipt and its explicit reviewed SHA must be supplied together');
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^owned-a01-host-replay-[a-z0-9-]+$/);
  assert.match(label, /^[a-z0-9][a-z0-9-]{0,28}$/);
  assert.equal(fs.existsSync(directory), false);
  process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  let prepared;
  const report = { contract: 'owned-a01-host-replay-result-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), dockerLifecycle: false, sharedWrites: false,
    fullA01Acceptance: false, typedRootHTTPAcceptance: false };
  const unit = `aibiz-a01-replay-${randomUUID().replaceAll('-', '')}`;
  try {
    prepared = prepare(directory, label, currentAccessProviderReceipt ? {
      receiptPath: currentAccessProviderReceipt, receiptSha256: currentAccessProviderSha256,
    } : undefined);
    report.preparedSha256 = hash(fs.readFileSync(path.join(directory, 'prepared.private.json')));
    report.ownedUnit = unit;
    const descriptor = fs.openSync(path.join(directory, 'execution.private.log'), 'wx', 0o600);
    try {
      await new Promise((resolve, reject) => {
        const child = spawn('/usr/bin/systemd-run', ['--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
          '--property=MemoryMax=8589934592', '--property=MemorySwapMax=0', '--property=CPUQuota=200%',
          '--property=TasksMax=1024', '--property=LimitCORE=0', '--property=RuntimeMaxSec=720',
          '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid', '--unshare-ipc',
          '--new-session', '--die-with-parent', '--ro-bind', '/', '/', '--bind', directory, directory,
          '--size', '2147483648', '--tmpfs', prepared.runtime, '--proc', '/proc', '--dev', '/dev',
          '--tmpfs', '/tmp', '--tmpfs', '/run', process.execPath, filename, '--inner', directory],
        { cwd: directory, stdio: ['ignore', descriptor, descriptor] });
        const progress = setInterval(() => console.log(JSON.stringify({ phase: 'owned-a01-host-replay', running: true })), 25000);
        const timer = setTimeout(() => child.kill('SIGTERM'), 12 * 60 * 1000);
        child.once('error', error => { clearInterval(progress); clearTimeout(timer); reject(error); });
        child.once('close', (code, signal) => {
          clearInterval(progress); clearTimeout(timer);
          code === 0 ? resolve() : reject(new Error(`Owned replay exited code=${code}, signal=${signal}; inspect private log`));
        });
      });
    } finally { fs.closeSync(descriptor); }
    const campaign = JSON.parse(fs.readFileSync(path.join(directory, 'campaign-result.private.json')));
    report.campaignStatus = campaign.status;
    report.currentStage = campaign.currentStage;
    report.nativeChecks = campaign.checks.length;
    report.rootMatrixStatus = campaign.rootMatrix?.status;
    report.currentSourceMatches = campaign.currentSourceMatches;
    report.originalCurrentSourceMatches = campaign.originalCurrentSourceMatches;
    if (campaign.currentAccessProvider) {
      report.currentAccessProvider = campaign.currentAccessProvider;
      report.providerRuntimeArchive = campaign.providerRuntimeArchive;
      report.currentSourceBasis = campaign.currentSourceBasis;
    }
    report.memoryPeakBytes = JSON.parse(fs.readFileSync(path.join(directory, 'inner-completion.private.json'))).memoryPeakBytes;
    report.status = campaign.status.startsWith('passed-') ? 'PASS-BOUNDED-OWNED-A01-HOST-REPLAY' : 'FAILED-NATIVE-CAMPAIGN';
  } catch (error) {
    report.failure = error.message;
  } finally {
    let state = spawnSync('systemctl', ['--user', 'show', unit, '--property=ActiveState', '--property=MainPID'], { encoding: 'utf8' }).stdout;
    if (/ActiveState=(active|activating|deactivating)/.test(state)) {
      spawnSync('systemctl', ['--user', 'stop', unit], { timeout: 15000 });
      state = spawnSync('systemctl', ['--user', 'show', unit, '--property=ActiveState', '--property=MainPID'], { encoding: 'utf8' }).stdout;
    }
    report.ownedUnitExited = /MainPID=0/.test(state) && /ActiveState=(inactive|failed)/.test(state);
    if (prepared) {
      report.privateTmpfsUnmounted = fs.readdirSync(prepared.runtime).length === 0;
      report.originalColdInputUnchanged = hash(encode(inventory(prepared.coldSource))) === prepared.coldInventorySha256;
    }
    if (!report.ownedUnitExited || (prepared && (!report.privateTmpfsUnmounted || !report.originalColdInputUnchanged))) {
      report.status = 'FAILED-CLEANUP-OR-INPUT-DRIFT';
    }
    report.finishedAt = new Date().toISOString();
    write(directory, 'report.private.json', report);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  const { values } = parseArgs({ strict: true, options: { output: { type: 'string' },
    label: { type: 'string' }, execute: { type: 'boolean', default: false }, inner: { type: 'string' },
    'current-access-provider-receipt': { type: 'string' },
    'current-access-provider-sha256': { type: 'string' } } });
  if (values.inner) await inner(path.resolve(values.inner));
  else {
    const result = await replayOwnedA01Host({
      ...values, currentAccessProviderReceipt: values['current-access-provider-receipt'],
      currentAccessProviderSha256: values['current-access-provider-sha256'],
    });
    console.log(JSON.stringify(result));
    if (!result.status.startsWith('PASS-')) process.exitCode = 1;
  }
}
