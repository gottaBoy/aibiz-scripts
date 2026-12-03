# L02 Small Linker Parity Investigation

Result: **R4_SUPPORTED_OWNED_CJS_MEASURED_FAILURES_RETAINED**.
Four separately authorized tiny native batches ran. R4 has16 raw MATCH rows,
two expected refusals and three route failures. Actual-default provider and
owned-cycle bridge cases now run through native linking and SystemJS
conversion; missing-default controls and retained try/require remain failures.
Separate deterministic style agreement does not erase legacy ordering
incompatibility. No production linker is approved.
The completed closure/build delivery, all three prior full attempts and this
probe's r1-r4 receipts remain immutable.

## 手册要求

Source, generated output and actual runtime evidence must be distinguished.
Preserve the original entry/public names, provider identities, side effects,
maps, CSS/theme and Unicode. Controlled fixture execution is not browser,
shared SystemJS-provider, application or business acceptance. No full
879-module replay, production linker, source server or namespace selection is
part of this investigation.

## 本地实现观察

`scripts/probe-vue3-linker-parity.mjs` compares the actual pinned
Rollup4.44.1/node-resolve15.3.1/CommonJS25.0.8/JSON6.1.0 baseline with native
esbuild0.24.2 ESM linking and small per-real-output-chunk Rollup SystemJS
conversions. Both routes consume the same source bodies and pinned esbuild/
Vue JSX/Babel transforms, targets and ion-* predicate.

The probe selects 3,021 files /36,884,281 bytes from118 existing package scopes
already sealed in the immutable r3 build input manifest. No inventory is
expanded. It pins Node, the native esbuild executable and the existing
seccomp guard by exact bytes, and exports only ten immutable inputs from
ibiz-app-hub `fc676e034f83bf680aae79f5d7eed8bbcb6ee41f`: the nine theme files
and real `filter-tree.scss`. R1 authored49 fixture inputs /8,342 bytes,
including that copied SCSS input. The real pinned
`@babel/runtime@7.28.4/helpers/esm/typeof.js` is used in the CJS/JSON case;
no application is imported.

The controlled loader executes the real generated `System.register`
declarations, setters, dependency graphs, live export updates and literal
dynamic imports. Each route gets its own context/trace and an explicit fixture
`vue` namespace. Missing modules, duplicate registrations and undeclared
provider strings are errors. This is a fixture interpreter of a defined
System.register slice, not proof of the deployed loader, DOM/Vue renderer or
shared provider versions.

The namespace/cgroup mechanism reuses the frozen builder's verified helpers.
Host root is read-only except the exact private output; user/mount/PID/network
namespaces are private, procfs shows only loopback/no external route, and the
socket-denying seccomp guard is inherited. Hard limits remain controller160
MiB +compile576 MiB +launcher reserve32 MiB /aggregate768 MiB, swap0,
main heap256/RSS448 MiB, one child heap128/RSS256 MiB, every process<=512 MiB.
The batch timer is150 seconds, compile hard runtime150 and controller170,
below the requested180-second boundary. Exact owned cgroup PIDs/starttime/
executable/RSS/VmHWM are sampled every20 ms; worker/tool-spawn APIs are denied.
No server, browser, JVM, install, network request or shared write runs.

## 当前版本验收证据

Executed once:

```sh
node --max-old-space-size=96 scripts/probe-vue3-linker-parity.mjs \
  --execute \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-linker-parity-20261203-r1
node --max-old-space-size=96 scripts/probe-vue3-linker-parity.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-linker-parity-20261203-r1
```

Executed runner SHA-256:
`2a9ec868145485014f79993402b2fe1048e181a1a901f796a0bd32a293d1cbdb`;
reviewed light test:
`94b8ed2d80908b9c9a268dd7f8e51f801d2de92f971b83706531dc61c7cb6fe1`.
R1 ran from2026-12-03T08:35:12.364Z to08:35:14.281Z, exited1 for recorded
blockers, with no timeout/signal. Its18 pre-run light/manual checks passed.
An earlier light selection test exposed a missing `root` field on an already
sealed supplemental Babel manifest; normalization was repaired before this
batch, without adding inputs or starting a failed native setup.

### Measured Results and Limits

| Case | R1 Observation |
| --- | --- |
| Ordered conditions | Real mismatch: baseline selected `import.js`/`import`; native explicitly selected `production.js`/`production-first` |
| Import vs require | The separate fixture-kind package selected `import.js` and `require.cjs` correctly in both routes |
| Browser string/object | Both `browser:false` routes selected `module.js`, not browser alternatives |
| TS/TSX/directory | Real outputs generated, but owned-chunk metadata validation blocked execution; incomplete |
| CJS mutable/default/named +JSON | Both observed count0->1/default count1, JSON named/default identity and Unicode, typeof(symbol) |
| Live ESM/cycle/star | Both yielded value1->2, peerB2, matching eight exports and omitted conflicting star export; source-cycle/namespace warnings retained |
| Side effects | Both traces were shared,left:1,right:1,entry |
| Literal dynamic chunks | Real multiple outputs generated, but metadata validation/conversion blocked execution; incomplete |
| Provider/ion/Unicode/map | Both execution values/provider identity/ion tag agree; suffix-only map check falsely accepted a wrong source root |
| Exact provider subpath | Baseline bundled `vue/private-fixture`; native prefix externalization was rejected before final conversion/execution |
| Real SCSS | Baseline compiled real filter+fixture with theme; alternative hit copied read-only file EACCES before Sass, so CSS parity is unproven |

