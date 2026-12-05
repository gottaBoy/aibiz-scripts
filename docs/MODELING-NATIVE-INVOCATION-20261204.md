# Modeling Native Invocation Inputs

Historical checkpoint: December 4, 2026.
Latest own-session observation: `2026-12-04T19:29:12.173Z` through
`2026-12-04T19:29:12.734Z`, absolute UTC.
Earlier config/disk observation: `2026-12-04T19:09:00.102Z` through
`2026-12-04T19:09:00.665Z`, preserved at its original scope.
M01/M02 remain ACTIVE. Native initialization and parent acceptance remain false.
Independent offline validation completed on December 5, 2026:20/20 JUnit,
compile/test exit0/0. The four tested Java files are committed and pushed as
`ibiz-service-hub@92838383c17fd009c220520aa22bec4eda306af0`.
The running provider, declarations and settings have not been changed.

## 手册要求

An existing UAA account, organization owner or superuser is not a Modeling
center administrator. A legitimate first binding requires the actual native
AuthenticationUser/EmployeeContext, runtime default center, reviewed deployment
authority and exact provider/model/settings. Existing native centers/developers
must not be adopted. PLM actors retain their original roles.

The reviewed [private preparer](MODELING-IMPLEMENTATION-20261204.md) at
`scripts@f1e30ad` prepares and verifies inputs; it cannot supply an authenticated
runtime or activate declarations. The original install/cleanup logic of the
[native utility](MODELING-NATIVE-PROVISIONING-20261202.md) still enforces native
Create/CreateEx, transaction/readback and reverse cleanup.

## 本地实现观察

### Retained Entry And Context Before Observation Source

These are concrete maintained-source methods, not a newly invented endpoint:

| Step | Exact Source And Behavior |
| --- | --- |
| Authentication | `ibiz-cloud-core/.../ServiceHubBase.java:2257` clears prior request context and delegates to the configured UAA filter. `sysutil/SysUAAUtilRuntimeBase.java:491` obtains the employee for the normal authenticated username/token and selected system/organization; `:544` constructs the framework employee context and `:556` installs it in SecurityContextHolder/UserContext. This is server authentication, not a client-supplied person/DC identity header. |
| Published management entry | `spring/controller/GatewayRestController.java:55` declares POST `/{systemid}/devops/{method}`. `:69`/`:74` obtains `EmployeeContext.getCurrentMust()`. |
| Management gate | `ServiceHubBase.java:2628` requires actual AuthenticationUser and a platform superuser/devuser or the supplied native context's superuser flag. `:2638` resolves the target runtime and dispatches through its DevOps utility or the hub fallback. This is platform deployment access, not Modeling administration or permission to bootstrap. |
| Existing actions | `ibiz-plugin-cloud/.../SysDevOpsUtilRuntimeBase.java:52` supports RUNTESTPROJECT, LISTPSSYSSFPLUGINS and GETSYSTEMINFO, then rejects unknown actions. `HubSysDevOpsUtilRuntimeBase.java:33` adds RELOADSYSTEM and APPLYHOTCODE. There is no direct install/provision action in these implementations or the inspected Modeling model. |
| Conditional lifecycle path | `HubSysDevOpsUtilRuntimeBase.java:46` calls `ServiceHub.getInstance().reloadSystemRuntime(target.getDeploySystemId())` synchronously. `ServiceHubBase.java:2741` selects the existing DeploySystem; `:2651` unregisters and re-registers it. Registration `:1462` invokes `installData` at `:1485`, using the deployment's `installdata` field, default DEFAULT; FALSE skips it. Request body/key does not select that mode. |
| Native dispatch | `ibiz-runtime/.../central/SystemRuntime.java:900` calls `onInstallData`; `:932`, `:949`, `:967` visit declared module utilities, message templates and system utilities. `central/sysutil/SysUtilRuntimeBase.java:381` calls the utility's override synchronously. |
| Final authority/identity | `ModelingNativeProvisioningSysUtilRuntime.java:203` accepts only its two explicit modes, obtains trusted settings and verifies the pinned private manifest. `:111` checks actual auth/employee tenant, organization, person, login, UAA user, deployment system and `ISystemAccessManager.getDefaultDCId()`. Session superuser is not a substitute. |

Paths above are relative to `ibiz-service-hub/libs/<module>/src/main/java/`
and their package directories. Exact complete paths and whole-file pins are
in the private source inventory; relevant current dirty files were snapshotted
without alteration. No equivalence between a dirty source file and loaded
classes is claimed.

