# A03 Background and Callback Lifecycle

The filename retains the requested 2026-12-02 checkpoint. The final controlled
run finished at `2026-12-03T01:58:19.870Z`
(`2026-12-02 20:58:19`, America/New_York, EST).
A03 remains **BLOCKED** at its parent acceptance gate. This bounded change
does not resume the interrupted scoped-administrator/UAA work.

## 手册要求

`manual/README.md` and `manual/ADMIN-INTEGRATION-METRICS.md` distinguish source
evidence from deployed behavior and require independent platform acceptance.
Development, Modeling IDE, transactions and background session ownership have
their own contracts outside the PLM manual's business chapters.
`ALL25-PROGRESS-20261130-R27.md` leaves shared Servlet, external/manual
transactions, later tasks and loaded runtime bytes open; this report does not
close that gate or alter task counts.

## 本地实现观察

The service repository HEAD was
`52d00d6254354c9545efb22b6d4d6136c01369ae`; the working tree already contained
changes in both production classes and the existing session-scope tests.
Those changes were preserved: `executeSession` root/child ownership, nested
caller identity, unwrapped task exceptions, callback entry identity/center
restoration, and pipeline identity restoration remain in place.
The starting bytes were copied into the private evidence directory before edits.

This task adds:

- `SysBackendTaskRuntimeBase.execute`: restore the entering `UserContext` in an
  outer `finally`, including identity lookup failure, action failure and future
  completion failure. Session cleanup still belongs to `executeSession`.
- `ModelServerSysUtilRuntimeBase.onExecuteDevCallback`: register actual
  `threadRun` dispatch as a future action. A runtime-managed parent transaction
  keeps it pending; rollback discards it; REQUIRES_NEW completes its own
  dispatch independently of a later outer rollback.
- `doDevCallbackReal`: own a root/child session on the actual worker, set the
  callback center for URL and node work, and restore the entering center and
  user after completion. The worker retains its per-target error reporting and
  continues to the node after a URL error. Target failures are collected and
  thrown inside the owned scope so pending futures roll back, then logged at
  the void worker boundary. A completed REQUIRES_NEW future keeps its own result.
  External effects already performed are not compensated by session rollback.
- New `SysBackendTaskLifecycleTest` and
  `SysBackendTaskTransactionFixture`, plus focused additions to
  `ModelServerCallbackSessionScopeTest`. The fixture uses Spring 5.3.1's real
  `AbstractPlatformTransactionManager`, suspension/resumption and synchronization
  with an in-memory transaction state object. It opens no JDBC/database connection.

No changes were made to `ActionSession`, `ActionSessionManager`,
`SystemAccessManagerBase`, POMs, shared audits, other callers or the existing
`SysBackendTaskSessionScopeTest`.

The caller changes depend on **pre-existing uncommitted**
`ActionSessionManager` APIs. At the recorded HEAD, the manager does not expose
`executeSession`, `openNestedSession`, `executeNestedSession`,
`closeNestedSession` or `clearThreadState`; these exist in the working tree
that the focused runner compiles. The caller patch therefore cannot compile
against that HEAD manager by itself. The coordinator is reviewing the manager
delta for a separate dependency commit; this task neither changes nor approves
those APIs. The source hash below binds the actual worktree dependency and
must accompany any candidate or release decision.

## 当前版本验收证据

The retained implementation run compiled five maintained production sources, four focused test
sources and two small runners with the existing local JDK, then ran only three
test classes: **22/22 passed, zero skipped/aborted**.
These exercise success and failure, existing nested sessions, leaked
descendants, original/suppressed cleanup errors, the maintained join-point
entry, parent transaction completion, REQUIRES_NEW commit/rollback,
afterCommit exceptions, actual captured callback Runnables, URL/node failures,
and independent requests on the same single-thread executor.

The negative control compiled the exact task-entry bytes of only the two
production classes, retaining current session APIs, tests and dependencies:
**13 passed, 9 expected failures**. Failures cover three background identity
restoration cases, two dispatch-timing cases, scheduled worker ownership,
nested worker restoration, independent worker REQUIRES_NEW completion and
worker completion failure. This compares against the starting dirty tree,
not repository HEAD. An initial 13-test run had three identity failures;
its proxy's null `toString` obscured assertion formatting, corrected in the
later controls. Those earlier results were retained, not counted as passing.

