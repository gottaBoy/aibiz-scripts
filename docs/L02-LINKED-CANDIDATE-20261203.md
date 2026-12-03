# L02 Linked Candidate Builder

Result: **R5_AUDIT_COMPLETE_NATIVE_CHILD_RSS_STOP_CLEANUP_VERIFIED**.
R5 completed the full graph audit,194 expected public names, seven real CJS
prepasses and all45 materialization batches under the unchanged main limit.
The direct native ESM linker then exceeded its256 MiB child RSS/VmHWM bound.
The original controller's monitor error and `CLEANUP_FAILED` remain retained;
the independent wrapper/finalizer verified exact cleanup and input stability.
Native output is empty; no SystemJS conversion or Sass ran. The proposed
module-preserving variant below is design only, awaiting review before
implementation or execution. No candidate or parent state is accepted.

## 手册要求

Preserve authoritative source/generated/runtime provenance, public names,
authorization and bilingual/Unicode behavior. A compilation, controlled
fixture or old receipt cannot establish served-byte or business acceptance.
Private inputs/outputs remain under an exclusive `.artifacts` directory;
this task does not authorize shared writes, installation, staging or release.

## 本地实现观察

The new maintained executor is
`scripts/build-vue3-components-linked-candidate.mjs`. Importing it performs
only frozen-helper hash verification and module declarations; it does not
prepare a candidate, launch a namespace or invoke a compiler. Its CLI requires
explicit `--execute`; there is no implicit preparation/preflight mode.
Its separate test uses tiny private fixtures and already pinned real
Rollup/node-resolve/CommonJS/Babel/Sass implementations in the test process.
No production source, lock, node_modules, dist, model, service or old tool
is edited.

### Immutable Reuse

| Input | Required SHA-256 |
| --- | --- |
| fc676e03 original entry | `66e93918c8a806a46b6044456cc8d73ee0c34dde1a571f551a54abbbb850cfb7` |
| r11 plan | `b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc` |
| r3 full input manifest | `0eaabb72b211e5c77f794f7635df2211c56b4efefa8a5520e4cc80e9b2e25bb1` |
| r3 executed builder | `d94093d3dee7a96c7c13e580ad569b5c14365615d110539e76ec54b08f2295ba` |
| Completed879 prepass receipt | `f594f4d8fc5275434ad1b48295636f11db1d0bd12c46f13017644a8b524f21d8` |
| Cache index | `f2dbd319b15d964340d5f6baa1af404795bc79fc38ea7739858ec47e4665195f` |
| Compact source/key/code/map pairs | `bb4cd5e7bf47bc023ab6a6c22680b70fbe3199357668fb253027fc8beaf5d6e0` |

The only accepted component revision is
`fc676e034f83bf680aae79f5d7eed8bbcb6ee41f`. Launch preparation verifies the
plan, manifest, historical executed-builder, successful prepass and complete
879-row index. Every original source hash, existing cache key, code hash and
map hash must agree. The879 transforms are reused, never replayed. All1165
original source/config/style/theme inputs are retained as read-only private
copies; maps continue to reference the exact pinned original files.

The existing15970-file dependency/tool seal is reused without inventory
expansion. Each actual resolved target and metadata read must match a sealed
file; unknown files fail with `UNSEALED_SELECTED_INPUT`/`UNSEALED_FILE_READ`.
The earlier209-file dependency slice is not treated as complete closure.
The freeze also checks all four original builder deliverables and all four
parity deliverables.

### Resolution and Materialization

The real pinned node-resolve hook resolves from each **original** importer,
with `browser:false`, original main/module/conditional behavior and extensions
`[.cjs,.mjs,.js,.ts,.tsx]`. Require resolution explicitly uses the pinned
plugin's require condition. Each decision records importer, specifier, target,
conditions and module-side-effect metadata. There is no resolver search from
the new location that can select another pnpm peer.

Selected source files retain relative topology. Selected packages get distinct
private roots keyed by exact original package root, retaining internal relative
paths and original ancestor package.json files, including nested type/side
effect metadata. The original component tsconfig is copied and named explicitly
to native linking. All imports/exports/literal dynamic targets are changed by
Babel AST only to their recorded actual materialized targets. Exact38 providers
use collision-checked private IDs; no package-prefix original external flags
are used. Nonexternal subpaths keep normal original resolution.

The original entry and complete reachable graph are used. Expected public
source names are enumerated from actual transformed declaration/re-export
trees. Provider-star exports, ambiguous stars or star cycles that this
enumerator cannot prove cause explicit refusals, not a one-symbol smoke pass.
Native and converted complete export sets are compared, as are each actual
chunk's imports, literal-dynamic imports and owned paths. Unknown provider IDs,
missing chunks, dropped/extra exports and residual private IDs fail closed.

General unreviewed installed CJS is explicitly unsupported. The audit records
its selected path and concrete `UNREVIEWED_INSTALLED_CJS` diagnostic before
native linking. This may be the first full candidate failure and is not
reclassified as successful compilation. JSON, ESM and the separately audited
dayjs locale bridge, selected sealed core-js closure, four exact reviewed
UMD entries and exact raf/performance-now closure are supported; no arbitrary
CJS package is externalized.

### Eager CSS Decision

This is an approved private candidate configuration change. Declaration-order
depth-first traversal expands each owned literal-dynamic edge at its lexical
position and deduplicates exact real file identities. All263 previously
observed source style roots must be present; selected dependency CSS is added
by real resolution. Exact-provider dynamic edges remain external and their
styles are not traversed. The five known owned dynamic style targets are not
silently omitted.

Actual pinned SCSS accumulation receives roots in that deterministic order,
with the original theme prefix; actual Sass expands nested directives in
place. A separate bounded child writes CSS/maps and records every included
theme/nested input with its sealed hash. Materialized style modules contain
the normal extractor result, an empty module, while the complete CSS is
emitted separately. This is real style extraction, not fabricated namespace
exports. Runtime-dependent/nonliteral module roots are refused.
This policy is not legacy asynchronous CSS-order equivalence, browser cascade
acceptance or a deployment choice.

### Dayjs and Runtime Boundaries

The exact installed dayjs1.11.13 locale UMD file
`locale/zh-cn.js`, hash
`d93b074de4a1f0b5b7de810b1b4a7d180c6af6011b1f31a4455ca34e3411947b`,
may use the pinned default CommonJS/node-resolve/JSON prepass. It emits real
ESM/maps/facades. Closure escape, missing facade and residual require are
errors. Its ESM output receives the same structured resolution/provider
adaptation before native linking.

The real-tool test compares direct baseline SystemJS with the prepass route.
A separately declared actual provider.default receives
`locale(zh-cn, null, true)` in both routes; a namespace-only provider fails
identically in both routes. No fallback default is invented. A real map
position maps back to exact installed original line1 and contents hash through
the bridge. This checks the narrow compile contract, not the deployed dayjs
provider's shape or the full native graph.

Lexically bound/shadowed require, including Monaco's `window.require`,
remains runtime code. Unshadowed nonliteral modules, require.resolve/member
forms, copied unbound require references, residual provider require, general installed CJS and top-level await
are refused. jsPDF literal imports of html2canvas/dompurify/canvg get normal
sealed resolution or a retained concrete failure; they are not new externals.
AMap scripts, Monaco loader/worker assets, login image URLs, source/licenses/
notices and actual provider versions/shapes remain release/browser gates.