The direct calls in this lifecycle do not insert a new identity or schedule
an asynchronous install. However, reload executes shutdown/init/start and all
declared hooks before/around installation. Context survival across those hooks,
loaded-byte identity and failure recovery have not been accepted. A source
trace is not proof of a successful authenticated reload.

The source-defined POST `/ibizmodeling/devops/reloadsystem` is therefore a
conditional deployment lifecycle candidate, not an approved or performed
provisioning command. It unloads routes/naming/runtime and can run unrelated
initializers. Sending an arbitrary `installdata`/manifest in its JSON body
does not configure the utility and is not a supported shortcut.

The legacy `task7/SAPAAS` center controller `OnAfterSaveOK` and
`PSDevCenterService.afterCreateLabDC` are not published by current ModelAPI.
Current ModelAPI exposes center Get/Update/FetchDefault, not center Create.
Developer CreateEx still requires existing native center UPDATE authority.
No alternate URL, legacy controller, SQL/bootstrap or fabricated context was used.

### Inputs Located During The Earlier Inspection

Only explicitly declared task evidence was inspected:

- The retained configured-identity authority report at
  `m02-current-authority-20261202-preflight-control` binds its exact credential
  file, native self/person/organization, employee tenant/default-center lookup
  and read-only runtime metadata. It observed zero matching developer rows.
  Its native self realm is null; that must not be replaced with the employee
  tenant. Its UAA superuser flag proves neither center authority nor a grant.
- The credential input under
  `current-business-actors-20261122-r1/credentials.private.json` still matches
  that report's whole digest. It contains credentials/role provenance, not a
  bearer session. Its values were not logged, copied into maintained files or
  used for login.
- Both the authority report and five-account preflight explicitly retain no
  token. The five PLM roles remain unaccepted Modeling actors; none was
  repurposed. No broad search of other private accounts/sessions was made.
- The exact November29 physical receipt observed center/developer/admin counts
  0/0/0 twice for its pinned tenant/login. This is retained, not fresh absence
  or complete six-field preparer namespace evidence.

The published read paths cannot alone provide every preparer field:
GETSYSTEMINFO omits actual default-center/auth/employee values; public fetch
results reflect visibility and are not whole-namespace absence proofs.
The UAA filter also has a superuser fallback that constructs an Employee when
normal system/organization selection is missing
(`SysUAAUtilRuntimeBase.java:525`); such an appdata projection is not proof of
a persistent SYS_EMP. The read plan requires actual returned organization
selection, and the utility's independent SYS_EMP read remains mandatory.
The inspected Modeling ModelAPI publishes neither SYS_EMP nor SYS_USER_ROLE.
The original utility's private `employeeState` performed those native reads
and a combined snapshot hash, with no separate read-only observation command.
The new reviewed source below adds the two preparer evidence hashes, but it
is not loaded in the running provider. `getLastResult` is not a session or
preflight snapshot.

No complete real observation/authorization/recovery bundle exists here.
Missing fields were left missing; no preparer schema or native manifest was
filled from inference, zeros, stale responses or synthetic identities.

## 当前版本验收证据

### Independent Offline Compilation And Twenty Tests

A separately authorized r2 window compiled the exact four Java hashes below
and ran the two explicit JUnit classes at
`2026-12-05T08:41:53.309Z` through `08:41:55.612Z`.
Exactly20 tests were found and succeeded; failed/skipped/aborted counts were0.
Compile and JUnit exits were0/0. Ten emitted production/test/nested class
origins and resource hashes matched this compile's output inventory.

The existing local JDK17,496 dependency JARs and7 JUnit JARs were used without
Maven, dependency downloads or neighboring dirty-source discovery.
All519 declared actual input pins and5 source/driver snapshots stayed stable.
Prebuilt dependencies remain older partial inputs; this is not a clean reactor
or whole-current-source build. Native runtime/storage dependencies in these
tests are controlled interfaces, not the running SYS_EMP/roles/namespace.

Independent final source/evidence report SHA-256:
`8685a7f14864ee6185692dcb6d105a2f9e2d909b48bb9ba6a8def7301ac7f830`.
Release SHA-256:
`7516a4f4781dbba7813ff4b5a9280b12ffc2ed448689b68abd1a36b3cd0c3cf2`.
Class/test retention SHA-256:
`62657b8cf0377ef361a5122585e4ae72ca9a808e5f1cff5c270564691a1394bd`.
Private evidence label:
`modeling-native-observation-review-20261205-r2-fa3c302b`.

