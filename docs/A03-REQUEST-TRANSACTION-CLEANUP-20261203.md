# A03 Request Transaction Cleanup

Status: the reviewed source passed **29 new + 22 + 14 + 57 + 73 unit cases**
(195 total), the frozen current-Servlet **32 HTTP** regression and **32 new
cleanup HTTP** requests. Native r2 completed at `2026-12-03T07:36:43.117Z`,
or `2026-12-03 02:36:43` America/New_York (EST). Exact owned cleanup and slot
release passed. The failed r1 compile receipt and all prior evidence remain
immutable. A03 remains BLOCKED pending deployment/business acceptance.

## 手册要求

The retained six-of-six next-request physical leak is a defect reproduction,
not passing acceptance. This task must demonstrate actual rollback/readback,
physical future outcomes, inherited-owner preservation and independent reuse
with the maintained candidate. Controlled authentication remains neither
genuine role authorization nor business acceptance.

## 本地实现观察

The coordinator approved exactly two production files relative to reviewed
`ibiz-service-hub@f4a43f2f52d2cdf1ec534279d3578d2f76aedd3d`:
`AuthorizationFilter.java` and `TransactionalUtil.java`. No interfaces,
ActionSession, manager, DELogicSession, DataEntityRuntime, POMs or unrelated
cache/security files change.

The concrete utility now has paired hooks:

```java
public Object openRequestTransactionScope()
public void closeRequestTransactionScope(Object marker) throws Throwable
```

The marker is private and opaque. It captures exact utility, configured
manager, creating thread, parent marker, entry manual-context ancestry,
resource identities and synchronization/active boundary. Successful manual
begins carry a private birth tag and their immediate prior boundary; failed
begins create no context. Entry owners and foreign-scope contexts cannot be
completed through public manual completion while this scope is active.

Close validates identity/ancestry before touching a current born context.
It rolls back only those contexts in reverse order, stopping at the entry
token. Spring completion status is observed: a known rollback plus proven
resumed boundary permits cleanup of another born context even when a future
callback threw. A refused/unconsumed context, unknown physical outcome or
boundary mismatch stops cleanup, never retries that physical status and
quarantines the worker. Subsequent scope entry/auth/body and manual begin
refuse. There is no blanket flush, automatic repair or public unquarantine
API; explicit existing owners can complete their status outside the closed
scope, but a quarantined worker must not return to request service.

The filter resolves and validates both hooks before auth/body work, captures
the configured utility once and always performs logical cleanup after
physical cleanup. It retains exact IOException/ServletException/runtime/error
instances and adds new cleanup failures once as suppressed errors. An
otherwise unsupported checked cleanup error gets a ServletException wrapper
with the original cause. A normal return/denial cleanup error is surfaced; an
already committed response is not assumed rewritable.

With no configured utility, the filter preserves the prior logical-only path. A configured
older/custom utility without valid paired public instance hooks refuses
before authentication/body. This is explicit unsupported behavior, not full
backward compatibility.

Same-thread nested dispatch uses a child physical marker and isolated logical
child when a parent session exists, preserving parent response holders. The
filter's nested-error override uses that same path. REQUEST, later ASYNC and
later ERROR invocations open distinct markers; no transaction or marker is
transferred to another thread.

### Participation Compatibility

The approved change is deliberately scoped: manual REQUIRED/MANDATORY inside
the new scope refuses before `getTransaction` when a physical transaction
already exists. In particular it cannot borrow an inherited external owner
whose writes could not be safely undone on abandonment. Standalone physical
REQUIRED and independent REQUIRES_NEW remain accepted. Existing nested-manual
and automatic-invocation refusals remain.

Outside request scopes, existing manual REQUIRED/MANDATORY participation is
unchanged. Automatic propagation is unchanged, including its deliberate
rollback-only behavior after a failing automatic participant. Scope close
checks inherited status/resource identity and ancestry without undoing or
relabeling that deliberate automatic outcome. The strict before/after boundary
check for each owned cleanup does compare inherited rollback-only flags so
cleanup itself must not change them.

Maintained affected entry paths are `ActionSessionManager.beginTrans`,
`DataEntityRuntime.testExecute` (default REQUIRED), `DELogicSession.beginTrans`
through its begin node, and Groovy `DELogicRuntimeExtension.beginTrans` (default
REQUIRED). Dynamic model/script usages are unknown. This task does not migrate
business scripts to REQUIRES_NEW, since independent completion may change
their semantics.

## 当前版本验收证据

