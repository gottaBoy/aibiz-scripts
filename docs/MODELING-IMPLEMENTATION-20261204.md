# Modeling Trusted Provisioning Preparation

Historical execution checkpoint: December 4, 2026.
Publication-repair observation: `2026-12-04T18:06:56.467Z` (absolute UTC).
Workstream M01-M04/B03-B04. No user timezone is assumed.
Status: **OFFLINE_PREPARATION_REPAIR_REVIEW_REQUIRED**.
No assigned parent is closed.

Current source follow-up, December6: observation-only pre-registration and
verification are independently accepted and pushed as `scripts@cb43447`.
The missing bootstrap ordering is resolved in source: registration/settings
can be prepared before a completed native snapshot, without configuring
provision/cleanup or fabricating an actual session. Current36/36 child-free
controls and independent review are detailed at the end of this document.
The running provider/model/settings remain unchanged.

## 手册要求

Development, API Reference, Data Model and Modeling IDE are independent
capabilities outside the PLM manual's125-page directory. Preparation, source
tests, empty HTTP200, UAA superuser and a PLM MQTT receipt do not establish
native Modeling roles, CRUD, editor behavior or IDE logs.

Organization ownership/delegated administration and object permissions retain
their separate scope. Native developer/center/root identities must come from
the real native session and lifecycle. The existing utility's native
Create/CreateEx checks, inherited developer object, upstream employee/roles,
transaction/readback and reverse cleanup remain mandatory.

See [native utility](MODELING-NATIVE-PROVISIONING-20261202.md),
[M04 preflight](M04-NATIVE-BOOTSTRAP-PREFLIGHT-20261202.md),
[M02/M03 contracts](M02-M03-NATIVE-CONFIG-20261129.md), and
[administrator boundaries](manual/ADMIN-INTEGRATION-METRICS.md).

## 本地实现观察

New [prepare-modeling-native-provisioning.mjs](../prepare-modeling-native-provisioning.mjs)
implements three offline commands: prepare, verify and prepare-cleanup.
It uses the existing pinned-directory/file helpers. It does not import the
candidate JVM launcher for execution, contact services or construct a native
session. The existing candidate module supplies only maintained source paths.

The native Java utility is unchanged, SHA256
`2435650972bc829be696f77ea7d9dd694ada4d45bec111901d3e58b2dc64f7a9`,
identical to `ibiz-service-hub@52d00d62`. Its default install mode remains inert.
The preparation adds no public HTTP initialization route.

### Independent Review Repairs

Review `all25-modeling-review-20261204-fa3c302b`, report SHA256
`89ce2149b72a78d0322353d49175813958045d0f653ee2fa4b4e38e7fe641aa7`,
reproduced five gaps in the original candidate. This revision addresses them:

| Finding | Repair and Focused Control |
| --- | --- |
| R1 cleanup verification scope | One pinned reader survives preparation verification through cleanup publication. The original verified receipt pin and every verified input are rechecked; mid-operation receipt/source/provider/config/auth/recovery drift refuses. No fresh-size/old-hash pin is emitted. |
| R2 effective IDs and path cache | Native ID precedence is explicit `id`, then nonempty `dynaModelFilePath`, codeName, name. Existing and appended IDs are compared, and competing embedded declarations at protected cache paths refuse. |
| R3 cached directory permissions | Fresh descriptor owner/mode checks cover private input parents, output and journal directories during final checks. Device/inode identity remains separately checked. Controls change modes mid-operation and supply a controlled fresh-owner mismatch. |
| R4 effective Core | Embedded Core must fully agree with standalone Core. Duplicate Core IDs/codes/paths and competing cache entries refuse. A grouped Core additionally requires a matching pinned standalone group and produces the group-derived prefix. |
| R5 no-follow absence | Every standalone destination entry, including dangling symlinks, refuses. Pinned parent traversal and no-follow absence conditions are checked again before publication. |

The original reviewer report, old sources, author reports and accepted/failed
fixtures remain unchanged. Earlier local-date labels remain in those private
reports as the authors recorded them. The original 31-check result below is
historical evidence and is not relabeled as coverage for R1-R5.

Re-review `all25-modeling-rereview-20261204-fa3c302b`, report SHA256
`6884eff369989461a44156f15dc954880e054afa37b932e7f584a42047e899ca`,
accepted R1-R5 within their tested scope and reproduced two later gaps:

| Finding | Publication Repair and Separate Controls |
| --- | --- |
| R6 omitted final output pins | Original inputs and generated outputs have separate pin collections. The final recheck after receipt publication includes every generated artifact and the just-written receipt. Separate controls change source/manifest during preparation receipt publication and cleanup output during its final check; another changes the preparation receipt after initial readback. |
| R7 late failure markers | No-follow failure-marker absence is retained with `JOURNAL_REVIEW_REQUIRED` through verification and cleanup. Separate controls introduce the original marker during source validation/cleanup-input reads and fresh preparation/cleanup markers before their final checks. |

Each of these eight controls independently fails against the frozen c817
source and passes against the corrected source. Historical31/31 and40/40
remain bound to their original source/test hashes and do not cover R6/R7.

### Authoritative Source and Registration

The observed maintenance source is the tracked model JSON under
`vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling`.
Existing PSSYSTEM embeds utility/plugin declarations; the runtime factory
resolves PSSysSFPlugin to the maintained Java class. The inspected vendor
README is a generic project template and does not establish a separate
authoritative generator specification for these declarations.

Preparation therefore emits an explicitly private overlay, never claims vendor
regeneration, and never edits or copies into the live/bind-mounted source:

- PSSYSTEM candidate retains every existing declaration and appends one utility
  and one compiled-class plugin.
- Standalone utility target is
  `PSMODULES/Core/PSSYSUTILDES/ModelingNativeProvisioning.json`.
- Plugin target is
  `PSSYSSFPLUGINS/ModelingNativeProvisioningInitializer.json`.
- Module reference is `PSMODULES/Core.json`; `rTObjectSource=0` names the
  maintained compiled Java class.

The existing factory derives its configuration folder with
`"sysutil." + PSModelUtils.calcUniqueTag(module, codeName)`. Because this
candidate belongs to Core without a model group, its prefix is
`sysutil.core.modelingnativeprovisioning.`. The earlier module-free probe uses
`sysutil.modelingnativeprovisioning.`; those are distinct declarations.
Preparation derives the candidate prefix from the effective embedded Core,
after full agreement with its standalone model. A grouped Core requires
`sources.moduleGroupModel` at the exact referenced model path; that complete
standalone object must agree with the embedded group. Its ASCII code name
participates in the native lowercased group/module/utility prefix. The current
clean ungrouped Core remains compatible.

Unknown/duplicate/colliding declaration codes, tags, paths and pre-existing
standalone candidate entries refuse. Explicit IDs are compared against IDs
derived from paths, code names or names; non-string/empty explicit IDs are
unsupported and refuse. A separate global path-cache check covers appended
utility/plugin, effective Core and optional effective group declarations.
Center publication must still be
Get/Update/FetchDefault only, CreateEx must still be POST/CREATE, and
PSDevUser inheritance must still be USER -> PSDevUserObj.
PSPF/PSPFStyle/PSAppType writes are not introduced.

### Exact Private Input Format

Every pin is exactly `{file,bytes,sha256}` with a canonical absolute local
path, exact whole-file size and SHA256. The input root, authorization,
observations/evidence and recovery records must be regular owner-only0600 files
under owner-only0700 parents. Ancestor/file symlinks, hardlinked private input,
unknown fields and duplicate JSON keys, including escaped duplicate names,
are refused. Private directory mode/owner are freshly read through the open
descriptor, independently from its pinned device/inode identity, including
the final checks. UTF-8 decoding is strict. No credentials are needed or emitted.

`--input` is a caller-supplied, reviewed
`modeling-native-provisioning-preparation-v1` object with exactly:

```text
schema, runId, centerName, developerName,
authorization, observation, recovery, sources, provider, configuration
```

`runId` is an explicitly supplied `owned-*` name. No identity or run ID is
generated. `sources` contains exact pins for every exported
`provisioningSourceRoles` key, with fixed workspace-relative source paths:
initializer, factory, systemRuntime, utilityRuntime, modelUtils, centerPolicy,
resourcePolicy, configurationPolicy, identityPolicy, systemModel, moduleModel,
serviceModel, developerModel, developerObjectModel and createExModel.
Only when effective Core has a model group, the additional `moduleGroupModel`
pin is required and is bound to that exact referenced path; otherwise it refuses.
Provider bytes are streamed; source/config/JSON sizes are bounded.

The authorization record schema is
`modeling-native-provisioning-authorization-v1`, with exactly:

```text
schema, runId, identity, observationSha256, operation,
centerName, developerName, allowCreateCenter, grantCenterAdministrator,
actions, reviewedBy, reviewedAt
```

`identity` contains exactly tenantId, nativeCenterId, organizationId, personId,
loginName, uaaUserId and deploymentSystemId.
`operation` is FIRST_CENTER_AND_DEVELOPER; both flags are explicitly true.
`actions` is exactly:

```json
{
  "create": ["PSDEVCENTER.Create", "PSDEVUSER.CreateEx"],
  "cleanup": ["PSDEVUSER.Remove", "PSDEVCENTER.Remove"]
}
```

The manifest's `authorizationReference=sha256:<record digest>` is a trace
reference. A supplied hash or reviewer string is not a signature or
cryptographic permission. The coordinator still reviews its authority and
binds it to the authentic native session before any real invocation.

The observation schema is
`modeling-native-provisioning-observation-v1`, with exactly:

```text
schema, runId, observedAt, sessionReference,
authentication, employee, runtime, upstreamEmployee, namespace, evidence
```

- Authentication: personId/loginName/uaaUserId.
- Employee: tenantId/organizationId/personId/uaaUserId/deploymentSystemId.
- Runtime: deploymentSystemId/nativeCenterId/provider/configuration/systemModel.
- Upstream employee: personId/loginName/organizationId/linkedEmployeeCount,
  employeeSha256/roleLinksSha256.
- Namespace: centerId/developerId/mappedLogin and counts centerRows,
  developerRows, inheritedObjectRows, loginRows, solutionRows, rootRows.
- Evidence: five distinct private pins named authentication, employee, runtime,
  upstreamEmployee, namespace; each pinned JSON must equal its observation.

Both actual authentication/employee identities must match; actual runtime
system/default center and source/provider/config pins must match. The historical
native login mapping is retained only for the exact aibizhi/aibizhi pair.
All six namespace counts and upstream linkedEmployeeCount must be zero.
Existing roots, centers, developers or inherited objects cannot be adopted.
Observation time/sessionReference binds retained observations, not a fabricated
live session or a claim that data cannot subsequently change.

The recovery schema `modeling-native-provisioning-recovery-v1` contains:

```text
schema, runId, provider, configuration, systemModel,
databaseRecoveryReceipt, loadedRuntimeRecoveryReceipt, procedure
```

Its provider/config/model pins must equal the same intended baseline.
The three private recovery inputs must exist and match their pins.
The preparer verifies linkage and bytes; it cannot prove that a supplied
recovery procedure restores a running service/database. That remains a real
review/execution gate.

### Prepared Artifact

Output is a fresh0700 directory immediately under `.artifacts`, or one level
below an owned private0700 directory. Its basename must match
`modeling-native-provisioning-prepared-<at-least-eight-lowercase-characters>`.
All output files use exclusive creation and0600 mode:

| File | Meaning |
| --- | --- |
| `manifest.private.json` | Exact14-field input accepted by the unchanged native utility |
| `PSSYSTEM.candidate.private.json` | Private appended declaration overlay |
| `utility.candidate.private.json`, `plugin.candidate.private.json` | Corresponding standalone declaration candidates |
| `registration.private.json` | Fixed source/target and maintenance/generation boundary |
| `settings.candidate.private.json` | Three trusted settings with exact manifest pin and journal path |
| `invocation.private.json` | Intended native factory/installData call, preconditions and reverse actions |
| `preparation.private.json` | Input/output pins, unchanged-input readback and false mutation/acceptance flags |
| `journal/` | Empty0700 runtime-owned journal directory; preparation writes no utility journal |

Preparation's final check follows publication/readback of
`preparation.private.json`. It rehashes every original input, all seven generated
artifacts and that receipt, checks their tracked privacy/identity conditions,
rechecks standalone destination absence and the preparation failure marker,
and freshly checks tracked directory owner/mode. `preparation.inputs` contains
only original input pins; `outputs` contains the seven artifacts. The receipt
is a separate final-check target, avoiding circular/self pins.

The `--verify` command rereads all pins, revalidates the complete original
intent and reconstructs the manifest, model candidates, settings, registration
and invocation recipes. Resealing a changed output cannot substitute a
different recipe. A retained failure marker prevents verification. Repeated
verification performs no writes; preparing again to an existing directory
refuses.

### Cleanup and Failure

