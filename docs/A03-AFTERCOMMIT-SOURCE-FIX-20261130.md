# A03 afterCommit outcome source fix

`ibiz-service-hub@9d6a84cb` fixes the reproduced A03 outcome bug in
`ActionSession.execute`: when Spring has committed the database and an
`afterCommit` observer raises an exception, future actions run on the commit
path. Future rollback remains reserved for an actual rollback outcome, and
secondary future errors are suppressed on the original exception.

The new H2/Spring regression covers committed-row readback, future commit,
future-commit failure suppression, before-commit rollback, real rollback
failure preservation, rollback-only outcomes, cleanup and parent pending
future actions. The focused source/compatibility runs reported 18/18 and 4/4
passing in the private worker receipt.

This is a source and isolated regression result. The current native deployment,
clean reactor build, external/manual transaction callers, async worker
lifecycle and loaded runtime bytes remain unverified, so A03 remains BLOCKED.
The earlier A02/A03 audit record is historical; its known-defect fixture is
updated to expect the fixed commit outcome in the current source test.
