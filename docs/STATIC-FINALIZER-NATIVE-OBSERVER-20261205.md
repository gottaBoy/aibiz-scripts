# Static Finalizer Native Observer

Source candidate, December 5, 2026. Independent review and actual finalizer
execution remain open. This addition does not advance the certified static
frontier or close any parent.

## 手册要求

Actual verification must bind the current source/input/resource identities,
preserve native failures and independently establish cleanup. Tiny fixtures
and recorded declarations do not prove production execution or cleanup.

## 本地实现观察

`observe-static-finalizer-native-calls.mjs` is inert on ordinary import.
Explicit private descriptor and SHA environment variables activate a Node
preload. It pins its own source, the audit source, manifest and systemctl,
checks exact process arguments and derives the two allowed units from the
manifest's shared run identity.

The preload permits only the linked helper's exact bounded `systemctl --user
show` calls for those two units. Stop, reset, shell execution, other child
APIs and worker threads refuse. It captures each actual synchronous result
without converting nonzero status or a spawn failure to success. Returned
PIDs are identified honestly as native result PIDs: start ticks and executable
identity while alive are not claimed.

Private hash-linked JSONL is capped at512KiB. Each native call retains
status/signal/error, duration and output byte counts/hashes; the original
process exit code is retained. The exit footer follows later exit listeners,
and interposition remains active through them. Trace completeness describes
policy coverage, not native success or acceptance of the audit result.

The descriptor's `cleanupIndependentlyVerified` Boolean declares a prerequisite.
It does not itself establish cleanup. Before a real grant the coordinator must
review and bind separate evidence that exact units, cgroups and owned process
identities have exited. This read-only finalizer path cannot perform cleanup.

## Same-Descriptor Privacy Correction

Independent review N1/P2 found that the descriptor's hashed bytes and its
pathname-based privacy checks could describe different inodes. The original
private race controls and all earlier test results remain unchanged.

Descriptor preparation now checks regular-file status, owner, single link and
exact0600 permissions on the same O_NOFOLLOW opened fd whose bytes are hashed.
That fd stays open through the remaining source/argv/manifest/unit/trace checks.
Fresh no-follow pathname checks and fd checks compare device, inode, size,
timestamps, owner/group, mode and link count with the original fd metadata,
both after reading and after the other preparation checks. Replaced names,
symlinks and metadata drift refuse before a result is returned; the fd closes
on success and refusal.

Pinned reads also stop at their byte limit before hashing or retaining excess
input. One additional byte can be read as an overflow sentinel. A read-count
check and final metadata checks still refuse truncation or other drift.
These checks do not make the filesystem transaction atomic or protect files
after the final check/return. Input freezing, independent cleanup evidence and
whole-finalizer controls remain separate requirements.

## 当前版本验收证据

Focused tests cover inert import, exact native outcomes, policy refusals,
output/identity bounds, spawn failure, reentrancy, API restoration and the
unchanged linked helper's real cached native alias. The helper calls are
captured with controlled native results; they do not invoke systemctl.

A tiny real Node preload fixture checks descriptor/manifest binding and
private trace output. A changed manifest refuses before entry. A late exit
listener's attempted native call is refused and recorded before the footer.
Those fixture processes are Node only; no actual audit, systemctl or compiler
is executed.

Run from `scripts` with heap192/semi4 and sequential in-process Node tests:

```sh
node --max-old-space-size=192 --max-semi-space-size=4 --test --test-isolation=none --test-concurrency=1 tests/observe-static-finalizer-native-calls.test.mjs
```

The first nine-test run passed before the late-listener addition. The expanded
test then found one failure: the process exited1, while the footer still
recorded the earlier exit-event argument0. That8-pass/1-fail result is retained.
The footer now records both the effective original exit code and the earlier
event argument. The corrected complete run passes9/9,fail0/skip0/cancel0,
149.605838ms,exit0,maximum RSS58536KiB,within the60s command bound.
Its real preload fixture starts three tiny Node processes; attempted native
execution in the late listener is refused before invocation.

The separate logs are private under `wiki-client-integration-r64-20261205`.
Independent review remains required; these tests do not run the actual
finalizer or systemctl.

New correction evidence, `2026-12-05T11:46:16.522Z` UTC:

- Four separate exported-function controls ran against the unchanged original
  source. Valid0600 and unchanged0644 refusal passed; private-inode replacement
  and0644-to-new0600 replacement each failed with a missing expected exception.
  The selected run was2pass/2fail,exit1,23.449044ms. Both failures remain retained.
- The corrected complete focused suite passed16/16,fail0/skip0/cancelled0,
  exit0,137.552562ms. It includes those four controls, two later-preparation
  inode/mode drift refusals, an incremental-growth refusal and the unchanged
  original nine cases. A0644 descriptor now refuses on its opened fd before
  the later replacement hook can run.
- Actual descriptor functions are used with tiny private files and restored
  filesystem hooks/validation argv. These controls model descriptor arguments;
  the test process remains heap192/semi4. They never execute their audit fixture,
  activate a real finalizer or invoke systemctl.
- Red PID713013/start1391030,HWM65884KiB; green PID720890/start1407530,
  HWM71824KiB. Both used60s/448MiB/2MiB-stream bounds and had no resource or
  input-drift violation. The green run created exactly the three existing tiny
  Node fixture children; returned child PIDs are not start-tick observations.

Fresh private evidence is `static-native-observer-fix-20261205-b04d470c`.
The green source/test hashes are
`f4c84cb45213bf4eee96d627c5ac1836b154abba89447bb86f6b1f2a8c4bfc2d`
and `eb018ecf0cedb35366f1a403a6852102632ffd77912bd3bce075dda161f293af`.
Original9/9 and8pass/1fail histories are not relabeled as N1 coverage.
Independent corrected-source re-review is required before any use.

## 待决策/阻塞

Review the preload, exit lifecycle and proposed finalizer command before use.
Actual v6 heap96 construction/full-chain fit, a fresh audit/finalizer result,
short native-child observation limits and separate cleanup verification remain
open. No full static execution or production certificate is claimed.
