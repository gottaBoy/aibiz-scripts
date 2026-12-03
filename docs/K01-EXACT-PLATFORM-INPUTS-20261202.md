# K01 exact platform input search, 2026-12-02

## 手册要求

This is bounded offline input acquisition for the six missing original
`net.ibizsys.plugin` GAVs at `8.1.0.336`. It does not authorize substituting
`cn.ibizlab.plugin`, changing catalog versions, running Maven or promoting cache/
JAR presence to source, license, build, native installation or parent acceptance.
The existing Maven/source/npm audits and reports remain unchanged.

## 本地实现观察

`k01-locate-exact-platform-inputs.mjs` searches only the exact version directory
for each named artifact under 26 explicit aibiz `.artifacts` Maven repositories
and the current user's Maven repository. The 26 paths are the versioned
`AIBIZ_REPOSITORY_ROOTS` constant, whose fingerprint is in the record. It does not
enumerate neighboring versions, other groups, unrelated caches, other projects
or the global filesystem. Path components are probed without following symlinks;
missing components and searched membership are recorded and checked again.

The target artifacts are:

- `ibiz-plugin-cloud`
- `ibiz-plugin-redis`
- `ibiz-plugin-mybatisplus-spring-boot-starter`
- `ibiz-plugin-zookeeper`
- `ibiz-plugin-poi`
- `ibiz-plugin-liquibase`

A standalone POM must be the exact named original and have a matching structured
XML identity. The XML parser is the frozen Maven resolver's existing structured
parser. Coordinate properties are expanded exactly; an inherited group/version
needs actual local parent POM bytes, not merely the parent's coordinate string.
Parent lookup stays within the explicit aibiz repositories, never outside the
six allowed user-cache paths. Unresolved parents, properties or malformed metadata
remain unproven. Original bytes are retained rather than regenerated.

Two explicit owned runtime JARs are also inspected. Their receipt must have the
recognized aibiz source-image contract, the current workspace, matching component/
context/path, bytes and the exact expected archive SHA-256. The retained receipt
is an ownership/input binding, not current source authenticity or acceptance.
Only six named nested JAR families are opened. Embedded Maven metadata paths and
`pom.properties` coordinates must agree. A target pair additionally requires
matching XML POM identity; a nearby coordinate is recorded as a mismatch and never
supplied to the resolver.

Archive parsing uses the existing Python standard-library `zipfile`, invoked with
`-I`, on a pinned read-only descriptor. The executable bytes and parser program are
hashed. It rejects unsafe/duplicate names, symlinks, encryption and unsupported
compression; validates selected-entry CRCs, sizes and SHA-256; and records the full
outer and selected nested JAR SHA-256. It does not extract arbitrary archive paths.
Manifest, Maven POM/properties, LICENSE/NOTICE/COPYING candidates, selected source
files and `git.properties` revision clues have separate scopes. A declared commit
does not authenticate source; an archive license candidate does not prove legal
applicability or completeness. Unselected payload CRCs and full class/resource
contents are outside the validation claim.

Bounds include 40 repository roots, four receipt-bound runtime archives, 1 GiB per
outer archive, 50,000 entries, 2 GiB declared expanded bytes, 512 MiB per declared
member, 32 MiB per selected nested JAR, 512 KiB per selected POM/source/license
entry, 64 KiB per manifest/properties/revision entry and 64 MiB total selected
bytes. The parser process has a 384 MiB address-space limit and 30-second timeout;
Node runs with 256 MiB old-space.

Identical observations of the same original POM hash deduplicate. Distinct
original hashes, unresolved competing candidates or incomplete searched inputs
prevent a unique input verdict. Verified original POMs can be copied by SHA-256
into a newly created private `.artifacts/k01-exact-platform-inputs-*` directory,
mode 0700, with files mode 0600 and digest readback. The resulting explicit map
contains the original bytes and pinned hashes only. Fixtures demonstrate feeding
all six originals through this map into a separate frozen resolver call, then
rejecting a tampered mapped POM.

## 当前版本验收证据

The sanitized record is
[`k01-exact-platform-inputs-20261202.json`](../records/k01-exact-platform-inputs-20261202.json).
The final read-only run started **2026-12-03 03:07:11.695 UTC** and finished **03:07:12.596 UTC**,
still **December 2, 2026 in America/New_York**. Scripts HEAD was
`33a2e1e56fc094e68dda47d4076fc791377ae8f4`; the two uncommitted implementation/
test files are bound by hashes in the record.

