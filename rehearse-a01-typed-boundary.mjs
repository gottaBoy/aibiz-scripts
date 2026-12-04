#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { classifyA01TransportCoverage, readA01TransportSources } from './a01-transport-coverage.mjs';
import { buildCommandPlan, parseProcessMemory } from './run-a03-background-lifecycle.mjs';

const filename = fileURLToPath(import.meta.url);
const workspaceDefault = path.resolve(import.meta.dirname, '..');
const fixture = 'scripts/fixtures/OwnedA01TypedBoundaryProbe.java';
const hash = value => createHash('sha256').update(value).digest('hex');
const encode = value => JSON.stringify(value, null, 2) + '\n';
export const contract = 'a01-native-typed-entry-rehearsal-v1';
export const productionSources = Object.freeze([
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/service/DEServiceAPIRuntime.java',
  'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSModelDEAccessManager.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/AppContext.java',
  'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/EntityBase.java',
  'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.java',
]);
export const nativeClassNames = Object.freeze([
  'net.ibizsys.central.dataentity.service.DEServiceAPIRuntime',
  'net.ibizsys.modeling.core.dataentity.security.PSModelDEAccessManager',
  'net.ibizsys.runtime.util.AppContext', 'net.ibizsys.runtime.util.EntityBase',
  'net.ibizsys.central.cloud.core.service.util.ResponseExceptionHandler',
]);
export const limits = Object.freeze({
  cgroupBytes: 576 * 1024 ** 2, aggregateKiB: 768 * 1024, outerNodeKiB: 192 * 1024,
  perJvmKiB: 384 * 1024, runtimeBytes: 64 * 1024 ** 2, outputBytes: 2 * 1024 ** 2,
  tasks: 128, seconds: 90,
  nodeCaps: Object.freeze(['--max-old-space-size=96', '--max-semi-space-size=4']),
  jvmCaps: Object.freeze(['-Xmx192m', '-XX:MaxMetaspaceSize=96m', '-XX:ReservedCodeCacheSize=32m',
    '-XX:+UseSerialGC', '-XX:ActiveProcessorCount=2', '-Xss512k']),
});

export function typedRootValue(context) {
  assert(context && typeof context === 'object' && !Array.isArray(context));
  assert(Object.keys(context).every(key => key === 'PSDEVSLNSYS'));
  if (!Object.hasOwn(context, 'PSDEVSLNSYS')) return { present: false, javaType: 'absent' };
  const value = context.PSDEVSLNSYS;
  assert(value === null || typeof value === 'string' || (Number.isSafeInteger(value) && !Object.is(value, -0)
    && value >= -2147483648 && value <= 2147483647),
    'Only exact reviewed native root types are supported');
  return { present: true, javaType: value === null ? 'null' : typeof value === 'string'
    ? 'java.lang.String' : 'java.lang.Integer', value };
}

