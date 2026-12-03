# B01 Product Create Compatibility And Explicit Initialization

Evidence timestamp: 2026-12-03T04:50:26.922Z. This supersedes the earlier first-use candidate's unconditional Create attachment, without changing its historical report or record. This remains a source candidate with controlled native integration evidence, not B01 or shared deployment acceptance.

## 手册要求

Product settings include component switches, with resource-local choices separate from global initialization templates. The product/project and administration guides require authorization at the resource boundary. Fixing first-use settings must not add UPDATE membership as a new requirement for an otherwise legitimate CREATE, including a caller that supplies no members.

## 本地实现观察

The previous candidate appended an initializer requiring UPDATE to every Create. This could reject an ordinary legitimate API creator before that creator had UPDATE membership. The bounded adjustment removes only that added hook from standalone and embedded Create. Standalone Create is now byte-identical to immutable `plm@24dd8022a2d3df50a204977c06acf0318acbe682`, SHA-256 `4ceb7f993922a1957cb7255a72b447c86f8a33ff08fd6ce72db0f6287118132b`; embedded Create equals it.

The original BEFORE logic and four original AFTER hooks remain in their original order. No original hook was replaced by a success stub. Memberless Create, clone and retry gain no new addon side effect, failure mode or UPDATE requirement from this change. This is an exact-source compatibility guarantee, not evidence that the original full business Create succeeds in the running application. Addon failures now belong to the separate initialization transaction and cannot fail Create through an added hook.

The explicit initializer action/logic retain their prior bytes: native UPDATE grant, exact persisted owner identity, active resource and writable transaction checks; complete bounded datasets; duplicate/scope/value validation; native union-key generation and Create-only persistence; no modification of templates, inputs or existing/partial/stale owner choices. READ counter scripts remain unchanged.

### Normal API Declaration

The coordinator approved one additional independently owned file: `plm/model/PSSYSSERVICEAPIS/ServiceAPI.json`. It was clean before editing, with baseline SHA-256 `a7d1e0969b12490870fb813fbfa62017706e85df035979f819252a214e191f28`. Only one structurally selected product method was appended, following the existing `change_admin_role` convention:

- DEACTION `initialize_addon_settings`, referencing the exact product action.
- UPDATE access, product DTO input, VOID return, POST, ENTITY and required resource key.
- Standard resource suffix `/products/{key}/initialize_addon_settings`; service/deployment prefixes remain those supplied by the real runtime.

The generator rejects duplicate or conflicting product/method declarations and an unreviewed baseline before insertion. It is idempotent. Its streaming JSON span selection avoids retaining all ServiceAPI tokens. Removing exactly the inserted method restores the original entire ServiceAPI hash; removing only the two new entity definitions restores the original entire product entity hash. No frontend catalog, generated backend, other resource, shared audit or unrelated dirty bytes changed.

This adds a declared normal API invocation for an existing empty product. It does not add a frontend settings-opening trigger and does not prove deployment or HTTP reachability. Automatic Create materialization is intentionally absent from this revised slice.

## 当前版本验收证据

Canonical generator command:

```sh
node --max-old-space-size=192 scripts/prepare-resource-addon-settings-initialization.mjs --apply
```

The current dry run reports zero additions and no byte changes. Exact final source hashes, original inputs, receipts and resource limits are in the [sanitized record](../records/b01-addon-create-compatibility-20261203.json). Historical first-use report/record hashes remain `da3ad62a25b80dade6f0822b5ebf1e3f8c7aca58bf44854ff23f0146425d3d63` and `6d48937e7ae5bdeb0336f578deea9446860a13d3b80bf0a154c3cdf3bcd175b5`.

```sh
node --check scripts/prepare-resource-addon-settings-initialization.mjs
node --check scripts/tests/resource-addon-settings-initialization.test.mjs
node --max-old-space-size=192 --test scripts/tests/resource-addon-settings-initialization.test.mjs scripts/tests/plm-manual-reference.test.mjs
```

Result: 20 passed, zero failed, one explicit native skip. Both repositories' diff checks passed. Tests cover model synchronization, immutable Create identity, exactly one API declaration, exact inverse proof, duplicate/conflict/dirty-baseline refusal, generator idempotence and all eight unchanged standalone/embedded counter definitions.

### Native Controller-Core And Transaction Evidence

The coordinator granted the exclusive native slot; executions were sequential:

```sh
AIBIZ_ADDON_INIT_NATIVE=1 node --max-old-space-size=192 --test --test-isolation=none scripts/tests/resource-addon-settings-initialization.test.mjs
```

