#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildCommandPlan, parseProcessMemory, parseSummary } from './run-a03-background-lifecycle.mjs';
import { committedRevision, limits, parseNamespaceInterfaces, productionSources } from './rehearse-a03-current-servlet-transactions.mjs';
import { testStages as priorStages } from './run-a03-delogic-session-ownership.mjs';

export const contract = 'a03-request-transaction-cleanup-v1';
export { committedRevision, limits, productionSources };
export const candidateSources = Object.freeze(productionSources.filter(name =>
  name.endsWith('/TransactionalUtil.java') || name.endsWith('/AuthorizationFilter.java')));
export const unitStages = Object.freeze([
  { name: 'request-cleanup', suites: ['net.ibizsys.runtime.util.A03RequestTransactionCleanupTest'], expected: 29 },
  ...priorStages,
]);
const filename = fileURLToPath(import.meta.url);
const workspaceDefault = path.resolve(path.dirname(filename), '..');
const newFixture = 'scripts/fixtures/A03RequestTransactionCleanupProbe.java';
const oldFixture = 'scripts/fixtures/A03CurrentServletTransactionsProbe.java';
const helpers = ['scripts/run-a03-background-lifecycle.mjs', 'scripts/rehearse-a03-current-servlet-transactions.mjs',
  'scripts/run-a03-delogic-session-ownership.mjs', 'scripts/run-a03-manual-transaction.mjs',
  'scripts/run-a03-test-execute-ownership.mjs'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export function privateOutput(workspace, requested) {
  const output = path.resolve(workspace, requested);
  assert.equal(path.dirname(output), path.join(workspace, '.artifacts'));
  assert.match(path.basename(output), /^a03-request-transaction-cleanup-\d{8}-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(output), false, 'Use a fresh exclusive private output');
  return output;
}
export function isolationCommand({ workspace = workspaceDefault, directory, unit }) {
  assert.match(unit, /^aibiz-a03-request-cleanup-[a-f0-9]{32}$/);
  assert.equal(path.dirname(directory), path.join(workspace, '.artifacts'));
  assert.match(path.basename(directory), /^a03-request-transaction-cleanup-\d{8}-[a-z0-9-]+$/);
  return { executable: '/usr/bin/systemd-run', args: [
    '--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
    `--property=MemoryMax=${limits.cgroupBytes}`, '--property=MemorySwapMax=0', '--property=CPUQuota=200%',
    `--property=TasksMax=${limits.tasks}`, '--property=LimitCORE=0', `--property=RuntimeMaxSec=${limits.seconds}`,
    '--property=KillMode=control-group', '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid',
    '--unshare-ipc', '--unshare-uts', '--new-session', '--die-with-parent', '--ro-bind', '/', '/',
    '--bind', directory, directory, '--size', String(limits.runtimeBytes), '--tmpfs', `${directory}/runtime`,
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/run', process.execPath,
    ...limits.nodeCaps, `${directory}/source/scripts/rehearse-a03-request-transaction-cleanup.mjs`, '--inner', directory,
  ] };
}
const write = (directory, name, value) => {
  const target = path.join(directory, name);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  return { path: name, bytes: bytes.length, sha256: hash(bytes) };
};
function binding(workspace, file) {
  assert.equal(fs.realpathSync(file), file);
  assert.ok(fs.statSync(file).isFile());
  const digest = createHash('sha256'), buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  let bytes = 0;
  try {
    let size;
    while ((size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) { bytes += size; digest.update(buffer.subarray(0, size)); }
  } finally { fs.closeSync(fd); }
  return { path: path.relative(workspace, file), bytes, sha256: digest.digest('hex') };
}
function classTree(workspace, folder) {
  assert.equal(fs.lstatSync(folder).isSymbolicLink(), false);
  return fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    assert.equal(entry.isSymbolicLink(), false);
    const file = path.join(folder, entry.name);
    return entry.isDirectory() ? classTree(workspace, file) : entry.name.endsWith('.class') ? [binding(workspace, file)] : [];
  });
}
function nodeCaps() {
  for (const cap of limits.nodeCaps) assert.ok(process.execArgv.includes(cap), `Explicit Node cap required: ${cap}`);
  assert.ok(v8.getHeapStatistics().heap_size_limit <= 176 * 1024 ** 2);
}
function environment(runtime) {
  const env = { ...process.env, LC_ALL: 'C', TMPDIR: runtime, LD_PRELOAD: '' };
  for (const key of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS', 'JAVA_OPTIONS',
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) delete env[key];
  return env;
}
function inner(directory) {
  const input = JSON.parse(fs.readFileSync(path.join(directory, 'input.private.json')));
  assert.equal(input.directory, directory);
  const runtime = path.join(directory, 'runtime'), classes = path.join(runtime, 'classes');
  const report = { contract, status: 'FAILED-INNER', commands: [], stages: [], unitOrigins: [],
    realIdentityAuthorization: false, businessHttpAcceptance: false, parentClosure: false };
  const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/)[1];
  const root = `/sys/fs/cgroup${cgroup}`;
  report.cgroup = cgroup;
  try {
    nodeCaps();
    assert.ok(cgroup.includes(`${input.unit}.service`));
    report.separateNamespaces = {};
    for (const kind of ['net', 'mnt', 'pid']) {
      report.separateNamespaces[kind] = fs.readlinkSync(`/proc/self/ns/${kind}`) !== input.namespaces[kind];
      assert.ok(report.separateNamespaces[kind]);
    }
    report.interfaces = parseNamespaceInterfaces(fs.readFileSync('/proc/self/net/dev', 'utf8'));
    assert.deepEqual(report.interfaces, ['lo']);
    report.noDefaultRoute = !fs.readFileSync('/proc/self/net/route', 'utf8').split('\n').slice(1)
      .some(line => line.trim().split(/\s+/)[1] === '00000000');
    assert.ok(report.noDefaultRoute);
    assert.equal(Number(fs.readFileSync(`${root}/memory.max`)), limits.cgroupBytes);
    assert.equal(Number(fs.readFileSync(`${root}/memory.swap.max`)), 0);
    assert.equal(Number(fs.readFileSync(`${root}/pids.max`)), limits.tasks);
    const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n').map(line => line.split(' '));
    report.hostReadOnly = Boolean(mounts.find(x => x[4] === '/')?.[5].split(',').includes('ro'));
    assert.ok(report.hostReadOnly);
    assert.ok(mounts.some(x => x[4] === runtime && x.includes('tmpfs')));
    fs.mkdirSync(classes, { mode: 0o700 });
    const classpath = [classes, ...input.support, ...input.jars].join(path.delimiter);
    const run = (phase, executable, args) => {
      const timeFile = path.join(directory, `${phase}.time.private.log`);
      write(directory, `${phase}.time.private.log`, '');
      const execution = spawnSync('/usr/bin/time', ['-v', '-o', timeFile, executable, ...args], {
        cwd: runtime, env: environment(runtime), encoding: 'utf8', timeout: 65000, maxBuffer: 8 * 1024 ** 2, detached: true,
      });
      if ((execution.error || execution.signal) && execution.pid > 0) {
        try { process.kill(-execution.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
      }
      const maxRssKiB = Number(/Maximum resident set size \(kbytes\):\s*(\d+)/
        .exec(fs.readFileSync(timeFile, 'utf8'))?.[1]);
      report.commands.push({ phase, executable, args, status: execution.status, signal: execution.signal,
        error: execution.error?.message, maxRssKiB,
        stdout: write(directory, `${phase}.stdout.private.log`, execution.stdout ?? ''),
        stderr: write(directory, `${phase}.stderr.private.log`, execution.stderr ?? '') });
      assert.ok(maxRssKiB > 0 && maxRssKiB <= limits.perJvmKiB);
      assert.equal(execution.signal, null);
      assert.equal(execution.error, undefined);
      return execution;
    };
    const compile = run('compile', input.javac, [...limits.jvmCaps.map(x => `-J${x}`), '--release', '11',
      '-encoding', 'UTF-8', '-proc:none', '-implicit:none', '-cp', classpath, '-d', classes,
      ...input.compileSources.map(x => path.join(directory, 'source', x))]);
    assert.equal(compile.status, 0, 'Candidate compile failed; logs retained');
    let failed = false;
    for (const stage of unitStages) {
      const execution = run(`test-${stage.name}`, input.java, [...limits.jvmCaps, '-Djunit.jupiter.execution.parallel.enabled=false',
        '-cp', classpath, 'A03RequestTransactionCleanupProbe', '--tests', classes, ...stage.suites]);
      const summary = parseSummary(execution.stdout ?? '');
      const origins = (execution.stdout ?? '').split('\n').find(line => line.startsWith('A03_BINDINGS '));
      report.unitOrigins.push({ stage: stage.name, classes: origins ? JSON.parse(origins.slice('A03_BINDINGS '.length)) : [] });
      report.stages.push({ stage: stage.name, expected: stage.expected, status: execution.status, summary });
      if (execution.status !== 0 || summary.testsFound < 1
          || (stage.expected !== null && summary.testsFound !== stage.expected)
          || summary.testsSuccessful !== summary.testsFound || summary.testsFailed !== 0
          || summary.testsSkipped !== 0 || summary.testsAborted !== 0) failed = true;
    }
    for (const [stage, main, expected] of [
      ['current-servlet-regression', 'A03CurrentServletTransactionsProbe', 'PASS-CURRENT-SERVLET-TRANSACTIONS'],
      ['request-cleanup-servlet', 'A03RequestTransactionCleanupProbe', 'PASS-REQUEST-TRANSACTION-CLEANUP'],
    ]) {
      const stageRuntime = path.join(runtime, stage);
      fs.mkdirSync(stageRuntime, { mode: 0o700 });
      const execution = run(stage, input.java, [...limits.jvmCaps, `-Djava.io.tmpdir=${stageRuntime}`,
        `-Duser.home=${stageRuntime}`, '-Djava.awt.headless=true', '-cp', classpath, main, stageRuntime, classes]);
      const nativeFile = path.join(stageRuntime, 'native-result.private.json');
      const native = fs.existsSync(nativeFile) ? JSON.parse(fs.readFileSync(nativeFile)) : null;
      if (native) write(directory, `${stage}.native.private.json`, native);
      report.stages.push({ stage, status: execution.status, native });
      if (execution.status !== 0 || native?.status !== expected || !native?.contextClosed
          || !native?.listenerClosed || !native?.databaseShutdown) failed = true;
    }
    report.compiled = classTree(runtime, classes);
    const bindings = report.unitOrigins.flatMap(stage => stage.classes)
      .concat(report.stages.flatMap(stage => stage.native?.classes ?? []));
    for (const row of bindings) if (row.origin === classes)
      assert.equal(binding(runtime, path.join(classes, row.entry)).sha256, row.sha256);
    report.status = failed ? 'FAILED-TESTS' : 'PASS-REQUEST-TRANSACTION-CLEANUP';
  } catch (error) {
    report.failure = { name: error.name, message: String(error.message).split('\n')[0] };
  } finally {
    report.memoryPeakBytes = Number(fs.readFileSync(`${root}/memory.peak`));
    report.memoryEvents = fs.readFileSync(`${root}/memory.events`, 'utf8');
    report.pidsEvents = fs.readFileSync(`${root}/pids.events`, 'utf8');
    if (/^oom(?:_kill)?\s+[1-9]/m.test(report.memoryEvents) || report.memoryPeakBytes > limits.cgroupBytes)
      report.status = 'FAILED-CGROUP-MEMORY';
    for (const name of fs.readdirSync(runtime)) fs.rmSync(path.join(runtime, name), { recursive: true, force: true });
    report.runtimeEmpty = fs.readdirSync(runtime).length === 0;
    write(directory, 'inner-result.private.json', report);
  }
  console.log(JSON.stringify({ status: report.status, stages: report.stages.map(({ stage, status, summary }) => ({ stage, status, summary })) }));
  process.exitCode = report.status === 'PASS-REQUEST-TRANSACTION-CLEANUP' ? 0 : 2;
}
export function rehearseRequestCleanup({ workspace = workspaceDefault, output }) {
  const directory = privateOutput(workspace, output);
  assert.equal(fs.realpathSync(path.dirname(directory)), path.dirname(directory));
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract, status: 'FAILED', startedAt: new Date().toISOString(), limits, sources: [], inputs: [], commands: [],
    realIdentityAuthorization: false, businessHttpAcceptance: false, parentClosure: false,
    sharedWrites: false, dockerOperations: false, dependenciesDownloaded: false, externalNetworkOperations: false };
  const unit = `aibiz-a03-request-cleanup-${randomUUID().replaceAll('-', '')}`;
  report.unit = unit;
  try {
    nodeCaps();
    const plan = buildCommandPlan(workspace);
    const sealBytes = fs.readFileSync(plan.seal);
    assert.equal(hash(sealBytes), '4a2314d160c33bb7ca0cbf6ac18ed1e5e191fb471714828968fea0dadeffca7b');
    const seal = JSON.parse(sealBytes);
    const jars = fs.readdirSync(plan.dependencyRoot).filter(x => x.endsWith('.jar')).sort().map(x => path.join(plan.dependencyRoot, x));
    const dependencies = jars.map(file => binding(workspace, file));
    assert.deepEqual(dependencies, seal.dependencies);
    const toolchain = [plan.java, plan.javac].map(file => binding(workspace, file));
    assert.deepEqual(toolchain, seal.toolchain);
    report.inputs = [...dependencies, ...toolchain, binding(workspace, plan.seal),
      binding(workspace, path.join(plan.javaHome, 'lib/modules')), ...plan.support.flatMap(x => classTree(workspace, x))];
    report.cleanReactorBuild = false;
    report.supportingClassesAreCurrentSourceBuild = false;
    const tests = unitStages.flatMap(stage => stage.suites).map(name =>
      `ibiz-service-hub/libs/ibiz-modeling-core/src/test/java/${name.replaceAll('.', '/')}.java`);
    const compileSources = [...productionSources.map(x => `ibiz-service-hub/${x}`), ...tests,
      newFixture, oldFixture, 'scripts/tests/fixtures/authorization/RunAuthorizationTests.java'];
    const snapshotSources = [...compileSources, ...helpers, 'scripts/rehearse-a03-request-transaction-cleanup.mjs'];
    report.baseRevision = committedRevision;
    report.productionCommitBindings = productionSources.map(name => {
      const git = spawnSync('git', ['-C', path.join(workspace, 'ibiz-service-hub'), 'show', `${committedRevision}:${name}`],
        { maxBuffer: 2 * 1024 ** 2, timeout: 10000 });
      assert.equal(git.status, 0);
      const row = binding(workspace, path.join(workspace, 'ibiz-service-hub', name));
      const baselineSha256 = hash(git.stdout);
      if (!candidateSources.includes(name)) assert.equal(row.sha256, baselineSha256, 'Frozen source drift');
      return { ...row, baselineSha256, candidate: candidateSources.includes(name), matchesBase: row.sha256 === baselineSha256 };
    });
    for (const name of snapshotSources) {
      report.sources.push(binding(workspace, path.join(workspace, name)));
      write(directory, `source/${name}`, fs.readFileSync(path.join(workspace, name)));
    }
    fs.mkdirSync(path.join(directory, 'runtime'), { mode: 0o700 });
    write(directory, 'input.private.json', { directory, workspace, unit, java: plan.java, javac: plan.javac,
      jars, support: plan.support, compileSources,
      namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(kind => [kind, fs.readlinkSync(`/proc/self/ns/${kind}`)])) });
    const command = isolationCommand({ workspace, directory, unit });
    const execution = spawnSync(command.executable, command.args, { env: environment(path.join(directory, 'runtime')),
      encoding: 'utf8', timeout: (limits.seconds + 15) * 1000, maxBuffer: 6 * 1024 ** 2 });
    report.commands.push({ ...command, status: execution.status, signal: execution.signal, error: execution.error?.message,
      stdout: write(directory, 'execution.stdout.private.log', execution.stdout ?? ''),
      stderr: write(directory, 'execution.stderr.private.log', execution.stderr ?? '') });
    if (fs.existsSync(path.join(directory, 'inner-result.private.json')))
      report.inner = JSON.parse(fs.readFileSync(path.join(directory, 'inner-result.private.json')));
    assert.equal(execution.status, 0, 'Candidate unit failed; every stage report retained');
    assert.equal(execution.signal, null);
    assert.equal(report.inner?.status, 'PASS-REQUEST-TRANSACTION-CLEANUP');
    report.status = report.inner.status;
  } catch (error) { report.failure = { name: error.name, message: String(error.message).split('\n')[0] }; }
  finally {
    if (report.commands.length) {
      const query = () => spawnSync('/usr/bin/systemctl', ['--user', 'show', unit, '--property=LoadState',
        '--property=ActiveState', '--property=MainPID', '--property=ControlGroup'], { encoding: 'utf8', timeout: 5000 });
      const before = query();
      if (/ActiveState=(active|activating|deactivating)/.test(before.stdout ?? '')) {
        const stop = spawnSync('/usr/bin/systemctl', ['--user', 'stop', unit], { timeout: 15000 });
        report.cleanupStop = { required: true, status: stop.status, signal: stop.signal };
      }
      const final = query();
      report.cleanup = { state: final.stdout?.trim(), runtimeEmpty: fs.readdirSync(path.join(directory, 'runtime')).length === 0 };
      report.cleanup.processExited = /ActiveState=(inactive|failed)/.test(report.cleanup.state ?? '') && /MainPID=0/.test(report.cleanup.state ?? '');
      const group = report.inner?.cgroup ?? /^ControlGroup=(.+)$/m.exec(before.stdout ?? '')?.[1];
      if (group) { assert.ok(group.includes(`${unit}.service`)); report.cleanup.cgroupAbsent = !fs.existsSync(`/sys/fs/cgroup${group}`); }
      if (!report.cleanup.processExited || !report.cleanup.runtimeEmpty || report.cleanup.cgroupAbsent === false) report.status = 'FAILED-CLEANUP';
    }
    const stable = row => { try { return binding(workspace, path.join(workspace, row.path)).sha256 === row.sha256; } catch { return false; } };
    report.sourceStable = report.sources.length > 0 && report.sources.every(stable);
    report.inputStable = report.inputs.length > 0 && report.inputs.every(stable);
    report.outerNodeMemory = parseProcessMemory(fs.readFileSync('/proc/self/status', 'utf8'));
    report.aggregateUpperBoundKiB = report.outerNodeMemory.peakRssKiB + Math.ceil((report.inner?.memoryPeakBytes ?? 0) / 1024);
    if (report.sources.length && !report.sourceStable) report.status = 'FAILED-SOURCE-DRIFT';
    if (report.inputs.length && !report.inputStable) report.status = 'FAILED-INPUT-DRIFT';
    if (report.outerNodeMemory.peakRssKiB > limits.outerNodeKiB || report.aggregateUpperBoundKiB > limits.aggregateKiB)
      report.status = 'FAILED-AGGREGATE-MEMORY';
    report.finishedAt = new Date().toISOString();
    write(directory, 'report.private.json', report);
  }
  return report;
}
if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  const args = process.argv.slice(2);
  assert.equal(args.length, 2);
  if (args[0] === '--inner') inner(path.resolve(args[1]));
  else {
    assert.equal(args[0], '--output');
    const result = rehearseRequestCleanup({ output: args[1] });
    console.log(JSON.stringify({ status: result.status, cleanup: result.cleanup, aggregateUpperBoundKiB: result.aggregateUpperBoundKiB }));
    process.exitCode = result.status === 'PASS-REQUEST-TRANSACTION-CLEANUP' ? 0 : 2;
  }
}
