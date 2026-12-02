# M01/M02 Current Runtime Prerequisites

Checkpoint: 2026-12-01, America/Los_Angeles. M01 remains ACTIVE and M02 remains
ACTIVE. This note does not close either parent.

## Manual Requirements

Modeling/Central are independent capabilities outside the 125-page PLM manual.
Normal accounts, legitimate developer/center relationships, nonempty data,
persistent readback, cross-root rejection and cleanup are required. An
administrator label, source compilation or an empty HTTP 200 is insufficient.

## Local Implementation Observations

`ibiz-service-hub@75326cda` preserves existing `SystemGatewayException` values
in `GatewayRestController.executeDevOpsAction`. The mounted Modeling provider
still contains an older `ResponseExceptionHandler` that writes
`Errors.INTERNALERROR` for every `SystemGatewayException`. Replacing the gateway
class alone therefore retains HTTP 500.

`m02-prepare-gateway-denial-candidate.mjs` builds a private provider from the
current provider bytes and changes exactly these two class payloads in
`BOOT-INF/lib/ibiz-cloud-core-8.1.0.584.1.jar`:

- `net/ibizsys/central/cloud/core/spring/controller/GatewayRestController.class`
- `net/ibizsys/central/cloud/core/service/util/ResponseExceptionHandler.class`

All other nested JAR and provider payloads remain unchanged. Compilation uses
Java release 11, matching the original class major version 55. Existing local
JDK and 496 sealed dependencies are hash checked. No build downloads, Maven,
Docker lifecycle operations or shared provider writes occur.

The JVM probe invokes actual framework controller/handler classes with a
controlled service-hub proxy. It does not authenticate or send HTTP. Its three
stages each run five cases:

| Stage | Access Denied | Ordinary Error | Success |
| --- | ---: | ---: | ---: |
| Sealed controller + sealed handler | 500 | 500 | 200 |
| Current controller + sealed handler | 500 | 500 | 200 |
| Current controller + current handler | 403 | 500 | 200 |

## Current Version Evidence

The existing Modeling service remained unchanged during two fresh read-only
checks:

- `.artifacts/m02-current-authority-20261201-r32-no-reload/report.private.json`,
  SHA-256 `e6d1fe9acb4f9306fb023c2656a93ad10579a1ea94c2893f603f2dc125a2590f`:
  normal configured login/native self and read-only system metadata succeed;
  exact developer lookup returns zero; the ordinary account's protected DevOps
  request returns 500 while the required status is 403.
- `.artifacts/m02-current-developer-physical-20261201-r32-no-reload/report.private.json`,
  SHA-256 `aefc3bfd0d0a59d600ab21d430502702c8828abfb047d52da33b305f5938c84e`:
  both independent read-only checks return centerRows=0, exactDeveloperRows=0
  and exactDeveloperAdminRows=0 for the exact native tenant/login mapping.
  This proves that prerequisite mapping is absent, not that all centers or
  developers are globally absent.
- `.artifacts/m02-gateway-denial-candidate-20261201-r33/report.private.json`,
  SHA-256 `4e1f0e7aaf2ff2dc0953a2089f8f4c6c2346d4f32e65cad862ee36a68e431686`:
  two-class private candidate, all 15 controlled JVM cases pass.

Candidate provider SHA-256:
`ba4ad59910436fb5a92fd56d52491a43f74a06cd7552ea4f547f7c6ce13558a8`.
Retained exact rollback provider SHA-256:
`b8d04a0fde6bfcfaef15479f0b502e0ec85c065a0b49e9983fc47ded5d6d6a4c`.
Both files are private under the r33 directory. This is a disk recovery input,
not proof of recovery for the old JVM's loaded model or initializer side effects.
The candidate is not installed and loaded JVM bytes are not proven.

Reproducible commands use new, unused output directories:

```sh
node scripts/m02-current-authority-readonly.mjs \
  .artifacts/m02-current-authority-FRESH
node scripts/probe-m02-current-developer-physical.mjs \
  .artifacts/m02-current-developer-physical-FRESH \
  .artifacts/m02-current-authority-FRESH/report.private.json
node scripts/m02-prepare-gateway-denial-candidate.mjs \
  .artifacts/m02-gateway-denial-candidate-fresh
node --test scripts/m02-gateway-denial-candidate.test.mjs \
  scripts/tests/devops-gateway-error-preservation.test.mjs \
  scripts/tests/gateway-error-code.test.mjs
```

## Owned Execution Flow

1. Obtain a legitimate native center/developer mapping through the reviewed
   platform provisioning or initialization entry. The current matching center
   is physically absent. `PSDevCenter` does not publish Create, its maintained
   access manager rejects Create/Delete, and a UAA superuser does not
   automatically become a developer-center administrator. SQL insertion,
   guessed center IDs, identity headers and role substitution are not this flow.
2. Re-run the normal authority and exact physical read commands. Require one
   matching center, one matching developer object and the intended admin mode.
   Keep the native organization, person and tenant returned by the normal
   session. A failed prerequisite ends writes in that session.
3. Use the existing configuration prerequisite runner read-only first. It
   preserves native PSPF/PSPFStyle/PSAppType options; do not empty those tables.
   After legitimate developer permission and a reviewed owned namespace exist,
   use its explicit `--create-own-root` workflow. Record intent before each
   native Create; retain server-issued solution/root/system IDs.
4. Create only owned membership/resource associations through the published
   native actions. Include center administrator, ordinary member, read-only
   member, no-access member and a second center. Do not treat organization
   membership as developer/solution membership.
5. With a current owned deployment manifest and six exact source accounts,
   run `owned-central-member-http.mjs --run-id <existing-owned-run>
   --deployment-input <current-owned-input> --accounts <private-account-file>
   --output <fresh-private-directory>`. Its guard checks existing resources,
   before/after physical state, own nonempty member rows, cross-center/no-access
   exclusion and anonymous 401. It does not create an environment. The retired
   historical fixture manifests cannot satisfy this prerequisite.
6. Verify the Central browser route, center selection, switching, refresh and
   deep links in zh-CN/en and desktop/mobile, followed by fresh-session member
   readback. Record console, failed requests and expected authorization denials.
7. Remove only issued owned membership/root/solution IDs in reverse dependency
   order using native actions, then independently read back absence. A rejected
   write requires separate no-side-effect readback; absence of an issued ID alone
   does not prove cleanup.

## Decisions / Blockers

The 403 candidate cannot enter the current JVM without a shared input
replacement and JVM restart, or a separate reviewed runtime. Neither is
authorized by the private candidate runner. Before a transition, bind complete
runtime model/configuration and startup inputs, review initializer/installData
effects, and establish the required data recovery point. The model has advanced
since the JVM's recorded loaded date, so an on-disk provider rollback alone does
not prove an exact old-runtime restore.

The independent M01 data blocker remains legitimate center/developer
initialization. Fixing 500 to 403 clarifies the denial and does not provision
that identity or authorize native CRUD. No shared runtime reload, container
creation/recreation/pull, SQL write, cache flush or business broker publish was
performed in this work.
