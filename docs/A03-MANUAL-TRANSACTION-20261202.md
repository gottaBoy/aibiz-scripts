# A03 Manual and External Transaction Completion

The requested filename retains the December 2 checkpoint. The latest native
candidate run finished at `2026-12-03T04:25:24.634Z`, or
`2026-12-02 23:25:24` America/New_York (EST); its unchanged background
compatibility run finished at `2026-12-03T04:25:57.475Z`, or
`2026-12-02 23:25:57` America/New_York. This is a bounded source candidate;
the A03 parent remains BLOCKED. Nothing was committed, staged, pushed or
deployed by this task.

The replacement-atomicity candidate passed **57+73** native cases and unchanged
**22+59** background compatibility cases. Saved old source reproduced six
assertion failures among the 57 discovered cases. The native slot was released
after all sequential compile/test processes exited; only light checks followed.
Earlier 34- and 50-case receipts below remain historical evidence.

## 手册要求

`manual/README.md`, `manual/ADMIN-INTEGRATION-METRICS.md` and
`ALL25-PROGRESS-20261130-R27.md` keep platform transaction/session behavior
separate from PLM business acceptance. A logical session close, an HTTP 200,
or existing source is not proof of physical transaction completion. The
earlier background 22+59 evidence is retained independently; this report does
not edit its runner, report, shared audits or task counts.

## 本地实现观察

The source baseline is `ibiz-service-hub@9d891051028dd4768cf51e086b6421c16bf90183`.
`TransactionalUtil.execute` previously executed the action directly whenever
the manual `transactionStack` was nonempty. That bypassed REQUIRED participation,
NEVER rejection and REQUIRES_NEW suspension/independent commit. Separately,
`ActionSession` committed futures at logical close even while a manual/external
Spring transaction was still pending, and its REQUIRED short circuit could
bypass transaction-manager validation.

Legacy manual APIs were checked before changing their behavior:
`ActionSessionManager.beginTrans/commitTrans/rollbackTrans`,
`DELogicSession.beginTrans/commitTrans/rollbackTrans/close`,
the Groovy DE logic extensions, and
`central.dataentity.DataEntityRuntime.testExecute` still use them. The APIs
remain available. Unsupported nesting now raises explicit Spring transaction
exceptions rather than silently bypassing propagation.

This candidate changes only:

- `TransactionalUtil.java`: remove the bypass; let Spring execute propagation;
  track automatic status/manager ownership and validate manual/external
  ownership before invoking an action. Failed begin does not install an empty
  manual stack. Manual completion keeps its owner until finishing, then
  removes its thread state even when commit/rollback/callbacks throw.
- `ActionSession.java`: REQUIRED always delegates to the utility; REQUIRED and
  MANDATORY observe actual committed completion when a later observer throws.
  When the utility identifies a transaction whose physical owner is external
  to the current call, futures bind at registration to Spring completion.
  Successful session close can defer remaining futures, but never commits the
  physical transaction. Future lists detach before completion so errors cannot
  replay them as rollback. Unregister/successful replacement cancel bound
  futures; rejected binding leaves the existing callback and pending list intact.
- New `A03ManualTransactionCompletionTest`, the opt-in runner
  `scripts/run-a03-manual-transaction.mjs`, its Node-only contract, this report
  and a sanitized record. Delivered manager/callers/security/cache sources,
  POMs, prior A03 files and shared audit files were not changed.

The runtime keeps Spring transaction integration optional through reflection.
The core utility has a narrow optional completion hook and uses runtime
completion-failure inspection; these two updated production classes must be
compiled and delivered together. No spring-jdbc production dependency or POM
change was introduced.

### Supported Contract

The evidence covers Spring 5.3.1 `DataSourceTransactionManager`, one fixed
JDBC DataSource, active Spring synchronization, and same-thread ownership.
Each test uses its own H2 1.4.200 in-memory database and independently opened
JDBC connections for physical commit/rollback readback.

