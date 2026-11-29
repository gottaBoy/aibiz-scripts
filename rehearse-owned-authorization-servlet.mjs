#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(import.meta.dirname, '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
const dependencyReport = '.artifacts/plm-source-fixes-provider-20261129-r3/report.private.json';
const dependencyReportSha = '5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b';
const toolchainRoot = '.artifacts/plm-no-install-data-provider-20261129-r2';
const toolchainManifestSha = '843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d';
export const servletSources = Object.freeze([
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSession.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSessionManager.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/filter/AuthorizationFilter.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/configuration/ServletAppConfig.java',
  'scripts/fixtures/OwnedAuthorizationServletProbe.java',
]);
export const servletLimits = Object.freeze({
  memoryBytes: 1024 ** 3, swapBytes: 0, runtimeBytes: 128 * 1024 ** 2,
  cpuQuota: '200%', tasks: 128, seconds: 90,
});

function read(file) {
  assert.equal(fs.realpathSync(file), file, 'Servlet evidence inputs cannot traverse symlinks');
  assert.ok(fs.lstatSync(file).isFile());
  return fs.readFileSync(file);
}

function write(directory, name, value) {
  const target = path.join(directory, name);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : encode(value));
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  return { path: name, bytes: bytes.length, sha256: hash(bytes) };
}

export function servletIsolationCommand({ directory, unit }) {
  assert.match(unit, /^aibiz-authorization-servlet-[a-f0-9]{32}$/);
  assert.equal(path.dirname(directory), path.join(workspace, '.artifacts'));
  assert.match(path.basename(directory), /^authorization-servlet-[a-z0-9-]+$/);
  return {
    executable: '/usr/bin/systemd-run',
    args: ['--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
      `--property=MemoryMax=${servletLimits.memoryBytes}`, '--property=MemorySwapMax=0',
      '--property=CPUQuota=200%', '--property=TasksMax=128', '--property=LimitCORE=0',
      '--property=RuntimeMaxSec=90', '/usr/bin/bwrap', '--unshare-user', '--unshare-net',
      '--unshare-pid', '--unshare-ipc', '--new-session', '--die-with-parent',
      '--ro-bind', '/', '/', '--bind', directory, directory,
      '--size', String(servletLimits.runtimeBytes), '--tmpfs', `${directory}/runtime`,
      '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/run',
      process.execPath, filename, '--inner', directory],
  };
}