The new H2 unit fixture passed cases for
standalone/nested ownership, accepted completion, outside-scope participation,
inside-scope acquisition refusal, inherited manual/external owners, original
and suppressed errors, known callback failure continuation, no-utility/legacy
utility paths, nested logical/physical restoration, wrong thread/utility/
manager/resource/top-marker, pre-completion refusal and UNKNOWN quarantine.
JUnit actually discovered 29 new tests. The r2 runner still had a null new
count gate, and all 29 passed with zero skips/aborts. Only after that discovery
was the maintained gate set to 29. The sole runner change since r2 is that
null-to-29 gate, with its Node contract updated accordingly; no production,
Java fixture or test semantics changed after the passing run.

The executed sequence was one compile JVM followed
by five unit/regression JVMs and two sequential Servlet JVMs, all inside the
single fresh owned cgroup/namespace.

The new HTTP fixture turned all six retained negative routes into rollback/
completed-status/future/clean-next-request assertions without fixture rollback.
It includes the six inherited owner controls and their abandoned children,
two explicit inherited-external participation refusals, ASYNC start/redispatch,
three true ERROR paths, and a same-thread true FORWARD through a second
maintained-filter registration. The inner marker must not complete its parent.
All routes were followed by an inspect request that performed an independent
transaction on the reused worker.

The runner declared seven production source inputs: it froze the two candidate
files and proved the other five matched the reviewed base commit. It
compiled once, then ran separate sequential JVMs for:

1. The new unit fixture (29 discovered and passed).
2. Frozen DELogic 22, caller 14, manual completion 57 and session regression 73.
3. The unchanged current-Servlet native fixture with its historical 32-request
   contract, now against the declared candidate classes.
4. The new request-cleanup native fixture.

It verified actual source/class resource origins in the JUnit and Servlet
processes, hashes the candidate, tests, frozen helpers and sealed JDK/JAR/
support inputs, retains every failed stage and cleans all runtime bytes.
This is an explicit partial source closure with older support classes, not a
clean Maven reactor.

### Actual Outcomes

| Stage | Result |
| --- | --- |
| New request cleanup unit cases | 29/29 |
| Frozen DELogic / caller / manual / session cases | 22/22, 14/14, 57/57, 73/73 |
| Frozen current-Servlet fixture under candidate | 32 HTTP, 28 callback records |
| New request-cleanup fixture | 32 HTTP, 22 callback records |

All unit stages had zero failures/skips/aborts. Both Servlet unexpected-error
lists were empty. The frozen 32-request fixture kept its 28 HTTP 200, one
controlled 403 and three intentional 500 responses, and actual REQUEST/ASYNC/
ERROR dispatch. That is current replay under the candidate, not reuse of its
historical receipt.

The new fixture returned 29 HTTP 200 and three intentional 500 responses.
It recorded 16 clean next-request checks, eight inherited-owner checks and
two typed participation refusals before status acquisition. The first six
clean checks covered all retained abandonment routes and eight born contexts;
no fixture rollback was needed. The two inherited-owner child contexts and
the two ASYNC/two nested-forward contexts also completed at their own scope
exit, giving 14 born contexts physically rolled back in total. Its 22 callback
records were 16 rollbacks (14 born plus two owners choosing rollback) and six
owner commits. Every callback independently read its expected durable row
count. All inspect requests then ran an independent automatic transaction.

One Servlet worker handled all new requests. Actual dispatch coverage was
32 REQUEST, three ERROR, one ASYNC and one same-thread FORWARD. The second
maintained-filter registration handled the true forward; the child was
consumed while its parent token remained current, and its callback had run
while the parent callback had not. Nested ERROR's in-stack logical/session/
header preservation was separately exercised by the native unit test; this
does not claim that Tomcat itself used an in-stack ERROR dispatch.

The unit cases proved outside-scope manual REQUIRED/MANDATORY accepted
completion versus inside-scope pre-acquisition refusal, accepted standalone
explicit commit/rollback, unchanged automatic rollback-only semantics, exact
original/suppressed errors, no-utility and unsupported paired-hook behavior,
identity/resource/thread/top-marker guards, known rollback callback
continuation, and UNKNOWN/refusal quarantine without retry. Quarantined
unit workers were isolated executors and terminated; this is not deployment
of a server retirement/reconciliation policy.

### Exact Command and Resource Evidence

The successful reviewed command was:

```sh
node --max-old-space-size=128 --max-semi-space-size=8 \
  scripts/rehearse-a03-request-transaction-cleanup.mjs \
  --output .artifacts/a03-request-transaction-cleanup-20261203-r2
```

