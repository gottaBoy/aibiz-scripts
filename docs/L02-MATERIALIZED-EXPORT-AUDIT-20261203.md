# L02 Materialized Export Auditor

Result: **R1_FAILED_RETAINED_PIN_PARTITIONS_LIGHT_TESTED_READY_FOR_REVIEW**.
Coordinator review found a further deterministic index bound: the retained
24,305-input partial ledger exceeds the unchanged16,000-record single-index
cap before verification can publish its origin pins. The style-fix revision
remains light-tested and full-run unexecuted, pinned as runner
`99def53b64dd471144517a20604b0315f7d7bd77a9803256e8def0b7d9d62731`,
test `597f37f4effb46330b8e89589bee6e99bab9cae7c3f06efa8a7b7d4a13b93db6`,
report `edd5acec9eb411c651c382f46de06affe74fb3abaa56b7d967b05c12ec7eb9e9`
and record `6c7960f014f1bab0d67bbe3556395f4313b5614fc4a8f3c02b93513559db4e6e`.
The new scoped correction partitions compact verified pins without changing
the ledger, seal or resource limits; it does not authorize r2 execution.

The concrete verifier, fact extractor/resolver and explicit launch/finalizer
path are implemented. The authorized r1 execution failed during verification;
its original failure and successful independent cleanup remain immutable.
All35 revised small checks pass. No full module extraction, origin resolution
or native compiler ran. Authoritative graph counts below describe the retained
input contract, not a completed measured audit result. The revised source
has not run a second full verification.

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

Verified origin pins now use the single explicit
`verified-export-audit-pin-partitions-v1` checkpoint schema. In ledger order,
the writer divides compact `{file,bytes,sha256}` pins into numbered
`origin-pins-00000` indexes with at most16,000 records each and the unchanged
32-record shards. Each index has an independently pinned `pin-groups/NNNNN.json`
header binding its label, sequence, start, count, record digest and shard
index. The catalog binds every header and total unique count to the one
ledger pin. Its canonical JSONL digest must equal the ledger's SHA-256;
no input is discarded or assigned a replacement identity.

Every reader checks the complete ordered group catalog, every header/shard,
record keys and hashes, global uniqueness, conflicting file pins and the
complete ordered ledger digest before returning compact pins. Missing,
duplicate, reordered or substituted groups fail; the old single `pinsIndex`
field is refused. The production group size is16,000, unchanged per-index
bound16,000 and unchanged ledger maximum50,000. Only tiny writer fixtures
supply a smaller helper group size; there is no CLI override.

Verification checks the partitions before publishing the verified checkpoint,
which pins every group header. Phase guard setup, extraction and compact-fact
resolution consume all groups. The existing guard's read inspector now also
refuses conflicting merged manifest/partition pins. Finalization validates all
groups before its unchanged authoritative single-ledger input rehash, then
records the partition header pins/count/digest separately from cleanup and
compilation. A failure before a verified checkpoint retains a partial ledger
without inventing a complete partition set. No code/map bodies or ASTs are
stored in these indexes; one-AST extraction and fresh-image batches remain
unchanged.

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

### Retained R1 Failure And Cleanup

The execute command below ran exactly once and exited1:

```sh
node --max-old-space-size=96 scripts/audit-vue3-materialized-exports.mjs --execute \
  --input /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r5 \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-materialized-export-audit-20261203-r1
```

Only after that exit, the exact r1 `--finalize` command ran once and exited0.
Preparation was14:28:47.296Z-14:28:47.357Z, controller execution
14:28:47.480Z-14:28:52.077Z, verification14:28:47.645Z-14:28:50.849Z,
and finalization14:29:15.548Z-14:29:16.762Z on December3,2026 UTC.

The immutable executor is
`23597e21ed756f35758aea6b4aefd6f9b0149c294d2b7f8add0e87049beb0ba3`;
the pre-run test/report/record hashes are retained in the companion record.
The first failure was `STYLE_POLICY_COMPLETENESS`. The auditor incorrectly
read the pinned263-string `previous.expectedStyles` list as object records,
creating a Set containing only `undefined`. Bounded schema inspection found
all263 expected unique source paths in the264 pinned actual object records,
including the one dependency CSS root; ordered integration/style/theme
policies and eager/complete flags agreed. This is an auditor schema defect,
not a missing CSS resource. All original inputs and receipts remain unchanged.

No verified checkpoint, extraction batch, module fact or static result exists.
The partial append-only ledger contains24,305 records /6,078,741 bytes and
rehashes stably, with `verifiedSetComplete:false`. The frozen finalizer also
confirmed15,970 dependency/tool and4,990 source/cache/frozen/new-code records
stable. Original controller `FAILED`, linked wrapper
`COMPILE_FAILED_CLEANUP_VERIFIED`, and final `STATIC_AUDIT_CLEANUP_VERIFIED`
are retained separately; `compileAccepted:false`.

