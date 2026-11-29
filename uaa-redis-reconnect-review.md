# UAA Redis Reconnect Review

Checkpoint: 2026-11-28, America/Los_Angeles.

## 手册要求

Only task-owned resources and authorized runtime changes may be used. This
follow-up forbids container/process restarts, image pulls, SQL writes, Java
injection, network/hosts manipulation and arbitrary shared configuration writes.
A framework method existing in a JAR is not an authenticated recovery endpoint.

## 本地实现观察

The UAA process runs `BootApplication` from `/opt/uaa/{packages,starters,third-party}`
with no model-code mount and no remote JMX management startup flags.
It contains Actuator 2.6.14, Spring Cloud Context 3.1.1, Data Redis 2.6.10 and
Lettuce 6.1.10. The actual current starter differs from the old extracted
starter, so the audit captures and hashes the current container bytes.

The sealed Boot Redis factory is a normal singleton `@Bean`, not refresh-scoped.
The actual current starter's cache configuration and its bean methods also have
no refresh scope. `ContextRefresher.refresh()` updates the environment and
refreshes the refresh scope; it does not recreate this ordinary singleton.

`LettuceConnectionFactory.resetConnection()` is a public Java method, with no
annotation-managed JMX resource/operation. No existing application endpoint
exposing that method was established. Starting a JMX connector or invoking the
method through injected code would change the allowed task boundary.

## 当前版本验收证据

`uaa-redis-reconnect-audit.mjs` captures eleven actual runtime JARs, independently
checks their in-container hashes and preserves UAA/Redis lifecycle identities.
Its private Spring context executes the actual sealed auto-configuration,
refresh scope and ContextRefresher, without requesting a Redis connection.
All 9 checks pass. They establish that ordinary factory identity survives both
refresh operations, and that current starter scope/JMX metadata does not expose
a reset. They are not live JVM bean introspection or a recovery attempt.

The actual sealed bootstrap names these Nacos extension inputs:
`common.yaml` (404), `deploysystem-gateway` (200), and `servicehub-allinone`
(200). The current gateway cache input is still `redis:6379`. No observed input
supplies management exposure or extra-refreshable Redis-factory configuration.
Raw configuration bodies, secrets and tokens are not retained in the report.

Anonymous GETs to Actuator root, health, refresh, env, beans and Jolokia return
the same 401 response. This establishes an authentication boundary only. It
does not prove endpoint registration, authenticated availability or reset
semantics. No POST was sent.

Final private receipt:
`.artifacts/uaa-redis-reconnect-20261128-r2/report.private.json`,
SHA-256 `bf676b5c019a97d882a0cb41a518e589d115c45d878c5edca85bb018606c82b7`.

The result is `NO_ALLOWED_RECONNECT_ENTRY_ESTABLISHED`, not Redis recovery.
The earlier r1 receipt remains intact. Two Node redaction contracts, syntax
checks and `git diff --check` pass. No scripts-wide test is run.

## 待决策/阻塞

No supported, authenticated and effective connection-reset route has been
established under the current restrictions. Actuator refresh is not a verified
solution and must not be tried as an unreviewed shared change.

The login failure remains. An eventual recovery needs an explicitly authorized
supported lifecycle/reset mechanism or a future application-owned management
operation, with session/authorization and failure behavior reviewed. This
follow-up neither adds such an endpoint nor grants authority to restart.

No files are staged, committed or pushed. Shared configuration, networking,
processes, containers and databases are unchanged by the audit.

## DNS Follow-up

The apparent stale address also has a live naming cause. Read-only endpoint
metadata captured another project's `sub2api-redis` at `172.21.0.18`, sharing
alias `redis` with the task's locked Redis container. No resource belonging to
that project is modified.

The existing task Redis already registers unique DNS name `4dec8c5b3381`; from
the fixed UAA container, repeated resolution returns only the task Redis
endpoint and PING succeeds. A private, unpublished `uaa-api-local.yaml`
candidate sets only `spring.redis.host` to that existing name. It does not
change the shared gateway setting, environment, hosts, aliases or networking.
The actual sealed bootstrap/profile locator supports this application-specific
record. It is currently absent, so publishing requires a guarded expected-404
check and review; ordinary refresh still does not rebuild the Lettuce factory.

The concrete review-only procedure is
[uaa-redis-reconnect-recovery-plan.md](uaa-redis-reconnect-recovery-plan.md).
It requires explicit authorization for a controlled restart of only the
existing UAA container, including its known tmpfs log-directory prerequisite.
No restart-only success, configuration publication or login recovery is claimed.