export function createTypedBoundaryPlan(manifest, sources) {
  const coverage = classifyA01TransportCoverage(manifest, sources);
  const cases = coverage.rows.filter(row => row.lane === 'native-java-typed-boundary'
    || ['absent', 'whitespace'].includes(row.canonicalCase.rootKind)).map(({ canonicalCase: row }) => {
    const actor = manifest.users.find(user => user.personId === row.principal.personId);
    const root = manifest.roots.find(value => value.rootId === actor.rootId);
    const data = { canonicalCase: row, root: typedRootValue(row.appContext),
      method: row.accessAction === 'READ' ? 'FetchCurSys' : 'Update',
      key: row.accessAction === 'READ' ? null : root.sentinelId,
      body: row.accessAction === 'READ' ? { pssystemid: root.logicalSystemId, page: 0, size: 1000 }
        : { psmoduleid: root.sentinelId, pssystemid: root.logicalSystemId,
          psmodulename: root.sentinelName, modtag: root.sentinelTag },
      expected: { mappedStatus: 403, errorCode: 2, grantLookups: 0, dataCalls: 0 } };
    return { ...data, sha256: hash(JSON.stringify(data)) };
  });
  const surrogateControls = cases.filter(row => row.canonicalCase.rootKind === 'number-zero').flatMap(row =>
    ['null', '0'].map(value => ({ id: `${row.canonicalCase.id}-string-${value}`,
      actorLabel: row.canonicalCase.principal.personId, accessAction: row.canonicalCase.accessAction,
      root: typedRootValue({ PSDEVSLNSYS: value }), method: row.method, key: row.key, body: row.body,
      expected: 'grant-lookup-tripwire-not-authorization-result' })));
  assert.equal(cases.filter(row => ['null', 'empty', 'number-zero'].includes(row.canonicalCase.rootKind)).length, 36);
  return {
    contract, runId: manifest.runId, scenario: manifest.scenario,
    manifestSha256: hash(JSON.stringify(manifest)),
    canonicalInvalidRootCasesSha256: coverage.canonicalInvalidRootCasesSha256,
    sourceEvidence: coverage.sourceEvidence,
    counts: { canonicalLogicalCases: 84, typed: 36, absentControls: 12, malformedStringControls: 12,
      stringSurrogateControls: 24 },
    cases, surrogateControls,
    entry: 'DEServiceAPIRuntime.invokeMethod(null, null, null, method, body, key, null)',
    controlledDependencies: ['API method metadata', 'DTO factory', 'UserContext', 'grant/data-call tripwires'],
    realActorAuthentication: false, fullPhysicalDatabaseReadback: false,
    typedRootHTTPAcceptance: false, nativeAcceptance: false, fullA01Acceptance: false,
  };
}

export function verifyTypedBoundaryResult(plan, result, { manifest, sources } = {}) {
  assert(manifest && sources, 'Fresh canonical manifest and current source review are required');
  assert.deepEqual(plan, createTypedBoundaryPlan(manifest, sources), 'Native plan cannot replace canonical cases or source bindings');
  assert.equal(result.contract, contract);
  assert.equal(result.planSha256, hash(encode(plan)));
  assert.equal(result.status, 'PASS-CONTROLLED-NATIVE-ENTRY');
  assert.equal(result.realActorAuthentication, false);
  assert.equal(result.fullPhysicalDatabaseReadback, false);
  assert.equal(result.typedRootHTTPAcceptance, false);
  assert.equal(result.fullA01Acceptance, false);
  assert.equal(result.threadContextRestored, true);
  assert.equal(result.entryOwner, 'net.ibizsys.central.dataentity.service.DEServiceAPIRuntime');
  assert.deepEqual(result.classes.map(row => row.name), [...nativeClassNames]);
  assert.equal(result.cases.length, plan.cases.length);
  assert.equal(new Set(result.cases.map(row => row.id)).size, plan.cases.length);
  for (const [index, row] of result.cases.entries()) {
    const expected = plan.cases[index];
    assert.equal(row.id, expected.canonicalCase.id); assert.equal(row.caseSha256, expected.sha256);
    assert.equal(row.actorLabel, expected.canonicalCase.principal.personId);
    assert.equal(row.method, expected.method); assert.equal(row.entryCalls, 1); assert.equal(row.managerCalls, 1);
    for (const key of ['beforeRoot', 'managerRoot', 'afterRoot']) assert.deepEqual(row[key], expected.root);
    assert.equal(row.mappedStatus, 403); assert.equal(row.errorCode, 2);
    assert.equal(row.grantLookups, 0); assert.equal(row.dataCalls, 0);
    assert.deepEqual(row.inputBefore, expected.body); assert.deepEqual(row.inputAfter, expected.body);
    assert.equal(row.contextRestored, true);
  }
  assert.equal(result.surrogateControls.length, plan.surrogateControls.length);
  for (const [index, row] of result.surrogateControls.entries()) {
    assert.equal(row.id, plan.surrogateControls[index].id);
    assert.deepEqual(row.root, plan.surrogateControls[index].root);
    assert.equal(row.outcome, 'grant-lookup-tripwire-not-authorization-result');
    assert.equal(row.grantLookups, 1); assert.equal(row.dataCalls, 0); assert.equal(row.contextRestored, true);
  }
  return { controlledNativeEntry: true, typedCases: 36, typedRootHTTPAcceptance: false,
    authenticatedRoleMatrix: false, fullPhysicalDatabaseReadback: false, fullA01Acceptance: false };
}

