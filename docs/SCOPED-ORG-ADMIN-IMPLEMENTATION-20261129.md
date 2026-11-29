# Restricted Organization Administration Candidate: 2026-11-29

This document records a private, source-bound implementation candidate after
the coordinator approved the narrow UAA boundary. It does not claim that the
running UAA or PLM services have changed: production source, database, account
roles, cache, Docker, shared configuration, and deployment remain untouched.

## 手册要求

The native contract must bind the administrator to one actual organization,
preserve tenant/DC and Person identity, deny foreign and global operations,
deny owner transfer, and reject malformed or forged associations. A normal
organization member or product administrator is not an administrator grant.
Revocation must be observable by the same token on a fresh authorization check.

The candidate therefore requires one direct native role-member binding:

- `member_type = inetOrgPerson`
- `member_uid =` the declared native Person ID
- `role_authority = ROLE_UAA_ORGADMIN`
- `organization_id =` the declared native organization ID
- `dc =` the declared native tenant/DC
- `enabled = 1`

The binding is read from the existing `SYS_ROLE_MEMBER.ORGANIZATION_ID` column.
The authoritative UAA model declares `SYS_ROLE_MEMBER.ENABLED`, but the
retained read-only physical schema snapshot does not contain that column. A
private clone rehearsal now adds the model-declared `INT(11) NULL` column,
verifies metadata and logical restore, and removes the clone before returning;
the shared schema remains unchanged. The organization scope is enforced by
the evaluator and target checks, not by the role name or a hidden menu.

Owner transfer remains blocked. The current `SYS_ORGANIZATION` model has no
owner field or owner-transfer route, so there is no authoritative owner record
to guard or verify.

## 本地实现观察

The native reconstructed source has an existing organization binding seam that
the previous readiness audit did not use as an authorization contract:

- `SYS_ROLE_MEMBER.ORGANIZATION_ID` is present in the maintained DB scheme,
  `SysRoleMember`, `SysRoleMemberDTO`, mapper result maps, and native model.
- The authoritative model declares `ENABLED`, while the retained physical
  `00-schema-only.sql` snapshot proves that `SYS_ROLE_MEMBER` currently lacks
  it. The private migration receipt proves the cloned `INT(11) NULL` column
  and logical restore; the shared schema is not changed.
- `SysRoleMemberMapper.xml` already projects `ORGANIZATION_ID` and filters
  navigation by session `srforgid`.
- `AuthUserServiceImpl` currently asks `listRolesByUserId` for role IDs and
  treats those IDs as globally applicable. The candidate filters organization
  bound rows by the selected Person organization while retaining unscoped
  legacy role rows.
- The existing evaluator has a permissive default and no organization binding
  check. The candidate treats `ROLE_UAA_ORGADMIN` as a restricted principal:
  every permission path is intercepted before the permissive fallback, and
  missing `orgadmin` grants, forbidden global actions, super/API assignments,
  missing identity, tenant mismatch, target mismatch, forged Person/member
  associations, disabled bindings, and revoked bindings fail closed.
- The candidate resolves persisted organization/person/member/role-member
  targets through native services before comparing organization and optional DC
  values. A request-supplied organization field alone does not establish
  authorization.

The candidate does not add `ORGADMIN` to UAA role vocabulary. It adds an
explicit permission registry scope `orgadmin` only for the reviewed
organization/member/person/role-member operation set, while leaving role,
permission, deploy-system, and global administration operations forbidden.

## 当前版本验收证据

The exclusive candidate implementation and tests are:

- [`scripts/prepare-native-scoped-admin-source-candidate.mjs`](/home/my/workspace/ainfra/aibiz/scripts/prepare-native-scoped-admin-source-candidate.mjs)
- [`scripts/tests/native-scoped-admin-source-candidate.test.mjs`](/home/my/workspace/ainfra/aibiz/scripts/tests/native-scoped-admin-source-candidate.test.mjs)

The focused candidate suite passes 6/6:

```text
node --test scripts/tests/native-scoped-admin-source-candidate.test.mjs
```

The preparation command writes only a new private `.artifacts` directory:

```text
node scripts/prepare-native-scoped-admin-source-candidate.mjs \
  --output .artifacts/<fresh-private-candidate>
```

It verifies the reconstructed `standalone-uaa/provenance.json`, records exact
input hashes, applies deterministic source anchors, and emits:

- `ScopedOrganizationAdminPolicy.java`
- evaluator integration
- organization and role-member read/list guards
- organization-filtered role loading
- enabled-state mapping for `SYS_ROLE_MEMBER`
- reviewed `orgadmin` permission registry entries
- `candidate-manifest.json`
- `matrix.json`

The old/new source-bound execution matrix covers:

- own organization read, member create/update/remove: old `true`, candidate
  `true`;
- foreign organization read/update: old `true`, candidate `false`;
- global role creation: candidate `false`;
- owner transfer: candidate `false` and remains blocked by missing owner model;
- other tenant, missing identity, malformed identity, and forged Person/member
  association: candidate `false`;
- same-token revocation (`enabled=0`): candidate `false`;
- disabled binding: candidate `false`.

The matrix executes the candidate contract against deterministic native row
fixtures and records old/new decisions; it does not create an account or
modify a real binding.

The candidate now compiles and executes with the sealed JDK at
`.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk`:

- candidate production classes compile with Java 8 source/target settings;
- the harness executes the actual candidate `AuthPermissionEvaluator`,
  `AuthUserServiceImpl`, `ScopedOrganizationAdminPolicy`, and resource
  annotations;
- evaluator, role-loader, and resource-guard checks all pass;
- classpath order is recorded in the private `java-execution.json`, beginning
  with candidate classes and then the current UAA outer classes, current
  `uaa-user`/`uaa-core` bytes, and the exact `BOOT-INF/classpath.idx` dependency
  order from `runtime-jars/ibizlab-uaa-api.jar`.

The class execution is still a private candidate run. It does not deploy the
candidate or grant a real role, and it does not establish live HTTP acceptance.

## 待决策/阻塞

The next integration owner must review these exact candidate source paths
before any production patch or role grant:

- `standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/util/security/ScopedOrganizationAdminPolicy.java`
- `standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/util/security/AuthPermissionEvaluator.java`
- `standalone-uaa/source/uaa-user/src/main/java/cn/ibizlab/core/authentication/service/impl/AuthUserServiceImpl.java`
- `standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysOrganizationResource.java`
- `standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysRoleMemberResource.java`
- `standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysOrganizationalRoleResource.java`
- `standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/rest/AbstractSysPersonResource.java`
- `standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/core/authorization/domain/SysRoleMember.java`
- `standalone-uaa/source/uaa-core/src/main/java/cn/ibizlab/api/dto/SysRoleMemberDTO.java`
- `standalone-uaa/source/uaa-core/src/main/resources/mapper/authorization/SysRoleMember/SysRoleMemberMapper.xml`
- `standalone-uaa/source/uaa-core/src/main/resources/permission/resource.json`

The existing `SYS_ROLE_MEMBER.ORGANIZATION_ID` column needs no new table, but
the enabled-state mismatch requires a private cloned-schema migration before
real HTTP. The migration must add `SYS_ROLE_MEMBER.ENABLED` from the
authoritative model, rebuild/verify mapper metadata for MySQL and every
supported DB branch, and retain a clone rollback. Rollback would remove only
the exact direct role member row, role, and granted-authority rows created by a
reviewed run, then verify same-token denial and fresh-login denial; no shared
role or existing membership may be changed.

The candidate cannot close F06/B03 until the owning team supplies an
authoritative owner model and runs the native HTTP matrix with a real reviewed
account, exact binding, same-token revocation, and cleanup receipt. PLM
`DataEntityAccessManager` and
`UAADEAuthority` remain the downstream integration boundary and were not
modified in this round.
