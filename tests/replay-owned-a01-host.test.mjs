import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  bindA01CurrentAccessPlan, inventory, matchingDatadirProcesses, replayOwnedA01Host,
} from '../replay-owned-a01-host.mjs';

test('A01 host replay requires explicit execution before any input or process operation', async () => {
  for (const execute of [undefined, false, 'true', 1]) {
    await assert.rejects(replayOwnedA01Host({ execute }), /Explicit owned A01 replay/);
  }
});

test('the private runtime inventory verifies actual bytes and rejects symlinked inputs', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-a01-inventory-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'ibdata1'), 'owned-data');
  const before = inventory(root);
  assert.equal(before.length, 1);
  assert.equal(before[0].path, 'ibdata1');
  fs.writeFileSync(path.join(root, 'ibdata1'), 'changed-owned-data');
  assert.notDeepEqual(inventory(root), before);
  fs.symlinkSync('ibdata1', path.join(root, 'linked'));
  assert.throws(() => inventory(root), /must not contain symlinks/);
});

test('datadir liveness matches the exact native process argument rather than a path substring', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-a01-processes-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const datadir = '/private/owned/mysql-data';
  for (const [pid, args] of [
    ['101', ['mysqld', `--datadir=${datadir}`]],
    ['102', ['mysqld', `--datadir=${datadir}-other`]],
    ['103', ['node', `source=${datadir}`]],
  ]) {
    fs.mkdirSync(path.join(root, pid));
    fs.writeFileSync(path.join(root, pid, 'cmdline'), `${args.join('\0')}\0`);
  }
  assert.deepEqual(matchingDatadirProcesses(datadir, root), [101]);
  fs.rmSync(path.join(root, '101'), { recursive: true });
  assert.deepEqual(matchingDatadirProcesses(datadir, root), []);
});

test('candidate plan preparation adds only byte-bound inputs and never changes the original locks', () => {
  const plan = { stage: 'a01', inputHashes: { '.artifacts/original-image.json': 'a'.repeat(64) } };
  const before = structuredClone(plan);
  const selection = {
    contract: 'owned-a01-current-access-provider-selection-v1',
    receiptPath: '.artifacts/owned-a01-current-access-provider-test/report.private.json',
    receiptSha256: 'b'.repeat(64),
    candidatePath: '.artifacts/owned-a01-current-access-provider-test/package/provider.jar',
    candidateSha256: 'c'.repeat(64),
  };
  const inputs = [
    { path: selection.receiptPath, sha256: selection.receiptSha256 },
    { path: selection.candidatePath, sha256: selection.candidateSha256 },
    { path: 'scripts/public-tool.mjs', sha256: 'd'.repeat(64) },
  ];
  const verify = options => {
    assert.equal(options.receiptSha256, selection.receiptSha256);
    return { selection, inputs };
  };
  const selected = bindA01CurrentAccessPlan(plan, {
    receiptPath: selection.receiptPath, receiptSha256: selection.receiptSha256,
  }, '/workspace', { verify });
  assert.deepEqual(plan, before);
  assert.deepEqual(selected.currentAccessProvider, selection);
  assert.equal(selected.inputHashes['.artifacts/original-image.json'], plan.inputHashes['.artifacts/original-image.json']);
  assert.equal(Object.keys(selected.inputHashes).length, 3);
  assert.equal(selected.inputHashes['scripts/public-tool.mjs'], undefined);
  assert.throws(() => bindA01CurrentAccessPlan(plan, {}, '/workspace', {
    verify: () => ({ selection, inputs: [{ path: '.artifacts/original-image.json', sha256: 'e'.repeat(64) }] }),
  }), /original plan lock/);
  assert.throws(() => bindA01CurrentAccessPlan({ ...plan, currentAccessProvider: selection }, {}, '/workspace', { verify }),
    /cannot be replaced/);
});

test('a candidate receipt without its reviewed SHA is rejected before replay output or process operations', async () => {
  await assert.rejects(replayOwnedA01Host({ execute: true,
    currentAccessProviderReceipt: '.artifacts/provider/report.private.json' }), /supplied together/);
  await assert.rejects(replayOwnedA01Host({ execute: true, currentAccessProviderSha256: 'a'.repeat(64) }),
    /supplied together/);
});
