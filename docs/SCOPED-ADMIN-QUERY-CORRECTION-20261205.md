# Scoped Administrator Query Correction

Source candidate first prepared December 5, 2026. The current S1 source has
independent scoped review and a passed, separately released controlled r4
Java/Jackson/MyBatis run. This document update authorizes no execution.
Live HTTP/JDBC/roles, F06/A02, owner/provenance/UI, deployment and parent
acceptance remain open.

## 手册要求

Organization administration requires an assigned native authority, current
organization/tenant scope and server enforcement. Disabling or revoking a
binding must remove administrative query capability from cached tokens.
Ordinary members retain their own role readback. Native bootstrap superuser
is distinct from organization ownership and owner transfer.

## 本地实现观察

The candidate generator now guards all six role-member fetch entries and both
related member-list entries before the service query. It uses the existing
Spring Security context, native entity services, native search context and
MyBatis parameter binding; it adds no authentication provider or global grant.

| Entry | Supported Scope |
| --- | --- |
| `fetchdefault`, `fetchnav` | Assigned organization and native tenant |
| `fetchrolebygroupid` | Persisted group in the assigned organization/tenant |
| `fetchrolebypersonid` | Persisted person in the assigned organization/tenant |
| `fetchrolesbyuserid` | Scoped administrator: owned person; ordinary identity: self only |
| `fetchusersbyroleid` | Persisted role in the native tenant; returned members remain organization scoped |
| `{roleId}/member`, `listbyroleids` | Persisted role identifiers with owned member associations |

Admission rechecks the active persisted person, exact current direct enabled
binding, active scoped role and that same role's API operation grant. Cached
permission from a disabled role cannot borrow another active ungranted binding.
Native superuser and existing explicit native operation `all` grants retain
their separate authorization paths; a scoped identity cannot use the latter
to bypass its current binding. None is treated as organization-owner evidence.

Requested organization/person/group/department/binding/role references and
supported native parent references are checked against persisted objects.
The role-member path parameter represents a role identifier, matching the
existing native list operation. Conflicting path/body role identifiers refuse.

Each public query overwrites caller-supplied reserved scope values with a
private immutable Java scope object. The scope is a newly defined server
extension in the existing datacontext Map, not a presumed runtime field or
client flag. Caller organization filters never establish authority.

The generated mapper places fixed scope predicates inside a derived table,
before ordinary outer query filters. Organization/tenant and associated native
person/group/role checks use bound parameters. Scoped administration also has
a SQL existence check for the active actor/binding/role/operation grant.
Role lists use bounded parameterized foreach values; public query preparation
removes the legacy raw role-list SQL input. Normal typed native query filters
remain available; raw custom conditions/data-query lists and raw filter
operators refuse before public query materialization, including the bootstrap
superuser path. Internal native role loading without the server scope
retains its previous mapper path.

A cached identity still carrying the scoped authority fails its live binding
check after disable/revoke. If the native framework has already refreshed it
to an ordinary identity, it can only perform self readback. The proposed HTTP
matrix selects an owned peer to test administrative query revocation, so a
legitimate self read is not mistaken for administrative access.
Ordinary self reads also work without an organization. They remain person and
tenant bound; group filters require a persisted native membership. Account
status follows the native login rule: `0` is disabled, while null/nonzero
status is not newly rejected by this query path.

### Creator Ownership Interface

`prepareCandidate({root, output, onOutputCreated})` accepts an optional synchronous
callback. Its type is validated before mutation; the canonical `.artifacts`
parent must already exist. An exclusive, nonrecursive mkdir creates output,
then the callback runs immediately before anchor/baseline/materialization work.
Preexisting/dangling output never calls it. Callback or later failure propagates
with the partial output retained for the caller that obtained creation proof.
Thenable completion refuses. This interface does not itself authorize cleanup.

## 当前版本验收证据

### Current S1 Source And Controlled r4 Acceptance

The independent F1-F3 review accepted the exact compatibility correction
subject to actual native validation. Its report SHA256 is
`fbcb7c6804c9211453aa30c654b098c4b4f29dbf2def23acd0d10931f1596097`.
The finite-number guard runs after the first Jackson serialization, but before
native select-condition materialization/binding; no stronger pre-serialization
guarantee is claimed. Root separately reviewed the r4 URL-only controller
correction and granted one complete fresh attempt.

The exact preparer/test source checkpoint passed36/36 selected child-free
Node controls, with the unconditional compile case excluded. Its three
old-source controls remain0pass/3fail. These are retained source evidence;
neither that suite nor any native command was rerun for this document edit.

