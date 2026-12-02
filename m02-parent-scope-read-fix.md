# Authorized Parent Scope: Missing Child Result

Checkpoint: 2026-12-01, America/Los_Angeles. Source candidate only; no shared
deployment, JVM restart or business data mutation was performed.

## Trigger

The real five-role project/work-item flow completed 35 checks and proved
same-token membership revocation, but cleanup failed after an authorized
administrator deleted its owned work item. DELETE returned 200 and GET on the
same nested project/work-item route returned 403 instead of 404.

Private evidence:
`.artifacts/native-project-role-20261201-r3/report.private.json`, SHA-256
`10ee8a67f357a8cc438e1f8ad483b81e30d024066c386330e669ddc7d923126e`.
The parent agent owns precise cleanup of that fixture. No identifiers or
credentials from the fixture are published here.

## Cause And Change

The authoritative `work_item` model selects `MASTER_SELF` access mode and maps
the nested project's READ privilege. The runtime's parent-scoped branch queried
the child before checking that mapped parent privilege. Its empty-result helper
threw `Errors.ACCESSDENY`, preventing the normal Get action from returning its
missing-data result.

The maintained `DataEntityAccessManager` now checks the mapped parent operation
before looking up the nested child. Within an authorized parent only, no matching
child results in `Errors.INVALIDDATA`. The maintained response handler maps that
typed error to 404. A caller without parent permission receives the existing
false/403 outcome without any child SELECT, regardless of whether the requested
child exists. A child belonging to another parent and a missing child have the
same 404 inside an authorized parent scope.

The same ordering applies to the `MASTER` parent-controlled branch because it
calls the same scoped lookup helper. Unscoped lookup, batch lookup, SELF access,
child state checks, mapped operation selection and input-parent association
validation remain unchanged.

The observed current PLM provider disk copy, SHA-256
`aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965`,
contains the old parent helper bytecode with constant ACCESSDENY (`iconst_2`).
This is on-disk observation, not an independent loaded-class proof.

## Verification

`DataEntityAccessManagerParentScopeTest` compiles the actual maintained runtime
class and response handler and runs eight JUnit tests against H2, real
`SearchContextDTO` parameter bindings and controlled parent authorization:

- authorized parent reads a child, physically deletes its own test row, then
  receives typed 404 in both MASTER_SELF and MASTER;
- unauthorized parent cannot distinguish existing, foreign or missing children
  and never issues a child query;
- wrong-parent and missing IDs share 404, including SQL-shaped ID input;
- existing child state denial remains false/403;
- MASTER without an explicit mapping preserves scoped READ;
- Create association mismatch remains ACCESSDENY and does not rewrite input;
- unscoped missing keys retain ACCESSDENY/403;
- surviving fixture data remains unchanged by authorization checks.

Result: 8/8 pass, no skipped tests. Logs are private under
`.artifacts/m02-parent-scope-read-20261201-r5/logs/`; test log SHA-256 is
`7c3719ab89617bd6a3f5017f3b846c539540d205ec99a7d7579115462fd42ee8`.
The focused compilation is not a clean reactor build or real Servlet/API proof.

## Remaining Gate

The new classes are not loaded into shared PLM. A reviewed source-to-provider
package and shared runtime transition, followed by real role/nested-route
readback and exact cleanup, remain required.

The Kanban fixture's separate last-board deletion guard is a lifecycle/model
issue. It must not be bypassed with forced SQL writes or reassignment to another
project, and is not repaired by this missing-child classification change.
