#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const M02_MODEL_ROOT = 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling';
export const M02_ACCESS_SOURCE = 'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/dataentity/security/PSDevCenterDEAccessManager.java';
export const M02_PLUGIN_TAG = 'PSDevCenterDEAccessManager';
export const M02_PLUGIN_CLASS = 'net.ibizsys.modeling.plugin.groovy.security.ScopedPSDevCenterDEAccessManager';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const replaceOnce = (source, original, replacement) => {
  assert.equal(source.split(original).length, 2, `Expected one source association: ${original}`);
  return source.replace(original, replacement);
};

export function buildM02CenterAccessCandidate({ root = workspace } = {}) {
  const paths = [M02_ACCESS_SOURCE, `${M02_MODEL_ROOT}/PSSYSTEM.json`,
    `${M02_MODEL_ROOT}/PSSYSSERVICEAPIS/ModelAPI.json`];
  const bytes = paths.map(file => fs.readFileSync(path.join(root, file)));
  const system = JSON.parse(bytes[1]);
  const api = JSON.parse(bytes[2]);
  const service = api.getPSDEServiceAPIs.filter(row => row.codeName === 'PSDevCenter');
  assert.equal(service.length, 1);
  const methods = service[0].getPSDEServiceAPIMethods.filter(row => row.codeName === 'FetchDefault');
  assert.equal(methods.length, 1, 'Reviewed FetchDefault source must exist before preparing a guard');
  assert.deepEqual([methods[0].dataAccessAction, methods[0].methodType, methods[0].requestMethod,
    methods[0].getPSDEDataSet.id, methods[0].getPSDEServiceAPIMethodReturn.type],
  ['READ', 'FETCH', 'POST', 'Default', 'PAGE']);
  assert.ok(Array.isArray(system.getAllPSSysSFPlugins));
  const registrations = system.getAllPSSysSFPlugins.filter(row =>
    row.pluginCode === M02_PLUGIN_TAG || row.codeName === M02_PLUGIN_TAG);
  assert.ok(registrations.length <= 1, 'Duplicate center access plugin registration');
  const plugin = {
    codeName: M02_PLUGIN_TAG, dynaModelFilePath: `PSSYSSFPLUGINS/${M02_PLUGIN_TAG}.json`,
    name: 'ScopedPSDevCenterDEAccessManager', pluginCode: M02_PLUGIN_TAG,
    pluginType: 'USER', rTObjectName: M02_PLUGIN_CLASS, rTObjectSource: 1,
    runtimeObject: true, _file: true,
  };
  let source = replaceOnce(bytes[0].toString(),
    'package net.ibizsys.modeling.core.dataentity.security;',
    'package net.ibizsys.modeling.plugin.groovy.security;');
  source = replaceOnce(source,
    'public class PSDevCenterDEAccessManager extends DataEntityAccessManagerBase {',
    '@groovy.transform.CompileStatic\nclass ScopedPSDevCenterDEAccessManager extends net.ibizsys.modeling.core.dataentity.security.PSDevCenterDEAccessManager {');
  if (registrations.length === 1) {
    assert.deepEqual(registrations[0], plugin, 'Existing center access plugin descriptor differs');
    const existingSource = fs.readFileSync(path.join(root, M02_MODEL_ROOT,
      `PSSYSSFPLUGINS/${M02_PLUGIN_TAG}.json.txt`));
    assert.equal(existingSource.toString(), source, 'Maintained plugin source differs from the bound manager');
  } else {
    system.getAllPSSysSFPlugins.push(plugin);
  }
  return {
    inputs: paths.map((file, index) => ({ path: file, sha256: hash(bytes[index]) })),
    plugin, source, system,
    status: 'PRIVATE_PATCH_CANDIDATE_NOT_PUBLISHED',
    registrationAlreadyPresent: registrations.length === 1,
    sourceRegistrationChanged: registrations.length === 0,
    changedPaths: ['PSSYSTEM.json', `PSSYSSFPLUGINS/${M02_PLUGIN_TAG}.json.txt`],
    runtimeGates: ['native plugin factory selects the reviewed tag',
      'model reload from exact mounted input with rollback',
      'real authorized FetchDefault nonempty read and client-filter/OR negatives',
      'normal-login developer identity and cross-center/member rejection'],
  };
}

export function writeM02CenterAccessCandidate({ output, root = workspace } = {}) {
  output = path.resolve(output);
  assert.ok(output.startsWith(path.join(root, '.artifacts/m02-center-access-')));
  assert.equal(fs.existsSync(output), false, 'Preserve previous candidates');
  const candidate = buildM02CenterAccessCandidate({ root });
  fs.mkdirSync(path.join(output, 'PSSYSSFPLUGINS'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(output, 'PSSYSTEM.json'),
    `${JSON.stringify(candidate.system, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(path.join(output, `PSSYSSFPLUGINS/${M02_PLUGIN_TAG}.json.txt`),
    candidate.source, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(path.join(output, 'candidate.private.json'),
    `${JSON.stringify({ ...candidate, system: undefined, source: undefined,
      files: candidate.changedPaths.map(file => ({
        path: file, sha256: hash(fs.readFileSync(path.join(output, file))),
      })), sharedChanges: false, dockerOperations: 0, sqlWriteCount: 0,
      completeModelFolder: false }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return candidate;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3, 'Pass one fresh private output directory');
  const result = writeM02CenterAccessCandidate({ output: process.argv[2] });
  console.log(JSON.stringify({ status: result.status, changedPaths: result.changedPaths }));
}
