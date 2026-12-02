# PLM Project Removal Candidate

Checkpoint: 2026-12-02, America/Los_Angeles.

## 手册要求

A standalone board deletion must preserve the project's minimum-board rule.
Permanent project deletion must handle its own boards, columns and swimlanes,
preserve unrelated projects and enforce the parent's deletion permission.
Source compilation, controlled runtime tests and private packaging are separate
from authenticated shared-runtime acceptance.

## 本地实现观察

The maintained runtime establishes a read-only cascade context inside the
existing one-to-many and custom-relation deletion dispatch. The context binds
the parent runtime/key, child runtime, exact relationship identity, system and
current ActionSession. Invalid/no-session cascades keep the original dispatch
without receiving an active grant. Nested, exception, thread and out-of-order
cleanup fail closed.

The board model obtains its stored parent before checking the context. Only a
matching framework cascade with parent DELETE permission skips the last-board
count. Ordinary board deletion continues to the original parameterized count
guard. The standalone relationship and both embedded models now declare
project-to-board DELETE cascade; column/swimlane DELETE relationships remain
in force.

The runtime change is committed as `ibiz-service-hub@121a8748`, the four model
files as `plm@4265dc574`, and the first regression as `scripts@47aac05`.
The parent-scoped missing-child classification was separately committed as
`ibiz-service-hub@ff7989a3`.

## 当前版本验收证据

`KANBAN_VERIFY_NATIVE_CANDIDATE=1 node --test scripts/tests/kanban-project-removal.test.mjs`
passes four tests, including nine controlled Java/Groovy cases. The native case
is opt-in because its exact historical dependencies are private; ordinary
contract tests do not require private receipts.

`prepare-plm-project-removal-candidate.mjs` copies the current existing PLM
provider and checks its hash independently inside the service before and after
building. It extracts the real dependency set, parses the original Boot
classpath with SnakeYAML and compiles against that order. It does not compile
unrelated dirty ActionSession/cache changes into the release candidate.

The candidate changes thirteen classes inside exactly one nested
`ibiz-runtime-8.1.0.584.1.jar`. These include the two cascade context classes,
the runtime base and its anonymous classes, and the parent-scope access manager.
All other provider entry payloads retain their hashes. A private JVM resolves
the three primary classes from the candidate module.

The builder retains an exact provider rollback file and copies the four
maintained model inputs into the private output. It does not replace a service
file, restart a JVM, execute business HTTP or write a database.

The existing service mounts the maintained `plm/model` directory read-only.
Therefore these model edits are pending mounted inputs, not an isolated
deployed-model snapshot. The package does not prove which model bytes the
running JVM has cached. Provider/hash/container stability must not be presented
as loaded-model parity or full rollback proof.

## 待决策/阻塞

The current shared runtime has not loaded the new runtime classes. The owned
Kanban reproduction remains registered and uncleaned; the new source tests
do not change that result.

The next transition must bind runtime classes and model inputs together,
establish the required model/data recovery point, and verify real authorized
parent deletion, standalone last-board refusal, cross-role denials, descendant
absence and cleanup. An on-disk provider rollback alone cannot restore an
unknown cached model or initialization side effect. No parent item closes from
this candidate.
