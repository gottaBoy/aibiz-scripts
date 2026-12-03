# L02 Private Shared Components Build

Result: **PREPASS_PROVEN_FULL_LINK_HEAP_BLOCKED_LINKER_REVIEW_REQUIRED**.
Three separately authorized full candidate attempts ran. None produced a
final SystemJS/CSS collection. All attempts are immutable; compilation,
namespace selection, release and parent gates remain open.

## 手册要求

Preserve the original application/component namespace, source/model semantics,
English/Chinese and Unicode values, and reproducible generated inputs.
Source existence and an isolated compile do not establish actual served bytes,
browser behavior or a complete business capability. Shared dist/node_modules,
services, source catalogs, locks and prior evidence remain untouched.

## 本地实现观察

The maintained builder is
`scripts/build-vue3-components-runtime-candidate.mjs`.
It copies itself, the frozen r11 plan and exact immutable source inputs into a
fresh private directory. It invokes the real pinned Rollup/node-resolve/
CommonJS/JSON implementations, direct native esbuild per module, bounded
Node/Babel JSX children, and a bounded Node/Sass adapter for the original SCSS
plugin and theme prefix. It never calls the package CLI, minifier, watcher or
declaration/full-package build.

The immutable basis remains ibiz-app-hub
`fc676e034f83bf680aae79f5d7eed8bbcb6ee41f`, original
`components/ibiz-next-vue3/src/index.ts`, with all 38 exact external strings.
The r11 raw plan is bound to
`b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc`;
source fingerprint:
`03a99b1a98b0d6197af0efb32ce932c1f693e87ae412b6914c943391d7c8d627`.
The frozen planner SHA-256 remains
`90cd547ea9c234fff0e6de1a98c09f58bbc27ecdfcc8ef23fbf14a47c6eefc9e`.
All 1,165 source/style/theme/config/package/lock/license/patch blobs are
exported by exact Git object hash. No dirty overlay or fake exports are used.
The private component node_modules link resolves to existing read-only inputs.

The compile-readable inputs of the already selected r11 package scopes are
sealed before compilation, with fixed file/byte bounds. This is not another
open-ended discovery scan. Full frozen tool/Monaco inventories remain pinned;
non-tool scopes include code, metadata, styles and notices, excluding source
maps/declarations/unneeded images. A read of an unsealed file fails closed.
There are 15,970 sealed files / 232,908,548 bytes, fingerprint
`d836e616a7a45de0b227f5799b6f29cf82a479b3e56978c4b81b4a8b73f94e92`.
The one r11 unresolved required edge, `@babel/compat-data`, resolves through its
real exported plugins subpath from the recorded declaring Babel tool:
version 7.23.2, matching the exact application-lock dependency reference.
Its manifest SHA-256 is
`414cb1489b68a0820a97a0097fe8045be77253999d1d355de3a8062c2e60e600`.
This is application-lock byte evidence, not an immutable component-lock claim.

Actual selected node-resolve/CommonJS/JSON package paths carry Rollup 4.44.1
peer suffixes. Their exact paths and manifests, source/module/tool reads,
resolution choices and child command/exit receipts stay private. The r11 peer
variants and other release unknowns are retained, rather than converted into
authenticity or license verdicts.

### Isolation and Budget

Preparation Node uses heap 96 MiB and checks its current-image VmHWM <=192 MiB.
Before compilation it replaces itself with systemd-run, avoiding a waiting
uncapped Node. The systemd controller has a hard **160 MiB**, swap-zero cgroup;
the compile unit has a hard **576 MiB**, swap-zero cgroup. The remaining
32 MiB reserves the outer native launcher, whose actual image is monitored.
The combined budget stays <=768 MiB.

The compile unit runs bubblewrap with a read-only host root and only the exact
fresh private output writable, separate user/mount/PID/network namespaces,
private proc/dev, no capabilities and a clean environment. `/run` and `/tmp`
are masked read-only; temporary files stay under the private output.
The existing hash-pinned seccomp wrapper denies sockets and is inherited by
children. Namespace-local procfs verifies only loopback and no external route.
No external or shared HTTP request is made.