| Operation | Contract |
| --- | --- |
| REQUIRED / MANDATORY during manual or external transaction | Participate; failure marks the physical owner rollback-only. MANDATORY without a transaction refuses before the action. |
| NEVER | Spring refuses an active transaction before the action. It runs normally without one. |
| REQUIRES_NEW | Spring suspends/resumes the outer resource; inner data/futures retain their independent result if the outer owner later rolls back. |
| Manual begin | REQUIRED, REQUIRES_NEW or MANDATORY; a nested manual begin permits only REQUIRES_NEW. A logical owned session may end before the manual owner completes. |
| Manual completion | `commit` and `rollback` refuse whenever an automatic utility invocation is executing, before looking up or changing the manual status. This includes REQUIRED, MANDATORY, REQUIRES_NEW and NOT_SUPPORTED. |
| Direct public utility future ownership | The nearest physical transaction owner determines completion, including a direct required_new caller followed by a service's REQUIRED session wrapper. Session-managed physical owners retain the wrapper's established completion timing. |
| NOT_SUPPORTED | An existing ActionSession is refused before acquiring/suspending a status or entering the action. Without a session the ordinary nontransaction call is allowed, but late ActionSession future registration is refused at that boundary. |
| External Spring owner | The configured JDBC resource must match the resource bound by Spring, with synchronization active. That owner still calls its own commit/rollback. |
| Successful logical close | Releases the owned ActionSession and leaves physical ownership untouched; pending futures wait for the physical outcome. |
| Physical completion before logical close | Futures already bound at registration complete once from the physical result; a later successful close cannot change rollback into commit. |
| Failed logical scope | Cancels/rolls back its still-pending futures. This is scope cancellation, not a physical rollback of a transaction owned elsewhere. |
| Completion exceptions | Preserve the exact original action/commit/afterCommit failure. The utility-owned completion also surfaces or suppresses future errors captured from Spring's normally logged afterCompletion phase. |
| UNKNOWN commit outcome after a successful action | Preserve the original transaction exception, log the explicit reconciliation diagnostic, and invoke neither future commit nor future rollback. A failed action still cancels its own pending futures even if a later rollback reports UNKNOWN; that cancellation does not assert a physical outcome. |

Manual ownership checks use the **same manager instance**. A pre-existing
external Spring transaction exposes its bound resource, not its creating
manager instance; external validation is therefore **resource based**.
The tested external path uses the same fixed JDBC manager. Arbitrary manager
identity, routing DataSources, JTA/reactive transactions and custom managers
are not certified by these checks.

The following detectable unsupported operations refuse before entering their
action or acquiring the requested manual status:

- Wrong manager for an active manual transaction or another bound JDBC resource:
  `IllegalTransactionStateException`.
- External/manual transaction without synchronization, non-JDBC manual manager,
  repeated manual REQUIRED begin, manual begin inside an automatic invocation,
  manual completion inside an automatic invocation, unsupported manual begin
  modes, and the NOT_SUPPORTED session/future boundaries above:
  `IllegalTransactionStateException`.
- Manual NESTED, or NESTED requested through this utility while borrowing a
  manual/external transaction: `NestedTransactionNotSupportedException`.

This avoids promising savepoint-specific future completion. External code must
not create savepoints outside this contract; an arbitrary JDBC savepoint or a
non-Spring manual connection cannot be discovered reliably from Spring's
thread metadata.

## 当前版本验收证据

First candidate results, retained independently from the follow-up below:

- New native cases: **34/34**, zero failures/skips/aborts.
- Existing transaction/session regressions: **73/73**, zero failures/skips/aborts.
  Classes are `ActionSessionAfterCommitOutcomeTest` (7),
  `TransactionalUtilSpringCompletionTest` (7), `ActionSessionOwnedScopeTest` (5),
  `ActionSessionManagerNestedTest` (22), `ActionSessionRequiresNewTest` (4),
  `ActionSessionManagerExecutionTest` (12), `ActionSessionManagerCleanupTest` (16).
- The unchanged background runner separately passed **22+59** with the current
  candidate, including maintained background/callback classes.
- New Node contract **5/5** and manual-reference contract **10/10** passed.
  Both repositories' `git diff --check` passed.

