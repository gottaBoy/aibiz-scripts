#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const sourcePaths = {
  organizationResource:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysOrganizationResource.java',
  memberResource:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysMemberResource.java',
  organizationalRoleResource:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysOrganizationalRoleResource.java',
  roleResource:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysRoleResource.java',
  roleMemberResource:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysRoleMemberResource.java',
  permissionResource:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysPermissionResource.java',
  permissionEvaluator:
    'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java',
  abstractPermissionEvaluator:
    'standalone-uaa/starters/ibizlab-boot-starter-data/src/main/java/cn/ibizlab/util/service/AbstractPermissionEvaluator.java',
  authUserService:
    'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java',
  oauthAuthorize:
    'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/oauth2/service/impl/OAuth2AuthorizeService.java',
  personService:
    'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/ad/service/impl/SysPersonServiceImpl.java',
  deploySystemService:
    'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/system/service/impl/SysDeploySystemServiceImpl.java',
  roleService:
    'standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authorization/service/impl/SysRoleServiceImpl.java',
  roleDomain:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/core/authorization/domain/SysRole.java',
  organizationalRoleDomain:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/core/ad/domain/SysOrganizationalRole.java',
  memberDomain:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/core/ad/domain/SysMember.java',
  memberMapper:
    'standalone-uaa/source/uaa-core/src/main/resources/mapper/ad/SysMember/SysMemberMapper.xml',
  roleTypes:
    'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/wf/WFRoleTypes.java',
  sessionKeys:
    'ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/security/UserSessionKeys.java',
  modelEnums:
    'ibiz-service-hub/libs/ibiz-model/src/main/java/net/ibizsys/model/PSModelEnums.java',
  permissionRegistry: 'standalone-uaa/source/uaa-core/src/main/resources/permission/resource.json',
  organizationDto: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/dto/SysOrganizationDTO.java',
  memberDto: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/dto/SysMemberDTO.java',
  organizationalRoleDto:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/dto/SysOrganizationalRoleDTO.java',
  roleDto: 'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/dto/SysRoleDTO.java',
  grantedAuthorityDto:
    'standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/dto/SysGrantedAuthorityDTO.java',
};

const requiredRouteChecks = [
  {
    key: 'organizationUpdate',
    source: 'organizationResource',
    marker: '@PutMapping({"sys_organizations/{id}"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysOrganization-Update-all')",
  },
  {
    key: 'organizationCreate',
    source: 'organizationResource',
    marker: '@PostMapping({"sys_organizations", "sys_organizations"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysOrganization-Create-all')",
  },
  {
    key: 'organizationGet',
    source: 'organizationResource',
    marker: '@GetMapping({"sys_organizations/{id}"})',
    guard: null,
  },
  {
    key: 'organizationAll',
    source: 'organizationResource',
    marker: '@PostMapping({"sys_organizations/all"})',
    guard: null,
  },
  {
    key: 'memberCreate',
    source: 'memberResource',
    marker: '@PostMapping({"sys_members", "sys_members"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysMember-Create-all')",
  },
  {
    key: 'memberGet',
    source: 'memberResource',
    marker: '@GetMapping({"sys_members/{id}"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysMember-Get-all')",
  },
  {
    key: 'memberUpdate',
    source: 'memberResource',
    marker: '@PutMapping({"sys_members/{id}"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysMember-Update-all')",
  },
  {
    key: 'organizationalRoleAuth',
    source: 'organizationalRoleResource',
    marker: '@PostMapping({"sys_organizational_roles/{id}/roleauth"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysOrganizationalRole-RoleAuth-all')",
  },
  {
    key: 'rolePermissionAuth',
    source: 'roleResource',
    marker: '@PostMapping({"sys_roles/{id}/permissionauth"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysRole-PermissionAuth-all')",
  },
  {
    key: 'rolePersonAuth',
    source: 'roleResource',
    marker: '@PostMapping({"sys_roles/{id}/personauth"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysRole-PersonAuth-all')",
  },
  {
    key: 'roleMemberCreate',
    source: 'roleMemberResource',
    marker: '@PostMapping({"sys_role_members", "sys_role_members"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysRoleMember-Create-all')",
  },
  {
    key: 'permissionCreate',
    source: 'permissionResource',
    marker: '@PostMapping({"sys_permissions", "sys_permissions"})',
    guard: "hasAnyAuthority('ROLE_SUPERADMIN','uaa-SysPermission-Create-all')",
  },
];

