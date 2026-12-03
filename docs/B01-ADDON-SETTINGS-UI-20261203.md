# B01 Product Addon Settings Explicit UI Command

Status: **SOURCE_READY**. The coordinator reviewed the source/helper slice and corrected authority tests. No browser or JVM has run for this UI slice; the native bridge remains gated behind the customer CSS browser slot. Exact source bindings are in the [sanitized record](../records/b01-addon-settings-ui-20261203.json).

## 手册要求

Product settings include component switches. Global initialization templates must remain distinct from existing resource-local choices, with resource-scoped management authorization. Initialization is an explicit user command; opening, loading or reading settings must not write configuration.

## 本地实现观察

The legitimate `addon_product_setting_grid_view` is addon-backed. Its grid fetches persisted owner rows, which can be empty even when result-only counters use template defaults. The previously delivered product initializer and its native UPDATE/REQUIRED ServiceAPI action provide a separate write path; Create retains its original bytes and has no new initialization hook.

Five previously clean files were baseline-hashed before editing: the authoritative product application entity and addon settings view, their two published DSL files, and the existing English display dictionary. The product application entity gains one remote method and one explicit FRONT/OTHER DEUIAction. The settings view gains one normal toolbar command, “初始化组件设置” / “Initialize component settings,” with UPDATE/DEOP privilege metadata, normal confirmation, busy state and normal refresh.

The action targets NONE so an empty grid does not disable it. The toolbar remains addon-backed, allowing normal parent-product authority evaluation. A configured FRONT script is needed because the existing BACKEND/NONE provider passes no DTO, while SINGLEKEY targets require selected row data and disable an empty-grid command.

The maintained script accepts only a nonempty, trimmed, bounded string `context.product`. It has no selected-row, parameter, owner-ID or navigation fallback. It clones context and invokes the normal declared product method with exactly `{ id: context.product }` and empty extra parameters. It does not mutate navigation, grant roles, set controller data or construct HTTP routes.

Normal confirmation cancellation makes no service call. A failed service result returns cancellation, and a thrown typed service error propagates; neither requests a success refresh. A successful void result allows the existing `UIActionUtil` refresh mode 1 to refresh the current view exactly once. The action never fabricates settings rows from the write response.

Existing grid fetch, row editing, enable/disable defaults, save-success notification and other view metadata retain their exact original bytes. The backend initializer still preserves all existing, partial and stale owner rows, including disabled choices; the UI adds no overwrite or migration behavior. This is source preservation, not new physical settings-edit acceptance.

### Generation And Locale

The existing `pub:code` recipe invokes `generate --local-mode`, but its installed wrapper can run a global npm template installation even in that mode. It was inspected and was not executed. The approved narrow offline generator maintains authority and published DSL together, without changing the router, model loader, PSSYSAPP, shared runtime, backend generator output or lockfiles:

```sh
node --max-old-space-size=192 scripts/prepare-product-addon-settings-ui.mjs --apply
```

The helper adds only the reviewed method/action/toolbar fragments and two English display translations. Fresh generation from all five original snapshots matches current bytes; a second plan changes nothing. Exact inverse removal restores every original hash. Unexpected neighboring edits or conflicting fragments are rejected rather than overwritten. This is generation of the bounded slice, not a claim that the entire official frontend generator ran.

The existing model locale adapter handles command and confirmation labels. Invalid-context errors use the existing bilingual `runtime.uiAction.dataPrimaryKey` resource. IDs, stored values, method codes, API paths and script bytes remain unchanged across language selection.

## 当前版本验收证据

```sh
node --check scripts/prepare-product-addon-settings-ui.mjs
node --check scripts/tests/product-addon-settings-ui.test.mjs
node --max-old-space-size=192 --test scripts/tests/product-addon-settings-ui.test.mjs scripts/tests/plm-manual-reference.test.mjs
```

Result: **24 passed, zero failed**: 14 focused UI/generation contracts and 10 manual-reference tests. Both relevant repositories' diff checks passed.

Tests execute the exact maintained action script through actual source `FrontUIActionProvider`, `UIActionProviderBase` and `UIActionUtil` methods in a bounded Node VM. They also execute actual `UIActionButtonState`, `AuthorityService`, `DeAuthorityService` and the real privilege converter. App/service transport, ScriptFactory hosting, view refresh and peripheral imports are controlled adapters; no HTTP, shared backend or browser action is simulated as physical acceptance.

Coverage includes empty grid, exact product-only payload despite selected-addon/foreign parameters, one successful normal refresh, Chinese/English confirmation and cancellation, unsuccessful response, typed service error propagation, invalid/missing context, Unicode, source/DSL parity, fresh generation, inverse proof, idempotence, dirty-byte refusal and immutable backend/counter preservation.

### Authority Correction And Actual Outcomes

The earlier test harness incorrectly substituted JSON parsing for the runtime privilege converter. Those mocked converter assertions are superseded. Actual privilege strings use `READ:1,UPDATE:1`, not JSON.

With permission validation enabled, the real converter returns an empty object for missing input. It is truthy, so the authority service rejects a missing UPDATE entry. A cold product cache and a missing product parent therefore hide and disable this command in the tested native authority/button-state code, without seeding cache entries.

Measured malformed-cache outcomes:

| Cache Input | Actual Button Outcome |
| --- | --- |
| Empty, `garbage`, `UPDATE:garbage`, `UPDATE:0`, `READ:1`, leading-space or lowercase UPDATE key | Hidden and disabled |
| `UPDATE:-1`, `UPDATE:2`, `UPDATE:1garbage` | Visible and enabled |
| `UPDATE:0,UPDATE:1` | Visible and enabled because the last entry wins |
| Non-string object | Normal authority calculation throws before action invocation |

The shared converter uses `parseInt` and nonzero truthiness. This permissive malformed-cache display behavior is a measured limitation; the source does not add a new cache contract, patch shared authority or fabricate a grant to hide it. Client cache/navigation is not backend authorization. Current controlled transport tests show that typed service refusal after such an attempted command does not refresh or fabricate rows. Actual native backend refusal and persistent no-side-effect evidence for this UI request remain the pending bridge's responsibility.

The current source/helper hashes are unchanged from source review; the corrected test freeze is `c4ff6dcf4037855d53ec362f9b038892ab7c3a5420899ed58cfde6f70e4d56ba`. The earlier test hash `76ba335f9a1b074bfcee0cfeccb71db6fdc3b24b96dac49142b616931231123c` is superseded.

## 待决策/阻塞

- Native UI-request bridge is pending an explicit exclusive slot release. It must test authoritative typed refusal/no persistent effects even when malformed cache displays the command, rollback/readback and exactly one successful normal refresh.
- Physical HTTP, servlet authentication, deployed ACL/tenant scope, browser rendering and shared loaded-model parity remain unaccepted.
- Language switching, deep links, mobile layout and real settings editing require later normal UI acceptance; Node contract tests do not close them.
- The shared malformed privilege parser remains unchanged. No frontend cache or navigation value is promoted to an authoritative grant.
- Other resources and automatic Create initialization remain outside this product-only slice.

No shared requests, SQL, seeds, grants, deployment, reload, services, Docker, downloads, stage, commit or push occurred. Prior helper and compatibility report/record remain frozen, result-only counters retain their bytes, and no B01/parent gate is closed.
