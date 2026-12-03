# K01/D01 bounded recursive source closure, 2026-12-02

## 手册要求

K01/D01 source, installed revision, dependency, license, build and runtime gates
remain independent. This is offline provenance tooling, not the interrupted UAA
work or native marketplace acceptance. The R24 checkpoint left all parent gates
open; this change closes no parent item.

## 本地实现观察

The previous audit counted tracked path presence and compared selected declaration
bytes. It did not compare the remaining source files or walk lockfile dependency
edges. The new check hashes each regular tracked file as a Git blob, compares its
object ID and executable mode with the exact HEAD tree, and fingerprints the
matched path/mode/size/SHA-256 set. It rereads inputs and repository metadata before
returning. Symlinks, submodules, mismatches and missing files prevent complete
tracked-source proof. Ignored/untracked build inputs are outside that fingerprint;
a clean tracked tree is not a complete build-input or authenticity verdict.

The audit stays bounded to 20,000 tracked entries and 128 MiB of declared source
per checkout. Exceeding a budget blocks that checkout observation, including its
selected-source summary; it does not skip large files and claim a complete tree.
The existing `blockedExpectedCheckouts` counter counts all blocked checkout
observations, not exclusively absent directories.

`k01-recursive-source-closure.mjs` parses existing npm package-lock v3 JSON and its
adjacent package.json. Duplicate keys, escaped duplicate keys and invalid UTF-8 are
rejected. The bounded supported reference syntax is exact SemVer. The walker
preserves runtime, development, optional and peer edges; uses the nearest installed
ancestor for ordinary dependencies and sibling/ancestor resolution for peers;
shares diamond nodes; and blocks cycles, unresolved references, version conflicts,
conflicting scope resolutions and unreachable lock entries. Unsupported version
ranges still have their candidate graph traversed, but cannot resolve the graph.
Workspace links, aliases, overrides, bundles, legacy schemas and competing
lockfiles fail closed. Maven effective graphs, pnpm and Yarn are unsupported in
this slice. Existing Maven declaration observations remain separate.

Each visited package retains its raw declared license and locator/integrity
observations in the library result, with independent source/provenance/license
verdicts. The report emits a hash for each node and declared license plus its
verdict; it never prints the registry locator. SHA-512 in a lockfile is a declaration,
not archive revalidation, Git revision/tree proof, upstream authentication or legal
approval. The parser does not execute package scripts.

An optional digest-pinned manifest can compare a separately supplied installed
source snapshot with the complete clean Git source tree. Its exact schema is:

```json
{
  "contract": "k01-installed-source-snapshot-v1",
  "catalogId": "<exact catalog ID>",
  "repository": "<exact inventory repository URL>",
  "revision": "<exact Git commit ID>",
  "tree": "<exact Git tree ID>",
  "installedSourcePath": "<canonical workspace-relative source snapshot>"
}
```

All six fields are required and extra fields are rejected. The installed snapshot
must have a disjoint root, the same complete file set, bytes and executable modes,
and no symlinks or Git metadata. Source evidence is independently recomputed before
and after comparison; caller-supplied acceptance booleans cannot replace it.
This proves only equality of a supplied source snapshot. The contract is an audit
input, not a native marketplace transaction format or a native installation
receipt. Compiled artifacts require a separate build/output binding.
`suppliedSourceSnapshotBound` can become true; `nativeInstallationObserved`,
`currentRuntimeArtifactBinding`, `nativeInstalledRevision` and all acceptance
gates remain unproven. No snapshot manifest was supplied for the local run.

## 当前版本验收证据

The sanitized record is
[`k01-recursive-closure-20261202.json`](../records/k01-recursive-closure-20261202.json).
Observation ran from **2026-12-03 02:03:13.189 UTC** through
**2026-12-03 02:03:35.727 UTC**, which is **December 2, 2026** in
America/Los_Angeles. It binds the dirty implementation bytes and tests by SHA-256;
scripts HEAD was `18e5dacff71d675fc0a30e7aa6a1e340e326fb23`.

| Current scope | Observed result |
| --- | --- |
| Catalog identities | 23 retained identities; historical catalog states remain historical |
| Complete current tracked source bytes | 18 checkouts, with exact revisions/tree IDs and source fingerprints |
| Source budget rejection | View designer: 8,825 entries / 135,980,444 bytes; multidimensional designer: 9,139 entries / 143,113,882 bytes |
| Object-only source | Logic designer, zero materialized tracked files matched |
| Unreadable expected checkout | Model library and increment package, no substitute checkout inferred |
| Catalog recursive graph | No supported resolved graph; observed POM inputs explicitly unsupported |
| Native installed revision / source authenticity / license closure | Zero accepted; no inference from local HEAD |
| Separate scripts lock observation | 16 visited packages, 15 edges, 15 license declarations; version reference unsupported; no source revisions bound |
| Runtime resources | Node v24.21.0, 256 MiB V8 old-space cap, measured peak RSS 296,772 KiB (about 290 MiB) |
| Expected audit exit | 2, because K01 acceptance remains false |

The two budget rejections were diagnosed with a read-only `git ls-tree -rz --long
HEAD` metadata sum. Neither tree had an unsupported tree-record format. This
diagnostic did not raise the budget, read their complete current source bytes or
promote their earlier selected-byte receipts.

The scripts package-lock observation is a separate local toolchain example. It
does not stand for any catalog's Maven/PF/host graph. Per-node source and legal
verdicts stay unaccepted even where a lock declares HTTPS, SHA-512 and a license.
No raw dependency/license inventory or private report file was written.

Verification:

```sh
node --max-old-space-size=256 --test --test-concurrency=1 \
  scripts/tests/k01-catalog-source-audit.test.mjs \
  scripts/tests/k01-recursive-source-closure.test.mjs \
  scripts/tests/close-owned-marketplace-sources.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
node --max-old-space-size=256 scripts/k01-catalog-source-audit.mjs
```

The focused fixture/regression command passed **33 tests**, with zero failures or
skips. Fixtures cover hidden source tampering, mode drift, committed symlinks and
submodules, installed snapshot identity/revision/tree/digest/file-set mismatch,
disallowed roots and symlink ancestors, forged checkout booleans, dirty or changed
source, duplicate JSON keys, all dependency scopes, nearest resolution, peers,
diamonds, cycles, unresolved references, unsupported schemas, and license/
provenance non-promotion and installed directory-depth budgets. Public provenance
summaries hash even malformed integrity declarations rather than printing them.
The local observation invoked the exported audit and
lock parser in one read-only Node process, reread its implementation and toolchain
inputs, and emitted only the sanitized summary to stdout.

Coordinator review matched all eight implementation/shared/lock input hashes.
Because no raw audit report was retained, the coordinator independently replayed
the current read-only catalog audit. The same eighteen revision/tree/file-count/
source fingerprints matched; the two budget rejections, one object-only tree
and two unreadable expected paths remained. No installed, source-authenticity,
license or host closure was inferred from that replay.

## 待决策/阻塞

All 23 catalogs remain unproven. Current native installed transaction/revision/
artifact evidence is missing; the supplied-snapshot capability was exercised only
with owned fixtures. Source authenticity, effective Maven graphs, generator/PF/
host frontend sources, exact dependency repository revisions and complete source
trees, archive-to-source bindings, license/NOTICE bytes, legal review, independent
builds and served runtime bytes still need their own evidence.

The two large source trees require an explicitly budgeted follow-up for complete
current byte verification. No services, Docker, downloads, dependency installation,
shared writes, source catalog changes, existing receipt changes, commits or push
were performed. The full scripts suite, browser workflows, native market flows
and build/replay gates were not run.