### Reviewed Installed CJS Follow-Up

The current revision treats selected core-js modules as explicit graph
boundaries. A separate bounded audit follows only their resolved literal
relative requires under exact core-js3.45.1, checking actual inputs against
the existing15970-file seal. It records original package metadata, require
conditions, side effects, cycles and hashes. Caps are32 selected roots,
384 closure files,512 KiB input total,64 KiB per file,800 emitted ESM chunks
and4 MiB output inventory per bridge. No inventory scope is expanded.

The unchanged pinned Rollup/node-resolve/CommonJS/JSON options emit real
ESM/maps and exact entry/proxy facades. Internal dependencies must name actual
owned outputs. Metadata paths are validated against that exact output set;
private output names use facade-identity hashes to avoid a measured Rollup
relative-name error for the patched AMap pnpm path. No module is replaced by
fake exports, no `sideEffects:false` is injected and polyfill initializers
are preserved. The only direct core-js runtime-code call accepted by this
audit is its original literal `Function('return this')` global fallback.
Unexpected loaders, member/nonliteral require, escape/new package/provider or
residual require still fails with its concrete path.

The initial three additional exact entries each have one actual input and
zero require edges; the separately reviewed rgbcolor addition is described below:

| Entry | SHA-256 | Bytes |
| --- | --- | --- |
| file-saver2.0.5 `dist/FileSaver.min.js` | `c68874cbaa2fd1650b7d770b328680ea765fb3376023cc3608427fde4f0d0481` | 2,749 |
| nprogress0.2.0 `nprogress.js` | `6b9611076ec2701c0115c4f9105fdfdc4e2fcc8ab21eb491f3bf27b1e358c3ae` | 11,565 |
| patched AMap loader1.0.1 `dist/index.js` | `c720b71fba5d9dda81da6d97301b1ce42e7c340be8fe432e62fca0ef355aba0c` | 7,741 |

Their real baseline/prepass initialization is compared in independent VM
contexts. FileSaver yields its actual default function/`saveAs` property and
window initialization; NProgress yields its real API/settings; AMap yields
actual `load`/`reset` functions. Minimal VM window/navigator/HTMLAnchorElement
inputs describe the environment; no module exports are mocked. No download,
DOM/network method, progress action or AMap remote load is invoked. Original
map positions/content hashes are checked at FileSaver line1, NProgress line17
and AMap's executable line16. Each prepass emits nine output records,
including its closure receipt.

The actual Promise test audits115 core-js files /80,693 bytes,318 literal
require edges, zero cycle edges and one known global fallback. Its prepass
emits249 records /650,155 bytes, including the closure receipt. Separate
contexts with native Promise present and explicitly absent agree between
baseline and prepass on functions, `resolve().then()` value42,
`__core-js_shared__`, replacement state and before/after/then ordering. The
host Promise is unchanged. Exact mappings reach original
`es.promise.constructor.js` line27 and content hash; import-only
`es.promise.js` statements do not necessarily retain executable positions
and are not represented as map proof.

A separate small source fixture exercises the same real adapter's internal
CJS cycle, JSON/Unicode values and initialization order `b,a`; actual cycle
warnings remain visible. Negative contracts cover bounds, identities,
nonliteral/member require, closure/new-package escape and runtime loaders.
The latest Promise-entry test recorded current-image VmHWM337,984 KiB with a192 MiB
test heap; this is not full-candidate usage or native-esbuild parity.

`analyzeRuntime` returns compact scalar edges/classifications and no Babel
AST. DFS ancestors no longer retain parse trees across child awaits. The
data-shape/lifetime contract is tested; no full-graph memory improvement has
been measured. A separate128 MiB static diagnostic aborted with V8
`Reached heap limit`/exit134 while parsing the already sealed896,114-byte
XLSX module after identifying FileSaver. It started no namespace or native
tool and is retained as a failed diagnostic. That large parse was not retried,
its cap was not raised and no new parser or semantic rewrite was adopted.

### Exact RAF and Clock Follow-Up

Only the separately reviewed raf3.4.1 entry and performance-now2.1.0 clock
entry are admitted by the new scope:

| Input | SHA-256 |
| --- | --- |
| raf `index.js`,1,933 bytes | `d1c832044bbc136069aa4ec141d6d9932d1ee97a55b4846da9c88b1c4e1aaa24` |
| raf package metadata | `839518865bab485a53bfcb202950125399fa910f1b22dd531e205353f30f04c2` |
| performance-now `lib/performance-now.js`,1,061 bytes | `70412bccfc9f62a3e769ce3d6d172d471316c3d96d1e507d8f4e648719346967` |
| performance-now package metadata | `f3d96f0763c23c39fe57735770282227801a5c09424b3244c359431947f2420c` |

Its closure cap is exactly two files /4 KiB. Only the literal
raf-entry ->`performance-now` ->exact-clock-file cross-package edge is allowed;
the pinned resolver must select that original require target. This is not a
new-package allowlist. Both original metadata and condition decisions are
recorded, real ESM/maps/facades are emitted using unchanged baseline
CommonJS/node-resolve/JSON options, and other paths/providers still fail.

Real baseline/prepass tests measure native RAF fast-path `this`/cancel
binding, fallback queue/cancel/reentrant callback order, caught callback's
delayed error timer, and opt-in polyfill mutation. The actual clock module
is exercised with `performance.now`, controlled `process.hrtime`/uptime,
Date.now and legacy `new Date().getTime()` branches. Controlled VM timers
are explicitly drained in due-time order; no wall-clock waits, host timers,
network or DOM calls run. Host RAF/performance/Date/timer globals remain
unchanged. The actual two-input2,994-byte closure has one require edge.
Maps bind original raf line60 and clock line7 and their contents hashes.
This establishes the narrow real-tool contract, not native-esbuild or browser
integration.

### Separate Boundary Diagnostic

The explicit `--execute --diagnose-cjs` mode uses the same reviewed namespace,
seal, original resolver, memory limits and cache verification. It walks known
ESM edges, records every encountered unknown CJS entry as an opaque refusal
with real file/hash/why/unsupported data, then continues other ESM edges.
It does not traverse an unknown CJS closure, install modules, emit candidate
JS/CSS or change normal compilation's first-failure rule.

Known CJS closures remain audited under their exact scopes and bounds. Finding
records are appended to a bounded private partial receipt before continuing,
so an OOM or later error cannot retroactively turn the earlier boundaries
into acceptance. Unsupported non-CJS syntax, unresolved/unsealed inputs,
unknown providers and runtime loaders still fail concretely. The final
diagnostic is always `DIAGNOSTIC_ONLY_NOT_COMPILED`; findings cause a typed
`UNREVIEWED_CJS_BOUNDARIES` refusal. Zero findings would still not establish
exports/maps/styles/runtime acceptance or successful compilation.

A small actual-resolver fixture proves two separate unknown CJS entries are
both recorded, their requires are not traversed, ordinary ESM edges continue,
unsupported CJS details remain visible and invalid syntax/normal compile
still refuse. R3 below executed this diagnostic once and retained one finding.
The existing Babel parser and main256 MiB heap/RSS448 MiB limits stayed
unchanged. The ordinary graph included XLSX without a memory failure;
the prior dedicated128 MiB diagnostic remains a failed observation.

### Exact RGBColor and Combined Core-JS Checks

