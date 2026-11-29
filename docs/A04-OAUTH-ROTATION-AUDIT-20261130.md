# A04 OAuth Rotation Contract Audit

Date: 2026-11-30, Asia/Singapore.

Status: `READONLY_AUDIT_COMPLETE_CLOUD_ROTATION_BLOCKED`; A04 remains `PARTIAL`.
This audit reads local source/configuration and the existing sanitized candidate
receipt. It performs no HTTP, Docker, database, shared cache, credential,
client-management or shared configuration operation. Its optional record writer
creates only the exclusive task-owned metadata record.

## 手册要求 / Manual Requirements

OAuth is an independent API security contract; the PLM manual does not specify
secret rotation or multi-node invalidation. The A04 checkpoint requires genuine
nonhuman client creation/readback, grant/principal binding, scope controls,
expiry/recovery, timely revocation, secret rotation, downstream service/alias use
and cleanup. A source contract or historical standalone receipt cannot close
the current Cloud HTTP gates.

## 本地实现观察 / Local Implementation

| Boundary | Source observation | Remaining real gate |
| --- | --- | --- |
| Real client creation | Native `POST /oauth_client_details` and independent Get exist. Loader checks deployed-system IDs before client rows. | Own exact ID, datasource/realm, collision and create/readback evidence; no client is created here. |
| Cloud identity | `RTAuthAgent` strips `oauth__`, calls native `/oauth/token`, maps `ROLE_APIUSERS` to `apiuser`; Cloud token controller requires `apiuser == 1`. | A native client with empty authorities does not satisfy that Cloud identity gate. No human or shared-client role changes are authorized. |
| Authentication transport | Cloud reads `client_id` / `client_secret` parameters. RT passes credentials through the web-client query argument. Standalone runner uses Basic plus form grant. | Verify actual controlled transport/redaction; do not reuse the candidate's `wrong-basic` label as evidence for Cloud Basic authentication. |
| Scope | Native loader reads scope `all`; Cloud `doOAuthToken` has no scope enforcement in its bound method. | Reviewed allow/deny policy and real downstream resource checks. |
| Expiry | Native runner uses TTL 60. Cloud advertises configured API lifetime; RT can reuse a native token and sets AuthenticationInfo expiry to 180. | Reconcile actual token expiry, response lifetime and per-node clock policy; these source values do not prove a live mismatch or equal lifetimes. |
| Revoke | Native mapper physically deletes rows. Native user logout targets `ibzuaa`; Cloud logout resets the current user/token category and calls RT logout/cache eviction. | Reviewed client invalidation boundary, fresh-token pre-expiry checks and independent cleanup. Logout and row deletion alone prove neither Cloud revocation nor propagation. |
| Secret rotation | Native `generateclientsecret` assigns a UUID to the returned DTO without update/save. Its guard permits Get authority; separate `PUT /oauth_client_details/{clientId}` requires Update authority and persists by client ID. No rotation/revoke mapping was observed in the inspected Cloud controller. | Generate plus separately authorized persistence/readback on the same client; old-secret refusal and new-secret success; explicit old-token/grace policy. |
| Multi-node Cloud | Alias source is `lb://uaa-api`; token generation can write authentication caches. | Owned node inventory, LB membership, exact datasource/realm and cache topology, deployment hashes and per-node/LB propagation checks. |

Endpoint-absence observations are bounded to the inspected controller. Source
assertions use explicit method boundaries/fragments; they are drift checks,
not Java execution or proof of every extension/addin or deployed JAR.

The existing candidate has eleven reported plan gaps. In particular its
`natural-expiry -> registration-delete -> post-delete-token` sequence has no
renewal, so a subsequent rejection cannot prove immediate revocation. Its
`downstream-userinfo` is only an identity endpoint, and its token step omits
authentication cache side effects. Native creation, Cloud API eligibility,
scope, rotation persistence and multi-node inputs remain separate gates.

Corrections exist only as declarative data in the new test file. They insert
renewal, pre-expiry timing, the RT prefix, cache side-effect metadata, explicit
API eligibility and downstream checks, scope policy, same-client secret
persistence/readback, credential/token policy and all-node coverage. These
tests execute no request adapter and fabricate no Cloud HTTP responses.
An empty corrected-plan issue list means only that this checklist is complete.

## 当前版本验收证据 / Current Version Evidence

Run from the workspace root:

```sh
node scripts/a04-oauth-rotation-audit.mjs --write-record
node --test scripts/tests/a04-oauth-rotation-audit.test.mjs scripts/tests/prepare-owned-service-oauth-candidate.test.mjs scripts/tests/provision-native-api-client.test.mjs scripts/tests/authorization-a04.test.mjs scripts/tests/plm-manual-reference.test.mjs
node scripts/a04-oauth-rotation-audit.mjs --check
git -C scripts diff --check
```

`--write-record` refuses overwriting an existing record. The deterministic
record is `scripts/records/a04-oauth-rotation-audit-20261130.json`; `--check`
compares it to current source bytes. It binds audit/test/candidate/native/Cloud
source hashes and checks the earlier candidate's source/config hashes. It
reads only the sanitized candidate record, not private receipts or secret
environment variables. Its historical standalone status/hash is explicitly
historical and is not current runtime acceptance.

The focused command passed 35/35 tests: new rotation audit 9, existing candidate
6, native client 6, A04 authorization 4 and manual reference 10; none were
skipped. Record comparison and `git -C scripts diff --check` passed. New-file
whitespace is also checked separately with `git diff --no-index --check`.

SHA-256 bindings:

- Audit: `34f1a05894ffeb98e3eebd1d7160488d1f95bb7bb5aebe3136284dbc719ed4c2`
- New test: `b841ccd8899c5af4c5b1b9971d4c9d328ea32f6b004b58b4122f6d8b56971f2e`
- Record: `786d2685645ba015cd0c66cada28e9fdb1c06e0bb1907aac011eef1dbae9504b`

No current runtime, image, mount, browser language/viewport/role, scope,
expiry, revocation, rotation, LB or multi-node acceptance is claimed. No
client or service was changed; there is no created business data to clean up.

## 待决策/阻塞 / Pending Decisions And Blockers

The record lists eight required input groups, all
`NOT_COLLECTED_IN_READONLY_TASK`: an owned identity and management authority;
minimal API authority and RT mapping; scope policy and resource routes;
private old/new secrets and persistence/rollback authority; old-token/grace
policy and deadlines; at least two independently addressed owned UAA nodes
plus resource/LB bindings; per-node source/image/mount/cache/datasource
inputs; expiry/recovery, pre-expiry old-token/new-grant checks and cleanup.

Those real gates require a separately authorized owned validation boundary.
Do not wait for Cloud or mutate the current shared services to obtain them.