The new tests cover real isolated commit/rollback/readback, REQUIRED/MANDATORY/
NEVER, manual and external REQUIRES_NEW suspension/resumption, outer rollback,
manual begin on either side of an owned session boundary, physical rollback
inside an owned scope, original action/commit/afterCommit failures, callback
errors, future replacement/unregister, UNKNOWN outcome, owner mismatch,
unsupported savepoints/managers/synchronization, failed begin and independent
subsequent work on the same executor thread.

The final negative control recompiles the **saved starting bytes of only
ActionSession and TransactionalUtil**, retaining the same current manager,
final tests, JDK and dependencies: **6/34 new cases passed, 28 failed**;
the 73 old regressions still passed. This is intentionally a failed report.
The original first reproduction found 14 failures out of 19 new cases before
production edits. Intermediate receipts are preserved, including a fixture
compile failure (missing abstract `commit` implementation), an unsupported
begin fixture that initially polluted later tests, and a pre-JVM Node heap
envelope rejection. The UNKNOWN commit extension first reproduced one new
failure, then an old regression detected loss of a failed-action cancellation
error; both were fixed and their failed receipts retained. None is counted
as passing acceptance.

### Exact Commands

From the workspace root; each native output must be new:

```sh
node --test scripts/tests/run-a03-manual-transaction.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs

node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-manual-transaction.mjs \
  --output .artifacts/a03-manual-transaction-20261203-replay-01

node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-manual-transaction.mjs \
  --output .artifacts/a03-manual-transaction-20261203-negative-replay-01 \
  --baseline .artifacts/a03-manual-transaction-20261203-basis \
  --baseline-sha256 b2f875a188595d57211db8689b9fc096e053f132fb8b427f7affc11fc8c54d35

node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-background-lifecycle.mjs \
  --output .artifacts/a03-background-lifecycle-20261203-manual-replay-01
```

The negative command intentionally exits 1. It accepts only a private saved
directory with an explicit inventory hash, copies the two old sources into
its exclusive output and records their actual compiled bindings. It never
replaces worktree files. Ordinary Node discovery/import does not start Java
or read private dependency inventories; its failed-setup fixture is temporary.

The runner requires Node old-space 256 and semi-space 16 explicitly. On this
ARM64 host old-space alone left a 448 MiB V8 heap limit; the final flags give
a 304 MiB total V8 limit. Node RSS uses Linux `VmHWM`, with `resourceUsage`
recorded separately. JVMs run sequentially with:

```text
-Xmx192m -XX:MaxMetaspaceSize=96m -XX:ReservedCodeCacheSize=32m
-XX:+UseSerialGC -XX:ActiveProcessorCount=2 -Xss512k
```

Compilation uses `--release 11 -encoding UTF-8 -proc:none -implicit:none`.
JVMs inherit the existing sealed seccomp network guard, and unexpected process
timeout/error cleanup targets only the command's new process group.
All setup/compile/test failures retain private reports and logs.

| Historical first-candidate run memory | KiB |
| --- | ---: |
| Compile JVM peak | 299936 |
| New-test JVM peak | 170296 |
| Regression JVM peak | 169444 |
| Node VmHWM | 169720 |
| Conservative aggregate | 469656 |

Each JVM stayed below 393216 KiB and the aggregate below 786432 KiB.
The compatibility run's aggregate was 472848 KiB. No JVMs ran concurrently.

The runner binds 688 existing sealed JARs and JDK binaries against the retained
input seal, hashes supporting classes/JDK modules/runner/generated classes,
and checks each maintained class's CodeSource and loaded class-resource bytes
inside each actual JUnit JVM. It records H2/Spring loaded dependency origins.
The same older supporting directories remain explicit; this is not a clean
reactor build. The helper plan is imported read-only from the delivered
background runner and its hash is included as an input.

| First candidate production | Historical source SHA-256 | Historical loaded class SHA-256 |
| --- | --- | --- |
| `ActionSession` | `0aaa1cca01f90625f4bf5bfc415f293676e61b3df967c431925441c79a471fcf` | `b0b9eb88053ac7d7a1cb6ba018fd5f8ec8c0406a1a66b60298a8653d35404d5a` |
| `ActionSessionManager` (unchanged) | `8dad9f357c6863a09fdc45093edc12db4a9ca30301703eacbc54fba6d0f5f323` | `43467d61e4419623301b0aba59207144aade6f2fca2c1f20a8f400ec450db996` |
| `TransactionalUtil` | `1e50434085614a08c29f4e2b82cd20d36abd70b8e8130c0de8c91bed466a7c31` | `3585a5cdf30eaace5275948c7348034153b6823000af942db1d09607a81df800` |

