# B01 resource addon read counters, 2026-12-02

## 手册要求

Product/project settings include component switches; configuration-center templates
and existing resource configuration are separate scopes. Organization or resource
administration is not inferred from a counter or visible menu. Global template
changes must not silently overwrite or delete persisted resource settings.

This is a maintained-model source candidate for a confirmed write-on-read defect.
It does not close B01, validate the shared UI or prove the running provider loaded
these model bytes. No shared HTTP or business SQL/API request was executed.

## 本地实现观察

The product opening chain is:

1. The product index view uses `product_add_on_counters`.
2. The counter calls `product_index_addon_counter`, whose action access is `READ`.
3. The action delegates `product_addon_authority`.
4. The logic prepares owner ID, owner type and size 1000, then fetches
   `addon.cur_owner_sys`.
5. That dataset combines `predefine` (`OWNER_ID IS NULL`) and `cur_owner`
   (`OWNER_ID = context.owner_id`); the logic additionally supplies the owner-type
   filter and, for project variants, the exact owner-subtype filter.
6. The raw JavaScript node builds the transient result and END returns it.

The same old raw script existed in all eight standalone/embedded logic definitions:
product; Scrum, Kanban, waterfall and hybrid project; test library; wiki space; and
portfolio. It normalized addon objects with `set`, copied templates with
`reset`/`create`, and removed owner rows whose type no longer existed in templates.
Its shared script SHA-256 was
`e343d2d9c010b455f480d2ffdb8e6eebe359f93ba20d4f3f66ebb19e137b87ff`.
Portfolio has the same defect and is included in the repair.

The candidate changes only the 16 JavaScript `code` string tokens: eight standalone
models and their eight embedded copies, spread across five entity files.
Preparation, dataset, links, action permissions and END contracts are unchanged.
The generated Groovy delegates model nodes to the runtime and was not patched.

The replacement:

- Computes `0` for enabled and `-1` for disabled, preserving counter semantics.
- Uses an explicit current-owner setting before a template setting. It retains
  stale owner-only settings, including their enabled/disabled choice, rather than
  deleting or overriding them when a template changes or disappears.
- Uses templates only when that addon type has no owner override. Missing/null
  enabled values use the existing `ADDON.IS_ENABLED.defaultValue = 1`; explicit
  `0`/`"0"`/false and `1`/`"1"`/true retain their meaning. Other values are errors.
- Treats addon types as extensible TEXT identifiers, preserving Unicode, case,
  quotes and backslashes; no new persistent ID or type vocabulary is invented.
  Empty, padded, overlength, nonstring or control-character types are rejected.
- Rejects foreign owner/type/subtype, duplicate types within either scope and
  incomplete/truncated pages. A template and owner row for the same type are the
  intended override pair. It validates the whole input before setting results.
- Produces keys in deterministic order, using prefixed local lookup keys so
  prototype-looking type names do not collide with local object properties.
- Calls no input addon setters, resets, create/save/update/remove/delete methods.
  The sole `.set` call is on the transient `result` logic parameter.

The `getTotal()` completeness check uses the existing `ScriptPage` contract, so a
1000-row cap cannot silently broaden or narrow the computed configuration when
the total is larger. An empty valid page produces an empty result with zero writes.
No addon is fabricated, initialized, disabled wholesale or persisted during a read.

The settings grids remain separate: `fetch_default` reads persisted addon rows;
Create/Update are normal builtin mutation APIs, and product/project/library/space
`onSaveSuccess` sends its existing resource refresh command. Existing owner rows,
IDs, settings, ownership and ordering fields remain untouched and available to
those APIs. There was no separately authorized initialization move. A resource
with no materialized owner rows now receives transient counter defaults, not new
settings rows; first-use settings materialization/editing requires a separately
authorized normal lifecycle and remains an acceptance gap.

`repair-resource-addon-read-counters.mjs` is the canonical source/generation input.
It accepts only the reviewed old script or the exact canonical replacement,
requires standalone/embedded equality, locates JSON string tokens structurally
and replaces only those tokens. It preserves unrelated bytes, whitespace and
newlines. It refuses an unreviewed script instead of overwriting another edit.

```sh
node --max-old-space-size=256 scripts/repair-resource-addon-read-counters.mjs --apply
node --max-old-space-size=256 scripts/repair-resource-addon-read-counters.mjs
```

The second command is an idempotent check; it reports zero pending code-token
changes for this candidate. No generated backend source, provider, schema,
frontend or running model is changed by this recipe.

