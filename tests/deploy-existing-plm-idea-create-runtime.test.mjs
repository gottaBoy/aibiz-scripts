import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  assertIdeaRuntimeCandidateIdentity, ideaRuntimePhysicalPending, loadApprovedIdeaRuntimeRelease,
  mutateIdeaRuntimeDeployment, prepareIdeaRuntimeDeployment, translateIdeaRuntimePath,
} from '../deploy-existing-plm-idea-create-runtime.mjs';
import { ideaRuntimeAssetPaths } from '../prepare-plm-idea-create-runtime-release.mjs';
import { compactDocumentationFile, documentationPending } from '../deploy-existing-api-documentation-release.mjs';
import { notificationHostMutationProgram } from '../deploy-existing-plm-notification-style.mjs';

const epoch = '12345678-1234-4234-8234-123456789abc';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const key = (scope, relative) => `${scope}:${relative}`;

function fixture() {
  let inode = 100;
  const calls = [], events = [], state = new Map(), originals = new Map(), hooks = {};
  const parents = Object.fromEntries(['host', 'container'].map(scope => [scope,
    { uid: scope === 'host' ? '1000' : '101', gid: scope === 'host' ? '1000' : '101',
      mode: '755', dev: '1', ino: scope === 'host' ? '10' : '11' }]));
  const metadata = (scope, bytes, desired = {}) => ({ exists: true, bytes: Buffer.from(bytes),
    ...parents[scope], mode: scope === 'host' ? '664' : '644', ino: String(++inode), ...desired });
  const payload = new Map(ideaRuntimeAssetPaths.map((relative, i) => [relative, Buffer.from(`reviewed-${i}`)]));
  const targets = { host: {}, container: {} };
  for (const scope of ['host', 'container']) {
    for (const [relative] of payload) {
      const absent = scope === 'host' && relative === ideaRuntimeAssetPaths[2];
      const before = absent ? { exists: false } : metadata(scope, `old-${scope}-${relative}`);
      targets[scope][relative] = compactDocumentationFile(before);
      if (before.exists) {
        state.set(key(scope, relative), before);
        originals.set(key(scope, relative), Buffer.from(before.bytes));
      }
    }
    for (const relative of ['index.html', 'extras/json/original-map.json', 'plugins/untouched.js']) {
      state.set(key(scope, relative), metadata(scope, `${scope}-${relative}`));
    }
  }
  const sealed = {
    directory: '/private/three-asset-candidate', sha256: 'a'.repeat(64), payload,
    manifest: {
      contract: 'plm-idea-create-root-fix-three-asset-v1', status: 'PREPARED-NOT-PUBLISHED',
      runtime: { id: 'same-container', image: 'same-image', startedAt: 'same-start', restartCount: 0 },
      files: [...payload].map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: hash(bytes) })), targets,
    },
    original: (scope, relative) => originals.get(key(scope, relative)),
    verifySources() { hooks.source?.(); },
  };
  const lock = { witness: { path: '/private/exclusive-shared-lock' }, assertHeld() { hooks.lock?.(); } };
  const journal = () => {
    const names = new Set();
    return {
      bytes(name) { assert.ok(!names.has(name)); names.add(name); },
      fixed(name, value) { assert.ok(!names.has(name)); names.add(name); events.push({ stage: name, value }); },
      event(stage, value) { events.push({ stage, ...structuredClone(value) }); },
    };
  };
  const io = {
    async observe() { return hooks.observe?.() ?? structuredClone(sealed.manifest.runtime); },
    async rootMetadata() { return structuredClone(parents); },
    async preserve() {
      return Object.fromEntries(['host', 'container'].map(scope => [scope,
        [...state].filter(([name]) => name.startsWith(`${scope}:`) &&
          !ideaRuntimeAssetPaths.some(relative => key(scope, relative) === name) &&
          !name.includes('.aibiz-api-documentation-'))
          .map(([path, value]) => ({ path, sha256: hash(value.bytes) }))
          .sort((a, b) => a.path.localeCompare(b.path))]));
    },
    async read(scope, relative) {
      translateIdeaRuntimePath(relative, epoch);
      const row = state.get(key(scope, relative));
      return row ? { ...row, bytes: Buffer.from(row.bytes) } : { exists: false };
    },
    async ensureParents() { return []; },
    async stage(scope, relative, bytes, desired) {
      calls.push({ method: 'stage', scope, path: relative, desired });
      hooks.beforeStage?.(scope, relative);
      assert.equal(state.has(key(scope, relative)), false);
      state.set(key(scope, relative), metadata(scope, bytes, {
        uid: desired.uid, gid: desired.gid, mode: desired.mode,
      }));
      hooks.afterStage?.(scope, relative);
    },
    async publish(scope, pending, relative, before, staged) {
      calls.push({ method: 'publish', scope, path: relative });
      assert.deepEqual(compactDocumentationFile(state.get(key(scope, relative)) ?? { exists: false }), before);
      const file = state.get(key(scope, pending));
      assert.deepEqual(compactDocumentationFile(file), staged);
      state.set(key(scope, relative), file);
      state.delete(key(scope, pending));
      hooks.afterPublish?.(scope, relative);
    },
    async remove(scope, relative, expected) {
      calls.push({ method: 'remove', scope, path: relative });
      assert.deepEqual(compactDocumentationFile(state.get(key(scope, relative))), expected);
      state.delete(key(scope, relative));
    },
    async removeEmptyDirectory() { assert.fail('No directory deletion allowed'); },
    async http(relative) {
      const response = { status: 200, bytes: Buffer.from(state.get(key('container', relative)).bytes) };
      return hooks.http?.(relative, response) ?? response;
    },
  };
  return { calls, events, state, metadata, originals, hooks, sealed, io,
    prepare: () => prepareIdeaRuntimeDeployment({ sealed, io, journal: journal(), lock, epoch }),
    apply: (plan, extra = {}) => mutateIdeaRuntimeDeployment({ plan, sealed, io, journal: journal(), lock,
      expectedPlanSha256: hash(json(plan)), trustedExclusiveWriterWindow: true,
      originalBytes: sealed.original, ...extra }),
    rollback: (plan, appliedReport, extra = {}) => mutateIdeaRuntimeDeployment({ plan, sealed, io,
      journal: journal(), lock, expectedPlanSha256: hash(json(plan)), trustedExclusiveWriterWindow: true,
      originalBytes: sealed.original, rollback: true, appliedReport,
      expectedApplySha256: hash(json(appliedReport)), ...extra }),
  };
}

