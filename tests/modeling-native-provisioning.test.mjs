import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { initializerSource, modelRoot, nativeProvisioningContract, normalizeRuntimeMounts,
  validateProvisioningOutput, workspace }
  from '../modeling-native-provisioning-candidate.mjs';

test('first-center provisioning cannot be confused with an existing public center Create', () => {
  const contract = nativeProvisioningContract();
  assert.equal(contract.centerCreatePublished, false);
  assert.equal(contract.newInitializerDeployed, false);
  assert.deepEqual(contract.entities.PSDevCenter.methods.map(row => row.name),
    ['Get', 'Update', 'FetchDefault']);
});

test('existing-account binding uses the declared CreateEx and real storage inheritance', () => {
  const contract = nativeProvisioningContract();
  assert.equal(contract.developerCreateExDeclared, true);
  assert.equal(contract.developerCreateExCreatesEmployee, false);
  assert.equal(contract.inheritedDeveloperObjectType, 'USER');
  assert.equal(contract.entities.PSDevUser.methods.find(row => row.name === 'CreateEx').access, 'CREATE');
});

test('solution root and membership follow their own declared native actions', () => {
  const contract = nativeProvisioningContract();
  for (const name of ['PSDevSln', 'PSDevSlnSys', 'PSDevSlnUser']) {
    assert.ok(contract.entities[name].methods.some(row =>
      row.name === 'Create' && row.method === 'POST' && row.access === 'CREATE'));
  }
  assert.equal(contract.nativeCRUDViewerAcceptance, false);
});

test('native Create hooks do not wrap the deliberately separate CreateEx action', () => {
  const hook = fs.readFileSync(path.join(workspace, modelRoot,
    'PSSYSSFPLUGINS/CloudRTSysUtilRuntime.json.txt'), 'utf8');
  assert.match(hook, /registerDEActionLogicRuntimeIf\(PSModels\.PSDEVUSER, DEActions\.CREATE,/);
  assert.match(hook, /empDERuntime\.create\(empEntity\)/);
  assert.doesNotMatch(hook, /registerDEActionLogicRuntimeIf\([^;]*CREATEEX/i);
});

test('candidate model has one explicit initializer declaration and no business HTTP endpoint', () => {
  const model = JSON.parse(fs.readFileSync(new URL('../fixtures/ModelingNativeProvisioningModel.json', import.meta.url)));
  assert.equal(model.getAllPSSysUtils.length, 1);
  assert.equal(model.getAllPSSysSFPlugins.length, 1);
  assert.equal(model.getAllPSSysSFPlugins[0].rTObjectName,
    'net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningSysUtilRuntime');
  assert.equal(model.getAllPSSysServiceAPIs, undefined);
});

test('candidate compiles the maintained utility without a separate fixture implementation', () => {
  const maintained = fs.readFileSync(path.join(workspace, initializerSource), 'utf8');
  assert.match(maintained, /package net\.ibizsys\.modeling\.core\.sysutil;/);
  assert.match(maintained, /class ModelingNativeProvisioningSysUtilRuntime extends SysUtilRuntimeBase/);
  assert.equal(fs.existsSync(new URL('../fixtures/ModelingNativeProvisioningInitializer.java', import.meta.url)), false);
});

test('runtime mount comparison ignores list order and preserves every mount property', () => {
  const mounts = [
    { Destination: '/provider.jar', Source: '/owned/provider.jar', RW: false, Propagation: 'rprivate' },
    { Destination: '/app/model', Source: '/owned/model', RW: false, Propagation: 'rprivate' },
  ];
  const original = structuredClone(mounts);
  const ordered = normalizeRuntimeMounts(mounts);
  assert.deepEqual(ordered, normalizeRuntimeMounts([...mounts].reverse()));
  assert.deepEqual(mounts, original);
  for (const [key, value] of [['Source', '/foreign/model'], ['RW', true], ['Propagation', 'shared']]) {
    const changed = structuredClone(mounts);
    changed[1][key] = value;
    assert.notDeepEqual(ordered, normalizeRuntimeMounts(changed));
  }
  assert.throws(() => normalizeRuntimeMounts([mounts[0], mounts[0]]), /Duplicate/);
  assert.throws(() => normalizeRuntimeMounts([{ Destination: 'relative' }]));
});

test('output guard rejects foreign directories, traversal and reused output', () => {
  assert.throws(() => validateProvisioningOutput('/tmp/modeling-native-provisioning-foreign'));
  assert.throws(() => validateProvisioningOutput('.artifacts/native-modeling-other'));
  assert.throws(() => validateProvisioningOutput('.artifacts/modeling-native-provisioning-a/../foreign'));
  const existing = fs.mkdtempSync(path.join(workspace, '.artifacts/modeling-native-provisioning-test-'));
  try { assert.throws(() => validateProvisioningOutput(existing)); }
  finally { fs.rmdirSync(existing); }
  assert.equal(validateProvisioningOutput('.artifacts/modeling-native-provisioning-test-unused-999999'),
    path.join(workspace, '.artifacts/modeling-native-provisioning-test-unused-999999'));
});
