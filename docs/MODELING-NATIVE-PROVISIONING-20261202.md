# Native Modeling Provisioning Candidate

Checkpoint: 2026-12-02. The initial candidate review is recorded in
[R36](ALL25-PROGRESS-20261202-R36.md); maintained-source integration is recorded
in [R37](ALL25-PROGRESS-20261202-R37.md). Native Modeling
CRUD/viewer/no-access acceptance remains **false**.

## 手册要求

Modeling is independent of PLM membership and organization administration.
Center, developer, solution, root and membership must have native provenance,
nonempty readback, authorization denials and cleanup evidence. UAA superuser
does not grant Modeling center administration. The existing five-account
appdata failures and exact missing mappings are documented in
[M04 preflight](M04-NATIVE-BOOTSTRAP-PREFLIGHT-20261202.md); they are not repaired
by the earlier typed-denial commit.

## 本地实现观察

The current initialization chain is
`ServiceHubBase.registerSystemRuntime(DeploySystem, ISystemRuntime)` ->
`SystemRuntime.installData(mode)` -> declared `SysUtil.installData(mode)`.
The seven current Modeling utilities contain no first-center/first-developer
initializer. `MainSystemRuntime`/`AddinSystemRuntime` are service-runtime
subclasses, not a registration service.

The existing native factory is
`SystemRuntimeBase.registerPSSysUtil` ->
`SystemUtilRuntimeBase.createSysUtilRuntime` ->
`getRuntimeObject(PSSysSFPlugin)` -> `SysSFPluginRuntime` -> utility `init`.
This is the factory used by the candidate test.

The older V5 implementation is present under `task7/SAPAAS`:
`PSDevCenterDataCtrl.OnAfterSaveOK` initializes a configured `PSDCInst` and
creates its default administrator; `PSDevCenterService.afterCreateLabDC`
creates the default developer after the resource/domain prerequisites.
`PSCoreEntityKeeperGlobal.initPSDevCenter` registers cache/entity metadata,
not a center row. These older controllers/services are not a published
registration route of the current Modeling ModelAPI.

Current SaaS `CenterServiceImplEx.onAfterCreate` initializes a default
organization and employee. It does not create Modeling center/developer rows.
No UAA or PLM action was substituted for the missing Modeling initializer.

The authoritative current ModelAPI and entity actions declare:

| Object | Native Action and Requirement |
| --- | --- |
| `PSDevCenter` | Public Get/Update/FetchDefault only. The maintained access manager rejects Create/Delete; Update requires the matching native center administrator. Entity-level Create/Remove exist for the trusted deployment lifecycle. |
| `PSDevUser` | Published CreateEx is POST with CREATE access. Its entity action has CREATE mode and explicitly documents that it does not create EMP. `PSDCResourceDEAccessManager` requires center UPDATE authority. |
| `PSDevUserObj` | PSDevUser storage inheritance produces the same key with type `USER`; absence or mismatched center is a failed binding. |
| `PSDevSln` | Published Create requires native center administration. Its administrator field refers to the native developer key. |
| `PSDevSlnSys` | Published Create belongs to its native solution. A created root alone does not prove an initialized model instance or usable editor. |
| `PSDevSlnUser` | Published Create/Update/Remove manage native solution/root grants. `psdevuserobjid`, `accmode`, `allsysflag`, expiry and root/solution IDs retain their stored meanings. |

The ordinary PSDevUser Create hook rejects an existing EMP login, creates
EMP and assigns `CENTRALSTUDIO_USERS`/`CENTRALSTUDIO_ADMINUSERS` as appropriate.
CreateEx remains a distinct action; the framework selects hooks by action
name and persists CREATE mode without renaming it to Create.

`SystemAccessManagerBase` resolves the developer by its current native default
center and login. The maintained historical `aibizhi` tenant maps to `demo`;
only the matching `aibizhi` tenant/login pair maps to `demo_admin`. These are
existing mappings, not new IDs or credentials. The candidate requires an
explicit `nativeCenterId` equal to the runtime's actual `getDefaultDCId()`,
including its effective configuration/context/override behavior.

### Executable Candidate