export function privateOutput(workspace, requested) {
  const directory = path.resolve(workspace, requested);
  assert.match(path.relative(workspace, directory),
    /^\.artifacts\/all25-authorization-\d{8}-[a-z0-9-]+(?:\/typed-boundary-[a-z0-9-]+)?$/);
  assert.equal(fs.realpathSync(path.dirname(directory)), path.dirname(directory));
  assert(!fs.existsSync(directory), 'Fresh exclusive A01 evidence is required');
  return directory;
}
function read(file) {
  assert.equal(fs.realpathSync(file), file, 'Symlink inputs are refused');
  assert(fs.statSync(file).isFile()); return fs.readFileSync(file);
}
function pin(workspace, file) {
  const bytes = read(file);
  return { path: path.relative(workspace, file), bytes: bytes.length, sha256: hash(bytes) };
}
function write(directory, name, value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : encode(value));
  const file = path.join(directory, name);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
  return { path: name, bytes: bytes.length, sha256: hash(bytes) };
}
export function preserveNativeEvidence(directory, runtime) {
  const file = path.join(runtime, 'native-result.private.json');
  if (!fs.existsSync(file)) return null;
  const bytes = read(file), destination = path.join(directory, 'native-result.private.json');
  if (fs.existsSync(destination)) {
    assert.equal(hash(read(destination)), hash(bytes), 'Existing native evidence cannot be replaced');
    return { path: 'native-result.private.json', bytes: bytes.length, sha256: hash(bytes) };
  }
  return write(directory, 'native-result.private.json', bytes);
}

export function prepareTypedBoundary({ workspace = workspaceDefault, manifestPath, output }) {
  workspace = path.resolve(workspace);
  const manifestFile = path.resolve(workspace, manifestPath);
  const relative = path.relative(workspace, manifestFile);
  assert.match(relative, /^\.artifacts\/native-nonadmin-fixtures\/[a-f0-9]{12}\/manifest\.json$/);
  const manifest = JSON.parse(read(manifestFile));
  assert.equal(relative.split('/')[2], manifest.runId);
  const plan = createTypedBoundaryPlan(manifest, readA01TransportSources(workspace));
  const directory = privateOutput(workspace, output);
  fs.mkdirSync(directory, { mode: 0o700 });
  const paths = new Set([...productionSources, fixture, 'scripts/rehearse-a01-typed-boundary.mjs',
    'scripts/a01-transport-coverage.mjs', 'scripts/owned-a01-root-http.mjs',
    'scripts/run-a03-background-lifecycle.mjs',
    ...plan.sourceEvidence.files.map(row => row.path)]);
  const sources = [...paths].map(name => {
    const file = path.join(workspace, name), binding = pin(workspace, file);
    write(directory, `source/${name}`, read(file)); return binding;
  });
  const planPin = write(directory, 'plan.private.json', plan);
  write(directory, 'input.private.json', { contract, directory, workspace, sources, plan: planPin,
    manifest: pin(workspace, manifestFile), unit: `aibiz-a01-typed-${randomUUID().replaceAll('-', '')}`,
    namespaces: Object.fromEntries(['net', 'mnt', 'pid'].map(kind => [kind, fs.readlinkSync(`/proc/self/ns/${kind}`)])) });
  return { directory, plan: planPin, status: 'PREPARED-NOT-EXECUTED', fullA01Acceptance: false };
}

