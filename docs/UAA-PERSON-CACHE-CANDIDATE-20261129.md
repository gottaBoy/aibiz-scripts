# UAA Person Cache Candidate: 2026-11-29

This is a private, prepared archive candidate for the narrow native
`SysPersonServiceImpl` Employee-cache invalidation change. It is not deployed,
does not replace a shared package, and does not claim notification or shared
runtime acceptance.

## Inputs And Runtime Binding

The candidate is bound to the reviewed r4 source/runtime receipt:

| Input | SHA-256 |
| --- | --- |
| r4 report | `caf6d7e2dec5dd0e1e94b3e425d204c75a537f34e1aaf2f6f57bd34b089a8a3b` |
| original `SysPersonServiceImpl.java` | `adbbac30ebf8ed7b41a3f6adaf8a872b0709ca1c2222d4e20b25b5d204680c2a` |
| candidate `SysPersonServiceImpl.java` | `4305994dc80d73866e96145906379c5bd1b66d738eb57f2539277dbbc2e21bba` |
| archive overlay helper | `dbda82c828e18a41facd1de8246a4456a2600d6e40c45c6ebd44d8c3c1be63d4` |

The preparation rechecked the current `ibizlab-uaa-api` container read-only:
UAA image `sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c`,
AllInOne image
`sha256:0823e8b5dd2b48f900253ccfc27dbafb4d4ca1b9217881249b58b07c3f203a90`,
and the actual UAA command classpath order
`/opt/uaa/third-party/*:/opt/uaa/starters/*:/opt/uaa/packages/*`.
The running `/opt/uaa/packages/uaa-user-reconstructed.jar` hash was
`5cdf60e55059553a752683234049d5cc83138fbee3067e329ed74b620a929cd7`, equal
to the extracted r4 dependency input.

The exact 267-JAR dependency set and Java toolchain come from r4's current UAA
runtime extraction. The original module and core/API rollback inputs are
preserved in the private candidate directory.

## Candidate Packaging

The private r11 report is
`.artifacts/uaa-person-cache-candidate-20261129-r11/report.private.json`
with SHA-256
`8ffebcf4e3a5b84a8757a8d2216314b5188708f1b28411ffac17a4a210aef368`.
The candidate module is
`.artifacts/uaa-person-cache-candidate-20261129-r11/payload/uaa-user-reconstructed.candidate.jar`
with SHA-256
`b2dac947a3ffabc170d7fb8d6eb9c025c9fb63a56bcc062a8431d19dfe0d9102`.
The candidate outer package envelope is
`.artifacts/uaa-person-cache-candidate-20261129-r11/payload/uaa-packages.candidate.jar`
with SHA-256
`4e546ee6816dd5285970bbada740d90ca2ef6b92a62c57dab7dfbca49b1bc6c3`.

The existing archive overlay helper changed exactly one inner module entry:
`cn/ibizlab/core/ad/service/impl/SysPersonServiceImpl.class`. The outer envelope
changed exactly one nested entry:
`packages/uaa-user-reconstructed.jar`. Every other archived payload hash was
unchanged. The original module and original envelope are retained as the
rollback inputs; restoration is limited to those exact package assets.

The shipped class is major 52. The r4 compile outputs were major 61, so they
were not packaged. Both original and candidate source were rebuilt with
`javac --release 8` against the same r4 dependency order, producing major 52
classes. The shipped class and the release-8 rebuild have equal SHA-256
`1468f8ae95fb737dceffe58ed6a647f4f6c8c9eb3615d9b20fac9fe040fd6a70`;
the candidate release-8 class is
`2058aa509b930cc93a9d8f6f075da8b43ab63984bbd6efcae28c5c0e8a5e45c6`.

The method-level `javap -c -p` comparison recorded no differences between the
shipped service class and the release-8 rebuilt original:
`differences=[]`, `nonTargetDifferences=[]`. The report still records
`sourceRebuildIsNotOriginalClosure=true`; reconstructed source provenance is
not silently promoted to original-source provenance.

## Packaged Native Load

Separate JVMs loaded the original module and candidate module with the UAA
classpath order preserved after replacing exactly one original dependency row at
the packages slot. The receipt records all 267 ordered entries and the target
module index `266`; the target module occurs exactly once in both classpaths.
Both loaded `SysPersonServiceImpl` from the expected module JAR, verified its
class SHA-256 against the expected shipped/rebuilt class, and ran
the r4 native probe's real `create`, `update`, `freeze`, and `remove` scenarios.
The packaged scenario results matched the r4 old/new controlled-boundary
results: only the candidate clears the Employee cache after successful
create/remove, update and disable retain their existing clear, false/DAO
exception paths do not clear, role cleanup precedes remove, and cache failures
remain visible.

This is a class-load and controlled native-method comparison. It did not use
the shared database, authenticated HTTP, real Redis cache, actor accounts,
Docker lifecycle operations, package replacement, service restart, or
notification delivery.

## Verification And Remaining Gates

The focused candidate-preparation tests cover source/report pins, bytecode
divergence reporting, exact archive payload auditing, and no-mutation guards.
The candidate was generated with:

```sh
node scripts/prepare-uaa-person-cache-candidate.mjs \
  .artifacts/uaa-person-cache-candidate-20261129-r11
node --test scripts/tests/prepare-uaa-person-cache-candidate.test.mjs
```

Before any shared transition, the coordinator must review the exact module and
outer-envelope hashes, rollback inputs, current provider/package mount inputs,
fresh process class origins, and full notification/runtime acceptance. Physical
database disabled-state mapping, real cache invalidation, restart durability,
multi-node behavior, and actor-directory/notification readback remain open.