The outer controller must verify actual `memory.max=603979776` and
`memory.swap.max=0` before releasing the compile gate. It samples exact owned
cgroup PIDs/start ticks/executable/RSS/VmHWM every 20 ms and enforces main
heap256/RSS448 MiB, one child heap128/RSS256 MiB, each process <=512 MiB,
and aggregate <=768 MiB. Unexpected tool spawn/Worker calls are rejected.
The cgroup hard limit covers allocation between samples; per-image peaks are
sampled, not a claim of continuous observation. The total controller deadline
is 590 seconds, with systemd hard runtime limits and exact unit cleanup.

## 当前版本验收证据

### Retained Preparation and Preflight Results

| Private Label | Outcome | Compiler Executed |
| --- | --- | --- |
| `preflight-r1` | Initial broad sealing hit the existing 20,000-file cap; no unit started | No |
| `preflight-r2` | Supplemental Babel edge initially consulted component lock instead of its recorded application lock; rejected before unit start | No |
| `preflight-r3` | Namespace check used host-mounted sysfs interface names; rejected before compile gate | No |
| `preflight-r4` | Real kernel limits, read-only root, private output, separate namespaces, seccomp and exact cleanup passed | No |
| `attempt-r1` | Original-entry full attempt failed on extensionless TSX resolution | Yes |
| `attempt-r2` | Reviewed TSX executor reached main V8 heap exhaustion | Yes |
| `attempt-r3` | Complete source prepass passed; fresh full Rollup linker reached V8 heap exhaustion | Yes |

All directories use the prefix
`.artifacts/l02-shared-components-build-20261203-`.
No failed receipt was overwritten. Sysfs observation was corrected to
namespace-local `/proc/net/dev`; no network isolation requirement was removed.
Preparation sealing was narrowed, not allowed to exceed its cap.

### One Full Candidate Attempt

Executed command:

```sh
node --max-old-space-size=96 scripts/build-vue3-components-runtime-candidate.mjs \
  --execute \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-build-20261203-attempt-r1
```

Executed builder SHA-256:
`21c972ceb2517d328c544a2e6ea90b88b8b584f1fffa3e1b75e7a7c148a55369`.
Its private copy remains unchanged. This attempt used the original
node-resolve extensions `.cjs,.mjs,.js,.ts`, with `browser:false`.
The first real compile error was:

```text
UNRESOLVED_IMPORT: ./action-toolbar/action-toolbar
from components/ibiz-next-vue3/src/common/index.ts
```

The exact pinned target is `action-toolbar.tsx`. There was no extension
substitution, externalization or stub export to hide the failure.
The early compile receipt recorded 40 resolution events, 26 module-hook rows
(13 unique files), 54 used tool inputs and five completed transforms.
Rollup had already queued more transforms; the old executor did not cancel
and drain them before writing its failure receipt. In total, **481 sequential
native esbuild invocations** have individual close receipts, all exit0 with
no signal/timeout. Their 962 cache code/map files total 2,439,918 bytes,
fingerprint
`57f75279486f4e8b6e52fbe2505d61ad73189b5139d6ea4dd8213c8af87ba367`.
These cache files are partial intermediates, not a linked namespace candidate.
Babel JSX and Sass compilation were not reached, and full type-erasure/import/
export/CSS parity is unproven.

The old controller also observed the compile cgroup disappear after service
exit before systemd-run's close notification. Its primary failure field
contains that ENOENT; the separate compile receipt preserves the actual
resolver failure. Both are retained. The final source repairs their diagnostic
ordering without rewriting either receipt.

Measured evidence: 328 monitor samples, 192 observed process images; main
outer-observed VmHWM **415,584 KiB**, sampled esbuild-image VmHWM maximum
**65,616 KiB**, controller VmHWM **71,284 KiB**, sampled aggregate RSS maximum
**574,392 KiB**. The retained compile-cgroup peak is **404,090,880 bytes**;
controller peak **29,765,632 bytes**; retained memory events show zero max/OOM/
OOM-kill events. Very short children may exit between samples. The old inner
receipt's 110,832 KiB image was captured before queued work drained and is not
the final main peak. The removed cgroup has no final post-exit memory reading.
No resource exceedance, deadline expiry or forced child termination was observed.