## 当前版本验收证据

The sanitized record is
[`b01-addon-read-counters-20261202.json`](../records/b01-addon-read-counters-20261202.json).
Candidate model evidence was recorded at **2026-12-03 03:27:57.795 UTC**; the
immutable-control review was verified at **03:38:44.409 UTC**, both
**December 2, 2026 in America/New_York**. PLM HEAD was
`4265dc574c082cf3761a35e4f1b1f740ed505bf2`; scripts HEAD was
`f98aa3344e1f7d1c053e4bd728c4e6b3000492fe`. Candidate model/helper/test bytes
and pre-task model snapshots are bound by hashes, not inferred from those HEADs.

The final focused command passed **20/20**, zero failures or skips:

```sh
node --max-old-space-size=256 --experimental-test-isolation=none --test \
  scripts/tests/resource-addon-read-counters.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
git -C plm diff --check
git -C scripts diff --check
```

JavaScript fixtures execute the actual current model `code`, with every addon
mutation/persistence method denied and input snapshots compared after each read.
They cover enabled/disabled/null defaults; matching, missing and stale owner
overrides; template changes; empty configuration; duplicate and foreign rows;
unknown/Unicode/prototype-looking types; invalid values; truncation; ordering and
repeat reads. Original scripts at the immutable pre-task PLM commit
`4265dc574c082cf3761a35e4f1b1f740ed505bf2` are negative controls: all eight attempt
input mutation, create and stale-owner remove operations under the corresponding
write-denying stubs. Each original script must still match the recorded original
SHA-256. The test reader uses that exact commit/path, never the moving Git HEAD.
A regression fixture supplies repaired bytes for HEAD and original bytes only for
the immutable commit; all eight controls continue to reproduce the denied write.
This verifies the simulated repaired-HEAD condition; the repository HEAD was not
advanced because no staging or commit was authorized. The helper contains no Git
read, and the test reader is the only executable Git read in these two files.
The remaining HEAD text describes fixture data or historical observations.

The native process uses the retained, digest-verified 488-dependency local provider
input set. `PSModelServiceImpl` loads each current standalone logic; the real
`DELogicScriptNodeRuntime` runs its original JavaScript with Nashorn 15.6; the real
generated `ProductAddonAuthority` common node dispatcher follows RAWSFCODE1 to the
real END handler. The product dispatcher is used as the common delegate for the
eight model flows; this does not claim physical execution of seven other generated
dispatcher classes. Dataset/ACL/SQL execution stays outside this owned probe.

Native evidence contains 56 samples: 40 successful current cases, eight duplicate
rejections with empty results/zero writes, and eight original-code mutation denials.
All 48 current samples have zero writes and unchanged addon input data. Successful
cases return the same transient result through END. Model/probe inputs and all
sealed dependency hashes are checked before/after execution.

The JVM uses `-Xmx384m`, metaspace 128 MiB and code cache 64 MiB; Node old-space is
256 MiB. Test isolation is disabled to avoid a second Node worker. Measured peak
RSS was 267,964 KiB for Node and 302,076 KiB for JVM: conservative sum
570,040 KiB (about 557 MiB), below the authorized 768 MiB total. JVM and model
checks ran sequentially; no Maven or dependency installation ran.

Only code-token changes belong to this task. Replacing those tokens with their
old values **in memory only** reproduced all 13 pre-task SHA-256 values, including
the already-dirty `space.json`. Its unrelated delete/recent-page logic and newline
change remain intact. No staging, commit or push was performed.
The review fix changes only this test and its guide/record; the generation helper
and all 13 candidate model hashes are unchanged.

## 待决策/阻塞

This is a source candidate. Shared provider loaded-model parity, actual Products
opening, role/tenant HTTP rejection, real dataset completeness, persisted
readback, bilingual/mobile UI and first-use settings materialization were not
executed. The counter is a display calculation, not an authorization grant; READ
ACL enforcement remains with the existing action/runtime and is not proven by
these stubs.
Unchanged CRUD method contracts do not prove that an empty settings grid can
materialize or edit owner rows; that first-use workflow remains a real gap.

Diagnostic error codes currently surface malformed/ambiguous data rather than
guessing a choice. Their shared response classification/localized presentation
needs runtime acceptance after an authorized model deployment. Any initialization
move must be a separately authorized create/update lifecycle, never a read side
effect. No parent item or shared deployment is marked complete.
