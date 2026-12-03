#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildCommandPlan, parseProcessMemory } from './run-a03-background-lifecycle.mjs';

const filename = fileURLToPath(import.meta.url);
const workspaceDefault = path.resolve(path.dirname(filename), '..');
const helper = 'scripts/run-a03-background-lifecycle.mjs';
const fixture = 'scripts/fixtures/A03CurrentServletTransactionsProbe.java';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const contract = 'a03-current-servlet-transactions-v1';
export const committedRevision = 'f4a43f2f52d2cdf1ec534279d3578d2f76aedd3d';
export const productionSources = Object.freeze([
  'libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSession.java',
  'libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSessionManager.java',
  'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/rt/util/TransactionalUtil.java',
  'libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/logic/DELogicSession.java',
  'libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/DataEntityRuntime.java',
  'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/filter/AuthorizationFilter.java',
  'libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/ServletAppConfig.java',
]);
export const limits = Object.freeze({
  cgroupBytes: 576 * 1024 ** 2, aggregateKiB: 768 * 1024, outerNodeKiB: 192 * 1024,
  perJvmKiB: 384 * 1024, runtimeBytes: 64 * 1024 ** 2, tasks: 128, seconds: 150,
  nodeCaps: ['--max-old-space-size=128', '--max-semi-space-size=8'],
  jvmCaps: ['-Xmx192m', '-XX:MaxMetaspaceSize=96m', '-XX:ReservedCodeCacheSize=32m',
    '-XX:+UseSerialGC', '-XX:ActiveProcessorCount=2', '-Xss512k'],
});

export function privateOutput(workspace, requested) {
  const directory = path.resolve(workspace, requested);
  assert.equal(path.dirname(directory), path.join(workspace, '.artifacts'));
  assert.match(path.basename(directory), /^a03-current-servlet-transactions-\d{8}-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'Use a fresh exclusive private output');
  return directory;
}

export function parseNamespaceInterfaces(text) {
  const lines = text.trim().split('\n');
  assert.ok(lines.length >= 3 && lines[0].includes('Inter-') && lines[1].includes('face'), 'Invalid net-device evidence');
  return lines.slice(2).map(line => {
    const match = /^\s*([a-zA-Z0-9_.-]+):\s+/.exec(line);
    assert.ok(match, 'Malformed namespace network interface');
    return match[1];
  }).sort();
}

export function isolationCommand({ workspace = workspaceDefault, directory, unit }) {
  assert.match(unit, /^aibiz-a03-current-servlet-[a-f0-9]{32}$/);
  assert.equal(path.dirname(directory), path.join(workspace, '.artifacts'));
  assert.match(path.basename(directory), /^a03-current-servlet-transactions-\d{8}-[a-z0-9-]+$/);
  return {
    executable: '/usr/bin/systemd-run',
    args: ['--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
      `--property=MemoryMax=${limits.cgroupBytes}`, '--property=MemorySwapMax=0',
      '--property=CPUQuota=200%', `--property=TasksMax=${limits.tasks}`, '--property=LimitCORE=0',
      `--property=RuntimeMaxSec=${limits.seconds}`, '--property=KillMode=control-group',
      '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid', '--unshare-ipc',
      '--unshare-uts', '--new-session', '--die-with-parent', '--ro-bind', '/', '/',
      '--bind', directory, directory, '--size', String(limits.runtimeBytes), '--tmpfs', `${directory}/runtime`,
      '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/run',
      process.execPath, ...limits.nodeCaps, `${directory}/source/scripts/rehearse-a03-current-servlet-transactions.mjs`,
      '--inner', directory],
  };
}

const write = (directory, name, value) => {
  const file = path.join(directory, name);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
  fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
  return { path: name, bytes: bytes.length, sha256: hash(bytes) };
};
function binding(workspace, file) {
  assert.equal(fs.realpathSync(file), file, 'Input symlink traversal refused');
  assert.ok(fs.statSync(file).isFile());
  const digest = createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buffer = Buffer.alloc(1024 * 1024);
  let bytes = 0;
  try {
    let count;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      bytes += count;
      digest.update(buffer.subarray(0, count));
    }
  } finally { fs.closeSync(fd); }
  return { path: path.relative(workspace, file), bytes, sha256: digest.digest('hex') };
}
function classTree(workspace, directory) {
  assert.equal(fs.lstatSync(directory).isSymbolicLink(), false);
  return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(entry => {
      assert.equal(entry.isSymbolicLink(), false);
      const file = path.join(directory, entry.name);
      return entry.isDirectory() ? classTree(workspace, file)
        : entry.name.endsWith('.class') ? [binding(workspace, file)] : [];
    });
}
function assertNodeCaps() {
  for (const cap of limits.nodeCaps) assert.ok(process.execArgv.includes(cap), `Explicit Node cap required: ${cap}`);
  assert.ok(v8.getHeapStatistics().heap_size_limit <= 176 * 1024 ** 2, 'Effective Node heap exceeds envelope');
}
function childEnvironment(runtime) {
  const env = { ...process.env, LC_ALL: 'C', TMPDIR: runtime, LD_PRELOAD: '' };
  for (const name of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS', 'JAVA_OPTIONS',
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) delete env[name];
  return env;
}

