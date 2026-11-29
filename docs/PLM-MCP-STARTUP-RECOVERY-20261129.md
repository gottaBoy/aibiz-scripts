# MCP Startup Recovery Review

Review date: 2026-11-29. This is an inspection and controlled persistence
rehearsal, with an optional exact read-only database backup. It does not
authorize a shared process transition or database recovery.

## 手册要求

Preserve the complete MCP capability and actual initialization behavior.
Do not disable the utility to remove its writes. Configuration preparation,
controlled persistence and actual database rehearsal are separate evidence.
Credentials, physical schema names, row IDs, tokens and raw backups remain
private.

## 本地实现观察

The model utility references the unmodified embedded
`PlmSysMcpServerUtilRuntime` in `PSSYSTEM.json`. The actual entity is
`plm/model/PSMODULES/ai/PSDATAENTITIES/ai_tool.json`. Both lifecycle hooks
resolve `AI_TOOL` on the main system when configured, otherwise the local
system. Their selection uses `TOOL_TAG = deployment ID`; the selected
row's `ID`, not its tag, becomes the update key after native DTO reload.

`AI_TOOL` uses local SQL storage on database scheme/link `DEFAULT`, has
primary key `ID`, SaaS mode zero and no tenant field or backend entity map.
The fresh Spring Binder run resolves the actual configured datasource tag,
MySQL endpoint and physical schema for both old and candidate configuration.
They match, the deployment has no main system, and neither SaaS column
override is configured. Exact identifiers and row keys are recorded only in
the private binding, metadata and backup. This is a non-tenant-partitioned
table in that resolved schema; an organization filter is not a recovery key.

Native `rawSelect(dto, true)` creates an equality condition from the
provided tag and uses limit one. It reloads the entire selected row into the
DTO. Consequently duplicate tags make selection nondeterministic; the
backup-plan validator refuses them.

`SystemRuntime.onStart()` installs utilities independently of the later
`ServiceHubBase.registerSystemRuntime()` install-data step. The candidate
string `installdata: "FALSE"` skips that later step; it does not prevent
this MCP utility's `onInstall()` or `onUninstall()` writes.

| Native path | Concrete behavior |
| --- | --- |
| Missing tag | `select -> create`; payload has tag, name, `tool_type=mcp`, base URL, `active=1`, `api_auth_type=bearer_token` and a token derived by native `KeyValueUtils.genMD5Ex(tag)`. The persistence boundary supplies the new `ID`. |
| Existing zero/null `ACTIVE` | `select -> sysUpdate`; retain the selected `ID` and complete reloaded DTO, set `ACTIVE=1`, use system mode, then reach outgoing synchronization. |
| Existing nonzero `ACTIVE` | `select` only; preserve name, URL, authentication and token. |
| Repeated install | The same installed object makes no call; a fresh utility object selects again and makes no write once active. |
| Standalone uninstall | `select` only, even when the row exists; no deactivation or removal. |
| Main-system uninstall | `select -> sysUpdate` of the selected `ID`, setting `ACTIVE=0`; no native delete. |
| Failed install | Propagates an exception and leaves `isInstalled()` false; a failure after controlled persistence retains the changed row. |
| Failed uninstall | Public framework method catches/logs the exception and leaves `isInstalled()` true; a failure after persistence may already have deactivated the row. |
| Conditional recovery | A created row uses `rawRemove([captured ID], true)`; an existing row uses `sysUpdate(original complete DTO)`. These are explicit controlled compensation calls, not native uninstall behavior. |

The private harness compiles the exact model plugin without modification
against the served provider's sealed dependencies. It invokes real public
utility install/uninstall, native raw selection and DTO reload, create
dispatch, system update and raw remove. Infrastructure, transaction,
persistence and outgoing synchronization boundaries are controlled.
No Spring application or shared system runtime is started. The model
plugin overrides both hooks without calling their parent implementations;
the harness retains that behavior. Parent MCP provider/transport setup,
endpoint operation and cleanup are not certified by this lifecycle matrix.

## 当前版本验收证据

Run:

```sh
node scripts/inspect-plm-mcp-startup-runtime.mjs \
  --output .artifacts/plm-mcp-startup-<fresh-run> \
  --read-current-database
node --test scripts/tests/plm-mcp-startup-runtime.test.mjs
```

The explicit read flag permits exact metadata and existing matching-row
reads inside read-only transactions. Every column is backed up both as a
JSON value and binary hex, with column types, primary/index keys, incoming
foreign keys and triggers. Before/after reads must match. No new business
fixture is created.