That r4 attempt actually passed: outer exit0, compiler exit0 and the complete
strict harness exit0. It used the current14 generated bodies,13 Java inputs
(eleven candidate bodies, harness and unchanged origin witness),266 ordered
dependencies and34 freshly extracted outer classes. It emitted19 fresh
major52 classes. All13 candidate and13 native origins were accepted with
before/after CodeSource, resource and class-byte checks. All48 synchronous
records (one listing,34 extraction,13 provenance) were complete. Returned
synchronous PIDs are not live start/exe/HWM identity evidence.

The strict harness executed the eight entry bodies, actual native DTO mapping,
Jackson value conversion, repeated native materialization and all twelve
MyBatis BoundSql statements without opening a datasource. Its unchanged
CSV/list positive requires exact ordered outer mappings. The expanded typed,
literal-prefix, date/number/boolean, Boolean-tree, raw-input, current-binding,
same-role grant, association, parent, self and internal-path checks also ran.
The source and controlled Java gate is satisfied for these exact inputs and
controlled service collaborators; returned database rows and live role flows
were not exercised.

Private r4 evidence, under
`.artifacts/scoped-query-s1-compat-native-20261206-root-r4/`:

| Evidence | SHA256 |
| --- | --- |
| Original `result.private.json` | `f66be4ca71b64bb6cc9e1e61daa4ea580179c1efec4f3c110a04af4e62524fa9` |
| Operative `plan.private.json` | `134a11b05e1ee0a294033e0c12d406c93764c3a324b257df0ec7241c8634976b` |
| Independent `release.private.json` | `8b245e0a16b1d9fa5db9c785c18a54a0749d55188366c90b0f1331edc9050d91` |

The independent checker exited0 and rechecked442 operative input rows, all19
class outputs and26 origins. It corroborated native identities against host
observations, found all13 recorded host identities absent, the original
process group empty and the owned scratch absent. Root subsequently confirmed
checker PID2491293 absent. Original verdict and independent release are
separate records.

The unchanged bounds were parent85s/isolated75s, compile30s/harness25s,
Node heap/HWM192MiB, Java heap160/meta96/code32MiB/HWM384MiB/CPU2/stack512KiB,
scratch64MiB, streams2MiB and class output8MiB/256classes. The run used six
isolated namespaces and a read-only host; it has no hard aggregate cgroup
memory-cap claim. Observed compiler/harness HWM were214620/144700KiB.
No shared service, HTTP/JDBC, Docker, account or schema action ran.

Current delivery source pins, relative to `scripts/`:

| File | SHA256 |
| --- | --- |
| `prepare-native-scoped-admin-source-candidate.mjs` | `fea11d3688b40f10365e6b17520f9fea974c008faeb3561ffe4de203e9917fc6` |
| `tests/native-scoped-admin-source-candidate.test.mjs` | `45833314bc33770cd51d8d7c43e8cfe25d88baa8ff44f219e2c7895ef77928a6` |
| Required `fixtures/OwnedScopedAdminNamespace.mjs` | `e834dd548cedaff188503e2255d9b827ab8146b28b6f403a2ec977745c969bee` |

The current policy/harness/manifest pins appear in the compatibility history
below. The strict CSV/list method remains4038bytes/SHA256
`34cd107be96811de59c9b1a7402865c3f2204d3b2ae9445f81a30df376a22d7b`;
the creator callback remains934bytes/SHA256
`5fb67bb274e5c3efb06263ae0fc094ea5245161a0ff1b290f79a9057b97c5f55`.
The native r4 input document was27399bytes/SHA256
`e6ca9e34b7be13d614daf78732af03e39cd15e3c2e9f2e87f246767a206621e3`.
This reconciliation changes only the document; its delivery hash is recorded
externally in the private report to avoid self-reference. Native receipts and
their original document pin stay immutable; the checker is not rerun.

### Preserved r3 Controller Failure

The original r3 attempt remains FAILED, outer exit1, despite compile0 and full
strict harness0 with19 major52 classes. After35 synchronous calls it compared
Java `file:/.../runtime/classes/` with Node `file:///.../runtime/classes/` as
raw strings and failed before the native provenance loop; no origins were
accepted. The resource comparison had the same representation issue. Its
result SHA256 remains
`b268ea77e29937342a10fd80a88067e3bbad675b5269b9f8023a1f3bca342cfe`.
Its separate checker exited0 and released the owned resources, with release
SHA256 `1a60b1a45a82673deb405f91bec189b48b0f77b85cb44026c1437281a89cf752`;
that did not change the failed original verdict.

R4 uses the standard URL parser for equivalent local file URL forms while
retaining the exact expected canonical location/resource paths and rejecting
wrong scheme, explicit authority, path/class, query or fragment. It preserves
the recorder's intended-byte publication checks, frozen witness/tool/JDK
authority, original producer-plan binding, class bytes and provenance checks.
The retained N1/N2/N3 controller counterexamples and all earlier red/source/
native results remain at their original pins.