The full attempt exited nonzero after about 7.7 seconds of controller runtime.
The output directory is empty. Module fingerprint:
`71b074b1269c7ec27391d5a57715188409623997a07f670b5a36e006f38e4462`;
resolution fingerprint:
`3bff9d509dbae40fa2817efd2424d06012413583cd4af790b4efeeb43ae73195`;
used-tool input fingerprint:
`68f417d75b9e15741245e962162cdc30719cb0e6a46c0f40fefaf39c0a038cc6`.
Output and output-import/export arrays are empty, whose JSON-array hash is
`4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945`.
This empty-set hash is not successful output/CSS evidence.

Finalization checked both exact units `MainPID=0`, inactive/not-found, empty
ControlGroup, cgroups absent, and every observed PID/start-tick image exited.
The build waiter closed. Source and all 15,970 sealed files plus Node/guard
rehash unchanged. The native slot was explicitly released before light work.

### Reviewed TSX Repair and Attempt-r2

The coordinator approved only appending `.tsx` after the original four
resolver extensions. The final executor preserves `browser:false`, the
38 exact external strings, original entry/source/export semantics and budgets.
Real pinned Rollup/node-resolve light fixtures verify relative, literal-dynamic
and directory `.tsx` resolution; a simultaneous `.ts`/`.tsx` fixture verifies
that original `.ts` precedence wins. These fixtures contain JS-valid bodies
and prove resolution, not JSX rendering/transformation.

The current executor aborts queued transforms on graph failure, waits for the
active child and drains the queue before the final receipt. A targeted helper
classifies ENOENT only for the exact compile cgroup's known files and only
after confirmed MainPID0/inactive-or-failed. Active units, missing/failed unit
inspection, non-ENOENT and unrelated `/proc`/cgroup errors remain failures.
Primary native compile errors are retained alongside monitor failures.
The coordinator granted exactly one fresh attempt-r2 after independent static
review. It ran with the hashes below and the same command shape, output ending
in `attempt-r2`; no source/config/budget changed during execution.

Attempt-r2 executed builder SHA-256:
`d953d730ddf267bc5009e4973c22ca655ce14e7999b1d84e673ee7cab7776fa9`.
Attempt-r2 reviewed test SHA-256:
`82c0d949edc1930ee64cf62aaf04ea310a080a61d88c5c7cf1654a914e99af2d`.
Focused plus manual contracts pass **24/24** with Node heap128; syntax and
diff/whitespace checks pass. Frozen L02 closure files and production source
bytes remain unchanged.

Attempt-r2 ran from 2026-12-03T07:46:36.055Z to 07:47:37.175Z. The first fatal
native log diagnostic is **Reached heap limit / JavaScript heap out of memory**,
in the main namespace PID2 after a GC near 252 MiB. The compile unit reports
exit134, no outer signal and no timeout. No `compile-result.private.json`
could be written after the V8 abort. This is main heap exhaustion, not kernel
cgroup OOM: retained `memory.events` has zero max/OOM/OOM-kill events.
The systemd text “Memory peak: 5.8M” is not the measured compile peak.

There are 516 completed direct esbuild close receipts and 161 completed
Node/Babel close/job receipts, all exit0/ok without signal/timeout. Source maps
and JSX transforms therefore ran for that partial graph; Sass and final
link/output verification were not reached. There are 1,034 esbuild cache files
/5,502,546 bytes, fingerprint
`d1467e52f30d6a09bace0fdd9caccbddee2f2ab1fa2e46ae0e0dc9b707e55ed8`,
and 322 Babel output/map files /3,879,012 bytes, fingerprint
`20f8a50ed6d38e9916d3ef77be0eeda0141d9301aef66f61d1becdb74b0b2672`.
Counts of output pairs and closed processes differ at abort; no completeness
claim is made. The final output directory is empty. Full module/resolution/
used-tool/output/export/CSS fingerprints are unavailable, rather than zero-pass
receipts. The input manifest and individual transform receipts remain pinned.

