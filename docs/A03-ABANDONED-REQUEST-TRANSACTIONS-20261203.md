# A03 Abandoned Request Transactions

Status: **DEFECT-REPRODUCED-ABANDONED-REQUEST**, acceptance false, exit 1.
The approved fresh r2 run reproduced six physical transaction leaks through
the next HTTP request in all six scenarios. It finished at
`2026-12-03T06:51:08.238Z`, or `2026-12-03 01:51:08` America/New_York (EST).
The first fixture compile failure remains immutable. Production files and all
prior A03 files remain frozen; the proposed source/API change below is not
implemented or authorized by this negative task.

The previous current-source 32-request Servlet receipt explicitly completed
every physical owner and does not cover abandonment. This task does not count
that receipt as abandoned-transaction acceptance or close the A03 parent.

## 手册要求

Current evidence must distinguish logical request cleanup, physical ownership
and durable outcomes. Probe-only controlled authentication is not genuine role,
business or shared-deployment acceptance. This task changes only five new
runner/fixture/test/doc/record files and performs no shared service/SQL/HTTP,
grant, Docker, download, restart/reload/cache, staging, commit or push operation.

## 本地实现观察

The same seven production sources remain pinned to
`ibiz-service-hub@f4a43f2f52d2cdf1ec534279d3578d2f76aedd3d`.
AuthorizationFilter calls `ActionSessionManager.clearThreadState` at entry and
exit. That method closes logical ActionSessions and removes response state;
it does not inspect the utility's manual transaction stack or complete a JDBC
status. `TransactionalUtil.begin` pushes a private status/manager context, and
only explicit manual completion pops it. The optional token getter exposes
context identity, not request ownership or a rollback-to-boundary operation.

The native result confirms this gap. No production code was changed to produce
or conceal it.

## 当前版本验收证据

The fresh fixture executed six
abandonment scenarios: REQUIRED return/throw, standalone REQUIRES_NEW
return/throw, and REQUIRED outer plus REQUIRES_NEW inner return/throw.
Each starts a real utility-owned manual transaction inside true HTTP, writes
its own H2 row, registers a future through an owned logical scope, then leaves
the physical status unfinished. A separate next HTTP `inspect` request on the
same Tomcat worker observed:

- Exact top token and JDBC resource identity remain current.
- Each recorded status remains incomplete and rows remain independently
  uncommitted.
- Physical callbacks have not run, although logical request markers cleared.
- The next-request result is an explicit HTTP 409 physical-leak observation,
  rather than an HTTP 200 acceptance claim.

Throwing scenarios also inspect true ERROR dispatch and exact original
exception identity in its cause chain. Six explicit fixture-owner cleanup
requests validate the saved token, thread and resource before rolling back
only those exact statuses; each is followed by an independent clean inspect.
That recovery is fixture housekeeping, not maintained filter cleanup.

Six legitimate entry-owner controls start a fixed-resource external Spring
owner or utility manual owner in an outer probe filter before AuthorizationFilter.
Both commit and rollback paths must remain with that owner. Two controls leave
a request-created REQUIRES_NEW child above an external/manual entry owner:
the outer probe records the abandoned child, rolls back only that exact
fixture-owned child, confirms the original entry owner resumed, and lets that
owner commit. These establish why blindly rolling back all bound state is
unsafe.

The actual total was 36 HTTP requests: 27 HTTP 200, six explicit leak-observation
409 responses and three intentional 500 responses. The latter three reached
true ERROR dispatch with the exact original failure preserved. All 36 REQUEST
and three ERROR dispatches ran through the maintained filter on one reused
worker; the unexpected-error list was empty.

The six observations preserved the same top token and resource. Four had one
pending context and the two nested cases had two, for eight still-incomplete
manual statuses/rows in total. Independent connections saw zero durable rows,
and none of those physical futures had completed. The logical session,
headers and action-info marker had cleared. This is a real next-request
physical leak, not a logical-state leak or a manufactured business endpoint.

Only after those observations did exact fixture-owner cleanup roll back the
eight contexts in reverse order. Two inherited-owner child controls likewise
required exact fixture cleanup of their abandoned REQUIRES_NEW child before
the inherited owner resumed. All six inherited owners remained incomplete,
not rollback-only and independently uncommitted through the maintained filter;
their own outer probe then completed them.