The only newly accepted CJS input is rgbcolor1.0.1 `index.js`,9,497 bytes,
`93e1ad76e359a6fe995c80f9ba6817e77201dbadb5cb2252aad4b77e6f99a94b`,
with existing sealed package metadata
`21058488663f8f66ade528ea4849342976aec2302402b4c1424d0c7e1cf95823`.
It is an exact single-entry rule using the existing bounded real baseline
CommonJS prepass. The actual constructor has zero imports/requires; neither
unknown closures nor package inventories are expanded.

Real baseline/prepass VM tests compare12 constructor inputs: names, three/
six-digit hex, rgb/rgba, invalid and out-of-range values, with actual `ok`,
channels, alpha, `toRGB`, `toRGBA`, `toHex`, default export and initialization.
Uppercase names and clamping agree. An initial test assumption that
`rgba(1,2,3,1.5)` was invalid was corrected to the measured original behavior:
accepted with alpha clamped to1. No constructor code changed. `getHelpXML`
exists but is not invoked; no DOM object or host global is modified. Map
positions reach exact original line6 and contents. The bridge emits seven
real file/receipt records for this zero-dependency input.

The second new real-tool check binds all14 core-js entry paths and163 input
hashes to immutable diagnostic SHA-256
`9c1f5645e1a85cb5918787eb3dcf66da8b673591c40bcbbeea46623edf1f72c1`.
The unchanged pinned baseline route and actual ESM prepass each use the
combined163-file /140,942-byte /539-require closure, with14 real facade
mappings. Duplicate static imports share one initialization/version record;
a second controlled module load keeps that count at1.

In independent VMs, present builtins and a supported controlled-missing set
agree on Promise/then42, string match/replace/starts/ends/split/trim/includes,
RegExp string conversion, array iterator/reduce/index/reverse and a controlled
NodeList iterator. Missing-set removals cover Promise, startsWith, endsWith,
trim, includes, RegExp.prototype.toString, array reduce/indexOf and the array
iterator. Native match/replace/split/reverse are retained in the supported
case because the real baseline depends on them while initializing.

Separate measured negatives preserve the original limitations: removing
split, replace or reverse produces matching TypeErrors in both routes;
removing match initializes but produces the raw `call$6 is not a function`
TypeError when exercised in both outputs. These are asserted failures with
unchanged source, not successful missing-builtin acceptance. The initial
all-missing fixture also exposed the controlled loader's dependency on the
VM array iterator before polyfills install; the combined dependency-free
System.register bundle now executes through a narrow registration harness
that does not require that missing iterator. No deployed loader is changed.

Original source-map positions and all input hashes remain checked. Host
builtins are unchanged. The combined test's current-image VmHWM371,140 KiB
under the192 MiB test heap is light-test evidence, not a full build peak.
Real platform DOM collection implementations, unusual native features,
browser scheduling, and native-esbuild/full-conversion behavior remain
unaccepted.

### Outer Export Binding Correction

Source review found that `getBindingIdentifiers(exportedDeclaration)` also
returns function parameters. For example, the actual pinned Babel implementation
includes `input` and destructured `value` beside exported `calc`; those names
would falsely fail the complete native export inventory.

The only builder code change in this revision replaces that call with the
existing `babel.types.getOuterBindingIdentifiers`. Complete expected/native/
converted comparisons and their missing/extra-export failures remain intact.
No CJS scope, resolver, external provider, cache/seal, memory, generation or
cleanup policy changes.

Two added contracts cover ordinary, destructured, default and rest function
parameters; nested local functions/variables; async/generator declarations;
class constructor/method parameters; object/array variable destructuring;
arrow locals; aliases and named default declarations. The enumerated15-name
set is independently compared with the real pinned Rollup generated namespace
exports from the same small source fixture. Parameters and private locals
never enter that set. Injecting an extra native/converted parameter/local
still fails, as do provider stars, ambiguous stars and star cycles.

Reviewed pre-fix builder/test/report/record hashes were respectively
`5242168deb43e1bac8775b544547edfca5525183bd3e4b5a16007f7eb20c540a`,
`2b546bae5f6ebc9bd0048e4bd3de5111812e649fc9ebc88915900200959d241d`,
`9472647d0448f92e606463a70f0e2148238bf79446fd9e76e7895607dc9ad18c`,
`c9be86017009edff1a59d74fd2fc1554f267a94e00557a9692c88e865b1cb145`.
All r1/r2/r3 executed programs and receipts remain immutable. That corrected
source subsequently ran as r4 below; the current phase revision is distinct.

### Phases and Cleanup

The frozen original monitor/controller helpers remain byte-identical and are
called directly, without string splicing. New owned wrapper/finalizer logic
performs independent post-exit cleanup observations; it does not alter the
hard cgroup or PID/starttime/executable/RSS/VmHWM monitor.

The revised pipeline replaces the main process image after graph discovery,
public-name enumeration, **each** reviewed CJS scope, bridge integration,
**each32-record materialization batch**, audit-manifest finalization, native
link, each real-chunk conversion, CSS and verification. Graph discovery and
public enumeration do not retain bridge transforms. Each bridge phase emits
its unchanged real detailed receipt and a compact code/map/facade summary,
then execve discards its heap. Integration reads only compact summaries and
plans; no full maps or detailed bridge diagnostics carry across phases.

Plans/checkpoints bind the exact builder and immutable input-manifest hash.
Disk record shards contain at most32 entries /2 MiB with unique keys,
contiguous indexes and per-record hashes. A checkpoint pins the plan and
input hashes. Each materialization phase reads its exact shard and compact
target mapping, validates original/code/map pins, emits actual rewritten
modules/maps and an immutable indexed receipt, then starts a fresh image.
Metadata, source-relative topology, original pnpm choices, all263+dependency/
dynamic styles, theme, exact38 providers and complete public names remain
the same. Audit finalization checks every batch/record/output/hash, uniqueness
and completeness, and emits bounded module/metadata indexes instead of a
monolithic manifest with all transformed maps or diagnostics.

Native esbuild remains one direct child; per-chunk SystemJS conversion remains
one fresh pinned Rollup image, and Sass uses one sequential Node child.
There is no overlapping main/prepass/transform,879-cache replay, dropped
module/style/export, higher cap or GC-only workaround. R5 measured completion
of these prelink phases within the main limit; it did not establish complete
build fit or an attributed memory improvement.

Hard controller160 MiB +compile576 MiB +launcher32 MiB total768 MiB, swap0,
main heap256/RSS448 MiB, child heap128/RSS256 MiB and every process<=512 MiB
remain unchanged. Native esbuild is classified as a child, hence256 MiB RSS.
The inherited controller samples exact PID/starttime/executable RSS/VmHWM
every20 ms, refuses more than one transform child and records cgroup peaks.
Each phase also checks its final current-image memory. Main phase deadline
is570 seconds, inherited compile hard580, controller hard590.

Host root is read-only except the exact new output. The inherited
bubblewrap/seccomp namespace has private PID/mount/network state, loopback
only and no external route/socket calls. Worker/spawn APIs inside loaded
tools are denied; direct reviewed native/Sass launches use captured functions.
There are no watchers, minifiers, d.ts/full-package builds or hidden esbuild
service processes.

Preparation/setup, each phase and child retain bounded progress and actual
input/output/map/style receipts. A fatal V8/signal can leave a missing phase
receipt; the unchanged monitor's raw reports/logs are preserved. The new
linked-controller report keeps original native/monitor/cleanup fields and
places a real resource violation ahead of a derivative missing-receipt error.
It separately inspects the exact compile unit/group and recorded processes
after the compile waiter closes.

