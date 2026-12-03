# A03 Test Execute Ownership

Status: the current source candidate passed **14 ownership + 57 manual
completion + 73 session regression cases**, zero failures/skips/aborts. The
final run finished at `2026-12-03T04:55:25.342Z`, or
`2026-12-02 23:55:25` America/New_York (EST). This is not shared Servlet or
business acceptance, and the A03 parent remains BLOCKED. No files were staged,
committed, pushed or deployed.

## 手册要求

Workspace rules and `manual/ADMIN-INTEGRATION-METRICS.md` require current input
bindings and real outcome evidence. A logical session close is not physical
transaction completion. This task performed only isolated in-process H2 work
after explicit native-slot release, with no service/shared database,
HTTP, account/grant, reload, Docker or network operations.

## 本地实现观察

The clean starting source is `ibiz-service-hub@147bf2a158160578bd3a69ce81e071bca2ef6711`.
`central.dataentity.DataEntityRuntime.testExecute` begins a manual REQUIRED
transaction but unconditionally rolls back in `finally`. Current
`TransactionalUtil` deliberately rejects a nested manual REQUIRED begin; that
failure can therefore roll back a manual transaction owned by the caller.
The existing rollback catch also logs and discards cleanup failures.

The only maintained Java invocation found by scoped search is
`ibiz-plugin-groovy/.../support/DataEntityRuntimeExtension.testExecute`, which
passes an action and argument list to this public method. No caller is changed
or executed as a business service.

The scoped patch:

- Marks transaction ownership only after `beginTrans()` returns and only calls
  `rollbackTrans()` for that owned begin.
- Restores the session backup on all exits, balances only a started log and a
  completed data-source push, and closes only the session opened by this call.
- Keeps the first unwrapped error; later log/session/rollback/data-source
  cleanup errors are surfaced or attached as suppressed errors, rather than
  logged and swallowed.

The method still rolls back its successful test execution and never commits.
The committed completion pair and manager, prior tests/runners/docs, security,
cache, POM and shared audit files remain frozen. No general transaction
migration or new production abstraction is introduced.

## 当前版本验收证据

The new `A03TestExecuteOwnershipTest` uses the
maintained method and its inherited `onExecute`, the current real transaction
utility, Spring JDBC manager and a unique in-memory H2 database. Its fixture
only bypasses model preparation and supplies a name; data-source push/poll
exercise the maintained `DataEntityRuntimeHolder`. Read-only inspection of
the utility's manual status verifies ownership, without injecting that state.
Every fixture asserts that `testExecute` is declared by the maintained
`central.dataentity.DataEntityRuntime`, rather than a fixture override.

Passing fixtures cover failed begin followed by actual owner commit and
rollback, unchanged status/resource/uncommitted data, borrowed session context
and log restoration, owned success/failure rollback, original callback failure,
all suppressed cleanup errors, automatic REQUIRED/REQUIRES_NEW refusal,
failed push and sequential independent work on the same executor thread.
Failed begin leaves the exact manual status incomplete and not rollback-only,
the same bound JDBC resource, and data visible only within the uncommitted
owner; the owner then commits or rolls back independently. The action is not
entered and no utility rollback is attempted by the rejected call.

The successful owned test returns the exact action result and rolls back its
data/future once. Failure cases preserve the exact original exception, including
a callback exception or a failure raised after actual JDBC rollback. A combined
case retains the original action error and all three cleanup errors, in order:
callback, physical rollback and data-source poll. The borrowed-session cases
restore backup fields and the parent log without closing that session.

Final light checks passed: the new Node runner contract 4/4 plus the manual
reference contract 10/10, runner syntax and both repositories'
`git diff --check`. Exact committed completion sources and prior A03
test/runner/doc/record paths have no working-tree delta.

### Negative Control

The first clean-caller run actually discovered **14** cases: **4 passed /
10 failed**, while the unchanged 57+73 suites passed. Only after that discovery
was the runner's ownership count set to 14. That first failed receipt is
retained: one assertion diagnostic hit the context proxy's null `toString`.
The fixture was refined to give proxies stable diagnostic strings and assert
the maintained method declaration. No production source changed between these
runs.

The refined clean-caller control still has **4 passed / 10 failed**, zero
skips/aborts, and frozen 57+73 pass. It uses the same final test and runner bytes
as the passing candidate; only compiled `DataEntityRuntime.java` comes from
clean `147bf2a1`. The ten failing test methods are:

- `rejectedBeginLeavesOuterManualOwnerIntactUntilCommit`
- `rejectedBeginLeavesOuterManualOwnerIntactUntilRollback`
- `rejectedBeginPreservesBorrowedSessionContextAndParentLog`
- `failingBorrowedTestRestoresContextAndWaitsForPhysicalRollback`
- `failedDataSourcePushDoesNotPopTheCallersHolderOrBegin`
- `originalActionRetainsEveryCallbackRollbackAndDataSourceCleanupFailure`
- `successfulActionSurfacesPhysicalRollbackFailure`
- `automaticRequiredRefusalLeavesAutomaticOwnerToCommit`
- `automaticRequiresNewRefusalLeavesAutomaticOwnerToCommit`
- `sameWorkerHandlesFailedBeginCallbackFailureAndIndependentRequest`

These failures expose attempted completion of an unowned status, lost context,
an unrelated holder being popped, swallowed rollback errors and replacement
of the original action error by cleanup. They are ten failing cases, not ten
independent defects. There are no unexpected current-candidate failures.

### Commands and Bindings

The opt-in runner compiles the actual maintained caller and the committed
completion pair/manager to a fresh private output and checks each loaded
class's CodeSource and resource bytes in every JUnit JVM. Each of the three
stages checked 15 maintained/generated class origins and three H2/Spring class
origins. It also binds local
Git revisions/source hashes, the sealed JDK, dependency JARs, supporting class
bytes and imported runner helpers. Older supporting classes remain explicit;
this is not a clean reactor build.

Ordinary Node discovery/import does not invoke private JVM verification.
Setup and native failures retain exclusive private reports/logs. Negative
control derives only `DataEntityRuntime.java` from the specified full local
Git commit, freezes those bytes inside that run's output and leaves every
worktree source intact. Current utility/session/manager and current tests are
used with the old caller.

From the workspace root:

```sh
node --max-old-space-size=256 --max-semi-space-size=16 --test \
  scripts/tests/run-a03-test-execute-ownership.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs

# Retained negative control; intentionally exits 1.
node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-test-execute-ownership.mjs \
  --output .artifacts/a03-test-execute-ownership-20261203-negative-r2 \
  --baseline-revision 147bf2a158160578bd3a69ce81e071bca2ef6711

node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-test-execute-ownership.mjs \
  --output .artifacts/a03-test-execute-ownership-20261203-current-r1
```

These outputs already exist; use a new name for every replay. The negative
control exits 1 for real test failures.
The runner executes ownership, committed manual completion and existing
session regression stages sequentially. The prior 57+73 result is historical;
the current runner replayed both frozen suites against the current caller.

Node uses explicit heap256/semi-space16 and Linux VmHWM. Every JVM uses
`-Xmx192m -XX:MaxMetaspaceSize=96m -XX:ReservedCodeCacheSize=32m
-XX:+UseSerialGC -XX:ActiveProcessorCount=2 -Xss512k`; compilation uses
`--release 11 -encoding UTF-8 -proc:none -implicit:none`. The retained local
seccomp guard blocks network use. Each JVM must stay below 384 MiB and
conservative aggregate below 768 MiB.