The raw r1 receipt reports five `MATCH`, one `MISMATCH` and four
`ROUTE_FAILURE` rows. The provider/map row's raw MATCH is preserved, but its
canonical map-origin acceptance is withdrawn: line/contents marker and basename
are insufficient. Baseline mapped to the original source; alternative's source
path incorrectly included `materialized/home/.../source/entry.tsx`.
Thus the five raw matches do not establish five fully proven feature groups.

The pinned resolver source explicitly uses base conditions default/module and
then import or require, plus explicitly supplied exportConditions; its version
does not automatically add production from NODE_ENV. R1's native
`--conditions=module,production` was a probe mistake, not baseline behavior.
The native `--external:vue` rule also matches subpaths, so it cannot implement
the original exact38 policy without an explicit adapter. Neither difference
was hidden by changing the baseline or injecting a provider.

Baseline CSS:4,116 bytes,
`9d2074a9ffb25936eb85511bb8bef2cfde3928b964d91f9dbd9c090eef9ce7be`;
map1,068 bytes,
`18b840e04035f47a281f2313a1053bacd425f93c69e7dfc22bed08892e6b7e11`.
The Sass receipt pins seven actual included theme files, and the source input
manifest pins real SCSS and authored fixture bytes. The original extraction
plugin compiles concatenated data; CSS maps can refer to stdin rather than
individual original SCSS files. No alternative CSS or universal SCSS map
accuracy is claimed.

Measured r1 main sampled VmHWM144,532 KiB (inner final142,736), largest child
113,220 KiB, controller63,280 KiB, sampled aggregate325,484 KiB.
Compile-cgroup peak168,710,144 bytes, controller21,000,192 bytes;93 samples /
16 observed images, no max/OOM/OOM-kill events, swap0. These are current-image/
cgroup observations, not whole-machine or full-graph memory estimates.
Both exact units/cgroups and all observed PID/starttime images exited,
waiter closed, selected/original/fixture/frozen inputs rehashed unchanged.
The native slot was released before analysis or static repairs.

| R1 Receipt | SHA-256 |
| --- | --- |
| Inputs | `9efeae6cf61a6d085f37ee7c790f7ed6f0163df2ebc51a9768eb931453b1bc9d` |
| Batch | `05697c2e0a2e17113aae6a54198670c0f509078f4b50691cbab9331129d4d4fb` |
| Controller | `76958b4ddd5ecc90dba8976f4a93a08db7b6f6e989979ce74270cde98b18aa66` |
| Final cleanup | `295a162e98c6b503ec391999680b1e840e616e4f2e396a8353aaa5a728f940d0` |
| Memory samples | `7615d59c0282b07b9321d92e2e22156275c4b2fc78038cf2cd7efd31fa423a4e` |

Private receipts also bind every emitted file/map, actual namespace export/
import sets, package entries, esbuild metafiles, warnings, child exits and Sass
included files. Raw paths/inventories stay private. Byte pins do not establish
source/license authenticity.
Across baseline/alternative/native-ESM output directories there are81 files /
78,697 bytes, inventory fingerprint
`a3b0cf20a1d362a7a36cf0899a206e423efbdb4f62fe62f0ba11e6fd9d0f5c85`.
The36 map-file inventory fingerprint is
`e702292f9761126773513c934bf141776bec2ddcc82b15d063b0f9dbcc9b1fad`.
Fourteen actually executed namespaces' export/import/outcome/trace records
have fingerprint
`e6cacb85892d5c459633e6112052ff8c30eacb5c72fd69c832ea62780172da97`.
These hashes include failures/partial outputs and are not parity pass claims.

### Corrected R2 Measured Results

The coordinator explicitly granted one corrected13-case batch. The commands
used the same runner/launcher and fresh suffix `l02-linker-parity-20261203-r2`,
then only after exit the finalizer. Executed runner SHA-256:
`74ec983be0cfe4aebfa69991b8026ec19fe18c55604d183363294179cc1307f4`;
reviewed test:
`c6eea18e7cb57feb48b9be3d36a8cb83c3ffcdb3e0d34062b50389258f41aa16`.
R2 ran from2026-12-03T08:59:28.463Z to08:59:30.948Z, exit1 for the retained
style mismatch, with no signal/timeout.