Attempt-r2 has 2,984 monitor samples and 373 observed process images. Actual
main VmHWM is **423,144 KiB**, largest observed transform **151,480 KiB**,
controller **73,272 KiB**, sampled aggregate RSS **642,036 KiB**; retained
compile-cgroup peak **542,298,112 bytes**, controller peak **32,694,272 bytes**.
Both swap limits remained0; no cap/deadline was raised.
The specific cgroup-removal helper correctly recorded the failed/zero-MainPID
unit after exit without replacing the native heap failure with ENOENT.

The authorized post-exit finalizer passed: both units not-found/MainPID0/empty
ControlGroup, both cgroups absent, all observed PID/starttime images exited,
waiter closed, all 15,970 sealed and 1,165 source inputs plus Node/guard stable.
The slot was released immediately, before any documentation or static redesign.
Attempt-r2 native log SHA-256:
`5131336f1ed194bfa470a587ca33550539d0e346e2b349e880b19db535414411`;
controller receipt:
`ac28505964305ede652f768022798665bcd0e68c34d113139579096422351d53`;
final cleanup:
`a6cf710dbacc0f2ab66a7da7f805ddf268dbdf736660658d737080f3662606ad`.

## 待决策/阻塞

### Static Phased Executor

The current executor implements a bounded source prepass before Rollup loads.
It walks the same pinned 879-module upper bound with one awaited operation at a
time: direct esbuild, then a heap128 Babel child for TSX/JSX after esbuild exits.
Every module commits code and source-map byte hashes, input/builder/config
identity and child-receipt hashes to private disk. Full child diagnostics stay
on disk. The prepass retains only counts and compact cache-index rows, rather
than queued module closures, code/map strings and full child diagnostics.
A failed transform cannot commit its module cache record.

After the complete prepass receipt and index are written, the main process
uses `execve` to replace its image with a fresh heap256 linking phase in the
same owned cgroup/namespace. No second main process overlaps. Linking verifies
each requested code/map cache record against the source/builder hashes and
uses the actual original-entry Rollup resolver/CommonJS/JSON graph. It does
not spawn esbuild/Babel or silently fill a missing cache entry. Tool entry
metadata is retained compactly in the build manifest, avoiding repeated
parsing of the 4 MiB r11 analysis during tool loading. Sass remains a sequential
heap128 child when the real SCSS plugin reaches style generation, with maps
and theme injection preserved.

The phase change preserves original entry/all public exports, exact38
externals, `browser:false`, the reviewed TSX append, code-generation target,
ion-* predicate, styles and source maps. It does not split the namespace,
externalize additional packages, omit components or reuse old served CSS.
The cgroup/heap/RSS/child/deadline budgets remain unchanged. All package/source
sealing stays within the same r11 scopes; no inventory expansion occurred.

A bounded JSONL progress stream records phase, completed module, file identity
and main heap/RSS/VmHWM. The controller records executable-image phase changes
and reads only the bounded tail. On native exit without a final compile
receipt, a V8 heap diagnostic and last observed phase are retained explicitly.
Partial progress lines and unrelated cgroup/process ENOENT cannot become a
successful compile.

Attempt-r3 executed phased builder SHA-256:
`d94093d3dee7a96c7c13e580ad569b5c14365615d110539e76ec54b08f2295ba`.
Its reviewed test SHA-256:
`639ae3ed444677b19c09db96a18d07a2eadd269cd1fd1b8629fe176b43604cff`.
Focused/manual checks pass **28/28**. New small tests exercise the actual
module-cache orchestration with a controlled transform adapter, paired
code/map/Unicode byte integrity, stale cache rejection, failed-module refusal,
lazy one-payload scheduling, and bounded/partial phase diagnostics. They are
tool contracts, not native esbuild/Babel acceptance or memory measurements.
The prior real-resolver cases and all existing safety/error cases still pass.
This static revision was subsequently reviewed and authorized for attempt-r3.

### Attempt-r3 Measured Result

