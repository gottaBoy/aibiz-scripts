# M02 Current Identity And Recovery Readiness

Checkpoint: 2026-11-29, America/New_York.

## Manual Requirements

M02 requires native configuration/model CRUD through real developer identities,
persisted associations/readback, foreign-center/root rejection and owned
cleanup. A global superuser flag, an empty dataset, source tests or a current
disk backup does not close the parent.

## Local Implementation Observations

The center manager refuses center CREATE/DELETE. Developer CREATE uses
`PSDCResourceDEAccessManager` and delegates to center UPDATE; that operation
requires an existing developer with admin mode for the matching center.
Global UAA superuser/DevOps authority does not supply that identity. No superuser
bypass or database bootstrap was added.

Employee tenant comes from `Employee.getSrfdcid()` through
`EmployeeContext.setTenant()`. It is independent from organization ID and the
UAA self response's optional `dc`. The final physical probe uses this run's
native Modeling `appdata.context.srfdcid`, not the selected organization ID.
The sealed modeling manager's tenant/login compatibility mapping is separately
verified from bytecode, with both dependency JARs read back from the current
provider.

The old deployment entrypoint creates initial centers through a task RPC using
an asserted operation identity and imports SQL. It was not executed and is not
an established normal-authenticated provisioning channel for this acceptance.
No currently authorized center-admin account or supported authenticated
bootstrap operation has been established by this review.

## Current Version Evidence

Normal login and original native organization selection succeed. Native self
returns `super_user=1`, `api_user=0` and `ROLE_SUPERADMIN`. The same normal session
reaches readonly `POST /ibizmodeling/devops/getsysteminfo` with HTTP 200.
`loadeddate` is `2026-11-22 11:38:09`; the native response supplies no timezone.
This metadata does not prove which complete model bytes remain loaded in JVM
memory.

A retained ordinary member independently logs in normally. Native self confirms
that it is not a superuser. After native organization selection, the same
readonly DevOps route returns HTTP 500, `SystemGatewayException`, code 1.
Expected HTTP 403 is not satisfied. The separate handler source fix is not
treated as deployed HTTP success.

Final identity receipt:
`.artifacts/m02-current-authority-20261129-r7/report.private.json`,
SHA-256 `e3a1a02de6ddfa9ff86e09f40f60af1bf11838bde75ad90a2454c1ac240e6ab7`.

The final exact physical probe verifies current DEFAULT model/datasource
bindings, actual table/column metadata, and the authoritative
PSDEVUSER -> PSDEVUSEROBJ center association join. It performs two read-only
transactions and returns counts only:

| Exact Current Prerequisite | First Read | Second Read |
| --- | ---: | ---: |
| Native employee tenant's mapped center | 0 | 0 |
| Native mapped login joined to that center | 0 | 0 |
| Same exact developer with admin mode | 0 | 0 |

No business rows, passwords or identity IDs are published. These counts cover
the exact native current tenant/login namespace, not every center or account.
They do not prove that no other legitimate center administrator exists.

Final physical receipt:
`.artifacts/m02-current-developer-physical-20261129-r4/report.private.json`,
SHA-256 `571199db69aa523748b41fa9dad5f861673e61ad7d2754ef84a19a26c9b955fc`.
Earlier physical r1-r3 inputs did not bind the native employee tenant and are
not acceptance evidence. They remain unchanged.

The complete current disk backup contains 17,200 model files, 233,396,432 bytes,
all empty directories and original ownership/mode metadata. Two source
inventories agree and every copied file's bytes are verified. It also preserves
the complete 325,037,966-byte provider, private container inspect and current
Nacos configuration responses. Config bodies stay private.

Provider SHA-256:
`b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c`.
Model manifest SHA-256:
`0dcfa9da13d8f3b9d449957f73f2cbceee08a31f3cb3008adfbdbe730506c4b6`.

Final backup receipt:
`.artifacts/m02-current-input-backup-20261129-r3/report.private.json`,
SHA-256 `33ba1c3402585825b0f23e38243f1909599ef1a1386cd1aa99c23f483c5e4b4a`.
The preserved r2 attempt stopped on Docker mount-array ordering; independently
sorted full mount objects are identical. The tool now compares canonical mount
order and has a negative control for an actual changed mount source.

Compared with the November 22 disk observation, the model adds the narrow
center guard and changes only PSSYSTEM, ModelAPI and the reviewed M01 current
person query. No model file is removed. The November 22 observation explicitly
was not atomic or frozen, so neither it nor this current backup establishes an
old loaded-memory recovery point.

All final probes retain the same containers, images, lifecycle and mounted
inputs. No reload, restart, Docker create/pull, network mutation, configuration
write, SQL write, role grant or native CREATE occurs.

## Pending Decisions And Blockers

The current shared Modeling runtime was not reloaded. The concrete maintained
source refresh chain has these effects:

1. RELOADSYSTEM unregisters the old deployment before registering the new one.
   A registration failure can leave the deployment unavailable.
2. Registration initializes the runtime and re-registers data sources. Schema
   synchronization is gated by deployment `updatedbschema`, the service-hub
   switch, the adapter and each database runtime's flags. The sealed provider's
   auto profile supplies a master deployment with `updatedbschema: true`.
   Actual loaded effective settings have not been introspected, so zero schema
   writes are not established.
3. Registration calls `installData`, defaulting to DEFAULT unless explicitly
   FALSE. SystemRuntime dispatches to module, message-template and utility
   installation hooks. The current model has an EXTENSION module and seven
   utility components. Not all dynamically selected installation hooks have
   been executed against a recovery fixture.
4. Runtime start installs applications, AI factories and test projects when
   declared, then processes system merges/extensions. The current container
   declares extension false and local model mode; that does not establish
   that all initialization hooks are free of persistence effects.
5. Current disk bytes can be restored from the backup. The previous JVM's
   complete loaded model is not recovered by that operation. A database
   recovery point is also required before any initializer with persistent
   writes can be approved.

The provisioning gate therefore remains: establish a supported authenticated
initialization/configuration channel or a legitimately configured center
administrator, preserve the current domain restrictions, and rerun native
developer/context/CRUD acceptance. The reload gate separately requires an
approved loaded-model recovery basis and initialization/database recovery plan.
An authorized read-only DevOps request is not authorization to bypass either
gate.

Focused verification: 9/9 tests pass across the three new test files. They cover
unrecorded lifecycle/classpath drift, tenant/organization confusion, metadata
versus loaded bytes, changed backup bytes, symlinks, mount reordering versus
actual mount changes, SQL identity escaping and prerequisite classifications.
JavaScript syntax checks and scoped diff whitespace checks pass. No full scripts
suite or new environment is started. M02 remains unaccepted.