The final callback records were 12 rollbacks and four commits: eight abandoned
contexts plus two inherited-owner children rolled back during fixture cleanup,
two inherited owners chose rollback, and four inherited owners chose commit.
Each callback independently read the expected durable row count. Twelve clean
inspect requests after explicit cleanup/control completion verified independent
reuse. Fixture recovery is not a production fix.

The native process, unit and outer command deliberately exited 1 for the
complete reproduction; setup/assertion/cleanup failures use exit 2. Neither
result is named PASS. Tomcat logged the three intentional thrown actions;
Spring warned that the imported static-resource handler has no locations.
Resource serving is not accepted, and compilation's existing deprecated/
unchecked notes are retained.

### Native Command and Resources

The exact authorized negative command was:

```sh
node --max-old-space-size=128 --max-semi-space-size=8 \
  scripts/rehearse-a03-abandoned-request-transactions.mjs \
  --output .artifacts/a03-abandoned-request-transactions-20261203-r2
```

That output already exists. A replay requires a fresh name and explicit
native-slot coordination; expected command exit is 1, not 0.

The runner reads the immutable current-Servlet runner's resource constants and
namespace-local parser, and freezes both it and the background input helper.
It uses one fresh owned systemd/bubblewrap user/net/pid/mount/ipc/uts namespace,
576 MiB cgroup/swap0 plus outer Node RSS <=192 MiB, task aggregate <=768 MiB,
serial compile/Servlet JVMs each measured RSS <=384 MiB, 64 MiB runtime tmpfs,
two CPUs, 128 tasks and 150-second lifetime. JVM heap/metaspace/code caps are
192/96/32 MiB with SerialGC. Node uses heap128/semi-space8; HOME is unchanged.

Host root is read-only except the fresh private output. Only private loopback
may exist and no default route is allowed. HTTP client/server and in-process
H2 live inside that one namespace; no host/shared listener or database is used.
The seven source worktree bytes must match the pinned commit before being
frozen. Actual maintained/fixture/dependency class origins, compiled bytes,
sealed JDK/JAR/support inputs, dispatch events, readback and expected negative
HTTP bodies are retained privately. Older supporting classes are explicit;
this is not a full reactor build.

Exact fixture-owned transaction cleanup, Tomcat context/listener shutdown,
H2 shutdown, empty runtime, process exit and cgroup disappearance are required,
including on a negative result. Failures and raw evidence stay immutable.

The actual unit was
`aibiz-a03-abandoned-request-51ba5489ef8e423bb3634b2556d56a41`.
Net/mount/PID namespace identities differed from the host; namespace-local
interfaces contained only `lo`, no default route existed, and host root was
read-only. Compilation exited 0 and the Servlet/outer unit exited 1 with null
signals; no timeout/forced stop occurred.

| Actual resource evidence | Value |
| --- | ---: |
| Compile JVM RSS | 305004 KiB |
| Servlet/H2 JVM RSS | 200024 KiB |
| Namespace cgroup peak | 298622976 bytes |
| Outer Node VmHWM | 135444 KiB |
| Conservative aggregate | 427068 KiB |

All reviewed bounds passed; cgroup OOM/memory/pid events were zero.
Context/listener/H2 shutdown passed; the exact private listener refused a
subsequent connection, runtime tmpfs was emptied, the collected unit reported
PID 0/inactive/not-found, its cgroup was absent and targeted process inspection
found zero owned processes. Native slot release `msg_840d2fe5abd5` immediately
followed those checks; only docs/light work followed.

### Source and Class Bindings

All seven maintained source hashes matched the pinned commit before freezing.
The seven maintained classes plus the fixture loaded from the exclusive
`runtime/classes` directory, with actual resource bytes compared to files.
Thirty-nine compiled class hashes were recorded before tmpfs cleanup; those
class files were intentionally removed with the runtime. The report retains
four Tomcat/H2/Spring dependency class origins as well.