The new finalizer independently observes compile/controller unit MainPID0,
inactive/failed state, empty groups, unload and exact cgroup absence, and every
recorded main/wrapper/launcher/controller PID/starttime identity. It allows
at most200 post-exit observations with50 ms asynchronous intervals. It may
stop only the named owned active unit and unload it after confirmed exit;
inspection errors, surviving identities or unexpected groups cannot count
as cleanup. Only a missing exact cgroup.procs read followed by confirmed
absence is a narrow disappearance-race case. A historical unset success flag
is neither evidence of exit nor a reason to skip new inspection.

Input stability is rehashed after observations. Compile failure and cleanup
result remain independent; a verified final receipt never rewrites the old
controller or claims compile acceptance. Failed final inspection writes a
separate failed receipt. Existing final/checkpoint/record paths are immutable.
Mocked lifecycle tests use no host systemctl operations. Not-found unit
defaults remain cleanup metadata only. R5 exercised the new wrapper and
finalizer against the real owned units after a native child resource stop.

## 当前版本验收证据

```sh
node --max-old-space-size=192 --test \
  scripts/tests/build-vue3-components-linked-candidate.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
node --check scripts/build-vue3-components-linked-candidate.mjs
node --check scripts/tests/build-vue3-components-linked-candidate.test.mjs
```

Final result:51/51 checks pass,41 linked-builder contracts plus ten manual
contracts. Coverage includes exact cache-key/code/map substitution refusal;
actual resolver TS/TSX/directory/conditional/require behavior; peer metadata
identity; actual-resolver eager dynamic/shared style roots and missing roots;
real AST exact externals/shadowed require; unsupported CJS/nonliteral refusal;
complete public/export and chunk topology checks; canonical map wrong-root
refusal; actual two-chunk Rollup conversion with live update and dynamic
controlled execution; actual installed dayjs default/errors/map; and real
tiny Sass nested/theme/order/map provenance; the actual core-js Promise/
four-entry UMD comparisons; CJS boundary/cycle/JSON/refusal contracts; and
compact AST lifetime.
The RAF/clock branches, multi-boundary diagnostic, exact rgbcolor constructor
and actual14-entry core-js comparisons are included.

An initial22/24 run failed a hard-coded relative-map test expectation and a
test conversion that did not consume emitted bridge maps. The test harness
was corrected to resolve canonical paths and load actual ESM/maps; source
values, baseline CommonJS options and provider shapes were not changed.
The subsequent reviewed pre-run revision passed28/28. Follow-up light failures
exposed omitted `external:false` metadata, an absent VM HTMLAnchorElement,
comment/import-only map-line expectations and a patched-package output naming
issue. Corrections preserve baseline options, actual exports and source bytes;
the current expanded suite passes51/51.

All tiny fixture roots are unique direct
`.artifacts/l02-shared-components-linked-candidate-light-*` children and are
removed by test teardown. Follow-up light work did not run native esbuild,
namespaces or service processes. R1/R2 ran failed audits; r3 completed its
diagnostic, r4 reached real CJS prepasses and partial materialization, and r5
completed phased auditing/materialization before the native child RSS stop.
Memory limits are unchanged; complete build fit and attributed memory benefit
remain unproven.
Syntax and four-file whitespace/JSON checks pass.

Builder SHA-256:
`ad9448352f11ca158054596eda22ded5bc6262a07d13aaa10ec4748b80b0e706`.
Focused test SHA-256:
`96f085c2bf5afe41be7b1f84b79cd11b70f565f2b06b17e7b849e49d4838bd68`.

### R1 Actual Failed Attempt

The execute/finalize commands used the immutable output suffix
`l02-shared-components-linked-candidate-20261203-r1`. Preparation ran
10:18:54.772Z-10:18:55.246Z on December3,2026; audit ran
10:18:55.515Z-10:18:56.587Z. The command exited1, without signal/timeout.
Executed builder hash is
`02563af6d301a601765abf9282c7390713860166219d1b33c163b433cfd3ee72`,
reviewed test
`7c4a67c05bb8886f446c085433b3cb716b48046fc83ec03816bf0e1245022cfa`;
pre-run report/record hashes were
`e8163d26b230305efabc02e9e4889028aa52c54665183ac0aaee4a4447651948` /
`b179f798868a5a458e187d56ec8aea08dedfed11867f0985325cb77d95c05f9d`.
That executed program remains intact inside r1; current source is a distinct
static follow-up.

First failure is `UNREVIEWED_INSTALLED_CJS` at sealed
core-js3.45.1 `modules/es.promise.js`,346 bytes,
`6d9bcf129c947f056e4fa62cc75c7c5295d9018430084e782d8e2a21c374bad3`.
The99 actual recorded resolutions establish:
original entry ->common barrel ->rawitem ->util barrel ->print-preview ->
jsPDF2.5.2 ->literal dynamic canvg3.0.11 ->core-js Promise.
jsPDF's html2canvas and dompurify also resolved to existing sealed ESM files
before this stop. This is an actual dependency capability gap, not a permission
denial. No flags, source bytes, externals or budgets changed during the attempt.

All879 source/code/map pairs were verified and retained, with no transform
replay. Native/materialized/output/job directories remained empty; one failed
audit receipt and partial resolution audit were retained. Native linking,
SystemJS conversion, dayjs prepass, Sass and public export acceptance never
ran, so there are no candidate JS/CSS/output/export fingerprints to claim.

Actual main sampled VmHWM396,016 KiB (final phase390,712), controller70,588,
sampled aggregate471,780 KiB; compile cgroup peak367,525,888 bytes, controller
33,509,376 bytes. There were66 samples and four phase-image records; no
transform child, max/OOM/OOM-kill event, signal or timeout. The preparation
image records160,776 KiB **before final manifest serialization**, not a
complete preparation peak. The controller's reserved-launcher image checks
passed after exec; no unrecorded final preparation peak is inferred.
Raw unit-log7.6M/launcher512K summaries are not used as true peaks.

Post-exit finalization exited0 at10:19:11.894Z with `compileStatus:FAILED`.
Both exact units were unloaded/inactive/MainPID0 with empty/absent cgroups;
all observed PID/starttime images exited and the waiter closed. Rehashes
confirmed15970 sealed records and4980 source/cache/helper/retained-copy
records stable. The slot was released before documentation/light work via
`msg_a59db8e9de82`; no full retry ran.

| R1 Receipt | SHA-256 |
| --- | --- |
| Preparation | `6ef430e69a1c347b5624d5c3c0cefc012b6de6366be32930b3d3d8c2ee559dde` |
| Build inputs | `3667b15224de215a295557eadfd81e2b92adca8801f739fffef04b97c939323a` |
| Partial graph failure | `c87100419c266e28f07affaeba8528b7a5b176631afe0f38b8e352e9ccb812c0` |
| Compile failure | `4909d3638f24893f79704daeb3b5c0a07217de91caeff502aba09c354c8e63aa` |
| Audit phase | `f8301fa2063d5c37fe115f385230f2ed4e68d700c7002115aa7d6e16ad798b18` |
| Controller | `6f9c622834116a8e366a8aa43af0c4c81e704f0317b2a5b0d65ebb0979e909c7` |
| Final cleanup | `4874ad0a89a788cb018c1b2ec38c50fd86ce5e83a5b1f8e52d1ad097f7085250` |
| Unit log | `923d20e891e940b804510b1b89d8c4b2bec874cb83d1a594985952398f9c659f` |
| Memory | `745b5c3c482ef6afc62601ad179fa591a8e51004b9470d5f6a645dc7ed2fe23b` |
| Progress | `14325506114e92824e9fbb32b52e4fc336d2320be3a78b8d7243d1fd2210628e` |
| Isolation | `b26951d001acd71fbe99d8ddcb8ff4c04c0615e78baf7c028655ee730e612690` |