The directory exists and must not be reused. A replay needs a new output name
and explicit native-slot coordination.

One fresh owned systemd/bubblewrap namespace/cgroup uses the same reviewed
576 MiB cgroup, outer Node RSS <=192 MiB and aggregate <=768 MiB. Compile,
test and Servlet JVMs run sequentially, each measured RSS <=384 MiB, with
heap192/metaspace96/code32 MiB, SerialGC, cpu2 and stack512 KiB. Both Nodes use
heap128/semi-space8. Runtime tmpfs is 64 MiB, tasks 128, lifetime 150 seconds.
Host root is read-only except fresh private output; only private loopback with
no default route exists; HOME is unchanged. No shared service/DB/HTTP,
network downloads, Docker, grants, reload, staging, commit or push operation
is allowed.

The exact unit was
`aibiz-a03-request-cleanup-a0ee88c1747849e4bc3bf1de855e6ea6`.
Net/mount/PID namespace identities were distinct, only `lo` existed, no
default route was present and host root was read-only. All eight commands
exited 0 with null signals, no timeout/forced stop and no JVM overlap.

| Measured memory | Peak |
| --- | ---: |
| Compile JVM | 313444 KiB |
| New unit JVM | 142576 KiB |
| Frozen DELogic / caller / manual / session JVMs | 142588 / 143852 / 157860 / 141920 KiB |
| Frozen Servlet / new Servlet JVMs | 202824 / 197520 KiB |
| Whole namespace cgroup | 313597952 bytes |
| Outer Node VmHWM | 135800 KiB |
| Conservative task aggregate | 442048 KiB |

All reviewed limits passed, with zero cgroup OOM/memory/pid limit events.
Both contexts/listeners/H2 databases closed, runtime tmpfs was emptied,
the collected unit was PID 0/inactive/not-found, its cgroup was absent and
targeted process inspection found zero owned processes. Slot release
`msg_cd61e5146d41` immediately followed cleanup; no further JVM/server work ran.
Expected callback/UNKNOWN diagnostic logs and deliberate Servlet errors are
retained. The imported resource handler's empty-locations warning does not
accept resource serving.

### Bindings and Archive

The passing receipt binds 27 frozen source/helper inputs and 1,934 sealed
dependencies/support/toolchain inputs: 688 JARs, 1,242 older support classes,
JDK binaries/modules and seal. Their serialized inventory SHA-256 is
`dcd7dfe08e57948bc10ba102351a4676608452ae597aaa4859eaa30d6dc7e6ca`.
It recorded 149 compiled classes before deleting the private tmpfs; compiled
inventory SHA-256 is
`8bd610f942f3530fff53c00c237ab5e8887fc6986472b4d7836caf4d18f72413`.
Sixty-eight maintained/fixture/test origin hashes matched compiled entries
across the seven actual test/Servlet JVMs, with four dependency class origins
per process. The actual toolchain was sealed ARM64 Temurin `17.0.20+8`,
targeting Java 11; dependency versions remain Tomcat `9.0.39`, H2 `1.4.200`
and Spring JDBC/TX `5.3.1`.

| Tested class | Source SHA-256 | Loaded class SHA-256 |
| --- | --- | --- |
| `TransactionalUtil` | `54482b6311805bed4d5dde7784bc68e75f5e73ef428342e84a2b26703b02f5a7` | `0f6f515c43928359a37aeb7269a8415265e527e4b00d7244c76a548185d2596d` |
| `AuthorizationFilter` | `3450b25e495dc6a2ece96bbe15fe6299f4dc839c17f1c6c8fc367d9841e71dc8` | `48b228a82f25b14f118625f0919c0b5eac52b19d85b449672fd191252463fbce` |
| New unit fixture | `ff392c15c35557d1249f221cbb5c000c4bea32cbf7e468852abb7ef06c53ec6d` | `fc0a08086061056f97e59834ddb3d10b8be6c2a2c3fd90b66a637bb7bcbc6b2f` |
| New Servlet fixture | `4e9b23e64cc97c173f7d480c59422692eec196e88e267f34f27a2c4e8e7e8f9a` | `41adb888951638557d9114c205cd00108a3debff8a344a1c972d9f9b0c3b6eea` |