Actual matches: ordered conditions/import vs require, browser string/object
with browser:false, TS-before-TSX/directory/literal-dynamic resolution,
CJS mutable/default/named/JSON with the pinned runtime helper, live single-chunk
ESM cycle/star exports, side-effect trace, four real owned dynamic chunks,
provider/ion/Unicode with canonical JS map, exact provider subpath handling,
and shadowed require plus exported/dynamic provider identity. The missing
unlisted provider was rejected by both tools; sentinel collision was explicitly
rejected by the adapter while baseline preserved its literal value. Those
two negative cases are refusals, not successful namespace parity.

The JS marker in both routes maps to the exact original fixture realpath,
line3/column25 and source-content SHA-256
`72b5c0162bf8616a658391aeefa43bf62e119a3d978a1578f2d71bc77c74756f`.
Baseline/alternative map hashes are respectively
`a5c07200a2e3ac58569416420712d88980406584dc4d831b906ed0bcfa61c3e8` /
`14068be1d5ab5d3031681197345fbd1ff0894522d1bfe2644418aca46404d455`.
This establishes that marker's map chain, not every generated position.
Literal-dynamic case outcomes/trace agree across four actual converted chunks;
all their internal references name real owned files. Exact external cases
retain `vue` only, while `vue/private-fixture` is normally bundled. Full
native external-CJS require interop, transitive-package adaptation, nonliteral
module loading, TLA and cross-chunk cyclic behavior were not covered.

### Remaining Cascade Difference

Both routes really compiled the SCSS/theme and executed their JS. Both CSS
files are4,116 bytes and retain the same real filter rules, Unicode fixture
text and URL. Baseline CSS places fixture.scss **before** real-filter.scss;
alternative places real-filter.scss **before** fixture.scss. Exact hashes:

| R2 Style Output | Baseline | Alternative |
| --- | --- | --- |
| CSS | `b75fe7792fd960c8fc769d396d7bf2a3df3b81d3ec359769eea9bf390a9da37c` | `9d2074a9ffb25936eb85511bb8bef2cfde3928b964d91f9dbd9c090eef9ce7be` |
| Map | `45088119f60b67ad03bafded3cebca45e9f15f8a91ef92c2aa6ce88c96d10d64` | `fa3b1a6320c13ef7474deb20135a4c6a587b9711624b39dd3595878e24a7eed5` |

Captured Sass input order and hashes prove this is before compilation, not
only a map URL difference. Both included-file inventories pin the same seven
theme files. No CSS selectors/declarations were sorted or normalized.

Pinned `rollup-plugin-scss@4.0.1` assigns `styles[id]=code` at its transform
hook and concatenates that object's insertion order at generateBundle.
The entry's source order is real-filter then fixture; r2 actual baseline
resolution/hook scheduling reached fixture first. R1 baseline CSS instead
matches filter-first. Those two observed baseline outputs from identical
style bodies show that source order alone cannot predict the legacy plugin's
asynchronous arrival order. Exact cascade compatibility cannot be claimed by
sorting rules or selecting whichever old output matches the alternative.

R2 inventory evidence:52 authored inputs /8,788 bytes; the same3,021 sealed
files /36,884,281 bytes. There are107 output files /96,140 bytes,
inventory fingerprint
`27f40ce890480e0edc06041a21a6e894a2af340e512fcde5d58a0c55cbb912b9`;
48 map inventory fingerprint
`d017e06470abb2082f009de5cad24f2d33e770ca4ea7fd97d6d2875adf5f5a46`.
Twenty-three executed namespace/export/import/outcome/trace records have
fingerprint
`b809645b17fcf65783da30e33982c76b93dacb5996b09f92e3c1e8809e08ba37`.
These inventories include the baseline-only sentinel and refused-case output
fragments, not thirteen passing runtime namespaces.

R2 main VmHWM182,544 KiB, largest sampled child113,148 KiB, controller63,400
KiB, sampled aggregate367,980 KiB; compile-cgroup peak212,594,688 bytes,
controller21,303,296 bytes;122 samples /21 observed images, no max/OOM/OOM-kill
events, swap0. Both owned units/cgroups and observed PID/starttime images
exited, waiter closed, all inputs/frozen delivery rehashed unchanged, and the
slot was released before analysis/static changes.

| R2 Receipt | SHA-256 |
| --- | --- |
| Inputs | `1a1ff991e66a7b1d9cdec0ea17f4e67788b0e3d026786d941e99402c2896810d` |
| Batch | `c7882483bcbed9b0e1ea1f8576fb23deea3fd7597c9ec46e9bcbc70facb1baff` |
| Controller | `deabb5b0fe0a4fd1c20b70b6319b513ccdeff41d65890438ee5e884a03e5f4a8` |
| Final cleanup | `9fa0e1f226717648fc25210101329f17761301a5109c3122e85a3f7fec76886c` |
| Memory | `ef8cf5ef09e09d5f7b3bff6792629df92e43febfd33eb193d32b10b29ac736fd` |

## 待决策/阻塞

The coordinator approved probe-only static corrections, not another execution
or production adoption:

- Native conditions are now module plus actual import/require/default
  selection; production is not injected.