test('three-asset apply and exact rollback preserve distinct scope indexes/maps and restore host absence', async () => {
  const f = fixture();
  const preserved = await f.io.preserve();
  const plan = await f.prepare();
  assert.equal(f.calls.length, 0);
  assert.equal(plan.enginePlan.targets.host[2].before.exists, false);
  const applied = await f.apply(plan);
  assert.equal(applied.status, 'APPLIED-THREE-ASSET-ROOT-FIX-NATIVE-ACCEPTANCE-PENDING');
  assert.equal(applied.engine.ledger.length, 6);
  assert.equal(applied.startupInputEquivalence, false);
  assert.equal(applied.wholeReleaseAccepted, false);
  assert.equal(applied.filesystemCompareAndSwapClaimed, false);
  assert.equal(f.state.get(key('host', ideaRuntimeAssetPaths[2])).mode, '644');
  assert.deepEqual(await f.io.preserve(), preserved);
  const restored = await f.rollback(plan, applied);
  assert.equal(restored.status, 'ROLLED-BACK-EXACT-THREE-ASSET-ROOT-FIX');
  assert.equal(f.state.has(key('host', ideaRuntimeAssetPaths[2])), false);
  for (const [name, bytes] of f.originals) assert.deepEqual(f.state.get(name).bytes, bytes);
  assert.deepEqual(await f.io.preserve(), preserved);
  const event = f.events.find(row => row.stage === 'before-stage');
  assert.equal(event.physicalPending, ideaRuntimePhysicalPending(event.path, epoch));
});

test('a foreign inode with equal bytes is retained rather than overwritten or deleted during rollback', async () => {
  const f = fixture(), plan = await f.prepare(), applied = await f.apply(plan);
  const target = key('host', ideaRuntimeAssetPaths[2]);
  const foreign = { ...f.state.get(target), ino: 'foreign-owned-inode' };
  f.state.set(target, foreign);
  const calls = f.calls.length;
  const result = await f.rollback(plan, applied);
  assert.equal(result.status, 'FAILED-MUTATION-CONDITIONAL-RECOVERY');
  assert.equal(f.state.get(target), foreign);
  assert.ok(result.engine.recovery.some(row => row.status === 'RETAINED'));
  assert.equal(f.calls.slice(calls).some(row => row.method === 'remove' &&
    row.scope === 'host' && row.path === ideaRuntimeAssetPaths[2]), false);
});

