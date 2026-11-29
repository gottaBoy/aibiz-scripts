# PLM Notification Refresh Review

Review date: 2026-11-29. This review covers the three idea-assignee HTML
templates and the previously reviewed removal of an unused frontend form
parameter. It does not close B01, B02, L02, or the complete role matrix.

## Requirements

Normal users must receive notifications with the complete Unicode title,
actor, object identifier, event, and source-declared desktop/mobile links.
Both languages and both viewport classes still require current browser
acceptance. Cleanup must preserve unrelated data, and a successful cleanup
cannot turn a failed notification run into an accepted feature.

Only existing containers and images may be used. No image pull, container
creation, PLM restart, shared-model replacement, or native system reload was
performed during this review.

## Current Implementation

The maintained `plm/model/PSSYSTEM.json` escapes all seven HTML interpolations
in each of `idea_assignee`, `idea_assignee_onchange`, and
`idea_assignee_cancel`. The exact change touches only their three `content`
properties, with 21 replacements and 147 additional bytes. The actual local
`SysMsgTemplRuntime`/FreeMarker renderer passed six Unicode and hostile-HTML
cases; the original templates fail the same DOM contract.

The current source also removes the unused `form` declaration from
`create_and_relation_customer` in
`PSSYSAPPS/plmweb/PSAPPDATAENTITIES/idea.json`. The complete JSON comparison
permits only this parameter removal. The refresh candidate deliberately
retains that approved change; restoring the historical whole tree would
revert its frontend authority while the separately served JavaScript still
contains the fix.

The two failed-run receiver messages were reconstructed byte for byte with
the original source templates and the real provider renderer, then checked
against the immutable failed receipt and original API response hashes.
Normal receiver UI login, two exact native DELETE operations, and two keyed
404 responses completed cleanup. The complete unrelated receiver collection
remained unchanged. No business objects or memberships were changed by that
recovery.

The original receipt was not edited. Its old cleanup `PASS` covered idea
cleanup; the retained messages are covered by the new supplemental receipt.
Future harness runs report `PARTIAL_RETAINED_UNVERIFIED_NOTIFICATIONS` while
unverified messages remain.

## Current Evidence

Private receipts and raw account/business data stay under `.artifacts/`.
Only receipt paths and digests are recorded here.

| Receipt | SHA-256 | Result |
| --- | --- | --- |
| `current-person-select-notify-20261129-r2/.../person-select-evidence.private.json` | `f363a4206a905fee16792d4d4ad40a71187b15a3fdef7b57b9f7019f454d973f` | Failed genuine browser run; legacy template HTML malformed |
| `person-select-notification-recovery-20261129-r2/report.private.json` | `90e3374bf598d7820431d8fff7bbd48c8e8b68753eebb29536cd9ec6d07690e6` | Exact two-message cleanup; original evidence unchanged |
| `person-select-notification-recovery-20261129-r3/report.private.json` | `335716a70e031b56b11cce521632760a8d09fd8bc53b0f1b407e1e640cf50dae` | Revised preparer replay passes; no further deletions |
| `plm-notification-refresh-20261129-r7/report.private.json` | `074ee0f490313a49440ea22dad7d764ddbd11ae2fdef4169d18b4011b61726ce` | Complete baseline and candidate prepared; DEFAULT data-installation gate blocks reload |
| `plm-notification-refresh-20261129-r7/browser/evidence.private.json` | `4366e60dad7be9895bb5be417432016b11194039b1ae58b6020224c2ba9bd0fb` | Read-only native system information verified; no business acceptance |

The final plan binds 13 executed source/test authorities and candidate
manifest SHA-256
`18d9627148d51d6b39a92653b9815487f958bb42febe7adaef1c4d562534110f`.
Its browser capture, unexpected console, page error, and failed-request
counts are all zero. Earlier r4/r5 preparations failed because browser
shutdown raced pending conditional resource readback; these failed receipts
remain unchanged. The final preparer waits for actual network idle and
drains its evidence queue before closing the browser context.

