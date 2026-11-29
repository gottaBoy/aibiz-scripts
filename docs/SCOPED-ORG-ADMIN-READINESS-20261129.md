# Restricted Organization Administrator Readiness: 2026-11-29

This record advances F06/B03 only through a source-bound native contract check.
It does not create an account, grant a role, mutate a permission, create business
data, or change a running service.

## 手册要求

The management guide requires one organization owner, separately assigned
organization administrators, and distinct organization, team, resource, and
global scopes. A sub-product or object administrator must not acquire implicit
organization administration. Direct API checks must accompany UI checks, and
role revocation, cross-organization access, owner transfer, and cache/session
effects require fresh authenticated readback.

The required restricted administrator contract is therefore:

1. Read and write only the assigned own organization.
2. Deny a foreign organization, unrelated global administration, and owner
   transfer.
3. Reject missing identity, tenant/DC versus organization confusion, and a
   revoked role without a persisted side effect.
4. Derive UID/person, employee tenant (`srfdcid`), native organization, and
   selected application context from declared native responses. No identity,
   person, DC, or impersonation headers may be injected.

## 本地实现观察

The maintained native UAA source currently exposes these role semantics:

- `ROLE_USERS` is the automatically assigned native UAA user role.
- `ROLE_<SYSTEM>_USERS` and `ROLE_<SYSTEM>_ADMIN` are generated per deploy
  system.
- `ROLE_SUPERADMIN` and `ROLE_APIUSERS` are global super/API bypass roles.
- `SysRole` has `dc`, `authority`, `deploySystemId`, and `groupScope`, but no
  organization identifier. `SysOrganizationalRole.organizationId` scopes a
  user-group record; it does not scope a system role's authorities.
- `ORGADMIN`, `SRFORGADMIN`, and the `ORGADMIN` model enum are declared in
  workflow/session/model sources, but no current UAA authorization path
  consumes them as a restricted organization administrator role.

The authorization path has additional gaps that prevent a complete native
contract today:

- `AuthPermissionEvaluator` defaults `ibiz.enablePermissionValid` to `false`;
  with that default, `hasPermission` accepts without evaluating a scope.
- The generic evaluator recognizes a `curorg` authority suffix and
  `AuthenticationUser.getCurOrgIds()`, but the maintained UAA permission
  registry declares only scopes such as `all` and `createman` for the
  organization/member APIs. It does not declare `curorg`.
- `SysOrganization` get-by-id and all-list routes have no
  `@PreAuthorize` guard in the current source. Guarded writes use
  `ROLE_SUPERADMIN`, `uaa-...-all`, or generic `hasPermission`.
- Super/API roles bypass role-authority expansion and add organization
  administrator member projections for root/child organizations. That is
  global behavior and cannot represent a restricted administrator.
- `SYS_MEMBER` stores the organizational-role link; its mapper projects
  `organization_id` through joined organizational-role data. The persisted
  member DTO and a system role are not an independent organization-scope
  binding.

## 当前版本验收证据

The reusable source validator and focused tests are:

- [`scripts/inspect-native-scoped-admin-contract.mjs`](/home/my/workspace/ainfra/aibiz/scripts/inspect-native-scoped-admin-contract.mjs)
- [`scripts/tests/native-scoped-admin-contract.test.mjs`](/home/my/workspace/ainfra/aibiz/scripts/tests/native-scoped-admin-contract.test.mjs)

The focused run passed 10/10 tests:

```text
node --test scripts/tests/native-scoped-admin-contract.test.mjs
```

The validator is fail-closed. Its synthetic fixture uses fixed, non-production
hash-like identifiers and refuses:

- `ROLE_SUPERADMIN`, `ROLE_APIUSERS`, and any `-all` permission;
- a synthetic `ORGADMIN` role or `groupScope`;
- arbitrary `uaa-...-curorg` grants absent from the native permission registry;
- an organization field on `SYS_ROLE`;
- a role whose declared DC differs from the declared native tenant;
- a plan missing explicit identity, revocation, tenant/organization
  confusion, or owner-transfer negative controls.

The current result is `blocked-no-supported-scoped-role`. The validator found
that owner-transfer denial has no native UAA route contract and that no native
role contains an organization scope. It records `writePrepared=false` and
`writeExecuted=false`; no runtime HTTP grant or business data probe was run.
That boundary is intentional because no narrow supported provisioning plan has
been reviewed and the task forbids account/role/permission mutations.

Source bindings inspected by the validator include:

- UAA routes: `AbstractSysOrganizationResource`,
  `AbstractSysMemberResource`, `AbstractSysOrganizationalRoleResource`,
  `AbstractSysRoleResource`, `AbstractSysRoleMemberResource`, and
  `AbstractSysPermissionResource`.
- Permission logic: `AuthPermissionEvaluator`,
  `AbstractPermissionEvaluator`, `AuthUserServiceImpl`, and
  `OAuth2AuthorizeService`.
- Native role creation/loading: `SysPersonServiceImpl`,
  `SysDeploySystemServiceImpl`, and `SysRoleServiceImpl`.
- DTOs: `SysOrganizationDTO`, `SysMemberDTO`,
  `SysOrganizationalRoleDTO`, `SysRoleDTO`, and
  `SysGrantedAuthorityDTO`.
- Data binding: `SysMemberMapper.xml`, `SysRole.java`,
  `SysOrganizationalRole.java`, and the maintained UAA
  `permission/resource.json`.
- Declared but unconsumed role vocabulary:
  `ibiz-runtime/.../UserSessionKeys.java`,
  `ibiz-runtime/.../WFRoleTypes.java`, and
  `ibiz-model/.../PSModelEnums.java`.

The command-line report can be written to a new private `.artifacts` file with
`node scripts/inspect-native-scoped-admin-contract.mjs --output
.artifacts/<fresh-private-report>.json`. Source input hashes, if needed for a
review receipt, remain in that private report.

## 待决策/阻塞

No supported native restricted organization administrator exists in the
maintained source contract, so assigning a product administrator, a named
group, `ORGADMIN`, or a UAA super role would be a synthetic or over-broad
substitute and is rejected.

The minimal real implementation owner is the native UAA authorization owner,
with the PLM runtime owner collaborating on the organization data-range bridge:

1. Add an explicit organization-scoped role/authority binding keyed by the
   actual native organization ID, with declared DTO/API semantics.
2. Guard organization read/list paths as well as writes, define owner transfer
   denial, and ensure foreign/global operations fail before persistence.
3. Propagate revocation to fresh sessions/cache and verify
   `srfdcid`/organization/person mappings from native responses.
4. Bridge the reviewed scope to PLM data-range enforcement in
   `DataEntityAccessManager`/`UAADEAuthority` only after the UAA contract is
   implemented and reviewed.

After that implementation is reviewed, a fresh native fixture may be
provisioned under the existing actor cleanup and rollback discipline. Until
then F06 and B03 remain partial.