### Reproduction

The maintained entry is explicit opt-in. From the workspace root, first run the
Node-only contract, then request a new exclusive private output for native work:

```sh
node --test scripts/tests/run-a03-background-lifecycle.test.mjs
node scripts/run-a03-background-lifecycle.mjs \
  --output .artifacts/a03-background-lifecycle-20261203-replay-01
node --test scripts/tests/plm-manual-reference.test.mjs
git -C ibiz-service-hub diff --check
git -C scripts diff --check
```

The runner refuses an existing output, paths outside a direct `.artifacts`
child, and names outside `a03-background-lifecycle-YYYYMMDD-<run-id>`.
It creates mode-0700 output and mode-0600 logs/reports, keeps failed command
reports, and uses only existing local inputs. It checks the retained receipt's
SHA-256, all 688 JARs and both JDK binaries against that seal. It records all
1,242 supporting class hashes, JDK modules, maintained source hashes, generated
runner/class hashes and actual class origins. Supporting classes remain older
builds, not current-source acceptance.

One compilation and two test JVMs run sequentially; parallel JUnit execution is
explicitly disabled. Every JVM is wrapped by the existing sealed
`.artifacts/offline-network-guard-20261122-0jxrTM/offline-network-guard`
(SHA-256 `c4bd59bed41e1679a48cdf5f81627e52490ae05a902509d44ed8f47a52aea2dd`).
Its inherited seccomp policy denies network syscalls; no service or network
setup is performed. The runner clears Java option injection environment
variables, compiles with `--release 11 -encoding UTF-8 -proc:none -implicit:none`,
and uses these caps for each process:

```text
-Xmx192m -XX:MaxMetaspaceSize=96m -XX:ReservedCodeCacheSize=32m
-XX:+UseSerialGC -XX:ActiveProcessorCount=2 -Xss512k
```

Retained-run peak RSS was `301812 KiB` for compilation and `160864 KiB` for tests;
the negative control was `301664 KiB` and `162288 KiB`. Only one JVM ran at a
time, with a small Node parent, below the 768 MiB aggregate task budget.
Each observed JVM stayed below 384 MiB. `/usr/bin/time -v` outputs remain private.
The maintained runner also checks each measured RSS against `393216 KiB`,
stops on missing/excess memory evidence, and retains the failure report.
Timeout/error cleanup targets only that command's newly created process group.
The report includes the Node peak plus the largest sequential JVM peak as a
conservative aggregate RSS bound and rejects values above 768 MiB.

Ordinary Node import/discovery does not invoke private verification. The
scoped Node contract uses pure command planning and its own temporary missing-input
fixture; it never reads the private dependency inventory or starts Java.
The private original negative control remains reproducible separately:

```sh
node .artifacts/a03-background-lifecycle-20261202-r1/run-focused.mjs before-replay
```

That retained control is intentionally failing and compiles the saved starting
caller bytes. It is not invoked by the maintained runner or Node discovery.

Inputs:

- JDK: `.artifacts/local-java-toolchain-20261122-r1/openjdk`,
  Temurin `17.0.20+8`; Java binary SHA-256
  `0cd543f9949605b5eccb1d2b98c2b8637bb0953f0b5087208393b4b7ded73c1a`,
  javac `ce9c03b06d4ab7ad92fd426087b0309c8b33d1e99a810c8dcb31d8ecde3754a3`.
- Dependencies: the existing 688 sorted JARs in
  `.artifacts/native-nonadmin-fixtures/6189aef47735/workflow-schema-converge-wf-20261122-r1/dependencies`.
  The canonical `JSON.stringify` inventory of `{name,bytes,sha256}` has SHA-256
  `fc12513b00584d6030dc8e5e4eab69bcc78a8f002c6f31a7b7909755e52d08c7`.
- Supporting classes, in order:
  `.artifacts/authorization-closeout-20261123-r5/classes` and
  `.artifacts/convergence-package-20261121-r1/worktree/libs/ibiz-modeling-core/target/classes`.
  These are older supporting builds. This is a focused offline compilation,
  not a clean reactor build. Current compiled classes precede them.