| Private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-manual-transaction-20261203-current-final-r3/report.private.json` | `e996f9cfe885d0aeb3e5c75a3a981f17b7c51912128e011e78c2155f7ee07742` |
| `.artifacts/a03-manual-transaction-20261203-negative-final-r3/report.private.json` | `f150437b992547c992edc2fd4d3e08c3eb863b73bb44364f2796523ff1d46637` |
| `.artifacts/a03-background-lifecycle-20261203-manual-compatibility-r2/report.private.json` | `e0a6b8ee7f39c209757447fe1899e35cca9b0fa06c301d5fc6871fb04fc8e76c` |

### Automatic Owner Guard and Public Utility Follow-up

The next review reproduced a separate ownership defect. During an automatic
invocation, the old `completeManual` still selected the outer manual context.
With REQUIRES_NEW or NOT_SUPPORTED, that status could be suspended while a
different/no resource was current; completing it could commit outer data early
or corrupt the inner binding. Matching manager identity did not establish
completion ownership.

The new guard checks the automatic invocation stack **before** consulting or
changing the manual stack. A refused commit/rollback never sets the manual
context's completing flag, pops it or invokes the transaction manager.
The automatic status and manual status remain with their actual owners.
The separate automatic manager/status stacks are now one frame containing the
manager, status, propagation and session completion marker.

Public callers were inspected before changing future behavior:
`DCJobsInfoServiceImplEx.start/stop` and `MsgSendQueueHisServiceImplEx.onResend`
call `getTransactionalUtil().required_new` directly, then invoke other service
methods. They cannot be treated as calls exclusively through
`ActionSession.execute`. No production NOT_SUPPORTED caller was found in this
scoped Java call-site search; the public API still needs an explicit contract.
No caller or business service was changed or executed.

`ActionSession` now marks only its own transaction action wrappers. The
utility follows the nearest new physical status: a direct utility owner binds
registered futures to that status even if a service's REQUIRED wrapper
participates inside it; a session-managed owner retains the already tested
wrapper timing. This prevents a physically committed direct REQUIRES_NEW
future from later being rolled back by the outer manual/logical scope.
Direct REQUIRED that creates its own transaction has the same protection.

NOT_SUPPORTED has no physical transaction to own transactional futures. If a
session already exists, the utility refuses the call before the action and
before suspension, with `IllegalTransactionStateException`. A session-free
NOT_SUPPORTED call can run its ordinary autocommit work; if it opens an
ActionSession later, future registration refuses at that detectable boundary.
The same refusal follows nested nontransactional SUPPORTS calls until a new
physical transaction owner is found, rather than inspecting only the top
propagation frame. Such refusal does not undo unrelated autocommit statements executed earlier
by arbitrary callback code. No atomicity or transactional future support is
claimed for that mode.

Sixteen new H2 cases extend the reviewed 34:

- Eight cases cover commit and rollback attempts from each of REQUIRED,
  MANDATORY, REQUIRES_NEW and NOT_SUPPORTED. The attempt precedes the inner
  JDBC write, so NOT_SUPPORTED is tested before a nontransaction connection
  is bound. Each verifies unchanged current resource and uncommitted outer
  data, actual owner completion, physical readback and a subsequent independent
  transaction on the same executor thread.
- One verifies the exact original automatic action exception after refusal.
- Five verify direct utility future ownership: independent REQUIRES_NEW
  commit, rollback, afterCommit failure, service REQUIRED participation, and a
  direct REQUIRED commit followed by logical scope failure.
- Two verify both NOT_SUPPORTED refusal boundaries and absent test writes.

The reviewed old candidate's two source files were saved before production
edits to `.artifacts/a03-manual-transaction-20261203-owner-guard-basis/`.
An initial pre-edit run discovered 50 tests with 16 failures. The resource
snapshot fixture was subsequently refined: JDBC can bind a nontransaction
holder during NOT_SUPPORTED, so the final tests attempt completion before
that write and compare the resource at the exact refusal boundary.
The final old-candidate control still has **34 passed / 16 failed**, and
the 73 existing regressions pass. The intermediate two-fixture-failure run
and the 14-failure control made before this refinement remain private failed
receipts and are not acceptance.
The additional nested-SUPPORTS variant then exposed one failure out of 50
before the ancestor-mode check was fixed; that failed receipt
(`owner-supports-before`) is also retained. The test method count stays 50.

The historical owner-guard result was **50/50 new cases and 73/73 existing regressions**,
zero failures/skips/aborts. The unchanged background runner separately passes
**22+59**, and Node/manual contracts pass **15/15**.
Expected counts changed only after native discovery reported 50.

Reproduce current work with the ordinary opt-in command above and a new
output name. To reproduce the failing reviewed-candidate control:

```sh
node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-manual-transaction.mjs \
  --output .artifacts/a03-manual-transaction-20261203-owner-negative-replay-01 \
  --baseline .artifacts/a03-manual-transaction-20261203-owner-guard-basis \
  --baseline-sha256 2ad74dfa840790cad994f4d06483692742c60aa39cbfeba6e80706d90a63ef7a
