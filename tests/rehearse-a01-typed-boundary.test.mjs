import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module from 'node:module';
import childProcess from 'node:child_process';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { A01_TRANSPORT_SOURCE_PATHS, readA01TransportSources } from '../a01-transport-coverage.mjs';
import { createFixture } from '../prepare-run-owned-native-nonadmin-fixture.mjs';
import { createNativeMatrix } from '../prepare-run-owned-native-nonadmin-matrix.mjs';
import { a01InvalidRootRequest, createA01RootPlan } from '../owned-a01-root-http.mjs';
import { parseProcessMemory } from '../run-a03-background-lifecycle.mjs';
import { contract, createTypedBoundaryPlan, executeTypedBoundary, isolationCommand, limits, nativeClassNames,
  parseArguments, prepareTypedBoundary, privateOutput, productionSources, typedRootValue,
  preserveNativeEvidence, verifyTypedBoundaryResult } from '../rehearse-a01-typed-boundary.mjs';

const workspace = path.resolve(import.meta.dirname, '../..'), sources = readA01TransportSources();
const hash = value => createHash('sha256').update(value).digest('hex');
const saved = { resolver: Module._resolveFilename, globals: Object.getOwnPropertyNames(globalThis),
  read: fs.readFileSync, open: fs.openSync, spawn: childProcess.spawn, spawnSync: childProcess.spawnSync,
  extensions: { ...Module._extensions } };
const childFile = `/proc/self/task/${process.pid}/children`;
assert.equal(fs.readFileSync(childFile, 'utf8').trim(), '');
const fixture = scenario => createFixture({ runId: 'abcdef012345', scenario, modelVersion: 816,
  uaaSchemaMode: 'legacy-views', passwordStorageMode: 'sm3', secret: () => 'a'.repeat(36) }).manifest;