Old/default and candidate/FALSE configuration are separately rebound using
the sealed provider's real Spring/framework classes. Their archive audit
changes only `BOOT-INF/classes/application-auto.yml`; classes and model
inputs match. The two matrix labels exercise the identical native utility
hooks, rather than starting two complete application runtimes. Cases
include absent, active, inactive, null and other active values, repeat
installation, fresh-instance idempotence, standalone versus owned-main
uninstall, duplicate tags, persistence failures before/after the controlled
write, and exact created/existing-row compensation.

Completed at `2026-11-29T13:08:05.195Z`:

- Private run `.artifacts/plm-mcp-startup-20261129-r7/`:
  `PASS-READONLY-BINDING-BACKUP-AND-CONTROLLED-NATIVE-HOOKS`.
- Real native matrix: 2 configurations, 18 cases each. Exact selection
  parameters, create/update/remove payloads, user contexts and system modes
  passed. Six targeted Node tests passed, including altered payload/key,
  mode, post-write state and swallowed-uninstall-failure rejection.
- Database observation: exactly one matching row, `ACTIVE=1`, 23 complete
  columns; `TOOL_TAG` has no unique constraint; zero incoming physical
  foreign keys/triggers and zero matching `AI_AGENT_TOOL_REL.AI_TOOL_ID`
  reference rows. This baseline predicts no write from this hook's install
  or standalone uninstall; it is not an actual startup execution.
- Before/after exact rows and metadata matched for both tables. PLM/MySQL
  container identities, image/configuration hashes, start times and restart
  counts matched; served provider hash and model mount inputs matched.
- Report SHA-256:
  `ddecde3b1afb04df9ee526d124181e343bc14a209157a65f702f0b775936c536`.
  Input/output seal SHA-256:
  `302f1b3ed5517998fc4769281a7cfead24816fc5909d332218a9c127a10d3b93`.
- Inspector source SHA-256:
  `04501f1d9e579ba3e4113117f050ab06de15b58354fe5ed2ee3654c438dfeec1`;
  test source:
  `b084d7a3a4d0efc8cc64dca57bf44621bb3b82fcb34ece970cdecf1b9a051089`.
  Sources and loaded native class bytes are included in the private seal.
  Repository heads were scripts `9f2ee0b`, service-hub `f80ac183`, PLM
  `cbde114`; dirty source/model state is bound by hashes, not those heads.
- The private seal's 83 files and 24 source bindings passed readback/hash
  verification and private-mode checks. Manual-reference tests passed
  10/10; `git diff --check` and whitespace checks of the three untracked
  task files passed. No broad/container-backed suite was run.

Attempts r1-r5 remain immutable failure evidence. Their native-matrix
failures were harness issues, with r5 failing on Groovy class-property
provenance lookup; none is a passing receipt. The corrected r6 passed
before the stronger final assertions and dual binding in r7. No shared
database/schema/configuration/provider/model writes, lifecycle actions,
business fixtures, staging, commit or push occurred.

## 待决策/阻塞

Controlled persistence proves hook dispatch, payloads and state transitions;
it does not prove actual transactions, defaults, generated keys, trigger
effects, authorization, synchronization, foreign-key behavior or database
rollback. Failed controlled writes after persistence intentionally retain
their change to demonstrate why an exception alone is not a no-write receipt.

The next executable step is a separately authorized owned database clone:
validate the sealed full-row/schema backup, restore required references,
invoke the actual old/candidate initializer against real persistence, compare
all rows and metadata, and rehearse exact conditional recovery and cleanup.
No clone is created here. The read-only captures are a scoped row/metadata
recovery input, not a complete database dump or a proved clone restore.
The independently read tables are checked for interval equality; they are
not represented as one atomic cross-table database snapshot.

For this observed baseline the direct recovery scope is the single captured
`AI_TOOL.ID` and all 23 original column values, plus the captured empty
reference set and checked metadata. Do not restore a whole shared table or
schema. Any change in tag count, main-system/datasource/tenant mapping,
references, triggers or expected-after row invalidates this plan.

For a previously absent row, capture the newly created primary key and
complete expected-after row; remove only that ID after exact comparison
and reference checks. For an existing row, restore all original columns by
the captured ID only after an exact expected-after comparison. Never delete
by tag or overwrite a concurrent edit. Trigger or synchronization side effects
need their own complete recovery scope.

Clone execution must retain the full MCP utility and actual transaction,
key generation, defaults, synchronization and authorization behavior.
Exercise native install/uninstall on both sealed provider variants, then
failure and conditional recovery with real persistence; capture every
actual write and related effect. An old-provider byte rollback alone is
not row recovery and also reintroduces the old/default install-data step.

Any shared PLM transition and recovery require explicit bounded permission,
an exclusive business window, fresh byte/lifecycle checks and independent
review of the remaining startup hooks. There is no automatic reload,
restart, retry, shared SQL write or capability closure in this tool.
