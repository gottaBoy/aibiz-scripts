import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  A01_CURRENT_ACCESS_BASE, A01_CURRENT_ACCESS_CLASSES, A01_CURRENT_ACCESS_SOURCES,
  observeOwnedA01CurrentAccess, orderA01ProviderDependencies, validateA01AccessDelta,
  validateA01AccessEmitted, validateA01AccessOrigins, validateA01CurrentAccessSelection,
  verifyOwnedA01CurrentAccessProvider,
} from '../prepare-owned-a01-current-access-provider.mjs';

const workspace = fileURLToPath(new URL('../../', import.meta.url));
const sha = value => value.repeat(64);
const indexFixture = () => {
  const dependencies = Array.from({ length: 496 }, (_, i) =>
    ({ entry: `BOOT-INF/lib/dependency-${i}.jar`, sha256: sha('a'), bytes: 1 }));
  return { dependencies, index: dependencies.map(row => `- "${path.posix.basename(row.entry)}"`).join('\n') + '\n' };
};

test('actual A01 plain-basename classpath parsing retains all 496 entries in declared order', () => {
  const { dependencies, index } = indexFixture();
  assert.deepEqual(orderA01ProviderDependencies(index, [...dependencies].reverse()), dependencies);
  for (const changed of [
    index.replace('dependency-0.jar', 'BOOT-INF/lib/dependency-0.jar'),
    index.replace('dependency-0.jar', '../dependency-0.jar'),
    index.replace('dependency-1.jar', 'dependency-0.jar'),
    index.split('\n').slice(1).join('\n'),
  ]) assert.throws(() => orderA01ProviderDependencies(changed, dependencies));
  assert.throws(() => orderA01ProviderDependencies(index, dependencies.slice(1)));
});

test('only the two complete maintained sources and their one actual Entry companion are allowed', () => {
  assert.equal(A01_CURRENT_ACCESS_SOURCES.length, 2);
  assert.doesNotThrow(() => validateA01AccessEmitted(A01_CURRENT_ACCESS_CLASSES));
  for (const changed of [
    A01_CURRENT_ACCESS_CLASSES.slice(0, 2),
    [...A01_CURRENT_ACCESS_CLASSES, 'net/ibizsys/modeling/core/security/SyntheticSupport.class'],
    [...A01_CURRENT_ACCESS_CLASSES, A01_CURRENT_ACCESS_CLASSES[0]],
  ]) assert.throws(() => validateA01AccessEmitted(changed), /additional emitted/);
});

function deltaFixture() {
  const before = [
    { entry: A01_CURRENT_ACCESS_CLASSES[0], sha256: sha('a'), bytes: 10, method: 8 },
    { entry: A01_CURRENT_ACCESS_CLASSES[1], sha256: sha('b'), bytes: 10, method: 8 },
    { entry: 'application.properties', sha256: sha('c'), bytes: 20, method: 8 },
  ];
  const after = [
    { ...before[0], sha256: sha('d') }, { ...before[1], sha256: sha('e') }, before[2],
    { entry: A01_CURRENT_ACCESS_CLASSES[2], sha256: sha('f'), bytes: 10, method: 8 },
  ];
  const replacements = [
    { entry: before[0].entry, beforeSha256: sha('a'), afterSha256: sha('d'), added: false },
    { entry: before[1].entry, beforeSha256: sha('b'), afterSha256: sha('e'), added: false },
    { entry: after[3].entry, beforeSha256: null, afterSha256: sha('f'), added: true },
  ];
  return { before, after, replacements };
}

test('archive delta accepts exactly the reviewed replacements and Entry addition', () => {
  const { before, after, replacements } = deltaFixture();
  assert.deepEqual(validateA01AccessDelta(before, after, replacements),
    { entries: 4, replaced: 2, added: 1, unrelatedPayloadUnchanged: true });
});

for (const [name, mutate] of [
  ['unrelated configuration', value => { value.after[2] = { ...value.after[2], sha256: sha('d') }; }],
  ['entry removal', value => { value.after.splice(2, 1); }],
  ['unknown added class', value => { value.after[3].entry = 'Unexpected.class'; }],
  ['duplicate ZIP entry', value => { value.after.push(value.after[0]); }],
  ['unchanged requested target', value => { value.after[0].sha256 = value.before[0].sha256; }],
  ['wrong original payload', value => { value.replacements[0].beforeSha256 = sha('e'); }],
  ['compression metadata drift', value => { value.after[0].method = 0; }],
]) {
  test(`archive delta rejects ${name}`, () => {
    const fixture = deltaFixture();
    mutate(fixture);
    assert.throws(() => validateA01AccessDelta(fixture.before, fixture.after, fixture.replacements));
  });
}

const selectionFixture = () => ({
  contract: 'owned-a01-current-access-provider-selection-v1',
  receiptPath: '.artifacts/owned-a01-current-access-provider-unit/report.private.json',
  receiptSha256: sha('a'),
  candidatePath: '.artifacts/owned-a01-current-access-provider-unit/package/provider.jar',
  candidateSha256: sha('b'),
});

