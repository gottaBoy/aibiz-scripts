import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compareM02Content, inventoryM02Tree, m02BackupRuntimeIdentity } from '../prepare-m02-current-input-backup.mjs';

test('complete backup inventory includes empty directories and detects changed bytes', async t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'm02-input-inventory-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  fs.mkdirSync(path.join(temporary, 'empty'));
  fs.writeFileSync(path.join(temporary, 'model.json'), '{"version":1}\n');
  const first = await inventoryM02Tree(temporary);
  assert.ok(first.some(row => row.path === 'empty' && row.kind === 'directory'));
  fs.writeFileSync(path.join(temporary, 'model.json'), '{"version":2}\n');
  fs.writeFileSync(path.join(temporary, 'new-plugin.txt'), 'new plugin');
  fs.rmdirSync(path.join(temporary, 'empty'));
  const second = await inventoryM02Tree(temporary);
  assert.deepEqual(compareM02Content(first, second),
    { added: ['new-plugin.txt'], removed: ['empty'], changed: ['model.json'] });
});

test('content comparison distinguishes payload equivalence from metadata', () => {
  const one = [{ path: '.', kind: 'directory', mode: 0o755 },
    { path: 'plugin', kind: 'file', mode: 0o664, uid: 1, bytes: 12, sha256: 'same' }];
  const privateCopy = [{ path: '.', kind: 'directory', mode: 0o700 },
    { path: 'plugin', kind: 'file', mode: 0o600, uid: 2, bytes: 12, sha256: 'same' }];
  assert.deepEqual(compareM02Content(one, privateCopy), { added: [], removed: [], changed: [] });
  privateCopy[1].kind = 'directory';
  assert.deepEqual(compareM02Content(one, privateCopy).changed, ['plugin']);
});

test('backup inventory refuses symlinks instead of following external input', async t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'm02-input-symlink-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  fs.symlinkSync('/etc/hosts', path.join(temporary, 'outside'));
  await assert.rejects(inventoryM02Tree(temporary), /symlinks require separate review/);
});

test('Docker mount ordering is immaterial while changed mount contents are refused', () => {
  const before = { Id: 'owned', Image: 'locked', State: { StartedAt: 'same' }, RestartCount: 0,
    Config: {}, HostConfig: {}, NetworkSettings: { Networks: {} },
    Mounts: [{ Destination: '/app/model', Source: '/owned/model', RW: false },
      { Destination: '/provider.jar', Source: '/owned/provider.jar', RW: false }] };
  const reordered = structuredClone(before);
  reordered.Mounts.reverse();
  assert.deepEqual(m02BackupRuntimeIdentity(reordered), m02BackupRuntimeIdentity(before));
  reordered.Mounts[0].Source = '/foreign/provider.jar';
  assert.notDeepEqual(m02BackupRuntimeIdentity(reordered), m02BackupRuntimeIdentity(before));
});
