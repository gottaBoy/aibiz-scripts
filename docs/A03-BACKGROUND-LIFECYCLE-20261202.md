# A03 Background and Callback Lifecycle

The filename retains the requested 2026-12-02 checkpoint. The first retained controlled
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

In the original implementation phase, no changes were made to `ActionSession`, `ActionSessionManager`,
`SystemAccessManagerBase`, POMs, shared audits, other callers or the existing
`SysBackendTaskSessionScopeTest`.

The caller changes depend on **pre-existing uncommitted**
`ActionSessionManager` APIs. At the recorded HEAD, the manager does not expose
`executeSession`, `openNestedSession`, `executeNestedSession`,
`closeNestedSession` or `clearThreadState`; these exist in the working tree
that the focused runner compiles. The caller patch therefore cannot compile
against that HEAD manager by itself. The coordinator is reviewing the manager
delta and the minimal default-center tail together with the call sites.
The latest replay below fixes the reviewed ancestor-deferral gap; it does not
claim HEAD already provides these APIs. The historical and current source
hashes bind their respective worktree dependencies.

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

| Production class (first retained run) | Historical source SHA-256 | Historical loaded class SHA-256 |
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

### Historical Maintained Runner Follow-up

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
At that checkpoint the maintained runner expected exactly 22 focused cases and 54 manager cases;
empty, skipped, aborted, partial or failing results do not pass.

Historical maintained run:

```sh
node --max-old-space-size=256 scripts/run-a03-background-lifecycle.mjs \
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

### Ancestor Deferral and Clean Security Replay

The next review confirmed that the immediate-parent check in
`closeNestedSession` was insufficient: explicit child sessions intentionally
do not inherit `isInTransaction`, so a grandchild could commit its future
actions while the root transaction was still pending.
The current manager searches every open ancestor for that runtime transaction
flag. On successful close, it transfers pending futures to the **immediate
parent**, preserving that parent's ability to roll them back or forward them
when it closes. It does not skip that ownership boundary or copy transaction
flags. Without any transactional ancestor, closing a successful child still
commits its own pending futures. Already completed REQUIRES_NEW futures remain
separate from pending lists.

Five new native cases in `ActionSessionManagerNestedTest` cover:

- Four session levels and root rollback.
- Three levels and root commit exactly once.
- Middle rollback followed by outer commit.
- Independent grandchild REQUIRES_NEW completion with other futures pending
  until root rollback.
- No transactional ancestor: grandchild commit still happens at its own close.

These scope unit cases use the maintained manager and runtime transaction
flag; the REQUIRES_NEW case uses a controlled `ITransactionalUtil`. They do not
claim database durability. The unchanged 22 focused cases separately exercise
real Spring synchronization with in-memory transaction state.

The dirty worktree's `SystemAccessManagerBase` already had the exact minimal
accessor/null-removal tail. That file was left byte-identical, including all
unrelated dirty cache changes (SHA-256
`4d51873683f5fb70333eddf2477a148064370a3b588b35fc7e68f04ec6e0dcc1`).
The v2 runner now freezes both security sources from a resolved clean git
HEAD into private `git-source/`, applies **only** the exact known tail to the
base class into `clean-security-source/`, and compiles both derived sources.
It never compiles the dirty worktree security sources. If the accessor is
already committed, only the exact known patched tail is accepted unchanged;
unknown, duplicate or altered accessor tails fail closed.
The report records the revision, original and derived hashes, unchanged-prefix
hash and exact before/after tail. Node contracts verify byte-preserving
derivation outside the tail and rejection of altered committed variants.

The current native run completed at `2026-12-03T02:28:01.340Z`
(`2026-12-02 21:28:01`, America/New_York, EST):
**22/22 focused and 59/59 manager cases passed**, zero failures/skips/aborts.
The count was updated only after the pre-fix run actually discovered 59 cases;
`ActionSessionManagerNestedTest` now has 22 cases, and the other four manager
classes remain at 5, 4, 12 and 16. The 22+54 evidence above remains historical.
Node contracts passed **7/7**, manual reference contracts **10/10**.

The saved old manager was tested **before** the fix:
22 focused cases passed; manager discovery found 59, with **55 passed and four
expected failures**. The failures were
`fourLevelsKeepFuturesPendingUntilTheTransactionalRootRollsBack`,
`threeLevelsCommitOnceOnlyWhenTheTransactionalRootCommits`,
`middleRollbackOwnsItsDescendantsEvenWhenTheRootLaterCommits` and
`grandchildRequiresNewCompletesIndependentlyWhilePendingFuturesFollowTheRoot`.
The no-transaction case passed. A second negative replay with the final runner
and explicit 59-case expectation produced the same four native failures.
Both negative reports remain failed; neither is counted as a passing run.

Reproduce current behavior and the intentionally failing old-manager control
from the workspace root, using fresh output names:

```sh
node --test scripts/tests/run-a03-background-lifecycle.test.mjs
node --max-old-space-size=256 scripts/run-a03-background-lifecycle.mjs \
  --output .artifacts/a03-background-lifecycle-20261203-ancestor-replay-01
node --max-old-space-size=256 scripts/run-a03-background-lifecycle.mjs \
  --output .artifacts/a03-background-lifecycle-20261203-old-manager-replay-01 \
  --manager-source .artifacts/a03-background-lifecycle-20261203-ancestor-basis/libs/ibiz-runtime/src/main/java/net/ibizsys/runtime/util/ActionSessionManager.java \
  --manager-sha256 75a655bf51836c4179ea2712fab515aca8b48daf0ee8cede2bdde2e9a7a4934f
