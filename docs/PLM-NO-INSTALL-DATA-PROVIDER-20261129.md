# PLM No-Install-Data Provider Candidate

Review date: 2026-11-29. Preparation is private and reversible; a process
transition and notification acceptance remain gated.

## 手册要求

Notification behavior still requires genuine delivery, Unicode and hostile
HTML preservation, both languages and viewport classes, role refusals,
persistent receiver readback and complete cleanup. No capability or all-task
status is closed by configuration preparation.

## 本地实现观察

The actual deployment is `ibizservicerunner`, in local automatic mode with
`/app/model`. An absent installation mode becomes `DEFAULT` independently
of `updatedbschema=false`. The provider candidate adds exactly this local
string to the served `BOOT-INF/classes/application-auto.yml`:

```yaml
ibiz:
  deploysystems:
    ibizservicerunner:
      installdata: "FALSE"
```

The builder reads the proven provider, never the dirty maintained YAML.
It uses structured YAML nodes and the existing deterministic archive helper,
with its overlay allowlist narrowed to that one YAML resource. No application
Java/Groovy class is compiled or replaced. All other entry payloads, including
nested JARs, must retain their exact hashes; ZIP compression output itself
is rebuilt. A repeated build must produce the same complete provider hash.

`ServiceHubProperties` binds and caches local settings at process startup.
The genuine Binder probe reads all three YAML files extracted from each
actual archive, with the current container environment at its real precedence.
Unscoped, wrong-deployment and environment-shadowed controls must fail to
disable installation. A later property source cannot change the already
parsed object; a fresh binding is demonstrated without starting Spring.

Startup is a separate issue. The actual application bytecode calls
`SpringApplication.run`; its component scan includes the ServiceHub and
Liquibase packages. The served ServiceHub is an `ApplicationRunner` whose
`run` calls `install`. The system initialization path calls
`onInit/onBeforeStart/onStart/onAfterStart` before the later `installData`
guard. Its start path installs database schemes, system references, modules,
templates, search/BI and utilities and can start asynchronous work. The
`"FALSE"` guard skips `installData`, including the identified model sync
route, but does not establish that those other hooks cannot write.
Private `javap` evidence binds the review to actual provider dependencies;
no system runtime or application context is initialized by the probe.

There is a concrete additional gate in the exact model:
`SysMcpServerUtil` references `PlmSysMcpServerUtilRuntime`, whose embedded
`onInstall` invokes `prepareAITools`. Its `onPrepareAITools` can call
`AI_TOOL.create` or `sysUpdate`, and its `onUninstall` has another update
path. The runtime's utility `install` invokes `onInstall` independently of
the later installation-data mode. Actual writes, physical datasource and
tenant scope have not been exercised or resolved. No shared database was
queried or changed to make this finding.

## 当前版本验收证据

The builder binds the exact r7 refresh report
`074ee0f490313a49440ea22dad7d764ddbd11ae2fdef4169d18b4011b61726ce`,
its complete 13,725-file candidate manifest, and the three historical
startup inputs. It reproduces the historical checksum list with the current
container collation. It then snapshots all current model files, retaining
the three escaped notification contents and approved unused form removal.

Preparation command:

```sh
node scripts/prepare-plm-no-install-data-provider.mjs \
  --output .artifacts/plm-no-install-data-provider-<fresh-run>
node --test scripts/tests/prepare-plm-no-install-data-provider.test.mjs
```

All bytes, configurations, environment, command logs, source snapshots,
dependencies, full JDK/YAML toolchain inputs, old provider and complete
model recovery snapshots remain in the fresh private output. The private
candidate manifest hashes every preceding private file; the final report
binds that manifest. Neither file claims runtime acceptance.

The final private run is
`.artifacts/plm-no-install-data-provider-20261129-r2/`.

| Artifact | SHA-256 |
| --- | --- |
| `plm-provider.candidate.private.jar` | `93cd84b98cd89483f3c00e49e73924f47d000a27e1b04bcb365f62a278228ca3` |
| `candidate-manifest.private.json` | `843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d` |
| `report.private.json` | `31b0e495ecd283c4ee745414f944d90f99618cd6d4eec812823a10ba8b140931` |
| `recovery/plm-provider.old.private.jar` | `aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965` |
| `recovery/current-model-manifest.private.json` | `18d9627148d51d6b39a92653b9815487f958bb42febe7adaef1c4d562534110f` |

The final configuration adds two lines and retains every pre-existing byte,
including trailing blank lines. Exactly one of 578 archive entry payloads
changes; the other 577, including all application classes and nested JARs,
remain byte-identical. A second full build has the same provider digest.
All six real Binder controls pass, including the cached-object/fresh-binding
comparison. The served provider, container lifecycle, configuration
fingerprint, mounts and complete source model remain unchanged.

The focused tests pass 12/12: eight new configuration, real Binder, actual
archive, malformed/signed archive and startup-hook tests plus four existing
refresh contracts. The lightweight manual-reference suite passes 10/10.
Whitespace checks cover the existing scripts diff and all three new files.
No full test suite, browser business acceptance, database rehearsal or
process transition was run. The r1 preparation is retained as a superseded
private receipt; only r2 is the final candidate.

## 待决策/阻塞

No shared provider, configuration or model write, reload, restart, image
pull or container creation is authorized or performed. The consumed UAA
restart grants no PLM transition permission. Before a process transition:

1. Independently review remaining startup hooks against the actual model,
   physical datasource and tenant scope. Establish consistent before/after
   snapshots and, where needed, rehearse on an owned restored clone under
   separate resource authorization.
2. Obtain explicit bounded permission for replacing only the existing
   provider and restarting the existing PLM process. Define separately
   authorized recovery actions, failure stop points and an exclusive PLM
   business window. This preparer is not an executor.
3. Revalidate container/image, process lifecycle, provider, all configuration
   and mount inputs, tool/source seal and every model file immediately before
   and after any permitted transition. Abort on drift.
4. Verify actual served bytes and effective process settings after transition,
   then run genuine Chinese desktop notification acceptance followed by the
   other three language/viewport cells. Resolve missing actor code-list text
   and capture read-only side-effect comparisons, refusals and cleanup.

The concrete recovery bundle contains the old provider and all 13,725
pretransition model files. Provider recovery must first match current bytes
to the exact candidate. The optional template rollback changes only
`PSSYSTEM.json` and has its own complete manifest retaining the approved form
removal; the historical whole tree must never be restored over current
authority. The old provider reintroduces `DEFAULT`, so restarting it requires
its own installation/startup gate and authorization. Preserve a failed
state and logs without automatic retries. Provider/model restoration cannot
undo database, notification, external-service or filesystem side effects.