test('candidate selection is explicit, byte-bound and private with no boolean match override', () => {
  assert.doesNotThrow(() => validateA01CurrentAccessSelection(selectionFixture(), '/workspace'));
  for (const change of [
    { currentAccess: true }, { receiptSha256: undefined }, { candidateSha256: 'latest' },
    { receiptPath: '/shared/report.json' }, { candidatePath: '/workspace/.artifacts/shared/provider.jar' },
    { candidatePath: '.artifacts/owned-a01-current-access-provider-unit/../../shared/provider.jar' },
  ]) assert.throws(() => validateA01CurrentAccessSelection({ ...selectionFixture(), ...change }, '/workspace'));
});

function originsFixture(runtime) {
  const candidate = '/private/candidate.jar';
  const module = '/private/current-module.jar';
  const compiled = A01_CURRENT_ACCESS_CLASSES.map(entry => ({ entry, afterSha256: sha('a') }));
  return { candidate, module, compiled, observation: {
    contract: 'owned-a01-current-access-class-origins-v1', runtimeObservation: runtime, pid: 321,
    classes: compiled.map(row => ({
      entry: row.entry, sha256: sha('a'), alreadyLoaded: true,
      origin: runtime ? `jar:file:${candidate}!/${A01_CURRENT_ACCESS_BASE.moduleEntry}!/` : `file:${module}`,
      resource: `jar:file:${candidate}!/${A01_CURRENT_ACCESS_BASE.moduleEntry}!/${row.entry}`,
    })),
  } };
}

test('offline class origins prove the candidate module but make no HTTP or runtime claim', () => {
  const f = originsFixture(false);
  assert.equal(validateA01AccessOrigins(f.observation, f.compiled, f.module).runtimeObservation, false);
});

test('the actual Boot archive loader must resolve all target bytes from the selected candidate JAR', () => {
  const f = originsFixture(true);
  f.observation.runtimeObservation = false;
  for (const row of f.observation.classes) {
    row.loader = 'org.springframework.boot.loader.LaunchedURLClassLoader';
    row.alreadyLoaded = false;
  }
  assert.equal(validateA01AccessOrigins(f.observation, f.compiled, f.candidate, { archive: true }).archiveLoaderObservation, true);
  f.observation.classes[0].loader = 'SyntheticClassLoader';
  assert.throws(() => validateA01AccessOrigins(f.observation, f.compiled, f.candidate, { archive: true }));
});

test('runtime origin proof requires the actual candidate archive, exact PID and already loaded manager', () => {
  const f = originsFixture(true);
  assert.equal(validateA01AccessOrigins(f.observation, f.compiled, f.candidate, { runtime: true, pid: 321 }).classes, 3);
  for (const mutate of [
    value => { value.observation.pid = 999; },
    value => { value.observation.classes[0].alreadyLoaded = false; },
    value => { value.observation.classes[1].origin = 'jar:file:/original.jar!/BOOT-INF/lib/ibiz-modeling-core-8.1.0.584.1.jar!/'; },
    value => { value.observation.classes[2].sha256 = sha('b'); },
    value => { value.observation.classes.pop(); },
  ]) {
    const changed = originsFixture(true);
    mutate(changed);
    assert.throws(() => validateA01AccessOrigins(changed.observation, changed.compiled, changed.candidate, { runtime: true, pid: 321 }));
  }
});

test('origin attachment requires explicit owned execution before reading a process or spawning Java', () => {
  for (const executeOwned of [undefined, false, 'true', 1]) {
    assert.throws(() => observeOwnedA01CurrentAccess({ executeOwned }), /explicit owned replay/);
  }
});

test('the observer has no authorization substitutions, redefinition or class initialization', () => {
  const source = fs.readFileSync(path.join(workspace, 'scripts/fixtures/OwnedA01CurrentAccessProbe.java'), 'utf8');
  assert.match(source, /Class\.forName\(TARGETS\[0\], false/);
  assert.match(source, /getAllLoadedClasses/);
  assert.doesNotMatch(source, /redefineClasses|addTransformer|setAuthentication|setCurrent|jdbc:/);
});

if (process.env.A01_CURRENT_ACCESS_RECEIPT || process.env.A01_CURRENT_ACCESS_SHA256) {
  test('explicit private candidate verifies original locks, complete archive deltas and emitted origins', () => {
    const verified = verifyOwnedA01CurrentAccessProvider({
      receiptPath: process.env.A01_CURRENT_ACCESS_RECEIPT,
      receiptSha256: process.env.A01_CURRENT_ACCESS_SHA256,
    });
    assert.equal(verified.receipt.dependencies.length, 496);
    assert.equal(verified.receipt.compiled.length, 3);
    assert.equal(verified.receipt.compiled.filter(row => row.added).length, 1);
    assert.equal(verified.receipt.httpAcceptance, false);
    assert.equal(verified.receipt.eightServiceReplayExecuted, false);
    assert.equal(verified.receipt.cleanup.processExited, true);
    assert.equal(verified.receipt.candidateBootOrigins.runtimeObservation, false);
    assert.ok(verified.receipt.candidateBootOrigins.classes.every(row =>
      row.loader === 'org.springframework.boot.loader.LaunchedURLClassLoader'));
  });
}
