import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  allowedActions,
  baselineManifest,
  candidatePatches,
  compileAndExecuteCandidate,
  executeScopedAdminMatrix,
  forbiddenActions,
  prepareCandidate,
} from '../prepare-native-scoped-admin-source-candidate.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const privateOutput = () => resolve(root, '.artifacts',
  `native-scoped-admin-candidate-test-${randomUUID()}`);
const hash = path => createHash('sha256').update(fs.readFileSync(path)).digest('hex');

test('candidate binds the existing native role-member organization column and reconstructed provenance', () => {
  const baseline = baselineManifest(root);
  assert.equal(baseline.provenance.classification,
    'independently-reconstructed-compatible-candidate-not-authenticated-original');
  assert.equal(baseline.provenance.selectedBuild.path.includes('.artifacts'), true);
  assert.ok(baseline.sourceHashes.roleMemberDomain.sha256.match(/^[a-f0-9]{64}$/));
  assert.ok(baseline.sourceHashes.roleMemberMapper.sha256.match(/^[a-f0-9]{64}$/));
  assert.ok(candidatePatches().some(patch => patch.path.endsWith('AuthPermissionEvaluator.java')));
  assert.ok(candidatePatches().some(patch => patch.path.endsWith('AuthUserServiceImpl.java')));
});

test('private candidate preparation applies deterministic native hook and guard patches', () => {
  const output = privateOutput();
  const before = {
    evaluator: hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java')),
    authUser: hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java')),
  };
  try {
    const receipt = prepareCandidate({ root, output });
    assert.equal(receipt.status, 'candidate-private-not-deployed');
    assert.equal(receipt.writes.productionSource, false);
    assert.equal(receipt.persistence.source, 'SYS_ROLE_MEMBER.ORGANIZATION_ID');
    assert.equal(receipt.persistence.newMigrationRequired, true);
    assert.equal(receipt.persistence.schemaEvidence.modelHasEnabled, true);
    assert.equal(receipt.persistence.schemaEvidence.physicalHasEnabled, false);
    assert.match(receipt.persistence.migrationPlan, /private cloned schema/);
    assert.equal(receipt.ownerTransfer.status, 'blocked');
    assert.equal(receipt.runtimeClassExecution.status, 'not-run');
    assert.ok(fs.existsSync(join(output, 'source', 'uaa-user/src/main/java/cn/ibizlab/util/security/ScopedOrganizationAdminPolicy.java')));
    const candidateEvaluator = join(output, 'source', 'uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java');
    const candidateText = fs.readFileSync(candidateEvaluator, 'utf8');
    assert.match(candidateText, /ScopedOrganizationAdminPolicy/);
    assert.match(candidateText, /scopedOrganizationAdminPolicy\.allows/);
    assert.equal(before.evaluator, hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java')));
    assert.equal(before.authUser, hash(join(root, 'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java')));
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

test('candidate matrix executes old and new native decisions across required controls', () => {
  const matrix = executeScopedAdminMatrix();
  assert.equal(matrix.status, 'candidate-matrix-passed');
  assert.equal(matrix.runtimeClassExecution, false);
  assert.equal(matrix.results.length, 13);
  for (const result of matrix.results) assert.equal(result.pass, true, result.name);
  const foreign = matrix.results.find(result => result.name === 'foreign-read');
  assert.equal(foreign.legacy, true);
  assert.equal(foreign.candidate, false);
  const owner = matrix.results.find(result => result.name === 'owner-transfer');
  assert.equal(owner.candidate, false);
  const revoked = matrix.results.find(result => result.name === 'same-token-revocation');
  assert.equal(revoked.candidate, false);
});

test('candidate permission vocabulary is explicit and excludes global authority bypasses', () => {
  assert.ok(allowedActions.includes('SysOrganization-Update'));
  assert.ok(allowedActions.includes('SysRoleMember-Create'));
  assert.ok(forbiddenActions.includes('SysRole-Create'));
  assert.ok(forbiddenActions.includes('SysPermission-Create'));
  assert.ok(!allowedActions.some(action => action.startsWith('SysRole-')));
  assert.ok(!allowedActions.some(action => action.startsWith('SysPermission-')));
});

test('candidate output is deterministic and never writes source or runtime files', () => {
  const first = privateOutput();
  const second = privateOutput();
  try {
    const a = prepareCandidate({ root, output: first });
    const b = prepareCandidate({ root, output: second });
    assert.deepEqual(a.patchResults.map(item => [item.path, item.afterSha256]),
      b.patchResults.map(item => [item.path, item.afterSha256]));
    assert.deepEqual(a.sourceHashes, b.sourceHashes);
    assert.equal(a.writes.runtime, false);
    assert.equal(a.writes.database, false);
    assert.equal(a.writes.docker, false);
    assert.equal(a.writes.sharedConfig, false);
  } finally {
    fs.rmSync(first, { recursive: true, force: true });
    fs.rmSync(second, { recursive: true, force: true });
  }
});

test('sealed JDK compiles and executes the actual candidate evaluator, role loader, and guards', () => {
  const output = privateOutput();
  try {
    prepareCandidate({ root, output });
    const execution = compileAndExecuteCandidate({ root, output });
    assert.equal(execution.status, 'candidate-java-runtime-passed');
    assert.equal(execution.runtimeClassExecution, 'passed');
    assert.equal(execution.compile.status, 0);
    assert.equal(execution.harnessCompile.status, 0);
    assert.match(execution.execution.stdout, /evaluator=pass/);
    assert.match(execution.execution.stdout, /role-loader=pass/);
    assert.match(execution.execution.stdout, /guards=pass/);
    assert.match(execution.runtime.classpathIndexSha256, /^[a-f0-9]{64}$/);
    assert.ok(execution.runtime.entries.length > 200);
    assert.ok(execution.classpathOrder.some(path => path.endsWith('uaa-user-2.0.0-SNAPSHOT.jar')));
    assert.ok(execution.classpathOrder.some(path => path.endsWith('uaa-core-2.0.0-SNAPSHOT.jar')));
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});
