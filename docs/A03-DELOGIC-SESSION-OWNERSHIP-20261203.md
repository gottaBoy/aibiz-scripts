# A03 DELogic Session Ownership

Status: current source candidate passed **22 ownership + 14 caller + 57 manual
completion + 73 session regression cases**, zero failures/skips/aborts. Final
native completion was `2026-12-03T06:01:48.902Z`, or
`2026-12-03 01:01:48` America/New_York (EST). Controlled H2 evidence is not
shared Servlet or business acceptance; the A03 parent remains BLOCKED. No
files were staged, committed, pushed or deployed.

## 手册要求

Workspace/manual rules require current source and loaded-byte bindings,
explicit completion ownership and isolated evidence. Physical transaction
completion is distinct from logical session cleanup. This task does not
operate services, shared SQL/HTTP, Docker, accounts/grants, reloads or network
downloads, and does not stage, commit or push.

## 本地实现观察

Base source is `ibiz-service-hub@7fc57c8bd444a07ed395b17fe22d4e957177c24b`.
`DELogicSession.commitTrans` and `rollbackTrans` decrement their counter only
after the utility returns. Current `TransactionalUtil.completeManual` removes
its manual context even when physical completion or callbacks throw. A stale
logic-session count can therefore let a later `close` complete the unrelated
manual owner that has resumed underneath.

The inspected callers are the begin/commit/rollback logic nodes,
`DELogicRuntime` success/failure close paths and Groovy
`DELogicRuntimeExtension`. The interface retains its existing begin/commit/
rollback/close signatures. No caller, interface, ActionSession, manager or
DataEntityRuntime is changed.

The coordinator approved one concrete utility-file expansion before edits:
`getCurrentManualTransactionToken()`, a public optional getter returning the
opaque current manual context identity or null. It does not mutate status,
expose mutable members, report a physical outcome or change completion behavior.

`DELogicSession` now keeps a frame for each successful begin: the exact utility
instance, creating thread, getter and token. Completion checks the current
utility, thread and top token before invoking the utility. A frame remains
after a refusal that leaves its token current, and leaves the local stack only
when its exact token is no longer current after the attempted completion,
including when completion throws. The original error remains primary if a
later token check fails.

`close` calls the same guarded completion methods. It keeps the existing
log-and-stop behavior on failure, then calls `onClose`; it does not spin or
continue into another owner after a failed completion. Explicit commit and
rollback still throw their exact original errors.

### Integration Contract

This is a new supported optional utility integration contract, not a claim that
older or arbitrary custom utilities work unchanged. A supported utility must
provide the public no-argument Object getter, return a stable unique identity
for each successful manual begin, retain that identity on a pre-completion
refusal, and remove it when that manual context is consumed. The current
maintained JDBC utility supplies that behavior.

Missing or wrong-shaped hooks refuse before begin with `IllegalStateException`.
Logic-session utility, thread or top-token mismatches also refuse before
completion and retain the frame for a valid same-owner retry. The utility's
own manager/automatic-invocation refusals remain unchanged.

A participating REQUIRED manual context may be consumed while its external
physical transaction remains active. The token describes that manual context;
it is deliberately independent of physical completion callbacks.

## 当前版本验收证据

Passing fixtures exercise real current
`DELogicSession` and `TransactionalUtil`, Spring JDBC and per-test in-process
H2 with independent connection readback. They cover:

- Manual outer owner plus logic REQUIRES_NEW completion failures: afterCommit,
  physical rollback, commit future and rollback future errors; later outer
  commit/rollback and repeated close must preserve exact data/callback outcomes.
- Participating manual REQUIRED completion errors while the external physical
  owner remains active, followed by its own physical rollback.
- Exact utility, configured-manager, thread and top-token mismatch, failed
  begin, absent-hook refusal, automatic-invocation refusal and valid retry.
- Successful multiple owned REQUIRES_NEW close, token getter stability and
  same-worker independent subsequent transactions.

Physical completion/callback failures preserve the exact original exception.
The inner context is consumed and its frame removed while the same outer
manual status/resource remains incomplete, not rollback-only and independently
uncommitted. After repeated close, that owner commits or rolls back its own data.
Participating REQUIRED cases separately verify consumption of the manual
context while an external physical transaction and resource remain active.
Its later physical rollback completes the future once.

Physical rollback failure cases deliberately call actual JDBC rollback and
then throw. Spring reports UNKNOWN: independent readback sees no inner row,
but neither inner future commit nor rollback is asserted. The outer future
still follows the outer owner's later physical outcome. This preserves the
UNKNOWN boundary rather than using readback to invent a callback outcome.