### Historical Q2/Q3 Native Parent And Parameter Projection Correction

The following checkpoint predates current compatibility acceptance. Its
uncompiled status and source counts describe that checkpoint only.

The independent re-review confirmed Q1's map-loss repair, then withheld the
source for Q2/P1 and Q3/P2. Native parent names are Strings, and the native
Entities enum has an `equals(String)` overload; the old Object local selected
enum identity equality. The policy now retains the String type and the
harness uses all six actual `codeName` Strings. Persisted parent organization,
person/group/department/role and DC checks remain before materialization.
Prepared native cases include all six own parents, each foreign counterpart
and an unknown parent.

Native parameter-mode SearchConditions resolve `$.<selector>` while creating
the select condition. The corrected source installs already validated
normalized selectors in both native maps before that step, then reacquires
datacontext and installs final immutable scope/selectors as in Q1. Validated
CSV/list role aliases are available during typed `IN` materialization and are
removed before the mapper sees the final parameterized role-list projection.
Raw/caller scope and custom/dataquery inputs are still removed/refused before
materialization. No native API or authentication provider changed.

Four new inert source/harness controls extend the previous25 to29. The final
run passed29/29, fail/cancel/skip0, exit0,152.061776ms,
PID1508817/start2855112/HWM89648KiB, heap192/semi4, no children,
zero native/Worker/execve attempts and restored hooks. All prior25 test bodies
are unchanged. The three new old-source controls intentionally failed0/3;
the reviewer's original0/3, both original Q1 failures and the old refused unzip
selection remain unchanged. A first corrected-source attempt failed during
Node import because of a new template delimiter; its exact source/log/receipt
is retained. An intermediate scalar-only run passed29/29 before the final
CSV/list extension; it is not attributed to the final source.

The prepared actual Java harness now constructs real parammode SearchConditions
for role/user/member selectors, ordinary self/no-org and CSV/list role `IN`.
It checks exact **outer** `ew.paramNameValuePairs` ParameterMapping identities,
column/operator and resolved values, then repeats real materialization and
BoundSql generation. Inner scope parameters cannot satisfy these assertions.
Bootstrap and explicit-all positive paths now each precede raw custom,
dataquery and nested custom/exists/notExists refusals while the real native
`selectCond` remains null. All eight original entries and existing authority/
revocation/association/status/internal-loading cases remain.
**At this checkpoint these Java/Jackson/MyBatis controls were uncompiled and
unexecuted.**

Historical Q2/Q3 source/test/fixture SHA256:

- Preparer: `555313d94540f6cfe346e7c58659605024586560728af30aad0fa238672c8b9d`
- Test: `4241c422fc472ffa102f215c698b1e093e2eef3a998c9d09fa60dba14c707ae1`
- Namespace, unchanged: `e834dd548cedaff188503e2255d9b827ab8146b28b6f403a2ec977745c969bee`

The934byte creator prefix remains
`5fb67bb274e5c3efb06263ae0fc094ea5245161a0ff1b290f79a9057b97c5f55`;
S2 runner/test/doc are unchanged. New private evidence is under
`scoped-query-q2-q3-20261206-e6cb9ecd`; the directory uses the task's label,
while actual process observations are December5 UTC. The14 generated-body
inventory changes only the policy from Q1:
`c69e6ad21f95e69bcd39571a9e14a68cd2c4322cd50eb4ca4ebc3ad5bddcf40b`.
Manifest:
`2fd5388bddde50e1b7b37f9506c3fbe2b64f72fd51475d940e8d15a38e583017`.
Prepared Java harness:
`b38c465fb5b6a94dd3e2bf0ca95ed54edfc56e623033fc77c22ed63704cbf7a1`.

Exact final focused command:

```sh
SCOPED_QUERY_CHECK=q2-q3-green-3 node --max-old-space-size=192 --max-semi-space-size=4 \
  --import ./.artifacts/scoped-query-q2-q3-20261206-e6cb9ecd/observe-node.private.mjs \
  --test --test-isolation=none --test-concurrency=1 \
  --test-name-pattern='^(candidate |private candidate |native role-member DTO |output creation callback |query )' \
  scripts/tests/native-scoped-admin-source-candidate.test.mjs
```

At this checkpoint the source was submitted for independent re-review; neither
source nor parent acceptance was claimed. A separately granted native stage
was required to prove actual compilation/current class origins, all parent
paths, exact outer scalar/list
bindings and repeated Jackson/MyBatis behavior before a later HTTP/JDBC stage.

### Historical Q1 Correction, Withheld For Q2/Q3

The independently reviewed `24ebf46f...` source checkpoint below was withheld:
native DTO mapping replaces params, and the first native `getSelectCond()`
rebuilds datacontext through Jackson/JsonAnyGetter. Its constructor map is no
longer authoritative. Installing scope/selectors there allowed the mapper to
take its legacy branch. The retained reviewer failure and the new old-source
red control are source/dataflow evidence, not an executed runtime exploit.