| Maintained source | Source SHA-256 | Loaded class SHA-256 |
| --- | --- | --- |
| `ActionSession` | `85a2fb4742cfd210bf37324f222b269cb0ac81a7cdbe33e5d740f9800cb13322` | `f11e37f952fc744cd81d1b64fe07cb0db8c68c429494cedb0b3539293b1a7f34` |
| `ActionSessionManager` | `8dad9f357c6863a09fdc45093edc12db4a9ca30301703eacbc54fba6d0f5f323` | `43467d61e4419623301b0aba59207144aade6f2fca2c1f20a8f400ec450db996` |
| `TransactionalUtil` | `d0efccf73bdd7aac0a8cec2a6cb210be1220d6a0fd4923b2a8dba00ffaf55023` | `414a4db926d7b318ccf93f3cceb850c6046f86ec7a1fca5769d56537fc84c827` |
| `DELogicSession` | `92d6eeaf06fc81f33a3cd4cfd83451f831e362fde63bdf8c80cf680722d8abbb` | `cf8d0679e71d15163a2bfef128c7a5dbf9017bca42509af702d92699e8f1c0bd` |
| `DataEntityRuntime` | `a849511a4b42b94240c4d1900694ed37e3b516987d459225c1b0a58e1e292e03` | `b9dc079b0123297f017dc43892b075ea8afc18b94dfaa976a7b3c7ac67f33800` |
| `AuthorizationFilter` | `3788e9826ecdf5887310e9aadec2f70483502b630b9def41b681aeb1ff5cddd0` | `123655cfb732fa50ae5143165f9121429723be288b24d86bb8b457baa6ab7934` |
| `ServletAppConfig` | `7e8a76d401ba8bcefc3c2c1481e144f30111f4c284282e2b4c0b351d475774ee` | `0b59764c87d9a38658d5265d874b3dc934f57bb6e9caa66cdfcad29c51cfe82d` |

The final fixture loaded class hash is
`e211c4dd44baf69e15ac0d6c1fc5da01517631c0fa17a7c6d5e8e85b90541160`.
The 1,934 sealed inputs include 688 JARs and 1,242 older supporting classes,
JDK binaries/modules and the input seal. Their serialized inventory SHA-256 is
`dcd7dfe08e57948bc10ba102351a4676608452ae597aaa4859eaa30d6dc7e6ca`,
identical in r1/r2. The compiled inventory SHA-256 is
`f8d12d6603ef48d6023068951481a1e5d7d91d9ff366656e70d4cc8e22a6dcae`.
Temurin `17.0.20+8` ARM64, Tomcat `9.0.39`, H2 `1.4.200`, Spring JDBC/TX
`5.3.1`, helper and runner hashes are explicit in the receipts. Source/input
stability passed. This remains a partial source closure.

| Negative private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-abandoned-request-transactions-20261203-r2/report.private.json` | `6f064f480ad4907ec46289c90587bbe50e9eea8c9947aac3d092f6ae2f1106bb` |
| `.artifacts/a03-abandoned-request-transactions-20261203-r2/native-result.private.json` | `4bd0c4cd2718c2d9dc7ceec37c7f9ef2a4880453471c52aa8e2a9030dec6f0d7` |

### Light Checks

```sh
node --max-old-space-size=128 --max-semi-space-size=8 --test \
  scripts/tests/rehearse-a03-abandoned-request-transactions.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

Ordinary discovery/import does not start JVM/server/namespace work or inspect
private dependency inventories.

The new contracts passed 4/4 and manual reference 10/10. Runner syntax,
whitespace and repository diff checks passed; production and prior Servlet
source paths remain unchanged.

| Maintained reproduction input | SHA-256 |
| --- | --- |
| Runner | `2253082daee7da950d0189d02d5a2d2dc371d969579fde51c3f176970a0b5586` |
| Fixture | `f8270db78c89d0d6b3ac7cec0bfcf5b1613b157dc063bca68ba847bb26c32b4a` |
| Node contract | `f66d04554fb0a707291580dec49bc5d0325c79ddebf6aa1ea4b99c880ff0b103` |

### Retained Compile Failure