Compile/JUnit HWM268420/126544KiB; unit peak299515904bytes and conservative
aggregate375292KiB stayed within the original caps. OOM/pids-max/swap events0.
Namespace-local `/proc/net/dev` was exactly `lo`; six distinct namespaces,
root-readonly, NoNewPrivs and seccomp were verified. The exact owned unit/
cgroup, nine recorded identities and release verifier exited; owned tmp/classes
were removed after origin verification. Root independently checked unit/state,
recorded identities, hashes and exact successful test-name rows.

The earlier window remains an immutable pre-JVM failure: private
`/sys/class/net` inventory incorrectly exposed host interface names and the
compiler/JUnit command list remained empty. Its report/release hashes remain
`6436372d393ed4a1549879015139582675002a4a1b7aa60349e2e6b02392d222` /
`383f2f5514b278cfa8c1f8eddbbfbf02fbb92b2fe2c9fea97e34711fc985fcd2`.
The successful r2 did not rewrite that failure or the original source-only plan.

### Actual Own Normal Session

The earlier no-login condition was a coordinator task bound, not a user
denial. A follow-up explicitly authorized one normal password login with the
same pinned configured task-owned account. That login and all six planned
reads completed in one run, without refresh, re-login, alternate identity,
redirect or route fallback:

| Order | Actual Request | HTTP | Bytes |
| --- | --- | ---: | ---: |
| 1 | POST ModelDesign `/v7/login`, existing username/password contract unchanged | 200 | 921 |
| 2 | GET standalone `/auths/user-info/self` | 200 | 2156 |
| 3 | GET `/sys_people/{actual-returned-self.id}` | 200 | 1195 |
| 4 | GET ModelDesign `/uaa/getbydcsystem/ibizmodeling` | 200 | 252 |
| 5 | GET Allinone `/appdata/ibizmodeling` | 200 | 1224 |
| 6 | GET Modeling `/ibizmodeling/appdata` | 200 | 1120 |
| 7 | POST Modeling `/ibizmodeling/devops/getsysteminfo` with `{}` | 200 | 145 |

The exact credential file matched the retained authority digest before use and
after the run. The established proxy goes to Allinone's source-defined login;
the collector did not transform password encoding or add domain/mode/rememberme.
The actual token stayed in process memory and was dropped after the finite
phase. No token, header, password or successful raw authentication response
was written or printed. Private evidence retains whole-response digests and
whitelisted own identity/context fields, not unrelated business data.

The native self matched the declared own Person/organization; its own Person
read had one persistent matching organization membership. Native selected
organization/person/system matched actual choices and the same fields in
Modeling appdata. Self reported UAA superuser true/API-user false; that enabled
the existing platform management read, not Modeling authority. Standalone
realm remained null. Both appdata projections omitted `srfuaauserid`; the
actual AuthenticationUser UAA ID and persistent SYS_EMP/roles remain unproven.

GETSYSTEMINFO returned the existing six metadata fields, runtime8.1.0.584,
model-engine240, null modeldigest and literal loadeddate
`2026-11-22 11:38:09` (no timezone supplied by that field). It exposes neither
the actual default-center getter nor loaded class bytes. Matching appdata
projections do not prove a native developer/admin, persisted SYS_EMP or complete
namespace absence. No namespace request was added beyond the seven-request cap.

The HTTP phase took384.157874ms and7013 aggregate response bytes, within
7 requests/8 seconds each/56 seconds overall/2MiB each/8MiB aggregate.
PID3930494/start109393015 exited0 with RSS86984/HWM99772KiB, heap192/semi4,
no children and unchanged global property names. Source, credential and local
provider pins remained stable. No additional login, logout, refresh or token
configuration/revocation call was made; ordinary login/audit/cache/session
effects were within the authorized authentication scope.

Private receipt:
`.artifacts/modeling-native-own-session-20261204-b04d470c/observation.private.json`,
SHA256 `f84eb292fb256651b303f195d2c942d3505630854e013b442d91dc2d9d0069fa`.
The earlier report SHA256
`06557718d8a19159d5f184db3dee10b1be7c5f72695c6f156c6ecfe44f199a7d`
and original six-read plan SHA256
`9ab9675abf0b2c353cce1e3695dc88a65c853eefafa3e8b737743dea38765e68`
remain immutable. The two earlier maintained files were frozen privately
before this update.