The corrected policy captures and validates selectors, current admission and
persisted associations first. It rejects raw custom/dataquery conditions and
raw `$custom`/`$exists`/`$notExists` filter operators before materialization,
while retaining typed bound filters. It then calls the existing native
`getSelectCond()`, reacquires `getDatacontext()` and installs the immutable
scope and every normalized selector into that map. Native subsequent calls
reuse the initialized select condition and map. No native runtime field or
mapper bypass was invented; the mapper and resource bodies remain unchanged.

The new focused Node run passed25/25, fail/skip/cancel0, exit0,
149.26777ms, PID1367318/start2612604, HWM90108KiB. Heap192/semi4,
60s/448MiB/2MiB-stream bounds, no children, zero native attempts and hook
restoration were recorded. Its25 controls are the prior21 plus four lifecycle,
raw-input, native-harness and BoundSql source controls. The old-source red
control intentionally failed0/1, exit1, PID1341576/start2585012,
HWM56360KiB. Its exact source body and both outcomes are retained.

The prepared Java harness calls real native `getSelectCond()` before its
service-boundary scope inspection, repeats it, and checks map/scope/selector
stability. All eight actual entries cover empty and nonempty native DTO maps;
extra cases cover user/member selectors, role CSV/list normalization, all six
supported native parents, ordinary self/no-org/status compatibility, current
binding/grant denials and the native internal role-loading path. Raw-input
denials additionally check that the real native `selectCond` remains null.

The same harness now requires the exact candidate mapper XML path, loads it
through MyBatis `XMLMapperBuilder` with databaseId `mysql`, and prepares actual
`BoundSql`/parameter mappings for all twelve search/list statements, scoped/
self/global/explicit-all and internal contexts. It checks repeated generation,
live scope predicates and bound values without opening a datasource.
**At this checkpoint all these Java/Jackson/MyBatis checks were uncompiled and
unexecuted.**
The Node controls inspect prepared bodies and a bounded native-API dataflow
witness; they do not establish native behavior.

Historical Q1 preparer/test/fixture SHA256:

- Preparer: `c0021ea0f7d77aae48e568a3bf871842ce307b1bfe66623631f9c292e64b6d76`
- Test: `db5a7014c767a6f6cfe78850d9e2a6ba87504bc69eac4a759d0207ed83fe9c58`
- Namespace, unchanged: `e834dd548cedaff188503e2255d9b827ab8146b28b6f403a2ec977745c969bee`

Creator callback prefix remains exactly934bytes,
SHA256 `5fb67bb274e5c3efb06263ae0fc094ea5245161a0ff1b290f79a9057b97c5f55`;
all seven creator controls still pass. The separate accepted S2 receipt
`f8e1bc556207ef87672b955e49b4a8aafda8b9dcdb9f6ef9de4d8b811237c13b`
and runner source were not changed.

New private evidence is under
`scoped-admin-query-lifecycle-fix-20261205-e6cb9ecd`. The freshly generated
14-body candidate changes only the policy relative to the withheld checkpoint:
policy `45b61f2aa80abf87e91cb496897c9febed8fd29280f2a234c9430af856e014f3`;
manifest `ca8504ec7d46f23fe813ce4cde39fc41b11868aa0fbfb487224bd38765416c23`.
The prepared Java harness is
`ba34d0b3a2bc8d6d2c4d3d370394e65c078fa8604fe8a539a43e436f13fe4956`.

The exact focused command uses the new private observer:

```sh
SCOPED_QUERY_CHECK=lifecycle-green-1 node --max-old-space-size=192 --max-semi-space-size=4 \
  --import ./.artifacts/scoped-admin-query-lifecycle-fix-20261205-e6cb9ecd/observe-node.private.mjs \
  --test --test-isolation=none --test-concurrency=1 \
  --test-name-pattern='^(candidate |private candidate |native role-member DTO |output creation callback |query )' \
  scripts/tests/native-scoped-admin-source-candidate.test.mjs
```

### Historical Guard Delivery, Superseded By Q1

The old generated resource was frozen before edits. A bounded red source-contract
check records all three missing admissions and intentionally exits1. It is
evidence of missing generated guards, not a runtime exploit.

The final focused Node run passed21/21, fail/skip/cancel0, exit0,
159.464095ms, PID1106764/start2177382, HWM90956KiB. It used heap192/semi4,
60s/448MiB/2MiB-stream bounds, no children and zero native attempts.
Its21 checks comprise six existing source/matrix checks, seven real creator
controls and eight query generation/harness/declarative-HTTP controls.