function inner(directory) {
  const input = JSON.parse(fs.readFileSync(path.join(directory, 'input.private.json')));
  assert.equal(input.directory, directory);
  const runtime = path.join(directory, 'runtime');
  const classes = path.join(runtime, 'classes');
  const report = { contract, status: 'FAILED-INNER', commands: [], hostReadOnly: false, separateNamespaces: {},
    runtimeEmpty: false, realIdentityAuthorization: false, businessHttpAcceptance: false, parentClosure: false };
  const group = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/)[1];
  const groupRoot = `/sys/fs/cgroup${group}`;
  report.cgroup = group;
  try {
    assertNodeCaps();
    assert.ok(group.includes(`${input.unit}.service`), 'Unexpected cgroup owner');
    for (const kind of ['net', 'mnt', 'pid']) {
      report.separateNamespaces[kind] = fs.readlinkSync(`/proc/self/ns/${kind}`) !== input.namespaces[kind];
      assert.equal(report.separateNamespaces[kind], true);
    }
    report.networkInterfaces = parseNamespaceInterfaces(fs.readFileSync('/proc/self/net/dev', 'utf8'));
    assert.deepEqual(report.networkInterfaces, ['lo'], 'Only private loopback may exist');
    report.defaultRouteAbsent = !fs.readFileSync('/proc/net/route', 'utf8').split('\n').slice(1)
      .some(line => line.trim().split(/\s+/)[1] === '00000000');
    assert.equal(report.defaultRouteAbsent, true);
    assert.equal(Number(fs.readFileSync(`${groupRoot}/memory.max`)), limits.cgroupBytes);
    assert.equal(Number(fs.readFileSync(`${groupRoot}/memory.swap.max`)), 0);
    assert.equal(Number(fs.readFileSync(`${groupRoot}/pids.max`)), limits.tasks);
    const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n').map(line => line.split(' '));
    report.hostReadOnly = Boolean(mounts.find(fields => fields[4] === '/')?.[5].split(',').includes('ro'));
    assert.equal(report.hostReadOnly, true);
    assert.ok(mounts.some(fields => fields[4] === runtime && fields.includes('tmpfs')));
    fs.mkdirSync(classes, { mode: 0o700 });
    const classpath = [classes, ...input.support, ...input.jars].join(path.delimiter);
    const run = (phase, executable, args) => {
      const timeFile = path.join(directory, `${phase}.time.private.log`);
      write(directory, `${phase}.time.private.log`, '');
      const execution = spawnSync('/usr/bin/time', ['-v', '-o', timeFile, executable, ...args], {
        cwd: runtime, env: childEnvironment(runtime), encoding: 'utf8', timeout: 65000,
        maxBuffer: 6 * 1024 ** 2, detached: true,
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
      assert.ok(maxRssKiB > 0 && maxRssKiB <= limits.perJvmKiB, 'JVM exceeds 384 MiB or memory evidence missing');
      assert.equal(execution.signal, null);
      assert.equal(execution.error, undefined);
      return execution;
    };
    const compile = run('compile', input.javac, [...limits.jvmCaps.map(cap => `-J${cap}`),
      '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-implicit:none', '-cp', classpath, '-d', classes,
      ...input.compileSources.map(name => path.join(directory, 'source', name))]);
    assert.equal(compile.status, 0, 'Maintained current Servlet compile failed');
    const execute = run('servlet', input.java, [...limits.jvmCaps,
      `-Djava.io.tmpdir=${runtime}`, `-Duser.home=${runtime}`, '-Djava.awt.headless=true',
      '-cp', classpath, 'A03CurrentServletTransactionsProbe', runtime, classes]);
    const nativeFile = path.join(runtime, 'native-result.private.json');
    if (fs.existsSync(nativeFile)) {
      report.native = JSON.parse(fs.readFileSync(nativeFile));
      write(directory, 'native-result.private.json', report.native);
    }
    report.compiled = classTree(runtime, classes);
    for (const row of report.native?.classes ?? []) {
      if (row.origin === classes) assert.equal(binding(runtime, path.join(classes, row.entry)).sha256, row.sha256);
    }
    assert.equal(execute.status, 0, 'Current Servlet fixture failed; evidence retained');
    assert.equal(report.native?.status, 'PASS-CURRENT-SERVLET-TRANSACTIONS');
    assert.equal(report.native?.contextClosed, true);
    assert.equal(report.native?.listenerClosed, true);
    assert.equal(report.native?.databaseShutdown, true);
    report.status = 'PASS-CURRENT-SERVLET-TRANSACTIONS';
  } catch (error) {
    report.failure = { name: error.name, message: String(error.message).split('\n')[0] };
  } finally {
    report.memoryPeakBytes = Number(fs.readFileSync(`${groupRoot}/memory.peak`));
    report.memoryEvents = fs.readFileSync(`${groupRoot}/memory.events`, 'utf8');
    report.pidsEvents = fs.readFileSync(`${groupRoot}/pids.events`, 'utf8');
    if (/^oom(?:_kill)?\s+[1-9]/m.test(report.memoryEvents)) report.status = 'FAILED-CGROUP-OOM';
    if (report.memoryPeakBytes > limits.cgroupBytes) report.status = 'FAILED-CGROUP-MEMORY';
    for (const name of fs.readdirSync(runtime)) fs.rmSync(path.join(runtime, name), { recursive: true, force: true });
    report.runtimeEmpty = fs.readdirSync(runtime).length === 0;
    report.innerNodeMemory = parseProcessMemory(fs.readFileSync('/proc/self/status', 'utf8'));
    write(directory, 'inner-result.private.json', report);
  }
  console.log(JSON.stringify({ status: report.status, runtimeEmpty: report.runtimeEmpty, memoryPeakBytes: report.memoryPeakBytes }));
  process.exitCode = report.status === 'PASS-CURRENT-SERVLET-TRANSACTIONS' ? 0 : 2;
}

export function rehearseCurrentServlet({ workspace = workspaceDefault, output }) {
  const directory = privateOutput(workspace, output);
  assert.equal(fs.realpathSync(path.dirname(directory)), path.dirname(directory));
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract, status: 'FAILED', startedAt: new Date().toISOString(), limits, sources: [], inputs: [], commands: [],
    realIdentityAuthorization: false, businessHttpAcceptance: false, parentClosure: false, sharedWrites: false,
    dockerOperations: false, dependenciesDownloaded: false, externalNetworkOperations: false, loopbackHttpOnly: true };
  const unit = `aibiz-a03-current-servlet-${randomUUID().replaceAll('-', '')}`;
  report.unit = unit;
  try {
    assertNodeCaps();
    const plan = buildCommandPlan(workspace);
    const sealBytes = fs.readFileSync(plan.seal);
    assert.equal(hash(sealBytes), '4a2314d160c33bb7ca0cbf6ac18ed1e5e191fb471714828968fea0dadeffca7b');
    const seal = JSON.parse(sealBytes);
    const jars = fs.readdirSync(plan.dependencyRoot).filter(name => name.endsWith('.jar')).sort()
      .map(name => path.join(plan.dependencyRoot, name));
    const dependencies = jars.map(file => binding(workspace, file));
    assert.deepEqual(dependencies, seal.dependencies);
    const toolchain = [plan.java, plan.javac].map(file => binding(workspace, file));
    assert.deepEqual(toolchain, seal.toolchain);
    report.inputs = [...dependencies, ...toolchain, binding(workspace, plan.seal),
      binding(workspace, path.join(plan.javaHome, 'lib/modules')),
      ...plan.support.flatMap(folder => classTree(workspace, folder))];
    report.supportingClassesAreCurrentSourceBuild = false;
    report.cleanReactorBuild = false;
    report.revision = committedRevision;
    const git = args => {
      const execution = spawnSync('git', ['-C', path.join(workspace, 'ibiz-service-hub'), ...args],
        { maxBuffer: 2 * 1024 ** 2, timeout: 10000 });
      assert.equal(execution.status, 0, 'Local committed source read failed');
      return execution.stdout;
    };
    assert.equal(git(['rev-parse', `${committedRevision}^{commit}`]).toString().trim(), committedRevision);
    for (const source of productionSources) {
      const bytes = git(['show', `${committedRevision}:${source}`]);
      const name = `ibiz-service-hub/${source}`;
      const current = binding(workspace, path.join(workspace, name));
      assert.equal(hash(bytes), current.sha256, 'Maintained source differs from reviewed commit');
      report.sources.push({ ...current, gitRevision: committedRevision, gitPath: source, matchesWorktree: true });
      write(directory, `source/${name}`, bytes);
    }
    for (const name of [fixture, helper, 'scripts/rehearse-a03-current-servlet-transactions.mjs']) {
      const file = path.join(workspace, name);
      report.sources.push(binding(workspace, file));
      write(directory, `source/${name}`, fs.readFileSync(file));
    }
    fs.mkdirSync(path.join(directory, 'runtime'), { mode: 0o700 });
    const input = { directory, workspace, unit, java: plan.java, javac: plan.javac, jars, support: plan.support,
      compileSources: [...productionSources.map(name => `ibiz-service-hub/${name}`), fixture],
      namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(kind => [kind, fs.readlinkSync(`/proc/self/ns/${kind}`)])) };
    write(directory, 'input.private.json', input);
    const command = isolationCommand({ workspace, directory, unit });
    const execution = spawnSync(command.executable, command.args, {
      env: childEnvironment(path.join(directory, 'runtime')), encoding: 'utf8',
      timeout: (limits.seconds + 15) * 1000, maxBuffer: 4 * 1024 ** 2,
    });
    report.commands.push({ ...command, status: execution.status, signal: execution.signal, error: execution.error?.message,
      stdout: write(directory, 'execution.stdout.private.log', execution.stdout ?? ''),
      stderr: write(directory, 'execution.stderr.private.log', execution.stderr ?? '') });
    if (fs.existsSync(path.join(directory, 'inner-result.private.json')))
      report.inner = JSON.parse(fs.readFileSync(path.join(directory, 'inner-result.private.json')));
    assert.equal(execution.status, 0, 'Owned namespace execution failed; retained report/logs explain stage');
    assert.equal(execution.signal, null);
    assert.equal(report.inner?.status, 'PASS-CURRENT-SERVLET-TRANSACTIONS');
    report.status = report.inner.status;
  } catch (error) {
    report.failure = { name: error.name, message: String(error.message).split('\n')[0] };
  } finally {
    if (report.commands.length) {
      const query = () => spawnSync('/usr/bin/systemctl', ['--user', 'show', unit,
        '--property=LoadState', '--property=ActiveState', '--property=MainPID', '--property=ControlGroup'],
      { encoding: 'utf8', timeout: 5000 });
      const state = query();
      if (/ActiveState=(active|activating|deactivating)/.test(state.stdout ?? '')) {
        const stop = spawnSync('/usr/bin/systemctl', ['--user', 'stop', unit], { timeout: 15000 });
        report.cleanupStop = { required: true, status: stop.status, signal: stop.signal };
      }
      const final = query();
      report.cleanup = { state: final.stdout?.trim(), runtimeEmpty: fs.readdirSync(path.join(directory, 'runtime')).length === 0 };
      report.cleanup.processExited = /ActiveState=(inactive|failed)/.test(report.cleanup.state ?? '')
        && /MainPID=0/.test(report.cleanup.state ?? '');
      const group = report.inner?.cgroup ?? /^ControlGroup=(.+)$/m.exec(state.stdout ?? '')?.[1];
      if (group) {
        assert.ok(group.includes(`${unit}.service`));
        report.cleanup.cgroupAbsent = !fs.existsSync(`/sys/fs/cgroup${group}`);
      }
      if (!report.cleanup.processExited || !report.cleanup.runtimeEmpty || report.cleanup.cgroupAbsent === false)
        report.status = 'FAILED-CLEANUP';
    }
    const stable = row => {
      try { return binding(workspace, path.join(workspace, row.path)).sha256 === row.sha256; } catch { return false; }
    };
    report.sourceStable = report.sources.length === productionSources.length + 3 && report.sources.every(stable);
    report.inputStable = report.inputs.length > 0 && report.inputs.every(stable);
    report.outerNodeMemory = parseProcessMemory(fs.readFileSync('/proc/self/status', 'utf8'));
    report.nodeResourceUsageMaxRssKiB = process.resourceUsage().maxRSS;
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
  assert.equal(args.length, 2, 'Explicit --output or internal --inner pair required');
  if (args[0] === '--inner') inner(path.resolve(args[1]));
  else {
    assert.equal(args[0], '--output');
    const report = rehearseCurrentServlet({ output: args[1] });
    console.log(JSON.stringify({ status: report.status, sources: report.sources.length, cleanup: report.cleanup,
      aggregateUpperBoundKiB: report.aggregateUpperBoundKiB }));
    process.exitCode = report.status === 'PASS-CURRENT-SERVLET-TRANSACTIONS' ? 0 : 2;
  }
}