### R2 Actual Failed Attempt

R2 executed exactly once using the approved command and only its post-exit
finalizer:

```sh
node --max-old-space-size=96 scripts/build-vue3-components-linked-candidate.mjs \
  --execute \
  --plan /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json \
  --reuse-cache /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-build-20261203-attempt-r3 \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r2
node --max-old-space-size=96 scripts/build-vue3-components-linked-candidate.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r2
```

Executed builder hash is
`ecece9fb5091bc416e5296870821df01351ca9e3c0b354222ac81fb9f25b7d32`,
reviewed test
`ee844b511acec311a5bd8f139ca3c7fb0c7ea578b18954d28215cf1740692cf6`,
pre-run report/record
`e46da20a9b23cc06515cd3028c0fbffdd0b063cca0530c66e15d92da2817d778` /
`fbb829cc672f642d7172553290fae0b904d7275e46aa00c7ba1d03c8dda2bf9b`.
Those executed bytes remain immutable inside r2; current static source differs.
Preparation ran10:44:09.214Z-10:44:09.684Z on December3,2026; audit ran
10:44:09.961Z-10:44:11.077Z. Exit1 retained
`UNREVIEWED_INSTALLED_CJS` at raf3.4.1 `index.js` (`require,module`).

The114 real resolution records establish the original entry ->common barrel
->rawitem ->util barrel ->print-preview ->jsPDF2.5.2 ->literal dynamic
canvg3.0.11 ->raf3.4.1 chain. Core-js imports were admitted as opaque reviewed
boundaries, not executed or pretransformed during this incomplete graph pass.
The first new boundary remained a failure; no code/cap/provider mutation or
extra retry ran. All879 cache pairs were verified without replay. Native,
output, materialized and jobs directories remain empty, so no JS/CSS/export/
map acceptance or candidate output fingerprints exist.

Measured main VmHWM380,196 KiB (final phase379,540), controller70,684,
sampled aggregate460,720 KiB; compile-cgroup peak349,872,128 bytes, controller
33,599,488 bytes. There were66 samples/four phase-image records, zero
transform children and no max/OOM events, monitor failure, signal or timeout.
Preparation captured160,964 KiB before manifest serialization; its complete
peak is not recorded. These are r2 observations, not proof of a complete
graph's fit or an attributed AST memory improvement.

The post-exit finalizer returned0 at10:44:30.592Z with `compileStatus:FAILED`.
Both exact units were unloaded/inactive/MainPID0, cgroups absent, observed
PID/starttime images exited and waiter closed. All15970 sealed records and
4980 source/cache/helper/copy records remained stable. Slot release via
`msg_78ff6384aa62` preceded all follow-up documentation/static work.
Not-found/default unit metadata does not convert the audit failure to a pass.

| R2 Receipt | SHA-256 |
| --- | --- |
| Preparation | `afe65dab52e87ed65862a2bdc2acd591d1abe77a7a03e8726557477487a596a4` |
| Build inputs | `f327fe2f7e843df431cd7246e99cd7ca3c9262ad4cf848cf7d07183243bb81a6` |
| Partial graph failure | `dc704c2c5c225057c5eca32e30cc7db921a0849841e1063626da725883715bd3` |
| Compile failure | `980c886309079af30cde7c923e4316478647186b4acf3ed2a4c7acf907d9b1eb` |
| Audit phase | `80a3ebd4048641fc7b9cc6655f32dd17dc69cd9db143d24342d7cf17a997069d` |
| Controller | `445ae8be222575cca7ec59603499f5742fe5f805320dca4459f253275e3de4b9` |
| Final cleanup | `744b4dc17826310bba6e0fd0943b14c7fd28d5879e5b49bbad3fb28bca93d1e6` |
| Unit log | `8b3bf6a00e7f0d7ec4c78271a883bd10e07b9dfb0db7cae28301eb8e0aa26ea8` |
| Memory | `f402654bbf902c0a2691aa7bed3e83bcd2eeae0238428a01496086864214072c` |
| Progress | `49b19474ed983521f29d44fe8a974859e6be7f0db6caf00a033672f3f1a22258` |
| Isolation | `1b9feb9bce9861ac3ce21a1c197655309035f378332f75b1d135812218c151ba` |

### R3 Actual Diagnostic

The granted diagnostic ran once at
`l02-shared-components-linked-candidate-20261203-r3-diagnostic`, using the
exact command below and only after its exit the matching finalizer:

```sh
node --max-old-space-size=96 scripts/build-vue3-components-linked-candidate.mjs \
  --execute --diagnose-cjs \
  --plan /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json \
  --reuse-cache /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-build-20261203-attempt-r3 \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r3-diagnostic
node --max-old-space-size=96 scripts/build-vue3-components-linked-candidate.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r3-diagnostic
```

Executed builder/test hashes were
`0e35f5558f51d586429af9a7c487a36bf0c2936cd8bbde7aa166898a6044522e` /
`d6f785c6d6ebde7d8094267fa38c61d522f11479e36c16ae25c894df81a0044c`,
reviewed pre-run report/record
`a377c6caffbe02d08fb63ecc5df9a5621dc738b2955cb37766b3ef04ca6e8da2` /
`ceb13194c68b19ef460a8cdc126dc31c700d90465d37719357a06afa79aac763`.
The executed program/receipts are immutable; subsequent reviewed revisions
added the exact rgbcolor rule, outer-binding correction and current phase/
cleanup changes separately.

Preparation ran11:00:44.891Z-11:00:45.343Z on December3,2026; diagnostic ran
11:00:45.603Z-11:00:50.805Z. It completed
`DIAGNOSTIC_ONLY_NOT_COMPILED`, then exited1 for typed
`UNREVIEWED_CJS_BOUNDARIES`. Controller/finalizer therefore retain
`FAILED`; no signal, timeout, memory violation or unexpected monitor failure
occurred. The phase receipt's `ok:true` means the diagnostic finished, not
that a compile succeeded.

The measured graph contains1,198 nodes:934 code,264 styles, no JSON;
870 code/263 styles are original source. There are3,329 recorded edges,
1,825 exact-provider edges,20 literal-dynamic edges (11 actual owned targets,
nine external provider targets),1,504 actual resolver decisions and one
observed source-cycle edge. All263 source styles and resolved nprogress.css
are present. The eight owned source dynamic targets and jsPDF's html2canvas/
dompurify/canvg are represented; exact provider dynamics are not traversed.
The existing sealed XLSX ESM was parsed in the authorized main256 MiB graph
without an OOM; the earlier128 MiB diagnostic is not rewritten.

