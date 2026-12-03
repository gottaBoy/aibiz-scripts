# L02 Module Preservation Prototype

Result: **SEMANTIC_MISMATCH_RETAINED**. Eleven small comparisons produced
eight supported matches, two real export-star mismatches and one matching
missing-default error control. All19 focused/manual checks passed because
they require those honest outcomes. Independent-module conversion is not
accepted for the full graph. The four archived linked deliverables and all
r1-r5 receipts remain immutable.

## 手册要求

Bind results to actual source/tool/output bytes and preserve bilingual/Unicode
content, shared identity, side effects, public exports, maps, styles and theme.
Controlled fixture execution is not browser or served-byte acceptance.

## 本地实现观察

The prototype uses only pinned Node24.21.0, Rollup4.44.1, Babel7.23.2,
node-resolve15.3.1/CommonJS25.0.8/JSON6.1.0, Sass1.89.2 and source-map-js1.2.1
in one heap192 MiB light process. Imports declare functions only; explicit
execution loads tools. No child, native esbuild, namespace, server, browser,
network or unit control ran.

The baseline uses normal Rollup tree shaking, strict entry signatures and the
pinned JSON/nodeResolve/CommonJS route, with `browser:false` and reviewed
`.cjs,.mjs,.js,.ts,.tsx` precedence. Resolution is observed against the actual
tiny source graph, including exact already-resolved absolute requests from
CommonJS's resolver; no alternate resolver mode forces agreement.

The alternative loads one selected ESM module at a time, uses strict
signatures and `treeshake:false`, and defers internal references only to exact
uniquely planned actual outputs. `modules/<original-relative-path>.system.js`
retains the original extension, so `same.ts` and `same.js` remain distinct.
The entry is the fixture's actual original barrel. Every output/map pin and
actual emitted static/re-export/literal-dynamic edge is checked against the
unique complete plan before execution. Internal links are classified as
owned modules separately from the exact38 providers. An extra real conversion
check leaves `vue` external and resolves unlisted `vue/subpath` normally.

ESM export proof resolves real AST bindings through imports, aliases/default/
namespace exports and stars, deduplicating actual same-origin bindings and
omitting different-origin ambiguity. A copied value in a new `const` remains
a distinct binding, even if its object identity is equal. Default expression
snapshots remain distinct from named local bindings.

A separate emitted-code inspector reads actual System.register declarations,
dependencies, context imports, setters, lexical export-function calls, local
definitions and generated for-in star copies. It does not fill its result
from expected names. The VM instrument changes only export publication calls
to record their sites and binding propagation. Values/errors/names/traces
are compared to the real linked baseline; actual output provenance is
compared to the resolved ESM binding graph. Baseline emitted declarations are
also retained. This is a controlled emitted-language proof, not a general
bundled-code provenance decompiler or complete194-export proof.

The new loader handles actual null side-effect setters, keeps subscriptions
after a dependency has executed, bounds publication steps, refuses async
System.execute and executes each selected module once. The frozen loader is
unchanged. An uninstrumented run through that original loader independently
reproduces the distinct-origin star mismatch.

No export-star correction is applied. No provider export stubs or default
fallbacks are used. Tool entry hashes and418 actually loaded tool files are
checked against the existing seal; no inventory scope is added. A scoped
require guard refuses unsealed optional tooling dependencies and restores
Node's resolver afterwards. The test also verifies unchanged host global
names.

## 当前版本验收证据

The executed command was:

```sh
node --max-old-space-size=192 --test \
  scripts/tests/probe-vue3-module-preservation.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

Final result19/19: nine focused contracts and ten manual-reference contracts,
zero failures/skips,1,663.877004 ms. The final prototype comparison ran
12:36:00.281Z-12:36:01.064Z on December3,2026. Its image HWM was260,664 KiB;
the post-test image HWM was318,624 KiB, below458,752 KiB. These are actual
light-process observations, not a hard native-cgroup measurement or proof of
full graph memory/time fit.

| Tiny Case | Measured Outcome |
| --- | --- |
| Cyclic live update/init order | MATCH; count1->2, peer12; B,A,side |
| Same-binding diamond | MATCH; value3->4; shared executes once |
| Distinct-origin stars | MISMATCH; baseline omits collision; alternative exports Y |
| Two const copies of one shared object | MISMATCH; baseline omits copy; alternative exports it |
| Explicit star override | MATCH; X wins with onlyX/onlyY retained |
| Namespace/default/aliases | MATCH; names, origins and shared object identity agree |
| Shared static/literal-dynamic dependency | MATCH; shared,lazy; one object and one initialization |
| Literal dynamic cross-cycle | MATCH; back-reference and repeat module namespace are identical |
| Import-only effects/extension collision/Unicode | MATCH; side,ts,js and exact text |
| Actual installed dayjs default | MATCH; original CJS baseline vs real prepass facades/helpers |
| dayjs namespace without default | Matching TypeError; entry provenance unexecuted, not a runtime pass |

The two ambiguous cases fail values/names and binding provenance. Actual
Rollup output's two independent setters each publish their star object; they
cannot omit a name ambiguous across separate source modules. The same-origin
diamond and explicit override pass, so discarding all stars or changing the
baseline would misrepresent the measured boundary. The shared-object copy
case also proves that equal runtime values cannot establish equal bindings.

The CJS fixture selects only the sealed1,463-byte dayjs locale hash
`d93b074de4a1f0b5b7de810b1b4a7d180c6af6011b1f31a4455ca34e3411947b`.
Its original CJS baseline is linked directly with the pinned options; the
alternative consumes four real ESM prepass chunks/maps through seven total
fixture/facade/helper modules, shared by two importers and a repeat dynamic
import. Each route's declared provider namespace contains the actual function
evaluated from the sealed7,160-byte dayjs UMD hash
`9cfdb93f38afcf2d076abecd66d32bfd3383cdf1967654ebc26a26605daf4173`
in a separate VM. Locale registration changes en to en+zh-cn, the returned
default is that registered object, and repeat imports keep it identical.
Without the actual default both routes report
`Cannot read properties of undefined (reading 'locale')`, leaving en alone.
No provider methods/exports are replaced. This does not accept the deployed
provider shape or general installed CommonJS.

Unicode maps chain original fixture -> actual Babel-formatted input ->
SystemJS output to exact original realpath, line3 and complete contents hash
on both routes; wrong-root same-basename and wrong-contents controls fail.
CJS maps similarly reach the installed locale at line1 and its exact hash.
CSS uses one explicit declaration-DFS eager manifest on both ordered routes,
including one deduplicated static root, one literal-dynamic root, nested Sass
and theme. The313-byte CSS hashes match:
`01f28897beab0a212c80dd8bd1c3c8158aba2fd7ae69c5c30dd2982351b2c4b0`;
reversing roots changes bytes to
`343f795c3b89be6728e5b1b8d1a29c2abffc1d710c028974f9c2df09b9248280`.
No legacy CSS arrival equivalence or computed browser cascade is claimed.

All final fixtures/outputs/maps/receipts remain private in
`.artifacts/l02-module-preservation-20261203-light-64219263-8d21-419e-9c72-5371effc45b3`.
The207-file /916,035-byte final inventory fingerprint is
`c0cee4db307206eb9622d756c33e3468dae890f845307f514b317ab7fa94fa14`,
using sorted `{file:relativeToRoot,bytes,sha256}` rows with
`SHA256(JSON.stringify(rows))`. Case receipts retain every source/code/map pin,
raw import/export metadata, actual edge proof, ESM origins, inspected
System.register sites and observations. The record binds their hashes.

| Final Receipt | SHA-256 |
| --- | --- |
| Inputs/tools | `de85518418f8f240562f1c862ade57f772961a18c4edb9f423ac1036590e7f40` |
| Real comparisons | `4263efce848086bfe7a7296b3c8e1e1e300d809c92bd1b3d2914d0225d6aa072` |
| Post-test memory/cleanup | `a651fd67707d1e5603810151a4eba544ca13b47564a1f0bad348c20df2740baf` |
| Unmodified-loader star control | `1d84af2019945c0dc29f8ce2b44c5f63455745c826bd05ab8ed312a1c73dc2e6` |
| Exact-provider/subpath proof | `f18f4c099bc138fec2e5e2fb670d3a7e06e0fa760b4fcd93b051165b711861d7` |
| Unicode map chains | `3715dcfff2bd7b8d82cd252c5a8e15cf0f7c9d43a2a756dd5febd0b4089afa26` |
| Real dayjs comparisons/maps | `bf86f98282813a5a4425c7c66b1663f489e0082c40258fe3add260dcf4956b66` |
| Ordered styles/theme | `4f80b1cb210821584037e5249aab6d7f2231b39681fc217a6590f9c4daed6a6d` |

Runner/test SHA-256:
`8d3753ce14f301d369b10d3637edf05da651b8d69467d98edcd13cd9afe03b31` /
`92786484b12b0f205fdaa01e8987956e1afd1c1e5984e766085851989c6d9d54`.
The final root retains the exact runner body and input test hash. Syntax and
`git diff --check` pass.

Earlier tiny roots remain unmodified, including the initial6/7 test result.
Harness defects retained there include null setters, no-export modules
mistaken for publish calls, overly broad const-alias provenance and exact
absolute CommonJS resolver requests. An added tool audit also failed on
optional unsealed color support before scoped require refusal was installed.
Those fixes change the new harness, not source bodies, baseline CommonJS
interop, provider defaults, frozen helpers or emitted star semantics. Failed/
partial receipts are retained; intermediate successes are not the final
revision's proof.

## 待决策/阻塞

The smallest next proposal is a separately reviewed **tiny AST star
resolution adapter**, not a full engine or native attempt. For each actual
ESM `export *` declaration, compute complete ResolveExport origins from the
real resolved graph. Exclude default and explicit exports, omit ambiguous
different-origin bindings, and choose one forwarding declaration for duplicate
same-origin bindings. Generate explicit `export {name} from originalTarget`
nodes only for proven unambiguous origins; keep side-effect imports of every
original star target at the original lexical position even when no names
survive. Preserve actual source maps and refuse unknown provider stars or
unresolved origins. Do not compare values to merge copied bindings.

This adapter is **unimplemented and unaccepted**. Before any wider decision,
test the original two failures, same-origin diamonds, explicit overrides,
live/star cycles, direct default aliases and initialization order, using
unchanged baseline routes and the actual output graph. Reject missing or
extra exports/origin differences; do not create a wrapper namespace. The
coordinator's next decision is whether to approve that tiny correction.

The real browser/SystemJS loader, native target lowering/incoming map
combination, complete194-name transformed graph proof,1401-image elapsed/output
fit and largest XLSX single-module fit remain open. Future reuse must validate
r5 executed builder, r11 seals,879-cache basis/index/pair hashes, all56
checkpoints, record-shard keys/indexes/content hashes, unique1,401 module and19
metadata records, every code/map/output pin, complete original resolution
mapping/public names and264 style/theme roots. Only then copy immutably to a
fresh exclusive root, preserving relative topology and original source-map
sources without replaying879 transforms or45 batches. This prototype performs
no r5 full copy/scan or general1401-module implementation.

The controlled loader excludes top-level await/async execute, parallel
evaluation/retry of failed modules and real browser resolution/TDZ
conformance. The emitted-code inspector covers the exercised pinned forms;
unusual default/copy/mutable alias forms, complex generated bindings and
unresolved provenance are further refusal/review gates, not universal
equivalence. General CJS/nonliteral modules/provider stars remain unsupported.

Future limits remain controller160+compile576+launcher32/768 MiB, mainheap256/
RSS448, at most one sequential childheap128/RSS256/everyprocess512 and
570/580/590-second deadlines. No full/native execution, deployment, shared
changes or parent closure is authorized.
