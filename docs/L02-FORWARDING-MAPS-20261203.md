# L02 Supplemental Forwarding Maps

Result: **TINY_SUPPLEMENTAL_FORWARDING_MAPS_VERIFIED** for the exercised
small slice. Eleven graphs /40 module proofs retain identical JavaScript
bytes, references, names, values, live updates and side-effect traces.
The former final-setter gap now has a separately labelled supplemental
compiler-provenance map. Raw compiler maps and unmapped controls remain
unchanged. Full graph/runtime/parent acceptance is not established.

## 手册要求

Bind source/tool/code/map bytes and retain failures. Supplemental provenance
must be labelled separately from compiler mappings; controlled tests do not
establish full build, browser, deployment or parent acceptance.

## 本地实现观察

The four new files use the frozen star-resolution and module-preservation
helpers. Imports only declare functions; explicit calls load the pinned
tools. No existing converter, inspector, loader, baseline or earlier receipt
is edited.

Before publishing, the stage revalidates original code/incoming maps and
resolved module identities, recomputes ResolveExport origins and selected
star names, and checks the immutable rewrite plan. An independent structural
AST comparison verifies that the transformed statement sequence consists
only of the original statements and the prescribed lexical side-effect
imports/forwarding declarations.

Actual emitted System.register declarations/setters are inspected. Only
direct named export calls or object-export properties whose values are
noncomputed dependency members qualify. Lexical binding checks tie the
member object to the actual setter parameter; actual relative dependency
references must resolve to the selected original star target. Missing,
duplicate, ambiguous or wrong-target relations refuse. Supplemental spans
cover the exported-name token and dependency-member identifier, excluding
string quotes and surrounding punctuation. No first-token text search is
used.

The original ExportAllDeclaration supplies the precise line and UTF-16
column, including distinct stars on the same line. Its incoming identity map
and actual Babel forwarding-specifier map must reach that exact original
realpath/position and complete contents hash. The stage records these
relations and labels them
`supplemental-compiler-provenance-from-original-export-star`.

Compiler mappings are decoded with the pinned source-map-js consumer.
Conflicting duplicate generated positions refuse; identical duplicates are
handled explicitly. New segments use the pinned VLQ encoder, unique
generated positions and deterministic ordering. Existing source paths,
contents, names and all valid mapping positions are preserved. A known
original source/content is added when a pure forwarding map has no sources.
Only previously unmapped proven token positions receive supplements, and an
explicit boundary restores the old state at each end. An already correct
mapping is preferred; a conflicting valid mapping is never overwritten.

Every old compiler segment and every UTF-16 generated position in the full
code, including mapping comments and line ends, is checked. Positions
outside the declared spans must remain identical. The entire preparation is
rechecked at publication, including code/map/plan/span substitutions, before
any supplemented artifact is written.

New copies use the same module-relative paths and sourceMappingURL basename.
Code is byte-identical. The unchanged controlled loader executes both
routes, and every supplemented module's inspected origin table is compared
with its ORIGINAL pre-rewrite source graph.

## 当前版本验收证据

The final executed command was:

```sh
node --max-old-space-size=192 --test --test-isolation=none --test-concurrency=1 \
  scripts/tests/probe-vue3-forwarding-maps.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

Final result18/18: eight focused contracts and ten manual-reference
contracts, zero failures/skips,1,661.335595 ms. Comparisons ran
December3,2026,13:32:11.467Z-13:32:12.905Z. The final process used the pinned
Node24.21.0 with heap192 MiB; its comparison VmHWM was242,440 KiB and
post-test VmHWM303,272 KiB /RSS301,176 KiB, under448 MiB /458,752 KiB.
PID3283790/startticks98610943 was subsequently confirmed exited. Initial
and final child lists were empty. Scoped resolver and host global names
were restored. No native esbuild, namespace, unit/cgroup or full graph ran.

The final run covers all ten prior corrected graphs /37 modules, plus a
three-module case with multiple names/targets/repeated stars on one line
after an emoji and combining character. All40 supplemented code hashes
equal the corrected hashes, all40 original binding proofs match, and all
observations match the unchanged linked baselines. Both original raw
ambiguity failures remain failures in the raw route. The prior raw
namespace-alias inspector limit also remains recorded.

The mapping stage added292 unmapped positions in60 AST token spans across12
modules. Twenty-eight module maps remain byte-identical to the compiler
maps; six pure forwarding maps gain their verified original source/content.
All384 native compiler segments and11,656 outside positions remain unchanged.
A separate saved-map sweep, independent of the supplementation algorithm,
checks all11,948 positions, all384 segments, exact source contents and180
neighbor positions. It verifies closing quotes, commas and adjacent ranges
retain their original unmapped/native states.

Four mapping controls verify a correct pre-existing map is preferred,
identical duplicate positions are handled, conflicting duplicates refuse,
and conflicting valid maps refuse. The pre-existing-map control is a
declared unit fixture; the actual pinned forwarding sites were unmapped,
not falsely described as compiler-provided mappings.

Ten before-output controls refuse code/map/plan/source substitutions,
duplicate/missing outputs, wrong target plans, computed-member forms, and
prepared-map/span changes after validation. Every refused destination
remains absent. The frozen self-star and complex-default/mutable-alias
boundaries remain unchanged.

### Closed Tiny Gap

In the original Unicode fixture, SystemJS line5,column12 (`onlyX`) still
returns `{source:null,line:null,column:null,name:null}` from the raw compiler
map. The supplemental copy resolves the same position to the original
`entry.ts` star at line2,column0, contents hash
`1e42c0dbcb4435987798f5acfc0d4f8946402da38d52cec81749372b28df095e`.
The incoming/Babel maps and actual selected dependency prove this relation.
It is a supplemental compiler-provenance mapping, not a retroactive native
compiler mapping.

| Bound Bytes | SHA-256 |
| --- | --- |
| Raw and copied JavaScript | `131840973d1b590c3e6cf586bcc185888d241f54ef1c9382c43373a8c96e33f0` |
| Unchanged raw compiler map | `fd2ac8557244ca6e3ece32f6877d8dfa13563fb2eab199041ad7b5c7fa18a849` |
| Supplemented map | `682da9d0051ca4f8d3e21108a06830ab2d1fcf3b19b8535a8af4e7ce304e2f54` |

The independent tests also check the unaffected Unicode literal's actual AST
token anchor on both maps: exact original line/column, realpath and full
contents. The same-line test checks precise UTF-16 star columns rather than
byte or code-point columns. No Unicode normalization or source rewriting is
used.

### Retained Evidence

The final private root is
`.artifacts/l02-forwarding-maps-20261203-light-c6032a7a-5f42-4897-9a57-0332e50c8094`.
It retains469 files /2,821,366 bytes; the sorted
`{file:relativeToRoot,bytes,sha256}` inventory fingerprint is
`87b4aac5bb33e6adb1ee703f773096d57e78e84b3ad63ad3884a2412c221fe52`.
Case receipts bind original input/Babel plans, raw compiler code/maps,
supplemented code/maps, actual imports/exports, execution and every module's
origin proof. All418 loaded tool files match the existing seal, manifest
fingerprint
`04651b293c35917473b8bb5770f14c5214242b9228b36df4d52752ddc1ffa647`.
No new tools or inventory scope were added.

| Final Receipt | SHA-256 |
| --- | --- |
| Input/tool pins | `7d370035785d8f25ade7957bafa61919175742eb754e557997099af81d831da8` |
| Final comparison/stage result | `c2ac7f13f61f14bcf261b3f205cd1458370c99b08535727c93a25e19d58568fb` |
| Native/duplicate/conflict controls | `19e176eca55b3bd38db26343e7fc164b6568d44bac6c20904711280863f65d6c` |
| Before-output refusals | `a160514fce698d90a40554759b9d32b7c2178f1d3aa25275315bb295ab8f2c1f` |
| Independent exhaustive map sweep/control | `01e6ba6f5c6068989d209a614cb1756b35792b58ffb884c9c99819e1272ff6cb` |
| Native local Unicode anchors | `2215047d3a9a4de895eb937c6a31d9450822e9b1ca15db3045ef43336d27d338` |
| Final one-process/restoration image | `f2700a85784b9fc386b163d080ee0f8613693fd554d13e4f1d0d5a1ea3b2ac52` |

Runner SHA-256:
`a921b77921d4de47344f5ff0645dee18d68e966597be8f9380eb837657ed8788`.
Test SHA-256:
`55e713d7bafc05034095d107baa9ea71475cbf37dfc4cb6fe6c3281da7165c59`.
Syntax, JSON, owned whitespace and `git diff --check` pass.

Earlier development roots remain immutable. The first failed structural AST
comparison incorrectly depended on object-key insertion order; canonical
key comparison fixed that harness issue. A later independent Unicode
assertion wrongly expected the character after the opening quote, although
the native map anchors at the literal token start; that17/18 failure is
retained. Earlier development commands used default Node test-file process
isolation, so they are not claimed as one-process evidence. The final
command explicitly disables isolation/concurrency, checks empty child lists,
and records exact process identity/exit. No earlier raw output, map, receipt,
loader or baseline was altered.

## 待决策/阻塞

The requested tiny supplemental stage is implemented and verified. It
supports the exercised pinned anonymous System.register named setter forms,
noncomputed dependency members, single-line literal/identifier tokens, and
non-indexed maps with empty/no sourceRoot. Escaped forwarding literals,
computed members, ambiguous sites, source/content conflicts and unproved
relations refuse; this is not a universal source-map repairer.

Self-star and unsupported forms stay refused. Full194 proof, target lowering,
XLSX/1401-image fit, full CSS and browser providers remain separate gates.
No full copy/scan,879-transform/45-batch replay, general engine or deployment
is implemented. Future controller160+compile576+launcher32/768 MiB,
mainheap256/RSS448, at most one sequential childheap128/RSS256/everyprocess512,
and570/580/590-second deadlines stay unchanged. No wider run or parent
completion is authorized.