### Earlier Config And Disk

Two fixed GETs to the existing Nacos configuration endpoint were performed:
dataId `servicehub-ibizmodelingservice`, group `ibiz_config_group`.
Both returned200/901 bytes, SHA256
`a335d56189950c7ec68eef658dcd6475a24b9a630eee5f55d638f542764dd322`,
at `2026-12-04T19:09:00.482Z` and `2026-12-04T19:09:00.487Z`.
This equals the retained maintained-utility receipt's exact configuration
digest; its observed absence of candidate manifest settings remains applicable
to these same bytes. Configuration values/raw bodies remain private.
No configuration was written.

The current local provider is325037966 bytes, SHA256
`b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c`,
matching that retained mounted-provider receipt. Four exact nested libraries
were inspected without a JVM. The Modeling library is
`a92ca5b0aaed4670c1ee85bf3cfae2c12aea6dd94cb8e0712fd6ea98995998af`;
its entry inventory has no ModelingNativeProvisioning class. Current maintained
PSSYSTEM still has its original seven utilities and no candidate declaration.
A new provider build and reviewed declaration/settings activation are real
prerequisites, not a missing JSON argument to a working live initializer.

Those earlier results cover local bytes and two configuration GETs. Config was
not fetched again inside the capped seven-request own-session phase; the local
provider was rehashed and stayed identical. No current container lifecycle/
mount identity or served classloader was freshly observed. The new own-session
phase above supplies actual current normal-auth identity projections.
Historical GETSYSTEMINFO200 establishes its limited
past published management read; ordinary DevOps denial remained500 in that
receipt. Neither fact is relabeled current acceptance.

The private Node collector used heap192/semi4, PID3865545/start109271807,
RSS84412/HWM100184KiB, no children and unchanged global property names.
It exited0; selected sources/provider/credential pins were stable across it.
That earlier task ran no JVM, Docker/systemd/service commands, login/token issuance/refresh,
registration, reload, native write, SQL/cache/broker or browser/server ran.
There is no new invocation script or synthetic identity fixture: the condition
for a usable adapter to the loaded target is not established.

## 待决策/阻塞

### Finite Next Read Plan

The original request plan remains privately pinned as a completed earlier
preparation. Its no-login condition was superseded by the explicit follow-up
authorization, and the six reads below were completed after that one normal
login. Bearer-only GET `http://127.0.0.1:32666/auths/user-info/self` used no
identity headers, query token, redirects, retries or prefix fallback.

The maximum six-request identity phase is sequential:

1. Read native self; require the declared task-owned identity and actual IDs.
2. GET `/sys_people/{returned-self.id}` on the same UAA origin; require the
   exact own Person and persistent organization association.
3. GET the existing ModelDesign `/uaa/getbydcsystem/ibizmodeling` proxy.
4. GET `http://127.0.0.1:30000/appdata/ibizmodeling`; require that its returned
   organization/person/system uniquely agree with the native choices and self.
5. GET `http://127.0.0.1:32002/ibizmodeling/appdata`, using only normal Bearer
   and returned `srforgid`/fixed `srfsystemid` context. A missing-binding403/500
   stops; no identity substitution or fallback.
6. Only if the actual platform management gate is supported, POST
   `/ibizmodeling/devops/getsysteminfo` with `{}` on32002; it is source-defined
   read-only metadata and does not prove native default center or authority.

The original six-read plan used8-second/request,48-second read-phase,
2MiB/response and8MiB aggregate body
limits; hash raw responses privately and retain only whitelisted own identity
fields. Any non200, mismatch, oversize or missing required field stops.
The authorized login-inclusive run used the explicit total cap of
7 requests/56 seconds; it did not renew an expired token or reuse another actor.
Normal reads can have audit/cache effects; no all-database immutability claim
is made. The existing whole authority runner is unsuitable for this scope
because it logs in, hashes runtime inputs through Docker and tries another actor.

Namespace reads are a separate conditional phase. Only after an actually
verified runtime default center may exact declared center/developer/inherited
object/solution/root READ queries run, with their real returned IDs and normal
role filters. An empty or denied public result cannot populate the preparer's
global absence/count fields. Full no-adoption checks must still occur through
trusted native runtimes immediately before mutation.

### Original Integration Proposal And Remaining Gates