Light checks passed: new runner contracts 4/4 plus manual
reference 10/10, runner syntax and both repositories' `git diff --check`.
Frozen production/interfaces and prior A03 test/runner/doc/record paths have
no worktree delta. The utility delta is exactly the approved seven-line getter.

| Current candidate input | SHA-256 |
| --- | --- |
| `DELogicSession.java` | `92d6eeaf06fc81f33a3cd4cfd83451f831e362fde63bdf8c80cf680722d8abbb` |
| `TransactionalUtil.java` | `d0efccf73bdd7aac0a8cec2a6cb210be1220d6a0fd4923b2a8dba00ffaf55023` |
| New native fixture | `ce79ebedcefdfd733d1a762832fd6b3ea4841823bebdbb55b7fb03ef5a9bcd13` |
| New opt-in runner | `db5269b47e6f1e7b306d1483cef4a6df20581b676a5ff96b2db4785d41ee5062` |
| New Node contract | `66617ca71148f823a0b73a4c3d389a6813a205d879803d0e5a6d24c45b02ed27` |

Clean base DELogicSession source SHA-256 is
`b81363a1ed06b5b836cc5a3dfa112a5afbb34eca3c157f4e9863a2ad0cc5869a`;
base TransactionalUtil is
`614dc583606b2faa3b2109787f2a66db7c75f8522d3a664e35fe3c1fa7aec99f`.
### Old-Source Discovery

The exact clean pair discovered 22 tests: **5 passed / 17 failed**, zero
skips/aborts. Only after that JUnit discovery was the expected count changed
from unset to 22. Both old-source and current stages passed frozen **14+57+73**.
The negative receipt binds the earlier runner count gate; its JUnit failures
are independent of that gate. The native fixture bytes did not change between
negative and current runs.

Twelve failures reproduce stale-count/consumed-context behavior:

- `afterCommitFailureThenClosePreservesOuterCommit`
- `afterCommitFailureThenClosePreservesOuterRollback`
- `rollbackCallbackFailureThenClosePreservesOuterCommit`
- `rollbackCallbackFailureThenClosePreservesOuterRollback`
- `physicalRollbackFailureThenClosePreservesOuterCommit`
- `physicalRollbackFailureThenClosePreservesOuterRollback`
- `commitCallbackFailureThenClosePreservesOuterAndOriginalFailure`
- `closeCommitFailureStopsAndRepeatedCloseCannotReachOuter`
- `closeRollbackFailureStopsAndRepeatedCloseCannotReachOuter`
- `participatingRequiredCommitFailureConsumesOnlyItsManualContext`
- `participatingRequiredRollbackFailureConsumesOnlyItsManualContext`
- `sameWorkerCanCompleteFailedInnerCloseAndThenIndependentWork`

Three further failures expose the missing ownership guards:
`differentUtilityInstanceRefusesAndRetainsTheOwnedFrame`,
`anotherThreadRefusesBeforeCallingTheUtilityAndRetainsTheFrame`, and
`foreignTopTokenRefusesAndCannotCompleteAnotherOwnersStatus`.

Two are new integration-contract failures, not stale-count reproductions:
`utilityWithoutTokenHookRefusesBeforeBegin` (old session silently accepts it)
and `tokenGetterIsOpaqueStableAndDoesNotMutateTheStatus` (old utility has no
getter). There are no unexpected current-candidate failures. The failed
negative receipt remains private and immutable.

### Exact Replay and Origins

The new opt-in runner compiles the maintained pair plus frozen ActionSession,
manager and DataEntityRuntime, then sequentially runs new ownership cases and
frozen 14+57+73 caller/manual/session cases. It checks actual CodeSource and
class-resource bytes, seals existing JDK/dependencies/supporting classes and
records source/Git bindings. Older supporting classes remain explicit; this
is not a full reactor build.

The negative control freezes only clean DELogicSession and TransactionalUtil
from the full local base commit into exclusive private output. It retains
current tests and other production sources without replacing worktree files.
The separate getter-contract failure category is recorded above.

```sh
node --max-old-space-size=256 --max-semi-space-size=16 --test \
  scripts/tests/run-a03-delogic-session-ownership.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs

# Retained old-source control; intentionally exits 1.
node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-delogic-session-ownership.mjs \
  --output .artifacts/a03-delogic-session-ownership-20261203-negative-r1 \
  --baseline-revision 7fc57c8bd444a07ed395b17fe22d4e957177c24b

node --max-old-space-size=256 --max-semi-space-size=16 \
  scripts/run-a03-delogic-session-ownership.mjs \
  --output .artifacts/a03-delogic-session-ownership-20261203-current-r1
```