The sole recorded unknown boundary was rgbcolor1.0.1/index.js with reason
`module`, no unsupported syntax and `viaDynamic:true`. The path is original
entry ->util barrel ->print-preview ->jsPDF ->literal dynamic canvg ->
rgbcolor. It was retained in the incremental finding receipt before traversal
continued. Its opaque CJS closure was not traversed by this diagnostic.
The subsequent exact-file light audit establishes zero edges for that entry;
neither statement means deployed application closure is complete.

Five known closure audits stayed within the existing seal: core-js14 roots/
163 files/140,942 bytes/539 require edges; FileSaver one file/2,749 bytes;
NProgress one/11,565; patched AMap one/7,741; raf/clock two/2,994 with its
single approved bare require edge. Aggregate known-closure input bytes are
165,991. These were audits only: no Rollup bridge, native linking, SystemJS
conversion or Sass ran. At that diagnostic, complete expected public exports,
source maps, styles/theme compilation, side effects and final provider identity
remained unexecuted candidate gates.

Graph node-pin compact inventory is1,198 files /6,349,892 original bytes,
fingerprint
`53ed09118b253dfbb8278f4ff96fdeba32db398006e93631c03fb50692f09cbe`.
Edge fingerprint:
`adb73a515d49f1311b69433d5ba78c1380b63803d3fec88919b8008d4d462d49`;
style-pin fingerprint:
`c2a246ad0ab219ad98fbf5af5fb8efcd27ae8dd6b3fd3f36690e8533710688fe`;
known-closure receipt-array fingerprint:
`058b3842e91bffe22bae0de31df50b999e8667019299aef4772c38e2598b3c3e`.
Each is SHA256(JSON.stringify(array)) in diagnostic order, and binds actual
private paths. They are input/audit fingerprints, not output/export hashes.
Native/output/materialized/jobs directories stayed empty.

Main sampled/final VmHWM419,336 KiB (phase final RSS415,940), controller70,844
KiB, sampled aggregate496,372 KiB; compile-cgroup peak392,388,608 bytes,
controller33,574,912 bytes. There were268 samples/four phase-image records,
zero transform children and zero max/OOM/OOM-kill events. No full link or
attributed memory benefit is established by these observations.

Finalizer exited0 at11:01:07.227Z while retaining `compileStatus:FAILED`.
Both exact units were unloaded/inactive/MainPID0, their cgroups absent,
observed PID/starttime images exited and waiter closed. All15970 dependency/
tool records and4980 source/cache/helper/copy records remained stable.
Slot release `msg_0b0dedd6dc3d` preceded analysis and static follow-up.

| R3 Diagnostic Receipt | SHA-256 |
| --- | --- |
| Preparation | `09b7cf18cb7185e572fdca3b6af442638d97694a1a3a2aa78ab0a10d5c3c2182` |
| Build inputs | `c5479d577cd6822e4646bbd4bfa13361c19f61b061a40744313df0f2c6ade3f0` |
| Complete diagnostic | `9c1f5645e1a85cb5918787eb3dcf66da8b673591c40bcbbeea46623edf1f72c1` |
| Incremental finding | `e6e01e8618206e645e5c777e6d3742b773b67ca2668a87a55630774b9e43824d` |
| Typed refusal | `3213324deb2d53de175336fd883fa72150faaa4cb3e3346779bc4a955dad966a` |
| Diagnostic phase | `2b68937aa036f170dfd72487ecc25aa1d61c82c10e0949edec7d32a91bfd7b1c` |
| Controller | `419fb0383f04b5acbdbab2802ac7354669f66a6be6667353bc81e58b4a4fa447` |
| Final cleanup | `a1036887d54a1bf78bac6e36a7bb1357b9002d1cb8a03ab2780cf19bc716dd46` |
| Unit log | `0d377a043e598c2cefb374e8743d75d0b24fc79c33e79f9736db8dda19dd4862` |
| Memory | `fbd0c68bb07d49026f271e5fb461fed9691c3293df0fcd32cd158e9af1c33497` |
| Progress | `263528357a4fa2ec70c384f95cdb9345ff557c6a8e5511fc8da7e799ba76eed0` |
| Isolation | `cfd2f4d67c1892747815bf651c4b6068733721e7d1daa43a5226c8b39f5568dc` |

### R4 Resource Stop and Cleanup Failure

R4 ran exactly the previously proposed full execute command at fresh suffix
`l02-shared-components-linked-candidate-20261203-r4`, followed only after exit
by its authorized `--finalize` command. Executed builder/test were
`e8f449a568c56a3c2fae19b5b034ce1a45419549d22487722725e15e4d5ce670` /
`faf6db1ccff03cc5a4d61ffe1881540180345da8431111480b62101968237505`;
reviewed pre-run report/record were
`14bca80f5a0773daa36292deafb9a5135d6bb77780d80063171990a14fc25643` /
`b03c3e218cf5c0c806448b2e4a8aa50e067390779f7700dfe5f529c8069c3b17`.
The executed program and all original receipts remain immutable.

Preparation ran11:26:11.147Z-11:26:11.617Z on December3,2026; the controller
ran11:26:11.691Z-11:26:22.225Z. The real original graph completed with1,198
nodes/3,329 edges/264 styles/1,504 resolution records and zero unreviewed
boundaries. Source export enumeration returned before the prepasses, but no
durable final audit/export-acceptance manifest was produced.

All seven actual pinned Rollup CJS prepasses emitted real ESM/maps/facades:

| Scope | Audited Inputs | Entries | Real ESM Chunks |
| --- | --- | --- | --- |
| dayjs locale | Exact reviewed locale | 1 | 4 |
| core-js | 163 files /140,942 bytes /539 requires | 14 | 198 |
| FileSaver | 1 file /2,749 bytes | 1 | 4 |
| NProgress | 1 file /11,565 bytes | 1 | 4 |
| patched AMap | 1 file /7,741 bytes | 1 | 4 |
| rgbcolor | 1 file /9,497 bytes | 1 | 3 |
| raf/clock | 2 files /2,994 bytes /1 require | 1 | 6 |

The last bounded progress reported1,160 materialized module records at
11:26:20.676Z. Then the unchanged main RSS/VmHWM monitor reported
`Owned process RSS/VmHWM bound: 2967586` and killed the exact owned compile
group. The last **persisted nonviolating** main image was454,908 KiB; the
violating observation is not serialized by the old monitor, so its exact
value is unknown. The448 MiB limit is458,752 KiB;454,908 alone must not be
misrepresented as above that threshold.

The systemd compile waiter returned255 with null direct signal; the unit log
and final unit state report SIGKILL/status9. The controller command exited1.
The original controller retained a derivative primary
`NATIVE_EXIT_WITHOUT_RECEIPT`, the raw memory-monitor assertion and
`CLEANUP_FAILED`. There was no V8-heap OOM, cgroup max/OOM/OOM-kill event,
timeout or native-esbuild process. Compile-cgroup peak470,310,912 bytes,
controller33,845,248 bytes, sampled aggregate535,548 KiB;463 samples,
four phase-image records, no transform children. Original controller
VmHWM72,132 KiB. This establishes a real per-process resource stop, not
complete-graph memory fit.

The old cleanup check saw MainPID0, failed unit state and empty cgroup but
the unit/group were still present, so it left success flags unset and
recorded failure. The authorized finalizer then unloaded the exact units but
exited1 at frozen helper line1006 because historical
`cleanup.allObservedOwnedCompileImagesExited` was undefined. No standard
`final.private.json` or `compile-result.private.json` exists. Those missing
receipts and failure outcomes were retained, not filled in or relabeled.