The actual generated Java harness now calls all eight controller entry bodies
and the real policy with controlled native services and Spring Security types.
It prepares own/foreign, missing/disabled/revoked binding, revoked operation,
permission borrowing, forged scope and ordinary-self controls. These Java
controls were **uncompiled and unexecuted** at this checkpoint. Node checks inspect
the actual generated bodies; they do not establish Java/MyBatis/JDBC behavior.

The isolated HTTP fixture adds ordinary reader and owned-peer data through
native APIs, meaningful nonempty owned queries, foreign associations, operation
and same-token binding revocation, self readback and exact fixture cleanup.
Those scenarios were not run and have no current HTTP pass count.

One earlier Node command used an incorrect negative test-name filter and
selected the unconditional compile test. The independent child guard rejected
its first unzip request before any process started:19 source tests passed,
one test failed, native-attempt count1, actual native children0. This failure
is retained separately; it is not compilation evidence. Subsequent commands
use an explicit positive name list and have zero native attempts.

Exact final command:

```sh
SCOPED_QUERY_CHECK=query-source-controls node --max-old-space-size=192 --max-semi-space-size=4 \
  --import ./.artifacts/scoped-admin-query-correction-20261205-e6cb9ecd/observe-node.private.mjs \
  --test --test-isolation=none --test-concurrency=1 \
  --test-name-pattern='^(candidate |private candidate |native role-member DTO |output creation callback |query )' \
  scripts/tests/native-scoped-admin-source-candidate.test.mjs
```

The private observer requires `SCOPED_QUERY_CHECK` and refuses child/Worker
creation. Namespace JavaScript syntax also passed without executing its body.
Private evidence is under `scoped-admin-query-correction-20261205-e6cb9ecd`.

Historical guard source/test/fixture SHA256:

- Preparer: `24ebf46f39cd7daea0f33dd575527669fc6319a4e158fd44ffaaad5fa16bf6cd`
- Test: `5d6ebb54f63f1d2716075785d5553609d50baf1317ef5e4c8e4bffa38bbbf8b8`
- Namespace: `e834dd548cedaff188503e2255d9b827ab8146b28b6f403a2ec977745c969bee`

These historical pins were source-tested, then withheld by the independent Q1
review. They remain bound to their original evidence. At that guard-delivery
checkpoint the documentation was not claimed as an execution input.

## Historical Q4: Actual Java 17 MyBatis Failure And Collection Property Correction

Under the December6,2026 artifact label (actual observations December5 UTC),
root compiled the then-current eleven generated Java bodies, the unchanged
native harness and a separate origin witness. Compilation
exited0, producing19 classes. The real harness then exited1 at the first
legal query: MyBatis3.5.9's OGNL attempted reflective access to
`Collections$UnmodifiableCollection.size()`, which Java17 refused with
`InaccessibleObjectException`. The failure and its complete stack are
retained privately; it is not a passed query or a database result.

The generated XML now uses OGNL's collection `size` property in both the
immutable final scope and the temporary bound-role selector. The policy
still owns an immutable copy. No Java module access flag, mutable permission
list or weakened query assertion was introduced. Thirty child-free controls
pass at this source. A fresh rerun compiles successfully and passes the old
reflection failure, but the unchanged harness then fails
`exact two outer role-list ParameterMappings`. CSV/list parameter binding
therefore remained open at this checkpoint; there was no complete
Java/MyBatis acceptance.

The failed run used fresh34 outer archive classes and266 ordered local
dependencies, six isolated namespaces and a read-only host filesystem with
one private64MiB scratch. It has no dedicated aggregate cgroup memory cap.
Compiler/harness observed HWM were216232/139632KiB. Both Java commands and
their observed descendants exited. No shared service, JDBC connection,
HTTP call, account or Docker action ran. In the rerun the observed compiler/
harness HWM were216568/144412KiB. Root separately rechecked426 operative
inputs, both19-class inventories, recorded host identities and the absent
private tmpfs; it removed only the two empty owned host mountpoint directories.
The first release checker mistook those empty directories for live tmpfs.
Its failure is retained; corrected release does not change either failed
test verdict. No dedicated cgroup was created or claimed released.

## Historical S1: Cached IN Parameter Collection Correction

The two retained Q4 actual native attempts remain failed. r1 compiled19 classes
then failed on Java17 reflective collection `size()` access; Q4 changed only
the two XML expressions to `size`. r2 compiled19 classes and then failed the
unchanged positive `exact two outer role-list ParameterMappings` assertion.
The actual receipts were observed December5 UTC under their20261206 task
labels. Those failed attempts establish no complete Java/MyBatis acceptance
or HTTP/JDBC result.

