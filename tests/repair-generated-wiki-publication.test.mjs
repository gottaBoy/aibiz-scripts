import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  originalGeneratedWikiPublicationSource, repairGeneratedWikiPublication,
  repairGeneratedWikiPublicationSource, wikiPublicationReplayEntity, wikiPublicationReplayTargets,
} from '../repair-generated-wiki-publication.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(workspace, file));
const hash = value => createHash('sha256').update(value).digest('hex');
const modelPaths = [wikiPublicationReplayEntity.path,
  ...wikiPublicationReplayTargets.filter(row => row.modelPath).map(row => row.modelPath)];
const models = new Map(modelPaths.map(file => [file, read(file)]));
const sources = new Map(wikiPublicationReplayTargets.map(target => [target, read(target.sourcePath).toString('utf8')]));
const original = target => originalGeneratedWikiPublicationSource({ target, source: sources.get(target), models });
const fixture = () => {
  const root = fs.mkdtempSync(path.join(process.env.WIKI_FIX_TEST_ROOT ?? os.tmpdir(), 'wiki-replay-'));
  for (const [file, bytes] of [...models,
    ...wikiPublicationReplayTargets.map(target => [target.sourcePath, original(target)])]) {
    const destination = path.join(root, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    fs.writeFileSync(destination, bytes, { flag: 'wx', mode: 0o600 });
  }
  return root;
};
const cleanup = root => fs.rmSync(root, { recursive: true });

test('wiki generated publication reconstructs four reviewed originals and replays exact final bytes', () => {
  assert.equal(wikiPublicationReplayTargets.length, 4);
  for (const target of wikiPublicationReplayTargets) {
    const before = original(target);
    assert.equal(hash(before), target.generatedSha256);
    const result = repairGeneratedWikiPublicationSource({ target, source: before, models });
    assert.equal(result.changed, true);
    assert.equal(result.source, sources.get(target));
    assert.equal(hash(result.source), target.repairedSha256);
    assert.equal(originalGeneratedWikiPublicationSource({ target, source: before, models }), before);
    assert.equal(repairGeneratedWikiPublicationSource({ target, source: result.source, models }).changed, false);
  }
});

test('wiki generated publication check mode leaves all four current files unchanged', () => {
  const before = wikiPublicationReplayTargets.map(target => read(target.sourcePath));
  const receipt = repairGeneratedWikiPublication();
  assert.equal(receipt.targets.length, 4);
  assert.ok(receipt.targets.every(row => !row.writeRequired && !row.written));
  assert.equal(receipt.modelsWritten, false);
  wikiPublicationReplayTargets.forEach((target, index) => assert.deepEqual(read(target.sourcePath), before[index]));
});

test('wiki generated publication owned apply writes exact bodies once and preserves models and modes', () => {
  const root = fixture();
  try {
    const before = repairGeneratedWikiPublication({ root });
    assert.ok(before.targets.every(row => row.writeRequired && !row.written));
    const applied = repairGeneratedWikiPublication({ root, apply: true });
    assert.ok(applied.targets.every(row => row.written));
    for (const target of wikiPublicationReplayTargets) {
      const file = path.join(root, target.sourcePath);
      assert.equal(fs.readFileSync(file, 'utf8'), sources.get(target));
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    }
    const times = wikiPublicationReplayTargets.map(target => fs.statSync(path.join(root, target.sourcePath)).mtimeMs);
    assert.ok(repairGeneratedWikiPublication({ root, apply: true }).targets.every(row => !row.written));
    wikiPublicationReplayTargets.forEach((target, index) =>
      assert.equal(fs.statSync(path.join(root, target.sourcePath)).mtimeMs, times[index]));
    for (const [file, bytes] of models) assert.deepEqual(fs.readFileSync(path.join(root, file)), bytes);
  } finally { cleanup(root); }
});

test('wiki generated publication rejects unknown source models or copied target descriptors', () => {
  for (const target of wikiPublicationReplayTargets) {
    assert.throws(() => repairGeneratedWikiPublicationSource({ target,
      source: sources.get(target) + '\n', models }), /Unknown publication source/);
    assert.throws(() => originalGeneratedWikiPublicationSource({ target,
      source: sources.get(target) + '\n', models }), /Unknown publication source/);
    assert.throws(() => repairGeneratedWikiPublicationSource({ target: { ...target },
      source: sources.get(target), models }), /four reviewed/);
    const changed = new Map(models);
    const key = target.modelPath ?? wikiPublicationReplayEntity.path;
    changed.set(key, Buffer.concat([models.get(key), Buffer.from('\n')]));
    assert.throws(() => repairGeneratedWikiPublicationSource({ target, source: sources.get(target), models: changed }),
      /Authority .* changed/);
  }
  assert.throws(() => repairGeneratedWikiPublication({ apply: 'false' }), /explicit boolean/);
});

test('wiki generated publication preflights every file before any apply write', () => {
  const root = fixture();
  try {
    const target = wikiPublicationReplayTargets.at(-1), file = path.join(root, target.sourcePath);
    fs.appendFileSync(file, '\n');
    const before = wikiPublicationReplayTargets.map(row => fs.readFileSync(path.join(root, row.sourcePath)));
    assert.throws(() => repairGeneratedWikiPublication({ root, apply: true }), /Unknown publication source/);
    wikiPublicationReplayTargets.forEach((row, index) =>
      assert.deepEqual(fs.readFileSync(path.join(root, row.sourcePath)), before[index]));
    fs.writeFileSync(file, original(target));
    fs.appendFileSync(path.join(root, wikiPublicationReplayEntity.path), '\n');
    assert.throws(() => repairGeneratedWikiPublication({ root, apply: true }), /Authority entity changed/);
    for (const row of wikiPublicationReplayTargets)
      assert.equal(fs.readFileSync(path.join(root, row.sourcePath), 'utf8'), original(row));
  } finally { cleanup(root); }
});

test('wiki generated publication refuses source hard links and symlinks without writing targets', () => {
  const root = fixture();
  try {
    const target = wikiPublicationReplayTargets[0], file = path.join(root, target.sourcePath);
    const outside = path.join(root, 'owned-outside.groovy'), before = fs.readFileSync(file);
    fs.linkSync(file, outside);
    assert.throws(() => repairGeneratedWikiPublication({ root, apply: true }), /Hard-linked input rejected/);
    fs.unlinkSync(file);
    fs.symlinkSync(outside, file);
    assert.throws(() => repairGeneratedWikiPublication({ root, apply: true }), /Symlink resource rejected/);
    assert.deepEqual(fs.readFileSync(outside), before);
  } finally { cleanup(root); }
});