function inner(directory) {
  const input = JSON.parse(read(`${directory}/input.private.json`));
  assert.equal(input.directory, directory);
  for (const name of ['net', 'mnt', 'pid']) {
    assert.notEqual(fs.readlinkSync(`/proc/self/ns/${name}`), input.namespaces[name]);
  }
  const group = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().match(/^0::(.+)$/)[1];
  const groupRoot = `/sys/fs/cgroup${group}`;
  assert.equal(Number(fs.readFileSync(`${groupRoot}/memory.max`)), servletLimits.memoryBytes);
  assert.equal(Number(fs.readFileSync(`${groupRoot}/memory.swap.max`)), 0);
  assert.equal(Number(fs.readFileSync(`${groupRoot}/pids.max`)), servletLimits.tasks);
  const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n');
  assert.ok(mounts.find(line => line.split(' ')[4] === '/')?.split(' ')[5].split(',').includes('ro'));
  assert.ok(mounts.find(line => line.split(' ')[4] === `${directory}/runtime`)?.includes(' - tmpfs '));
  const runtime = `${directory}/runtime`;
  const classes = `${runtime}/classes`;
  fs.mkdirSync(classes, { mode: 0o700 });
  const classpath = input.dependencies.map(row => row.file).join(path.delimiter);
  const run = (label, executable, args) => {
    const result = spawnSync(executable, args, { cwd: runtime, encoding: 'utf8', timeout: 45000,
      maxBuffer: 8 * 1024 ** 2, env: { ...process.env, HOME: runtime, TMPDIR: runtime } });
    const stdout = write(directory, `${label}.stdout.private.log`, result.stdout ?? '');
    const stderr = write(directory, `${label}.stderr.private.log`, result.stderr ?? '');
    return { label, status: result.status, signal: result.signal, error: result.error?.message, stdout, stderr };
  };
  const report = { contract: 'owned-authorization-servlet-inner-v1', status: 'FAILED',
    cgroup: group, separateNamespaces: true, hostReadOnly: true, runtimeTmpfs: true, commands: [] };
  try {
    const compile = run('compile', `${input.javaRoot}/bin/javac`, ['-J-Xmx256m',
      '-J-XX:ActiveProcessorCount=2', '--release', '11', '-encoding', 'UTF-8', '-proc:none',
      '-cp', classpath, '-d', classes, ...input.sources.map(row => `${directory}/source/${row.path}`)]);
    report.commands.push(compile);
    assert.equal(compile.status, 0, 'Actual Servlet source compilation failed');
    const execute = run('servlet', `${input.javaRoot}/bin/java`, ['-Xmx384m',
      '-XX:MaxMetaspaceSize=192m', '-XX:ActiveProcessorCount=2', '-XX:+UseSerialGC',
      `-Djava.io.tmpdir=${runtime}`, `-Duser.home=${runtime}`, '-cp', `${classes}${path.delimiter}${classpath}`,
      'OwnedAuthorizationServletProbe', runtime]);
    report.commands.push(execute);
    if (fs.existsSync(`${runtime}/native-result.private.json`)) {
      report.native = JSON.parse(read(`${runtime}/native-result.private.json`));
      report.nativeOutput = write(directory, 'native-result.private.json', report.native);
    }
    report.status = execute.status === 0 ? 'PASS-BOUNDED-SERVLET-LIFECYCLE' : 'FAILED-SERVLET-EXECUTION';
    report.compiled = [];
    const visit = relative => {
      for (const item of fs.readdirSync(path.join(classes, relative), { withFileTypes: true })) {
        const name = path.posix.join(relative, item.name);
        if (item.isDirectory()) visit(name);
        else {
          const bytes = read(path.join(classes, name));
          report.compiled.push({ path: name, bytes: bytes.length, sha256: hash(bytes) });
        }
      }
    };
    visit('');
    for (const binding of report.native?.classes ?? []) {
      if (binding.origin !== classes) continue;
      assert.equal(hash(read(path.join(classes, binding.entry))), binding.sha256);
    }
    report.memoryPeakBytes = Number(fs.readFileSync(`${groupRoot}/memory.peak`));
    report.memoryEvents = fs.readFileSync(`${groupRoot}/memory.events`, 'utf8');
    report.pidsEvents = fs.readFileSync(`${groupRoot}/pids.events`, 'utf8');
  } catch (error) {
    report.failure = String(error);
  } finally {
    for (const name of fs.readdirSync(runtime)) fs.rmSync(`${runtime}/${name}`, { recursive: true, force: true });
    report.runtimeEmpty = fs.readdirSync(runtime).length === 0;
    write(directory, 'inner-result.private.json', report);
  }
  console.log(JSON.stringify({ status: report.status, runtimeEmpty: report.runtimeEmpty }));
}

