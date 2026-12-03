# B01 Product Addon UI Native Bridge

Status: **CONTROLLED_NATIVE_BRIDGE_VERIFIED**. Final native evidence timestamp: 2026-12-03T06:06:04.898Z. The coordinator granted and received an explicit release of the exclusive slot. The current ordinary UI provider and controlled native backend bridge passed; physical HTTP/browser/shared acceptance remains false. The committed UI source-ready evidence remains frozen.

## 手册要求

The explicit product settings command must use native resource-scoped UPDATE authorization and preserve owner choices. Cancelled or rejected commands must not cause persistent effects, fabricate rows or refresh as success. A controlled bridge does not replace browser, deployed HTTP, authentication or shared-model acceptance.

## 本地实现观察

The coordinator reviewed and committed the product authority slice, published DSL/dictionary and source-ready helper/tests/reports. This follow-up owns only:

- `scripts/run-product-addon-ui-native-bridge.mjs`
- `scripts/tests/product-addon-ui-native-bridge.test.mjs`
- This report and its [sanitized record](../records/b01-addon-ui-native-bridge-20261203.json)

All committed UI inputs, previous initialization helper/native fixture, compatibility reports and counters remain unchanged.

### Reuse And Provenance

The runner uses TypeScript AST selection from two exact hash-pinned fixtures. It selects complete named UI harness declarations from the committed UI test; their bodies are not rewritten. These execute the exact current maintained action through ordinary Front provider/Base/UIActionUtil and real authority/converter source, with controlled app/transport/view hosts.

The native `String.raw` probe is extracted as one complete no-substitution template from the reviewed compatibility fixture. Its full 27,900-byte body remains an unchanged prefix. A separately readable owned Groovy postlude is appended; no internal fixture string replacement, source-model patch or fake hook is used. The origin, selected declaration hashes, original probe hash, postlude hash and final program hash are bound in the record.

The complete original fixture still executes its reviewed native mapping/controller/API/H2 contracts. It retains the explicit unsuccessful full Create attempt; this bridge does not claim full Create acceptance.

### Executed Live Bridge

After explicit slot release, each of two sequential attempts used one owned JVM with existing sealed dependencies and an H2 memory database. Each fresh mode-700 private artifacts directory holds the generated program and mode-600 raw attempt receipt; its mode-600 FIFO was removed after confirmed process exit. The FIFO is process transport only: no listener, servlet registration or HTTP response was fabricated.

The exact ordinary provider request was forwarded as entity, method, context, exactly `{id: context.product}` and empty parameters. The existing native mapping/controller core and ServiceAPI machinery performed resource-key binding, ACL checking, DELOGIC selection, ActionSession REQUIRED transaction and actual maintained initializer execution. The controlled native adapters remain those already reviewed: fixture identity/role supply, supported DTO fields, scope query and H2 persistence. No grant was derived from navigation or frontend privilege cache.

The normal UIActionUtil success refresh receiver sent a read command while the same JVM/database was alive. The postlude compared the native addon dataset adapter's readback with a separate physical JDBC connection. It did not synthesize settings rows from a write response or inject data into a real browser controller.

The successful attempt accepted **10 new bridge cases**, separately from the complete original probe's **27 accepted native cases**:

| New Bridge Case | Observed Result |
| --- | --- |
| Ordinary provider success | One backend call, one normal refresh, three persisted rows read back through dataset adapter and independent JDBC; enabled/disabled template values retained |
| Repeat after an owner disables a row | Existing disabled choice and all rows preserved; one normal refresh |
| Malformed-visible ordinary member | Typed native ACCESSDENY 2; zero persisted-row/create-attempt delta; no refresh |
| Malformed-visible readonly member | Typed native ACCESSDENY 2; zero persisted-row/create-attempt delta; no refresh |
| Malformed-visible nonmember | Typed native ACCESSDENY 2; zero persisted-row/create-attempt delta; no refresh |
| Malformed-visible foreign actor | Typed native ACCESSDENY 2; zero persisted-row/create-attempt delta; no refresh |
| Normal confirmation cancellation | Zero backend calls and no refresh |
| Missing product context | Zero backend calls and no refresh |
| Duplicate template | Typed native INPUTERROR 5; zero persisted rows; no refresh |
| Failure during later addon create | Exact injected IllegalStateException propagated; physical rollback left zero persisted rows; no refresh |

Malformed-visible tests deliberately used the real shared converter/button-state behavior for `UPDATE:-1`, without promoting that frontend value to native authorization. Actor identity and grants remain controlled native fixture inputs, not public role-binding evidence. The original 27 cases still cover native graph, scope, values, stale/partial owner settings and exact 23505 concurrency; they are not recounted as 27 additional UI bridge cases.

## 当前版本验收证据

Static/light command:

```sh
node --check scripts/run-product-addon-ui-native-bridge.mjs
node --check scripts/tests/product-addon-ui-native-bridge.test.mjs
node --max-old-space-size=192 --test scripts/tests/product-addon-ui-native-bridge.test.mjs scripts/tests/plm-manual-reference.test.mjs
```

Result after setup-containment review: **23 passed, zero failed, one explicit native skip**. Tests prove immutable origin selection, complete unchanged probe reuse, current ordinary-provider cancellation, exact payload and denial propagation, and refusal to start without explicit slot authorization. The additional lifecycle tests use mocked child processes and real private FIFO setup; these checks start no JVM.