The final run passed 11/11 tests and 27 accepted behavioral cases. The following real native machinery ran:

1. `PSModelServiceImpl` loads the current ServiceAPI, product action/logic and addon model.
2. `StandardSysServiceAPIRequestMappingAdapter.registerDEServiceAPIMapping` constructs the actual product POST mapping and its native `MethodHandlerBase` implementation. The owned mapping collector captures registration instead of registering anything in a shared servlet context.
3. The captured handler's real `onExecute` core calls native `SysServiceAPIRuntime.invokeDEMethod` and `DEServiceAPIRuntime.invokeMethod/onExecuteAction/getActionArgs`. URL resource-key binding and the native access-manager call execute before entity dispatch.
4. An owned entity dispatch adapter uses native `getTransactionalPropagation`, `ActionSession.execute`, `TransactionalUtil` with an explicit owned database tag, and real Spring/H2 REQUIRED transactions, then native `DataEntityRuntime.doExecuteActionReal/executeDELogic`.
5. Generic `DELogicRuntime` runs actual Default binding, BEGIN, `DELogicRawSFCodeNodeRuntime`, Groovy and END.
6. The owned persistence adapter uses inherited native ADDON union-key generation, physical H2 primary-key uniqueness and independent JDBC connections for committed readback.

The entity DTO conversion/ref-check adapter supports only the fixture's explicit ID/association fields. Access-role supply and scope-query evaluation remain controlled adapters, including a synthetic organization boundary. This is not the deployed DTO mapper, token/servlet authentication, tenant partitioning or physical HTTP ACL implementation. The real controller core is invoked programmatically; no servlet request, fake HTTP response, new server, route replacement or shared call is used. HTTP acceptance is explicitly false.

The 19 earlier generic-graph cases still run: typed denials/configuration failures, enabled/disabled/default values, Unicode, repeat initialization, preservation after owner edits/template changes, partial/stale/empty settings, real rollback and the exact SQLState/vendorCode `23505` race. Eight added cases go through the real mapping/controller/API core: five role/scope denials, explicit initialization of an existing empty product, retry and rollback after a later create fails. Body ID cannot replace the URL key. Denials require typed native errors, and unexpected race or persistence failures are rethrown.

### Actual Full Create Attempt

The fixture also actually entered native `central.DataEntityRuntime.onExecuteAction`, `onExecuteActionSingle` and base `onExecuteAction` using the restored Create model, an ordinary actor and a DTO with no members. It stopped at key-field handling because the bounded action adapter does not initialize the full entity field-runtime metadata: `IllegalArgumentException`, invalid field model, at native `getFieldValue`, before product persistence and business hooks.

That unsuccessful attempt and its stack are retained in the final private receipt. It is **not** one of the 27 accepted behavioral cases. Original full Create membership initialization, required-hook execution, new-ID/navigation handling, clone/retry and full Create transaction rollback therefore remain unaccepted. No required hook was bypassed to turn this attempt into a pass; compatibility is instead established by exact restoration of its original bytes.

### Receipts And Resources

The follow-up retained three private attempts: an initial failure because the adapter lacked a DB datasource tag and native session transaction wrapping was bypassed; an intermediate passing native ServiceAPI run; and the final passing mapping/controller-core run. The first failure correctly reached `ADDON_INIT_TRANSACTION`, with zero initialization writes. All receipts remain private and are hash-bound in the sanitized record.

The final JVM uses heap 192 MiB, metaspace 128 MiB and code cache 64 MiB, SerialGC and two processors. Current-image VmHWM is 359,436 KiB JVM and 319,284 KiB Node, conservative aggregate 678,720 KiB, below the 384/768 MiB JVM/aggregate caps. All commands/JVMs exited; the H2 memory database ended with the JVM; the coordinator's native slot was explicitly released. No SQL or persistence action touched a shared database.

The final run verified all recorded source inputs and all 488 sealed dependency hashes before and after. Native execution used sealed runtime/cloud-core 8.1.0.584.1, Spring JDBC 5.3.1 and H2 1.4.200, not a rebuild of the concurrently modified platform sources.

## 待决策/阻塞

- Full original product Create/clone/membership/required-hook runtime acceptance remains open; the introduced Create regression is removed by exact source restoration.
- Shared loaded-model/API registration, physical HTTP authentication/ACL and source-built runtime parity remain unproven.
- The settings UI does not yet invoke the declared initializer, and automatic initialization during Create is no longer part of this candidate.
- Real settings Update UI/API, language switching, cross-role refresh and other resource initialization remain outside this evidence.
- No B01/parent gate is closed; no shared writes, deployment, reload, stage, commit or push occurred.