A separate owned read-only verifier subsequently observed both exact units
not-found/inactive/MainPID0/empty groups, both exact cgroup paths absent, and
all five unique recorded PID/starttime images (wrappers, main, launcher and
controller) absent. It rehashed15970 sealed and4980 source/cache/helper/copy
records stable at11:28:18.232Z. The supplemental receipt explicitly preserves
`CLEANUP_FAILED`, finalizer exit1 and compile failure. No original finalizer
rerun, original receipt rewrite or program mutation occurred. Native slot
release `msg_9da0cdff7d37` followed that exact verification before any
documentation/light work.

Partial files remain private and immutable:2,085 materialized files /
14,777,380 bytes (fingerprint
`cf356cd4df0e0c63f6b484c0aaa6c9db9006c2dfac32a27126250685a3ca02a9`),
eight dayjs bridge files /5,902 bytes
(`e541d13212c76cd2001b101803e4eed0ff607c6e7c6424825a4bcb126a7488ea`),
444 installed-CJS output/closure files /1,224,729 bytes
(`c068d6bd05b3ab18d750241c28a63e3a58b57e611d67079d0e79c0ff0334e2bf`).
These hashes use sorted `{file:relativeToAttempt,bytes,sha256}` arrays.
They bind partial intermediates, not a finished candidate namespace. Native,
output, jobs and phase-receipts directories stayed empty; no native link,
SystemJS conversion or Sass ran.

| R4 Receipt | SHA-256 |
| --- | --- |
| Preparation | `a25c3c51c5cfdea6483c319979566627b294a8e255520d1f4392db4d38581c15` |
| Build inputs | `84162fd9f4e9331295d5abc52d6e8b26e7deafc21c2d09de6b610bc10b3c9fe2` |
| Real completed graph | `7340e178a45b45bc6e0f1ce09f9021666bad024b322ac2fb29022d8cb6039efb` |
| Original controller failure | `6e35580693d7fd125b1132abf0eb89f6eb0844b3653c9afc4bd9bb90f6e87e00` |
| Unit log | `88e2c4ceaededf3e150805bf92e0558ccbe9fd36ecbcb16125ba9acc60a04c37` |
| Memory | `2f16507535c47d85c3417167b22d9284d3bcf895a11ed459d1a3ecc9887202a2` |
| Progress | `b63bca2aa8bb1234ba437b3d1ed8083385aaa329a33f951351fd683bd0e5e57e` |
| Isolation | `b3ded743b6d48e4b892d67aae1f02ad6237f9f7ca8ba187cd90ac0caebab3626` |
| Observed finalizer failure transcription | `1387d2e5961e0cc42cdd905a2f02186df4e3cd408e62a124dc002d1986cd4a8b` |
| Independent cleanup verifier | `68562fec9641331175438d0ee2e24cc6bb5397afd3b59b5d2c37b0ccd61b4799` |
| Supplemental exact cleanup | `7541b3bc2556a833604cfb694731964f468c7a3be3f7b9e57b9f44e1f6d7946f` |

Post-r4 tests add fixed-shard basis/hash/duplicate/completeness/substitution
contracts, tiny actual two-batch materialization and original maps, the
maintained discovery/public-export/real-dayjs-bridge/integration pipeline,
missing/
drifting output refusals, mocked delayed unload/group disappearance,
forced-stop/live-PID/inspection-error/exact-ENOENT cases, independent historical
missing-flag finalization, primary resource-error priority and immutable
success/failed receipts. Tests do not invoke host unit control or namespaces.
These contracts subsequently ran in r5 as described below.

### R5 Complete Audit and Native Child Resource Stop

Exactly one authorized r5 execute ran, followed only after its exit by the
authorized finalizer. The builder/test hashes above are the executed/reviewed
bytes; pre-run report/record were
`b380b9d46e8fc3742705828148116cec37b23dd98c0218c7c419ed014a03ee34` /
`1eb3f6d6b51d9f681b2ada4b650744d76c4f1ae57a6961e6482d545797af21b6`.
No program, cap, source or semantics changed during the run.

```sh
node --max-old-space-size=96 scripts/build-vue3-components-linked-candidate.mjs \
  --execute \
  --plan /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json \
  --reuse-cache /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-build-20261203-attempt-r3 \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r5
```

The execute command exited1. Only after that exit, this command ran and
exited0 for verified cleanup, with `compileAccepted:false`:

```sh
node --max-old-space-size=96 scripts/build-vue3-components-linked-candidate.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r5
```

Preparation ran11:55:37.839Z-11:55:38.298Z on December3,2026; the original
controller ran11:55:38.424Z-11:56:11.035Z. The full discovery has1,198 nodes /
3,329 edges /1,504 original resolutions /264 style roots and zero unknown
CJS boundaries. Public enumeration recorded194 expected names, fingerprint
`deaf63eb7c5fa02b72d97eba1ab28c988926ad11010012c77f0097cfa09fc863`.
This is an expected source inventory, not acceptance of emitted exports.

All seven scopes from the r4 table emitted real ESM/maps again. All45
32-record materialization batches completed, producing1,401 indexed module
records (914 runtime modules,264 empty extracted-style modules and223 real
bridge modules) plus19 metadata records. The56 successful phase receipts
cover discovery, public enumeration, seven scopes, integration,45 batches
and audit finalization. Exact original topology,38 providers,263 source
styles plus NProgress CSS, five known dynamic style targets and theme are
bound by the completed audit. The879 cached transforms were reused.

Sampled peaks were432,332 KiB discovery,372,032 KiB largest CJS bridge,
278,228 KiB integration and426,920 KiB largest materialization batch.
Audit-finalize sampled142,048 KiB; its final image receipt is142,052 KiB.
These establish successful prelink phases under448 MiB, not full linker fit.
Sampled aggregate peak530,724 KiB, compile cgroup peak451,698,688 bytes,
original controller cgroup peak51,793,920 bytes;1,562 samples and no cgroup
max/OOM/OOM-kill event or timeout. Linked-controller final VmHWM125,044 KiB
remained under160 MiB. The preparation image's observed159,628 KiB was before
final serialization and is not asserted as its complete peak.

The real direct native esbuild process started, then the unchanged monitor
reported `Owned process RSS/VmHWM bound: 3042245`. Its last persisted
**nonviolating** sample was236,048 KiB; the child limit is262,144 KiB. The
monitor did not serialize the violating observation, so its exact value is
unknown. The systemd waiter closed with255/null direct signal; the unit
reported SIGKILL/status9. No final native-process, native-result or
compile-result receipt exists, and native/output/jobs are empty. No
conversion or Sass ran. The retained html2canvas duplicate-case warning
(case22 at materialized lines5278/5280) is not identified as the stop cause.

The original controller retains `CLEANUP_FAILED`, derivative
`NATIVE_EXIT_WITHOUT_RECEIPT` at phase`link`, the actual monitor error and its
immediate unload/group-absence assertion failure. The linked report gives
the resource violation priority and status
`COMPILE_FAILED_CLEANUP_VERIFIED`; none of those original fields was rewritten.
The finalizer ran11:56:27.877Z-11:56:29.089Z and independently observed both
exact units not-found/inactive/MainPID0/empty groups, both cgroup paths absent,
and all six unique recorded PID/starttime images absent (two wrappers, main,
native child, controller and launcher). It rehashed15,970 dependency/tool and
4,980 source/cache/helper/copy records stable. Native slot release
`msg_12bf1b642475` preceded documentation/light work. Finalizer0 and not-found
unit defaults prove cleanup only; original `compileStatus:CLEANUP_FAILED`
and false acceptance remain.

