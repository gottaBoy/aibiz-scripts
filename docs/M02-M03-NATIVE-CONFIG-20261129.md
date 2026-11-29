# M02/M03 Native Configuration Diagnosis

Checkpoint: 2026-11-29, America/New_York.
Result: `BLOCKED_LEGITIMATE_CENTER_INITIALIZATION`; no executable runtime
candidate was produced and neither parent capability is accepted.

## 手册要求

Modeling IDE is outside the PLM manual's 125-page catalog. The independent
checkpoint requires normal developer identities, native CRUD, associations,
persisted readback, foreign-center/root rejection, editor save/restore and
owned cleanup. Source declarations, configuration counts, a UAA superuser
label and an HTTP acknowledgement do not establish those capabilities.

## 本地实现观察

The new [preparation tool](../prepare-m02-m03-native-config-diagnosis.mjs)
combines existing five-dataset and configuration-policy readers, checks exact
receipt hashes, derives native action paths from ModelAPI, records every
declared associated field, and produces private diagnosis data. It supplies
no configuration rows, resource IDs, credentials, initialization request or
native write executor. Output is exclusive, private and restricted to a fresh
`.artifacts/m02-m03-native-config-*` directory.

`PSPF`, `PSPFStyle`, `PSAppType` are configuration instances, read from the
`DEFAULT` metadata datasource through their actual model queries and the
non-parent ModelDesign `/pspfs/fetchdefault`, `/pspfstyles/fetchdefault`,
`/psapptypes/fetchdefault` routes. Required physical fields are model-derived;
PSPF includes publishing-object fields, and PSPFStyle's parent is `PSPFID`.
An application needs a real valid platform, its matching application type,
and a style referencing that platform and either its center or shared null.
The existing chooser checks that selection; it does not prove server rejection
of a deliberately changed association.

All three service declarations have `enableDataImport=true`, but no named
entity/app data importer is declared. Generic import infrastructure exists:
the maintained `DEServiceAPIRuntime.onImportData` resolves the import runtime,
then checks its create permission, defaulting to `CREATE`, before importing.
The cloud asynchronous import path also checks record `CREATE` before
submission. Default `PSConfigDEAccessManager` permits only record `READ`,
including for administrators. Its search-context overload cannot grant record
writes. A metadata import switch is therefore not a verified configuration
maintenance channel. Official publisher/version/license-bound configuration
archives and a reviewed authenticated maintenance importer remain unestablished.

Central's source-backed initialization boundaries are:

| Entity / Entry | Model Publication And Authorization |
| --- | --- |
| PSDevCenter | Get/Update/FetchDefault only; client metadata's Create has no matching backend action. Maintained manager rejects center Create/Delete and scopes other access to the real developer center. |
| PSDevUser | `POST /api/ibizmodeling__central/psdevusers` and `/psdevusers/createex` are CREATE actions requiring existing center UPDATE permission; CreateEx is not first-administrator registration. |
| PSDevSln | `POST /api/ibizmodeling__central/psdevslns` requires an actual current center administrator. |
| PSDevSlnSys | `POST /api/ibizmodeling__central/psdevslnsys` requires UPDATE on the referenced developer solution. |

The old Modeling entrypoint uses an asserted task RPC operation identity and
SQL/configuration writes. It was inspected as source only. It is not a verified
ordinary-authenticated bootstrap and was not executed. No global-superuser
bypass, new developer/admin assignment or synthetic nonempty center was added.

All five native collections have Create/Get/Update/Remove, under
`/api/ibizmodeling__modeldesign/psdevslnsys/$ROOT_ID/`:

| Entity | Collection | Own Dataset | JSON Export/Import Pair |
| --- | --- | --- | --- |
| PSSysDBScheme | `pssysdbschemes` | `fetchcursys` | Published |
| PSSysApp | `pssysapps` | `fetchcursys` | Published |
| PSSysSFPub | `pssyssfpubs` | `fetchcursys2` | **Absent** |
| PSSysServiceAPI | `pssysserviceapis` | `fetchcursys` | Published |
| PSSubSysServiceAPI | `pssubsysserviceapis` | `fetchcursys` | Published |

Native Create is POST to the collection; Get/Update/Remove are GET/PUT/DELETE
on the issued record key. For the four published JSON pairs, export is
`POST /$RECEIPTED_KEY/exportmodelv2` with READ; import is
`POST /importmodelv2` with CREATE, with the actual record key in the DTO.
Ordinary form PUT and JSON import have different permission contracts.
No substitute JSON endpoint was invented for PSSysSFPub.