The existing reload lifecycle avoids inventing a route, but its broad effects
make it unsuitable for an automatic adapter now. Before any future invocation:

- Rebuild the provider with the reviewed utility/adapter classes; bind source commit,
  artifact/image, actual mount, class entry and loaded runtime/service identity.
  Activate only the separately reviewed private declarations/settings with a
  complete rollback plan. Do not change shared inputs in this task.
- Establish the real native actor/session and a reviewed authorization record;
  bind it to the actual runtime default center and exact original EMP/roles.
  A supplied hash/reviewer label is trace provenance, not permission.
- If a narrow invocation is required instead of a full reload, the minimal
  source scope is a target-specific implementation at the existing
  `SysDevOpsUtilRuntimeBase.onExecuteAction(ISystemRuntime,...)` extension
  boundary plus an internal read-only observation method near the existing
  utility's `verifySession`/`employeeState`. Review operation names/publication
  separately; none is invented or advertised here.
- That proposed backend path must preserve the normal authentication/employee
  context on the same thread; accept no caller identity, SQL, code, raw
  manifest, mode or file path; derive target/settings from trusted deployment
  configuration; default disabled; require exact system/utility identity,
  reviewed pins and explicit allowed mode. It must not invoke
  createDefaultUserContext/createSuperUserContext or bypass Create/CreateEx.
  Its observation must be read-only, actor-scoped and expose exact snapshot
  evidence needed by the unchanged preparer schema, not a broad business query.
- The actual installation remains `SystemRuntime.installData` with its two
  exact utility modes. Account for every other declared install hook; collect
  utility result/journal and independent readback even when the outer lifecycle
  fails. No automatic retry or manual success certificate.
- Before writes, record exact original center/developer/object/login/solution/
  root absence and upstream employee/role state, reviewed database/runtime
  recovery and complete source-image-mount-served chain. Retain failure/INTENT
  journals; use only exact owned reverse developer/center cleanup after all
  dependencies and original EMP/role snapshots agree. A filesystem provider
  backup alone is not database or loaded-runtime recovery.

This source/design boundary was first sent for separate ownership; no
production edit was made before that assignment.
Exact proposed Java ownership was sent to the coordinator before any production
edit: existing `ModelingNativeProvisioningSysUtilRuntime.java`, new
`ModelingNativeProvisioningDevOpsUtilRuntime.java`, and directly named
`ModelingNativeProvisioningObservationTest.java`/
`ModelingNativeProvisioningDevOpsUtilRuntimeTest.java` in the Modeling core
package. The additional operation is read-only; no new public write initializer
is proposed. Existing management actions must delegate to the established hub
implementation without changing their semantics. Detailed private design
includes the unchanged preparer schema, source-bound own snapshots, explicit
provider class/ZIP delta, candidate-only build and loaded-byte/recovery gates.
No production ownership, build or activation was assumed from sending it.
The coordinator then explicitly assigned the four Java files
(`msg_2c928e09c798`); only the read-only source/test change below was implemented.

The private candidate build plan uses the exact b8d provider/a92 Modeling-jar
baseline and reviewed future source files, with implicit source discovery
disabled and every emitted class reviewed. The existing A01 archive helper is
an example, not permission to use its different d274 baseline.
`modelingservice/build-source.sh` is not an authorized shortcut: it is dirty,
can invoke Maven/Docker, and writes the shared provider. No compiler/JVM,
provider packaging, Docker or service operation ran while the heavy slot was
reserved elsewhere.

### Implemented Read-Only Source

The new source-only action constant is
`ModelingNativeProvisioningDevOpsUtilRuntime.OBSERVE =
MODELINGNATIVEPROVISIONINGOBSERVE`. It has never been called against the running
service and is not declared, published, deployed or accepted there. There is
no new controller or public write initializer.

The adapter accepts only null or an empty Map for this action, with null key/tag.
Action case comparison is ASCII-only and case-insensitive. Unknown actions,
caller fields/types, paths/modes/identities and ambiguous coercions refuse.
The existing platform auth gate remains unchanged; UAA superuser alone enables
neither observation nor Modeling administration.

Trusted configuration must explicitly enable both the adapter's observation
and the initializer's observation. Adapter settings under its native config
folder are `target-system-id`, `initializer-id`, `observation-enabled`.
Initializer settings under its own native config folder are
`observation-enabled`, `observation-system-id`, `observation-utility-id`,
and `observation-identity`. The last is strict duplicate-free JSON with exactly:

```text
tenantId, nativeCenterId, organizationId, personId,
loginName, uaaUserId, deploymentSystemId
```

No real tuple or shared setting was fabricated/activated. Actual registration,
runtime object and model IDs must match. The initializer reuses its unchanged
native session/default-center checks, then reads actual persistent SYS_EMP and
roles, exact own namespace and repeats the observations to detect drift.
It retains actual context objects and returns separate original employee/role
hashes plus the distinct old combined-preservation hash. Raw EMP/role values,
tokens, credentials and caller queries are not returned.

Successful namespace counters come from actual native own-key/filter reads;
any pre-existing binding, unresolved row, error or bound violation refuses
instead of becoming a fabricated zero. Role reads cap at1025 to reject more
than1024 rows; canonical employee bytes cap at512KiB, role bytes at1MiB,
output at16KiB. The result explicitly says
`completePreparationObservation=false` and `nativeAcceptance=false`;
the external collector still needs genuine provider/config/model/evidence pins
for the unchanged preparer schema. This is an ordered observation, not an
atomic database/configuration snapshot; write-time checks remain mandatory.

The new observation source contains no Create/Update/Remove, executeAction,
installData, reload/register, context-setter, file/journal or lastResult
mutation call. Every original initializer import/field/method remains
byte-identical to the frozen clean utility after removing the one added block.
Existing management actions delegate to the established hub runtime for the
same target and original arguments, rejecting missing/self/recursive/foreign
delegates. They are not reimplemented or routed back through ServiceHub dispatch.

| Java File | SHA256 |
| --- | --- |
| `ModelingNativeProvisioningSysUtilRuntime.java` | `6bb8a77d0b42d3c45328c1b83068c6d0a0606bb73f81d0be3638b2535d469dd4` |
| `ModelingNativeProvisioningDevOpsUtilRuntime.java` | `e1ffda4a294c9d2e6c42b74af4ab9c2cde9a02ab359d0876fec1901aec183274` |
| `ModelingNativeProvisioningObservationTest.java` | `789f85824613dd0f7811f888a34271477345e5a8b476178a53f806b87a05c41c` |
| `ModelingNativeProvisioningDevOpsUtilRuntimeTest.java` | `d2dd4f1fa32016548d76c50659a2f3f551ccc3dea2600510338da4c604b7fa31` |

The two JUnit files contain11+9 meaningful test methods for identity, persistence,
snapshot determinism/drift, no-adoption counters, read-only effects, caller
validation, delegation and typed bilingual errors. At the original source
delivery they were uncompiled and unexecuted; the independent r2 result above
now validates these exact bytes offline. A six-test serial Node source/
metadata check passed6/6, exit0,14.507685ms at
`2026-12-04T19:56:51.853Z`, PID4016069/start109558982,
RSS/HWM56660KiB, heap192/semi4, no children. It proves old-byte preservation
and the stated source/evidence contracts, not Java compilation or behavior.
The eight existing `modeling-native-provisioning.test.mjs` Node source
contracts also passed8/8, exit0,99.273718ms at
`2026-12-04T20:04:41.474Z`, PID4038231/start109605935,
RSS96168/HWM115200KiB, heap192/semi4, serial/no isolation/no children.
They preserve their source-contract scope and are not a new32-case native run.

The original unexecuted private Java plan pins the cached JDK, seven JUnit jars,
four source files, a two-class-only launcher and the original496-library
classpath metadata. It requires fresh rehash of every actual compile input
before execution. Proposed finite caps are120 seconds total, serial60-second
javac/45-second Java, heap192MiB/metaspace128MiB, memory448MiB/no swap,
two CPUs,2MiB output and96MiB private build disk. That original plan and its
then-unexecuted status remain unchanged privately. The independent fresh r2
grant and measured compiler/JUnit outcomes above are separate evidence.
No provider archive build, model/config activation or shared runtime operation
was performed. Loaded-provider behavior, actual persistent observation and
real-role workflows remain required.

M01 still needs nonempty two-center/member navigation with bilingual
desktop/mobile and role denials. M02 still needs authentic first binding,
five-entity CRUD/associations/cross-center/root negatives/readback/cleanup.
M03/M04/B03/B04 gates from the implementation document remain open.
All25 remains PARTIAL16/ACTIVE3/OPEN4/BLOCKED2/closed0;
static120/1401/15 and1281 unseen/194 origins remain unchanged.