Private receipt `.artifacts/a03-abandoned-request-transactions-20261203-r1/report.private.json`
SHA-256 is
`4d773c40900f022146ee8288e35fd34c6cbeba552edd4b60d3e45ef7fa3beac5`.
The compile command reported six missing-symbol errors caused by the one
missing import, exited 1 with no signal and peak RSS 311024 KiB. The unit
exited 2, distinguishing fixture setup failure from the expected negative
defect exit. The Servlet JVM, H2 and HTTP did not start.

The exact unit
`aibiz-a03-abandoned-request-704104562de04260956be352c56e4772` was collected:
PID 0/inactive/not-found, empty runtime, absent cgroup and zero owned processes.
Source/input stability passed. The conservative aggregate was 438400 KiB,
below the reviewed limit. The failed output is immutable; only the new
fixture import changed before requesting a fresh r2 retry.

## 待决策/阻塞

### Bounded Source/API Proposal

Request separate review for **AuthorizationFilter.java and TransactionalUtil.java
only**, plus new focused tests. Leave ActionSessionManager, ActionSession,
DELogicSession, DataEntityRuntime, interfaces, POMs and all current evidence
unchanged. This is a proposed integration contract, not an implemented fix:

| Concrete utility hook | Proposed behavior |
| --- | --- |
| `public Object openRequestTransactionScope()` | Return a private opaque dispatch marker tied to this utility instance, actual configured manager, creating thread, parent marker, entry manual token and entry resource/synchronization boundary. No transaction completion. |
| `public void closeRequestTransactionScope(Object marker) throws Throwable` | Validate exact scope/utility/manager/thread, roll back only still-current manual contexts born under this marker, restore the entry boundary and close the marker. No commit operation and no cleanup of inherited contexts. |

The filter captures the utility instance once and resolves both hooks before
entering auth/body work. The utility adds only a private scope stack and a
birth-marker reference to its existing manual context. A successful `begin`
is tagged with the active marker; failed begin adds nothing. Using a different
utility/manager or thread while that scope is active refuses before a new
status is acquired. A public manual completion inside the scope also refuses
if its top context belongs to the entry owner or another scope; the external
owner completes only after this scope exits.

Entry manual tokens/resources are **boundaries, not proof of request ownership**.
The six controls show legitimate inherited state. Each inherited token must
still exist at the same ancestor position on exit; missing/replaced ancestry
is an ownership violation, not permission to consume whatever is now top.
A manual context bearing a previously closed request marker is stale, not
a legitimate inherited owner for a later request.

At filter exit, run owned **physical** cleanup before the existing logical
`clearThreadState` finally. This lets bound futures observe actual rollback
before logical scope cancellation can complete their wrappers. Always run the
logical cleanup afterward, even if physical cleanup throws; do not make the
manager's general logical cleanup a transaction flush. Only utility-owned
cleanup failures become thrown/suppressed through the new hooks; unrelated
logical-clear failures retain the existing manager's logged behavior.

Reverse cleanup stops at the exact entry token/resource. A callback failure
after a confirmed rollback does not justify retrying the consumed status:
record it, revalidate the resumed state, and process another still-owned
context only if physical outcome and restored ownership are known. A
pre-completion refusal leaves the status/token intact, stops cleanup and
marks the scope contaminated. Any UNKNOWN physical result likewise stops:
do not guess commit/rollback future outcomes or retry that status. Retain
enough private marker/resource evidence to reject the next dispatch before
auth/body/manual begin, rather than reclassifying leftover state as inherited.
Recovery/reconciliation is an explicit owner decision; no blanket reset API.

Preserve an original filter/auth/action exception as primary and attach new
physical-cleanup errors once as suppressed exceptions. On normal return or
denial, surface the first cleanup failure, suppress later ones and do not
silently count that response as accepted. The filter rethrows existing
IOException/ServletException/RuntimeException/Error instances; a checked
utility exception outside its signature needs one ServletException wrapper
with the original cause and suppressed errors retained. An already committed
response may not be rewritten reliably, so the error and cleanup receipt must
remain observable instead of claiming a new HTTP status.