export function isolationCommand({ workspace = workspaceDefault, directory, unit, invocation }) {
  assert.match(path.relative(workspace, directory),
    /^\.artifacts\/all25-authorization-\d{8}-[a-z0-9-]+(?:\/typed-boundary-[a-z0-9-]+)?$/);
  assert.match(unit, /^aibiz-a01-typed-[a-f0-9]{32}$/);
  assert.match(invocation, /^[a-f0-9]{32}$/, 'A fresh invocation marker is required');
  return { executable: '/usr/bin/systemd-run', args: ['--user', `--unit=${unit}`, '--wait', '--pipe', '--collect',
    `--description=aibiz-a01-typed-invocation-${invocation}`,
    `--property=MemoryMax=${limits.cgroupBytes}`, '--property=MemorySwapMax=0', '--property=CPUQuota=200%',
    `--property=TasksMax=${limits.tasks}`, '--property=LimitCORE=0', `--property=RuntimeMaxSec=${limits.seconds}`,
    '--property=KillMode=control-group', '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid',
    '--unshare-ipc', '--unshare-uts', '--new-session', '--die-with-parent', '--ro-bind', '/', '/',
    '--bind', directory, directory, '--size', String(limits.runtimeBytes), '--tmpfs', `${directory}/runtime`,
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/run',
    process.execPath, ...limits.nodeCaps, path.join(workspace, 'scripts/rehearse-a01-typed-boundary.mjs'),
    '--inner', directory] };
}