```

| Historical owner-guard binding | SHA-256 |
| --- | --- |
| `ActionSession.java` | `013cdad1baa66f71fb5763beb9c31a5c6a5046be9eb733411772a61db32762fd` |
| Loaded `ActionSession.class` | `04ff89612305f6d68d7b6d0a0f0a5fad061cfbee241659f199a6c7299989a2aa` |
| `TransactionalUtil.java` | `614dc583606b2faa3b2109787f2a66db7c75f8522d3a664e35fe3c1fa7aec99f` |
| Loaded `TransactionalUtil.class` | `ac6fd0361caa00d54bcf7916f9cf4761a399f741fc77857bef05e510bc5bbda6` |
| Native test source | `a7e9d44883532aaeb70f65f3ff55bd4bb4078c4dd45ab4bf45399b4e6e1583d5` |
| Maintained runner | `bdbd13c2cd116ff63a5ee361f22f672f3357a0e712b44e02038eb6d681c812da` |

| Historical owner-guard private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-manual-transaction-20261203-owner-current-final-r2/report.private.json` | `63c016db99ba9050b8c6ccf535ad90b9b1ec63c77603629e19125ddb1f22686b` |
| `.artifacts/a03-manual-transaction-20261203-owner-negative-r3/report.private.json` | `dcce95605441ec644dda0c7c86bf6c44d982d093d08beb047a7d2f2b909aa77d` |
| `.artifacts/a03-background-lifecycle-20261203-owner-compatibility-r2/report.private.json` | `6860c9c187b52d489ff8ad19d5b7d4aaefcf58384551d390b262d763e664ba86` |

Historical owner-guard compile/new-test/regression JVM peaks were
`299052 / 186900 / 168868 KiB`; Node VmHWM was `168220 KiB`;
the conservative aggregate was `467272 KiB`. Background compatibility aggregate
was `478588 KiB`. All JVMs were sequential and below the existing stricter
384 MiB bound, with total below 768 MiB. Source, toolchain, dependency and
actual loaded-byte checks passed. Manager/security/background files and all
prior receipts remain unchanged; nothing was committed or pushed.

### Replacement Atomicity Review: Current Evidence

Review identified that `registerFutureAction(future, true)` removed/cancelled
the existing same-ID physical future before the replacement binding hook
could reject a mismatched owner. A rejected replacement could therefore
silently discard the old callback. The pending-list field was also allocated
before that rejection.

The fix resolves `boundFuture` immediately after null validation,
before pending-list creation or old-entry removal/cancellation, then appends
the prepared object after successful binding. TransactionalUtil is unchanged
in this review. Seven new native fixture methods cover:

- Rejected replacement followed by physical manual commit and rollback.
- Rejected replacement followed by physical external commit and rollback.
- Rejected first registration leaves the pending list absent, followed by a
  valid independent registration.