test('failure before the second file is staged conditionally restores the first file and preserves the error', async () => {
  const f = fixture(), plan = await f.prepare();
  let stages = 0;
  f.hooks.beforeStage = () => { if (++stages === 2) throw new Error('second-file-stage-failure'); };
  const result = await f.apply(plan);
  assert.equal(result.status, 'FAILED-MUTATION-CONDITIONAL-RECOVERY');
  assert.match(result.engine.error, /second-file-stage-failure/);
  assert.equal(result.engine.recoveryVerified, true);
  for (const [name, bytes] of f.originals) assert.deepEqual(f.state.get(name).bytes, bytes);
  assert.equal(f.state.has(key('host', ideaRuntimeAssetPaths[2])), false);
});

test('a committed publication with a lost transport response remains a failure and recovers by staged inode', async () => {
  const f = fixture(), plan = await f.prepare();
  let failed = false;
  f.hooks.afterPublish = () => { if (!failed) { failed = true; throw new Error('lost-publication-response'); } };
  const result = await f.apply(plan);
  assert.equal(result.status, 'FAILED-MUTATION-CONDITIONAL-RECOVERY');
  assert.equal(result.engine.transportErrors[0].committed, true);
  assert.match(result.engine.transportErrors[0].error, /lost-publication-response/);
  assert.equal(result.engine.recoveryVerified, true);
});

test('a lost rollback publication response remains failed even when exact final restoration is verified', async () => {
  const f = fixture(), plan = await f.prepare(), applied = await f.apply(plan);
  let failed = false;
  f.hooks.afterPublish = () => { if (!failed) { failed = true; throw new Error('lost-rollback-response'); } };
  const result = await f.rollback(plan, applied);
  assert.equal(result.status, 'FAILED-TRANSPORT-WITH-VERIFIED-FINAL-STATE');
  assert.equal(result.finalStateVerified, true);
  assert.match(result.engine.transportErrors[0].error, /lost-rollback-response/);
  assert.equal(f.state.has(key('host', ideaRuntimeAssetPaths[2])), false);
  for (const [name, bytes] of f.originals) assert.deepEqual(f.state.get(name).bytes, bytes);
});

for (const [name, change] of [
  ['candidate source drift', f => { f.hooks.source = () => { throw new Error('authority/model/source drift'); }; }],
  ['container lifetime drift', f => { f.hooks.observe = () => ({ ...f.sealed.manifest.runtime, restartCount: 1 }); }],
  ['payload drift', f => { f.sealed.payload.set(ideaRuntimeAssetPaths[0], Buffer.from('changed')); }],
  ['index drift', f => { f.state.set('container:index.html', f.metadata('container', 'foreign-index')); }],
  ['tool source seal drift', (_f, plan) => { plan.toolSeal[0].sha256 = '0'.repeat(64); }],
]) test(`${name} refuses before staging`, async () => {
  const f = fixture(), plan = await f.prepare(); change(f, plan);
  const result = await f.apply(plan);
  assert.equal(result.status, 'REFUSED-BEFORE-MUTATION');
  assert.equal(f.calls.length, 0);
});

test('pending path translation is a fixed epoch bijection and cannot expand the three reviewed assets', () => {
  for (const relative of ideaRuntimeAssetPaths) for (const restoring of [false, true]) {
    assert.equal(translateIdeaRuntimePath(documentationPending(relative, epoch, restoring), epoch),
      ideaRuntimePhysicalPending(relative, epoch, restoring));
  }
  for (const relative of ['index.html', '../outside', 'unreviewed.js',
    documentationPending(ideaRuntimeAssetPaths[0], 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')]) {
    assert.throws(() => translateIdeaRuntimePath(relative, epoch));
  }
  assert.throws(() => loadApprovedIdeaRuntimeRelease('/private/foreign', '0'.repeat(64)));
  const f = fixture(); f.sealed.manifest.files.push({ path: 'index.html' });
  assert.throws(() => assertIdeaRuntimeCandidateIdentity(f.sealed));
});

test('the reused audited host stage preserves the octal 644 mode in a real private filesystem', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-three-asset-stage-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bytes = Buffer.from('private-mode-test');
  execFileSync(process.execPath, ['-e', notificationHostMutationProgram, root, 'stage', 'owned.pending', '',
    JSON.stringify({ exists: false }), JSON.stringify({ exists: true, uid: String(process.geteuid()),
      gid: String(process.getegid()), mode: '644', bytes: bytes.length, sha256: hash(bytes) })], { input: bytes });
  assert.equal(fs.statSync(path.join(root, 'owned.pending')).mode & 0o7777, 0o644);
  assert.deepEqual(fs.readFileSync(path.join(root, 'owned.pending')), bytes);
});