- A real Babel AST adapter rewrites only exact38 static imports/exports,
  literal dynamic imports and lexically unshadowed requires into
  collision-checked private provider IDs. Unlisted subpaths/providers stay
  available to ordinary resolution; shadowed require calls stay unchanged.
  Native externals are only those generated IDs, and structured conversion
  restores exact original providers. No original package-prefix flag remains.
- Absolute/bare Rollup metadata is accepted only if it names an exact real
  owned output in a unique, contained, symlink-free output set.
- Only an independent new materialized SCSS copy may be made writable;
  original/aliased source inodes are refused.
- Maps are materialized with relative source topology and validated against
  exact canonical original realpath, expected line and original contents hash.
  A same-basename/wrong-root negative case is covered.

The measured r2's13 fixture definitions add shadowed require/dynamic provider identity,
unlisted provider rejection and sentinel collision rejection. AST light tests
cover nonshadowed require rewriting; full native external-CJS require interop
is not yet proven. Additional untested semantics include nonliteral dynamic
resolution, exotic CJS getters/`__esModule`, top-level await, cross-chunk cyclic
execution, arbitrary asset loaders and full application/provider behavior.

### Explicit Probe-Only Ordering Configuration

The coordinator approved a separate deterministic reference, keeping the
unmodified legacy baseline as a first-class route. It is an intentional private
candidate configuration change, not original CLI equivalence or production
adoption.

A bounded helper parses static ESM imports/exports in source order, asks the
actual pinned node-resolve hook for each target using browser:false and the
reviewed extension order, resolves real file identity and performs
first-occurrence depth-first deduplication. The resolver oracle uses the real
implementation's buildStart/resolveId/generateBundle hooks and reentry context,
without compiling a full baseline or inventing output modules. Its supported
scope has no other plugin resolution overrides; it refuses unresolved
references, unshadowed require and dynamic import rather than claiming a
complete style graph. `.scss` roots stop traversal, leaving nested @import/
@use expansion in place to actual Sass.

Legacy hooks get pass-through arrival/completion/input tracing only.
The deterministic reference buffers observed style roots, verifies exact
manifest input hashes/completeness and supplies them sequentially to the
unchanged pinned SCSS plugin. The alternative consumes that same independently
derived manifest, not legacy CSS or observed scheduling. It compiles real
SCSS/theme before converting final modules. Legacy-vs-alternative differences
remain raw mismatches even if deterministic-reference/alternative bytes agree.

The r3's16 fixture definitions add conflicting same-specificity normal/layer/
media rules and nested SCSS imports, exact external CJS require, and a two-hop
owned package importing a provider. A reverse-order reference is a negative
control on the same conflicting bodies: the declared normal cascade predicts
blue versus red under matching media/no other CSS; actual CSS byte differences
and emission order must be measured. No browser computed-style result is
claimed. New CJS/transitive cases may expose further blockers rather than
passing by construction; general adaptation of installed transitive packages
is not implemented.

The reviewed26 light/manual contracts exercise the real resolver's style-root
choices/deduplication, dynamic/require/missing-edge refusal, pass-through
arrival vs completion timing, and the pinned SCSS plugin with a controlled
Sass adapter showing reversed text order. The latter is a tool contract,
not native Sass/CSS rendering proof. That reviewed revision subsequently ran
as the separately authorized r3.

### R3 Ordered Reference and CJS Gate

R3 executed runner
`f1f0ff07fa816d91bd4ed0a48659cbe210aacfb99f1f4f442260ce8914324987`,
test revision
`b867655877c8005481b9f79de9ed059f9cac5ae9f62d885362dd31aa9ac5f6e4`,
in the same isolated/capped command with fresh suffix
`l02-linker-parity-20261203-r3`, then the authorized post-exit finalizer.
It ran from2026-12-03T09:17:43.637Z to09:17:47.364Z, exit1 for retained
blockers, no signal/timeout.

Raw counts are13 MATCH, two expected refusals and one ROUTE_FAILURE. Eleven
nonstyle positives include the earlier ten and the owned two-hop transitive
package/provider case; two style cases agree in this particular legacy
scheduling. Missing-provider and sentinel negatives remain separate refusals.
The generated owned package test is not general installed-package adaptation.

Both independently derived style manifests resolved through the pinned
node-resolve hook. Reference and alternative produced exact bytes/maps and
the same included-file provenance:

| Fixture | CSS SHA-256 | Map SHA-256 |
| --- | --- | --- |
| Real filter+fixture,4,116 bytes | `9d2074a9ffb25936eb85511bb8bef2cfde3928b964d91f9dbd9c090eef9ce7be` | `325ef82da25a2dacbe82be375b9a64868b66902145b5fc3dacd3c01c105a23e6` |
| Conflicting nested/layer/media,338 bytes | `71023c5f4339b6762bf9307d11a7d6e9b6855b8dcdc51b5dc2b0963b1e7b8404` | `cf1eabe6bf6e8fd3f639bb4dd83708c3ddee7ef8ff134260aa3a191883dda252` |
| Same conflict roots reversed,338 bytes | `6380dffc13d80db474aeebea523c9ddd86c2b99b6e89b6cf3fa6cb8bd39bf48d` | `efca5e17d42abdf1b75fded13503172b918f81f5701c7f8f44a508c352526f45` |