export function rehearseOwnedAuthorizationServlet({ output }) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(path.join(workspace, '.artifacts')));
  assert.match(path.basename(directory), /^authorization-servlet-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false, 'A new private Servlet output is required');
  process.umask(0o077);
  fs.mkdirSync(directory, { mode: 0o700 });
  const report = { contract: 'owned-authorization-servlet-rehearsal-v1', status: 'FAILED',
    startedAt: new Date().toISOString(), limits: servletLimits, commands: [],
    realIdentityAuthorization: false, businessHttpAcceptance: false, fullA03Acceptance: false,
    sharedWrites: false, dockerOperations: false, dependenciesDownloaded: false };
  const unit = `aibiz-authorization-servlet-${randomUUID().replaceAll('-', '')}`;
  report.unit = unit;
  try {
    const dependencyBytes = read(path.join(workspace, dependencyReport));
    assert.equal(hash(dependencyBytes), dependencyReportSha);
    const dependencies = JSON.parse(dependencyBytes).dependencies;
    assert.equal(dependencies.length, 488);
    for (const dependency of dependencies) assert.equal(hash(read(dependency.file)), dependency.sha256);
    const manifestBytes = read(path.join(workspace, toolchainRoot, 'candidate-manifest.private.json'));
    assert.equal(hash(manifestBytes), toolchainManifestSha);
    const toolchain = JSON.parse(manifestBytes).privateFiles.filter(row => row.path.startsWith('toolchain/openjdk/'));
    for (const row of toolchain) assert.equal(hash(read(path.join(workspace, toolchainRoot, row.path))), row.sha256);
    report.sources = [...servletSources, path.relative(workspace, filename)].map(name => {
      const bytes = read(path.join(workspace, name));
      write(directory, `source/${name}`, bytes);
      return { path: name, bytes: bytes.length, sha256: hash(bytes) };
    });
    report.dependencies = dependencies;
    report.toolchain = toolchain;
    const input = { directory, sources: report.sources.filter(row => row.path !== path.relative(workspace, filename)),
      dependencies, javaRoot: path.join(workspace, toolchainRoot, 'toolchain/openjdk'),
      namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(name => [name, fs.readlinkSync(`/proc/self/ns/${name}`)])) };
    write(directory, 'input.private.json', input);
    fs.mkdirSync(`${directory}/runtime`, { mode: 0o700 });
    const command = servletIsolationCommand({ directory, unit });
    const result = spawnSync(command.executable, command.args, {
      encoding: 'utf8', timeout: 95000, maxBuffer: 4 * 1024 ** 2,
    });
    report.commands.push({ ...command, status: result.status, signal: result.signal,
      stdout: write(directory, 'execution.stdout.private.log', result.stdout ?? ''),
      stderr: write(directory, 'execution.stderr.private.log', result.stderr ?? '') });
    assert.equal(result.status, 0, 'Owned Servlet wrapper did not exit cleanly');
    report.inner = JSON.parse(read(`${directory}/inner-result.private.json`));
    for (const row of report.sources) assert.equal(hash(read(path.join(workspace, row.path))), row.sha256);
    for (const row of dependencies) assert.equal(hash(read(row.file)), row.sha256);
    for (const row of toolchain) assert.equal(hash(read(path.join(workspace, toolchainRoot, row.path))), row.sha256);
    report.status = report.inner.status;
  } catch (error) {
    report.failure = String(error);
  } finally {
    const query = spawnSync('/usr/bin/systemctl', ['--user', 'show', unit,
      '--property=LoadState', '--property=ActiveState', '--property=MainPID', '--property=ControlGroup'],
    { encoding: 'utf8', timeout: 5000 });
    const state = Object.fromEntries((query.stdout ?? '').trim().split('\n').map(line => line.split('=')));
    if (['active', 'activating', 'deactivating'].includes(state.ActiveState)) {
      spawnSync('/usr/bin/systemctl', ['--user', 'stop', unit], { timeout: 15000 });
      report.cleanupStopRequired = true;
    }
    const final = spawnSync('/usr/bin/systemctl', ['--user', 'show', unit,
      '--property=LoadState', '--property=ActiveState', '--property=MainPID'],
    { encoding: 'utf8', timeout: 5000 });
    report.cleanup = { state: final.stdout?.trim(), runtimeEmpty: fs.existsSync(`${directory}/runtime`)
      && fs.readdirSync(`${directory}/runtime`).length === 0 };
    report.cleanup.processExited = /ActiveState=(inactive|failed)/.test(report.cleanup.state ?? '')
      && /MainPID=0/.test(report.cleanup.state ?? '');
    const group = report.inner?.cgroup ?? state.ControlGroup;
    if (group) {
      assert.ok(group.includes(`${unit}.service`));
      report.cleanup.cgroupAbsent = !fs.existsSync(`/sys/fs/cgroup${group}`);
    }
    if (!report.cleanup.processExited || !report.cleanup.runtimeEmpty) report.status = 'FAILED-CLEANUP';
    report.finishedAt = new Date().toISOString();
    const binding = write(directory, 'report.private.json', report);
    console.log(JSON.stringify({ status: report.status, report: path.relative(workspace,
      `${directory}/report.private.json`), sha256: binding.sha256, cleanup: report.cleanup }));
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { output: { type: 'string' }, inner: { type: 'string' } }, strict: true });
  if (values.inner) inner(path.resolve(values.inner));
  else {
    assert.ok(values.output, 'Use --output .artifacts/authorization-servlet-NEW');
    const report = rehearseOwnedAuthorizationServlet({ output: values.output });
    process.exitCode = report.status === 'PASS-BOUNDED-SERVLET-LIFECYCLE' ? 0 : 2;
  }
}
