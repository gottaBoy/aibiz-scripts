import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  fillSearchCondsDispatchTarget as target, originalGeneratedFillSearchCondsSource,
  repairGeneratedFillSearchCondsDispatch, repairGeneratedFillSearchCondsSource,
} from '../repair-generated-fill-search-conds-dispatch.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const source = fs.readFileSync(path.join(workspace, target.sourcePath), 'utf8');
const modelBytes = fs.readFileSync(path.join(workspace, target.modelPath));
const entityBytes = fs.readFileSync(path.join(workspace, target.entityPath));
const entity = JSON.parse(entityBytes);
const original = () => originalGeneratedFillSearchCondsSource({ source, modelBytes, entity });
test('reconstruct the exact original generation from model script and reproduce the reviewed delegate', () => {
  const result = repairGeneratedFillSearchCondsSource({ source: original(), modelBytes, entity });
  assert.equal(result.changed, true);
  assert.equal(result.source, source);
  assert.equal(repairGeneratedFillSearchCondsSource({ source, modelBytes, entity }).changed, false);
});
test('owned regeneration replay is idempotent and preserves both authority model inputs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-fill-search-conds-'));
  try {
    for (const [relative, bytes] of [
      [target.sourcePath, original()], [target.modelPath, modelBytes], [target.entityPath, entityBytes],
    ]) {
      const file = path.join(root, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes, { flag: 'wx' });
    }
    assert.equal(repairGeneratedFillSearchCondsDispatch({ root, apply: true }).written, true);
    assert.equal(fs.readFileSync(path.join(root, target.sourcePath), 'utf8'), source);
    assert.equal(repairGeneratedFillSearchCondsDispatch({ root, apply: true }).written, false);
    assert.deepEqual(fs.readFileSync(path.join(root, target.modelPath)), modelBytes);
    assert.deepEqual(fs.readFileSync(path.join(root, target.entityPath)), entityBytes);
  } finally { fs.rmSync(root, { recursive: true }); }
});
test('unknown source, model bytes or embedded flow cannot silently receive the repair', () => {
  for (const value of [
    { source: `${source}\n`, modelBytes, entity },
    { source, modelBytes: Buffer.concat([modelBytes, Buffer.from('\n')]), entity },
    { source, modelBytes, entity: { ...entity, getAllPSDELogics: [] } },
  ]) assert.throws(() => repairGeneratedFillSearchCondsSource(value));
  assert.equal(repairGeneratedFillSearchCondsDispatch().written, false);
});