```

The control option accepts only private, nonsymlink saved sources with an
explicit SHA-256, copies them into its exclusive output, and records both the
saved and actual compiled manager. It never swaps a worktree file.

| Current binding | SHA-256 |
| --- | --- |
| Current manager source | `8dad9f357c6863a09fdc45093edc12db4a9ca30301703eacbc54fba6d0f5f323` |
| Current manager loaded class | `43467d61e4419623301b0aba59207144aade6f2fca2c1f20a8f400ec450db996` |
| Nested test source | `5ce8abe6a92d28d1daad5d5a96c5165b3b0b94ce0cde5b2bcb35558071e6de67` |
| Clean HEAD base source | `b4630b3b61f58a9791be7f4e8a44d9651bc6afd85711774360e3b9c2f413e11b` |
| Clean base plus minimal tail source | `ebca6dad33c1f0bb4e4298e8f09037ca995c19c0604202e1f824bd3bc5bb6682` |
| Derived base loaded class | `379e22ddd29cb7f571873962aea64f0818f7eada43d05853061600f69925e07d` |
| Clean concrete manager source | `46a2dada2b5886a2eb1431a1a18f06e4128dfedf55e379522c5ae6d05f170f0a` |
| Clean concrete manager loaded class | `64e3c5d87a09637c5a0284a7c8900570c8e2555acc50626e224b1ca8f680d762` |
| v2 runner | `9567bae83ea577b05fb14e587c03e2882c70a0c3340a0f220e180163ab1d2313` |
| v2 Node contract | `f9f17ee4f5516aa5413ad354d2daab8df579287c28b1fe18dd672a8f6e64a90a` |

Clean security sources are tied to revision
`52d00d6254354c9545efb22b6d4d6136c01369ae`.
Both actual JUnit JVMs checked that all seven production classes, including
`SystemAccessManagerBase` and `SystemAccessManager`, came from their new
private `classes/` directory and matched the compiled bytes.
They no longer resolve the concrete manager from older supporting classes.
`UserContext`, Spring and JUnit remain sealed dependency inputs.

| Replay receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-background-lifecycle-20261203-ancestor-current-r1/report.private.json` | `19092d07e0e220d5cb496813274e33912c2ec1228c6683a39b1f15dd77907d67` |
| `.artifacts/a03-background-lifecycle-20261203-ancestor-negative-r1/report.private.json` (before fix) | `2bd91be1b8dff572446ac28522c059152a5f4576fc3e1d6ee1409e5d322a8b00` |
| `.artifacts/a03-background-lifecycle-20261203-ancestor-negative-r2/report.private.json` (final runner) | `17759fade5198b41aeee202522cee7bebec2d1b081edb4dfa20e5b6b835ddad7` |

Current-run peak RSS was `304932 KiB` for compilation, `160088 KiB` for the
focused JVM and `151132 KiB` for the manager JVM. Node peak was `205176 KiB`;
the conservative aggregate was `510108 KiB`, below 768 MiB. The same sequential
caps and seccomp guard applied to both negative controls. No services, database
or network were started; no commits, staging or push were performed.
All other Java production/test sources stayed frozen, and no unrelated cache
changes were altered or compiled.

### Committed Delivery and Coordinator Replay

The owned-session manager, both background/callback entry points, seven focused
test files and only the minimal default-center accessor/null-removal tail were
committed and pushed as `ibiz-service-hub@9d891051`. The coordinator compared
sixteen maintained/derived input bindings against the staged index before the
commit; all matched the executed native inputs. Unrelated dirty security-cache
changes were not staged or reverted.

The runner now records each maintained source/test's clean commit bytes and
whether they match current inputs. A negative saved-manager run is identified
separately from committed source. The clean security source is still derived
only from the exact known tail and rejects unknown or duplicate variants.

Two coordinator replay reports remain failed under
`.artifacts/a03-background-lifecycle-20261202-committed-r1/` and `-r2/`.
Both passed 22 focused and 59 manager cases but failed the aggregate memory
check. Both reported exactly `549544 KiB` through
`process.resourceUsage().maxRSS`, including the second run with a 256 MiB V8
old-space cap. An independent newly started Node process reported that same
resource peak while `/proc/self/status` reported only `41652 KiB` VmHWM/RSS.
The reports were preserved; their memory verdicts were not edited.

The runner now binds the current process image's `VmHWM` and `VmRSS` from
`/proc/self/status`, rejecting missing, duplicate or inconsistent observations.
It retains the original resource-usage peak as a separate diagnostic. JVM
peaks still come from the separately timed actual child commands; the aggregate
uses the sum of current Node VmHWM and the maximum sequential child peak.

The final committed-source replay is:

```sh
node --max-old-space-size=256 scripts/run-a03-background-lifecycle.mjs \
  --output .artifacts/a03-background-lifecycle-20261202-committed-r3
```

It passes **22/22 focused and 59/59 manager cases**, with source and dependency
inputs stable. All fourteen maintained source/test inputs match commit
`9d891051028dd4768cf51e086b6421c16bf90183`; the default-center tail is already
committed, and all seven production class origins are the new compiled output.
Current Node VmHWM is `176804 KiB`, maximum JVM RSS `302816 KiB`, and the
conservative aggregate is `479620 KiB`, below the `786432 KiB` budget.
The original `549544 KiB` resource-usage statistic remains in the receipt.

Receipt:
`.artifacts/a03-background-lifecycle-20261202-committed-r3/report.private.json`,
SHA-256 `59a246fc7903033d116e427520628047cb5ffa085a22bc225ab5dc31473072ea`.
The final runner SHA-256 is
`47bfc96561fe888c6035f292d019549b38aac9d72ba5c2cd78d4f1526fb45ee3`.
Eight Node runner contracts plus ten manual reference tests pass 18/18.
Full reactor build, deployed Servlet/business and external/manual transaction
acceptance remain outside this delivery.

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