const expectedDtoFields = {
  organizationDto: [
    'id', 'organizationName', 'dc', 'parentId', 'organizationNumber',
  ],
  memberDto: [
    'id', 'dc', 'organizationalRoleId', 'organizationId', 'personId',
  ],
  organizationalRoleDto: [
    'id', 'dc', 'organizationalUnitId', 'departmentId', 'organizationId',
  ],
  roleDto: [
    'id', 'dc', 'authority', 'deploySystemId', 'groupScope',
  ],
  grantedAuthorityDto: [
    'id', 'dc', 'roleId', 'authority', 'permissionType',
  ],
};

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function readText(root, relativePath) {
  return fs.readFileSync(join(root, relativePath), 'utf8');
}

function lineOf(text, marker) {
  const index = text.indexOf(marker);
  return index < 0 ? null : text.slice(0, index).split('\n').length;
}

function sourceInputs(root) {
  return Object.entries(sourcePaths).map(([key, path]) => {
    const bytes = fs.readFileSync(join(root, path));
    return { key, path, sha256: sha256(bytes) };
  });
}

function javaFields(text) {
  return [...text.matchAll(/\bprivate\s+(?:static\s+final\s+)?[\w<>, ?\[\].]+\s+(\w+)\s*;/g)]
    .map(match => match[1]);
}

function parseRouteMarker(text, marker, guard) {
  const markerAt = text.indexOf(marker);
  assert.ok(markerAt >= 0, `Native route marker is missing: ${marker}`);
  const before = text.slice(Math.max(0, markerAt - 2_000), markerAt);
  const guardAt = guard ? before.lastIndexOf('@PreAuthorize') : -1;
  const nearestMethod = before.lastIndexOf('public ResponseEntity');
  const scopedBeforeMethod = nearestMethod >= 0 ? before.slice(nearestMethod) : before;
  return {
    marker,
    line: lineOf(text, marker),
    guard,
    guardPresent: guard ? scopedBeforeMethod.includes(guard) : !scopedBeforeMethod.includes('@PreAuthorize'),
  };
}

function permissionRegistryFacts(root) {
  const registry = JSON.parse(readText(root, sourcePaths.permissionRegistry));
  const apis = Array.isArray(registry.apis) ? registry.apis : [];
  const byCodeName = name => apis.find(api => api.code_name === name);
  const selected = ['SysOrganization', 'SysMember', 'SysOrganizationalRole', 'SysRole']
    .map(codeName => {
      const api = byCodeName(codeName);
      assert.ok(api, `UAA permission registry API is missing: ${codeName}`);
      return {
        codeName,
        basePath: api.base_path,
        operations: api.operations.map(operation => ({
          codeName: operation.code_name,
          path: operation.path,
          scopes: (operation.scopes ?? []).map(scope => scope.code_name ?? null),
        })),
      };
    });
  return {
    sourcePath: sourcePaths.permissionRegistry,
    entities: selected,
    declaredScopeCodes: [...new Set(selected.flatMap(api =>
      api.operations.flatMap(operation => operation.scopes)))].filter(Boolean).sort(),
    supportsCurOrgScope: selected.some(api =>
      api.operations.some(operation => operation.scopes.includes('curorg'))),
  };
}