The local native API explains the second failure: parameter mode first
creates `"$.role_id"`, QueryFilter.in(String) converts it to the collection
`["$.role_id"]`, and QueryWrapperContext resolves placeholders only when
the condition value itself is a String. Validation has already cached that
QueryFilter before select-condition materialization.

The candidate policy now normalizes parameter markers in that same cached
native filter, after current authorization/association checks and validated
selector projection, before getSelectCond. Collection-valued IN/NOT IN
markers become bounded immutable bound-value lists, preserving order and
literal collection elements. Scalar markers remain with the native resolver
after required nonnull/type validation, preserving its single lookup.
Missing/null/unsupported parameters deny before materialization. The native
BeanSchema still resolves fields and the native QueryWrapper still creates
parameter mappings; no SQL, runtime/dependency change or add-opens was added.
The final immutable scope, alias cleanup and Q1/Q2/Q3/Q4 protections remain.

Thirty-three focused child-free Node controls pass, fail/skip/cancel0,
exit0,168.294488ms, PID1845089/start3543473/current VmHWM91188KiB,
zero native/Worker/execve attempts. The original30 bodies, including Q4's
property test, remain unchanged. Three new old-source controls first failed
0/3. These new controls inspect generated source and an explicit native
dataflow model; they are not Java/Jackson/MyBatis results.

The current harness keeps its original CSV/list positive method and exact
ordered outer two-value/repeated-binding assertions byte-for-byte. It adds
only related missing-list/scalar, raw-operator and disabled/revoked same-token
cached-list refusals. At this checkpoint the new harness and policy were
**uncompiled and unexecuted**; root owned any separately granted actual
re-execution.

Historical cached-collection source pins:

- Preparer: `5127cea7f18c2ea919a830e8820ff2873cb0f9a9077e819753ebdbef9eb27c0a`
- Test: `fa150bc3d4ab8314e1b82249a1602f16f8cd605af64c950bcc577fe94fba07e8`
- Generated policy: `8a47645c900097e62a7bcc359dd4506039b7bd98ca2fae5d681d19728aec32dd`
- Generated harness: `c8460c98d5147de39ce8ae918694e67e4815e2820ba0ae7381bb58058326e413`
- Candidate manifest: `3c039175de7665bccbc07ba3aea80ad8e8334c938ac7b73d3bb992e272ba86cf`

All14 generated bodies are pinned privately; only policy differs from Q4.
The Q4 mapper remains
`623b3b10e0a171f68d81aa3d31499cf4adcc64039f4bf0d29f5a71dcd10c0d3d`.
Evidence, all failed attempts and the finite future native proposal are in
`scoped-query-s1-collection-20261206-e6cb9ecd`. No r1/r2 runner, native
runtime/dependency, Namespace/S2 or frozen accounting artifact was changed.
The934byte creator callback is unchanged. At this checkpoint source and parent
acceptance remained open; a new native grant first had to bind the exact
sources, pinned266 dependency order/JDK/outer-class inputs, fresh19-class
output/origins, resource
and release evidence before later HTTP/JDBC/role validation.

## S1: Native Parameter Compatibility Correction History

Independent F1-F3 source review withheld the preceding Q5 source. Its
examples were native API/source observations, not executed Q5 Java failures.
The preceding scalar precheck lacked typed bean properties, rewrote literal
Collection values beginning with `$.`, and rejected Date objects before
native Jackson conversion. The preceding Q5 compatibility claims are
superseded by this correction; all prior source/native failures remain.

After unchanged authorization/association checks and normalized selector
projection, the candidate now obtains the same complete
`JacksonUtils.toObj(context, LinkedHashMap.class)` value view used by the
native wrapper. Scalar validation uses that serialized view. Typed filter
properties such as `n_member_name_eq` and Date/SQL Date/Timestamp parameters
follow the actual native serializer. No date conversion or runtime type
was invented. Referenced raw nonfinite Numbers remain refused even if
Jackson would stringify them. Missing/null/unsupported serialized values,
oversized strings/lists and null list items retain explicit refusal rules.

Only a real String reference in SearchCondition parameter mode establishes
list-reference provenance. The policy locates each top-level cached native
filter by identity, pairs GROUP/ITEMS children in their native order, and
normalizes only the corresponding referenced list condition. Literal
IN/NOT IN Collections retain their original values and order, including
`$.literal` with or without a matching params key. The native Boolean tree,
BeanSchema field resolution, parameter binding and wrapper cache remain in
place. Q1 final map reacquisition/scope, Q2 String parents, Q3 selector
projection, Q4 collection properties, direct enabled same-role authority
checks, self compatibility and immutable role sets are unchanged.

Three new source contracts first failed against frozen Q5 (0/3, exit1).
The final selected Node/source controls and process receipts are retained
privately with exact counts; none executes Java, Jackson or MyBatis.
Thirty-one prior controls remain byte-identical. Two Q5 source/model
controls were corrected to require provenance and the native value view;
their former mixed literal/reference model was not valid native behavior.
The strict native CSV/list positive method remains byte-identical.