Sampled aggregate memory peaked355,128 KiB across168 samples; audit cgroup
peak226,762,752 bytes, controller cgroup peak62,734,336 bytes, and final
verification progress HWM247,044 KiB. No resource violation, timeout,
max/OOM/OOM-kill event or invented violating sample was recorded.
Both exact units were not-found/inactive/MainPID0 with empty ControlGroup,
both exact cgroups absent, and all five PID/starttime images absent.
Their names, identities, input fingerprints and receipt hashes are in the
record. The audit slot was released before diagnosis/documentation by
message `msg_91c005782754` to `run:run_9cfc96fd7b6a`.

### Pre-Run Light Evidence

The original executed small one-process command was:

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

After the scoped schema correction, the second-run command will require
exact source/launch-plan review and a separate slot grant. No second execution
or preflight is authorized:

```sh
node --max-old-space-size=96 scripts/audit-vue3-materialized-exports.mjs --execute \
  --input /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r5 \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-materialized-export-audit-20261203-r2
```

Only after execution exits:

```sh
node --max-old-space-size=96 scripts/audit-vue3-materialized-exports.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-materialized-export-audit-20261203-r2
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
only. R1 exercised preparation, isolation, failed verification and independent
finalization; parser extraction and resolution remain unexecuted at full scale.

XLSX/new parser memory fit,176-image throughput, compact-facts resolution
work/output budget and real full194 origins remain unmeasured. A successful
future static proof would still not establish generated SystemJS linking,
native target compatibility, full CSS, real provider shape, served bytes,
browser behavior or parent acceptance. No full copy/prepass/link, shared
service/Docker/network/browser action, staging/commit/push or parent closure
is authorized.

### Reviewed Schema Correction And New Light Evidence

The narrow correction replaces the incorrect object projection with an
explicit style-contract validator. Its production counts remain263 expected
source roots and264 actual roots. Expected entries must be unique nonempty
absolute normalized path strings; object fallback is refused. Actual styles
and theme require canonical paths and complete byte/hash/origin pins.
Every expected root must occur once, actual roots remain unique, ordered
audit/integration roots and theme must agree, and all eager/complete flags
must be exactly true. Every actual root and theme still passes through the
existing sealed `track` and `assertPin` path, which checks realpath identity
and hashes bytes. Only fixture counts can be parameterized by the helper;
the production caller supplies no override.

The bounded integration shape read confirms its264 roots and
`allRequiredStylesPresent:true`; its plan SHA-256 is
`84616e3f443eacc6673b92f8ccf221bab0874cdc64d8afbd73fad76d41b3f641`
and checkpoint SHA-256 is
`f52cb21b49d70b1705187f798e71128fc7933ac03db7d36093067fe5658a832d`.
No full input scan, `verifyRetained`, graph extraction, namespace or second
audit was run for this correction. The existing dependency CSS and all five
dynamic source roots remain selected by the unchanged pinned policies.

The exact one-process test command shown above now passes32/32:
22 focused contracts and ten manual-reference checks, zero failures/skips,
390.859022 ms, exit0. Five added contracts use the real string-list/object-pin
schema on tiny private files. They test all five dynamic-style fixture roots,
dependency and theme tracking; object fallback, empty/relative/noncanonical
paths and duplicate expected roots; duplicate/missing/substituted actual
roots; pin schema and exact flags; order/theme changes; dependency pin
substitution even when both manifests agree; missing/broken tracking; and
actual dependency CSS byte drift. Refusals remain retained as receipts.

The Node24.21.0 process used heap192 MiB and RSS/HWM167,508 KiB
(limit458,752 KiB), PID3491995/startticks99008167. Initial/final child
lists were empty, the scoped resolver/global names were restored, and its
exact `/proc` image was independently confirmed absent after exit.
All415 loaded tool files still match the existing seal; receipt-order
fingerprint remains
`811a096be8421c8639ab67a86fc036cb60eff585764c00aa0b75ac5a88ba805c`.

Fresh evidence root:
`.artifacts/l02-materialized-export-audit-light-3b4b8a2a-d22f-4ffb-ba3b-a40d4aab9264`.
Its180 files /471,640 bytes have inventory fingerprint
`e4930b1b6ba6fb66a58a4bb0520fcce9f0725851c83e8cde3656632651955cc3`
(sorted relative `{file,bytes,sha256}` rows, `file.localeCompare`).
The complete receipt pins are in the companion record, including:

| Revised Light Evidence | SHA-256 |
| --- | --- |
| Final process/tools/source pins | `246c3c241319ec8556ebfdc0f4adfefe99532cff01bd3b344f8030c5aa7d40ef` |
| Real style-schema success | `a11cdd794312e33c71a9a630f0f8f30a1b7218b8cba90e0a40d5460ff36b975c` |
| Expected-schema refusals | `4f726fcad05efde0eec4e24c5a52c3280d7652d69d0f1bdc62cc4573c1f90248` |
| Actual-root/flag refusals | `b055d4c9d6ad7e172b8bf408bd832c3998f5d7c6463489b7db1844efacac561d` |
| Ordered-policy/theme refusals | `155d8ed172cbc438f2102cd7a1718ab74d3629e0e1f8da9882b55447bc70c932` |
| Sealed dependency pin/byte refusals | `5583d4101f08e30bb2735208f18b043282e7b9f4deee8b19f3f88bbbe3d05119` |

Revised runner/test SHA-256:
`99def53b64dd471144517a20604b0315f7d7bd77a9803256e8def0b7d9d62731` /
`597f37f4effb46330b8e89589bee6e99bab9cae7c3f06efa8a7b7d4a13b93db6`.
Syntax, JSON, owned whitespace and `git diff --check` pass. All16 recorded
r1 artifact pins were rechecked unchanged after the correction. Report/record
changes occurred after r1 finalization and slot release, so they are
intentional new deliverables, not execution input drift. R2 remains a
review-only command above; no slot was reacquired and its output root was
not prepared. Static/full194, provider, generated SystemJS, native target,
XLSX/throughput, full CSS, browser and parent gates remain open.

### Partition Correction And Current Light Evidence

The exact same one-process command now passes35/35:25 focused contracts and
ten manual-reference checks, zero failures/skips,392.414102 ms, exit0.
Three added contracts validate real small multi-group indexes, descriptor
and schema refusals, and fully resealed duplicate/conflicting/substituted
later-group records. The maintained pipeline test now places a real Babel
map source in the final group: omitting it fails the actual shared guard
inspector and map verifier, while the complete groups pass extraction,
origin resolution and independent input finalization. Missing groups fail
before any module-fact output and also fail resolution/finalization.
Guard tests call the same maintained inspector without installing host
hooks or mutating global filesystem/process APIs.

The synthetic production-size check allocates only a small group plan:
24,305 pins imply16,000+8,305 records;50,000 imply three16,000-record groups
and one2,000-record group. Both writer/reader retain the16,000 per-index
bound, and50,001 total or16,001 group size is refused. No16,001-input disk
fixture, retained-ledger scan or full verification was performed.

The Node24.21.0 process used heap192 MiB and RSS/HWM177,336 KiB, below
458,752 KiB. PID3519831/startticks99075664 was independently confirmed
absent after exit; child lists were empty and resolver/global state restored.
All415 loaded tool pins still match the existing seal, with unchanged
receipt-order fingerprint
`811a096be8421c8639ab67a86fc036cb60eff585764c00aa0b75ac5a88ba805c`.

Current private light root:
`.artifacts/l02-materialized-export-audit-light-47c11a07-f70f-424c-9bc9-34c55d9ceb11`.
Its261 files /542,263 bytes have sorted relative-row inventory fingerprint
`919e3c95282b3c320d49388dd064367e8fc5e8dae724593cc49f28fe0f2ba20f`
using the same `file.localeCompare` contract. All original r1 and earlier
light receipts remain immutable. Full new receipt pins are in the record.

| Current Light Evidence | SHA-256 |
| --- | --- |
| Final process/tools/source pins | `9e7f38bbf68be0071a062ed24159fa9c6d9357fb5af78a68d289ef4f72621e67` |
| Multi-group and production bounds | `f6fa0a4638dd122a2c650a930cfb0554a612be3b00dd7a7140c04c42b48c4aea` |
| Descriptor/schema refusals | `e306b1ef2c23ab1fbca38a96cb6f9d5052b864a3bcaeb5315a8b77697f7208e8` |
| Resealed-record refusals | `02ebb95e54be460ce40f2a18aeff6528672917e6c72af54377f54af60f64fbc1` |
| Complete later-origin/guard pipeline | `55675337b14714e8ddfbd813cdad12bc4d2edc50af32641789fb6041cce9ea61` |
| Tiny static-only result | `c1ad379b9266f02e49840b4a39c950b565166278dac541dfb86ef04c680347b7` |
| Independent input-finalization result | `a29dbb71f8e6b18afe797df0ff78e29299e008d5002e5ff1ef75864fc8db85e5` |

Current runner/test SHA-256:
`467685707b997d31afb1270d44b5033bdb8ceedbd3d91a0e6d120c638e3ff64b` /
`4e9fdf53709f3c93b3bbfddfd0496f4e163971a352675b3d2fa2f4b774b9549b`.
Syntax, JSON, whitespace and diff checks pass. The retained r1 executor,
failure/cleanup/ledger, prior style-fix light evidence and all older helpers
remain frozen. The263 source/264 style,194 public-name,38 provider and all
resource/output/deadline/seal contracts are unchanged. R2 commands above
remain review-only: no output root, preflight, full scan/copy, namespace,
native slot or second execution was started. Full retained static proof,
compilation, runtime and parent acceptance remain false; largest parser
fit, full partition/output/phase throughput and downstream gates are
unmeasured.
