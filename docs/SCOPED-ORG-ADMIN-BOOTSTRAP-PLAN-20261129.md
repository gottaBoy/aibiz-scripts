# Scoped Administrator Native Bootstrap Plan: 2026-11-29

## 手册要求

The [administration guide](manual/ADMIN-INTEGRATION-METRICS.md) requires a
single organization owner and explicitly assigned organization administrators.
The native global bootstrap administrator is neither an organization owner
nor evidence of restricted organization administration. F06/B03 and their
existing acceptance gates remain open.

This follow-up inspects retained inputs and prepares a bounded plan. It does
not start UAA/MySQL/Redis, create an account or role, execute HTTP, or change
shared resources. Existing scoped-admin implementation, migration and HTTP
receipts remain separate evidence.

## 本地实现观察

There is a real source-declared native bootstrap path:

- `uaa-core/.../util/config/LiquibaseConfiguration.java` is conditional on
  `spring.liquibase.enabled`, defaults that condition to enabled, and selects
  `classpath:liquibase/master.xml` only when
  `spring.datasource.isSyncDBSchema=true`. Otherwise it selects `empty.xml`.
  It uses the injected `DataSource`, sets contexts
  `development,test,production`, and reads
  `spring.datasource.defaultSchema` with the default `public`.
- The sealed master includes the complete `liquibase/changelog/` directory.
  Its initial `20231201040231_changelog.xml` contains nine guarded changesets
  defining the organization, department, organizational group, Person,
  membership, deployment system, two roles and a direct native super-role
  binding. Their associations match without inventing IDs or credentials.
- The first Person seed contains a declared literal password. Native
  `AuthUserServiceImpl.loadUserByUsername` reads `SYS_PERSON`, rejects
  `STATUS="0"`, and transforms passwords shorter than 64 characters when
  storage mode is `sm3`. The native SM3 encoder accepts that declared literal
  after encoding and rejects a wrong password. No plaintext was inferred from
  either of the two other opaque password seeds.
- `AuthResourceImpl.v7login` exposes normal `POST /v7/login`, with native DTO
  properties `loginname`, `password` and optional `dc`. The initial root Person
  and binding omit DC; the Person also omits STATUS. This is declared legacy
  root behavior, not a malformed synthetic tenant fixture. Candidate root
  compatibility still needs native login and role-loading verification.
- The full master declares three Person seeds. Some later role grants require
  both `IBZROLE` and a `SYS_ROLE` view. The retained standalone schema has a
  `SYS_ROLE` table, so those branches cannot be assumed to grant anything.
  `MARK_RAN` records skipped changesets and is not proof of inserted rows.

The retained configuration has Liquibase and schema synchronization disabled.
The previous HTTP runner also disables them. An unsuccessful login without
initialization therefore did not establish the absence of a bootstrap path.

The retained schema-only snapshot has the initial seed columns in all eight
required tables, but omits their native primary keys. In particular,
`20231201040229_changelog.xml` adds
`FK_SYS_ROLE_MEMBER_ROLE_ID` referencing `SYS_ROLE.ID` before the initial seed.
The snapshot has no declared key for that reference. Direct replay of the
complete master on that DDL must stop at the metadata gate; no MySQL failure
from this follow-up is being claimed. The snapshot also omits
`SYS_ROLE_MEMBER.ENABLED`, whose reviewed clone migration remains necessary.

No prior top-level directory matching the existing owned HTTP/schema runner
prefixes remains available. The probe inventories matching visible processes
without connecting to any database. Its conclusions concern the sealed inputs
and schema snapshot, not a new read of a retained running clone.

## 当前版本验收证据

New files:

- [Read-only inspector and plan validator](../plan-owned-scoped-admin-bootstrap.mjs)
- [Focused tests](../tests/plan-owned-scoped-admin-bootstrap.test.mjs)

