import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inspectNativeScopedAdminContract,
  sourceContractFacts,
  syntheticPlan,
  validateScopedAdminProvisioningPlan,
} from '../inspect-native-scoped-admin-contract.mjs';

test('native source contract has no supported restricted organization administrator role', () => {
  const report = inspectNativeScopedAdminContract();
  assert.equal(report.status, 'blocked-no-supported-scoped-role');
  assert.equal(report.supportedScopedRole, false);
  assert.equal(report.provisioning.writePrepared, false);
  assert.equal(report.provisioning.writeExecuted, false);
  assert.ok(report.provisioning.reasons.includes('no-native-role-contains-organization-scope'));
  assert.ok(report.provisioning.reasons.includes(
    'owner-transfer-denial-has-no-native-UAA-route-contract'));
});

test('organization and member routes retain broad native guards or explicit unguarded gaps', () => {
  const { routes } = sourceContractFacts();
  assert.equal(routes.organizationUpdate.guardPresent, true);
  assert.equal(routes.organizationCreate.guardPresent, true);
  assert.equal(routes.memberCreate.guardPresent, true);
  assert.equal(routes.memberUpdate.guardPresent, true);
  assert.equal(routes.organizationGet.guard, null);
  assert.equal(routes.organizationAll.guard, null);
  assert.equal(routes.organizationGet.guardPresent, true);
  assert.equal(routes.organizationAll.guardPresent, true);
});

test('DTO and native data layers keep tenant, organization and person identifiers distinct', () => {
  const source = sourceContractFacts();
  for (const key of ['organizationDto', 'memberDto', 'organizationalRoleDto', 'roleDto',
    'grantedAuthorityDto']) {
    assert.deepEqual(source.dtoFields[key].absent, []);
  }
  assert.equal(source.role.organizationField, false);
  assert.equal(source.member.persistedOrganizationField, false);
  assert.equal(source.member.mapperProjectsOrganizationId, true);
});

test('native role authorities distinguish application roles from global super roles', () => {
  const source = sourceContractFacts();
  assert.deepEqual(source.nativeRoles.map(role => role.authority), [
    'ROLE_USERS',
    'ROLE_<SYSTEM>_USERS',
    'ROLE_<SYSTEM>_ADMIN',
    'ROLE_SUPERADMIN',
    'ROLE_APIUSERS',
  ]);
  assert.deepEqual(source.declaredButUnconsumedOrgAdmin.map(item => item.token), [
    'ORGADMIN',
    'SRFORGADMIN',
    'ORGADMIN',
  ]);
  assert.equal(source.permissionEvaluator.superUserBypass, true);
  assert.equal(source.permissionEvaluator.defaultPermissionValidation, 'disabled');
});

test('the maintained UAA permission registry declares all/createman, not curorg', () => {
  const source = sourceContractFacts();
  assert.ok(source.permissionRegistry.declaredScopeCodes.includes('all'));
  assert.ok(source.permissionRegistry.declaredScopeCodes.includes('createman'));
  assert.equal(source.permissionRegistry.supportsCurOrgScope, false);
  for (const entity of source.permissionRegistry.entities) {
    assert.ok(entity.operations.length > 0);
    for (const operation of entity.operations) {
      assert.ok(!operation.scopes.includes('curorg'));
    }
  }
});

test('synthetic ORGADMIN and arbitrary curorg grants fail closed', () => {
  const baseline = syntheticPlan();
  const synthetic = validateScopedAdminProvisioningPlan({
    ...baseline,
    roles: [{ authority: 'ORGADMIN', dc: baseline.identity.dc }],
  });
  assert.equal(synthetic.status, 'rejected');
  assert.ok(synthetic.reasons.includes('ORGADMIN-is-not-a-native-UAA-role'));

  const curOrg = validateScopedAdminProvisioningPlan({
    ...baseline,
    permissions: [{ authority: 'uaa-SysMember-Update-curorg' }],
  });
  assert.equal(curOrg.status, 'rejected');
  assert.ok(curOrg.reasons.includes(
    'curorg-scope-is-not-declared-for-UAA-permission-registry'));
});

test('global super roles, all permissions, role organization fields and tenant confusion are rejected', () => {
  const baseline = syntheticPlan();
  for (const mutate of [
    plan => ({ ...plan, roles: [{ authority: 'ROLE_SUPERADMIN', dc: plan.identity.dc }] }),
    plan => ({ ...plan, permissions: [{ authority: 'uaa-SysMember-Update-all' }] }),
    plan => ({ ...plan, roles: [{ authority: 'ROLE_USERS', dc: plan.identity.dc,
      organizationId: plan.identity.organizationId }] }),
    plan => ({ ...plan, roles: [{ authority: 'ROLE_USERS', dc: 'foreign-tenant-hash' }] }),
  ]) {
    const result = validateScopedAdminProvisioningPlan(mutate(baseline));
    assert.equal(result.status, 'rejected');
    assert.ok(result.reasons.length > 0);
  }
});

test('missing native identity is rejected before a provisioning plan can be evaluated', () => {
  const baseline = syntheticPlan();
  for (const field of ['uid', 'personId', 'dc', 'organizationId']) {
    const identity = { ...baseline.identity, [field]: '' };
    assert.throws(() => validateScopedAdminProvisioningPlan({ ...baseline, identity }));
  }
  assert.throws(() => validateScopedAdminProvisioningPlan({
    ...baseline,
    identity: { ...baseline.identity, personId: 'different-person-hash' },
  }));
  assert.throws(() => validateScopedAdminProvisioningPlan({
    ...baseline,
    identity: { ...baseline.identity, dc: baseline.identity.organizationId },
  }));
});

test('role revocation, tenant confusion and owner-transfer controls are explicit', () => {
  const baseline = syntheticPlan();
  const expectedReasons = new Map([
    ['missing-identity-denied', 'missing-identity-negative-control-required'],
    ['role-revocation-denied', 'role-revocation-negative-control-required'],
    ['tenant-organization-confusion-denied',
      'tenant-organization-confusion-negative-control-required'],
    ['owner-transfer-denied', 'owner-transfer-negative-control-required'],
  ]);
  for (const [control, expectedReason] of expectedReasons) {
    const result = validateScopedAdminProvisioningPlan({
      ...baseline,
      negativeControls: baseline.negativeControls.filter(item => item !== control),
    });
    assert.equal(result.status, 'rejected');
    assert.ok(result.reasons.includes(expectedReason));
  }
});

test('source inputs are hashed and no credential or runtime write path is part of the report', () => {
  const report = inspectNativeScopedAdminContract();
  assert.equal(report.writes.accountCreation, false);
  assert.equal(report.writes.roleGrant, false);
  assert.equal(report.writes.permissionMutation, false);
  assert.equal(report.writes.businessDataCreation, false);
  assert.ok(report.source.sourceInputs.length >= 20);
  for (const input of report.source.sourceInputs) {
    assert.match(input.sha256, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(input.path, /password|token|secret/i);
  }
});