function sourceContractFacts(root = workspace) {
  const text = Object.fromEntries(Object.entries(sourcePaths)
    .map(([key, path]) => [key, readText(root, path)]));

  const routes = Object.fromEntries(requiredRouteChecks.map(check => [
    check.key,
    parseRouteMarker(text[check.source], check.marker, check.guard),
  ]));
  for (const [key, route] of Object.entries(routes)) {
    assert.equal(route.guardPresent, true, `Route source contract changed: ${key}`);
  }

  const dtoFields = Object.fromEntries(Object.entries(expectedDtoFields).map(([key, expected]) => {
    const actual = javaFields(text[key]);
    return [key, {
      expected,
      present: expected.filter(field => actual.includes(field)),
      absent: expected.filter(field => !actual.includes(field)),
    }];
  }));
  for (const [key, fields] of Object.entries(dtoFields)) {
    assert.deepEqual(fields.absent, [], `Native DTO contract changed: ${key}`);
  }

  const roleFields = javaFields(text.roleDomain);
  assert.ok(roleFields.includes('dc'));
  assert.ok(roleFields.includes('authority'));
  assert.ok(roleFields.includes('deploySystemId'));
  assert.ok(roleFields.includes('groupScope'));
  assert.ok(!roleFields.includes('organizationId'),
    'A system role must not silently gain an organization scope field');

  const registry = permissionRegistryFacts(root);
  assert.ok(registry.declaredScopeCodes.includes('all'));
  assert.ok(registry.declaredScopeCodes.includes('createman'));
  assert.equal(registry.supportsCurOrgScope, false);

  assert.match(text.permissionEvaluator, /ibiz\.enablePermissionValid:false/);
  assert.match(text.permissionEvaluator, /authenticationUser\.isSuperUser\(\)/);
  assert.match(text.abstractPermissionEvaluator, /authority\.endsWith\("curorg"\)/);
  assert.match(text.abstractPermissionEvaluator, /authenticationUser\.getCurOrgIds\(\)/);
  assert.match(text.authUserService, /if \(superUser\)/);
  assert.match(text.authUserService, /setOrganizationalRoleName\(/);
  assert.match(text.authUserService, /getId\(\) \+ "-admin"/);
  assert.match(text.oauthAuthorize, /ROLE_SUPERADMIN/);
  assert.match(text.oauthAuthorize, /ROLE_APIUSERS/);
  assert.match(text.oauthAuthorize, /!superUser/);
  assert.match(text.personService, /ROLE_USERS/);
  assert.match(text.deploySystemService, /ROLE_%1\$s_USERS/);
  assert.match(text.deploySystemService, /ROLE_%1\$s_ADMIN/);
  assert.match(text.roleService, /ROLE_SUPERADMIN/);
  assert.match(text.roleService, /ROLE_APIUSERS/);
  assert.match(text.roleTypes, /ORGADMIN/);
  assert.match(text.sessionKeys, /ORGADMIN\s*=\s*"SRFORGADMIN"/);
  assert.match(text.modelEnums, /ORGADMIN\("ORGADMIN"/);
  assert.match(text.memberMapper, /t11\.`ORGANIZATION_ID`/);
  assert.match(text.memberMapper, /SYS_MEMBER/);

  return {
    routes,
    dtoFields,
    role: {
      fields: roleFields.filter(field => ['dc', 'authority', 'deploySystemId', 'groupScope'].includes(field)),
      organizationField: false,
    },
    member: {
      persistedOrganizationField: false,
      mapperProjectsOrganizationId: true,
    },
    permissionEvaluator: {
      defaultPermissionValidation: 'disabled',
      superUserBypass: true,
      genericCurOrgSuffixRecognized: true,
      curOrgIdsConsumed: true,
    },
    nativeRoles: [
      {
        authority: 'ROLE_USERS',
        scope: 'native UAA default user role',
        sourcePath: sourcePaths.personService,
      },
      {
        authority: 'ROLE_<SYSTEM>_USERS',
        scope: 'deploy-system user role',
        sourcePath: sourcePaths.deploySystemService,
      },
      {
        authority: 'ROLE_<SYSTEM>_ADMIN',
        scope: 'deploy-system administrator role',
        sourcePath: sourcePaths.deploySystemService,
      },
      {
        authority: 'ROLE_SUPERADMIN',
        scope: 'global super-user bypass',
        sourcePath: sourcePaths.oauthAuthorize,
      },
      {
        authority: 'ROLE_APIUSERS',
        scope: 'global API/super-user bypass',
        sourcePath: sourcePaths.oauthAuthorize,
      },
    ],
    declaredButUnconsumedOrgAdmin: [
      { token: 'ORGADMIN', sourcePath: sourcePaths.roleTypes, kind: 'workflow role type' },
      { token: 'SRFORGADMIN', sourcePath: sourcePaths.sessionKeys, kind: 'session key constant' },
      { token: 'ORGADMIN', sourcePath: sourcePaths.modelEnums, kind: 'model enum' },
    ],
    permissionRegistry: registry,
    sourceInputs: sourceInputs(root),
  };
}

function assertIdentity(identity) {
  assert.ok(identity && typeof identity === 'object', 'Native identity is required');
  for (const field of ['uid', 'personId', 'dc', 'organizationId']) {
    assert.equal(typeof identity[field], 'string', `Native identity ${field} is required`);
    assert.ok(identity[field].length > 0, `Native identity ${field} must not be empty`);
  }
  assert.equal(identity.uid, identity.personId,
    'Provisioning must use the declared native UID/person ID equality');
  assert.notEqual(identity.dc, identity.organizationId,
    'Tenant/DC and organization IDs are distinct native layers');
}

function validateScopedAdminProvisioningPlan(plan, source = sourceContractFacts()) {
  assert.ok(plan && typeof plan === 'object', 'Provisioning plan is required');
  assertIdentity(plan.identity);
  assert.equal(plan.writePrepared, false, 'No role grant may be prepared by this validator');
  assert.equal(plan.writeExecuted, false, 'No role grant may be executed by this validator');
  assert.ok(Array.isArray(plan.roles), 'Role candidates must be explicit');
  assert.ok(Array.isArray(plan.permissions), 'Permission candidates must be explicit');
  assert.ok(Array.isArray(plan.negativeControls), 'Negative controls must be explicit');

  const reasons = [];
  const authorities = [
    ...plan.roles.map(role => role.authority),
    ...plan.permissions.map(permission => permission.authority),
  ].filter(Boolean);
  if (authorities.some(authority => ['ROLE_SUPERADMIN', 'ROLE_APIUSERS'].includes(authority))) {
    reasons.push('global-super-or-api-role-is-forbidden');
  }
  if (authorities.some(authority => /-all$/.test(authority))) {
    reasons.push('global-all-permission-is-forbidden');
  }
  if (plan.roles.some(role => role.authority === 'ORGADMIN' || role.groupScope === 'ORGADMIN')) {
    reasons.push('ORGADMIN-is-not-a-native-UAA-role');
  }
  if (plan.permissions.some(permission => /-curorg(?:$|-)/.test(permission.authority))) {
    reasons.push('curorg-scope-is-not-declared-for-UAA-permission-registry');
  }
  if (plan.roles.some(role => role.organizationId)) {
    reasons.push('SYS_ROLE-has-no-organizationId-scope-field');
  }
  if (plan.roles.some(role => role.dc && role.dc !== plan.identity.dc)) {
    reasons.push('role-tenant-does-not-match-declared-native-dc');
  }
  if (plan.negativeControls.some(control => control === 'owner-transfer-denied')) {
    reasons.push('owner-transfer-denial-has-no-native-UAA-route-contract');
  }
  if (!plan.negativeControls.includes('owner-transfer-denied')) {
    reasons.push('owner-transfer-negative-control-required');
  }
  if (!plan.negativeControls.includes('missing-identity-denied')) {
    reasons.push('missing-identity-negative-control-required');
  }
  if (!plan.negativeControls.includes('role-revocation-denied')) {
    reasons.push('role-revocation-negative-control-required');
  }
  if (!plan.negativeControls.includes('tenant-organization-confusion-denied')) {
    reasons.push('tenant-organization-confusion-negative-control-required');
  }
  reasons.push('no-native-role-contains-organization-scope');

  const hardRejectReasons = new Set([
    'global-super-or-api-role-is-forbidden',
    'global-all-permission-is-forbidden',
    'ORGADMIN-is-not-a-native-UAA-role',
    'curorg-scope-is-not-declared-for-UAA-permission-registry',
    'SYS_ROLE-has-no-organizationId-scope-field',
    'role-tenant-does-not-match-declared-native-dc',
    'missing-identity-negative-control-required',
    'role-revocation-negative-control-required',
    'tenant-organization-confusion-negative-control-required',
    'owner-transfer-negative-control-required',
  ]);

  return {
    contract: 'native-scoped-organization-admin-provisioning-plan-v1',
    status: reasons.some(reason => hardRejectReasons.has(reason))
      ? 'rejected' : 'blocked-no-supported-scoped-role',
    supported: false,
    reasons,
    sourceContract: {
      roleFields: source.role,
      declaredPermissionScopes: source.permissionRegistry.declaredScopeCodes,
      defaultPermissionValidation: source.permissionEvaluator.defaultPermissionValidation,
    },
    writePrepared: false,
    writeExecuted: false,
    rollback: {
      requiredBeforeAnyFutureGrant: [
        'record-native-role-and-permission rows before grant',
        'remove only exact role/member/authority rows created by the reviewed plan',
        're-login after revocation and independently read native identity/permissions',
      ],
    },
  };
}

function syntheticPlan(overrides = {}) {
  return {
    identity: {
      uid: 'synthetic-user-hash',
      personId: 'synthetic-user-hash',
      dc: 'synthetic-tenant-hash',
      organizationId: 'synthetic-organization-hash',
    },
    roles: [{ authority: 'ROLE_USERS', dc: 'synthetic-tenant-hash' }],
    permissions: [],
    negativeControls: [
      'missing-identity-denied',
      'role-revocation-denied',
      'tenant-organization-confusion-denied',
      'owner-transfer-denied',
    ],
    writePrepared: false,
    writeExecuted: false,
    ...overrides,
  };
}

function inspectNativeScopedAdminContract({ root = workspace, plan = syntheticPlan() } = {}) {
  const source = sourceContractFacts(root);
  const provisioning = validateScopedAdminProvisioningPlan(plan, source);
  return {
    contract: 'native-scoped-organization-admin-contract-v1',
    status: provisioning.status,
    supportedScopedRole: false,
    source,
    provisioning,
    requiredNativeAcceptance: [
      'own-organization read/write using actual declared native identity and organization context',
      'foreign-organization read/write denial with independent persisted readback',
      'owner-transfer denial with owner row unchanged',
      'unrelated global administration denial',
      'missing identity, role revocation, and tenant/organization confusion denial',
    ],
    implementationOwner: {
      uaaAuthorization: [
        sourcePaths.permissionEvaluator,
        sourcePaths.abstractPermissionEvaluator,
        sourcePaths.authUserService,
        sourcePaths.oauthAuthorize,
        sourcePaths.organizationResource,
        sourcePaths.memberResource,
        sourcePaths.organizationalRoleResource,
        sourcePaths.roleResource,
        sourcePaths.permissionRegistry,
      ],
      plmRuntimeScopeBridge: [
        'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/dataentity/security/DataEntityAccessManager.java',
        'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/security/UAADEAuthority.java',
      ],
    },
    writes: {
      accountCreation: false,
      roleGrant: false,
      permissionMutation: false,
      businessDataCreation: false,
    },
  };
}

export {
  inspectNativeScopedAdminContract,
  sourceContractFacts,
  validateScopedAdminProvisioningPlan,
  syntheticPlan,
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: {
      output: { type: 'string' },
    },
  });
  const report = inspectNativeScopedAdminContract();
  if (values.output) {
    const output = resolve(values.output);
    assert.equal(dirname(output), join(workspace, '.artifacts'),
      'Private evidence must remain under .artifacts');
    fs.mkdirSync(dirname(output), { recursive: true, mode: 0o700 });
    fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  }
  console.log(JSON.stringify({
    status: report.status,
    supportedScopedRole: report.supportedScopedRole,
    writes: report.writes,
    sourceInputs: report.source.sourceInputs.length,
    reasons: report.provisioning.reasons,
  }, null, 2));
}