The conflicting route includes seven theme and two nested SCSS files;
ordinary reference/alternative included-file fingerprint is
`ffbe2bd55993366021317fcabd36ea690152bcaab797caa4edf7a2c962477e65`.
The reversed route preserves input bodies but reverses actual emission; its
different CSS exposes the declared blue-vs-red cascade under the documented
normal-author/matching-media assumptions. No browser computed style ran.
Legacy transform arrival happened to be source order in r3, while the r2
fixture-first mismatch remains unchanged and relevant. This one agreement
does not approve deterministic source order as legacy equivalence.
Manifest hashes: real style
`bb8305fbc94d52203984b3c1c4e01d59c69a7d24762fcca906a9544f7e0bdaa1`,
conflict
`de8ed0659f03d5ec68665e3cb0f7f149eb4625b3ba6bb5bedccaa15641c3ff76`.

The original unbridged external-CJS fixture failed in both routes for different
recorded reasons. Baseline's real CommonJS output imports `module.default`;
the explicitly supplied fixture namespace has no default, so
`undefined.fixtureToken` throws. That is a fixture/provider-shape limitation,
not proof that a deployed provider lacks a default. Native output retains
`__require(private-provider-ID)`, whose generated require shim throws in the
controlled ESM/System context. No host require or default/namespace fallback
was injected. Baseline/alternative final-code hashes are respectively
`b67ba0109e1296429a5a03eef420ac51069aeabed69f6793ca314ff93155f630` /
`a0cbbb0cc4fd25acf1c530cb8f6902dc2b15e056b3989c5afb4417ab11641235`.
This remains a concrete blocker to adoption.

R3 has65 authored inputs /10,041 bytes;144 route output files /125,279 bytes,
fingerprint
`d0791bb5aa6461d5352190a4bf3d511597f7301a7113e8a6a8b958d11b822881`;
65 map fingerprint
`af1480af911d8637e79143ed7ea80899245ba741831650a3bc22cf6939f2111e`.
Thirty executed namespace/export/import/outcome/trace records have fingerprint
`068f8f2141b25decd10e46dcbc60bf9bc427810ffd46b1fc562a891f520a2b6b`.
Inputs remain the same3,021 sealed files, no inventory expansion.

Measured main sampled VmHWM191,152 KiB (final190,896), largest child116,836,
controller64,872 KiB, sampled aggregate380,856 KiB; compile-cgroup
228,089,856 bytes, controller23,474,176 bytes;182 samples /29 images,
no retained max/OOM/OOM-kill events, swap0. All exact owned units/cgroups and
observed PID/starttime images exited, waiter closed and all inputs/frozen
delivery stable. Slot release preceded log analysis/static bridge work.
Finalizer not-found/default unit metadata is cleanup evidence, not a compile
pass or the original cgroup caps.

| R3 Receipt | SHA-256 |
| --- | --- |
| Inputs | `e6c28842a603570087cd7de91147bb5b01735c87e4351ff7a27347ecb84df77c` |
| Batch | `39cc042144a18a45b8a980d215c04d457c8152d809c96ebf7ed4d1553a49039c` |
| Controller | `09502976f6131787b44effb7b6a28652369132282a9ebf51bec209156214f708` |
| Final cleanup | `a985d5bb26699891867c62e622bfc883a761a3fa26a07187529d4cd0ed0cbe22` |
| Memory | `d9cdcfeddb296156c3c5b4ff89a2cb5def93a92987eaabd0c315f63cf96b48f9` |

### Narrow Owned-CJS Prepass

The coordinator approved a separate probe-only pre-native CJS bridge. It is
opt-in only for new fixtures; the original r3 missing-default fixture remains
unbridged and unchanged. Existing pinned Rollup/node-resolve/CommonJS/JSON
processes a bounded owned `.cjs`/JSON closure into actual ESM modules/maps.
Every root/facade and the pinned plugin's `?commonjs-entry` provenance is
recorded. Other files/closure escapes, missing facades, nonliteral or member
requires, runtime code generation and residual unshadowed requires are refused.
Plugin-generated helper names are not guessed or regex-rewritten.

Structured specifier redirection points explicit owned `.cjs` imports to real
emitted entry files. The existing exact-provider AST adapter then applies to
emitted ESM imports; native linking and final conversion retain original
provider IDs. Any original unredirected CJS input or private provider ID left
in final code is rejected. Extensionless redirection and general installed
transitive-CJS graphs are outside this slice; there is no fallback loader.

Current21 fixtures add explicit namespace-only, namespace-with-distinct-actual-
default, and declared interop-default shapes; a small owned-CJS cycle/
conditional fixture; and an intentionally unsupported try/catch-require case.
Each provider shape is separately declared before either route executes;
baseline options and the original provider fixture do not change. Missing
defaults remain failures, not synthesized namespace defaults.