At preparation, the expanded **uncompiled, unexecuted** Java harness covered
real resource, DTO mapping, policy and MyBatis outer-binding positives for
typed properties, literal-prefix IN/NOT IN with/without matching keys, three Date classes,
numbers/booleans, referenced typed lists, GROUP OR and ITEMS. Date values and
types are compared with a separate actual native mapping/materialization
oracle, without assuming epoch/string conversions. Exact outer mapping
counts/field/operator/order/value/type and repeated SQL/wrapper/map/scope
identity are required. Positive queries must reach the service; an
authorization refusal cannot satisfy them. Related null/unsupported/
nonfinite/oversized scalar and empty/oversized/null-item list refusals are
also prepared. The exact final harness subsequently passed in r4 as recorded
above; these preparation statements do not replace that actual receipt.

Current source pins:

- Preparer: `fea11d3688b40f10365e6b17520f9fea974c008faeb3561ffe4de203e9917fc6`
- Test: `45833314bc33770cd51d8d7c43e8cfe25d88baa8ff44f219e2c7895ef77928a6`
- Policy: `c6b12ea0d4b28b8fb93caf08c5622205dbd74aee9b484bcc9a0a1d5592ddd978`
- Harness: `bedace076c6420468f748eefcf9cded6a11cb8ff0ec1dbb1b35c5a97a868a8c3`
- Manifest: `40e065a0599db65519edbbe1d9d67a402f33c653275b722c22318bd711812bce`

All14 generated body pins and before/after diffs are private under
`scoped-query-native-compat-20261206-e6cb9ecd`; only policy changes from Q5.
The934byte S2 creator callback and Q4 mapper bytes are unchanged. Old r1/r2
Java results, r19 native66/physical22 denials and r66's original13/14 body
comparison remain bound to their original bytes. Prepared Q5 readiness/
driver artifacts remain unchanged and unexecuted. At this preparation
checkpoint the new source still required independent review and fresh root
readiness/driver/target authorization. The later scoped source/r4 acceptance
above supersedes that pending Java gate, without attributing a pass to Q5
artifacts or claiming HTTP/JDBC, deployment or parent acceptance.

## Delivery And Clean Checkout Dependencies

The preparer, its test and this document are one S1 delivery, with the current
namespace fixture required by the test's declarative HTTP-scenario check.
Omitting that fixture makes the selected source test incomplete. The optional
creator callback is part of the same preparer bytes used by S1 and consumed
by the separate S2 runner; its934byte prefix and original creator controls
remain unchanged. Root decides the coherent source commit after the separate
S2 callback/fixture closure assessment. This document does not accept S2 or
change its runner, tests or ownership policy.

The local dependency closure has distinct requirements:

- **Module/source checks:** Node built-ins plus
  `scripts/inspect-native-scoped-admin-contract.mjs` (SHA256
  `e303ab102192eead22bf8c7d13e1a3fef55c92b32937c11068c365b4c0855a77`),
  the exact baseline files under `standalone-uaa/source/` and
  `standalone-uaa/starters/`, and `standalone-uaa/provenance.json`.
  The model is
  `standalone-uaa/source/uaa-core/src/main/resources/static/model/cn/ibizlab/PSSYSDBSCHEMES/DEFAULT.json`.
  The imported contract helper reads its complete declared `sourcePaths`,
  including the Hub `WFRoleTypes.java`, `UserSessionKeys.java` and
  `PSModelEnums.java`; the tests also read native filter/Jackson/Entities and
  DTO-mapping sources. The complete per-file source-input inventory is
  retained in the private delivery report. There is no npm dependency for
  these modules.
- **Deterministic baseline/schema evidence:** generation needs an existing
  canonical `.artifacts` parent and a fresh output child. The retained
  `.artifacts/native-nonadmin-fixtures/6189aef47735/00-schema-only.sql` is
  needed to reproduce the manifest's observed physical-schema metadata.
  The generator and selected tests tolerate its absence and can still report
  migration required; that is not a current physical-schema observation.
  The provenance's selected
  build/starter reports must remain available to substantiate its origin
  claims; reconstructed compatibility does not authenticate original source
  or license provenance.
- **Controlled native reproduction:** the accepted r4 plan pins the14 generated
  bodies, harness,3338byte origin witness, runtime outer archive,266 ordered
  local JARs,34-class extraction descriptor, exact JDK/tool/support descriptors,
  recorder, driver, readiness, reviewer decision and separate grant. These
  private inputs and namespace capabilities are not supplied by a `scripts`
  checkout. Reproduce from a separately reviewed fresh target and allocation,
  rather than reusing the consumed r4 target. The preparer CLI and the test's
  unconditional `sealed JDK compiles...` case launch native work through a
  different helper; running the whole test file is not an inert doc check or
  an equivalent r4 command.