REQUEST, ASYNC and ERROR invocations that actually enter the filter each get
a same-thread marker. ERROR/ASYNC redispatch after an earlier invocation closes
is a new scope. If a same-thread nested dispatch occurs before exit, use a
child marker: its parent-owned contexts are inherited, and it cannot complete
them. An async start does not transfer the initial marker/status to another
thread; all its request-owned manual contexts must be cleaned before it
returns. Thread or non-top marker mismatch is fatal and cannot pop a parent.

### Participation Compatibility Decision

**Refusing manual REQUIRED/MANDATORY participation is a compatibility change,
not a conclusion that existing support was invalid.** Current utility behavior
can accept a manually begun participating status under an inherited external
Spring owner. Existing native participating-context tests validate that
contract outside a request cleanup scope.

Without savepoints or an explicit outer-owner coordination protocol, two
guarantees conflict: undo an abandoned participant's writes and never roll
back/mark rollback-only/commit its inherited physical owner. A cleanup call to
rollback a participating status can mark that owner rollback-only; calling
commit, silently detaching the context, or cancelling futures cannot undo its
writes safely. The minimal two-file proposal therefore requires an explicit
policy decision:

- Inside the **new request marker only**, `begin(REQUIRED/MANDATORY)` must
  refuse with `IllegalTransactionStateException` before `getTransaction`
  when it would participate in an inherited external physical owner. This
  also applies after suspensions resume that inherited owner.
- A new physical REQUIRED without an inherited transaction remains accepted.
  An explicit independently owned REQUIRES_NEW child remains accepted above
  either inherited external/manual state, and cleanup returns to that owner.
  Existing nested-manual REQUIRED refusal and automatic-invocation refusal
  remain unchanged.
- Outside the new filter scope, keep current manual participating
  REQUIRED/MANDATORY behavior and completion unchanged. Ordinary automatic
  propagation is not migrated; its existing deliberate participation/failure
  semantics are distinct from automatic request cleanup.

Accepting manual participation only when its caller later happens to complete
it cannot enforce refusal before side effects. Preserving all current manual
participation inside the filter would need a different, larger owner protocol
or savepoint design; it must not be presented as the same bounded fix.

Static source search found these maintained entry paths: direct
`ActionSessionManager.beginTrans`; `DataEntityRuntime.testExecute` (defaults
to manual REQUIRED); `DELogicSession.beginTrans` through its begin node; and
Groovy `DELogicRuntimeExtension.beginTrans`, whose default is REQUIRED.
The new restriction would affect those paths when invoked beneath an inherited
external transaction at the filter boundary. testExecute would refuse before
its action and preserve the external owner; its current unconditional
physical rollback semantics are not safe participation. Logic/script callers
requiring that external participation need an explicit migration decision,
typically REQUIRES_NEW only if independent commit/rollback matches business
semantics. Dynamic model/script usages were not enumerated and are not claimed
absent.

### Required Fix Verification

Before delivery of any future patch, run new native tests for:

- Each recorded abandonment return/throw now rolls back only born contexts
  before next HTTP; callbacks follow physical outcome once, and subsequent
  same-worker requests perform an independent transaction.
- Accepted standalone manual REQUIRED and REQUIRES_NEW explicit commit/rollback,
  plus both inherited owner controls and abandoned children above each.
- Existing external manual REQUIRED/MANDATORY accepted **outside** the marker,
  contrasted with both typed begin refusals **inside** the marker before
  action, write, callback or status acquisition. Inherited status/resource/
  rollback-only flags and row readback must remain unchanged.
- Explicit attempts to complete an entry manual token from inside the request
  refuse before effects; the actual outer owner can later complete it.
- Exact utility/configured-manager/thread/top-marker mismatch, nested dispatch
  markers, async start and ERROR redispatch; no scope-pop or owner loss.
- Rollback errors before and after physical completion, callback errors,
  UNKNOWN outcomes, original request error plus suppressed cleanup errors,
  and refused contaminated-thread reuse without physical retry.
- Absent/malformed optional hooks must have an explicit fail-closed behavior
  for configured manual utilities before auth/body work; no unsupported mode
  should be reported as passing support. Preserve existing frozen native and
  current-Servlet regressions separately.

The two-hook API, compatibility restriction and source boundary require
coordinator approval. No production implementation or parent closure is part
of this evidence/design delivery; controlled auth and shared/business
acceptance gaps remain open.
