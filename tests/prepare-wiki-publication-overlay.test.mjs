import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildWikiPublicationOverlay, prepareWikiPublicationOverlay,
  wikiPublicationMutationKeys, wikiPublicationOverlayContract,
} from '../prepare-wiki-publication-overlay.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const baseline = new Map(wikiPublicationOverlayContract.filter(row => row.beforeSha256)
  .map(row => [row.path, fs.readFileSync(path.join(workspace, row.path))]));
const hash = value => createHash('sha256').update(value).digest('hex');
const readJSON = file => JSON.parse(fs.readFileSync(file));
const fixture = () => {
  const root = fs.mkdtempSync(path.join(process.env.WIKI_FIX_TEST_ROOT ?? os.tmpdir(), 'wiki-overlay-'));
  fs.mkdirSync(path.join(root, '.artifacts'), { mode: 0o700 });
  for (const [file, bytes] of baseline) {
    const destination = path.join(root, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    fs.writeFileSync(destination, bytes, { flag: 'wx', mode: 0o600 });
  }
  return root;
};
const cleanup = root => fs.rmSync(root, { recursive: true });

test('wiki overlay reproduces all twenty accepted bodies and eight SPACE revision triggers', () => {
  const output = buildWikiPublicationOverlay(baseline);
  assert.equal(output.size, 20);
  for (const row of wikiPublicationOverlayContract)
    assert.equal(hash(output.get(row.path)), row.afterSha256, row.path);
  const expected = ['is_shared', 'is_deleted', 'is_archived', 'scope_id', 'scope_type',
    'access_password', 'expiration_date', 'shared_pages'];
  assert.deepEqual(wikiPublicationMutationKeys.space, expected);
  const prefix = 'plm/model/PSMODULES/Wiki/PSDATAENTITIES/space';
  const leaf = JSON.parse(output.get(`${prefix}/PSDELOGICS/bump_share_revision.json`));
  const entity = JSON.parse(output.get(`${prefix}.json`));
  assert.deepEqual(entity.getAllPSDELogics.find(row => row.codeName === leaf.codeName), leaf);
  const code = leaf.getPSDELogicNodes.find(row => row.codeName === 'Revision').code;
  assert.ok(code.includes(`if ([${expected.map(name => `'${name}'`).join(',')}].any { input.contains(it) })`));
  assert.ok(code.startsWith("def input = logic.param('Default').getReal()\ninput.reset('share_revision')\n"));
  assert.ok(code.includes('java.util.UUID.randomUUID()'));
  const stripped = JSON.parse(output.get(`${prefix}/PSDELOGICS/strip_share_revision.json`));
  assert.equal(stripped.getPSDELogicNodes.find(row => row.codeName === 'Revision').code,
    "def input = logic.param('Default').getReal()\ninput.reset('share_revision')\n");
});

test('wiki overlay preserves original action hooks permissions and unrelated model values', () => {
  const output = buildWikiPublicationOverlay(baseline);
  const base = 'plm/model/PSMODULES/Wiki/PSDATAENTITIES';
  for (const entity of ['article_page', 'shared_space', 'space']) {
    const embedded = JSON.parse(output.get(`${base}/${entity}.json`));
    for (const action of ['Create', 'Update']) {
      const file = `${base}/${entity}/PSDEACTIONS/${action}.json`;
      const before = JSON.parse(baseline.get(file)), after = JSON.parse(output.get(file));
      assert.deepEqual(embedded.getAllPSDEActions.find(row => row.name === action), after);
      const additions = after.getBeforePSDEActionLogics.filter(row => row.codeName === `WikiRevision${action}`);
      assert.equal(additions.length, 1);
      assert.equal(after.getBeforePSDEActionLogics.indexOf(additions[0]),
        entity === 'article_page' && action === 'Update' ? 1 : 0);
      after.getBeforePSDEActionLogics = after.getBeforePSDEActionLogics
        .filter(row => row.codeName !== `WikiRevision${action}`);
      if (!Object.hasOwn(before, 'getBeforePSDEActionLogics')) delete after.getBeforePSDEActionLogics;
      assert.deepEqual(after, before);
    }
  }
  const publication = 'plm/model/PSMODULES/Wiki/PSDATAENTITIES/article_page/PSDELOGICS/publish_page.json';
  const before = JSON.parse(baseline.get(publication)), after = JSON.parse(output.get(publication));
  const params = after.getPSDELogicNodes.find(row => row.codeName === 'PREPAREPARAM1').getPSDELogicNodeParams;
  assert.equal(params.filter(row => row.dstFieldName === 'PUBLISH_FORMAT_TYPE').length, 1);
  after.getPSDELogicNodes.find(row => row.codeName === 'PREPAREPARAM1').getPSDELogicNodeParams =
    params.filter(row => row.dstFieldName !== 'PUBLISH_FORMAT_TYPE');
  assert.deepEqual(after, before);
});

test('wiki overlay refuses every changed baseline and missing or extra inputs', () => {
  for (const [file, bytes] of baseline) {
    const changed = new Map(baseline);
    changed.set(file, Buffer.concat([bytes, Buffer.from('\n')]));
    assert.throws(() => buildWikiPublicationOverlay(changed), /Baseline changed/);
  }
  const missing = new Map(baseline);
  missing.delete(missing.keys().next().value);
  assert.throws(() => buildWikiPublicationOverlay(missing), /Exact baseline inputs/);
  assert.throws(() => buildWikiPublicationOverlay(new Map([...baseline, ['unknown.json', Buffer.from('{}')]])),
    /Exact baseline inputs/);
});

test('wiki overlay actual preparation is deterministic private and never changes baseline files', () => {
  const root = fixture();
  try {
    const first = path.join(root, '.artifacts/first'), second = path.join(root, '.artifacts/second');
    const receipt = prepareWikiPublicationOverlay({ root, output: first });
    assert.equal(receipt.outputs.length, 20);
    assert.equal(receipt.liveModelWrites, false);
    assert.equal(fs.statSync(first).mode & 0o777, 0o700);
    prepareWikiPublicationOverlay({ root, output: second });
    for (const row of wikiPublicationOverlayContract) {
      const a = path.join(first, row.path), b = path.join(second, row.path);
      assert.deepEqual(fs.readFileSync(a), fs.readFileSync(b));
      assert.equal(fs.statSync(a).mode & 0o777, 0o600);
      assert.equal(hash(fs.readFileSync(a)), row.afterSha256);
      if (row.beforeSha256) assert.deepEqual(fs.readFileSync(path.join(root, row.path)), baseline.get(row.path));
      else assert.equal(fs.existsSync(path.join(root, row.path)), false);
    }
    assert.equal(readJSON(path.join(first, 'overlay-manifest.private.json')).nativeOrSqlOrHttpExecuted, false);
  } finally { cleanup(root); }
});

test('wiki overlay refuses baseline drift and existing new model paths before output creation', () => {
  const root = fixture(), output = path.join(root, '.artifacts/result');
  try {
    const file = baseline.keys().next().value;
    fs.appendFileSync(path.join(root, file), '\n');
    assert.throws(() => prepareWikiPublicationOverlay({ root, output }), /Baseline changed/);
    assert.equal(fs.existsSync(output), false);
    fs.writeFileSync(path.join(root, file), baseline.get(file));
    const conflict = path.join(root, wikiPublicationOverlayContract.find(row => !row.beforeSha256).path);
    fs.mkdirSync(path.dirname(conflict), { recursive: true, mode: 0o700 });
    fs.writeFileSync(conflict, 'preserved');
    assert.throws(() => prepareWikiPublicationOverlay({ root, output }), /New model path already exists/);
    assert.equal(fs.readFileSync(conflict, 'utf8'), 'preserved');
    assert.equal(fs.existsSync(output), false);
  } finally { cleanup(root); }
});

test('wiki overlay refuses linked baseline inputs and preexisting or dangling outputs', () => {
  const root = fixture(), output = path.join(root, '.artifacts/result');
  try {
    const file = path.join(root, baseline.keys().next().value), link = path.join(root, 'owned-link');
    fs.linkSync(file, link);
    assert.throws(() => prepareWikiPublicationOverlay({ root, output }), /Hard-linked model rejected/);
    fs.unlinkSync(file);
    fs.symlinkSync(link, file);
    assert.throws(() => prepareWikiPublicationOverlay({ root, output }), /Symlink resource rejected/);
    fs.unlinkSync(file);
    fs.renameSync(link, file);
    fs.mkdirSync(output, { mode: 0o700 });
    fs.writeFileSync(path.join(output, 'marker'), 'preserved');
    assert.throws(() => prepareWikiPublicationOverlay({ root, output }), /Output already exists/);
    assert.equal(fs.readFileSync(path.join(output, 'marker'), 'utf8'), 'preserved');
    fs.rmSync(output, { recursive: true });
    fs.symlinkSync(path.join(root, 'missing'), output);
    assert.throws(() => prepareWikiPublicationOverlay({ root, output }), /Output already exists/);
    assert.equal(fs.lstatSync(output).isSymbolicLink(), true);
  } finally { cleanup(root); }
});

test('wiki overlay refuses a symlinked private parent and output outside the owned private root', () => {
  const root = fixture();
  try {
    assert.throws(() => prepareWikiPublicationOverlay({ root, output: path.join(root, 'elsewhere') }),
      /direct private/);
    const privateParent = path.join(root, '.artifacts'), other = path.join(root, 'owned-private');
    fs.renameSync(privateParent, other);
    fs.symlinkSync(other, privateParent);
    assert.throws(() => prepareWikiPublicationOverlay({ root, output: path.join(privateParent, 'result') }),
      /Symlink directory rejected/);
    assert.deepEqual(fs.readdirSync(other), []);
  } finally { cleanup(root); }
});