`--prepare-cleanup` first verifies the prepared artifact, then reads a private
`modeling-native-provisioning-cleanup-v1` object:

```text
schema, runId, journal, readback, readbackEvidence
```

Journal must be the exact configured path and contain only manifestSha256,
runId and PROVISIONED/CLEANED status. INTENT/FAILED/UNKNOWN or drift refuses
automatic replay. Readback binds observedAt, full identity, exact center,
developer and USER inherited object including original names/login/adminmode/
enable/marker, zero otherDevelopers/otherDeveloperObjects/centerDependencies/
employeeLinks, and unchanged employeeSha256/roleLinksSha256.
Its distinct private evidence file must contain that exact readback.

For PROVISIONED, the new private `cleanup.private.json` records developer
Remove then center Remove through the same utility. For CLEANED with exact
absence, it records ALREADY_CLEANED_EXACT_READBACK and no invocation.
Preparation verification and cleanup validation now share one pinned reader.
The original preparation receipt, every source/provider/configuration/
authorization/observation/recovery input, generated candidates, utility journal
and cleanup evidence stay in its final verification scope. Cleanup output uses
the exact fully verified preparation pin, never a later size with an old digest.
The final post-publication cleanup check also pins the newly generated
`cleanup.private.json` and retains original preparation-failure and fresh
cleanup-failure marker absence. Changes introduced after cleanup input read or
during output-directory creation refuse; changes discovered after receipt
publication fail the operation while retaining the published files and failure
evidence. A returned success pin is bound to its final checked bytes.

The real utility must recheck all current inbound dependencies and snapshots
before/in its transaction and independently after it. Offline counts do not
weaken that runtime check.

A partially written preparation or cleanup candidate retains failure evidence;
there is no automatic deletion, replay, SQL rollback or session retry. These
multi-file checks do not claim an atomic filesystem transaction. Each target
is checked in order; a mutation after its last check, including before return,
is outside that target's guarantee. Protection after the final check/return
requires a separate deployment/runtime boundary.

## 当前版本验收证据

Current changed-risk light command (one run):

```sh
node --max-old-space-size=192 --max-semi-space-size=4 --test \
  --test-isolation=none --test-concurrency=1 \
  scripts/tests/prepare-modeling-native-provisioning.test.mjs
```

Publication-repair suite:30/30 pass, exit0,2061.06815ms,
observed `2026-12-04T18:06:56.467Z`. PID3697482/start108899238 was absent
after exit; RSS/HWM112928KiB, below448MiB. It ran all22 earlier preparation
checks plus eight separate R6/R7 controls. No children were present; filesystem
hooks/global property names were restored. The private wrapper used a60-second
deadline and4MiB output bound. Native-source/manual checks were not rerun for
this local pin/absence change; their earlier observations remain below.

Same-test frozen c817-source comparison:0/8 pass, eight expected missing-refusal
failures, exit1,354.445069ms, observed `2026-12-04T18:06:46.842Z`.
PID3697086/start108898447, RSS/HWM75936KiB, no children, restored hooks/global
names and absent after exit. All eight are independent tests, and the private
fixture receipt records all eight returned-success outcomes. The five reported
timings refuse with INPUT_DRIFT (source, manifest, cleanup output) or
JOURNAL_REVIEW_REQUIRED (verification/cleanup marker) on corrected bytes.
Three additional controls cover the receipt itself and fresh-output markers.
Evidence: `.artifacts/all25-modeling-publication-repair-20261204-b04d470c/`.

Historical R1-R5 repair suite:40/40 pass, exit0,1662.836647ms,
observed `2026-12-04T17:40:34.707Z`. PID3617791/start108741102 was independently
absent after exit; RSS/HWM132084KiB, below448MiB. No children were present;
test filesystem hooks and global property names were restored.
Twenty-two preparation checks execute actual offline preparation/verification/
cleanup logic, plus eight existing native-contract source checks and ten
manual checks. They are controlled inputs, not real-role/database/provider
loading or native factory acceptance.

That historical suite used source
`c8178744455bfeca4fcbfca171e7ea68a83c8acfe6ac82c756c3306cec0418e7`
and test`0e4f51b7011fc7d6d50a51fb4cfc7d07f249eacb628c170dd9adc8d0d56dd5f1`.