The inspector binds all 266 dependency JARs byte-for-byte to the current
AllInOne archive and preserves its `BOOT-INF/classpath.idx` order. All 452
retained JDK manifest files match. It compares 19 native Liquibase XML
resources and the native role-member mapper with maintained inputs, records
native class/source hashes, and retains native configuration/loader bytecode
disassembly privately. Retained MySQL/Redis binary hashes match the existing
owned-stack receipt; they are not started. The inspector and embedded probe
source hashes are recorded too. The maintained tree remains classified as a
reconstruction; matching resource bytes do not authenticate its Java source.

The read-only JVM runs inside bwrap with an unshared network, PID and mount
namespace, a read-only host filesystem, private temporary files and only its
fresh evidence directory writable. Its heap is bounded to 512 MiB and its
command timeout to 90 seconds. This is a parser probe, not proof that a future
service stack satisfies aggregate disk/cgroup/socket isolation requirements.

Actual native execution in this follow-up comprises:

- Liquibase 4.8 parsing of all 56 current changesets;
- the thirteen initial seed-association and state checks;
- the sealed native password encoder and wrong-password negative control;
- current UAA Druid MySQL AST parsing of the retained schema;
- native offline MySQL generation and current Druid syntax parsing of 319
  statements, without JDBC execution or SQL-precondition evaluation.

The native declarations create the required tables and order the role
primary key, role-member foreign key and initial seed correctly for an empty
schema. That is the plan's selected initialization strategy. The existing
snapshot is retained as a drift reference and is not silently imported or
repaired. Offline generation/parsing does not prove MySQL will execute every
branch successfully.

The validator rejects partial graphs, changed dependencies/resources, invented
credential origins, table/view ambiguity, absent seed columns, inconsistent
constraint readiness, SQL generation failures, manual seed SQL, connection
overrides, identity headers, shared targets, unrelated schemas, unsupported
databases, expanded budgets and execution requests. It rejects existing output
directories and preserves successful and failed receipts.

Validation commands:

```text
node --test scripts/tests/plan-owned-scoped-admin-bootstrap.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
node scripts/plan-owned-scoped-admin-bootstrap.mjs --output .artifacts/scoped-admin-bootstrap-plan-20261129-r4
git -C scripts diff --check
```

The six focused tests and ten manual-reference tests pass. The focused suite
executes one read-only native JVM probe and retains its fresh private output.
The standalone receipt is
`.artifacts/scoped-admin-bootstrap-plan-20261129-r4/report.private.json`;
its adjacent native evidence, plan, bytecode and raw command receipts remain
private. Earlier failed/read-only receipts are retained unchanged.

## 待决策/阻塞

The bounded next rehearsal is:

1. Prove a single fresh owned namespace/datadir, strict socket and mount
   allowlists, cgroup limits of 2 GiB/200% CPU, an aggregate 2 GiB disk quota,
   no external networking and exact cleanup. A per-file `LimitFSIZE` is not an
   aggregate disk quota.
2. Create only an empty private UAA schema. Verify that no application tables,
   identity rows, prior Liquibase ledger or fallback/shared data source can
   affect initialization. Select this native schema lane explicitly instead
   of rerunning the weakened retained dump.
3. Enable the native Liquibase configuration and schema-sync property against
   that private primary/dynamic DataSource. Set the exact private schema;
   do not rely on `public` or an auto-configuration changelog override.
   Run the complete hash-bound master unchanged.
4. Read back the execution ledger and all declared seed associations. Apply
   the reviewed nullable `ENABLED INT` clone migration, compare physical
   metadata with native declarations and verify backup/restore. Preserve the
   native root DC omissions; do not add identity/DC/person headers.
5. Seal the owned bootstrap and rollback evidence. A later HTTP phase must
   use the declared seed credential in memory through normal native login,
   and must stop on any real startup or authentication failure.

No Liquibase rollback is assumed: teardown removes only proven owned
processes/datadir after sealing evidence. No shared rollback is necessary.

Still unexecuted: database initialization and SQL preconditions, normal login,
actual Spring method-security proxies, role provisioning and physical denial
readback. The earlier candidate review defects involving requested update
associations, member/role resolution, disabled/DC filtering, all-authority
bypasses and scoped lists are unchanged. Owner transfer and downstream PLM
authorization remain independent open gates. No restricted role has been
accepted or granted.