- Suites:
  `net.ibizsys.runtime.backend.SysBackendTaskSessionScopeTest`,
  `net.ibizsys.runtime.backend.SysBackendTaskLifecycleTest`,
  `net.ibizsys.modeling.core.sysutil.ModelServerCallbackSessionScopeTest`.

The retained runner checked the five production classes' `CodeSource`, read their
loaded class resources, and compares them byte-for-byte with this run's class
directory before running JUnit. All five resolved to
`.artifacts/a03-background-lifecycle-20261202-r1/after-final/classes`.
These are controlled test-JVM loaded bytes, not deployed provider bytes.

| Production class | Current source SHA-256 | Loaded class SHA-256 |
| --- | --- | --- |
| `runtime.util.ActionSession` | `4b5de151de0d6960b8dfe62cd1183e7ca8336cfe0499dbfd6303504d1a5c10b2` | `61f263ae5526520f0a67a4b3413fd43147d8b842e7425c7aea7a7d6a1ef3fa49` |
| `runtime.util.ActionSessionManager` | `75a655bf51836c4179ea2712fab515aca8b48daf0ee8cede2bdde2e9a7a4934f` | `b70306f9f967b86ec032f4c070b3ecb1eefc0c941a3299d368bdd2e3cadc3f0e` |
| `runtime.backend.SysBackendTaskRuntimeBase` | `86e36f8599591fcf724a4a6ef57dea66681e2b429d2cbcdc5bca44c5567f92a7` | `a436723be26970afb8d75323a39d1bd8df26996ffa0a92f2c1e83ba610ab6093` |
| `central.cloud.core.spring.rt.util.TransactionalUtil` | `e11a3a3736134604c0c1ea4777071f9811c466696564687564ad7297627803fb` | `585b7998fdada527bb521294789cba3c5f071f0f6bee5726fffffa916f558425` |
| `modeling.core.sysutil.ModelServerSysUtilRuntimeBase` | `9713a7e4ce88a94a0f19802e220f406f19ca8a462f487b018386fcbc6a744433` | `15ed0e204121cd4b3d733679f27c3c0e77701606c7408aac7b6e4a8218a2c733` |

Class prefixes in that table are relative to `net.ibizsys`.
All production, test, runner, dependency and generated class hashes are in
the private receipts:

| Receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-background-lifecycle-20261202-r1/after-final/report.private.json` | `4a2314d160c33bb7ca0cbf6ac18ed1e5e191fb471714828968fea0dadeffca7b` |
| `.artifacts/a03-background-lifecycle-20261202-r1/before-bound/report.private.json` | `fa98e427174045d5e2fad27bbb8b2472a5168db16aef66d263b87a7377e576fd` |
| `.artifacts/a03-background-lifecycle-20261202-r1/run-focused.mjs` | `15986efb1c76d28285f7216635a4f92536ec1dfdd110db30817fb9a23dd14306` |
| `.artifacts/a03-background-lifecycle-20261202-r1/A03RunFocusedTests.java` | `7b23678ebca3ab6e07cfeed9cc98c6b3a9319c27b0681a4faab08c87015aa90c` |

Raw logs, starting sources and compiled classes remain private. The task did
not install dependencies, invoke Maven/full suites, start Docker/services,
touch a DB/broker, mutate shared runtime state, test accounts/authorization,
commit or push.
The documentation contract test passed **10/10**, both repositories'
`git diff --check` passed, and all nine production/test source hashes were
rechecked unchanged after the final run.

### Maintained Runner Follow-up

Production and existing Java test sources were kept frozen. The follow-up adds
only `scripts/run-a03-background-lifecycle.mjs`, its scoped Node contract
`scripts/tests/run-a03-background-lifecycle.test.mjs`, and this document.
The runner recompiles the same five maintained production files and existing
focused sources, plus these shared manager dependency classes:

| Class under `net.ibizsys.runtime.util` | Cases |
| --- | --- |
| `ActionSessionOwnedScopeTest` | 5 |
| `ActionSessionManagerNestedTest` | 17 |
| `ActionSessionRequiresNewTest` | 4 |
| `ActionSessionManagerExecutionTest` | 12 |
| `ActionSessionManagerCleanupTest` | 16 |

This set covers owned roots, explicit nesting, out-of-order/cross-thread close,
replacement ownership, closing callbacks, leaked descendants, exception
suppression, legacy execution/cleanup and REQUIRES_NEW callback separation.
It does not include the H2/JDBC `ActionSessionAfterCommitOutcomeTest` or a
Servlet suite. The 22 focused cases use Spring synchronization with an
in-memory transaction state object and still open no database.

The generated wrapper checks `CodeSource` and class-resource bytes in each
actual JUnit JVM for the five production classes, eight test classes, fixture
and runners. It also records loaded `UserContext`, `SystemAccessManager`,
Spring transaction manager and JUnit launcher origins/hashes. Thus the report
distinguishes the current compiled manager from old JAR/supporting bytes.
The maintained runner expects exactly 22 focused cases and 54 manager cases;
empty, skipped, aborted, partial or failing results do not pass.

Final maintained run:

```sh
node scripts/run-a03-background-lifecycle.mjs \
  --output .artifacts/a03-background-lifecycle-20261203-maintained-r3