The JSON editor source performs export/compare preflight, import, then semantic
export/readback. That preflight is not an atomic server compare-and-swap.
Its `committed` flag is set after a successful response, so a thrown import
request cannot prove that no server write occurred. The independent evidence
contract consequently requires a pre-dispatch journal and a post-dispatch
snapshot; missing dispatch evidence or an uncertain snapshot retains the
fixture without automatic retry.

Restoring original business values uses the same permitted native UI and a
third-session readback. Native version/audit/log effects must be reviewed,
not reset with SQL. Invalid JSON, conflict, denied writes, acknowledgement
without readback, readonly/disposed views and delayed completion remain
separate error cases. Browser acceptance is decided after closure and evidence
draining; restored text alone cannot erase captured browser failures.

`PSModelDEAccessManager` binds the requested root to the developer grant and
rewrites logical `PSSYSTEMID`. Rewriting is not an HTTP rejection receipt, nor
proof that every associated ID is validated. The diagnosis enumerates all
five entities' source associations and requires own/foreign-root, readonly,
expired, nonmember, changed associated ID and import model/scope negatives.
None was executed in this task.

## 当前版本验收证据

Final private diagnosis:
`.artifacts/m02-m03-native-config-20261129-r4/diagnosis.private.json`,
SHA-256 `12ca3e244e7616f3c0a37d098362b352589cde537a0831aaace96fbd6699454a`.
The [sanitized record](../records/m02-m03-native-config-20261129.json)
contains source/receipt, model, image and sealed dependency hashes.

The run binds 114 selected source/model/test/receipt files, rereads their
bytes, and binds the 325,037,966-byte provider. Actual container reads matched
76 selected mounted model/provider file digests. Inspect/read/inspect retained
the same image, configuration, mounts, network identity, start time and restart
count. Nested modeling-core/runtime/cloud-core JARs were read and hashed only;
no class execution or maintained-source equivalence is claimed.
This is neither an atomic complete model-folder snapshot nor proof of the
complete loaded JVM model/plugin registry.

The tool reread six pinned prior receipts without rewriting or replaying them.
The November 28 configuration receipt reports shared counts 3/10/6 and no
accessible current root. The November 29 exact native employee tenant/login
physical receipt reports zero matching center/developer/admin rows twice.
Those namespace-limited observations are not a census of all legitimate
administrators. No configuration counts or identity lookups were newly queried
by this task.

Both November 15 A/Chinese-desktop and B/English-desktop M03 receipts retain
`FAILED`, despite native name Save, fresh-session readback and business-name
restoration. The current tool does not promote those historical runs to current
acceptance or claim eight editor combinations.

Verification on the final source:

```sh
node --test scripts/tests/prepare-m02-m03-native-config-diagnosis.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
node --check scripts/prepare-m02-m03-native-config-diagnosis.mjs
node scripts/prepare-m02-m03-native-config-diagnosis.mjs \
  --output .artifacts/m02-m03-native-config-20261129-r4 --observe-runtime
```

The first command passed 20/20 with zero skips; unit observations are controlled
contract tests, not real HTTP authorization/save acceptance. Syntax and scoped
whitespace checks passed. The shown output directory already exists; reruns
must use a new suffix. Without `--observe-runtime`, preparation makes no Docker
calls; with it, the only Docker operations are inspect and `exec sha256sum`.
No full scripts suite, browser, new environment, HTTP, SQL, config/cache write,
reload, Docker lifecycle operation, stage, commit or push was performed.

## 待决策/阻塞

1. Establish a legitimate center administrator or supported authenticated
   initialization channel in the native tenant/login namespace. Existing
   source policies must remain in force; this task provides no bypass.
2. With that identity, fetch and bind a coherent same-session configuration
   triple. Existing shared configuration is not universally empty. Rebuilding
   private empty metadata separately needs official archive provenance,
   maintenance policy, before/after baselines and recoverable import inputs.
3. Establish actual loaded model/plugin behavior and a database/initializer
   recovery basis before any reviewed reload. The existing disk backup alone
   does not restore the prior loaded JVM or database.
4. Execute five-entity CRUD, associated-ID negatives with no persistence
   effects, all required editor/role/language/viewport combinations,
   fresh-session save/restore and owned cleanup on an authorized environment.
   Resolve PSSysSFPub JSON publication as an explicit product decision if that
   editor is required; ordinary CRUD publication cannot stand in for it.