The exact authorized command used the same heap96 launcher and fresh output
suffix `attempt-r3`, followed only after exit by the approved finalizer.
Controller runtime was 2026-12-03T08:05:45.171Z to 08:07:27.864Z.
The source prepass completed **879/879** modules: 879 direct native esbuild
processes and 296 bounded Babel processes/job receipts, all closed exit0/ok
without signal or timeout. Final prepass current-image VmHWM is **94,440 KiB**;
the outer sampled phase maximum is **95,852 KiB**. The complete 441,687-byte
source-cache index SHA-256 is
`f2dbd319b15d964340d5f6baa1af404795bc79fc38ea7739858ec47e4665195f`.
The 3,229 cache files total 15,676,001 bytes, fingerprint
`71ad165f09dede05c01652df2d422649dea08d0b33bd04d8a61d87eed379fcbd`.
The 879 selected final code files total 2,999,045 bytes; maps total 6,331,871
bytes, including 3,463,891 embedded source bytes.

The same observed host PID2463937/start-ticks96652321 entered bootstrap,
source-prepass and link images. After execve, link started at about18.3 MiB
heap /72.7 MiB RSS. Thus complete source transformation and actual fresh-image
replacement are proven for these inputs; no second main image overlapped.

The fresh Rollup linker still exhausted its heap. Its first native fatal is:

```text
Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory
```

The link phase abort occurred about3 seconds after linking started, exit134,
no outer signal/timeout and no final compile-result. Last progress was800
cached source loads, heap262,985,320 bytes. Heap-used samples at20/200/400/
600/800 loads were41,551,072 /75,956,432 /131,461,896 /217,292,768 /
262,985,320 bytes. The full graph with this configured Rollup process does not
fit the 256 MiB V8 budget. These observations do not establish a theoretical
heap floor for every possible linker or prove that metadata/maps can be
discarded safely. The cached code/map byte sizes alone do not measure AST or
Rollup/plugin retention.

Link current-image sampled VmHWM was **430,712 KiB**; largest transform
**150,344 KiB**; controller **76,588 KiB**; sampled aggregate **517,160 KiB**.
Retained compile-cgroup peak is **493,449,216 bytes**, controller peak
**37,568,512 bytes**; 5,054 samples /578 image records. Retained max/OOM/
OOM-kill events remain0 and swap0. The systemd “Memory peak: 1.1M” summary is
not the compile peak. Different failed phases are not a successful build
benchmark or a guarantee that a new linker will fit.

The old matcher recognized only “Reached heap limit”, so the immutable r3
controller receipt says `NATIVE_EXIT_WITHOUT_RECEIPT`, phase `link`. The native
log retains the exact fatal above. The current small diagnostic repair matches
both variants and tests the exact r3 wording; it does not rewrite the receipt
or change the linker. No final output/CSS exists, Sass/output verification was
not reached, and full module/import/export/output fingerprints remain unavailable.

All exact units/cgroups/PID-starttime images exited and the finalizer rehashed
every sealed/source/Node/guard input unchanged. Slot release preceded log
analysis and documentation. Cleanup's not-found unit `Result=success` and
`MemoryMax=infinity` values are default cleanup metadata; actual compile
exit134 and the original hard caps remain failed/bounded as recorded.

| r3 Receipt | SHA-256 |
| --- | --- |
| Source prepass result | `f594f4d8fc5275434ad1b48295636f11db1d0bd12c46f13017644a8b524f21d8` |
| Controller | `ae4f880d4f136b06215831b63b1b8fb9a3a742d11803b046638b9969f7f4eb8b` |
| Native log | `4216eb961a547a96974dbeb8a07e125c3ddc85d30bdb9e8e7c72dadbfa890263` |
| Final cleanup | `294aea21528302031168c3b741a60407808b98a7c96bbf0e50eb736a77ab995e` |

Current diagnostic-only builder SHA-256:
`6b3e1ffa7afae22e88fafa62be767964b776015f8de9100ce7de5990f289fc14`.
Current test SHA-256:
`f9cb097a261befbb451210fdac04c0afd063fd0eda9108601034571f8dbfa625`.
All28 focused/manual tests still pass. This current matcher revision has not
run another prepass or candidate.

