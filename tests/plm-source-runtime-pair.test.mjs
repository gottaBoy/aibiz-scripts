import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { assertRuntimePairDelta } from '../assemble-plm-source-runtime-pair.mjs';
import { inventory } from '../build-owned-plm-committed-source.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const root = path.join(workspace, '.artifacts/plm-committed-runtime-20261129-r1');
const bytes = fs.readFileSync(path.join(root, 'report.private.json'));
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  'fa21c06ad32963e046bbbd819868bc7a0f461fbcf8ec79917c4662d6d492510a');
const report = JSON.parse(bytes);
const app = JSON.parse(fs.readFileSync(path.join(workspace,
  '.artifacts/plm-committed-source-20261129-r2/source-build.json')));
const replacements = Object.fromEntries(report.runtimeOverrides.map(row => [
  row.package.replace('@ibiz-template/', ''), row.outputFiles,
]));

test('the source-bound paired runtime replaces complete package outputs and retains all other app bytes', () => {
  assert.equal(report.currentSourceBindingsVerified, true);
  assert.equal(report.deployed, false);
  assert.deepEqual(inventory(path.join(root, 'dist')), report.outputFiles);
  assertRuntimePairDelta(app.outputFiles, report.outputFiles, replacements);
});

test('changed unrelated assets and leftover cached chunks cannot pass the pair delta check', () => {
  for (const mutate of [
    rows => { rows.find(row => row.path === 'index.html').sha256 = '0'.repeat(64); },
    rows => rows.push({ path: 'extras/js/@ibiz-template/vue3-components/old-cached.js',
      bytes: 3, sha256: '1'.repeat(64) }),
    rows => rows.splice(rows.findIndex(row =>
      row.path === 'extras/js/@ibiz-template/core/index.system.min.js'), 1),
  ]) {
    const changed = structuredClone(report.outputFiles);
    mutate(changed);
    assert.throws(() => assertRuntimePairDelta(app.outputFiles, changed, replacements));
  }
});