The process startup chain is independently reproducible:

1. `existing-runtime-prepare-wikisettings-20261126-r5/prepared.private.json`,
   SHA-256 `c93cff3e868399a66e130041c58bd66c7ee3d9887c3d456249961f206228d877`,
   binds 13,725 model files and checksum-list digest
   `df658ea40c8c095a51f93a990806c41149d3d49799b99713776ec51c0f283f33`.
2. `existing-runtime-apply-wikisettings-20261126-r5/report.private.json`,
   SHA-256 `2d7a5d435d8c3e8a8c35ee440d412f72d2b1cb77f91ecb336ede6da1cdbd1771`,
   binds that preparation to the same current PLM container and its
   `2026-11-26T20:37:22.035203884Z` process start.
3. `plm-wiki-reload-prepare-20261126-r3/model-manifest.private.json`,
   SHA-256 `eb93786974dc0eb0559d527ecb04a065cc11e3e14f8ba09d6ebe869d5cb9a7d0`,
   contains the complete 13,725-file inventory. Reordering its paths with the
   current container's actual `en_US.UTF-8` `sort -z` and reconstructing the
   original `sha256sum` output reproduces the startup digest exactly.
4. The current source has exactly those 13,725 files, with no added or
   missing files. There are exactly two changed files, listed below. All
   other files, including pre-existing uncommitted source, already belong to
   the proven historical startup input.

| Model | Historical SHA-256 | Candidate SHA-256 |
| --- | --- | --- |
| `PSSYSTEM.json` | `382c5cf8d967ba648f7e377891c2425a3cee64c9888185c0e9231b085a0b59ef` | `aafa201257f75c984b14afe2a4f5ab7dd679fde9c34f112113f820066199e51b` |
| `PSSYSAPPS/plmweb/PSAPPDATAENTITIES/idea.json` | `9dd8b56b0370d0410aa3104d8d47385d161f2792741f592e5544824c9fda91ed` | `69d4b07dc52f67979ab45c64e2bb8d805c61d6cae8476d4d337d79ba52d61c4a` |

`prepare-plm-notification-refresh.mjs` snapshots the complete historical
baseline, the two candidate files, all current file hashes, and the executed
source authorities. It does not modify the shared model tree.

Normal administrator UI login supplied genuine browser-issued headers to
`POST http://127.0.0.1:30251/ibizservicerunner/devops/GETSYSTEMINFO`.
The native superuser/developer gate returned HTTP 200 with deployment ID
`ibizservicerunner` and loaded date `2026-11-27 04:37:35` in the provider's
Shanghai timezone, approximately 13 seconds after the current process
started. There is no available model digest in that response. This binds
the last observed system load to the startup chain; it does not expose or
claim a complete in-memory model-byte comparison.

The running provider archive digest is
`aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965`.
The genuine Spring Boot Binder and provider `ServiceHubProperties`, using
the three served application YAML resources and actual container
environment, resolve:

| Setting | Resolved Value |
| --- | --- |
| Mode | Local, automatic configuration |
| Deployment ID | `ibizservicerunner` |
| Model path | `/app/model` |
| `updatedbschema` | `false` |
| `extension` | `false` |
| Declared `installdata` | Absent |
| Effective `installdata` | `DEFAULT` |

The binder is a local configuration probe, not reflection into the running
system. A separate local-property fixture also resolves the proposed
explicit `installdata` string to `FALSE`; it does not change the running
configuration. Its property source must use Spring's `systemEnvironment` name:
an earlier failed probe used another name and did not correctly apply the
environment's explicit deployment overrides. That failed receipt remains
separate.

## Reload Gate

The supported controller delegates `RELOADSYSTEM` to
`ServiceHubBase.reloadSystemRuntime`. This unregisters and shuts down the
old system, then registers a complete new system. It is not a three-template
refresh. A failure after unregistering may leave the system unavailable.