The initializer now lives in maintained
`ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/sysutil/ModelingNativeProvisioningSysUtilRuntime.java`,
committed as `ibiz-service-hub@52d00d62`. The candidate runner compiles that
same source, and the private fixture model loads it through the real factory.
The former fixture implementation is removed. No declaration was added to a
shared model.

Default `installData` is inert. Explicit `MODELING_NATIVE_PROVISION` requires
three trusted deployment settings under the utility's config folder:
`manifest-path`, `manifest-sha256`, and `journal-path`. It reads an owner-only
0600 manifest, checks its pinned SHA-256, rejects unknown/duplicate fields and
uses a private 0700 journal directory. A manifest is not accepted from an HTTP
body or identity header.

The manifest has exactly these fields:

```text
contract = modeling-native-deployment-provisioning-v1
runId = an approved owned-* namespace
deploymentSystemId
authorizationReference = sha256:<actual reviewed authorization record digest>
tenantId, nativeCenterId, organizationId, personId, loginName, uaaUserId
centerName, developerName
allowCreateCenter, grantCenterAdministrator
```

The configured manifest pin is the explicit deployment authority.
`authorizationReference` is a traceable audit reference, not a signature or an
independently verified permission. Before real use the coordinator must bind
that digest to the reviewed authorization record and actual native session.
No real manifest or authorization record was fabricated in this task.

Before any writes the candidate verifies actual AuthenticationUser and
EmployeeContext tenant/organization/person/login/UAA-user/system values,
the runtime default center, and a native `SYS_EMP` read. Session superuser
is never consulted. Startup without that authenticated native session fails
closed even with a pinned manifest; there is no default-user fallback.

Provisioning creates only an absent center and its absent first developer,
through native `Create` and `CreateEx` in `REQUIRES_NEW`. Developer ID is the
verified native person ID. It independently reads the inherited object and
the committed records. It refuses to adopt or change an existing center,
developer or inherited object. Replaying the same successful journal requires
exact key/center/login/name/privilege/marker readback and performs no writes.

`MODELING_NATIVE_PROVISION_CLEANUP` requires the matching successful private
journal and exact owned markers. It checks every declared center inbound
relation, the developer directory and inherited object, then invokes native
developer Remove and center Remove in reverse order. Before and within the
transaction it rejects existing EMP.reserver links that could cause the
ordinary Remove hook to change EMP roles; EMP and role-link snapshots must
remain equal through independent post-transaction readback. Dependencies,
drift, failed journals and ambiguous persistence stop cleanup.

The utility does not create solutions, roots or additional members. After a
legitimate first binding exists, the declared admin-protected CreateEx and
solution/root/member actions are the next native path. The existing guarded
configuration/root workflow in `probe-existing-modeling-config-prerequisites.mjs`
must first establish exact native authority and preserve PSPF/PSPFStyle/
PSAppType. No guessed root/system ID or new owner role is introduced here.

## 当前版本验收证据

Run with a new output:

```sh
node --test scripts/tests/modeling-native-provisioning.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
node scripts/modeling-native-provisioning-candidate.mjs \
  --output .artifacts/modeling-native-provisioning-fresh-unused
```

The candidate runner is explicit; normal test discovery does not start a JVM
or inspect Docker. It hashes the existing 496 sealed dependency JARs and the
local toolchain before compiling only the two new Java files. Dirty shared
SystemAccessManager/cache/ActionSession source work is not compiled into it.
The committed identity-mapping source is also separately hash bound.

The controlled probe exercises actual model loading, native plugin factory,
utility initialization, `SystemRuntime.installData`, native transaction
dispatch and framework CreateEx CREATE-mode persistence dispatch.
Identity/storage/transaction adapters are controlled test inputs. Their
rollback and inherited-object behavior are not a real database acceptance.
The CreateEx dispatch probe reaches `DataEntityRuntime.doExecuteActionReal`;
it does not claim the entire authenticated HTTP/DB lifecycle was run.

