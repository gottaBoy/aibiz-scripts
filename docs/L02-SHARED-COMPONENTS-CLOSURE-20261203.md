# L02 Shared Components Local Closure Plan

Result: **BOUNDED_STATIC_PLAN_REPLAYED_COMPILE_BLOCKED**.
This delivery pins local inputs for a private candidate using the original
`components/ibiz-next-vue3/src/index.ts`. It does not build, transform, serve,
replace, or accept a runtime. Pagination/filter served-byte acceptance and all
parent capability gates remain open.

## 手册要求

Workspace rules require reproducible source/generated provenance, preservation
of original behavior and public names, bilingual real-view acceptance, and
explicit separation of source evidence from currently served bytes. A readable
page, old receipt, generated replacement, or empty response cannot close a gate.
The earlier L01 proposal's 1 GiB aggregate budget is not approved; this plan uses
768 MiB aggregate and at most one transform child.

## 本地实现观察

The maintained read-only planner is
`scripts/prepare-vue3-components-runtime-candidate.mjs`. Its only production
execution modes are static inspection and optional fresh private receipts.
It uses existing TypeScript, YAML, PostCSS SCSS and value parsers, bounded
module/package reads, exact Git blobs, explicit schema rejection, and hashes.
No build plugin, package script, compiler, native tool, server or network runs.
Git is used only for read-only object operations.

### Explicit Source Selection

| Selection | Immutable ibiz-app-hub Commit | Code Upper Bound | Direct SCSS |
| --- | --- | --- | --- |
| `pagination` (default) | `5f5b5c4b831e11c27a6bfefb58f070241ca29429` | 879 modules / 3,474,094 bytes | 263 / 549,778 bytes |
| `pagination-filter` | `fc676e034f83bf680aae79f5d7eed8bbcb6ee41f` | 879 modules / 3,474,708 bytes | 263 / 551,950 bytes |

Both selections pin 1,165 regular immutable inputs: the earlier 1,153-input
scope plus repository LICENSE, component tsconfig, AMap patch and nine theme
files. The component public-copy directory contains no committed inputs at
these revisions. The original selection matches every earlier manifest row;
the filter selection preserves 1,151 of those rows and changes exactly:

| Input | Original SHA-256 | Filter SHA-256 |
| --- | --- | --- |
| `src/control/search-bar/search-bar.tsx` | `040b14b5f30d7f0a6b5d7871a17612573df06a2bbc6a2e741e428fc9b22814a3` | `42cb443416ad250c449f9e20e72afa2e39834b6c4a3708aab571187fa88b2063` |
| `src/control/search-bar/filter-tree/filter-tree.scss` | `aee3ef33c96161473ee2a076de07d24725b13cbde703efafb0debdfbeb88bc30` | `d8248a045e123c03041dfa7b210fa6639c5ea5e585017d552b0dc33b01eccd07` |

The new `@floating-ui/dom` import is already an exact configured external.
Entry, config, package and lock inputs are unchanged. Mutable revision names,
arbitrary commits, additional scoped changes and dirty overlays are rejected.
The changed SCSS is a full input; CSS from the original revision cannot be
silently selected for the filter candidate.

Common source pins:

| Input | SHA-256 |
| --- | --- |
| Original `src/index.ts` | `66e93918c8a806a46b6044456cc8d73ee0c34dde1a571f551a54abbbb850cfb7` |
| Component `ibiz.config.ts` | `c37c49a05db617e859d83453757ac84237dd5991cf1856e9a27ef93184ae42eb` |
| Component `package.json` | `80f43daf69a589c7dcce62c25c66b40d6fe042aa53716118518586cb0551424d` |
| Component repository lock | `0698b9eec47f5ce657936237a01b9823aedd31f5f144fee8e10237ca34a2e053` |
| Application tool lock | `74a673d9d5b981122b79645c9d21e042e64d5bd824864eb3f6b57cba690fedaa` |
| Nine-file immutable theme fingerprint | `c506e02c6555537b8a73765178c5f288e3598b550085a4363d79beeca4bc92fc` |

The entry retains its real common/control/panel/editor/view/view-engine/util/
web-app barrels, `i18n` and `IBizVue3`. The planner records declarations and the
reachable graph; final linked export names have not been measured.
There are zero unresolved relative source references. The graph includes
type-position-only imports as an upper bound.

### Installed Dependencies and Tools

All requested manifests and candidate entry files exist locally. Their
installed versions match both immutable and current component importer
references, with no observed named version drift:

| Package | Version | Important Boundary |
| --- | --- | --- |
| file-saver | 2.0.5 | Browser I/O remains a runtime concern |
| xlsx | 0.18.5 | Browser alias map differs from default node-resolve behavior |
| jspdf | 2.5.2 | Literal dynamic imports include html2canvas/dompurify/canvg |
| modern-screenshot | 4.6.7 | DOM/assets/worker behavior requires runtime review |
| snabbdom | 3.6.2 | Value references present |
| monaco-editor | 0.52.2 | Observed source uses are type positions; elimination untested |
| @monaco-editor/loader | 1.5.0 | Real runtime loader; default CDN and configured local assets unaccepted |
| @amap/amap-jsapi-loader | 1.0.1 | Exact patched lock reference; pristine/applied comparison unproven |
| nprogress | 0.2.0 | JS and CSS inputs both required |
| sortablejs | 1.15.6 | Additional nonexternal value dependency discovered |
| @ibiz/model-core | 0.1.84 | Lock is a workspace link; byte/revision authenticity unproven |

The static selected dependency graph is 209 files / 2,441,926 bytes, fingerprint
`4dfe030cb9175e3f5715b098228bddb60300926e31427146d06ab8e89d336874`.
It is a partial graph under the stated resolution rules, not a complete
runtime closure. Metadata covers 197 resolved package identities, including
tools. Full tool/Monaco and limited dependency license/manifest inventories
read 5,429 files / 189,695,331 bytes (inventory accounting includes upgrades).
Their combined fingerprint is
`676510efd99f75620214a50cca72f56360f1fcd854d11f5885ecc6d3e47459d7`.
All recorded local package/entry/lock/tool inputs were rehashed after inspection.

Pinned tools include Rollup 4.44.1, esbuild 0.24.2, node-resolve 15.3.1,
CommonJS 25.0.8, JSON 6.1.0, Vue JSX 1.1.5 with Babel 7.23.2,
TypeScript 5.3.3, YAML 2.8.0, postcss-scss 4.0.9, Sass 1.89.2,
rollup-plugin-scss 4.0.1 and postcss-value-parser 4.2.0. Exact entries and
package inventories are in the private plan; CLI/core 0.3.31 is reference-only.
Its broad build dependency tree is intentionally not traversed or executed.

Host inputs are Node v24.21.0, Linux arm64, glibc 2.39. The host Rollup native
module, esbuild executable and Sass's optional arm64/glibc watcher are present
and hashed. Of 57 unresolved declared dependency edges, 56 are optional
other-platform packages (including fsevents); these are not 56 missing host
requirements. The remaining `@babel/compat-data` edge is unresolved by this
planner's package-root discovery because of exports restrictions; absence is
not proven. Five lock peer variants remain ambiguous. Peer metadata is retained,
but full peer-environment selection and dynamic tool loading are not proven.

## 当前版本验收证据

Final sequential read-only replays, with Node old-space 256 MiB:

```sh
node --max-old-space-size=256 scripts/prepare-vue3-components-runtime-candidate.mjs \
  --source-revision pagination \
  --private-output .artifacts/l02-shared-components-closure-20261203-r10
node --max-old-space-size=256 scripts/prepare-vue3-components-runtime-candidate.mjs \
  --source-revision pagination-filter \
  --private-output .artifacts/l02-shared-components-closure-20261203-r11
node --max-old-space-size=256 --test \
  scripts/tests/prepare-vue3-components-runtime-candidate.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

Fresh output is required; replay uses a new uniquely named private directory.
The final focused/manual suite passes 22/22. Syntax and `git diff --check`
pass. Tests cover real parsers, exact externals, type/value/dynamic references,
lock schemas/duplicates/aliases, ordered exports, bounds/escapes/symlinks,
immutable blobs, both named revisions and exact changed SCSS, and sanitized
non-authorization summaries.

After receipt serialization, actual current-process VmHWM was 431,152 KiB
(original) and 453,272 KiB (filter), each below 512 MiB. These are Node
current-image measurements, not whole-machine peaks or future build evidence.
Read-only Git subprocesses exit synchronously; no transform child, build,
browser, JVM or server ran. Earlier static attempts are retained privately and
superseded by r10/r11; an initial alias mismatch raised before creating output,
and an invalid guessed inspection path was corrected without writes.

| Replay | Private Plan Raw SHA-256 | Summary Raw SHA-256 |
| --- | --- | --- |
| r10 original | `404aefcfcbd1d13c13b7a946678732079596abf8f525dcbf21d6fb1504d77af2` | `b1535d8f0c50d1812931908ab41ea705fa552f93f32014b8bbd4615ce41e4ae3` |
| r11 filter | `b5916ac7692070b7e347e648e7d1e31480c80b7a6f4050fa4cc2ac813e0370cc` | `fc8d1099d1083897abf6ba8e90638de22711a557419257bcd074b9f34c104530` |

Planner SHA-256:
`90cd547ea9c234fff0e6de1a98c09f58bbc27ecdfcc8ef23fbf14a47c6eefc9e`.
Focused test SHA-256:
`418720a2374e5f774bcfe1af18e03931296ecfbfcc189c12b6f680b9f45d7b2a`.
Raw absolute paths and full inventories stay private.

## 待决策/阻塞

### Exact Remaining Barriers

1. Original config supplies 38 exact external strings directly to Rollup.
   It does not externalize unlisted subpaths by prefix. In particular,
   `element-plus/dist/locale/zh-cn.mjs` and `dayjs/locale/zh-cn` must be resolved
   normally. Element Plus wildcard exports and three Babel-runtime helper
   exports arrays exceed this planner's supported resolver slice. No package
   is made external to suppress this.
2. The default node-resolve config has no browser option. xlsx's browser map,
   conditional exports, CommonJS dynamic loads, jsPDF optional lazy modules and
   source runtime I/O require exact resolver/transform decisions. Inferred
   type-only Monaco/model-core elimination requires a real transform result;
   source positions do not establish erased imports.
3. Theme injection is a required style input: nine immutable theme files /
   8,961 bytes, seven SCSS files, 25 parsed theme references. Local relative
   references and pinned Sass builtins are accounted for, with zero unresolved
   references in this supported style slice. No Sass compilation has run.
   Two login image URLs lack scoped asset-byte/serving proof; the source public
   directory cannot satisfy them. Monaco workers/CSS/fonts/languages and loader
   paths, AMap remote scripts and other DOM-created resources remain separate
   runtime asset boundaries. Unchanged style bytes are not served CSS proof.
4. Ten package scopes lack a local license/notice file in the bounded
   inventories; declarations and observed notices are preserved. Package
   byte hashes and lock integrity strings do not authenticate tarballs,
   workspace output or patched source, and do not establish license completeness.
5. The original production CLI also applies preset-env targets, SCSS, terser
   and public copying. A narrow unminified candidate must explicitly validate
   required transform semantics; this plan has not proved parity or build
   memory. Runtime external import-map/provider versions remain a later gate.

### Smallest Proposed Builder Review

Review a new private config/executor, without changing original sources,
entry, exact externals, lockfiles or shared output. First validate real
node-resolve/CommonJS/JSON selections against the pinned local files and peer
environment, then resolve the above transform/style/asset/license decisions.
Do not broaden inventory to unrelated projects or arbitrary packages.

The private plan pins the actual Rollup binary, SHA-256
`9ecae7691d8e4c2cdc389dfb56d4ce2f9cbf4dfb89451e718185426a719957ea`,
and records this concrete command contract:

```sh
node --max-old-space-size=256 <pinned-rollup/dist/bin/rollup> \
  --config <fresh-private/approved-original-entry.config.mjs> \
  --input <pinned-source-export>/components/ibiz-next-vue3/src/index.ts \
  --format system --dir <fresh-private/output> \
  --entryFileNames index.system.js --sourcemap
```

The config/executor does not exist in this delivery, so this is not yet an
executable/authorized build command. It must preserve real exports and exact
ion-* custom-element behavior, process the full selected style closure, and
produce one complete private System.register collection, CSS, assets and
source/module/style/tool/output manifests. It must reject new unresolved
inputs rather than generate stub exports or replace only pagination.

The proposed hard budget is main heap 256 MiB / RSS 448 MiB; one child heap
128 MiB / RSS 256 MiB; every process <=512 MiB; aggregate <=768 MiB.
The remaining 64 MiB is monitoring/headroom, not a second transform child.
Direct pinned esbuild native and Node/Babel transforms must run sequentially,
with no overlapping child or hidden tool-spawned service. Monitor exact owned
PID/starttime/exe RSS and VmHWM; stop on bounds and retain failed receipts.
No d.ts/es/lib/full-package build, minifier, watcher or parallel server.
Actual successful build memory is unproven.

Only after the build exits and output/import/export/style hashes pass a new
review may a separately authorized source server select the complete output
for the original `@ibiz-template/vue3-components` namespace. Preserve original
application entry/router/models, normal login, request boundaries and all
other dependencies. Do not fall back from a failed candidate to fake exports.
Rollback removes only the private override selection and stops exact owned
processes/tabs; default real dependency bytes, shared dist/node_modules and
services remain untouched. Actual namespace selection, HTTP bytes, browser,
bilingual pagination and mobile filter acceptance are still false.
