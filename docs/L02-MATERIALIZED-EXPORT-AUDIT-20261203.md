# L02 Materialized Export Auditor

Result: **IMPLEMENTED_LIGHT_TESTED_READY_FOR_COORDINATOR_REVIEW**.
The concrete verifier, fact extractor/resolver and explicit launch/finalizer
path are implemented. All27 small checks pass. This revision has not scanned,
copied or audited the full r5 graph, launched a namespace/unit/cgroup, or run
a native compiler. Authoritative graph counts below describe the retained
input contract, not a new measured audit result.

## 手册要求

Bind actual original/cache/materialized/tool bytes and complete public
bindings. Static facts are not compilation, served-byte, provider or parent
acceptance.

## 本地实现观察

The auditor owns four new files. All earlier code/reports/records, including
the supplemental-map deliveries, stay frozen. Import only declares functions;
preparation and isolation require explicit CLI options. There is no implicit
preflight or candidate linker route.

### Input Binding

The future authoritative input is the exact r5 directory. Fixed pins are:

| Input | SHA-256 |
| --- | --- |
| Executed builder | `ad9448352f11ca158054596eda22ded5bc6262a07d13aaa10ec4748b80b0e706` |
| r5 build inputs | `14a225d03b118db91a78459a06ff45ee95bad97b9763165b92a5f099b06caa4e` |
| Complete audit plan | `cd38ec4ab5109d1fa862e0ababa0108cda0687fef9a3e09843f40bd511ca7567` |
| Complete audit checkpoint | `a28f9dab37592df1ceb2c987e856c240bd7223f30cb0088aa170feaa27c141b2` |

The verifier reuses the frozen r11/r3 basis/cache validator, including exact
commit, plan, executed builder, prepass receipt,879-record index/key/code/map
checks and cache-pair fingerprint. It compares the r5 dependency seal, tools,
Node/guard and provider choices to that basis. It does not enumerate package
directories or expand the15,970-file seal.

It follows only authenticated plans/receipts/shards: all56 checkpoint
bindings, actual integration and mapping indexes, original resolution
records, seven bridge summaries/details,45 materialization receipts and
complete1,401-module/19-metadata indexes. Both retained32-record readers and
new eight-record readers enforce hashes, keys, contiguous indexes,
completeness and identity. Expected source public names must be194 unique
names under the exact38-provider policy.

Before accepting jobs, every original/cached code/map/materialized/metadata
pin is streamed and checked. Each plan envelope must bind its actual
materialized result. Destinations are unique. Original package/pnpm identity
is preserved through the recorded mapping, without re-resolving from a new
location. CJS source aliases are allowed only for exact reviewed redirects
to real prepass facades; no additional aliasing or invented module is allowed.
Cached records must match their original r3 pairs. All263 source roots plus
dependency CSS, literal-dynamic style targets and theme retain their exact
ordered264-root manifest. Empty extracted-style modules must actually be
empty. No CSS is rebuilt.

An append-only bounded input ledger records each verified external input and
hash as verification progresses. Its final pin, record count and origin-pin
index bind subsequent phases; an interrupted verification retains its partial
ledger. Finalization rehashes the ledger independently of the original
controller's input checks. Only the old seal and explicit reviewed new
code/report/test/record inputs may enter the new manifest.

### Facts and Phases

Preparation copies only the executor and pinned r11 JSON, creates the empty
sandbox working directory, and writes the launch manifest. It does not copy
candidate modules or repeat879 transforms/45 batches/seven prepasses.
The future phase sequence is:

1. Verify the retained basis, explicit referenced records and every required
   input, then write immutable eight-module job shards/target mapping/origin
   indexes and a verified checkpoint.
2. Replace the main image for each eight-module extraction batch. For each
   module, parse already transformed BEFORE-materialization JS, return compact
   facts, then parse actual AFTER-materialization JS. No AST/scope/map consumer
   escapes the extraction function. Publish an immutable per-module fact
   receipt immediately, so a later XLSX OOM retains earlier facts even within
   the batch. Write the batch's hashed shard/checkpoint and replace the image.
3. Resolve exports from compact facts only, compare every pre/post origin table
   and the actual original barrel's complete expected names/origins, rehash
   verified inputs and emit the static result.

At eight records per image the required1,401 modules imply176 extraction
images plus verification and resolution. This is an explicit resource
arrangement, not measured proof that the full audit meets570 seconds or fits
memory. The896,114-byte XLSX input is subject to the same2 MiB code bound and
fresh-image parser path; it is not skipped.