The suite checks missing input/session, forged pins, six identity boundaries
plus default-center mismatch, lack of implicit UAA privilege, upstream EMP
mismatch/drift, inherited-object preservation, exact idempotency, failure
readback, failed-intent replay rejection, dependency denial, cleanup rollback,
reverse native actions and unchanged existing EMP/role links. Early compile,
missing-session fallback, memory and probe failures remain in r1-r7; none was
rewritten as a pass. Model services are shared within the bounded JVM after
the memory failure; heap remains capped at 384 MiB.

Final private receipt and complete model inventory are under
`.artifacts/modeling-native-provisioning-20261202-r9/`. The receipt binds source,
complete model inventory, candidate declarations, compiled classes, native
classpath origins, toolchain, service image/start identity, mounted provider,
container configuration/mount hashes and Nacos configuration hash. Only
read-only current observations are made; credentials and config values are
not exported to public output.

The native checks pass 32/32; the six focused Node contracts plus ten manual
reference checks pass 16/16. Syntax checks and whitespace checks pass.
The final receipt SHA-256 is
`9f22d88996d863317d58e6ae9a0b8851412b449d0228446f4f251f2becd6e0c7`.
The 17,200-file model inventory SHA-256 is
`8bbcdfbc84bbc640190a4c13075e4effa96f7c4496dd066db3531a38159ade83`;
the 496-JAR classpath inventory SHA-256 is
`280ce11ca52f56757e7279bec967dccd5c264b441b9800a88c8beb6fa7ae67c7`.
Current runtime/provider/configuration observations and all hashed source
inputs remain stable across the run.

The R36 review matched all 26 r9 source bindings to its then-current files
and independently passed the 16 focused/manual reference tests. The 32 native
cases are the reviewed r9 execution, not a second execution or real HTTP/DB
acceptance. No additional JVM or verification stack was started for that review.

The maintained-source revision has a fresh native execution:
`.artifacts/modeling-native-provisioning-20261202-maintained-r2/report.private.json`,
SHA-256 `a2c970e328e08197ce395f6bf91ea278e297813b036f6c1aa677bbdec70cfc66`.
It passes the same 32 native cases with the maintained class loaded directly.
Eight focused contracts plus ten manual reference tests pass 18/18. Utility
installation and result access are synchronized within this runtime instance;
this does not establish cross-process or distributed transaction isolation.
Docker mount inventory is compared in destination order while retaining all
mount properties. The failed r1 receipt remains unchanged; both of its hashes
were reproduced exactly from opposite orders of the same two mounts.

## 待决策/阻塞

No real trusted deployment manifest/config pin or authenticated provisioning
invocation exists in this task. The current Nacos configuration does not
declare the candidate settings. Default startup cannot supply the required
native actor. Exact current center/developer/root acceptance remains missing;
the prior five normal accounts were not modified or retested as provisioned.

Future integration requires review of these exact maintained inputs:

1. The initializer is now maintained source and compiles against the sealed
   current native dependencies. Full provider reconstruction and deployment
   are still required. Its runtime class name is
   `net.ibizsys.modeling.core.sysutil.ModelingNativeProvisioningSysUtilRuntime`.
2. Under the maintained Modeling model root, add
   `PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json`,
   `PSSYSSFPLUGINS/ModelingNativeProvisioningInitializer.json`, and the
   corresponding two `PSSYSTEM.json` declarations. Identify the authoritative
   generation/maintenance input before editing generated declarations.
3. Bind a reviewed authorization record, real native tenant/default-center/
   person/login/organization/UAA-user values and the exact private manifest
   hash in trusted deployment configuration. Arrange a legitimate authenticated
   deployment invocation preserving the native context; do not synthesize it.
4. Review native inheritance, all datasource transactions, upstream hook
   concurrency, initializer effects and data recovery before a coordinated
   runtime transition. Cross-service EMP/role reads are not an atomic
   distributed transaction; controlled tests do not prove that risk closed.
5. Re-run genuine nonempty center/developer/root readback, original-account
   CreateEx, solution/system/member CRUD, viewer/no-access and cross-center
   denials, both languages/viewports, persistence and cleanup.

No shared declarations, provider replacement, restart, migration, image pull,
container creation, cache/broker operation or direct SQL business seeding was
performed. The other worker's isolated UAA environment was not used or changed.