The sealed toolchain manifest is Eclipse Temurin `17.0.20+8`, Linux ARM64;
Node was `v24.21.0`. Native reports bind 1,937 inputs: 688 dependency JARs,
1,242 supporting class files, JDK binaries/modules, guard/seal and two imported
runner helpers. They also bind 110 generated class files. Current input-inventory
SHA-256 (the report's `inputs` array serialized as JSON) is
`7d5cb6eb1fcf2bda4a42c3532db2553bd353be00b5590353057f37e9171a24d1`.
All three runs passed source and input stability checks.

| Maintained current class | Source SHA-256 | Actual loaded class SHA-256 |
| --- | --- | --- |
| `DataEntityRuntime` | `a849511a4b42b94240c4d1900694ed37e3b516987d459225c1b0a58e1e292e03` | `b9dc079b0123297f017dc43892b075ea8afc18b94dfaa976a7b3c7ac67f33800` |
| `ActionSession` (frozen) | `85a2fb4742cfd210bf37324f222b269cb0ac81a7cdbe33e5d740f9800cb13322` | `f11e37f952fc744cd81d1b64fe07cb0db8c68c429494cedb0b3539293b1a7f34` |
| `ActionSessionManager` (frozen) | `8dad9f357c6863a09fdc45093edc12db4a9ca30301703eacbc54fba6d0f5f323` | `43467d61e4419623301b0aba59207144aade6f2fca2c1f20a8f400ec450db996` |
| `TransactionalUtil` (frozen) | `614dc583606b2faa3b2109787f2a66db7c75f8522d3a664e35fe3c1fa7aec99f` | `ac6fd0361caa00d54bcf7916f9cf4761a399f741fc77857bef05e510bc5bbda6` |
| `A03TestExecuteOwnershipTest` | `96e885b6f31d8742a8380bedfecb095f962f63792296d85755ee896cef39a032` | `91431f5923dc8ee32f302b39c72b839651909dff1abbb0cfa219a8cd81af7f30` |

The clean old caller's source SHA-256 is
`f4692884930737a1909d3f1349afba95a703b3742b4d713fc0e2c74c8a980f41`;
its loaded class SHA-256 is
`3b7a1fc914eb52ce80b165b944be6dd50f99eef97d216af940888cc954082789`.
All current classes loaded from each run's exclusive `classes/` directory, not
the older support directories. The three frozen production source files match
the exact local Git commit; the candidate caller does not match that commit
and remains uncommitted.

| Runner/toolchain/dependency input | SHA-256 |
| --- | --- |
| New native runner | `981c18068c5098aed9c5973b4857b09477cfad6ad2cc426ab4b7b849dd201f19` |
| New Node contract | `9c32e925bc4128ae2180f8a90a56fe0af481e94cef0d7839fc31236c9aab2d97` |
| Sealed `java` | `0cd543f9949605b5eccb1d2b98c2b8637bb0953f0b5087208393b4b7ded73c1a` |
| Sealed `javac` | `ce9c03b06d4ab7ad92fd426087b0309c8b33d1e99a810c8dcb31d8ecde3754a3` |
| Sealed JDK modules | `649515f1d765710bd682312e23b8a52e31023b018c00198294867623f9751313` |
| H2 1.4.200 JAR | `3ad9ac4b6aae9cd9d3ac1c447465e1ed06019b851b893dd6a8d76ddb6d85bca6` |
| Spring JDBC 5.3.1 JAR | `c49f39faceab0f3a2b2ecc2d5fb714daa03495b3228de2c13eb92e9b2bfda276` |
| Spring TX 5.3.1 JAR | `5c11a2207516478b7eeda107aadfb8b79bc41bebee98e72aa323eb22e275a70a` |

H2 and Spring loaded from the existing sealed `workflow-schema-converge-wf`
dependency directory. Loaded dependency class hashes/origins, the network guard,
688-JAR seal and both frozen helper runners are recorded in the private
receipts. No dependency was installed or downloaded.

| Retained private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-test-execute-ownership-20261203-negative-r1/report.private.json` | `3540b935e9914c075a50d22613761a5e553aa75189363ea799d313149955cd42` |
| `.artifacts/a03-test-execute-ownership-20261203-negative-r2/report.private.json` | `123b2966d81887b64290b2d9698a96691b5ea1b6f0b940bf47c66479132c6b17` |
| `.artifacts/a03-test-execute-ownership-20261203-current-r1/report.private.json` | `b1b43ac122e558fe0b71996b87802b3eb76192bc00bae0066bf911679cd91223` |

| Sequential peak memory (KiB) | Discovery negative | Refined negative | Current |
| --- | ---: | ---: | ---: |
| Compile JVM | 318064 | 315388 | 316152 |
| Ownership JVM | 170756 | 172104 | 172368 |
| Manual JVM | 184332 | 185012 | 186800 |
| Regression JVM | 172928 | 171912 | 172304 |
| Node VmHWM | 178548 | 175764 | 176468 |
| Conservative aggregate | 496612 | 491152 | 492620 |

There was no JVM overlap. All compile and passing test stages exited 0; only
the two expected negative ownership stages exited 1. All command signals were
null, no timeout cleanup was needed, and the targeted final process inspection
found zero owned native processes. Per-test H2 `shutdown` ran in fixture
cleanup; the same-worker executor terminated. The slot was released immediately
after these checks (`msg_03895098355e`); no more JVMs ran during documentation
and light checks.

## 待决策/阻塞

- The same-thread fixed JDBC Spring contract and existing manual/external
  transaction limitations remain unchanged. This patch does not infer
  ownership for arbitrary custom managers, direct JDBC savepoints or callers
  that bypass the supported utility.
- The rollback guard proves a successful begin, not ownership of arbitrary
  manual statuses opened/completed later by the action itself. Such callbacks
  must not explicitly replace or complete the test's manual transaction; this
  task does not add a transaction-token API or migrate those callers.
- Only completed data-source pushes are polled. A custom push implementation
  that mutates state and then throws must unwind its own partial mutation.
- Session restoration uses the maintained `ActionSessionBackup` fields. It
  does not promise to undo arbitrary action mutations outside that backup.
- The prior background 22+59 receipt is historical and was not rerun for this
  caller-only task; the required current replay was 14+57+73.
- No deployed/shared Servlet, business, full Maven reactor, crash recovery or
  abandoned-manual-owner acceptance is claimed.
- No staging, commits or push is authorized.
