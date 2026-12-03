# B01 Product Addon First-Use Source Candidate

Evidence timestamp: 2026-12-03T04:30:58.349Z. This is a product-only maintained-model candidate, not shared deployment or B01 acceptance. Exact bindings are in the [sanitized record](../records/b01-addon-first-use-20261203.json).

## 手册要求

`manual/PRODUCT-PROJECT.md` includes product component switches in product settings. `manual/ADMIN-INTEGRATION-METRICS.md` separates initialization templates from existing resource settings and requires role-scoped management. A read must not create configuration, and changing a global template must not silently migrate an owner's saved choices.

## 本地实现观察

The delivered result-only counters can calculate fallback values for an empty owner configuration, but the settings dataset returns actual owner rows. Thus the earlier counter correction alone did not materialize editable first-use settings.

The product Create model now appends synchronous `InitializeAddonSettings` after its existing `auto_create_members` hook. The new `initialize_addon_settings` action declares native `UPDATE`, DTO input and `REQUIRED` transaction mode. Its standalone logic and action exactly match the embedded product definitions. No generated backend Groovy, service catalog, application API, other resource model or counter script was edited.

Initialization requires an authenticated actor with an organization, the exact incoming product ID and the native product access manager's UPDATE grant. It checks persisted product identity, active/not-deleted state, conflicting owner associations and an active writable physical transaction before touching addon rows. App-context `product` is a navigation selection, not target identity: a legitimate Create can retain an earlier selected product. It neither authorizes nor selects the initializer's owner.

The bounded Default dataset fetch uses product owner type and exact owner ID, or a NULL owner ID for templates. It checks total/count completeness and a maximum of 1,000 rows, validates scope/subtype/type/enabled values and rejects duplicate types before any create. If any owner rows already exist, initialization stops: partial and stale configurations are preserved without filling new template types, deleting old types or re-enabling disabled choices. With no templates it creates nothing. Only missing `is_enabled` uses the existing ADDON model default, 1; explicit 0 and 1 win.

New DTOs copy only template name, description, order value and settings model plus validated type/enabled state. The owner is bound to the authorized product. The existing native DIGEST union-key generator supplies IDs from addon type, owner type, subtype and owner ID, and the existing ID primary key arbitrates concurrent creates. Save/upsert is deliberately absent: a duplicate or later failure propagates to transaction rollback, and retry observes existing rows.

### Create And Route Limits

Static source review finds the normal action's default REQUIRED propagation and synchronous AFTER execution inside its transaction wrapper. Native nested-row translation precedes AFTER. The wizard model prepares the current user as an admin temporary member; `auto_create_members` additionally handles team members. The central runtime can select the generic `DELogicRuntime` when no generated logic override exists.

These source relationships are covered by contracts. The full product Create runtime chain was **not executed**: creator/admin membership readiness for all callers, clone/create DTO behavior, source-built transaction integration and failures in the other existing hooks remain unaccepted. In particular, this does not prove that an API Create with no members succeeds. The initializer fails closed when UPDATE authority is unavailable; it does not add a permission bypass to make that case pass.

Neither the ServiceAPI product method catalog nor the application product API catalog declares the new action. In this slice it is runtime-internal, reachable by the new Create model hook after the candidate is loaded; no public HTTP route was invented or exercised. Existing products with empty settings still need a separately reviewed authorized API/UI entry point to invoke initialization. No frontend capability is claimed.

## 当前版本验收证据

Canonical generation command, from the workspace root:

```sh
node --max-old-space-size=192 scripts/prepare-resource-addon-settings-initialization.mjs --apply
```

The generator inserts exact model items without reserializing neighboring content, rejects conflicting definitions and is idempotent. Removing only its three product entity insertions and one Create hook insertion restores byte-for-byte originals at immutable `plm@24dd8022a2d3df50a204977c06acf0318acbe682`:

| Original Input | SHA-256 |
| --- | --- |
| product.json | `7915ead75ba4479a74ce6e4436727777dfe1a1f71cc925e46edcfe1b56aeba7a` |
| product Create.json | `4ceb7f993922a1957cb7255a72b447c86f8a33ff08fd6ce72db0f6287118132b` |