- **Future owned HTTP/JDBC fixture:** additionally requires
  `scripts/rehearse-owned-scoped-admin-http.mjs`, its test,
  `fixtures/OwnedScopedAdminNamespace.mjs`, `OwnedScopedAdminApplication.java`
  and `OwnedScopedAdminBootstrap.groovy`, plus their reviewed retained
  JDK/archive/dependencies/schema/MySQL/Redis inputs and owned resource plan.
  Merely including these files grants no launch and establishes no live result.

A clean checkout of only the changed preparer/test/doc files cannot reproduce
these workspace-dependent checks. Raw private artifacts, credentials and
runtime payloads remain outside the source commit. Historical commands below
the evidence heading depend on their exact private observers and inputs and
are retained as receipts, not blanket clean-checkout execution instructions.

## 当前隔离 HTTP/JDBC 证据

2026-12-06 JST，新r3使用已push的`scripts@5caa331`，原CLI退出0，
既有`readScopedAdminReceipt`读取同一完成包也退出0，状态
`PASS-NATIVE-SCOPED-ADMIN-HTTP`。实际窗口为
`2026-12-05T23:44:06.761Z`至`23:44:49.970Z`。
114项记录包括111真实HTTP和3备份恢复一致性检查，不是114个父项。

原生Liquibase/克隆迁移后的服务执行了普通自身兼容、同组织peer/Nav/角色/
成员/组/list查询、受限组织CRUD、关联篡改/跨组织/全局提权拒绝、
绑定禁用/删除及新登录读回。38次权限拒绝的八个完整作用域表快照均一致。
操作撤权先独立GET角色/权限行，再原生DELETE，物理计数1→0；
原令牌Nav403、另一操作非空200，按原增量接口只恢复被删权限后计数0→1，
同一令牌Nav非空200。三个操作及此前Nav的令牌摘要严格相同。
没有刷新令牌、缓存清空、共享写入或SQL角色配置。

两次非空备份恢复各21表元数据/数据一致；更早的初始化前检查为0表，
单独保留。迁移第二次无变更。原生fixture清理的五个计数均0，两个自有schema
均移除；独立复核确认精确unit not-found/inactive/MainPID0、cgroup/记录进程/
候选目录缺席，所有906冻结输入前后匹配，无recording failure。
unit实测内存上限2147483648、CPU200%、仅lo及1536MiB tmpfs；
teardown使用151834624字节、回执2318556字节，不将其称为运行峰值。

| 当前私有证据 | SHA256 |
| --- | --- |
| 原始r3完成包报告 | `b48037d9509be3b44a054a2811f9443d80f9549d200e55009adb378f9af98318` |
| 独立实际撤权/恢复与释放复核 | `15708f2aa839bee85613d7bcaa5384e0627643efed49fff6d9d09749b33427aa` |
| 906输入冻结 | `03afb9ecec17231c295ab7801b989b2f5b920a35e4fff5e153b019208d7592ec` |

独立复核第一次因传相对路径被严格读取器拒绝，退出1且未发起业务；
后续只更正绝对路径读取参数，独立复核退出0，没有重复业务运行。
此前r1员工号重复400、r2把增量授权误当替换而未真正撤权的200失败原样保留。
新fixture18项受控检查另行通过，不能替代上述真实HTTP/JDBC结果。

## 待决策/阻塞

Current controlled Java/Jackson/MyBatis and independent owned release gates
have passed at the exact r4 pins above. Source delivery and S2 fixture are
now delivered at the exact commits above. Each additional native attempt
still needs its own fresh target and bounded resource decision.

The owned r3 HTTP/JDBC results support only their recorded routes, roles
and English handler requests. Complete tenant cases, bilingual handlers,
GUI/shared adoption and remaining route variants still need corresponding
real evidence. Controller/service collaborators and datasource-free BoundSql
alone do not satisfy them.

F06/A02, owner assignment/transfer, authenticated source/license provenance,
real multi-role UI/API workflows, deployment/adoption and parent/full25
acceptance remain open. No shared runtime or database state was changed by
this delivery or the controlled r4 run.

Historical r19 remains66 HTTP checks/22 physical denials at its original source.
The r66 comparison remains13/14 matching generated bodies with its original
person-mapper difference. Both receipts and their artifacts remain unchanged;
neither result is attributed to this new query source.

The source is still independently reconstructed compatible source, not an
authenticated recovered original. Owner uniqueness/delegation/transfer,
production deployment, full UI/localization and complete F06/A02/parent
acceptance remain separate gates. No shared schema/model/provider/runtime,
global checkpoint or acceptance flag changed.