- The old callback's original failure after a rejected replacement and physical
  commit, without replay.
- Successful replacement/unregister followed by physical rollback.

Each invalid replacement uses a different JDBC resource and restores the
valid utility before physical completion. The rejected future must never run
and the old one must remain exactly once. The first-registration fixture only
reads the maintained private pending-list field; it does not inject state.

The reviewed two production source files are saved privately under
`.artifacts/a03-manual-transaction-20261203-replacement-basis/`.
Its source inventory SHA-256 is
`cd2dde9be57b0f9964203848fb375d6bb8428e295ceb763f6c79f1b30d168a1b`.
The saved `ActionSession.java` hash is
`013cdad1baa66f71fb5763beb9c31a5c6a5046be9eb733411772a61db32762fd`;
the saved/current `TransactionalUtil.java` is unchanged at
`614dc583606b2faa3b2109787f2a66db7c75f8522d3a664e35fe3c1fa7aec99f`.
Existing receipts remain immutable.

The saved-old-source run discovered **57** tests: **51 passed / 6 failed**,
with zero skips/aborts; all 73 existing regressions passed. The exact assertion
failures were:

- `rejectedReplacementPreservesManualCommitCallbackExactlyOnce`
- `rejectedReplacementPreservesManualRollbackCallbackExactlyOnce`
- `rejectedReplacementPreservesExternalCommitCallbackExactlyOnce`
- `rejectedReplacementPreservesExternalRollbackCallbackExactlyOnce`
- `rejectedFirstRegistrationLeavesThePendingListAbsent`
- `rejectedReplacementPreservesTheOldPhysicalCallbackFailure`

The successful replacement/unregister rollback case passed against the old
source. Only after this actual discovery did the maintained runner's expected
count change from 50 to 57. The negative receipt therefore binds the earlier
runner bytes with the historical 50-case gate; its six JUnit assertion failures
are independent of that count gate. Replaying it with the current 57-case gate
still intentionally fails those six tests.

The current candidate passed **57/57 + 73/73**, zero failures/skips/aborts.
Unchanged background compatibility passed **22+59**, also zero failures/skips/
aborts. Node/manual contracts passed **15/15**, runner syntax and both
repositories' `git diff --check` passed. Manager/caller/background sources,
the background runner/report and the Node contract stayed frozen.

Exact retained commands, run sequentially from the workspace root:

```sh
node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-manual-transaction.mjs \
  --output .artifacts/a03-manual-transaction-20261203-replacement-negative-r1 \
  --baseline .artifacts/a03-manual-transaction-20261203-replacement-basis \
  --baseline-sha256 cd2dde9be57b0f9964203848fb375d6bb8428e295ceb763f6c79f1b30d168a1b

node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-manual-transaction.mjs \
  --output .artifacts/a03-manual-transaction-20261203-replacement-current-r1

node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-background-lifecycle.mjs \
  --output .artifacts/a03-background-lifecycle-20261203-replacement-compatibility
```

These output directories already exist and must not be reused; choose a fresh
output name to replay. The negative command exits 1. It compiles only the saved
production pair against the current tests/manager and sealed toolchain; it
never replaces worktree sources.

| Current replacement binding | Source SHA-256 | Loaded class SHA-256 |
| --- | --- | --- |
| `ActionSession` | `85a2fb4742cfd210bf37324f222b269cb0ac81a7cdbe33e5d740f9800cb13322` | `f11e37f952fc744cd81d1b64fe07cb0db8c68c429494cedb0b3539293b1a7f34` |
| `ActionSessionManager` (unchanged) | `8dad9f357c6863a09fdc45093edc12db4a9ca30301703eacbc54fba6d0f5f323` | `43467d61e4419623301b0aba59207144aade6f2fca2c1f20a8f400ec450db996` |
| `TransactionalUtil` (unchanged this review) | `614dc583606b2faa3b2109787f2a66db7c75f8522d3a664e35fe3c1fa7aec99f` | `ac6fd0361caa00d54bcf7916f9cf4761a399f741fc77857bef05e510bc5bbda6` |

