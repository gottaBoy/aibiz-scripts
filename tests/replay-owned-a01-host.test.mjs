import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inventory, matchingDatadirProcesses, replayOwnedA01Host } from '../replay-owned-a01-host.mjs';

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
