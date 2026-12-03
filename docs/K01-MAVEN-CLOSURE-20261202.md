# K01/D01 bounded Maven closure, 2026-12-02

## 手册要求

K01/D01 exact source, installed revision/artifact, recursive dependencies, licenses,
build and runtime remain separate gates. This is offline provenance tooling for a
catalog POM slice, not a Maven build or parent closeout. The earlier R39 delivery
and its source/npm audit are unchanged.

## 本地实现观察

The smallest inspected catalog slice was
`EXTENSION.ibizmodeling.ibizmodelingadvanced`, maintenance-tools core. Its child
POM inherits six platform dependencies and `ibiz.cloud.version` from the local root
POM. The provider has a runtime profile and is outside this execution. The root's
exact Spring Boot 2.4.0 parent POM and imported BOMs can be observed in an existing
explicitly selected local repository. No other cache or source checkout is searched
automatically.

`k01-maven-source-closure.mjs` is a separate entry point. It uses the existing
`@xmldom/xmldom` 0.8.11 parser, rejects DOCTYPE/entities, invalid UTF-8, ambiguous
scalar/container elements, mixed namespaces and unsupported merge attributes,
and binds the parser implementation files. Configuration is kept opaque and
fingerprinted; it is never executed.

Supported declaration semantics:

- Local parent coordinates and bounded relative paths, or exact coordinates from
  an explicit local repository/artifact map. A supplied artifact-map SHA-256 must
  match; multiple candidate POM paths block, even if the coordinate is the same.
- Recursive exact property expansion, inherited raw dependency declarations
  evaluated with child properties, `project`/`pom` identity aliases, and parent
  identity aliases. Environment/settings/build-time properties are not invented.
- Dependency management and exact local imported BOMs, including a local direct
  management entry overriding an import. Conflicting imported management, parent/
  import conflicts and partial repeated inheritance definitions block rather than
  approximate Maven merge rules.
- Compile/runtime propagation, direct provided/test requirements, direct optional
  requirements, nonpropagating optional/provided/test edges, and exact GA exclusions
  carried per path. Diamonds with different exclusions are traversed independently.
- Root dependency management for transitive project dependencies. Version conflicts
  without exact management are blocked; nearest-wins mediation is not guessed.
- Explicit plugins, plugin management versions, user plugin dependencies and their
  transitive POM dependencies in a build realm separate from project management.
  Plugin configuration/executions and the implicit Maven lifecycle stay unproven.

The audit accepts literal release versions such as `1.0.0.0` and
`8.1.0.336`. Version ranges, dynamic versions, SNAPSHOT/timestamp ambiguity,
unresolved/cyclic properties, profiles, relocation, unsupported types/classifiers,
wildcard exclusions, system paths, extensions, reporting plugins, parent/BOM/
dependency cycles, path escapes and symlink ancestors produce explicit blockers.
Empty profile containers are allowed; nonempty profiles are unsupported even when
apparently inactive. Plugins and dependencies that require unsupported inheritance
merges remain blocked. This is a declared graph slice, not Maven's complete
effective model implementation.

Every consumed POM and supplied license input is reread and bound by bytes and
SHA-256. Explicit repository lookups are reprobed before return to detect a changed
candidate set. Reads use pinned directories and reject symlinks. Budgets are
512 KiB per POM, 1,000 inputs / 32 MiB consumed input bytes, 50,000 XML elements /
64 levels, 64 parent or graph levels, 10,000 dependency states and 20,000 edges.

Each model preserves its own and inherited license declarations separately, the
supplied license byte bindings and an unreviewed verdict. The tool does not match a
license name to guessed text or attach the catalog LICENSE to cached dependencies.
Presence in a repository/cache never proves a source revision/tree, source
authenticity, archive provenance, license/NOTICE completeness or legal approval.
Those source/acceptance fields stay false, with explicit missing-evidence blockers.
`declaredGraphResolved` is distinct from source/license/build acceptance.

The public summary hashes coordinates, private paths, declarations and blocker
details. It retains per-model verdicts and input hashes without raw repository URLs,
POM contents, property values or license inventories. The unsanitized library
result is in-memory only in this execution; no private report was written.

## 当前版本验收证据

The sanitized record is
[`k01-maven-closure-20261202.json`](../records/k01-maven-closure-20261202.json).
The run started **2026-12-03 02:28:37.846 UTC** and finished
**02:28:38.035 UTC**, still **December 2, 2026 in America/New_York**.
Scripts HEAD was `a5635f9044cc01a909d04ec2d156f0da98c27346`; this implementation
was uncommitted and is bound by exact hashes in the record.

The selected catalog HEAD was `d8364cd4eedd6e764b054979a3e21b3906f41e36`,
tree `36e502017702b8a7018888c99fd0b110319ac999`. Both selected POMs and the
catalog LICENSE matched committed bytes. HEAD/tree/status/index/config were
unchanged before/after. This selected-file provenance observation does not revalidate
the complete source tree, authenticate upstream, or bind a native installed artifact.