Twenty-nine light/manual checks pass. The actual pinned CommonJS prepass plus
small real Rollup conversion and controlled loader demonstrate its default
binding, a lazy getter that does not run for a false condition, its original
throw on a true condition, lexical shadowing, owned internal cycle, Unicode
marker and exact original-CJS map location/content hash. These tests do not
run the native esbuild/ESM/converter path. A default-pinned try/catch require
left untouched by CommonJS is explicitly refused; its timing is not rewritten
to make it pass. The separately authorized r4 below measures the native path
for this supported slice; the getter-throw check remains a light real-tool
contract, not an additional r4 native fixture.

Current runner SHA-256:
`876acf0886f507c2116dba2545a61874c9e940b7178b0136049672e1d85e4497`;
test SHA-256:
`b909102f37cfd69e98e698e71e6e89a0495f3a60911200009fda20185a3a0fe7`.
After explicit review/grant, these commands executed once, sequentially:

```sh
node --max-old-space-size=96 scripts/probe-vue3-linker-parity.mjs \
  --execute \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-linker-parity-20261203-r4
node --max-old-space-size=96 scripts/probe-vue3-linker-parity.mjs \
  --finalize /home/my/workspace/ainfra/aibiz/.artifacts/l02-linker-parity-20261203-r4
```

The second command ran only after the first exited. The native deadline/caps,
original baseline, tools and sealed scopes stayed unchanged.

### R4 Measured Owned-CJS Slice

R4 ran from2026-12-03T09:37:40.852Z to09:37:44.542Z. The compile command
exited1 for retained semantic blockers, with no signal or timeout. The
post-exit finalizer exited0 at09:37:53.283Z; that exit proves cleanup and
stability, not successful parity. Reviewed runner/test hashes above are the
executed and final current code hashes. Reviewed pre-run report/record hashes
were `7423f3a4a3c38d026bf5b011e9d624d898bbb30a81ed9d9ecf04eaede17f657b` /
`02536770283f69861e8aa68e1728dd0d912669e9e5aa09a23da14dc645fa9ff0`;
only this report and its summary record changed after the batch.

| R4 Case Group | Actual Outcome |
| --- | --- |
| Earlier source/resolution/ESM/provider cases and owned two-hop package | Eleven nonstyle MATCH rows retained |
| Distinct actual default | MATCH: named token stays distinct; CommonJS uses the actual default token; `sameDefault=true`, false conditional is `not-called`, shadowed require returns `shadow:vue` |
| Declared interop default | MATCH with separately declared namespace/default `__esModule` values; CommonJS still uses the actual default identity |
| Owned CJS cycle/conditional | MATCH: both return `["A","A","explicit-distinct-default-token"]`; false branch remains `not-called`; cycle warning retained |
| Original unbridged missing-default control | ROUTE_FAILURE: baseline reads `undefined.fixtureToken`; native retains its private-ID require shim and throws unsupported dynamic require |
| New explicit namespace-only provider | ROUTE_FAILURE in both routes: `Cannot read properties of undefined (reading 'fixtureToken')`; neither invents a default |
| Try/catch retained require | ROUTE_FAILURE: baseline returns caught `ReferenceError: require is not defined`; bridge refuses `CJS_BRIDGE_RESIDUAL_REQUIRE_UNSUPPORTED` before native linking |
| Real filter and conflict styles | Two raw MATCH rows this run; separately configured deterministic-reference/alternative exact CSS/maps/provenance agree |
| Unlisted provider and sentinel collision | Two expected refusals, counted separately from runtime matches |

Thus16 raw matches include14 nonstyle positives and two style positives;
there are still three raw route failures. No count was relabeled to make all21
green. The namespace-only equal errors are a provider-shape control, not a
successful runtime namespace. The retained original control still contains the
unbridged private-ID require failure; successful bridged final outputs have
only exact `vue`, without private provider IDs or a fallback require loader.
No deployed provider shape was inferred from any fixture.

Both actual-default cases map the literal `CJS_MAP_中文 😀` through the real
CommonJS ESM prepass, AST adapter, native ESM link and SystemJS conversion to
the exact original `source/owned.cjs`, line5/column20, content SHA-256
`494241e0abcfa76bae95a1d250704055988f14e2c01a2ba563b21230b5bb90f5`.
Baseline map SHA-256 is
`7183e9885a3aca9b195051636d2c192d76599ef17b9f3d72ac64993b2a94b1f5`;
alternative is
`433a04ca49495512b08a5a1115deb865d56a2635cdd3086a04d37811f85890a3`.
This is a checked marker chain, not universal positional accuracy.
R4 native checks false conditional execution and a true cycle/provider read;
throwing-getter timing is separately covered by the light real-tool test.