| R5 Receipt | SHA-256 |
| --- | --- |
| Preparation | `7a8b05dc5194995e101c141995e443753605c8c154ed8c8d03fe22203e45427a` |
| Build inputs | `14a225d03b118db91a78459a06ff45ee95bad97b9763165b92a5f099b06caa4e` |
| Discovery plan | `1edf7b6041d1bcf481d3d41f74e9019b0b0d394c8c978d5b1263260beace9741` |
| Public-name plan | `0854d87d2ce0c43322c2476100333a577c7c54eef3b6ea4042ab6a0ba0dbf4f3` |
| Integration plan | `84616e3f443eacc6673b92f8ccf221bab0874cdc64d8afbd73fad76d41b3f641` |
| Complete audit plan | `cd38ec4ab5109d1fa862e0ababa0108cda0687fef9a3e09843f40bd511ca7567` |
| Original controller failure | `d4a30749dfca42bcf3457dbe5372ef5aedcae74af90c6a26f7705e1071c36212` |
| Independent linked controller | `733d984d61395d678487d6463c4307f48964052ad20f0752d93484b1f4e49ff4` |
| Final cleanup | `2567535691091833ed67ee5f4d015206001afa564126b58570eb4cba915c31dd` |
| Native warning log | `a600232b0a2d66c819dfc96ff54d0de3736178a513d9dece9290e7d9ff8c37d3` |
| Memory | `41135edec063d035ff0f0e632ab6217f99776a06509e3b6bd12f3494dc85b64f` |
| Progress | `f59ea3cfbd9723bc8dfe804d51439a7a17bd701b4f76dbbcdb6ac0709a7c96d6` |

Read-only post-run validation rechecked checkpoint bindings and every indexed
materialized code/map hash. Inventory fingerprints below use sorted
`{file:relativeToAttempt,bytes,sha256}` rows with `SHA256(JSON.stringify(rows))`.
Materialized files:2,557 /18,577,777 bytes /
`59222fb0c6f5bf51995dc07908b687ebdd8486ac4b42f16f40603c6d47b55395`.
All56 checkpoint files:
`a59d8133ab7630e22d955ecbf0ce49da271d2be191cb327e3d509057bc01edcc`;
220 record shards:
`9fed6e3380a1e5912eadecee9772e3bfde461b61ba6c69e4fd1f13a0dbc1a91f`.
These bind retained intermediates, not an accepted candidate.

Post-r5 light verification reran the same51 checks with51 passes /zero
failures or skips in5,171 ms; the final reported test-image VmHWM was365,328
KiB. Syntax, JSON, owned-file whitespace and `git diff --check` passed.
Read-only archive verification matched79 pinned receipts across r1-r5 and all
retained executed programs; current builder/test bytes stayed unchanged.
No light fixture roots remain. These checks did not execute a namespace,
native esbuild, full graph, server or browser, or test the proposal below.

## 待决策/阻塞

### Module-Preserving Proposal

Design only; no new implementation, tiny semantic test, native prerequisite
or full retry has run or been granted. Do not repeat the identical whole-graph
link or raise caps. Proposed private policy changes output layout and disables
whole-graph tree shaking; it does not assert legacy CLI equivalence.

1. Validate r5's exact executed builder, r11/cache basis,56 checkpoints, every
   shard/record/index and original/materialized/map/metadata hash, including
   complete unique1,401+19 indexes. Copy verified outputs to one fresh exclusive
   attempt without mutating r5 or replaying879 transforms /45 batches. Preserve
   relative paths and original source-map sources; structured import redirection
   uses the original pnpm identity mapping, not resolution from a new location.
2. Build an injective output table: each materialized relative path maps to
   `output/modules/<same-relative-path>.system.js`, retaining its old extension
   to prevent `.ts`/`.js` collisions. Convert every indexed module once,
   including264 real empty style modules and223 real bridge modules. The public
   entry is the converted original barrel itself, not a fabricated194-export
   wrapper. No duplicate shared module or CJS facade is created.
3. Replace global linking with one target-lowering transform for each of the
   1,137 runtime/bridge modules, followed by a fresh pinned Rollup SystemJS
   image for each of all1,401 modules. The pinned native esbuild transform is
   **nonbundling**, with tree shaking disabled, the unchanged browser target
   and exact incoming map chains;264 empty style modules need no native
   lowering. Rollup loads only the selected module and its actual map when
   present, with strict entry signatures and tree shaking disabled. Empty
   extracted styles retain real empty modules; their CSS map proof is separate.
   Internal imports are deferred graph links to exact
   planned output files, separately classified from the exact38 providers.
   Every final static/re-export/literal-dynamic reference must resolve to its
   unique successfully emitted file or exact original provider ID. Missing
   targets, private IDs and residual unshadowed require fail closed.
4. Compare the real transformed ESM export graph with the real converted
   `System.register` graph: local binding origins, alias/default/namespace
   re-exports, transitive stars, cycles and ambiguity resolution. Require the
   actual barrel's complete194 names and identical binding provenance; a name
   count or `IBizVue3` smoke check is insufficient. External-star conversion
   can differ when modules are processed independently: tiny ambiguity/diamond/
   cycle fixtures must establish pinned behavior first. If it disagrees,
   refuse this design for review rather than add guessed wrapper exports or
   silently weaken comparison. Unchanged CJS facades/shared helpers retain
   single identity, default semantics and initialization side effects.
5. Before large implementation, add tiny baseline-vs-module-preserving real
   Rollup fixtures for cyclic live updates, diamond stars/same-origin dedup/
   ambiguous-name omission/explicit override, static initialization trace,
   shared static+literal-dynamic identity and dynamic cross-cycle loading.
   Use the already owned controlled System.register loader with explicit
   link/evaluate/execute-once assertions; r11 has no sealed SystemJS loader.
   Compare all namespaces/values/errors/traces against the linked baseline,
   without module-export mocks or fallback defaults. Include a real installed
   CJS prepass with shared facades, side effects, default identity, Unicode and
   exact original line/content map chains; missing/duplicate output negative
   controls; and ordered CSS/theme/dynamic-style manifest reuse. These are
   planned tests, not new evidence or browser-loader acceptance.

Keep160+576+32/768 MiB, main256 heap/RSS448, child128 heap/RSS256, one sequential
child,570/580/590-second deadlines, private read-only isolation, bounded disk
shards and exact independent cleanup. Conversion jobs execve between modules;
never retain a whole-graph linker AST or overlap transforms. The largest
selected input remains896,114-byte XLSX; its single-module transform/conversion
fit and the total1,401-image elapsed/output budget are unmeasured gates.
Stop on the first limit or semantic failure with partial receipts; no batching
of many ASTs or silent deadline/cap increase is proposed.

Existing eager literal-style traversal remains the intentional private policy:
all264 roots/theme and nested Sass in place, including five dynamic targets.
No Sass/native SystemJS output exists yet. Runtime providers, browser SystemJS
integration, Monaco/AMap/login assets, notices and served-byte selection remain
open. The next decision is review of this design and its tiny fixture scope,
not approval of a full attempt or deployment. No parent state is closed.
