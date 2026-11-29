# A04 Owned Service OAuth Candidate

Date: 2026-11-30, Asia/Singapore.

This is a source-bound, read-only candidate and plan. It does not create a
client, role, token, cache entry, database row, configuration update, Docker
resource, or deployment. The complete A04 HTTP item remains `PARTIAL`.

## Manual Requirements

A04 needs a nonhuman API client, a real `client_credentials` exchange, exact
principal binding, wrong-credential refusal, downstream use, expiry, revocation,
rotation, and cleanup. A normal `/v7/login` PASSWORD exchange, a person with
`ROLE_SUPERADMIN`, or a page that merely exposes an OAuth form is not that
evidence.

## Local Implementation Observations

The current standalone UAA source exposes native client registration and
cleanup:

| Operation | Native path | Source-bound observation |
| --- | --- | --- |
| Create | `POST /oauth_client_details` | DTO accepts `client_id`, `client_name`, `client_secret`, `scope`, `authorized_grant_types`, `authorities`, and `access_token_validity`. |
| Read and collision checks | `GET /oauth_client_details/{clientId}`, `POST /oauth_client_details/checkkey`, `POST /oauth_client_details/fetchdefault` | Exact ID and fetch checks are available before and after a controlled run. |
| Token | `POST /oauth/token` | Standalone runner uses HTTP Basic and form `grant_type=client_credentials`; the client is nonhuman, scope `all`, authorities empty, and TTL 60 seconds. |
| Remove | `DELETE /oauth_client_details/{clientId}` | Mapper performs physical deletion; no logical enabled/tombstone field was observed. |
| Secret action | `POST /oauth_client_details/{clientId}/generateclientsecret` | Native action exists, but it has not been invoked for a current owned service client. |

The Cloud UAA source separately exposes `POST /uaa/oauth/token`. It validates
the client ID and secret, requires `apiuser == 1`, accepts
`client_credentials`, and uses the authenticated client as the token principal.
The `doOAuthToken` method does not visibly enforce a scope value. `RTAuthAgent`
has a separate bridge: a username beginning with `oauth__` is stripped and
sent to `/oauth/token` with `grant_type`, `client_id`, and `client_secret`.

The current `CloudClient.json`, PLM provider, modeling provider, and service
runner configurations remain `PASSWORD` clients. Their auth script sends
`loginname` and `password` to `/v7/login`; the current `cloudclientutil`
settings use `aibizhi` defaults and `lb://ibizcloud-uaa/v7/login`. They do not
provide a reviewed private `CLIENT_CREDENTIALS` service input or bind a
private `oauth__` client to a downstream service.

Cloud logout calls `resetUser` for the current authentication user. The bound
Cloud source contains no client-specific token revoke endpoint and no Cloud
secret-rotation endpoint. Therefore standalone client deletion is not evidence
of Cloud downstream revocation or rotation.

## Current Version Acceptance Evidence

The reusable receipt is
[`a04-owned-service-oauth-candidate-20261130.json`](../records/a04-owned-service-oauth-candidate-20261130.json),
SHA-256
`9c87424d592b450aa65cf440f579d06f12dab00077f069a527c84678cb760b1b`.
It records 25 source/config bindings, four JAR bindings, and three historical
receipt hashes. It stores no credential, Basic header, token, or raw response.

The source and runtime bindings include:

- `UAARestController.java`: `d66554fb736cf6b7e63bcd9c6ad262c51ca98f5facfcb50836c5dbc3ba682fd9`
- `RTAuthAgent.java`: `5c379388dc3c0f775548aef5cba2067d151d2c1de4d750750b23ba6838cd4541`
- PLM provider config: `387e7dbbfedc854d089320f9647914e100d291d6a0530e090510dc9453d9b54e`
- Modeling provider config: `2180cec7129abaff2f4d0b20d80fe317ae97920181fd0e5c91c8268104bd31b2`
- `ibiz-cloud-uaa-core-8.1.0.584.1.jar`: `31e651388917a3558df89ac3da3ad84c8f2e73a6dea0686a81331ea01b873b2b`
- `ibiz-plugin-cloud-8.1.0.584.1.jar`: `f51a4b9c7e4e778a7df72878c9249c9a9ed3484f73535c0d8d61d1baad561d19`
- `spring-security-oauth2-2.3.8.RELEASE.jar`: `90a48f7c6244fcb6700aa300a1f42fffcae01b3dd46c722e12476bbc716de4e1`

The historical classification receipt reports one enabled identity for each
configured `plmservice` and `modelingservice`, with
`nativeApiRoleCount=0` and `nativeSuperRoleCount=1`; both are therefore
ineligible for a client-credentials probe. The historical service OAuth
receipt reports successful PASSWORD token and userinfo observations but
`client-credentials-not-configured`. The historical standalone native receipt
passed its own create, grant, natural expiry, immediate deletion check, and
cleanup contract; it does not prove Cloud downstream use.

The candidate builder and focused tests are bound as:

- `scripts/prepare-owned-service-oauth-candidate.mjs`:
  `d0524d5e33aefdaa8204d2cf76a661a4acde8614842e8d02e28268e3d54af11d`
- `scripts/tests/prepare-owned-service-oauth-candidate.test.mjs`:
  `c45e83f428b330ffb6d34b528453a210cba454356f66687e0e74893ec383f8be`

Focused validation:

```sh
node --test scripts/tests/prepare-owned-service-oauth-candidate.test.mjs
node scripts/prepare-owned-service-oauth-candidate.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

The A04 candidate test suite passes 6/6. The candidate command reports
`CANDIDATE_BLOCKED_NO_PRIVATE_OWNED_CLOUD_CLIENT`, `realNativeCloudHttpExecuted=false`,
and `fullA04HttpAcceptance=false`.

## Candidate Plan and Negative Controls

The plan is bounded to one future owned run:

1. Register one random run-owned client through the native management API with
   only `client_credentials`, scope `all`, empty authorities, and a short TTL.
2. Read the exact row and verify `apiuser == 1` before requesting a token.
3. Exchange at `/uaa/oauth/token`, reject a deliberately wrong secret, and bind
   the returned principal to the exact client.
4. Exercise a private downstream path through the `oauth__` bridge and the
   exact `lb://uaa-api` alias.
5. Check natural expiry, then check deletion or the reviewed invalidation
   boundary before the conservative expiry deadline.
6. Exercise a reviewed secret rotation action and remove only the exact
   run-owned client.

The candidate refuses to reinterpret PASSWORD as OAuth, refuses partial
`AIBIZ_OAUTH_CLIENT_ID`/`AIBIZ_OAUTH_CLIENT_SECRET` input, refuses a client
without `apiuser == 1`, rejects wrong Basic credentials, treats unsupported
grant types as negative controls, does not invent Cloud scope enforcement, and
does not call logout a client revoke. A revocation check after natural expiry
cannot pass as immediate revocation.

## Pending Decisions / Blockers

1. A private client ID and secret owned by this validation run are absent.
2. No current private service configuration binds that client to a downstream
   provider; the existing services remain shared PASSWORD clients.
3. Cloud revocation and secret rotation contracts are not present in the bound
   source and require a reviewed controlled boundary.
4. No Cloud alias/downstream, expiry, revocation, or rotation HTTP request was
   made under this no-write task.

These blockers keep A04 complete HTTP acceptance open. The next run needs a
separate owned identity and cleanup authority; it must not alter the current
shared services or reuse their credentials.
