import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildM02CenterAccessCandidate, M02_ACCESS_SOURCE, M02_MODEL_ROOT, M02_PLUGIN_CLASS, M02_PLUGIN_TAG,
} from '../prepare-m02-center-access-candidate.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = relative => fs.readFileSync(path.join(workspace, relative), 'utf8');

test('center guard candidate preserves the native manager plugin registration idempotently', () => {
  const before = JSON.parse(read(`${M02_MODEL_ROOT}/PSSYSTEM.json`));
  const candidate = buildM02CenterAccessCandidate();
  assert.equal(candidate.status, 'PRIVATE_PATCH_CANDIDATE_NOT_PUBLISHED');
  assert.deepEqual(candidate.changedPaths,
    ['PSSYSTEM.json', 'PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt']);
  const original = before.getAllPSSysSFPlugins.filter(row => row.pluginCode === M02_PLUGIN_TAG);
  assert.ok(original.length <= 1);
  assert.equal(candidate.registrationAlreadyPresent, original.length === 1);
  assert.equal(candidate.system.getAllPSSysSFPlugins.length,
    before.getAllPSSysSFPlugins.length + (original.length ? 0 : 1));
  const added = candidate.system.getAllPSSysSFPlugins.find(row => row.pluginCode === M02_PLUGIN_TAG);
  assert.equal(added.pluginCode, M02_PLUGIN_TAG);
  assert.equal(added.codeName, M02_PLUGIN_TAG);
  assert.equal(added.rTObjectName, M02_PLUGIN_CLASS);
  assert.equal(added.rTObjectSource, 1);
  assert.equal(added.runtimeObject, true);
  assert.equal(added._file, true);
  const expected = structuredClone(before);
  expected.getAllPSSysSFPlugins = expected.getAllPSSysSFPlugins
    .filter(row => row.pluginCode !== M02_PLUGIN_TAG);
  const actual = structuredClone(candidate.system);
  actual.getAllPSSysSFPlugins = actual.getAllPSSysSFPlugins
    .filter(row => row.pluginCode !== M02_PLUGIN_TAG);
  assert.deepEqual(actual, expected);
});

test('dynamic guard uses the reviewed production body without replacing other access managers', () => {
  const candidate = buildM02CenterAccessCandidate();
  const restoredSource = candidate.source
    .replace('package net.ibizsys.modeling.plugin.groovy.security;',
      'package net.ibizsys.modeling.core.dataentity.security;')
    .replace('@groovy.transform.CompileStatic\nclass ScopedPSDevCenterDEAccessManager extends net.ibizsys.modeling.core.dataentity.security.PSDevCenterDEAccessManager {',
      'public class PSDevCenterDEAccessManager extends DataEntityAccessManagerBase {');
  assert.equal(restoredSource, read(M02_ACCESS_SOURCE));
  assert.equal(candidate.system.getAllPSSysSFPlugins.filter(row =>
    row.pluginCode === 'GLOBAL_ACCESSMANAGER').length, 1);
  assert.equal(candidate.runtimeGates.includes('native plugin factory selects the reviewed tag'), true);
});

test('candidate preparation retains source hashes and makes no workspace changes', () => {
  const paths = [M02_ACCESS_SOURCE, `${M02_MODEL_ROOT}/PSSYSTEM.json`,
    `${M02_MODEL_ROOT}/PSSYSSERVICEAPIS/ModelAPI.json`];
  const before = paths.map(read);
  const candidate = buildM02CenterAccessCandidate();
  assert.deepEqual(candidate.inputs.map(row => row.path), paths);
  assert.ok(candidate.inputs.every(row => /^[a-f0-9]{64}$/.test(row.sha256)));
  assert.deepEqual(paths.map(read), before);
});

test('repeated candidate preparation never duplicates the maintained guard', () => {
  const first = buildM02CenterAccessCandidate();
  const second = buildM02CenterAccessCandidate();
  assert.deepEqual(first.system, second.system);
  assert.equal(first.source, second.source);
  assert.equal(first.system.getAllPSSysSFPlugins.filter(row =>
    row.pluginCode === M02_PLUGIN_TAG || row.codeName === M02_PLUGIN_TAG).length, 1);
  if (first.registrationAlreadyPresent) {
    assert.equal(first.sourceRegistrationChanged, false);
    assert.equal(first.source, read(`${M02_MODEL_ROOT}/PSSYSSFPLUGINS/${M02_PLUGIN_TAG}.json.txt`));
  }
});

for (const [name, mutate, expected] of [
  ['duplicate manager registration', (system) => {
    system.getAllPSSysSFPlugins.push(structuredClone(system.getAllPSSysSFPlugins
      .find(row => row.pluginCode === M02_PLUGIN_TAG)));
  }, /Duplicate center access plugin/],
  ['changed plugin class', (system) => {
    system.getAllPSSysSFPlugins.find(row => row.pluginCode === M02_PLUGIN_TAG).rTObjectName = 'WrongClass';
  }, /descriptor differs/],
]) {
  test(`candidate refuses ${name} without overwriting maintained input`, t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aibiz-m02-guard-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    for (const file of [M02_ACCESS_SOURCE, `${M02_MODEL_ROOT}/PSSYSTEM.json`,
      `${M02_MODEL_ROOT}/PSSYSSERVICEAPIS/ModelAPI.json`,
      `${M02_MODEL_ROOT}/PSSYSSFPLUGINS/${M02_PLUGIN_TAG}.json.txt`]) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.copyFileSync(path.join(workspace, file), path.join(root, file));
    }
    const file = path.join(root, M02_MODEL_ROOT, 'PSSYSTEM.json');
    const system = JSON.parse(fs.readFileSync(file, 'utf8'));
    mutate(system);
    fs.writeFileSync(file, JSON.stringify(system));
    const before = fs.readFileSync(file);
    assert.throws(() => buildM02CenterAccessCandidate({ root }), expected);
    assert.deepEqual(fs.readFileSync(file), before);
  });
}
