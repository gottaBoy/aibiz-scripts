# A01 Current-Access Failure Diagnosis, 2026-11-29

The source-bound old request driver has a reproducible client pre-dispatch token race.
It can pass its first readiness check, spend the remaining margin on input/process
guards, then throw its final freshness assertion without calling fetch.
The failed current-access campaign is consistent with this race, but its specific
assertion was discarded, so the exact historical cause cannot be recovered.
No maintained Hub source was changed and no eight-service replay was launched.

## Handbook Requirement / 手册要求

An invalid-root authorization result requires a completed native HTTP rejection
and unchanged complete physical snapshots. A local assertion, missing handler
log, selected archive, metadata proxy or source-level test cannot satisfy that
requirement. Live class provenance, authorization, physical consistency and the
remaining typed-root/A02/A03 gates retain their separate evidence requirements.

## Local Observation / 本地实现观察

The original and current-access campaigns used identical
`owned-a01-root-http.mjs` bytes:
`98b50b32bcc18fbb735effdfbbe37af8b73b8a18f4e9e67d36716bf3e58d3063`.
Their complete staged model input is also identical: 17,199 files, fingerprint
`853360801eda2459451e0d9038ab37713719a24dfb0e2920c62cba77df0040a4`.
The diagnostic compares all 1,018 common input bindings and rejects any mismatch.
The failed campaign has 1,577 bindings versus r7's 1,106; actual guard duration
was not recorded, so the larger closure is an observed workload difference,
not a measured latency attribution.

The failed matrix stopped at the first editor's whitespace UPDATE, with stage
`model-dispatch`, `errorKind: assertion-failed`, and no completed UPDATE
evidence. In the old driver, `requestAttempted:true` was set before entering the
transport; it does not prove that fetch ran. Eighteen completed HTTP boundaries
were retained: eleven successful authentication/self/appdata boundaries and
seven model boundaries. Every retained complete before/after snapshot pair is
equal. All seven model request bodies/paths and response bytes match r7,
including own-root 200, foreign-root 403, parentless READ/UPDATE 403 and
whitespace READ 403. R7 completed 166 HTTP boundaries; this diagnosis rechecks
the corresponding first eighteen in each run, not all 166.

The final failed snapshot was captured at `2026-11-29T18:02:57.572Z`. The
backend login response was received no later than `18:02:43.512Z`. With the
unchanged whole-second JWT fields, 20-second lifetime and 5-second freshness
margin, the latest possible freshness cutoff is `18:02:58.000Z`: at most
428 ms after that snapshot. The corresponding r7 upper bound is 1,131 ms.
These are upper bounds from receipt timing. Login receipts intentionally omit
the JWT; actual claims and the precise last readiness/guard times are unavailable.

The provider's whitespace READ error is at log line 18,868,
`2026-11-30 02:02:55.153` (provider wall clock UTC+08:00, corresponding to
`2026-11-29T18:02:55.153Z`). It is the already accepted 403 READ, not the
uncompleted UPDATE. Its stack originates in
`PSModelDEAccessManager.getPSDevSysUser:61`, whose invalid-root branch rejects
whitespace before calling `SystemAccessManagerBase.getPSDevUserBase`.
Neither candidate target class is on that exception stack.
R7 has the same READ exception and an additional completed whitespace UPDATE
403; the failed candidate log has no matching UPDATE handler entry. Handler
log absence alone is not proof that an HTTP request was never sent.

Both runs also contain CloudClient authentication failures and missing
`ibizcloud-log` 503 checkpoints. The diagnostic counts 8/22 in the failed log
and 43/435 in r7. These counts are exact selected message/checkpoint occurrences,
not independent failed HTTP request counts. Ordinary actor login/self/appdata
requests all completed 200 before the stop. Neighboring background cloud errors
are not established as the cause of the stopped operation and remain visible.

The maintained manager refreshes current developer grants instead of using token
snapshots; the holder binds its scope to the current identity. Those changes remain
untouched. Neither static inspection nor the seven common HTTP results establishes
all of their runtime semantics.

## Current Evidence / 当前版本验收证据

Private historical inputs remain unchanged:

| Input | SHA-256 |
| --- | --- |
| Failed top-level report | `bbf53de6158c89c0e2d93d423253a165b473a08948ae9be6d483a2d3196b65ea` |
| Failed campaign report | `e1fe21afc6d8d3e4af1cee086d24d1c12edeffe0b73123ef458cb8cd5ef74623` |
| r7 top-level report | `bbd95f495eb1fa6c6ace1717b161ecda5d43d5254a5eb10a9a628134464d2fd5` |
| r7 campaign report | `02b8431feea5129f0f53f8216b56fc1e36a50b14698382da0c3f033bca032fdf` |
| Failed provider log | `f686fff884e9e80bb697804e286ba2929228cde5472aa83fa47660d1ac07d1f4` |
| r7 provider log | `be9205d32e7f462622024dc89a77f0e7f9330ff9d80a159ad7e578d761f2a8be` |

The actual runtime archive path recorded by the failed campaign is the reviewed
private current-access candidate. The diagnostic independently rehashes that
archive and its package receipt, and requires the runtime-path record to match.
That proves selected bytes and recorded archive provenance; it cannot substitute
for the live loaded-class attachment that was never reached.

