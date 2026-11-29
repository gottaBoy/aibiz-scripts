# M02 Native Refresh Review

Checkpoint: 2026-11-28, America/Los_Angeles. This review changes no shared model,
JAR, service, account or database. No container is created, pulled or restarted.

## 手册要求

Modeling is an independent native capability. M02 requires authorized
configuration/model operations, real associations, fresh-session readback,
cross-center/root denial and owned cleanup. An app declaration, file hash,
source test or empty HTTP 200 cannot close the parent item.

## 本地实现观察

`87e63432` adds the missing `PSDevCenter.FetchDefault` declaration to maintained
ModelAPI: POST, READ, FETCH, Default dataset, FilterDTO input and DTO PAGE return.
Its existing Default SQL selects six noncredential fields, with no WHERE clause.

The sealed runtime manager implements record checks but inherits an unscoped
parentless search hook. The current dirty maintained manager already adds the
authenticated developer center as a separate root EQ condition, rejects absent
developer/center and non-READ searches, and preserves existing record checks.
That dirty production change is retained without staging or editing it.

`prepare-m02-center-access-candidate.mjs` creates a private two-file overlay:

- `PSSYSTEM.json`: adds only native plugin tag `PSDevCenterDEAccessManager`.
- `PSSYSSFPLUGINS/PSDevCenterDEAccessManager.json.txt`: deterministic transform of
  the reviewed maintained manager into a uniquely named CompileStatic Groovy
  subclass of the sealed manager.

The existing system access-manager factory checks that native entity-specific
plugin tag before its builtin switch. No global access manager is replaced.
The overlay is not a complete model folder or a published candidate.

## 当前版本验收证据

`m02-center-access-execution.mjs` extracts the current provider's embedded
modeling-core JAR and all 495 other dependency JARs. It executes the same real
framework SearchContext probe against three implementations:

| Input | Actual Checks | Result |
| --- | ---: | --- |
| Sealed provider manager | 8 pass / 13 fail | Negative control: required search scope is absent |
| Two freshly compiled maintained manager sources | 21 / 21 pass | Source-hook contract only |
| CompileStatic Groovy overlay against sealed provider | 21 / 21 pass | Candidate-hook contract only |

The checks exercise own/foreign records, admin/member writes, absent developer,
null/empty center, non-READ searches, null input, caller parameter collisions,
and an existing client OR group. The trusted EQ is added as a separate root
condition; original caller conditions remain intact. These are actual production
authorization hooks and real framework DTOs with controlled identities. They do
not execute a database, HTTP dispatch, native plugin factory or normal login.

Receipt:
`.artifacts/m02-center-access-20261128-r4/report.private.json`,
SHA-256 `edc1170be716b8ba75e996afb60b6f90b9cf9dbb8cf2164e47b3d09ce1acef06`.

The independent read-only runtime collector verifies exact host/container
readback and an unchanged container lifecycle:

| Input | SHA-256 |
| --- | --- |
| Mounted ModelAPI | `fa82a0a59c315930448d998f14096cca5c9bb08d0047b5afd69919d2506328ba` |
| Mounted provider | `b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c` |

The actual container uses `LOCALMODE=true` and model path `/app/model`.
The Nacos `__REMOTE__` setting is therefore not treated as the current model
source. The collector stores config hashes/statuses, never config bodies.
It sends no application request and does not introspect JVM object origins.

Receipt:
`.artifacts/m02-runtime-inputs-20261128-r1/report.private.json`,
SHA-256 `a5d3a91c2f054c4e500dc8a48fca9b60a1cc508c12088fbaf114128436c53233`.

Focused Node contracts pass 11/11. JavaScript syntax checks and
`git diff --check` pass. No all-scripts or clean Maven reactor is run.

## 待决策/阻塞

The sealed cloud-core controller and plugin-cloud bytecode both contain the
standard refresh chain:

```text
POST /{systemid}/devops/{method}
  -> ServiceHub.invokeDevOpsAction
  -> HubSysDevOpsUtilRuntimeBase RELOADSYSTEM
  -> reloadSystemRuntime
  -> unregister old deployment runtime, register deployment runtime
```

The direct backend candidate is
`POST /ibizmodeling/devops/reloadsystem` with a normal authenticated privileged
session. It was not requested. Source and sealed annotations establish an
existing entry; they do not prove current HTTP routing or credentials.
The gate accepts actual super/dev authentication or a superuser context.
Container restart is unnecessary, but the operation unloads/re-registers the
whole deployed Modeling runtime and has an interruption/failure window.

Developer identity is separately loaded from authoritative PSDevUser rows for
the trusted current center/login, or the explicit supported employee-role path.
UAA superuser status alone is not developer admin mode. The historical normal
account's native solution Create remains a real 403; it is not bypassed.

The primary agent must review a concrete publish/rollback bundle before refresh:

1. Bind and preserve the full currently mounted model tree and exact provider
   bytes. The two-file overlay must be combined with that exact tree.
2. Review the plugin registration/source and the already mounted ModelAPI
   together. Refreshing only ModelAPI would enable an unscoped sealed search.
3. Verify native plugin construction and reload initialization effects,
   including schema/extension initialization; this review does not claim that
   reload has no persistence effects.
4. Use the standard privileged refresh once, then verify plugin selection,
   exact route/DTO, trusted developer identity, nonempty own-center result,
   client-filter/OR negatives, nonmember/cross-center denial and no forbidden
   persistence effects. Restore the backed-up inputs and refresh on failure.

No native HTTP scope/OR contrast has been executed. M02 stays unaccepted.
No files from this follow-up are staged, committed or pushed.

## Maintained Source Follow-up

The primary agent subsequently authorized the already verified two-file guard
to be stored in the same maintained model source as FetchDefault. The original
PSSYSTEM bytes were first backed up under
`.artifacts/m02-source-guard-20261128-r1/`, original SHA
`3b137c4f97d9c46c20b056676ffc6a9f47a8e013a04c2ae1b39252c1b77f9262`.
Only the narrow plugin registration and external guard source were added:

- PSSYSTEM SHA
  `0600adcfc8bd636fd511aa7836402a401eb84acfc281c1b20c64c42f96e6364f`.
- Guard SHA
  `588aa9030526cc21f4d817d7d74bc6ffea8c10cb632b5dc85d8ad9a767f58ae3`.
- Bound maintained Java input SHA
  `c06decf70615b0c478441fcb23526ea80cec905677c594db7b641eff6f11c5c6`.

The candidate builder now recognizes an exact existing registration, never
duplicates it, and rejects a conflicting descriptor or source body. Existing
dirty Java files are neither edited nor staged by this follow-up.

The current maintained model was copied privately and replayed through the
actual sealed model loader, SysSFPluginRuntime, Groovy compiler and
SystemAccessManagerBase factory. All 5 native-factory/public-manager checks pass,
including client OR/parameter collision and missing-developer denial.
The complete 17,200-file source inventory remains stable. Receipt:
`.artifacts/m02-native-factory-20261128-r5/report.private.json`,
SHA `81090677e399f254ed70ab496acdbef521871ea7a584cf78a066a631055e03d7`.
The current-source and Groovy hook probes each pass 21/21, with the sealed
manager's 13 failures retained as the negative control, in
`.artifacts/m02-center-access-20261128-r5/`.

The container's mounted model/guard/API file hashes match these maintained
inputs; the provider JAR remains unchanged. No RELOADSYSTEM, process/container
restart, SQL or application HTTP request is issued. This makes the model inputs
coherent for a future reviewed reload, but does not prove a current JVM
registration, real-account provenance, HTTP or complete M02 acceptance.
