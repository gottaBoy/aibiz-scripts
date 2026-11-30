# M01 Central Grid Maintained Fetch Repair

Date: 2026-11-30, Asia/Singapore. Scope: maintained model and offline contracts only.

## 手册要求

Development / Modeling IDE are outside the PLM manual's 125-page scope.
Source coherence does not close M01, establish row isolation, or prove a loaded JVM
uses the repaired model.

## 本地实现观察

The vendor worktree was clean before editing. Its maintained
`PSSYSAPPS/Central/PSAPPDEVIEWS/PSDevSlnGridView.json` now changes exactly two IDs
from `FetchDefault` to `FetchCurDCSLNUser`:

- `/getPSControls/2/getFetchPSControlAction/getPSAppDEMethod/id`
- `/getPSControls/2/getPSControlHandler/getPSHandlerActions/5/getPSAppDEMethod/id`

All other bytes, IDs and metadata, including the original lack of a trailing
newline and handler `READ`, are preserved. The source SHA-256 changes from
`b4c04b664cbcd1508edcaa684fd510de7b2a885139367d6fe02b834b77c1e5ce` to
`c1de5099097206d8395b61819d6c76cfea6cd595b5ce2704bd5f9eca97a699f7`.
The published member POST/READ route, native and structured current-person
predicates, center scope, and both admin branches remain unchanged.

`node scripts/prepare-native-service-candidate.mjs [--member-binding] --output <private-output>`
reproduces candidates under `.artifacts/native-service-migration/`. New version 5
receipts accept only the pinned original broken pair or exact maintained repair.
They record `fetchCorrection.status` as `applied` (two changes) or
`already-present` (zero changes and byte-identical view output). Other six source
files remain pinned; partial fixes, unrelated bytes, changed queries and unscoped
scheme `FetchDefault` publication are rejected.

The fixture and its source commit/revision remain historical baselines. Explicit
version 4 verification reproduces historical receipt/output expectations and
allows only this exact maintained view advancement, reporting
`sourceCompatibility.legacyViewSourceAdvanced`. It never rewrites a receipt.
This compatibility is read-only verification; a fresh version 5 receipt is needed
for staging against the repaired source's input hash.

## 当前版本验收证据

- `node --test scripts/tests/native-service-candidate.test.mjs`: passed, including
  both source states/modes, partial/unrelated negatives, original version 4
  preparer compatibility, stale version 5 rejection and unchanged input/output checks.
- `node --test scripts/tests/central-member-route.test.mjs`: 9/9 passed; exact
  opt-in route and composed staging contracts remain intact.
- `node --test modelingservice/tests/native-central-route.test.mjs`: 20/20 passed;
  the actual maintained grid, app method/dataset, publication, structured/native
  queries, Java interfaces and SDK route are checked together.
- Read-only `--verify-receipt` passed for the existing private
  `canonical-current-input-20261129-r1` and `canonical-current-view-20261129-r1`
  receipts; both remain version 4 and unaccepted.
- `git diff --check` passed in the vendor, scripts and modelingservice repositories.

Tests create and remove only their own temporary fixtures; SQL checks use
in-memory SQLite. No Docker lifecycle/download, shared database/config/cache write,
reload, commit or push was performed.

## 待决策/阻塞

Legitimate native account/development-user identity mapping, current-person and
center context, fail-closed missing identity, expiry/access mode/target scope,
nonempty native navigation, cross-user/cross-center denials, and the loaded JVM's
actual model/publication remain unaccepted. Browser language/viewport coverage,
fresh-session readback, and editor workflows still require independent runtime
evidence; no task checkpoint is closed here.

The existing frozen native parser and historical SQL harness still pin the old
preparer/view bytes. They were not repinned or executed in this scope; a new
native-generation campaign needs explicitly versioned inputs before it can
produce current implementation evidence.
