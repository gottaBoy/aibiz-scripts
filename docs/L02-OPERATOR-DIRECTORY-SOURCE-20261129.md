# Operator Directory Source Correction: 2026-11-29

This record covers the upstream native employee-directory source path and a
private, source-bound correction candidate. It does not claim the candidate was
deployed, that the shared cache was flushed, or that notification delivery
passed.

## 手册要求

`SysOperator` must use the current native employee identity and organization.
An HTTP 200 response with an incomplete list is not successful directory
acceptance, and a failed notification must remain visible to its caller.
Source inspection, a cache test, and a directory GET do not replace complete
notification, authorization, localization, or cleanup acceptance.

## 本地实现观察

The real path is:

1. `SysPersonServiceImpl.create` (lines 92-137) resolves the selected native
   `SysOrganizationalRole`, writes its organization to the person and member
   projection, then calls the base create and initializes `ROLE_USERS`.
   `SysPersonServiceImpl.update` (lines 139-164) already clears
   `ibiz-cloud-clouddata-*--Employee`, but the maintained `create` and `remove`
   methods did not. `remove` is at lines 174-177.
2. `CloudConfUtilRuntimeBase.onGetCodeList(SysOperator)` (lines 103-125) calls
   `getEmployeesByOrg(EmployeeContext.getCurrentMust().getOrgid())` and maps
   `Employee.userId` to `CodeItem.value` and `Employee.personName` to
   `CodeItem.text`.
3. `CloudSaaSUtilRuntimeBase.getEmployeesByOrg` (lines 370-387) caches the result under the
   current employee tenant and an `org` tag. `EBSXCloudSaaSUtilRuntime` calls
   `EmployeeService.selectDefault` with `FIELD_ORGID` (lines 867-886).
4. The `Employee.Default` MySQL model query applies `t1.ENABLE = 1` (lines 4-8) and
   derives `ORGID` from `sys_person.ORGANIZATION_ID` and `ENABLE` from
   `sys_person.ENABLED`. It does not join `sys_member` or organizational-role
   membership.

The source candidate adds the same Employee cache clear used by `update` after
a successful `create` and after `super.remove(et)` returns true. The false
return paths remain unchanged. No notification code, response body, fallback
label, or exception handling was added.

## 当前版本验收证据

The private current directory receipt
`.artifacts/current-operator-directory-20261129-r3/report.private.json`
has SHA-256
`61ede4cd40394420a42eb462244ba5095fad14b2417b5ab4e8c90129f1756343`.
Four normal UI sessions returned 200 with counts 9, 9, 1, and 9; the two
new actors in the selected own organization were absent, while the selected
cross-organization actor was present with its native display name. The browser
and runtime witnesses remained clean, and no business object or role write
occurred.

Using the datasource and schema derived from the running UAA/AllInOne
configuration, the exact read-only `Employee.Default` query returned both
missing own-organization persons as enabled rows. It returned 13 enabled rows
for that organization and one row for the cross-organization organization.
This proves the upstream query includes the actors; the stale
tenant/organization Employee cache is the missing-row boundary. Raw datasource
names, identities, rows, credentials, and SQL output remain in private evidence.

Source bindings in the private candidate report:

| Input | SHA-256 |
| --- | --- |
| `SysPersonServiceImpl.java` | `adbbac30ebf8ed7b41a3f6adaf8a872b0709ca1c2222d4e20b25b5d204680c2a` |
| `CloudConfUtilRuntimeBase.java` | `0536cd2a10d82ad501314a0f07f22fd5dd3348e2fec3f9918ba2eddad4d07781` |
| `CloudSaaSUtilRuntimeBase.java` | `bc35445fcc9b5910213b61e8e730bf830fe33e84b4dab644f3dfe975a0d4b988` |
| `EBSXCloudSaaSUtilRuntime.java` | `84c0c45dbda43bd7f85024ec6dbba811495cb4b91dd9bf9159a695fc60527cce` |
| `Employee.Default` MySQL model | `a02f88cf13c9786124e978c7bb2ed2afa6fb0ff1990b65efc6d6b6f3ea578bd2` |

The private source candidate is
`.artifacts/current-operator-source-20261129-r4/candidate/standalone-uaa/SysPersonServiceImpl.java`
with SHA-256
`4305994dc80d73866e96145906379c5bd1b66d738eb57f2539277dbbc2e21bba`.
The native compile/invocation report SHA-256 is
`caf6d7e2dec5dd0e1e94b3e425d204c75a537f34e1aaf2f6f57bd34b089a8a3b`.
The maintained `standalone-uaa/source` file was not edited.

The current service-hub source commit is
`f80ac183e08ed30cf428c9b59488a38a13cb3726`. The retained AllInOne runtime
image is `sha256:0823e8b5dd2b48f900253ccfc27dbafb4d4ca1b9217881249b58b07c3f203a90`;
the retained UAA image is
`sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c`.
The service-hub `CloudSaaSUtilRuntimeBase.java` working-tree change and the
separate `OperatorCodeListRuntime` scope fix are not used as proof of this
upstream correction.

The focused source contract test passed 5/5:

```sh
node --test scripts/tests/current-operator-source.test.mjs
```

The source candidate and native comparison were generated with:

```sh
node scripts/inspect-current-operator-source.mjs \
  .artifacts/current-operator-source-20261129-r4 --native
```

Both the original and candidate `SysPersonServiceImpl.java` compiled with
`javac --release 17` against the current extracted UAA dependency order
`third-party -> starters -> packages` (267 JARs; private dependency-manifest
SHA-256 `8aed4332be1b72c804b060bd22fab23b4abf1f71c8fae3562a32cbe683644bb6`).
Separate JVMs loaded each compiled class from its own class directory and
invoked the real `create`, `update`, `freeze`/disable, and `remove` methods.
The controlled boundary supplied only reflective DAO, native identity/role,
member-service, Spring self-bean, and cache doubles; it performed no database,
HTTP, shared-cache, Docker, deployment, or actor operation. The old class had
zero create/remove invalidations, while the candidate cleared exactly once
after successful create/remove; false DAO returns and DAO exceptions kept zero
clears, role cleanup preceded remove, update/disable retained one clear, and a
cache exception propagated as `cache-failure`. The private probe records the
class origins, exact command arguments, original/candidate source hashes, JDK
hashes, every dependency hash, and all scenario results.
The disable call exercised the native `freeze` method and status `0` update
path; the DAO double deliberately did not invent a physical `ENABLED` mapping,
so this is not a claim that a deployed disabled row is absent from the
Employee query.

The test suite contains source and harness-contract checks only; it does not
reimplement native lifecycle behavior in JavaScript or count that as native
acceptance. The private `--native` receipt is the evidence for the actual
compiled-class calls.

The focused combined source, directory, and existing operator-cache suite
passed 12/12; `git diff --check` was clean.

The source candidate was generated without Docker lifecycle changes, shared
cache operations, database writes, deployment, or restart:

## 待决策/阻塞

The coordinator must apply and review the candidate in the real UAA source
build, then bind the rebuilt artifact and provider/runtime hashes before any
deployment. After deployment, repeat create/update/disable/remove and
tenant/organization isolation with fresh sessions and verify that notification
errors still return their actual failure output. Until that evidence exists,
`notificationAcceptance=false` and the current directory failure remain open.