| Preserved source/package | SHA-256 |
| --- | --- |
| Original A01 provider | `d274d8486e9fcd959a5484bfbcc18002146b91c30bd23fada0adda07172185c8` |
| Current-access candidate | `2e1883791fde6d4bd92d5c4c78ec69f638bdd6daf3c7f1f0c4687230b29d4fa0` |
| Candidate package receipt | `4450fc34ef0b7713f96c3e6dfa8db21099fea3d1a91ac9d8a010c6f9a0487b26` |
| Maintained manager source | `937e6369c768dcaf0dc0516550a6a075eb719aca80e51d29b969f7fe2856394b` |
| Maintained holder source | `6c68f12d1ed00c2d2b7fee96f42400c6d49d0a9907525974dc758129f2032f8c` |

The new read-only diagnostic imports the actual immutable failed-run driver
after checking its exact SHA. A controlled clock starts with 5,400 ms remaining;
a controlled guard advances 600 ms. The native old transport then throws
`ERR_ASSERTION` with **zero fetch calls**. The current transport reports
`model-pre-dispatch-token-readiness`, 4,800 ms remaining, `requestAttempted:false`,
also with zero fetch calls. No Java/provider/cloud authorization is executed
by this probe; it exercises the actual JavaScript request driver with controlled
clock, guard and fetch boundaries.

The correction changes only the owned HTTP tool. A dedicated pre-fetch stale-token
signal allows at most one normal backend login/self/appdata renewal for that
operation. It restores the unconsumed snapshot only for that signal, then uses
the renewal's complete appdata after-snapshot as the retried operation's before
boundary. Every source/process guard still runs. Any actual response, timeout,
source drift, malformed token or unrelated exception follows the existing
failure path. A second stale preflight stops without dispatch or a final physical
consistency claim. Token lifetime, 5-second freshness threshold, native request
bodies, root validation and 401/403/400/422 classification are unchanged.

Focused tests exercise the full controlled six-actor matrix: all 48 representable
invalid-root cases and 16 controls, one successful preflight renewal, repeated
preflight aging, fresh unused parentless sessions, source/route drift, actual
401, snapshot continuity, privacy and no fabricated completion.
These are source/unit tests with controlled HTTP/persistence boundaries, not
a new 64- or 166-request native campaign.
Validation finished with 57/57 focused tests and 5/5 explicitly selected private
evidence tests passing, with no skips; scoped `git diff --check` passed.

Run ordinary focused tests without private receipts:

```sh
node --max-old-space-size=256 --test --test-concurrency=1 \
  scripts/tests/inspect-owned-a01-current-access-failure.test.mjs \
  scripts/tests/owned-a01-root-http.test.mjs \
  scripts/tests/run-owned-a01-root-http.test.mjs \
  scripts/tests/run-owned-host-a01.test.mjs \
  scripts/tests/replay-owned-a01-host.test.mjs
```

Explicitly recheck actual historical inputs, with no services started:

```sh
A01_FAILURE_EVIDENCE=1 node --max-old-space-size=512 --test \
  scripts/tests/inspect-owned-a01-current-access-failure.test.mjs
```

Generate a new immutable diagnosis directory; a pre-existing output is rejected:

```sh
node --max-old-space-size=512 scripts/inspect-owned-a01-current-access-failure.mjs \
  --output .artifacts/owned-a01-current-access-failure-diagnosis-20261129-r3
```

The diagnostic records hashes of itself, its tests and the corrected driver/tests.
R1/r2 diagnostic observations remain historical; only a receipt whose
`executableInputs` match the reviewed current bytes is a current execution record.

## Open Gates / 待决策与阻塞

The specific old assertion and timestamp cannot be recovered. The proven existing
runner flaw is sufficient for this narrow tool correction, but it does not
establish a unique historical cause or prove the candidate classes correct.

The failed campaign's `currentAccess:false`, pending live class-origin attachment,
`physicalModelsUnchanged:false` and failed status remain intact. No final physical
snapshot ran; eighteen unchanged earlier boundaries do not complete that gate.
The old campaign recorded exact-process cleanup, cgroup exit, private tmpfs
unmount and unchanged cold input, with memory peak 7,253,913,600 bytes.
This diagnosis verifies the receipt bytes and those recorded outcomes; it does
not claim to have re-executed cleanup. This task starts no native services,
creates no native datadir, and performs no shared database/cache/Docker writes.

After coordinator review and resource scheduling, the next executable step is
a fresh sealed replay with the same exact candidate. **This command was not run:**

```sh
node scripts/replay-owned-a01-host.mjs --execute \
  --label current-access-preflight-r2 \
  --output .artifacts/owned-a01-host-replay-20261130-current-access-r2 \
  --current-access-provider-receipt .artifacts/owned-a01-current-access-provider-20261129-r2/report.private.json \
  --current-access-provider-sha256 4450fc34ef0b7713f96c3e6dfa8db21099fea3d1a91ac9d8a010c6f9a0487b26
```

Review the new closure hashes and any `tokenPreflight` events, complete HTTP
snapshots, actual loaded-class origins, final physical comparison and cleanup.
The 36 unsupported typed-root cases, complete A01, same-token invalidation,
nested A03 lifecycle and broader cloud authentication/logging remain open.