The negative control is the immutable old Create source with no initializer hook. This is source-derived absence evidence, **not an executed old Create negative control**. Tests never select the negative source from mutable HEAD.

Lightweight command:

```sh
node --check scripts/prepare-resource-addon-settings-initialization.mjs
node --check scripts/tests/resource-addon-settings-initialization.test.mjs
node --max-old-space-size=192 --test scripts/tests/resource-addon-settings-initialization.test.mjs scripts/tests/plm-manual-reference.test.mjs
```

Result: 20 passed, zero failed, one explicit native skip. Both repositories' diff checks passed. All eight standalone authority counters retain their delivered receipt hashes, and all eight embedded counter definitions equal their standalone files.

The coordinator granted a dedicated native slot after the UI and transaction tasks released theirs. Native command:

```sh
AIBIZ_ADDON_INIT_NATIVE=1 node --max-old-space-size=192 --test --test-isolation=none scripts/tests/resource-addon-settings-initialization.test.mjs
```

Result: 11/11 tests passed with 19 behavioral cases. The fixture loads the actual current model through `PSModelServiceImpl`, selects generic `DELogicRuntime` through native fallback, binds its actual Default parameter, and executes native BEGIN, `DELogicRawSFCodeNodeRuntime`, Groovy and END. There is no `OwnedInitLogic.param` stub or direct script-node injection.

The persistence adapter uses an isolated H2 in-memory database, real Spring `DataSourceTransactionManager` transactions, independent JDBC connections for committed readback, the inherited native union-key generation and physical primary-key uniqueness. The access adapter uses the native cloud access-manager decision chain with controlled role supply and an adapted product admin query plus a synthetic organization boundary. These adapters establish controlled integration evidence, not deployed mapper, tenant isolation or physical HTTP ACL evidence. Editing is an authorized fixture update with persisted readback, not acceptance of the existing addon Update HTTP/UI chain.

Covered cases include ordinary member/readonly/nonmember/foreign/anonymous denial; forged owner association; absent/read-only transactions; duplicate/foreign/subtyped/invalid-enabled templates; enabled, disabled and missing-enabled defaults; supplementary and combining Unicode; preserved input/template bytes; unrelated navigation selection; repeat initialization; owner edits followed by template changes; partial/stale settings; empty templates; mid-initialization rollback; and two concurrent initializers followed by retry. Denials require matching native ErrorException codes (ACCESSDENY 2 or INPUTERROR 5) and exact ADDON_INIT markers. The race requires a real SQLException with SQLState and vendor code `23505`; arbitrary failures are rethrown.

Final current-process-image `/proc/self/status` VmHWM: JVM 301,824 KiB, Node 209,564 KiB; conservative aggregate 511,388 KiB, below 768 MiB. JVM flags cap heap at 256 MiB, metaspace at 128 MiB and code cache at 64 MiB, with SerialGC/two processors; the test enforces JVM RSS below 384 MiB. The final JVM and Node command exited, the in-memory H2 database ended with the JVM, and the coordinator's native slot was released.

All 488 sealed dependency hashes and all recorded source inputs were checked before and after. Actual execution came from sealed `ibiz-runtime`/`ibiz-cloud-core` 8.1.0.584.1, Spring JDBC 5.3.1 and H2 1.4.200, not rebuilt current platform sources. The sanitized record binds origins and hashes. Two unsuccessful fixture attempts are retained privately: an illegal override of a final native method, then a Groovy reporting property-access error; neither is counted as passed evidence.

## 待决策/阻塞

- Full normal product Create/clone lifecycle and source-built transaction/authorization parity remain open.
- The new action has no declared public ServiceAPI/application route; first-use settings for already empty products are not complete.
- The real owner settings Update API/UI, English/Chinese browser flows and cross-role refresh are unexecuted.
- Shared loaded-model parity and shared deployment remain unproven; no shared request, database write, grant, reload or restart was made.
- Project variants, library, space and portfolio initialization are outside the approved product-only scope.
- Global template migrations for partial/stale settings are deliberately outside this initializer.

No shared audit or parent gate is closed by this candidate. Private attempt receipts remain under the task-owned artifacts boundary; raw local dependency paths are omitted from the public record.