The five frozen production classes still matched their f4a43f2f sources.
Source and input stability passed. After native completion the coordinator
archived the two production files and new unit test as
`ibiz-service-hub@1617e3ad40f9a5b762c5a19106c9a8ad3b66b012` and reported push
complete. Those three archive source hashes match tested bytes. This is a
post-run Git binding: r2 originally ran against the f4 base plus recorded
candidate hashes, not against a then-existing 1617e3ad checkout. No JVM rerun
was needed for a Git-only archive, and this worker made no commit or push.

| Retained private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-request-transaction-cleanup-20261203-r2/report.private.json` | `715bc1c2482d6103ffc8c1eb8a2ee167722efba947101f542ae8274fad29f7ee` |
| `.artifacts/a03-request-transaction-cleanup-20261203-r2/current-servlet-regression.native.private.json` | `0ee730ad0d360fa77bd5b0e9cd8f2443974b26e8d37f34b9cfb3b21f29557798` |
| `.artifacts/a03-request-transaction-cleanup-20261203-r2/request-cleanup-servlet.native.private.json` | `fe9688b94f1e4c474904830c423780393e5c1fd1837cf9cbcacedac17308e2a4` |

### Retained r1 Failure

R1 stopped at one javac checked-exception error: fixture `inspect()` declared
Exception but called the utility's `required` method that can throw Throwable.
No JUnit discovery, Servlet, HTTP or H2 stage ran. Compile exited 1, the unit/
outer command exited 2, all signals were null, sources/inputs stayed stable
and exact PID 0/inactive/not-found/runtime-empty/cgroup-absent cleanup passed.
Its receipt SHA-256 is
`ab5e6dc4bc3bc281843f5b0b361b7e4f0901bc082df652aa7cb4261c2a699bc0`.
The approved correction changed only the fixture throws declaration before
r2; r1's fixture hash was
`70edd40bf1355301ef1d46c88b4225deb819f54f6dd9f2a89f38a21989ae7d81`.
Compile RSS 310792 KiB and conservative aggregate 440028 KiB met the bounds.
The raw receipt/logs are immutable and not counted as passing evidence.

### Light Checks

```sh
node --max-old-space-size=128 --max-semi-space-size=8 --test \
  scripts/tests/rehearse-a03-request-transaction-cleanup.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
node --max-old-space-size=128 --max-semi-space-size=8 --check \
  scripts/rehearse-a03-request-transaction-cleanup.mjs
git -C ibiz-service-hub diff --check
git -C scripts diff --check
```

New runner contracts 4/4 and manual reference 10/10 passed. Runner syntax and
both repository diff checks passed. Ordinary discovery/import does not start
JVM/server/namespace work or inspect private dependency inventories. These
checks are separate from the native outcomes above.

| Maintained delivery input | SHA-256 |
| --- | --- |
| `TransactionalUtil.java` | `54482b6311805bed4d5dde7784bc68e75f5e73ef428342e84a2b26703b02f5a7` |
| `AuthorizationFilter.java` | `3450b25e495dc6a2ece96bbe15fe6299f4dc839c17f1c6c8fc367d9841e71dc8` |
| New unit fixture | `ff392c15c35557d1249f221cbb5c000c4bea32cbf7e468852abb7ef06c53ec6d` |
| New Servlet fixture | `4e9b23e64cc97c173f7d480c59422692eec196e88e267f34f27a2c4e8e7e8f9a` |
| Maintained runner (post-discovery count 29) | `2aede4fda109eede437fd117a5a184ea81a45a0f550118a69d9e6563f11a8695` |
| Maintained Node contract (count 29) | `d333532afc8856dd5d8723b136bc3a2cc62a52e24e5f8f7fbf711fa85eb210df` |

R2 used runner SHA-256
`a543b85dde9e055d873c82aaad37c5a5a38ac4ff8d6202bfcf5c577d67ea9d4c`
with the discovery gate unset, and the pre-discovery Node contract was
`44df33aba6b45010a38e148c53fd1853f06de495a665bd3be80430111e6b60d0`.
Only the recorded expected-count gate and matching contract changed after
actual discovery. No later native receipt is claimed for the maintained
runner bytes.

## 待决策/阻塞

- Physical UNKNOWN/refused cleanup quarantines the creating worker and has no
  automatic retry or unquarantine API. Durable reconciliation and server worker
  retirement policy remain outside this two-file fix.
- Real role/business/provider/deployment, arbitrary custom managers, routing,
  JTA/reactive, savepoints, transaction migration and crash/abandoned non-request
  owners remain outside the supported fixed JDBC same-thread contract.
- The historical six-leak negative and r1 compile failure remain reported.
  Controlled source/H2/Servlet success is not real identity/business/shared
  deployment acceptance or parent closure.