The final combined lightweight replay also included the frozen UI source contracts:

```sh
AIBIZ_ADDON_UI_NATIVE_SLOT_RELEASED=0 node --max-old-space-size=192 --test scripts/tests/product-addon-ui-native-bridge.test.mjs scripts/tests/product-addon-settings-ui.test.mjs scripts/tests/plm-manual-reference.test.mjs
```

Result: **37 passed, zero failed, one explicit native skip**. The actual native evidence comes from the direct runner execution below; the opt-in test entry was not rerun to create a redundant JVM.

### Setup And Failure Containment

Private directory creation, program write, FIFO creation/open and Java launch now share one receipt/cleanup boundary. A setup or launch failure retains its phase, original error and cleanup outcome. If the initial private directory cannot be created, the runner attempts a separate task-owned fallback receipt directory and reports receipt-write failure explicitly if that also fails. Private program/receipt bytes remain available for diagnosis; the FIFO is unlinked only when its device/inode still matches the exact owned FIFO. An unrelated replacement path is preserved.

Asynchronous child error, exit and close are separate recorded events. A deadline records `deadlineExpired` and the requested signal, and can never be reported as a passing run. The cleanup waits a bounded time for the direct child's `close` event; absence of confirmation leaves `allOwnedProcessesExited=false`, even after a successful termination request. Final process-image memory checks run before a success result is returned.

The runner directly spawns the Java executable with `shell:false` and `detached:false`. Java is expected to run in one process; this expectation is checked by sampling `/proc` task descendants at launch, every 250 milliseconds, before protocol commands and before termination. An observed descendant fails the run, is recorded, and is terminated only while its PID/start-time identity still matches. Exit evidence covers the direct child's close event and all observed descendants; sampling is not a continuous proof that no short-lived descendant existed between samples.

Mocked validation covers partial FIFO creation, open failure, synchronous and asynchronous launch failure, abnormal exit, deadline signal, missing close confirmation, replacement-path preservation, observed descendant cleanup, receipt-directory fallback and final memory-limit refusal. Failed native receipts will use the same path. No mocked child event is presented as actual Java process evidence.

Preview, without execution:

```sh
node --max-old-space-size=192 scripts/run-product-addon-ui-native-bridge.mjs
```

Executed command after the coordinator explicitly released the native slot:

```sh
AIBIZ_ADDON_UI_NATIVE_SLOT_RELEASED=1 node --max-old-space-size=192 scripts/run-product-addon-ui-native-bridge.mjs --run
```

The runner capped Java heap at 160 MiB, metaspace at 128 MiB and code cache at 64 MiB, with SerialGC/two processors. It enforced current-image JVM VmHWM below 384 MiB and conservative Node+JVM aggregate below 768 MiB. Final VmHWM was **331,408 KiB JVM + 287,208 KiB Node = 618,616 KiB** conservative aggregate. Both JVM self-report and 51 parent-side current-image samples observed the same JVM peak.

The final attempt's direct `exit` and `close` events reported code 0/no signal, with no timeout, termination request, child error or cleanup error. There were 51 descendant samples, no observed descendants and no surviving observed descendants. The exact FIFO descriptor closed, its inode-matched FIFO path was unlinked and absence verified. The H2 memory database ended with JVM exit; the final readback was empty after rollback checks. The native slot was explicitly released before documentation/light checks.

All 29 planned source/model/fixture inputs, all 488 sealed dependencies and the Java executable were hash-pinned. Planned inputs/dependencies were checked before and after; the 15 UI runtime/locale/model files actually read were recorded and checked after execution. Runtime classes came from the sealed 8.1.0.584.1 runtime/cloud-core and existing Spring JDBC/H2 inputs, not rebuilt concurrently modified platform sources.

### Failed Attempt And Final Revision

The first attempt failed Groovy compilation before the original probe or any bridge/business case executed: the readable postlude declared `failure`, already present in the pinned probe's outer scope. Exit code 1/no signal/no timeout, no observed descendants, exact FIFO cleanup and the failed receipt are retained; that attempt is not counted as native success.

Before retry, the coordinator approved a postlude-local rename to `bridgeFailure` and parent-side child VmHWM sampling for failures unable to emit a final peak. The full original probe, committed UI/model/fixture sources and test bytes were unchanged. The revised runner, postlude/program/input fingerprints are explicitly different in the record; no other unexpected native error was masked.

The final private receipt SHA-256 is `b20536b64acb1f1954212c736a5d15f46d0e832d10e8d945083281d5a1a8cab3`; the failed compilation receipt is `5dcf702981cab625f3b3c93c81bb3806b6a4732110f7f092746db9fafa908b0c`. Raw request/actor bindings and local artifact paths remain private.

## 待决策/阻塞

- Controlled transport, view host and native persistence/access adapters remain explicit evidence limits.
- Physical HTTP, servlet authentication, browser rendering, tenant scope, deployed/shared parity and normal full settings editing remain open.
- The shared privilege parser's malformed nonzero/duplicate behavior remains unchanged. The bridge proved refusal in the controlled native backend; deployed physical HTTP authorization remains open.
- The full original Create attempt remains unaccepted as recorded by the frozen native fixture; this UI bridge does not close Create or broader B01 gates.

No committed files, shared services, containers, databases, grants, deployments or locks were changed. No stage, commit, push, network download or parent-gate closure occurred.