These output directories already exist; choose a new name for every replay.
Failure reports/logs remain private and immutable.
Ordinary Node discovery/import never invokes private JVM verification.
Node uses explicit heap256/semi-space16 and Linux VmHWM; JVMs use
`-Xmx192m -XX:MaxMetaspaceSize=96m -XX:ReservedCodeCacheSize=32m
-XX:+UseSerialGC -XX:ActiveProcessorCount=2 -Xss512k`, sequentially with the
sealed network guard. Each JVM must stay below 384 MiB and aggregate below
768 MiB.

Each JUnit stage checked 17 maintained/generated class origins and three
H2/Spring dependency class origins. All maintained classes loaded from that
run's exclusive `classes/` directory; resource bytes matched the compiled
files. There are 117 generated class files in the current output and 116 in
the old-pair output. Supporting classes remain explicit rather than a clean
source build.

| Loaded class | Current SHA-256 | Old-pair SHA-256 |
| --- | --- | --- |
| `DELogicSession` | `cf8d0679e71d15163a2bfef128c7a5dbf9017bca42509af702d92699e8f1c0bd` | `7faed5bbe5a5771b70fdb014e03c22bc5b11dbfdc38f5684409d1980d66ec065` |
| `TransactionalUtil` | `414a4db926d7b318ccf93f3cceb850c6046f86ec7a1fca5769d56537fc84c827` | `ac6fd0361caa00d54bcf7916f9cf4761a399f741fc77857bef05e510bc5bbda6` |
| Native fixture (same bytes) | `33e3b8fd121b164fbea00194bdc2a448287285afbc9c99f0c25e730f4ffe7ca9` | `33e3b8fd121b164fbea00194bdc2a448287285afbc9c99f0c25e730f4ffe7ca9` |

Frozen `ActionSession`, manager and DataEntityRuntime source hashes match the
base Git commit and their current loaded hashes are respectively
`f11e37f952fc744cd81d1b64fe07cb0db8c68c429494cedb0b3539293b1a7f34`,
`43467d61e4419623301b0aba59207144aade6f2fca2c1f20a8f400ec450db996`,
and `b9dc079b0123297f017dc43892b075ea8afc18b94dfaa976a7b3c7ac67f33800`.
The new session/getter pair does not match the base commit and remains an
uncommitted candidate.

The runner binds 1,938 inputs including 688 sealed JARs, 1,242 older supporting
classes, sealed JDK binaries/modules and network guard, and all three imported
frozen runners. The input inventories are identical between runs; their
serialized JSON SHA-256 is
`f8151cef49a69d02948c5cd1a47d859d9ec5eeead9d5f936f53c78eabf59e9b2`.
The sealed toolchain is Temurin `17.0.20+8`, Linux ARM64, targeting Java 11.
H2 is `1.4.200` and Spring JDBC/TX `5.3.1` from the existing sealed local
dependency directory. Exact binary and dependency class origins/hashes are
retained in each report. No install or download occurred.

| Private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-delogic-session-ownership-20261203-negative-r1/report.private.json` | `badfe47d4b9d89c35d8cae2b7fb04c1bdba4440a41f2834c230d424bb2d01803` |
| `.artifacts/a03-delogic-session-ownership-20261203-current-r1/report.private.json` | `9e9c6e3ed9e4c8f467f1a2069f769dbfee98479188081b62f6aa80107c7555f5` |

| Sequential peak memory (KiB) | Old pair | Current |
| --- | ---: | ---: |
| Compile JVM | 319312 | 317172 |
| Ownership JVM | 176672 | 176764 |
| Caller JVM | 170316 | 174200 |
| Manual JVM | 182492 | 188748 |
| Regression JVM | 170712 | 174328 |
| Node VmHWM | 177284 | 180628 |
| Conservative aggregate | 496596 | 497800 |

All JVMs stayed below 384 MiB and aggregates below 768 MiB with no overlap.
Source/input stability passed. Every compile/passing test stage exited 0,
the expected negative ownership stage exited 1, and all command signals were
null. No timeout/forced cleanup was needed. Per-test H2 shutdown and executor
termination passed; targeted final process inspection found zero owned native
processes. The slot was released immediately (`msg_277c7311d656`), with only
documentation and light checks afterward.

## 待决策/阻塞

- Older utilities without the new ownership getter are deliberately unsupported
  for logic-session manual begin until migrated; no interface/POM change is
  included.
- Same-thread fixed JDBC ownership is the supported scope. No custom-manager,
  routing/JTA/reactive/savepoint/thread-migration or arbitrary status replacement
  support is claimed.
- A custom utility implementing the getter must honor its identity/consumption
  contract. A broken hook that throws or returns no token after successfully
  beginning cannot be repaired generically without another ownership API.
- `close` retains legacy log-and-stop error handling; explicit completion
  methods provide thrown primary errors. No public close-result API is added.
- No deployed/shared Servlet, business, crash recovery, abandoned-owner or full
  Maven reactor acceptance is claimed.