The historical same-test frozen-source comparison selected R1-R5:0/5 pass,
5 expected missing-refusal failures, exit1,125.814877ms,
observed `2026-12-04T17:41:02.574Z`.
PID3619275/start108744044, RSS/HWM71616KiB, no children and independently
absent. A private VM adapter checks the original source SHA then executes its
unchanged body with the same local helpers; it does not edit the frozen source.
These failures demonstrate the old behavior and remain failures.

Repair evidence: `.artifacts/all25-modeling-repair-20261204-b04d470c/`.
The first old-source run retained a test-hook timing mistake: R1 drift occurred
before verification and refused early. The corrected hook used an already pinned
cleanup input; the final0/5 run proves only the first missing refusal in each
loop: preparation receipt drift, utility explicit-ID collision, input-parent
mode drift, embedded-Core group mismatch and pre-existing dangling utility
symlink. It does not prove later loop scenarios failed on the old source. The
passing40-check run executes all loop iterations on its repaired bytes. The
intermediate39/39 result predates additional late-drift coverage.

Historical original suite remains31/31, exit0,703.989435ms,
PID3414795/start108447178, HWM142508KiB, on original runner
`b91b2621b621f77c8bdcc3c5f519af52b390580c61415694190b64f32577cc57`
and test`5b888263ce859d563094cf0a47b06e3ac4848035a2af2e724105918b27459b03`.
Its evidence stays under `.artifacts/all25-modeling-20261204-b04d470c/`,
including the earlier25/28 failure and all subsequent runs. It did not cover
the five review findings.

Current runner SHA256:
`294f46d9f10dc28c81cec97fcd053bd6bb73d340a7cc1cfdae0905faff688af8`.
Current test SHA256:
`00e8a3e7494cbf8e51c9d38a6cb754d2986f0d93ed27402596fb28f96924d1d8`.

Limits remain candid: no exhaustive hardlink/size/depth/visit stress suite,
every historical login combination, every CLI error or every cleanup-field
mutation was run. Fresh-owner mismatch uses a controlled descriptor observation,
not a real filesystem chown. Filesystem-wide atomicity, live-session freshness,
actual provider loading and business rollback remain unproven. Independent
re-review is required before commit or a real-input readiness claim.
No JVM, service/browser/server, Docker, network or Maven ran.

No real reviewed authorization/identity bundle was supplied, so no real
provisioning manifest was fabricated. Only controlled test artifacts exist.

## 待决策/阻塞

Future offline use, with supplied real private files and their reviewed pins:

```sh
node --max-old-space-size=192 --max-semi-space-size=4 \
  scripts/prepare-modeling-native-provisioning.mjs \
  --input /ABS/PRIVATE/intent.json --sha256 REVIEWED_INTENT_SHA256 \
  --output /ABS/WORKSPACE/.artifacts/modeling-native-provisioning-prepared-fresh-example
node --max-old-space-size=192 --max-semi-space-size=4 scripts/prepare-modeling-native-provisioning.mjs \
  --verify /ABS/PREPARED/preparation.private.json --sha256 PREPARATION_SHA256
node --max-old-space-size=192 --max-semi-space-size=4 scripts/prepare-modeling-native-provisioning.mjs \
  --prepare-cleanup /ABS/PREPARED/preparation.private.json \
  --preparation-sha256 PREPARATION_SHA256 \
  --input /ABS/PRIVATE/cleanup.json --sha256 REVIEWED_CLEANUP_SHA256 \
  --output /ABS/WORKSPACE/.artifacts/modeling-native-provisioning-prepared-cleanup-fresh-example
```

The existing explicit native controlled regression command is
`node scripts/modeling-native-provisioning-candidate.mjs --output .artifacts/modeling-native-provisioning-fresh-example --skip-current-observation`.
It compiles Java and starts a bounded JVM, so it requires a separately granted
coordinator resource window. It is not a real provisioning CLI and does not
execute the prepared live manifest.

Actual mutation still requires source/provider reconstruction, reviewed private
declaration activation and rollback inputs, trusted settings, an authentic
matching native session and a legitimate invocation of the registered native
SystemRuntime's `installData("MODELING_NATIVE_PROVISION")`.
No such callable authenticated deployment channel is established here.
SystemRuntime.installData also invokes other declared module/message/utility
hooks; their initializer/recovery impact must be reviewed before a real run.
Do not synthesize AuthenticationUser/EmployeeContext or bypass Create/CreateEx.

### Six Parent Gates