function preparedTypedBoundaryInput(directory) {
  directory = path.resolve(directory);
  assert.equal(fs.realpathSync(directory), directory, 'Prepared directory cannot traverse symlinks');
  assert(fs.statSync(directory).isDirectory(), 'Prepared directory must be a directory');
  const input = JSON.parse(read(path.join(directory, 'input.private.json')));
  assert.equal(input.directory, directory);
  assert.equal(input.contract, contract);
  assert.equal(typeof input.workspace, 'string');
  const workspace = path.resolve(input.workspace), unit = input.unit;
  assert.equal(input.workspace, workspace);
  assert.equal(fs.realpathSync(workspace), workspace, 'Prepared workspace cannot traverse symlinks');
  assert.match(path.relative(workspace, directory),
    /^\.artifacts\/all25-authorization-\d{8}-[a-z0-9-]+(?:\/typed-boundary-[a-z0-9-]+)?$/);
  assert.match(unit, /^aibiz-a01-typed-[a-f0-9]{32}$/);
  assert.equal(input.plan.path, 'plan.private.json', 'Only the exact prepared plan is eligible');
  return { input, workspace, unit };
}
function stableInputs(input) {
  for (const row of input.sources) {
    assert.deepEqual(pin(input.workspace, path.join(input.workspace, row.path)), row);
    assert.equal(hash(read(path.join(input.directory, 'source', row.path))), row.sha256);
  }
  assert.deepEqual(pin(input.workspace, path.join(input.workspace, input.manifest.path)), input.manifest);
  assert.equal(hash(read(path.join(input.directory, input.plan.path))), input.plan.sha256);
}
function childEnvironment(runtime) {
  const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', TMPDIR: runtime };
  return env;
}
function inner(directory) {
  directory = path.resolve(directory);
  const { input, workspace, unit } = preparedTypedBoundaryInput(directory);
  stableInputs(input);
  const runtime = path.join(directory, 'runtime'), classes = path.join(runtime, 'classes');
  const report = { contract, status: 'FAILED', commands: [], nativeAcceptance: false,
    typedRootHTTPAcceptance: false, fullA01Acceptance: false };
  const group = fs.readFileSync('/proc/self/cgroup', 'utf8').match(/^0::(.+)$/m)[1];
  const groupRoot = `/sys/fs/cgroup${group}`; report.cgroup = group;
  try {
    assert(group.endsWith(`/${unit}.service`));
    for (const cap of limits.nodeCaps) assert(process.execArgv.includes(cap));
    for (const kind of ['net', 'mnt', 'pid']) assert.notEqual(fs.readlinkSync(`/proc/self/ns/${kind}`), input.namespaces[kind]);
    assert.equal(Number(fs.readFileSync(`${groupRoot}/memory.max`)), limits.cgroupBytes);
    assert.equal(Number(fs.readFileSync(`${groupRoot}/memory.swap.max`)), 0);
    assert.equal(Number(fs.readFileSync(`${groupRoot}/pids.max`)), limits.tasks);
    const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n');
    assert(mounts.some(line => line.split(' ')[4] === '/' && line.split(' ')[5].split(',').includes('ro')));
    assert(mounts.some(line => line.split(' ')[4] === runtime && line.includes(' - tmpfs ')));
    assert(!fs.readFileSync('/proc/net/route', 'utf8').split('\n').slice(1)
      .some(line => line.trim().split(/\s+/)[1] === '00000000'));
    const commands = buildCommandPlan(workspace);
    const seal = JSON.parse(read(commands.seal));
    assert.equal(hash(read(commands.seal)), '4a2314d160c33bb7ca0cbf6ac18ed1e5e191fb471714828968fea0dadeffca7b');
    const jars = fs.readdirSync(commands.dependencyRoot).filter(name => name.endsWith('.jar')).sort()
      .map(name => path.join(commands.dependencyRoot, name));
    report.dependencies = jars.map(file => pin(input.workspace, file));
    assert.deepEqual(report.dependencies, seal.dependencies);
    assert.deepEqual([commands.java, commands.javac].map(file => pin(input.workspace, file)), seal.toolchain);
    const supportFiles = [];
    const visit = folder => {
      for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
        assert(!item.isSymbolicLink());
        const file = path.join(folder, item.name);
        if (item.isDirectory()) visit(file);
        else if (item.name.endsWith('.class')) supportFiles.push(pin(input.workspace, file));
      }
    };
    commands.support.forEach(visit); report.supportingClasses = supportFiles;
    report.supportingClassesAreCurrentSourceBuild = false;
    fs.mkdirSync(classes, { recursive: true, mode: 0o700 });
    const classpath = [classes, ...commands.support, ...jars].join(path.delimiter);
    const run = (phase, executable, args) => {
      const timeFile = path.join(directory, `${phase}.time.private.log`);
      const result = spawnSync('/usr/bin/time', ['-v', '-o', timeFile, executable, ...args], {
        cwd: runtime, env: childEnvironment(runtime), encoding: 'utf8', timeout: 35000,
        maxBuffer: limits.outputBytes, detached: true });
      if ((result.error || result.signal) && result.pid > 0)
        try { process.kill(-result.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
      const hwmKiB = Number(/Maximum resident set size \(kbytes\):\s*(\d+)/
        .exec(fs.readFileSync(timeFile, 'utf8'))?.[1]);
      const row = { phase, executable, args, status: result.status, signal: result.signal,
        error: result.error?.message, hwmKiB,
        stdout: write(directory, `${phase}.stdout.private.log`, result.stdout ?? ''),
        stderr: write(directory, `${phase}.stderr.private.log`, result.stderr ?? '') };
      report.commands.push(row);
      assert(hwmKiB > 0 && hwmKiB <= limits.perJvmKiB);
      assert.equal(result.status, 0); assert.equal(result.signal, null); assert.equal(result.error, undefined);
    };
    run('compile', commands.javac, [...limits.jvmCaps.map(cap => `-J${cap}`), '--release', '11',
      '-encoding', 'UTF-8', '-proc:none', '-implicit:none', '-sourcepath', '', '-cp', classpath, '-d', classes,
      ...[...productionSources, fixture].map(name => path.join(directory, 'source', name))]);
    run('native', commands.java, [...limits.jvmCaps, `-Djava.io.tmpdir=${runtime}`, `-Duser.home=${runtime}`,
      '-cp', classpath, 'OwnedA01TypedBoundaryProbe', path.join(directory, input.plan.path), runtime, classes]);
    report.native = JSON.parse(read(path.join(runtime, 'native-result.private.json')));
    report.nativeEvidence = preserveNativeEvidence(directory, runtime);
    const plan = JSON.parse(read(path.join(directory, input.plan.path)));
    report.coverage = verifyTypedBoundaryResult(plan, report.native, {
      manifest: JSON.parse(read(path.join(input.workspace, input.manifest.path))),
      sources: readA01TransportSources(input.workspace),
    });
    for (const row of report.native.classes) {
      assert.equal(row.origin, classes); assert.equal(hash(read(path.join(classes, row.entry))), row.sha256);
    }
    stableInputs(input);
    assert.deepEqual(jars.map(file => pin(input.workspace, file)), report.dependencies);
    for (const row of supportFiles) assert.deepEqual(pin(input.workspace, path.join(input.workspace, row.path)), row);
    report.status = 'PASS-CONTROLLED-NATIVE-ENTRY';
  } catch (error) { report.failure = { name: error.name, message: error.message }; }
  finally {
    try { report.nativeEvidence = preserveNativeEvidence(directory, runtime); }
    catch (error) { report.recordingFailure = { name: error.name, message: error.message }; report.status = 'FAILED-EVIDENCE'; }
    try { stableInputs(input); report.sourceStableAfter = true; }
    catch (error) { report.sourceStableAfter = false; report.sourceDrift = error.message; report.status = 'FAILED-SOURCE-DRIFT'; }
    report.memoryPeakBytes = Number(fs.readFileSync(`${groupRoot}/memory.peak`));
    report.memoryEvents = fs.readFileSync(`${groupRoot}/memory.events`, 'utf8');
    report.pidsEvents = fs.readFileSync(`${groupRoot}/pids.events`, 'utf8');
    if (/^oom(?:_kill)?\s+[1-9]/m.test(report.memoryEvents)) report.status = 'FAILED-CGROUP-OOM';
    for (const name of fs.readdirSync(runtime)) fs.rmSync(path.join(runtime, name), { recursive: true, force: true });
    report.runtimeEmpty = fs.readdirSync(runtime).length === 0;
    write(directory, 'inner-result.private.json', report);
  }
  process.exitCode = report.status === 'PASS-CONTROLLED-NATIVE-ENTRY' ? 0 : 2;
}

export function executeTypedBoundary({ directory, executeNative = false, execute = spawnSync }) {
  assert.equal(executeNative, true, 'Explicit separately coordinated native execution is required');
  directory = path.resolve(directory);
  const { input, workspace, unit } = preparedTypedBoundaryInput(directory);
  const invocation = randomUUID().replaceAll('-', '');
  const command = isolationCommand({ workspace, directory, unit, invocation });
  stableInputs(input);
  assert(!fs.existsSync(path.join(directory, 'execution-report.private.json')), 'Consumed rehearsal cannot retry');
  assert(!fs.existsSync(path.join(directory, 'launch-attempt.private.json')), 'An earlier launch attempt cannot retry');
  const runtime = path.join(directory, 'runtime');
  assert(!fs.existsSync(runtime), 'Prepared runtime must be absent before this invocation');
  const description = `aibiz-a01-typed-invocation-${invocation}`;
  const report = { contract, status: 'FAILED', commands: [], fullA01Acceptance: false, typedRootHTTPAcceptance: false,
    ownership: { unit, description, established: false, invocationId: null }, launchAttempted: false };
  let primary = null, runtimeCreated = false;
  const capture = (error, stage) => {
    const detail = { stage, name: error.name, message: error.message,
      ...(error.code === undefined ? {} : { code: error.code }) };
    if (!primary) { primary = error; report.failure = detail; }
    else (report.secondaryFailures ??= []).push(detail);
    report.status = 'FAILED';
  };
  let fallbackCharacters = limits.outputBytes;
  const recordStream = (row, stream, value) => {
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value ?? '');
    const evidence = row[stream] = { bytes: bytes.length, sha256: hash(bytes) };
    for (const name of [`execution.${stream}.private.log`, `execution.returned.${stream}.private.log`]) {
      try { Object.assign(evidence, write(directory, name, bytes)); return; }
      catch (error) {
        (report.evidenceWriteFailures ??= []).push({ stream, path: name, name: error.name,
          message: error.message, ...(error.code === undefined ? {} : { code: error.code }) });
        capture(error, `${stream}-evidence`);
      }
    }
    // Share the existing output limit across encoded in-report fallbacks.
    const retained = bytes.subarray(0, Math.floor(fallbackCharacters / 4) * 3);
    const data = retained.toString('base64');
    fallbackCharacters -= data.length;
    evidence.fallback = { encoding: 'base64', data, bytes: retained.length, sha256: hash(retained),
      complete: retained.length === bytes.length, persistence: 'execution-report-only' };
  };
  const query = () => {
    const result = execute('/usr/bin/systemctl', ['--user', 'show', unit,
      '--property=LoadState', '--property=ActiveState', '--property=MainPID', '--property=ControlGroup',
      '--property=InvocationID', '--property=Description'], { encoding: 'utf8', timeout: 5000 });
    assert.equal(result.status, 0, 'Exact unit inspection failed');
    assert.equal(result.signal ?? null, null); assert.equal(result.error, undefined);
    assert.equal(typeof result.stdout, 'string');
    const state = {};
    for (const line of result.stdout.trim().split('\n').filter(Boolean)) {
      const split = line.indexOf('='), key = line.slice(0, split);
      assert(split > 0 && !Object.hasOwn(state, key), 'Malformed or duplicate unit property');
      state[key] = line.slice(split + 1);
    }
    assert.deepEqual(Object.keys(state).sort(),
      ['ActiveState', 'ControlGroup', 'Description', 'InvocationID', 'LoadState', 'MainPID']);
    assert.match(state.MainPID, /^(?:0|[1-9][0-9]*)$/);
    return state;
  };
  const absent = state => state.LoadState === 'not-found' && state.ActiveState === 'inactive'
    && state.MainPID === '0' && state.ControlGroup === '' && state.InvocationID === '';
  const ownGroup = group => typeof group === 'string' && group.startsWith('/user.slice/')
    && path.posix.normalize(group) === group && group.endsWith(`/${unit}.service`);
  const owned = state => state.Description === description && /^[a-f0-9]{32}$/.test(state.InvocationID)
    && ownGroup(state.ControlGroup);
  try {
    report.unitBefore = query();
    assert(absent(report.unitBefore), 'Prepared unit already exists or its absence is unproven');
    fs.mkdirSync(runtime, { mode: 0o700 }); runtimeCreated = true;
    write(directory, 'launch-attempt.private.json', { unit, invocation, description, command });
    report.launchAttempted = true;
    const execution = execute(command.executable, command.args, { encoding: 'utf8',
      timeout: (limits.seconds + 15) * 1000, maxBuffer: limits.outputBytes });
    const outcome = { ...command, status: execution.status ?? null, signal: execution.signal ?? null,
      error: execution.error == null ? null : Object.fromEntries(
        ['name', 'message', 'stack', 'code', 'errno', 'syscall', 'path', 'spawnargs']
          .filter(key => execution.error[key] !== undefined).map(key => [key, execution.error[key]])) };
    report.commands.push(outcome);
    if (execution.error != null) capture(execution.error, 'launch-or-result');
    else if (outcome.status !== 0 || outcome.signal !== null) {
      const error = Object.assign(new Error(`Native launch failed: status=${outcome.status}, signal=${outcome.signal}`),
        { code: 'A01_LAUNCH_FAILED' });
      capture(error, 'launch-or-result');
    }
    recordStream(outcome, 'stdout', execution.stdout);
    recordStream(outcome, 'stderr', execution.stderr);
    if (fs.existsSync(path.join(directory, 'inner-result.private.json')))
      report.inner = JSON.parse(read(path.join(directory, 'inner-result.private.json')));
    if (!primary) {
      assert.equal(report.inner?.status, 'PASS-CONTROLLED-NATIVE-ENTRY');
      stableInputs(input); report.status = report.inner.status;
    }
  } catch (error) { capture(error, report.launchAttempted ? 'launch-or-result' : 'before-launch'); }
  finally {
    report.cleanup = { scope: report.launchAttempted ? 'launch-attempt-observation' : 'not-launched',
      stopAttempted: false, stopIssued: false, processExited: null, cgroupAbsent: null,
      runtimeCreated, runtimeEmpty: null };
    if (runtimeCreated && !report.launchAttempted) try {
      report.cleanup.runtimeEmpty = fs.readdirSync(runtime).length === 0;
    } catch (error) { capture(error, 'runtime-observation'); }
    if (report.launchAttempted) try {
      let state = query(), group = null;
      report.cleanup.observed = state;
      if (owned(state)) {
        group = state.ControlGroup;
        report.ownership = { unit, description, established: true, invocationId: state.InvocationID, cgroup: group };
        if (['active', 'activating', 'deactivating'].includes(state.ActiveState)) {
          const confirmation = query();
          assert(owned(confirmation) && confirmation.InvocationID === state.InvocationID
            && confirmation.ControlGroup === group, 'Unit invocation changed before cleanup; stop withheld');
          report.cleanup.stopAttempted = true;
          const stop = execute('/usr/bin/systemctl', ['--user', 'stop', unit], { timeout: 15000 });
          report.cleanup.stopIssued = true;
          report.cleanup.stop = { status: stop.status, signal: stop.signal ?? null, error: stop.error?.message };
          assert.equal(stop.status, 0, 'Owned invocation stop failed');
          assert.equal(stop.signal ?? null, null); assert.equal(stop.error, undefined);
          state = query();
        }
      }
      const sameInvocation = owned(state) && state.InvocationID === report.ownership.invocationId;
      assert(absent(state) || sameInvocation, 'Unit ownership is unverified; no unowned stop is allowed');
      report.cleanup.final = state;
      report.cleanup.processExited = absent(state)
        || sameInvocation && ['inactive', 'failed'].includes(state.ActiveState) && state.MainPID === '0';
      if (!group && ownGroup(report.inner?.cgroup)) group = report.inner.cgroup;
      report.cleanup.cgroupAbsent = group ? !fs.existsSync(`/sys/fs/cgroup${group}`) : null;
      report.cleanup.runtimeEmpty = fs.readdirSync(runtime).length === 0;
      assert(report.cleanup.processExited && report.cleanup.cgroupAbsent && report.cleanup.runtimeEmpty,
        'Launched resource cleanup is incomplete or unverified');
    } catch (error) {
      report.cleanup.uncertain = true; capture(error, 'cleanup');
    }
    try {
      report.outerMemory = parseProcessMemory(fs.readFileSync('/proc/self/status', 'utf8'));
      report.aggregateUpperBoundKiB = report.outerMemory.peakRssKiB + Math.ceil((report.inner?.memoryPeakBytes ?? 0) / 1024);
      assert(report.outerMemory.peakRssKiB <= limits.outerNodeKiB
        && report.aggregateUpperBoundKiB <= limits.aggregateKiB, 'Resource envelope exceeded');
    } catch (error) { capture(error, 'resource-observation'); }
    try { write(directory, 'execution-report.private.json', report); }
    catch (error) {
      if (!primary) throw error;
      try { Object.defineProperty(primary, 'a01RecordingFailure',
        { value: { name: error.name, message: error.message, report } }); } catch {}
      throw primary;
    }
  }
  return report;
}

export function parseArguments(argv) {
  if (argv.length === 4 && argv[0] === '--manifest' && argv[2] === '--prepare')
    return { manifestPath: argv[1], output: argv[3] };
  assert.equal(argv.length, 2);
  assert(['--execute-native', '--inner'].includes(argv[0]));
  assert(argv[1]); return { mode: argv[0], directory: argv[1] };
}
if (process.argv[1] && path.resolve(process.argv[1]) === filename) {
  const options = parseArguments(process.argv.slice(2));
  if (options.mode === '--inner') inner(path.resolve(options.directory));
  else if (options.mode === '--execute-native') {
    const result = executeTypedBoundary({ directory: options.directory, executeNative: true });
    console.log(encode({ status: result.status, fullA01Acceptance: false }));
    process.exitCode = result.status === 'PASS-CONTROLLED-NATIVE-ENTRY' ? 0 : 2;
  } else console.log(encode(prepareTypedBoundary(options)));
}