```

It completed at `2026-12-03T02:16:03.452Z`
(`2026-12-02 21:16:03`, America/New_York, EST):
**22/22 focused and 54/54 manager cases passed**, no skipped/aborted cases and
no failing cases. The Node contract passed **5/5**, the manual reference
contract passed **10/10**, and both repositories' `git diff --check` passed.
All retained Java source bytes remained unchanged.

| Maintained-run evidence | Value |
| --- | --- |
| Compile peak RSS | `318452 KiB` |
| Focused JVM peak RSS | `161176 KiB` |
| Manager JVM peak RSS | `150452 KiB` |
| Node peak RSS | `229988 KiB` |
| Aggregate conservative bound | `548440 KiB`, below `786432 KiB` |
| Receipt | `.artifacts/a03-background-lifecycle-20261203-maintained-r3/report.private.json` |
| Receipt SHA-256 | `2ace7f1df05ce4704e3e435c52ba57418cc61769782b86e698ccbec21af0c42f` |
| Runner SHA-256 | `f129de01685b3dd4b613a3fb0f28cfcfce334f680551fcfc7c956eb64d015da3` |
| Node contract SHA-256 | `a9e0a708dccdf06625a99914561af7ea1658ef95886a264bdd21ba09941868c9` |

The maintained run loaded all five production classes from its own `classes`
directory with the same production class hashes shown above. Loaded
`UserContext` came from the sealed `ibiz-runtime-8.1.0.584.1.jar`;
`SystemAccessManager` came from the older convergence supporting classes;
Spring transaction manager and JUnit launcher came from their sealed JARs.
Those sources and all origins/hashes are explicit in the private receipt.
No HEAD-only compilation or shared-manager dependency commit is claimed.

## 待决策/阻塞

- Parent deferral relies on the existing `isInTransaction` API. An external
  Spring transaction established before the ActionSession, manually managed
  transactions, non-tool-managed transactions and transaction propagation
  combinations beyond these tests still need an owning completion contract.
  `TransactionalUtil`'s manual-transaction bypass can bypass REQUIRES_NEW; it was
  observed, not changed or accepted here.
- Ordinary REQUIRED root futures still rely on scope completion. The shared
  ActionSession API's afterCommit observer treatment was exercised specifically
  for REQUIRES_NEW; this does not certify all REQUIRED/external completion errors.
- These entry points own their sessions and restore the two observed identity
  holders. They do not globally clean response headers/download/action-info
  ThreadLocals, `PSDevSysUserHolder`, arbitrary other holders, replacement
  sessions deliberately opened by callees, or manually opened transactions.
- The native callback worker and scheduling method execute against test
  doubles for URL/node services. No real remote callback, restart, pipeline
  polling, database durability, executor rejection/retry, crash recovery,
  cancellation or deployed Servlet lifecycle was accepted. Dispatch is still
  in-process and is not a durable outbox.
- A synchronous/inline `threadRun` implementation invoked during session close
  is outside this evidence; the maintained runtime uses an executor, while the
  tests capture the real Runnable and run it on a controlled executor.
- Other runtime/cloud background call sites and third-party callers were not
  migrated. No running provider JAR, model, image, mounted bytes or shared
  service configuration changed, so controlled tests do not establish business
  or deployment acceptance.