function receipt(plan) {
  return { contract, planSha256: hash(JSON.stringify(plan, null, 2) + '\n'),
    status: 'PASS-CONTROLLED-NATIVE-ENTRY', realActorAuthentication: false,
    fullPhysicalDatabaseReadback: false, typedRootHTTPAcceptance: false, fullA01Acceptance: false,
    threadContextRestored: true, entryOwner: nativeClassNames[0],
    classes: nativeClassNames.map(name => ({ name, origin: '/fixture/classes', sha256: '0'.repeat(64) })),
    cases: plan.cases.map(row => ({
      id: row.canonicalCase.id, actorLabel: row.canonicalCase.principal.personId, caseSha256: row.sha256,
      method: row.method, entryCalls: 1, managerCalls: 1, beforeRoot: row.root, managerRoot: row.root,
      afterRoot: row.root, mappedStatus: 403, errorCode: 2, grantLookups: 0, dataCalls: 0,
      inputBefore: row.body, inputAfter: row.body, contextRestored: true,
    })),
    surrogateControls: plan.surrogateControls.map(row => ({ id: row.id, root: row.root,
      outcome: row.expected, grantLookups: 1, dataCalls: 0, contextRestored: true })),
  };
}
for (const scenario of ['same-center', 'two-center']) {
  test(`${scenario}: native stage extends the canonical transport classifier without changing any HTTP case`, () => {
    const manifest = fixture(scenario), before = structuredClone(manifest);
    const matrix = createNativeMatrix(manifest), plan = createTypedBoundaryPlan(manifest, sources);
    assert.deepEqual(plan.counts, { canonicalLogicalCases: 84, typed: 36, absentControls: 12,
      malformedStringControls: 12, stringSurrogateControls: 24 });
    assert.equal(plan.cases.length, 60); assert.equal(plan.surrogateControls.length, 24);
    for (const row of plan.cases) {
      assert.deepEqual(row.canonicalCase, matrix.invalidRootCases.find(value => value.id === row.canonicalCase.id));
      const { sha256, ...unsigned } = row;
      assert.equal(sha256, hash(JSON.stringify(unsigned)));
    }
    const http = createA01RootPlan(manifest, { includeParentlessAbsent: true });
    assert.equal(http.counts.representable, 48); assert.equal(http.counts.blocked, 36);
    for (const row of plan.cases.filter(row => ['null', 'empty', 'number-zero'].includes(row.canonicalCase.rootKind)))
      assert.equal(a01InvalidRootRequest(manifest, http.invalidRootCases.find(value => value.id === row.canonicalCase.id),
        { includeParentlessAbsent: true }), null);
    assert.deepEqual(manifest, before);
    assert.equal(plan.realActorAuthentication, false); assert.equal(plan.fullA01Acceptance, false);
    assert.equal(plan.fullPhysicalDatabaseReadback, false); assert.equal(plan.typedRootHTTPAcceptance, false);
  });
}
test('wire values retain absent, present-null, empty String and Integer zero separately', () => {
  assert.deepEqual(typedRootValue({}), { present: false, javaType: 'absent' });
  assert.deepEqual(typedRootValue({ PSDEVSLNSYS: null }), { present: true, javaType: 'null', value: null });
  assert.deepEqual(typedRootValue({ PSDEVSLNSYS: '' }), { present: true, javaType: 'java.lang.String', value: '' });
  assert.deepEqual(typedRootValue({ PSDEVSLNSYS: 0 }), { present: true, javaType: 'java.lang.Integer', value: 0 });
  for (const value of ['null', '0', ' ', 'x\n', 'x\0', '\u4e2d\u6587'])
    assert.deepEqual(typedRootValue({ PSDEVSLNSYS: value }),
      { present: true, javaType: 'java.lang.String', value });
  for (const value of [undefined, true, {}, [], 0.1, NaN, Infinity, -0, 2147483648])
    assert.throws(() => typedRootValue({ PSDEVSLNSYS: value }));
  assert.throws(() => typedRootValue({ PSDEVSLNSYS: null, header: 'root' }));
});
test('60 controlled native denials and24 string-tripwire controls validate only their declared boundary', () => {
  const manifest = fixture('two-center'), plan = createTypedBoundaryPlan(manifest, sources);
  assert.deepEqual(verifyTypedBoundaryResult(plan, receipt(plan), { manifest, sources }), {
    controlledNativeEntry: true, typedCases: 36, typedRootHTTPAcceptance: false,
    authenticatedRoleMatrix: false, fullPhysicalDatabaseReadback: false, fullA01Acceptance: false,
  });
  for (const kind of ['null', 'empty', 'number-zero']) {
    const rows = plan.cases.filter(row => row.canonicalCase.rootKind === kind);
    assert.equal(rows.length, 12); assert.equal(new Set(rows.map(row => row.canonicalCase.principal.personId)).size, 6);
    assert.deepEqual([...new Set(rows.map(row => row.method))], ['FetchCurSys', 'Update']);
  }
});
test('native result refuses coerced types lost null keys changed actor or stale source/job binding', () => {
  const manifest = fixture('two-center'), plan = createTypedBoundaryPlan(manifest, sources);
  const names = ['null-to-absent', 'zero-to-string', 'empty-to-null', 'actor', 'case', 'plan', 'owner',
    'class', 'duplicate', 'omitted', 'status', '500', '401', 'error', 'lookup', 'data', 'input',
    'restore', 'http-claim', 'physical-claim', 'role-claim', 'parent-claim'];
  for (const attack of names) {
    const result = structuredClone(receipt(plan));
    const row = result.cases[0];
    if (attack === 'null-to-absent') result.cases.find(value => value.beforeRoot.javaType === 'null')
      .managerRoot = { present: false, javaType: 'absent' };
    if (attack === 'zero-to-string') result.cases.find(value => value.beforeRoot.javaType === 'java.lang.Integer')
      .afterRoot = { present: true, javaType: 'java.lang.String', value: '0' };
    if (attack === 'empty-to-null') result.cases.find(value => value.beforeRoot.value === '').afterRoot.value = null;
    if (attack === 'actor') row.actorLabel = 'administrator';
    if (attack === 'case') row.caseSha256 = '0'.repeat(64);
    if (attack === 'plan') result.planSha256 = '0'.repeat(64);
    if (attack === 'owner') result.entryOwner = 'InjectedController';
    if (attack === 'class') result.classes.pop();
    if (attack === 'duplicate') result.cases[1] = row;
    if (attack === 'omitted') result.cases.pop();
    if (attack === 'status') result.status = 'HTTP200';
    if (attack === '500') row.mappedStatus = 500;
    if (attack === '401') row.mappedStatus = 401;
    if (attack === 'error') row.errorCode = 1;
    if (attack === 'lookup') row.grantLookups = 1;
    if (attack === 'data') row.dataCalls = 1;
    if (attack === 'input') row.inputAfter.pssystemid = 'other-model';
    if (attack === 'restore') row.contextRestored = false;
    if (attack === 'http-claim') result.typedRootHTTPAcceptance = true;
    if (attack === 'physical-claim') result.fullPhysicalDatabaseReadback = true;
    if (attack === 'role-claim') result.realActorAuthentication = true;
    if (attack === 'parent-claim') result.fullA01Acceptance = true;
    assert.throws(() => verifyTypedBoundaryResult(plan, result, { manifest, sources }), undefined, attack);
  }
  const changedPlan = structuredClone(plan); changedPlan.cases.pop();
  assert.throws(() => verifyTypedBoundaryResult(changedPlan, receipt(changedPlan), { manifest, sources }), /canonical/);
  assert.throws(() => verifyTypedBoundaryResult(plan, receipt(plan)), /Fresh canonical/);
  const changedSources = { ...sources, entity: sources.entity + '\n// changed source\n' };
  assert.throws(() => verifyTypedBoundaryResult(plan, receipt(plan), { manifest, sources: changedSources }), /canonical/);
});
test('String null and String zero must reach the tripwire rather than borrow typed denial', () => {
  const manifest = fixture('same-center'), plan = createTypedBoundaryPlan(manifest, sources);
  for (const attack of ['type', 'outcome', 'lookup', 'data', 'restore', 'omitted']) {
    const result = structuredClone(receipt(plan)), row = result.surrogateControls[0];
    if (attack === 'type') row.root = { present: true, javaType: 'null', value: null };
    if (attack === 'outcome') row.outcome = 'authorization-denied';
    if (attack === 'lookup') row.grantLookups = 0;
    if (attack === 'data') row.dataCalls = 1;
    if (attack === 'restore') row.contextRestored = false;
    if (attack === 'omitted') result.surrogateControls.pop();
    assert.throws(() => verifyTypedBoundaryResult(plan, result, { manifest, sources }), undefined, attack);
  }
});
test('preparation is inert with respect to JVM SQL services and native execution; snapshots refuse drift', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'a01-typed-source-'));
  const manifest = fixture('two-center'), output = '.artifacts/all25-authorization-20261204-test';
  const manifestPath = `.artifacts/native-nonadmin-fixtures/${manifest.runId}/manifest.json`;
  const paths = new Set([...productionSources, ...Object.values(A01_TRANSPORT_SOURCE_PATHS),
    'scripts/fixtures/OwnedA01TypedBoundaryProbe.java', 'scripts/rehearse-a01-typed-boundary.mjs',
    'scripts/a01-transport-coverage.mjs', 'scripts/owned-a01-root-http.mjs', 'scripts/run-a03-background-lifecycle.mjs']);
  try {
    for (const name of paths) {
      fs.mkdirSync(path.dirname(path.join(base, name)), { recursive: true });
      fs.copyFileSync(path.join(workspace, name), path.join(base, name));
    }
    fs.mkdirSync(path.dirname(path.join(base, manifestPath)), { recursive: true });
    fs.writeFileSync(path.join(base, manifestPath), JSON.stringify(manifest));
    const prepared = prepareTypedBoundary({ workspace: base, manifestPath, output });
    assert.equal(prepared.status, 'PREPARED-NOT-EXECUTED');
    const input = JSON.parse(fs.readFileSync(path.join(prepared.directory, 'input.private.json')));
    assert(input.sources.length >= productionSources.length);
    assert.equal(fs.statSync(path.join(prepared.directory, 'input.private.json')).mode & 0o777, 0o600);
    assert(!fs.existsSync(path.join(prepared.directory, 'execution-report.private.json')));
    assert.throws(() => prepareTypedBoundary({ workspace: base, manifestPath, output }), /Fresh/);
    let executed = false;
    assert.throws(() => executeTypedBoundary({ directory: prepared.directory,
      execute: () => { executed = true; throw new Error('must not run'); } }), /Explicit/);
    fs.appendFileSync(path.join(base, productionSources[0]), '\n// drift\n');
    assert.throws(() => executeTypedBoundary({ directory: prepared.directory, executeNative: true,
      execute: () => { executed = true; throw new Error('must not run'); } }));
    assert.equal(executed, false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
test('only exact reviewed CLI and private resource shapes can select a native phase', () => {
  assert.deepEqual(parseArguments(['--manifest', 'manifest', '--prepare', 'output']),
    { manifestPath: 'manifest', output: 'output' });
  assert.deepEqual(parseArguments(['--execute-native', 'output']), { mode: '--execute-native', directory: 'output' });
  for (const argv of [[], ['--execute'], ['--force', 'x'], ['--execute-native', 'x', '--force'],
    ['--manifest', 'x', '--execute-native', 'y']]) assert.throws(() => parseArguments(argv));
  for (const value of ['../other', '.artifacts/old-proof', '.artifacts/all25-authorization-20261204-x/child'])
    assert.throws(() => privateOutput('/owned', value));
  const directory = path.join(workspace, '.artifacts/all25-authorization-20261204-test');
  const command = isolationCommand({ workspace, directory, unit: `aibiz-a01-typed-${'a'.repeat(32)}`,
    invocation: 'b'.repeat(32) });
  for (const value of ['--unshare-net', '--unshare-pid', '--ro-bind', '--property=MemorySwapMax=0',
    '--property=KillMode=control-group', '--max-old-space-size=96', '--max-semi-space-size=4'])
    assert(command.args.includes(value), value);
  assert.equal(limits.cgroupBytes / 1024 + limits.outerNodeKiB, limits.aggregateKiB);
  assert(command.args.includes(`--description=aibiz-a01-typed-invocation-${'b'.repeat(32)}`));
  assert.throws(() => isolationCommand({ workspace, directory, unit: 'shared-service', invocation: 'b'.repeat(32) }));
  assert.throws(() => isolationCommand({ workspace, directory, unit: `aibiz-a01-typed-${'a'.repeat(32)}` }));
});
function executionFixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'a01-executor-control-'));
  const directory = path.join(base, '.artifacts/all25-authorization-20261204-control');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const source = 'scripts/tiny.mjs', sourceBytes = Buffer.from('export const value=1;\n');
  for (const file of [path.join(base, source), path.join(directory, 'source', source)]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, sourceBytes);
  }
  const binding = { path: source, bytes: sourceBytes.length, sha256: hash(sourceBytes) };
  const manifest = 'manifest.json', manifestBytes = Buffer.from('{"candidate":true}\n');
  fs.writeFileSync(path.join(base, manifest), manifestBytes);
  const planBytes = Buffer.from('{"controlledPlan":true}\n');
  fs.writeFileSync(path.join(directory, 'plan.private.json'), planBytes);
  const input = { contract, directory, workspace: base, sources: [binding],
    manifest: { path: manifest, bytes: manifestBytes.length, sha256: hash(manifestBytes) },
    plan: { path: 'plan.private.json', bytes: planBytes.length, sha256: hash(planBytes) },
    unit: `aibiz-a01-typed-${'c'.repeat(32)}` };
  const save = () => fs.writeFileSync(path.join(directory, 'input.private.json'), JSON.stringify(input) + '\n');
  save();
  return { base, directory, input, save, close: () => fs.rmSync(base, { recursive: true, force: true }) };
}
function controlledUnit(state = {}) {
  return { status: 0, signal: null, stdout: Object.entries({
    LoadState: 'not-found', ActiveState: 'inactive', MainPID: '0', ControlGroup: '',
    InvocationID: '', Description: '', ...state,
  }).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', stderr: '' };
}
function frozenExecutor(file = path.join(workspace,
  '.artifacts/all25-authorization-20261204-018417d7/typed-boundary-r2/source/scripts/rehearse-a01-typed-boundary.mjs'),
expectedSha256 = 'f3616b4207ef2e1d6f2990a7aa3f9bc5b4de5d39a2bee7335776c6dbf6b041e6', executorLimits = limits) {
  const source = fs.readFileSync(file, 'utf8');
  assert.equal(hash(source), expectedSha256);
  const select = (begin, end) => {
    const a = source.indexOf(begin), b = source.indexOf(end, a);
    assert(a >= 0 && b > a); return source.slice(a, b).replace(/^export /, '');
  };
  const context = vm.createContext({ assert, fs, path, hash, Buffer, randomUUID, process: { execPath: process.execPath },
    encode: value => JSON.stringify(value, null, 2) + '\n',
    contract, limits: executorLimits, workspaceDefault: workspace, parseProcessMemory });
  new vm.Script([
    select('function read(', '\nexport function preserveNativeEvidence('),
    select('export function isolationCommand(', '\nfunction stableInputs('),
    select('function stableInputs(', '\nfunction childEnvironment('),
    select('export function executeTypedBoundary(', '\nexport function parseArguments('),
  ].join('\n')).runInContext(context);
  return context.executeTypedBoundary;
}
const executorControls = [];
test('executor rejects invalid prepared identity and unit with zero callbacks and zero runtime outputs', () => {
  for (const mutation of ['unit', 'shape', 'directory', 'contract', 'workspace', 'symlink', 'plan-path']) {
    const f = executionFixture(), calls = [];
    try {
      let directory = f.directory;
      if (mutation === 'unit') f.input.unit = 'unowned-review-service';
      if (mutation === 'directory') f.input.directory = f.base;
      if (mutation === 'contract') f.input.contract = 'wrong-contract';
      if (mutation === 'workspace') f.input.workspace += '/.';
      if (mutation === 'plan-path') f.input.plan.path = '../plan.private.json';
      if (mutation === 'shape') {
        directory = path.join(f.base, '.artifacts/unreviewed');
        fs.renameSync(f.directory, directory); f.input.directory = directory;
      }
      if (mutation === 'symlink') {
        directory = path.join(f.base, 'alias');
        fs.symlinkSync(f.directory, directory);
      }
      fs.writeFileSync(path.join(mutation === 'shape' ? directory : f.directory, 'input.private.json'),
        JSON.stringify(f.input) + '\n');
      assert.throws(() => executeTypedBoundary({ directory, executeNative: true, execute(executable, args) {
        calls.push({ executable, args });
        return controlledUnit({ LoadState: 'loaded', ActiveState: 'active', MainPID: '7' });
      } }), undefined, mutation);
      assert.equal(calls.length, 0, mutation);
      const physical = mutation === 'shape' ? directory : f.directory;
      assert(!fs.existsSync(path.join(physical, 'runtime')));
      assert(!fs.existsSync(path.join(physical, 'execution-report.private.json')));
      executorControls.push({ mutation, rejected: true, callbackCount: calls.length });
    } finally { f.close(); }
  }
});
test('frozen old executor fails no-stop control while corrected invalid-unit rejection makes zero callbacks', () => {
  const run = (executor, name) => {
    const f = executionFixture(), calls = [];
    try {
      f.input.unit = 'unowned-review-service'; f.save();
      let queries = 0, report, error;
      try { report = executor({ directory: f.directory, executeNative: true, execute(executable, args) {
        calls.push({ executable, args });
        assert.equal(executable, '/usr/bin/systemctl', 'No native launch permitted');
        if (args.includes('stop')) return { status: 0, signal: null };
        return ++queries === 1 ? controlledUnit({ LoadState: 'loaded', ActiveState: 'active', MainPID: '7',
          ControlGroup: '/controlled/unowned-review-service.service' }) : controlledUnit();
      } }); } catch (caught) { error = caught; }
      return { name, calls, report, error };
    } finally { f.close(); }
  };
  const old = run(frozenExecutor(), 'frozen-native-runner'), current = run(executeTypedBoundary, 'corrected-runner');
  assert.equal(old.calls.filter(row => row.args.includes('stop')).length, 1);
  assert.throws(() => assert.equal(old.calls.length, 0), /Expected values/);
  assert.equal(current.calls.length, 0); assert(current.error);
  executorControls.push({ control: 'old-fails-new-passes-invalid-unit', oldCalls: old.calls,
    oldOwnedStop: old.report.ownedStop, newCallbacks: current.calls.length, newRejected: Boolean(current.error) });
});
test('pre-existing or unreadable units cause no launch, no runtime creation and no owned cleanup', () => {
  for (const state of [
    { LoadState: 'loaded', ActiveState: 'active', MainPID: '7' },
    { LoadState: 'loaded', ActiveState: 'inactive', MainPID: '0' },
    { LoadState: 'not-found', ActiveState: 'inactive', MainPID: '9' },
    { LoadState: 'not-found', ActiveState: 'inactive', ControlGroup: '/other' },
    null,
  ]) {
    const f = executionFixture(), calls = [];
    try {
      const report = executeTypedBoundary({ directory: f.directory, executeNative: true, execute(executable, args) {
        calls.push({ executable, args });
        assert.equal(executable, '/usr/bin/systemctl'); assert(args.includes('show'));
        if (state === null) throw new Error('original preflight inspection failure');
        return controlledUnit(state);
      } });
      assert.equal(calls.length, 1); assert.equal(report.launchAttempted, false);
      assert.equal(report.cleanup.scope, 'not-launched'); assert.equal(report.cleanup.stopIssued, false);
      assert.equal(report.cleanup.processExited, null); assert.equal(report.cleanup.runtimeCreated, false);
      assert(!fs.existsSync(path.join(f.directory, 'runtime')));
      assert.equal(report.failure.stage, 'before-launch');
      if (state === null) assert.equal(report.failure.message, 'original preflight inspection failure');
      executorControls.push({ control: 'pre-existing-or-unreadable', state, calls, cleanup: report.cleanup });
    } finally { f.close(); }
  }
});
test('frozen old executor fails pre-existing-unit ownership control while corrected executor does not launch or stop it', () => {
  const outcomes = [];
  for (const [name, executor] of [['old', frozenExecutor()], ['new', executeTypedBoundary]]) {
    const f = executionFixture(), calls = [];
    let stopped = false;
    try {
      const report = executor({ directory: f.directory, executeNative: true, execute(executable, args) {
        calls.push({ executable, args });
        if (executable === '/usr/bin/systemd-run') return { status: 1, signal: null, stdout: '', stderr: 'unit already exists' };
        if (args.includes('stop')) { stopped = true; return { status: 0, signal: null }; }
        return stopped ? controlledUnit() : controlledUnit({ LoadState: 'loaded', ActiveState: 'active',
          MainPID: '7', ControlGroup: `/user.slice/controlled/${f.input.unit}.service` });
      } });
      outcomes.push({ name, launches: calls.filter(row => row.executable === '/usr/bin/systemd-run').length,
        stops: calls.filter(row => row.args.includes('stop')).length, calls, failure: report.failure });
    } finally { f.close(); }
  }
  assert.equal(outcomes[0].launches, 1); assert.equal(outcomes[0].stops, 1);
  assert.throws(() => assert.equal(outcomes[0].stops, 0));
  assert.equal(outcomes[1].launches, 0); assert.equal(outcomes[1].stops, 0);
  executorControls.push({ control: 'old-fails-new-passes-occupied-unit', outcomes });
});
test('runtime creation failure after absence inspection preserves original rejection without cleanup callbacks', () => {
  const f = executionFixture(), calls = [];
  try {
    const report = executeTypedBoundary({ directory: f.directory, executeNative: true, execute(executable, args) {
      calls.push({ executable, args });
      assert(args.includes('show'));
      fs.mkdirSync(path.join(f.directory, 'runtime'));
      fs.writeFileSync(path.join(f.directory, 'runtime', 'foreign-marker'), 'retain');
      return controlledUnit();
    } });
    assert.equal(calls.length, 1); assert.equal(report.launchAttempted, false);
    assert.equal(report.failure.code, 'EEXIST'); assert.equal(report.failure.stage, 'before-launch');
    assert.equal(report.cleanup.runtimeCreated, false); assert.equal(report.cleanup.stopIssued, false);
    assert.equal(fs.readFileSync(path.join(f.directory, 'runtime', 'foreign-marker'), 'utf8'), 'retain');
    executorControls.push({ control: 'runtime-creation-rejected', calls, failure: report.failure, cleanup: report.cleanup });
  } finally { f.close(); }
});
test('launch rejection or foreign invocation never permits stop even after exact-name absence preflight', () => {
  for (const failure of ['rejected', 'throws', 'query-throws', 'foreign-description', 'replacement-invocation',
    'wrong-group', 'missing-invocation', 'duplicate-properties']) {
    const f = executionFixture(), calls = [];
    let description, queries = 0;
    try {
      const report = executeTypedBoundary({ directory: f.directory, executeNative: true, execute(executable, args) {
        calls.push({ executable, args });
        if (executable === '/usr/bin/systemd-run') {
          description = args.find(row => row.startsWith('--description=')).slice('--description='.length);
          if (failure === 'throws') throw new Error('original launch exception');
          return { status: 1, signal: null, stdout: '', stderr: 'original launch rejection' };
        }
        assert(args.includes('show'), 'An ambiguous invocation must never be stopped');
        if (++queries === 1) return controlledUnit();
        if (failure === 'query-throws') throw new Error('secondary cleanup inspection failure');
        const observed = controlledUnit({ LoadState: 'loaded', ActiveState: 'active', MainPID: '7',
          ControlGroup: failure === 'wrong-group' ? '/user.slice/foreign.service' : `/user.slice/controlled/${f.input.unit}.service`,
          InvocationID: failure === 'missing-invocation' ? '' : queries > 2 ? 'f'.repeat(32) : 'e'.repeat(32),
          Description: ['replacement-invocation', 'wrong-group', 'missing-invocation'].includes(failure)
            ? description : 'another invocation' });
        if (failure === 'duplicate-properties') observed.stdout += 'InvocationID=another\n';
        return observed;
      } });
      assert.equal(calls.filter(row => row.args.includes('stop')).length, 0);
      assert.equal(report.status, 'FAILED'); assert(report.failure);
      if (failure === 'throws') assert.equal(report.failure.message, 'original launch exception');
      assert.equal(report.failure.stage, 'launch-or-result');
      assert.equal(report.cleanup.uncertain, true);
      if (failure === 'query-throws') assert.equal(report.secondaryFailures.at(-1).message, 'secondary cleanup inspection failure');
      executorControls.push({ control: failure, calls, failure: report.failure, cleanup: report.cleanup,
        secondaryFailures: report.secondaryFailures });
    } finally { f.close(); }
  }
});
test('owned stop exception remains secondary to the exact original launch failure', () => {
  const f = executionFixture(), calls = [];
  let description, queries = 0;
  try {
    const report = executeTypedBoundary({ directory: f.directory, executeNative: true, execute(executable, args) {
      calls.push({ executable, args });
      if (executable === '/usr/bin/systemd-run') {
        description = args.find(row => row.startsWith('--description=')).slice('--description='.length);
        throw Object.assign(new Error('original launch boundary error'), { code: 'ORIGINAL_LAUNCH' });
      }
      if (args.includes('stop')) throw new Error('secondary owned-stop error');
      if (++queries === 1) return controlledUnit();
      return controlledUnit({ LoadState: 'loaded', ActiveState: 'active', MainPID: '71',
        ControlGroup: `/user.slice/controlled/${f.input.unit}.service`,
        InvocationID: 'a'.repeat(32), Description: description });
    } });
    assert.equal(report.failure.message, 'original launch boundary error');
    assert.equal(report.failure.code, 'ORIGINAL_LAUNCH');
    assert.equal(report.secondaryFailures.find(row => row.stage === 'cleanup').message, 'secondary owned-stop error');
    assert.equal(report.cleanup.stopAttempted, true); assert.equal(report.cleanup.stopIssued, false);
    assert.equal(report.cleanup.uncertain, true);
    executorControls.push({ control: 'owned-stop-secondary-error', calls, failure: report.failure,
      secondaryFailures: report.secondaryFailures, cleanup: report.cleanup });
  } finally { f.close(); }
});
test('cleanup and report-write errors cannot replace a frozen original launch exception or earlier evidence', () => {
  const f = executionFixture(), calls = [];
  const original = Object.freeze(Object.assign(new Error('frozen original launch failure'), { code: 'ORIGINAL_FROZEN' }));
  let queries = 0;
  try {
    assert.throws(() => executeTypedBoundary({ directory: f.directory, executeNative: true, execute(executable, args) {
      calls.push({ executable, args });
      if (executable === '/usr/bin/systemd-run') {
        fs.writeFileSync(path.join(f.directory, 'execution-report.private.json'), 'preserve earlier evidence');
        throw original;
      }
      if (++queries === 1) return controlledUnit();
      throw new Error('secondary cleanup query failure');
    } }), error => error === original);
    assert.equal(fs.readFileSync(path.join(f.directory, 'execution-report.private.json'), 'utf8'), 'preserve earlier evidence');
    assert(!calls.some(row => row.args.includes('stop')));
    executorControls.push({ control: 'frozen-primary-and-existing-evidence', calls,
      exactOriginalPreserved: true, existingEvidenceUnchanged: true });
  } finally { f.close(); }
});
test('valid completed launch observes collected unit without issuing a stop', () => {
  const f = executionFixture(), calls = [];
  try {
    const report = executeTypedBoundary({ directory: f.directory, executeNative: true, execute(executable, args) {
      calls.push({ executable, args });
      if (executable === '/usr/bin/systemd-run') {
        fs.writeFileSync(path.join(f.directory, 'inner-result.private.json'), JSON.stringify({
          status: 'PASS-CONTROLLED-NATIVE-ENTRY', cgroup: `/user.slice/controlled/${f.input.unit}.service`,
          memoryPeakBytes: 0,
        }));
        return { status: 0, signal: null, stdout: '', stderr: '' };
      }
      assert(args.includes('show')); return controlledUnit();
    } });
    assert.equal(report.status, 'PASS-CONTROLLED-NATIVE-ENTRY');
    assert.equal(report.cleanup.stopAttempted, false);
    assert.equal(report.cleanup.processExited, true); assert.equal(report.cleanup.cgroupAbsent, true);
    assert.equal(report.ownership.established, false, 'Absence is observed without claiming a sampled invocation');
    executorControls.push({ control: 'valid-collected-completion', calls, cleanup: report.cleanup,
      controlledInnerDependencyOnly: true });
  } finally { f.close(); }
});
test('matching fresh description and stable systemd invocation permit exact owned failure cleanup', () => {
  const f = executionFixture(), calls = [];
  let description, queries = 0, stopped = false;
  try {
    const report = executeTypedBoundary({ directory: f.directory, executeNative: true, execute(executable, args) {
      calls.push({ executable, args });
      if (executable === '/usr/bin/systemd-run') {
        description = args.find(row => row.startsWith('--description=')).slice('--description='.length);
        return { status: 1, signal: null, stdout: '', stderr: 'controlled probe failure' };
      }
      if (args.includes('stop')) {
        assert.deepEqual(args, ['--user', 'stop', f.input.unit]);
        stopped = true; return { status: 0, signal: null };
      }
      if (++queries === 1 || stopped) return controlledUnit();
      return controlledUnit({ LoadState: 'loaded', ActiveState: 'active', MainPID: '71',
        ControlGroup: `/user.slice/controlled/${f.input.unit}.service`,
        InvocationID: 'a'.repeat(32), Description: description });
    } });
    assert.equal(report.status, 'FAILED'); assert.equal(report.failure.stage, 'launch-or-result');
    assert(report.ownership.established); assert.equal(report.ownership.invocationId, 'a'.repeat(32));
    assert.equal(report.cleanup.stopIssued, true); assert.equal(report.cleanup.stop.status, 0);
    assert.equal(report.cleanup.processExited, true); assert.equal(report.cleanup.cgroupAbsent, true);
    assert.equal(report.cleanup.runtimeEmpty, true);
    assert(!report.secondaryFailures?.some(row => row.stage === 'cleanup'));
    assert.equal(calls.filter(row => row.args.includes('stop')).length, 1);
    assert.equal(calls.filter(row => row.args.includes('show')).length, 4);
    executorControls.push({ control: 'valid-owned-launch-failure', calls, failure: report.failure,
      ownership: report.ownership, cleanup: report.cleanup });
  } finally { f.close(); }
});
const returnedFailure = () => ({ status: 23, signal: null,
  stdout: 'ORIGINAL-FAILED-LAUNCH-STDOUT\n', stderr: 'ORIGINAL-FAILED-LAUNCH-STDERR\n' });
function returnedLaunchControl(executor, { label, collisions = [], alternateCollisions = [],
  execution = returnedFailure(), reportCollision = false, completedInner = false, inspect }) {
  const f = executionFixture(), calls = [], previous = {};
  let description, queries = 0, stopped = false, report, caught;
  try {
    try {
      report = executor({ directory: f.directory, executeNative: true, execute(executable, args) {
        calls.push({ executable, args });
        if (executable === '/usr/bin/systemd-run') {
          description = args.find(row => row.startsWith('--description=')).slice('--description='.length);
          for (const [prefix, streams] of [['execution', collisions], ['execution.returned', alternateCollisions]])
            for (const stream of streams) {
              const name = `${prefix}.${stream}.private.log`, bytes = `KEEP-EARLIER-${name}\n`;
              fs.writeFileSync(path.join(f.directory, name), bytes, { flag: 'wx' }); previous[name] = bytes;
            }
          if (reportCollision) {
            previous['execution-report.private.json'] = 'KEEP-EARLIER-REPORT\n';
            fs.writeFileSync(path.join(f.directory, 'execution-report.private.json'),
              previous['execution-report.private.json'], { flag: 'wx' });
          }
          if (completedInner) fs.writeFileSync(path.join(f.directory, 'inner-result.private.json'), JSON.stringify({
            status: 'PASS-CONTROLLED-NATIVE-ENTRY', cgroup: `/user.slice/controlled/${f.input.unit}.service`,
            memoryPeakBytes: 0,
          }));
          return execution;
        }
        assert.equal(executable, '/usr/bin/systemctl', 'Only in-process system command callbacks are permitted');
        if (args.includes('stop')) {
          assert.deepEqual([...args], ['--user', 'stop', f.input.unit]);
          stopped = true; return { status: 0, signal: null };
        }
        assert(args.includes('show'));
        if (++queries === 1 || stopped) return controlledUnit();
        return controlledUnit({ LoadState: 'loaded', ActiveState: 'active', MainPID: '71',
          ControlGroup: `/user.slice/controlled/${f.input.unit}.service`,
          InvocationID: 'a'.repeat(32), Description: description });
      } });
    } catch (error) { caught = error; }
    const files = Object.fromEntries(fs.readdirSync(f.directory).filter(name => name.startsWith('execution.'))
      .map(name => [name, fs.readFileSync(path.join(f.directory, name), 'utf8')]));
    for (const [name, bytes] of Object.entries(previous))
      assert.equal(fs.readFileSync(path.join(f.directory, name), 'utf8'), bytes, 'Prior evidence must remain immutable');
    const result = { report, caught, execution, files, calls, directory: f.directory, previous };
    inspect(result);
    assert.equal(calls.filter(row => row.executable === '/usr/bin/systemd-run').length, 1);
    assert.equal(calls.filter(row => row.args.includes('stop')).length, 1);
    assert.equal(calls.filter(row => row.args.includes('show')).length, 4);
    if (report) {
      assert.equal(report.cleanup.stopIssued, true); assert.equal(report.cleanup.processExited, true);
      assert.equal(report.cleanup.cgroupAbsent, true); assert.equal(report.cleanup.runtimeEmpty, true);
    }
    if (process.env.A01_RECORDING_FIXTURES)
      fs.cpSync(f.directory, path.join(process.env.A01_RECORDING_FIXTURES, label),
        { recursive: true, errorOnExist: true, force: false });
    executorControls.push({ control: label, report, calls, previousEvidenceUnchanged: true,
      caught: caught && { name: caught.name, message: caught.message, code: caught.code },
      files: Object.entries(files).map(([name, bytes]) => ({ path: name, bytes: Buffer.byteLength(bytes), sha256: hash(bytes) })) });
  } finally { f.close(); }
}
function requireReturnedEvidence({ report, execution, directory }) {
  assert.equal(report.status, 'FAILED'); assert.equal(report.failure.stage, 'launch-or-result');
  assert.equal(report.commands.length, 1);
  const row = report.commands[0];
  assert.equal(row.executable, '/usr/bin/systemd-run');
  assert(row.args.some(arg => arg.startsWith('--description=aibiz-a01-typed-invocation-')));
  assert.equal(row.status, execution.status); assert.equal(row.signal, execution.signal);
  for (const stream of ['stdout', 'stderr']) {
    const original = Buffer.isBuffer(execution[stream]) ? execution[stream] : Buffer.from(execution[stream]);
    const ref = row[stream];
    assert.equal(ref.bytes, original.length); assert.equal(ref.sha256, hash(original));
    const retained = ref.path ? fs.readFileSync(path.join(directory, ref.path))
      : Buffer.from(ref.fallback.data, ref.fallback.encoding);
    assert.deepEqual(retained, original);
    if (ref.fallback) {
      assert.equal(ref.fallback.complete, true); assert.equal(ref.fallback.bytes, original.length);
      assert.equal(ref.fallback.sha256, hash(original)); assert.equal(ref.fallback.persistence, 'execution-report-only');
    }
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, 'execution-report.private.json'))),
    JSON.parse(JSON.stringify(report)));
}
for (const [label, collisions] of [['none', []], ['stdout', ['stdout']],
  ['stderr', ['stderr']], ['both', ['stdout', 'stderr']]]) {
  test(`returned status23 survives ${label} stream collisions with independent evidence and owned cleanup`, () => {
    returnedLaunchControl(executeTypedBoundary, { label: `returned-${label}`, collisions, inspect(result) {
      requireReturnedEvidence(result);
      assert.equal(result.report.failure.code, 'A01_LAUNCH_FAILED');
      assert.equal(result.report.commands[0].error, null);
      assert.deepEqual((result.report.evidenceWriteFailures ?? []).map(row => row.stream), collisions);
      for (const failure of result.report.evidenceWriteFailures ?? []) assert.equal(failure.code, 'EEXIST');
      for (const stream of ['stdout', 'stderr'])
        assert.equal(result.report.commands[0][stream].path,
          `execution.${collisions.includes(stream) ? 'returned.' : ''}${stream}.private.log`);
    } });
  });
}
test('frozen01d3 retains the normal result but independently fails all three collision retention controls',
  { skip: !process.env.A01_RECORDING_BASELINE && 'Set A01_RECORDING_BASELINE to the private frozen01d3 source' }, () => {
    const old = frozenExecutor(process.env.A01_RECORDING_BASELINE,
      '01d3e8ee8e00311f976bc80e5712105b341368eedcebf1ce682d88eca9b9cd11');
    const outcomes = [];
    for (const [label, collisions] of [['none', []], ['stdout', ['stdout']],
      ['stderr', ['stderr']], ['both', ['stdout', 'stderr']]]) {
      returnedLaunchControl(old, { label: `frozen01d3-${label}`, collisions, inspect(result) {
        if (collisions.length === 0) { requireReturnedEvidence(result); outcomes.push({ label, retained: true }); }
        else {
          assert.throws(() => requireReturnedEvidence(result));
          assert.equal(result.report.commands.length, 0); assert.equal(result.report.failure.code, 'EEXIST');
          if (collisions.includes('stdout') && !collisions.includes('stderr'))
            assert.equal(result.files['execution.stderr.private.log'], undefined);
          outcomes.push({ label, retained: false, primary: result.report.failure.code, commands: 0 });
        }
      } });
    }
    assert.equal(outcomes.length, 4);
    executorControls.push({ control: 'frozen01d3-all-collision-comparisons', outcomes });
  });