Normalized AST hashes permit only the exact recorded internal/provider
specifier changes. They detect other code changes. Structured facts distinguish
ordinary/destructured outer declarations from function parameters/nested
locals; true imports/re-exports from copied const values; default expression/
anonymous-declaration snapshots from live default aliases/named function or
class declarations; namespaces, stars, same-origin diamonds, cycles and
distinct-origin ambiguity. Complete local aliases include mutable aliases.
No equality of runtime values is used.

Exact provider imports/re-exports may resolve to explicit
`provider-unverified` symbolic origins. Their existence/shape remains a
provider runtime gate. Provider-star name sets are unknown and refuse the
required proof. Legitimate ambiguous star names are recorded as omitted; a
required expected name that is ambiguous, an ambiguous explicit re-export,
or a pre/post ambiguity change fails. JSON is an explicit
`JSON_PLUGIN_SEMANTICS_UNMEASURED` finding; no guessed JSON namespace is emitted.
Parse failures, nonliteral imports, residual unshadowed CJS, top-level await,
unsupported attributes/forms and unresolved origins are compact findings.
Independent modules continue extracting where safe, but any required
unsupported proof keeps final static acceptance false.

Every source-map source realpath and contents hash is bound to verified
inputs. Actual mapping segments are range-checked, and export locations
record exact mapped or explicitly unmapped provenance. Generated bridge
maps with empty sources stay labelled generated-only; the audit does not
invent mappings or claim every generated token has an original origin.
Pre-map sources must survive the materialized chain.

The final result is STATIC_EXPORT_AUDIT_ONLY with compileAccepted=false.
Every module's pre/post origins and the complete original barrel expected
names/origins are compared, without counts-only acceptance.
`staticProofComplete` is separate from `successfulCompilation:false`,
provider/browser acceptance and adoption. Fatal/partial results cannot
establish a successful proof.

## 当前版本验收证据

The executed small one-process command was:

```sh
node --max-old-space-size=192 --test --test-isolation=none --test-concurrency=1 \
  scripts/tests/audit-vue3-materialized-exports.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

Final result27/27:17 focused contracts and ten manual-reference checks, zero
failures/skips,372.494942 ms. The pinned Node24.21.0 test process used
heap192 MiB and VmHWM/RSS165,308 KiB, below448 MiB. PID3439593 /
startticks98885600 was subsequently confirmed exited; initial/final child
lists were empty and resolver/global state remained unchanged.

Tests use real pinned Babel maps and the frozen materialization rewrite,
not fabricated post facts. Real Rollup independently verifies a tiny public
namespace. A concrete actual sealed dayjs locale prepass supplies four real
ESM facade/helper modules, plus a wrapper whose original CJS target redirects
to the exact facade; its pre/post default origin remains one identity.
No runtime provider namespace or fallback was invented or evaluated.

Other coverage includes default snapshots/live aliases, named default
function/class declarations, destructured outer names, copied const
ambiguity, cyclic and diamond origins, symbolic provider imports, explicit
provider-star/nonliteral/JSON refusals, empty styles, equal-count wrong public
names, origin substitution, strict own/retained shard/checkpoint/manifest
hashes, unsealed parser/code/map/source/target substitutions, compact
AST-free facts, the maintained batch-to-final-result pipeline and mocked
independent cleanup/live-PID refusal. No host unit control occurs in tests.

The tiny staged result is literally `STATIC_EXPORT_AUDIT_ONLY` with
`staticProofComplete:true`, `compileAccepted:false`,
`successfulCompilation:false`, `providerAcceptance:false` and adoption false.
A provider-star fixture deliberately remains unsupported and false; passing
tests require that refusal rather than treating it as a successful audit.

The final private light root is
`.artifacts/l02-materialized-export-audit-light-5da61dfc-b56d-455c-a3d0-697a8d165b8b`.
It retains135 files /457,995 bytes, inventory fingerprint
`5ee4672ccb0e2ca6699684ed11678ae13f6e64e539b7fea97b17f5e5bb95dfb3`
using sorted `{file:relativeToRoot,bytes,sha256}` rows. All415 actually loaded
tool files match the existing seal; their receipt-order manifest fingerprint
is `811a096be8421c8639ab67a86fc036cb60eff585764c00aa0b75ac5a88ba805c`.
No full seal scan was performed by the tests.

| Light Evidence | SHA-256 |
| --- | --- |
| Final process/tool/source pins | `93a08fc9b6f1f9519dc05a564250ec6d55caa28521d0f432c53e5f87bf3f2897` |
| Outer/default/destructured binding facts | `74ec15ac01e31f961ebd0ddfae4b24cf694ddbe8edc114e15325f535f99861d7` |
| Cycles/diamond/copied binding facts | `7bd4852563cabd6c1d7e7814c0f3a2b7b3f2c1ee5b574ab5d200fedbbe716cc5` |
| Default snapshot/live/named facts | `5cdc724310e69d284ca516cc75ae109ae22c4935803d27216720e2e9707cb348` |
| Symbolic provider facts | `7499cfc03fdca499b7fdfc38ab0123f9b5aa03d9307d6310efa0c2c41715c2be` |
| Provider-star refusal | `d3732bf428a9ba8cd707d22a84b56cf580ef6cc1f845f757e96e9406b79d4ec5` |
| Actual dayjs facade proof | `0e51b4735516d7816ba943d89eea4df3c695df55e015ac280f73b6c740981523` |
| Maintained static-phase result | `219abcb2a1aabd572f19778a1d3b2dcb7916ccf719e7a51548ff314b5bb8148f` |
| Static compile-receipt protocol | `2c45a8aa3c55a8a5ebd14b795eae3e7ac58c0a5969f7062ed9bf35116d6d1071` |
| Mocked cleanup-wrapper result | `0c2e47e0c784cc45a52822cc3eb664057538b398db4bf11f7d5a69f88ba7dde3` |

Runner/test SHA-256:
`23597e21ed756f35758aea6b4aefd6f9b0149c294d2b7f8add0e87049beb0ba3` /
`74213e7d7a99aaad08b5d253c2c5f805ccadd3e051fc97cbe2e7f9b5dd3b07bd`.
Syntax, JSON, owned whitespace and `git diff --check` pass. The initial small
run's20 passes/three failures remain retained: legitimate omitted star
ambiguity was initially misclassified as a required-name failure, a malformed
index expected the wrong rejection code, and a mock launcher manifest omitted
the guard. Corrections preserve real origin comparison, refusal semantics
and hard limits; no original bytes were changed to agree.

## 待决策/阻塞

### Reviewable Launch

The implementation below is ready for byte review; no execution/preflight
grant is assumed. Only after exact source/launch-plan review and a separate
slot grant:

```sh
node --max-old-space-size=96 scripts/audit-vue3-materialized-exports.mjs --execute \
  --input /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r5 \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-materialized-export-audit-20261203-r1