| Parent | Last Evidence and Present Boundary | Remaining True Workflow Gate |
| --- | --- | --- |
| M01 | `M01-NATIVE-NAVIGATION-20261125.md`, source coherence/grid follow-ups: normal desktop org/menu bootstrap, member fetch empty; five-account preflight retains missing native developer failures | Legitimate nonempty center/member bindings, at least two selectable centers, switching/refresh/deep link/admin-member denials and zh/en desktop/mobile navigation |
| M02 | `MODELING-NATIVE-PROVISIONING-20261202.md`32 controlled native cases; historical31/40 light checks and current30 publication-repair checks at their exact source scope; shared config3/10/6 is historical read evidence | Authentic first binding/registration, coherent same-session config triple, five-entity CRUD/readback, association/cross-center/root negatives and cleanup |
| M03 | `M02-M03-NATIVE-CONFIG-20261129.md` retains both historical editor runs FAILED despite persisted/restored names | Actual guard/500 fixes tied to served bytes, eight editor combinations, CRUD/errors/conflicts/new-session save/restore and read-only refusal |
| M04 | `M04-NATIVE-BOOTSTRAP-PREFLIGHT-20261202.md`: five normal accounts hit missing-binding500; typed denial source tests are not deployed HTTP | Legitimate nonempty two-root viewer/no-access data, all48 role/language/viewport/layout/navigation cells, negative writes, persistence and exact cleanup |
| B03 | `ALL25-FOLLOWUP-20261128.md`: four doc-host cells and one Chinese product lifecycle, bounded to their original roles | Current Development/API Reference interaction and full restricted-organization-admin/other-role matrix, direct API denials and readback |
| B04 | `REAL-ROLE-AND-MQTT-REPAIR-20261124.md`: actual PLM MQTT scoped evidence; iframe shell history remains limited | Native Data Model and IDE CRUD plus real host integration; independent IDE log auth/subscription/publish/disconnect recovery and cleanup |

All six remain open at their existing status. PSPF/PSPFStyle/PSAppType record
read-only policy, UAA/organization/Modeling role distinctions and original
35-plus role/route boundaries remain unchanged.
All25 remains PARTIAL16/ACTIVE3/OPEN4/BLOCKED2/closed0; static120/1401/15
is unchanged. The following source-only observation integration has now
received independent review; genuine runtime/parent gates remain separate.

### Observation Preparation Integration

The previous preparer required a completed observation before it emitted
initializer registration, and had no observer registration/settings recipe.
The new `--prepare-observation` and `--verify-observation` modes in
`prepare-modeling-native-provisioning.mjs` resolve that ordering without
relaxing the existing provisioning/cleanup schemas or Java authority checks.
Input is the exact private `modeling-native-observation-integration-v1`
intent: runId, seven-field trusted expected identity, matching observation-only
authorization,19 source pins, provider and configuration. An expected tuple
is not a genuine session; reviewer/digest labels remain trace references.

Seven candidate artifacts plus a receipt bind both initializer/observer
utility/plugin registrations, the exact native IDs/Core-or-group prefixes,
seven observation-only settings and the existing authenticated DevOps action.
No manifest/journal/provision/cleanup mode or activation is emitted.
Verification reconstructs declarations/settings/invocation, retains private
pin/absence/failure-marker checks, and distinguishes baseline source-model
from the candidate active-model pin. Existing30 control bodies are unchanged.

Current36/36 child-free checks pass, exit0; old-source selected0/1 and first
new-source35/36 fixture-encoding failure remain unmodified. Independent receive
review finds no actionable source issue and reuses these exact matched results.

| Accepted source/evidence | SHA256 |
| --- | --- |
| Preparer | `b3512408e453d0c2bc218ef068f1d823c88dd05db37c12ddc57e627114bf3576` |
| Matching test | `5bcab269d1d9c3a76aec7d84a96fdac1003ca88982a8281c47930a6268680f9f` |
| Author report | `da3254f06b310b280e35b207e7f1066c1765f3475f78be3fc4b3376db0ab0a44` |
| Independent review | `5a68ad467e9ed489571b12888fe545dc23255c4030ac9fc1ac48d9c0065f8eac` |

No Java/provider/active model/configuration or native session was changed.
Next, derive the real trusted expected tuple without invented native fields,
bind reviewed provider/model/settings and recovery inputs, then obtain genuine
same-session OBSERVE output. The resulting snapshot still needs honest
active-model/source linkage and the original full provisioning/recovery
requirements before any native installData creation or cleanup.