for (const [label, metadata] of [
  ['signal', { status: null, signal: 'SIGTERM' }],
  ['zero-with-signal', { status: 0, signal: 'SIGTERM' }],
  ['returned-error', { status: null, signal: null, error: Object.assign(new Error('original returned timeout'),
    { code: 'ETIMEDOUT', errno: -110, syscall: 'spawnSync /usr/bin/systemd-run',
      path: '/usr/bin/systemd-run', spawnargs: ['--user'] }) }],
  ['zero-with-error', { status: 0, signal: null, error: Object.assign(new Error('returned I/O error'), { code: 'EIO' }) }],
]) {
  test(`${label} outcome metadata stays primary through both stream collisions`, () => {
    const execution = { ...returnedFailure(), ...metadata };
    returnedLaunchControl(executeTypedBoundary, { label, execution, collisions: ['stdout', 'stderr'], inspect(result) {
      requireReturnedEvidence(result);
      const row = result.report.commands[0];
      if (execution.error) {
        for (const key of ['name', 'message', 'stack', 'code', 'errno', 'syscall', 'path', 'spawnargs'])
          assert.deepEqual(row.error[key], execution.error[key]);
        assert.equal(result.report.failure.message, execution.error.message);
        assert.equal(result.report.failure.code, execution.error.code);
      } else {
        assert.equal(row.error, null); assert.equal(result.report.failure.code, 'A01_LAUNCH_FAILED');
        assert.match(result.report.failure.message, /SIGTERM/);
      }
      assert.equal(result.report.evidenceWriteFailures.length, 2);
    } });
  });
}
test('both alternate collisions retain exact bounded private report fallbacks and four separate write failures', () => {
  returnedLaunchControl(executeTypedBoundary, { label: 'report-fallback', collisions: ['stdout', 'stderr'],
    alternateCollisions: ['stdout', 'stderr'], inspect(result) {
      requireReturnedEvidence(result);
      assert.equal(result.report.evidenceWriteFailures.length, 4);
      assert.equal(result.report.failure.code, 'A01_LAUNCH_FAILED');
      for (const stream of ['stdout', 'stderr']) assert.equal(result.report.commands[0][stream].path, undefined);
    } });
});
test('successful returned status cannot hide a stream write failure behind a passing inner result', () => {
  returnedLaunchControl(executeTypedBoundary, { label: 'zero-with-recording-error', collisions: ['stdout'],
    execution: { ...returnedFailure(), status: 0 }, completedInner: true, inspect({ report }) {
      assert.equal(report.status, 'FAILED'); assert.equal(report.failure.code, 'EEXIST');
      assert.equal(report.failure.stage, 'stdout-evidence');
      assert.equal(report.inner.status, 'PASS-CONTROLLED-NATIVE-ENTRY');
      assert.equal(report.commands[0].status, 0);
    } });
});
test('report persistence failure exposes an in-memory returned outcome without replacing the original Error', () => {
  const original = Object.assign(new Error('original returned launch Error'), { code: 'ORIGINAL_RETURNED' });
  returnedLaunchControl(executeTypedBoundary, { label: 'unpersisted-fallback', collisions: ['stdout', 'stderr'],
    alternateCollisions: ['stdout', 'stderr'], reportCollision: true,
    execution: { ...returnedFailure(), error: original }, inspect(result) {
      assert.equal(result.caught, original); assert.equal(result.report, undefined);
      assert.equal(original.a01RecordingFailure.name, 'Error');
      assert.match(original.a01RecordingFailure.message, /EEXIST/);
      const memory = original.a01RecordingFailure.report;
      assert.equal(memory.failure.code, 'ORIGINAL_RETURNED');
      assert.equal(memory.commands[0].status, 23); assert.equal(memory.evidenceWriteFailures.length, 4);
      for (const stream of ['stdout', 'stderr'])
        assert.equal(Buffer.from(memory.commands[0][stream].fallback.data, 'base64').toString(), result.execution[stream]);
      assert.equal(memory.cleanup.stopIssued, true);
      executorControls.push({ control: 'unpersisted-report-memory-only', memory,
        persistenceFailed: true, originalErrorIdentityPreserved: true });
    } });
});
test('frozen returned Error survives report collision even when no recording annotation can be attached', () => {
  const original = Object.freeze(Object.assign(new Error('frozen returned launch Error'), { code: 'FROZEN_RETURNED' }));
  returnedLaunchControl(executeTypedBoundary, { label: 'frozen-unpersisted-fallback', collisions: ['stdout', 'stderr'],
    alternateCollisions: ['stdout', 'stderr'], reportCollision: true,
    execution: { ...returnedFailure(), error: original }, inspect(result) {
      assert.equal(result.caught, original); assert.equal(result.report, undefined);
      assert.equal(original.a01RecordingFailure, undefined);
      assert.equal(fs.readFileSync(path.join(result.directory, 'execution-report.private.json'), 'utf8'),
        'KEEP-EARLIER-REPORT\n');
    } });
});
test('in-report fallback shares a finite encoded budget and explicitly reports any unretained tail', () => {
  const file = path.join(workspace, 'scripts/rehearse-a01-typed-boundary.mjs');
  const smallLimits = { ...limits, outputBytes: 64 };
  const executor = frozenExecutor(file, hash(fs.readFileSync(file)), smallLimits);
  const execution = { ...returnedFailure(), stdout: Buffer.alloc(smallLimits.outputBytes, 65),
    stderr: Buffer.from('unretained-stderr') };
  returnedLaunchControl(executor, { label: 'bounded-fallback', execution,
    collisions: ['stdout', 'stderr'], alternateCollisions: ['stdout', 'stderr'], inspect({ report, execution }) {
      const [stdout, stderr] = [report.commands[0].stdout, report.commands[0].stderr];
      assert(stdout.fallback.data.length + stderr.fallback.data.length <= smallLimits.outputBytes);
      for (const [ref, bytes] of [[stdout, execution.stdout], [stderr, execution.stderr]]) {
        assert.equal(ref.sha256, hash(bytes)); assert.equal(ref.bytes, bytes.length);
        assert.equal(ref.fallback.complete, false);
        const prefix = Buffer.from(ref.fallback.data, 'base64');
        assert.deepEqual(prefix, bytes.subarray(0, ref.fallback.bytes));
        assert.equal(ref.fallback.sha256, hash(prefix));
      }
      assert.equal(report.status, 'FAILED');
    } });
});
test('native failure and malformed partial bytes survive runtime cleanup without overwriting earlier evidence', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'a01-typed-failure-'));
  const runtime = path.join(directory, 'runtime');
  fs.mkdirSync(runtime);
  const file = path.join(runtime, 'native-result.private.json');
  try {
    assert.equal(preserveNativeEvidence(directory, runtime), null);
    const failure = '{"status":"FAILED","failure":{"message":"original native failure"}}\n';
    fs.writeFileSync(file, failure);
    const pinned = preserveNativeEvidence(directory, runtime);
    assert.equal(pinned.sha256, hash(failure));
    assert.deepEqual(preserveNativeEvidence(directory, runtime), pinned);
    fs.writeFileSync(file, '{"partial":');
    assert.throws(() => preserveNativeEvidence(directory, runtime), /cannot be replaced/);
    assert.equal(fs.readFileSync(path.join(directory, 'native-result.private.json'), 'utf8'), failure);
    const other = path.join(directory, 'partial');
    fs.mkdirSync(other);
    const partial = preserveNativeEvidence(other, runtime);
    assert.equal(partial.sha256, hash('{"partial":'));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
test('Java fixture inherits native invocation and argument parsing, with tripwires and preserved failure evidence', () => {
  const text = fs.readFileSync(path.join(workspace, 'scripts/fixtures/OwnedA01TypedBoundaryProbe.java'), 'utf8');
  assert.match(text, /runtime\.invokeMethod\(null, null, null,/);
  assert.match(text, /getDeclaringClass\(\) == DEServiceAPIRuntime\.class/);
  assert.doesNotMatch(text, /Override public Object invokeMethod|Override protected Object\[\] getActionArgs|Override protected Object\[\] getDataSetArgs/);
  assert.match(text, /return super\.testDataAccessAction/);
  assert.match(text, /mapped\.getStatusCodeValue\(\) == 403/);
  assert.match(text, /before\.equals\(body\.any\(\)\)/);
  assert.match(text, /UserContext\.setCurrent\(previous\)/);
  assert.match(text, /StandardOpenOption\.CREATE_NEW/);
  assert.match(text, /"realActorAuthentication", false/);
  assert.doesNotMatch(text, /setSuperuser|setAuthorities|setRoles|ServerSocket|HttpServer|DriverManager|executeQuery/);
});
after(() => {
  assert.equal(Module._resolveFilename, saved.resolver);
  assert.deepEqual(Object.getOwnPropertyNames(globalThis), saved.globals);
  assert.equal(fs.readFileSync, saved.read); assert.equal(fs.openSync, saved.open);
  assert.equal(childProcess.spawn, saved.spawn); assert.equal(childProcess.spawnSync, saved.spawnSync);
  for (const [key, value] of Object.entries(saved.extensions)) assert.equal(Module._extensions[key], value);
  assert.equal(fs.readFileSync(childFile, 'utf8').trim(), '');
  const stat = fs.readFileSync('/proc/self/stat', 'utf8'), status = fs.readFileSync('/proc/self/status', 'utf8');
  const image = { pid: process.pid, startTicks: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19],
    exe: fs.readlinkSync('/proc/self/exe'), execArgv: process.execArgv,
    rssKiB: Number(status.match(/^VmRSS:\s+(\d+)/m)[1]), hwmKiB: Number(status.match(/^VmHWM:\s+(\d+)/m)[1]) };
  assert(image.hwmKiB <= 448 * 1024);
  const result = { observedAtUtc: new Date().toISOString(), image, initialChildren: '', finalChildren: '',
    fsModuleResolverChildGlobalsRestored: true, executorControls,
    actualSystemCommandCallbacks: 0, nativeExecuted: false, genuineHttpAcceptance: false };
  if (process.env.A01_LIGHT_EVIDENCE)
    fs.writeFileSync(process.env.A01_LIGHT_EVIDENCE, encodeEvidence(result), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ a01Light: result }));
});
function encodeEvidence(value) { return JSON.stringify(value) + '\n'; }
