# L02 Tiny AST Star Resolution

Result: **TINY_SEMANTICS_MATCH_EMITTED_FORWARDING_MAP_REFUSED**.
All ten corrected graphs match the unchanged linked baseline's names, values,
errors and traces; every one of37 selected tiny modules passes independent
emitted-binding provenance comparison with the original graph. The generated
ESM forwarding declaration maps correctly, but pinned Rollup leaves its
synthetic SystemJS setter unmapped. That required final map proof remains
false. Self-stars and other unproved forms refuse explicitly. No full or
runtime acceptance follows, and all prior deliverables/attempts are unchanged.

## 手册要求

Keep actual source/tool/output provenance, Unicode, module identity, side
effects, maps and complete exports. Fixture compilation is not runtime,
browser, deployment or parent capability acceptance.

## 本地实现观察

The new adapter resolves real ESM export origins before AST rewriting. Each
star retains a side-effect import at its original lexical position; only
unambiguous non-default names not overridden explicitly are forwarded through
an actual original target. Same-origin duplicates forward once. Copied const
bindings stay distinct. Babel nodes/maps are generated, without regex text
replacement or a wrapper namespace.

Original code, incoming maps, exact resolver edges and realpath identities
are checked before rewriting. Babel AST nodes generate side-effect imports
and explicit re-exports, inheriting the original star's location. Incoming
identity maps include complete source contents. Plans pin original code/maps,
transformed code/maps, edge hashes and original binding proofs. Before
conversion the immutable plan and every transformed body/map are rechecked.
Every original star target retains its dependency, even when all names are
ambiguous or already forwarded. No wrapper, regex source replacement,
arbitrary external, provider default or value-equality deduplication is used.

The original pinned linked baseline, raw conversion, converter, SystemJS
loader and emitted-code inspector remain unchanged. Tools are loaded only on
explicit calls; ordinary import/test discovery starts no work. Baseline
resolution keeps `browser:false`, the reviewed extensions and original
CommonJS/JSON options. The converter keeps strict signatures,
`treeshake:false`, exact38 providers and actual unique owned output targets.
The adapter changes only the source stars; the baseline remains original.

Controlled execution observes entry values/names/traces, then inspects every
selected tiny module, including private dependencies and dynamic targets.
All37 corrected emitted origin tables must equal the original pre-rewrite
ResolveExport graph. Named aliases of another module's default survive:
exclusion checks the exported name `default`, not the origin's binding.
Missing/duplicate inputs or targets, source/map/edge substitutions, provider
stars and unsupported local defaults/mutable aliases refuse before conversion.

## 当前版本验收证据

The actual targeted command was:

```sh
node --max-old-space-size=192 --test \
  scripts/tests/probe-vue3-star-resolution.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

It exited0 with18/18 checks: eight focused contracts and ten manual-reference
contracts, zero skips/failures,1,241.755583 ms. Passing assertions require
the remaining map refusal and negative boundaries; they do not turn those
outcomes into acceptance. Syntax and `git diff --check` pass.

Final comparisons ran December3,2026,12:58:02.026Z-12:58:03.018Z in one
heap192 MiB process. Comparison VmHWM223,500 KiB; post-test VmHWM262,508 KiB
and RSS256,160 KiB stayed below448 MiB /458,752 KiB. These are observed
light-process metrics, not native-controller/cgroup measurements. All418
actually loaded tool files match the existing seal; no new inventory was
created. Scoped resolver and host global names were restored/unchanged.
No native esbuild, namespace, unit/cgroup, child process, server or browser ran.

| Tiny Graph | Corrected Evidence |
| --- | --- |
| Same-origin diamond | All4 module proofs; shared value3->4; one forwarded name |
| Original distinct-origin ambiguity | All3 proofs; collision omitted; original raw route still exports Y |
| Original copied-const ambiguity | All4 proofs; copied object values equal but exports correctly omitted |
| Explicit override/lexical order | All6 proofs; R wins; before,left,between,right,after |
| All names ambiguous | All3 proofs; no exports; A,B effects still run |
| Live star cycle | All3 proofs; count1->2/peer12; B,A initialization |
| Cyclic stars with no origin | All3 proofs; empty namespace; B,A effects retained |
| Default/namespace/named aliases | All3 proofs; default excluded, Alias/Also/ns/space identities retained |
| Static/dynamic sharing and extensions | All4 proofs; one shared object/module; .ts/.js remain distinct |
| Unicode/generated forwarding | All4 binding proofs; exact text; final forwarding map refusal retained |

The original two ambiguity failures are unchanged raw controls. Raw comparison
also fails the all-ambiguous and Unicode variants. The default/namespace raw
case has equal observations but an unequal recorded origin for `space`;
that is a frozen-inspector proof limit, not a claimed runtime discrepancy.
Corrected explicit forwarding uses a form that passes that same inspector.
No raw failure, baseline, inspector or provider was changed to force agreement.

Twelve before-conversion negative controls pass: provider star; self-star;
unresolved explicit re-export cycle; unproved default expression; local
default alias; mutable local alias; duplicate source identity; missing target;
original code substitution; incoming map substitution; resolver substitution;
and transformed code substitution. Self-star refusal is
`SELF_STAR_FROZEN_CONVERTER_UNSUPPORTED`: the frozen converter cannot treat
its entry identity as an external reference to itself. Removing the
dependency or changing the converter is not part of this correction.

### Maps

The original Unicode statement at line6 maps through incoming map -> Babel
rewrite -> frozen formatting/conversion to its exact original realpath and
full original contents hash
`1e42c0dbcb4435987798f5acfc0d4f8946402da38d52cec81749372b28df095e`.
The generated ESM `export {onlyX}` maps to the original `export *` at line2,
with the same exact realpath/content proof.

The final System.register setter's first `onlyX` occurs at line5,column12.
Pinned Rollup's actual emitted map returns
`{source:null,line:null,column:null,name:null}` there. The map is not repaired
or relabeled. The final record keeps `requiredProofPassed:false` and
`allRequiredMapProofsPassed:false`, even though its unaffected Unicode
statement still maps correctly. This is the concrete remaining map blocker.

| Bound Output | SHA-256 |
| --- | --- |
| Original Unicode source | `1e42c0dbcb4435987798f5acfc0d4f8946402da38d52cec81749372b28df095e` |
| Transformed ESM | `419ad232a84fb35501939234ec0948978b23016ef196f28fb91a7d170409b853` |
| Transformed ESM map | `be129c7a4e81e123ea526411f1f3125cbb4e3fb2e1588fad2f762a3519983fd1` |
| Actual SystemJS code | `131840973d1b590c3e6cf586bcc185888d241f54ef1c9382c43373a8c96e33f0` |
| Actual SystemJS map | `fd2ac8557244ca6e3ece32f6877d8dfa13563fb2eab199041ad7b5c7fa18a849` |

### Retained Evidence

The final fresh root is
`.artifacts/l02-star-resolution-20261203-light-7208285b-2c6f-4295-92d1-7fb0204509ea`.
All362 files /1,396,740 bytes remain private. The sorted
`{file:relativeToRoot,bytes,sha256}` inventory fingerprint is
`7e84b50f941ebeb0e62c5e86e7bbe1210b585532166c575035f74b7edfea081b`.
Every case receipt binds originals, incoming/transformed maps, resolver
decisions, raw/baseline/corrected output bytes/imports/exports, all module
proofs and observations. The exact runner body is retained; its test hash
is in the inputs receipt.

| Receipt | SHA-256 |
| --- | --- |
| Inputs/tool files | `d9cb44eab064a3750505f465be5536c97be489ee4cdee05f0208c1c0b76a654f` |
| Final comparisons | `f4f86c4edec1c2f7644499f3fe993aa77414fbe3717570cd750b26ec5f1cc830` |
| Exact map proofs and refusal | `aefe1f424f1782d1f20ac93311a4d1d494504c9b18963e116a25e406f3041b12` |
| Twelve negative controls | `cbddd06fc56fef4d866cb15fbd5020e7c46f16b1833ee6f8becfae8effa884f0` |
| Final light image/restoration | `106fdcd9480737bd567f498d1ebcd51544a595f6a5220f889660883ff51bf89d` |

Runner SHA-256:
`246ecad6b3a638bf6eec5877ea90edd238cff7a2921b890193f3613db98ee5a9`.
Test SHA-256:
`0db7e4a02d0def73b00c67ca36192a4edad690cfca4fad2424ae80e7ec5fb274`.

The initial syntax error occurred before fixture execution. Two subsequent
partial roots remain immutable: the self-star raw converter failure
(`0371bb7c5e6cc5337cd959707c1bd9ba0d3ec40e3a84fa137d13aab5ddc67d87`)
and final-setter map failure
(`2858d7c7b68ef0cec7e10c51a9ed450b51384c2d944066694ea1ba01d34ba18e`).
The latter had already completed all ten runtime/provenance comparisons.
The final harness records those boundaries explicitly; it does not fill in
the missing map origin. Every process needed for these tests exited, and no
unit/cgroup/native slot was acquired. Fixture/output/failure files are retained.

## 待决策/阻塞

The next decision is review of this source correction and the actual
synthetic-setter map gap. A separately reviewed exact mapping stage, or an
explicit map-scope decision, would be needed before claiming the required
final forwarding map chain. Neither is implemented or assumed here. The
self-reference converter boundary also stays an explicit refusal.

Full194 proof, target lowering, XLSX fit,1401-image elapsed/output budget,
full CSS and real browser/SystemJS loader remain separate gates. This probe
does not copy/scan r5, replay879 transforms/45 batches, or authorize a full
candidate. General installed CJS, nonliteral imports, provider stars,
complex defaults/destructured exports/mutable aliases and concurrent/async
loader semantics are outside this tiny proven slice.
Future limits remain controller160+compile576+launcher32/768 MiB, main
heap256/RSS448, one sequential childheap128/RSS256/everyprocess512 and
570/580/590-second deadlines. No parent state or deployment is accepted.