### Next Review Gate

No additional compile/preflight/server/browser/JVM is authorized by this
report. Repeating the same full Rollup graph is not proposed. The historical
executed second-attempt command was:

```sh
node --max-old-space-size=96 scripts/build-vue3-components-runtime-candidate.mjs \
  --execute \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-build-20261203-attempt-r2
node --max-old-space-size=96 scripts/build-vue3-components-runtime-candidate.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-build-20261203-attempt-r2
```

The second command is a light post-exit identity/input/cleanup check, not a
retry. A failed candidate remains failed and cannot select a namespace.
The third attempt used `attempt-r3` in those two commands. Do not reuse prior
outputs or run a preflight/full graph silently.
Further resolver/transform/style/drift/resource failures are compile blockers.
The r11 authentication/license notices, remote AMap/Monaco assets, external
providers and two login image URLs remain open release/browser gates; their
source values are preserved and they alone do not forbid a private compile.
A successful later compile still requires complete output/import/export/CSS/
asset review before any source-server selection. Shared deployment, HTTP/
browser acceptance and all parent closures remain false.

### Smallest Proposed Linker Architecture

Decision requested before implementation: use the already pinned native
esbuild CLI to link the complete verified JS cache to real ESM output modules,
then run small sequential Rollup ESM-to-SystemJS conversions on those actual
modules. No new tool/package, service-mode esbuild or budget increase is
proposed. A single native linker is replaced before each converter image;
main heap256/RSS448, one heap128/RSS256 child and the original cgroups/deadline
remain hard requirements. Native-link memory is unknown until measured.

This changes the linking engine and CJS optimization, so it is a semantic
review gate, not a transparent implementation detail. A Rollup segmented
graph is not proposed without an existing proven mechanism that avoids loading
the full graph; `manualChunks`/`preserveModules` still require graph loading
and are not evidence of a lower heap requirement.

The bounded design would materialize a private derivative tree from the
verified code/map pairs at their original module paths, retaining the original
index and all actual exports. Source maps must be composed with correct source
roots/contents, not dropped. Actual node-resolve `browser:false`, extension
precedence, main fields and ordered export conditions are the reference;
native CLI browser defaults must not replace them. If CLI options cannot
reproduce a resolution, fail that input and review a precise adapter decision.
Do not choose arbitrary externals to bypass it.

Native ESM outputs must include real literal-dynamic chunks and a metafile.
Conversion may leave only the38 provider names and exact, hash-pinned owned
chunk paths as imports. Every internal reference must name another emitted,
converted owned module; no hand-written export list or empty component.
Reference rewriting and maps must preserve live bindings and cycles.
CSS extraction is a separate unresolved design detail: use the pinned
SCSS/Sass/theme behavior on the actually reachable style graph, preserving
ordering and emitted maps/assets. A style-only transformed module is valid
only after its real CSS is extracted; no `empty` loader may silently discard
SCSS or borrow an old stylesheet.

The next bounded slice should be only small real parity fixtures, under the
same isolation/budget contract, before implementing or running the full
candidate. Compare the current actual node-resolve/CommonJS/JSON/Rollup
reference with native-ESM-plus-SystemJS on:

- Ordered import/require/production/default conditions, browser alias refusal,
  exact external subpaths, `.ts` before `.tsx` and directory resolution.
- CJS `module.exports`, named/default/`__esModule` interop, literal require,
  unsupported dynamic require rejection, JSON named/default identity.
- Reexports/ambiguous star exports, mutable live bindings, ESM/CJS cycles,
  side-effect order and a real literal dynamic-import chunk.
- Unicode/ion JSX cached code, original export names, source-map original
  positions/contents and CSS ordering/theme/URL preservation.

Both resolution choices and actual runtime results must agree; missing input,
unsupported parity or unresolved final imports is a failure. These fixtures
would establish only their contracts, not the879-module candidate. No such
new-engine fixture runner or linker has been implemented or executed yet.