Reference/alternative CSS stays filter-first for the4,116-byte real style and
early-before-late for the338-byte conflict fixture. CSS hashes remain the r3
values above, including the different reversed control. R4 exact CSS-map hashes
are `8b6354dffdee0eed4ecafd705f1e699527b4c53adf3c3353c45d81cdb560cde1`
(real), `fa58524268418b9d2fb154f7ce314339d23620cc46a052d35d58840607494e4e`
(conflict), and
`5f8b120b9e3d590d872b2d294dd6878c7a6e4255717386fdfe6dbb78c8564681`
(reverse). Seven theme inputs and the conflict's two nested files are pinned.
Legacy arrival happened to agree this run; the immutable r2 cascade mismatch
and intentionally changed source-order configuration remain explicit.

R4 has76 authored inputs /12,604 bytes. Recorded native/SystemJS route
inventories contain174 files /180,582 bytes, fingerprint
`14c187db3e76697ecaed45f87554a6ca7916db2b3067b97dc075033a4bee8a20`;
78 map records have fingerprint
`25d6ff3fd1ed2d45ddaf73508a4a55e480605c041d349f2293d1167217982569`.
Thirty-seven successful execution records bind namespaces/imports/exports/
values/traces with fingerprint
`b91ac5efc6e3f98f92dceb0661da25768c72a9437a6b039006725d0917401d41`.
This includes the baseline-only sentinel and caught-try outcomes. Separately,
32 intermediate owned-CJS ESM/map files /9,542 bytes have fingerprint
`ccdc3541979ec2aa7a407cad015fce27f553f273fd4098e91c61ed7ace6a8719`.
Partial failed-try files remain on disk and are not presented as successful
bridge output. Inventories hash compact receipt arrays in case/route order;
execution fingerprints also bind exact private paths and canonical markers.

Main sampled current-image VmHWM was221,788 KiB (final inner218,024), largest
sampled child110,048 KiB (largest final child receipt110,144), controller65,636
KiB and sampled aggregate399,804 KiB. Compile-cgroup peak was250,511,360 bytes,
controller23,158,784 bytes;189 samples /26 observed images, zero max/OOM/
OOM-kill events, swap0. Sixty direct child-process receipts all confirm close,
with no signals/timeouts; the one exit1 is the expected missing-provider
native refusal. Fast native children have sampling limits; cgroup peaks and
hard limits remain separate evidence. Finalizer default/not-found unit values
are cleanup metadata, not original caps or compile acceptance.

All exact owned unit/cgroup/PID-starttime observations are cleaned, waiter
closed and all sealed source/tool/dependency/fixture/frozen inputs stable.
The native slot was released immediately after finalization and before
analysis/documentation/light checks. Prior r1-r3 core receipt hashes were
rechecked unchanged; no native retry ran.

| R4 Receipt | SHA-256 |
| --- | --- |
| Inputs | `e9b690fb360bf4046374f45960208ba52336d5f149b11912ea68381851976ff4` |
| Batch | `4fcf1060056601ea3552e0b60e33802d131d0ebea057447ebe16b8aa8770e59f` |
| Controller | `b27c23a89a0d2273444c539929fe6b0518b1df5c77c366722f0687602242f328` |
| Final cleanup | `e6eedd4052a2f27a465beadb7cfefd0dad012100d4b341ef065a44bc82b3dc05` |
| Unit log | `4ff4b9baa79725b2e67dd8eedd8a147fcda6b984422371c121a53afb3ac30fdc` |
| Memory | `86c5ea161aabd8c21bbac63b0e58292ca20a1f2786e1423aa43244b34f2dbc0c` |
| Isolation | `ceddfb4f8f318638b0666a7221782a016139ea9e813fc7e560e166828074e98f` |

Post-run focused/manual checks pass29/29, including the expected owned-cycle
warning. Syntax, summary JSON and four-file whitespace checks pass.

### Next Candidate Plan, Not Implemented or Authorized

A short read-only check used the existing r11 plan and r3 source/cache only;
no prepass/compiler/native link ran. All879 source/code/map pairs rehash
against the original cache key, source bytes, immutable index code/map hashes
and executed builder
`d94093d3dee7a96c7c13e580ad569b5c14365615d110539e76ec54b08f2295ba`.
The reusable code is2,999,045 bytes and maps6,331,871 bytes; compact
source/key/code/map fingerprint is
`bb4cd5e7bf47bc023ab6a6c22680b70fbe3199357668fb253027fc8beaf5d6e0`.
Required immutable pins are:

| Reuse Input | SHA-256 |
| --- | --- |
| r11 plan | `b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc` |
| r3 build input manifest | `0eaabb72b211e5c77f794f7635df2211c56b4efefa8a5520e4cc80e9b2e25bb1` |
| Complete source prepass receipt | `f594f4d8fc5275434ad1b48295636f11db1d0bd12c46f13017644a8b524f21d8` |
| 879-row cache index | `f2dbd319b15d964340d5f6baa1af404795bc79fc38ea7739858ec47e4665195f` |