The old-source control loaded `ActionSession.class` with SHA-256
`04ff89612305f6d68d7b6d0a0f0a5fad061cfbee241659f199a6c7299989a2aa`.
The latest native test source hash is
`51c00ba18c57a011dc35e9761ff27fe808350e06b6f176080ee861e2079cb292`;
the maintained runner hash is
`378113e6c6e1ab5274d60f7b2106b83a92e01c5c07879773ddd3575a0fe74469`.
The unchanged Node contract hash is
`9fd173133c838dad54f79e9a39c0571101a0523992fdae2d38b68e340c9a8deb`,
and the unchanged background runner hash is
`47bfc96561fe888c6035f292d019549b38aac9d72ba5c2cd78d4f1526fb45ee3`.
Both native stages checked actual CodeSource/resource bytes from their own
private `classes/` output, with sealed JDK/dependency origins checked as above.
The source revision is a base reference, not a claim that these dirty candidate
production bytes are committed.

| Latest private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-manual-transaction-20261203-replacement-negative-r1/report.private.json` | `ee2a77a1e046a5d9b70d9b4f9651300c40a497ca3c6a75a57733c1e942c51b93` |
| `.artifacts/a03-manual-transaction-20261203-replacement-current-r1/report.private.json` | `fb97878f368445a79ea114218c3764ef43ef4de73963e8b0c4bca194aefc3503` |
| `.artifacts/a03-background-lifecycle-20261203-replacement-compatibility/report.private.json` | `202f9ca596b059d34706e83c76f2e9c961274519335ff98b25077c09e0f005fe` |

| Latest sequential memory peaks (KiB) | Old-source control | Current | Background |
| --- | ---: | ---: | ---: |
| Compile JVM | 304248 | 304060 | 315972 |
| Focused JVM | 186212 | 186948 | 161040 |
| Regression/manager JVM | 169980 | 170304 | 153784 |
| Node VmHWM | 172568 | 174824 | 174932 |
| Conservative aggregate | 476816 | 478884 | 490904 |

All JVMs stayed below 384 MiB and each run's aggregate below 768 MiB; no JVMs
overlapped. Source and input stability checks passed in every run. All earlier
failed receipts, including memory-envelope failures, remain private and
unchanged. This review adds only the registration-order change, seven native
fixtures, the discovered count gate and this doc/record update.

## 待决策/阻塞

- No arbitrary custom transaction manager or external savepoint support is
  claimed. The new typed guards cover detectable unsupported utility entries;
  they cannot intercept arbitrary direct JDBC writes or foreign transaction
  APIs that bypass this utility.
- The external physical owner retains final control. For owner-driven rollback
  or afterCompletion fallback outside this utility, Spring logs observer errors
  instead of returning them. An external owner may retain its synchronization
  snapshot and inspect `ActionSession.getPhysicalCompletionFailures`; this
  candidate automatically recovers those errors only where the utility owns
  the completion call.
- Completion callbacks execute in Spring's completion phase. Reentrant manual
  completion/transaction calls from a completing manual owner are rejected;
  this is not approval of callback code that performs further database writes.
  Normal future actions remain fail-fast and do not retry remaining actions.
- UNKNOWN commit outcomes are explicitly unresolved. Manual, REQUIRED and
  REQUIRES_NEW tests deliberately committed
  data then raised `TransactionSystemException`; independent readback found
  the row, while futures were neither committed nor rolled back. There is no
  durable reconciliation queue/outbox or automatic retry in this change.
- A leaked manual transaction still belongs to its caller until explicit
  completion. Logical session cleanup cannot silently end it. Reused-thread
  evidence covers successful/failed explicit completion, not abandoned manual
  owners, process crashes or thread migration.
- Legacy DE logic callers that begin manual transactions inside an automatic
  invocation, or require NESTED savepoints, now encounter a deliberate typed
  refusal and need a separate migration decision. Manual commit/rollback
  inside automatic execution and NOT_SUPPORTED session/future callers now
  have the same explicit migration requirement. No caller was changed here.
- No deployed Servlet/business acceptance, actual shared DB/provider/JAR/image
  acceptance, account/grant testing, multi-node behavior or complete Maven
  reactor build was performed. No services, Docker, network, downloads or
  shared resource mutations occurred.