| Current execution | Result |
| --- | --- |
| Inputs consumed and pinned | 35 POMs plus one catalog LICENSE, 483,839 bytes |
| Models retained with per-model verdict | 33; rejected POM bytes remain in input bindings |
| Entry inheritance | Local root parent and exact Spring Boot parent/BOM declaration traversal |
| Core dependency edges | Six compile dependencies, version exactly `8.1.0.336`, optional false, zero exclusions |
| Exact core dependency POMs in selected repository | All six missing; no source substitution |
| Explicit plugin edge | One attempted; its exact POM missing |
| Relation observations | 107, including repeated inherited BOM references; not 107 unique components |
| Unsupported/rejected inputs | Profiles, merge directives, properties, types/classifiers, exclusions and coordinate mismatches retained |
| Source revision/tree proof by this resolver | Missing for all 33 model nodes |
| License byte evidence | Supplied only for two catalog model nodes; missing for 31 cached nodes |
| Build/native/runtime or parent acceptance | None |
| Runtime | Node v24.21.0, 256 MiB old-space cap, measured peak RSS 207,448 KiB (about 203 MiB) |
| Exit status | Expected 2, incomplete closure |

The catalog's own root/core POMs declare no license. Their effective inherited
declaration comes from the Spring Boot parent. It is kept separate from the
catalog LICENSE bytes; neither is a declaration of which license legally governs
the catalog. The two missing POM license declarations are separate model nodes.

The new fixtures plus existing source/npm/manual contracts passed **41/41**,
zero failures/skips. Coverage includes parent inheritance and child properties,
exact BOMs, management overrides, runtime/provided/test/optional propagation,
path exclusions and diamonds, plugin dependency isolation, missing/conflicting
inputs, digest replacement, duplicate XML, namespaces, reserved properties, cycles,
SNAPSHOT/range rejection, parent escapes, symlink ancestors, unsupported inherited
merges, budgets, and source/license non-promotion. Syntax and `git diff --check`
passed. The entire scripts suite, Maven, builds, browsers and services were not run.
A read-only receipt check independently reproduced all 36 input bindings, parser
hashes, the graph fingerprint and every blocker count; it measured 209,952 KiB RSS.

Repeat the focused checks:

```sh
node --max-old-space-size=256 --test --test-concurrency=1 \
  scripts/tests/k01-maven-source-closure.test.mjs \
  scripts/tests/k01-recursive-source-closure.test.mjs \
  scripts/tests/k01-catalog-source-audit.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

Repeat the exact resolver options, including catalog license inputs:

```sh
node --max-old-space-size=256 --input-type=module -e '
import { auditMavenSourceClosure, summarizeMavenSourceClosure } from "./scripts/k01-maven-source-closure.mjs";
const root = "extensions/upstream/modeling-maintenance-tools";
const report = auditMavenSourceClosure({
  entryPom: `${root}/modelingadv-core/pom.xml`,
  sourceRoots: [root],
  repositoryRoots: [".artifacts/backend-refresh-build-repo-20261109-r1"],
  licenseInputs: [
    { pomPath: `${root}/pom.xml`, paths: [`${root}/LICENSE`] },
    { pomPath: `${root}/modelingadv-core/pom.xml`, paths: [`${root}/LICENSE`] }
  ]
});
console.log(JSON.stringify(summarizeMavenSourceClosure(report), null, 2));
process.exitCode = report.sourceAndLicenseClosure ? 0 : 2;
'
```

The standalone CLI also accepts `--pom`, repeated `--source-root` and repeated
`--repository-root`. It does not attach implicit license inputs or trust caches.
CLI runs without the explicit library license inputs correctly report those bytes
as missing.

The coordinator independently replayed the exact library inputs and matched all
36 consumed input bindings, parser hashes, graph fingerprint and blocker counts.
Implementation and shared-input hashes also match the worker receipt. The
combined Maven/npm/catalog, A03 runner and manual contracts pass 48/48.
This review does not alter the unresolved catalog verdict or supply missing
dependency sources.

## 待决策/阻塞

This catalog remains unproven. The six exact platform dependencies need readable
POM/source/license inputs, and all consumed parent/BOM/plugin/dependency sources
need exact revisions/trees and full license/NOTICE evidence. Unsupported profiles,
merge and build semantics require separate bounded implementations or evidence,
not dropped declarations. Native installation/runtime artifacts, source
authenticity, independent build and complete Maven lifecycle/plugin behavior
remain separate gates.

No source catalog, existing R39 files/receipts, lockfile, task ledger or dirty user
file was modified. No Maven/plugins/scripts, network, download/install, Docker,
service, database action, commit or push ran. Only the new implementation, its
test, this guide and its sanitized record were added.