Parsing existing cached JS and following relative references with the actual
pinned resolver reaches870 local code modules and263 style roots, without
unmapped relative modules. All879 cached modules have no direct require or
nonliteral module calls. Four source `monaco-editor` and356 `@ibiz/model-core`
references disappear in the measured cached JS; `@monaco-editor/loader` stays.
There are17 literal dynamic source edges: eight owned targets and nine exact
provider edges. Five owned targets bring style roots (map/map-user, HTML,
Markdown and chart); the two locale targets and XLSX util bring none.
These are static reachable inputs, not executed application behavior.

The already recorded209-file dependency slice was rehashed;208 code files
were parsed, leaving the one CSS file to its proper style parser. It is still
a partial dependency graph. Its concrete provider-require gate is
`dayjs/locale/zh-cn.js`, SHA-256
`d93b074de4a1f0b5b7de810b1b4a7d180c6af6011b1f31a4455ca34e3411947b`:
an unshadowed literal `require('dayjs')` in a UMD branch. The reachable
week-range component imports this nonexternal subpath. The tiny owned `.cjs`
bridge does not yet adapt this installed `.js`; actual deployed `dayjs.default`
shape remains a provider gate. Monaco loader's line143 array require is
lexically bound to `window.require`, confirmed with real Babel scope analysis,
not a bundler nonliteral CJS import. Its loader script/worker assets remain a
browser gate. jsPDF has literal dynamic imports of html2canvas/dompurify/canvg;
their complete resolver-selected closure is not proven by this209-file slice.
The static diagnostic's getrusage maxRSS reported303,844 KiB; it is not a
current-image VmHWM record. An initial diagnostic wrongly sent
nprogress.css to the JS parser and failed; the replay explicitly skipped CSS,
without changing source or receipts.

The smallest proposed implementation would be new
`scripts/build-vue3-components-linked-candidate.mjs` and its focused test,
with a separate linked-build report/record. Neither those files nor a new
engine are implemented by this delivery:

1. Revalidate the exact pins above and all cache records, reuse code/maps
   rather than replaying879 transforms, and materialize relative source
   topology in one new private directory. Keep original source paths/content
   in map chains. Retain the complete original entry and all1165 source/style/
   theme inputs; let normal linking determine type-erased reachability.
2. Resolve from original package/pnpm identities with the pinned resolver,
   browser:false and reviewed extension precedence. Audit selected files
   against the existing sealed set, not an expanded inventory. Before linking,
   separately prove a narrowly selected installed-dayjs-locale CommonJS
   prepass using pinned default options and real ESM/maps/facades. AST-adapt
   exact38 providers in every selected runtime ESM input; leave subpaths to
   normal resolution. Refuse unsealed choices, residual unshadowed provider
   require, nonliteral bundler modules or unsupported closure rather than
   substitute a module/provider shape.
3. Propose an explicit eager CSS manifest for the private candidate: source
   declaration-order DFS that expands each owned literal-dynamic target at
   its lexical edge, exact-realpath dedup, Sass nested directives in place,
   all263 source roots plus resolver-selected dependency CSS. Preserve
   provider dynamic imports without traversing provider styles. This extends
   the tiny static-only collector and needs focused dynamic/shared-root tests
   and review first. Runtime-dependent/nonliteral style roots are refused.
   It is intentional private ordering/loading policy, not legacy timing
   equivalence; never silently omit the five dynamic style roots.
4. Use fresh phases: materialize/audit, one direct native esbuild ESM link,
   then one real output chunk at a time through a fresh pinned Rollup SystemJS
   converter. Preserve code/maps, side effects, live bindings/cycles and
   literal-dynamic topology. Only exact providers and actual owned emitted
   files are conversion externals. Compare complete native/conversion export
   and import inventories, canonical markers, CSS/theme provenance and real
   paths; no missing exports, stubs or broad externalization.
5. Keep controller160+compile576+launcher32 MiB/aggregate768, swap0, main
   heap256/RSS448, at most one sequential child heap128/RSS256 and every
   process<=512 MiB, the same isolated read-only host/socket guard and exact
   identity monitor. Native link as a direct child must fit256 MiB; each
   conversion gets a fresh phase and fixed bounds. No measured full-graph
   memory benefit is asserted. Retain the first failure and exact cleanup;
   another attempt always needs its own grant.

Proposed interface only; this builder does not exist and this command must not
run before implementation review and a separate native-slot grant:

```sh
node --max-old-space-size=96 scripts/build-vue3-components-linked-candidate.mjs \
  --execute \
  --plan /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-closure-20261203-r11/closure.private.json \
  --reuse-cache /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-build-20261203-attempt-r3 \
  --output /home/my/workspace/ainfra/aibiz/.artifacts/l02-shared-components-linked-candidate-20261203-r1
```

Source/license/notices,
AMap remote scripts, Monaco runtime assets, two existing login image URLs and
provider deployment remain open release/browser gates with their original
values preserved. General installed CJS adaptation, nonliteral modules,
top-level await, cross-chunk cycles and full namespace/runtime acceptance are
not established by these fixtures. No further tiny retry, full candidate,
server, browser, namespace selection or production adoption is authorized.
