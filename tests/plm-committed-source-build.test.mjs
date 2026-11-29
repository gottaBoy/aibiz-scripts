import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildCommittedPlmSource, inventory, validateCommittedPlmBuildOutput,
} from '../build-owned-plm-committed-source.mjs';
import { inspectBoundSystemModule } from '../verify-owned-frontend-source-closeout.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const root = path.join(workspace, '.artifacts/plm-committed-source-20261129-r2');
const reportBytes = fs.readFileSync(path.join(root, 'report.private.json'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(reportBytes), '27d6146fe6e158669215514d848d5ff797688e4b07f89d2be350694e610f7b38');
const report = JSON.parse(reportBytes);
const dictionary = JSON.parse(fs.readFileSync(path.join(root, 'workspace/plm-web/src/locale/en.json')));
const read = name => fs.readFileSync(path.join(root, 'dist', name));

test('all forty reviewed dictionary additions exist in the actual compiled application entry', () => {
  const previous = JSON.parse(execFileSync('git', ['-C', path.join(workspace, 'plm-web'),
    'show', '6ef1db1bae987dfba391e5d8f909b873ba4d5f81:src/locale/en.json'], { encoding: 'utf8' }));
  const added = Object.entries(dictionary).filter(([key]) => !Object.hasOwn(previous, key));
  assert.equal(added.length, 40);
  const entry = read(report.compiledLabels.appEntry);
  for (const [key, value] of added) {
    assert.ok(entry.includes(Buffer.from(value)), `Missing compiled addition: ${key}`);
  }
});

test('actual committed application build retains its exact entry, labels, isolation and undeployed scope', () => {
  assert.deepEqual(validateCommittedPlmBuildOutput(report.outputFiles, dictionary, read), report.compiledLabels);
  const require = createRequire(path.join(workspace, 'plm-web/package.json'));
  const parsed = inspectBoundSystemModule(require('typescript'), report.compiledLabels.appEntry,
    read(report.compiledLabels.appEntry), report.compiledLabels.sha256);
  assert.ok(parsed.registrations > 0);
  assert.equal(report.status, 'BUILT-COMMITTED-APPLICATION-NOT-DEPLOYED');
  assert.equal(report.sharedDistUnchanged, true);
  assert.equal(report.ownedUnitExited, true);
  assert.equal(report.isolation.hostRootReadOnly, true);
  assert.equal(report.isolation.separateNetworkNamespace, true);
  assert.equal(report.deployed, false);
  assert.equal(report.businessAcceptance, false);
});

test('missing runtime assets, changed entry bytes or absent compiled English labels cannot pass', () => {
  const entry = report.compiledLabels.appEntry;
  assert.throws(() => validateCommittedPlmBuildOutput(
    report.outputFiles.filter(row => row.path !== 'extras/js/@ibiz-template/core/index.system.min.js'),
    dictionary, read));
  assert.throws(() => validateCommittedPlmBuildOutput(report.outputFiles, dictionary,
    name => name === entry ? Buffer.from('changed') : read(name)));
  const changed = Buffer.from(read(entry).toString().replaceAll('Import Bugs', 'Removed Translation'));
  const files = report.outputFiles.map(row => row.path === entry ? { ...row, sha256: sha(changed) } : row);
  assert.throws(() => validateCommittedPlmBuildOutput(files, dictionary,
    name => name === entry ? changed : read(name)), /Missing compiled English label/);
});

test('source inventory rejects unreviewed links and the builder refuses external output paths', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-committed-inventory-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, 'source.ts'), 'export const value = 1;');
  fs.symlinkSync('source.ts', path.join(directory, 'link.ts'));
  assert.throws(() => inventory(directory), /Unexpected source\/output symlink/);
  await assert.rejects(buildCommittedPlmSource({ output: directory }));
});