```

Only after execution exits:

```sh
node --max-old-space-size=96 scripts/audit-vue3-materialized-exports.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-materialized-export-audit-20261203-r1
```

The launcher execve-replaces its preparation image with the exact owned
systemd-run controller waiter. The unchanged frozen controller creates the
readonly-host bubblewrap/socket-guard namespace, private mount/PID/network
state, loopback only/no external route and hard swap0 cgroups. The empty
working directory satisfies its original path contract without a source copy.
The audited program implements the exact `--inner`/`--phase`/compile-result
protocol and invokes fresh-image extraction sequentially.

Controller160+audit576+launcher32=768 MiB; mainheap256/RSS448, at most one
childheap128/RSS256/everyprocess512; phase570/compile580/controller590 seconds
remain unchanged. The auditor needs no child and explicitly denies process/
worker APIs inside the audit phases. Regular owned outputs are bounded48 MiB,
the verification ledger16 MiB, progress streams4 MiB, each fact512 KiB,
code2 MiB, map8 MiB and fixed shards2 MiB. Unknown inputs are refused by
structured pinned verification and tool read guards, not accepted by package
prefix or an expanded seal.

The frozen exact PID/starttime/executable/RSS monitor is unchanged. The new
controller optionally records an observed violating process image without
changing the old monitor; if it misses a race, it records no invented value.
Original resource/monitor/cleanup failures remain retained, with resource
priority over derivative missing receipts. The existing linked cleanup
wrapper/finalizer independently observes both exact units, groups and all
recorded main/wrapper/controller/launcher images after waiter exit. Only then
does the new finalizer rehash its complete or retained partial ledger and
write a separate `audit-final.private.json`; historical cleanup failure never
becomes successful compilation. Test lifecycle checks use mock dependencies
only. This kernel execution path remains unexecuted for the new program.

XLSX/new parser memory fit,176-image throughput, compact-facts resolution
work/output budget and real full194 origins remain unmeasured. A successful
future static proof would still not establish generated SystemJS linking,
native target compatibility, full CSS, real provider shape, served bytes,
browser behavior or parent acceptance. No full copy/prepass/link, shared
service/Docker/network/browser action, staging/commit/push or parent closure
is authorized.