Schema updates are disabled by the resolved deployment configuration.
Data installation is a separate gate:

- `ServiceHubBase.registerSystemRuntime` substitutes
  `ISysUtilRuntimeBase.INSTALLDATAMODE_DEFAULT` when `installdata` is absent.
- `SystemRuntime.onInstallData` calls module, template, and utility data
  installation hooks.
- The model's `SysPSDEModelUtil` refers to `de_model_sync`, whose entries
  include ADDON data-relation synchronization and APP_VIEW_THEME search-bar
  synchronization.
- `SysPSDEModelUtilRuntimeBase.onInstallData` calls each configured
  synchronization tool. `PSDESearchBarSyncTool` contains native
  `rawCreate`/`rawUpdate` paths.

Consequently `updatedbschema=false` does not prove that a reload performs no
shared database writes. No reload was executed with this unresolved
`DEFAULT` installation path.

## Supported Next Steps

The preferred configuration is an explicit string
`ibiz.deploysystems.ibizservicerunner.installdata: "FALSE"` in the maintained
local provider configuration. That value is supported by the real
`DeploySystem.getInstallData()` and by the explicit `"FALSE"` guard in
`ServiceHubBase.registerSystemRuntime`.

The current local `ServiceHubProperties` is bound at process initialization
and caches its parsed deployments. The normal native reload accepts an
action body but its reload implementation does not merge installation
overrides from that body. No supported live API that changes only this
local deployment parameter has been verified. A Nacos edit is not an
effective substitute while local mode selects provider settings.

A concrete implementation can maintain that explicit local property,
reproduce a provider candidate containing only the reviewed configuration
change, verify the same genuine Binder output is `FALSE`, seal the previous
provider and exact model inputs, and obtain authorization for restarting
the existing PLM container once with a precise recovery plan. Updating
container environment requires recreating it and is outside the user's
container-preservation requirement; it is not the proposed route.

The alternative is a reviewed `DEFAULT` installation rehearsal. Before any
reload, resolve the actual runtime datasource/tenant scope of ADDON,
APP_VIEW_THEME, and every other installation hook. Back up metadata and
rows consistently, restore them to an explicitly owned clone, invoke the
same provider/model initialization on the clone, and compare complete
before/after records and metadata. Verify idempotence and cleanup. Do not
infer physical schema names or a no-write outcome from source existence.
If this route needs new resources or shared service changes, request the
corresponding bounded authorization and recovery plan first.

For either route, serialize all PLM business tests around the system
transition; verify the entire 13,725-file candidate inventory, provider,
configuration, and container identity before and after. Preserve the
approved frontend form authority change. A template rollback restores only
the baseline `PSSYSTEM.json` after an exact candidate comparison and
requires its own supported load/recovery action; it must not revert other
uncommitted source or assume that a failed unload can be automatically
retried safely.

After a permitted transition, run the Chinese desktop flow first with the
strict three-asset manifest and read-only physical side-effect snapshots,
then the other three language/viewport cells. Resolve the observed missing
actor code-list text as well as HTML escaping. Genuine delivery, fresh
receiver readback, refusals, cleanup, and current byte bindings remain
required before any capability is closed.

## Validation

Run the focused contracts:

```sh
node --test scripts/tests/recover-person-select-notifications.test.mjs \
  scripts/tests/prepare-plm-notification-refresh.test.mjs
node --test plm-e2e/config-tests/current-person-select.test.mjs
```

The recovery and refresh contracts passed 9/9 tests; the template-transform
contracts passed 4/4; the person-selector contracts passed 15/15.

The preparation command creates only a new private snapshot directory:

```sh
node scripts/prepare-plm-notification-refresh.mjs \
  .artifacts/plm-notification-refresh-<new-run-id>
```

Full four-cell notification acceptance was not rerun while the old template
remains loaded. No stopped or failed process is described as a passing run.