| Search scope | Current result |
| --- | --- |
| Exact repository directory probes | 156 missing across 26 explicit aibiz repositories |
| Exact user Maven directory probes | Six missing, limited to the six named GAV paths |
| Per target | 27 missing exact-version directory probes |
| Owned runtime archive inputs | Two, exact retained receipt and archive hashes matched |
| Outer archive membership | 1,265 and 593 entries, all names/schema/bounds inspected |
| Named nested JAR observations | 12 observations, six distinct nested archive hashes |
| Embedded target identities | Zero; all 12 matching-name metadata observations have different coordinates |
| Sources / license / revision clues in the selected scope | No selected source, LICENSE/NOTICE/COPYING or git revision entries |
| New unique exact GAV inputs | **0 of 6** |
| Missing input blockers | Six explicit `missing-or-unproven-exact-original-pom-input` |
| Private acquisition map | Created, read back, SHA-256 bound, zero artifact inputs |
| Resolver replay with acquired current inputs | Not run: there are no newly acquired exact inputs |
| Source/license or parent acceptance | None |

The selected archives contain `cn.ibizlab.plugin` / `8.1.0.584.1` metadata,
recorded using coordinate/entry hashes. The locator does not claim to have resolved those modern
POMs' inherited identities or licenses; their metadata mismatch is enough to
exclude them from the requested exact map.

Measured Node peak RSS was **214,152 KiB** and archive-parser peak RSS was
**23,460 KiB**. Their conservative peak sum is 237,612 KiB (about 232 MiB), below
512 MiB. The expected CLI status is 2 because none of the exact inputs was proven.
Search fingerprints omit measured RSS so they can be replayed deterministically.
The final replay reproduced all 162 probes, both archive bindings and all six
distinct nested metadata bindings. It reread the earlier private empty map and
created no additional private output; the assertion wrapper exited 0.

The focused locator/Maven/npm/manual suite passed **44/44**, zero failures or
skips. Fixtures cover exact/absent identities, actual parent/property expansion,
conflicting original hashes, byte-identical duplicates, pinned map replay and
tampering, embedded metadata disagreement, nearby-coordinate rejection, receipt/
archive digest mismatch, unsafe paths, duplicate ZIP names, symlinks, encrypted/
unsupported compression, CRC corruption, excessive sizes/counts and non-promotion
of source/license/revision observations. Syntax and whitespace checks passed.
The full scripts suite, existing catalog source audit, Maven, builds, browser and
native marketplace flows were not run for this task.

Repeat from the workspace:

```sh
node --max-old-space-size=256 scripts/k01-locate-exact-platform-inputs.mjs
node --max-old-space-size=256 --test --test-concurrency=1 \
  scripts/tests/k01-locate-exact-platform-inputs.test.mjs \
  scripts/tests/k01-maven-source-closure.test.mjs \
  scripts/tests/k01-recursive-source-closure.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

The CLI creates one fresh private output and emits a sanitized report. The library
can run with no output path for a fully read-only replay. Raw absolute paths,
POM/license contents and archive metadata payloads are omitted from public records.

Coordinator review matched all five implementation/frozen-input hashes and
reran the 44 focused contracts successfully. Its independent output-free local
replay reproduced the root-list fingerprint, all 162 probes, both exact archive
bindings and the searched-input fingerprint. It again found zero exact original
inputs. This confirms the bounded search result only.

## 待决策/阻塞

All six exact original GAV inputs remain missing within the searched scope.
This is not a claim that they are absent everywhere, nor an exhaustive search of
all historical archives. Unsearched archives, unrelated caches, source checkouts
and services were deliberately outside the bounded acquisition contract.
No old POM was invented from a filename or reconstructed from a modern artifact.

An authorized follow-up needs either the exact original artifacts/parent inputs
or a separately justified additional owned archive/repository scope. Source
revision/tree binding, authenticity, complete license/NOTICE applicability,
transitive source closure, independent builds and native installed/runtime artifact
binding remain open. No catalog, lockfile, existing audit/report, task ledger or
dirty user file was edited; no network/fetch/download, Maven/plugins/install,
service/Docker/database action, commit or push ran.
