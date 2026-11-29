import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createReadOnlyInputDigester } from '../owned-readonly-input-digest.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-readonly-digest-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'input.jar');
  fs.writeFileSync(file, 'original');
  return { root, file };
}
const readOnlyRoot = '1 0 0:1 / / ro,relatime - tmpfs tmpfs ro';

test('a stable readonly input reuses its digest, while ctime detects restored mtime', t => {
  const { file } = fixture(t);
  const digest = createReadOnlyInputDigester({ mountInfo: readOnlyRoot, namespace: () => 'test' });
  const original = digest(file);
  assert.equal(digest(file), original);
  assert.equal(digest.stats().readonlyCacheHits, 1);
  const stat = fs.statSync(file);
  fs.writeFileSync(file, 'modified');
  fs.utimesSync(file, stat.atime, stat.mtime);
  assert.notEqual(digest(file), original);
  assert.equal(digest.stats().fullReads, 2);
});

test('an inode replacement must be read even when the bytes are identical', t => {
  const { file, root } = fixture(t);
  const digest = createReadOnlyInputDigester({ mountInfo: readOnlyRoot, namespace: () => 'test' });
  const original = digest(file);
  const replacement = path.join(root, 'replacement');
  fs.writeFileSync(replacement, 'original');
  fs.renameSync(replacement, file);
  assert.equal(digest(file), original);
  assert.equal(digest.stats().fullReads, 2);
  assert.equal(digest.stats().readonlyCacheHits, 0);
});

test('the most specific writable mount disables reuse', t => {
  const { file, root } = fixture(t);
  const digest = createReadOnlyInputDigester({
    mountInfo: `${readOnlyRoot}\n2 1 0:2 / ${root} rw - tmpfs tmpfs rw`, namespace: () => 'test',
  });
  assert.equal(digest(file), digest(file));
  assert.equal(digest.stats().fullReads, 2);
  assert.equal(digest.stats().readonlyCacheHits, 0);
});

test('symlinks and a changed mount namespace fail closed', t => {
  const { file, root } = fixture(t);
  let namespace = 'first';
  const digest = createReadOnlyInputDigester({ mountInfo: readOnlyRoot, namespace: () => namespace });
  const link = path.join(root, 'link');
  fs.symlinkSync(file, link);
  assert.throws(() => digest(link), /symlinked/);
  digest(file);
  namespace = 'second';
  assert.throws(() => digest(file), /mount namespace changed/);
});

test('real kernel readonly mounts permit reuse while private writable tmpfs does not', () => {
  const moduleUrl = new URL('../owned-readonly-input-digest.mjs', import.meta.url);
  const program = `
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    import { createReadOnlyInputDigester } from ${JSON.stringify(moduleUrl.href)};
    const digest = createReadOnlyInputDigester();
    const source = new URL(${JSON.stringify(moduleUrl.href)}).pathname;
    assert.equal(digest(source), digest(source));
    assert.equal(digest.stats().readonlyCacheHits, 1);
    fs.writeFileSync('/tmp/owned-input', 'owned');
    digest('/tmp/owned-input');
    digest('/tmp/owned-input');
    assert.equal(digest.stats().readonlyCacheHits, 1);
    assert.equal(digest.stats().fullReads, 3);
    console.log('readonly-reuse-and-writable-full-read-verified');
  `;
  const result = spawnSync('/usr/bin/bwrap', [
    '--unshare-user', '--unshare-net', '--unshare-pid', '--ro-bind', '/', '/',
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
    process.execPath, '--input-type=module', '-e', program,
  ], { encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /readonly-reuse-and-writable-full-read-verified/);
});
