# UAA Redis Recovery Plan

Checkpoint: 2026-11-28, America/Los_Angeles.

```yaml
status: REVIEW_ONLY_NOT_EXECUTED
requiresExplicitAuthorization: true
restartOnlyPrecondition: FAILED_DNS_ALIAS_COLLISION
```

## 手册要求

Do not create/rebuild/pull containers, restart another service, change shared
networking/hosts/IP tables, inject Java, write SQL or operate another project.
This file contains reviewable future commands, never an automatic executor.
The current user restriction still forbids the UAA restart.

## 本地实现观察

The shared `redis` DNS alias is ambiguous. One actual UAA lookup returned both
the current and old addresses. A read-only Docker start-event observation then
captured the external `sub2api-deploy` project's `sub2api-redis` running at
`172.21.0.18` with alias `redis` on the same network. Its endpoint disappears
between restart attempts, explaining why a single inspection can miss it.
The audit does not change that container, its data or networking. A bare UAA
restart is therefore not an accepted solution.

The existing aibiz Redis container already registers unique DNS name
`4dec8c5b3381`. UAA resolves that name only to the locked Redis container and
receives PONG through it. Its full 64-character container ID does not resolve
and must not be substituted. No new alias, rename, network or IP is needed.

The actual sealed Nacos locator uses application/profile configuration
`uaa-api-local.yaml` in group `ibiz_config_group`, default namespace. Its current
read is 404. The reviewed candidate creates only this record:

```yaml
spring:
  redis:
    host: '4dec8c5b3381'
```

The host is an existing Docker DNS name, not an IP address. It is bound to this
Redis lifecycle. Replacing that Redis container requires a new plan.
The shared `deploysystem-gateway` record and its generic `redis` setting remain
outside this change. Other products' factories and the external project's
network/resources are not changed.

The actual Nacos locator JAR matches the container:
`10e24eb3dc1d306935c147107a2c539cbb93c0164709c316316d9818ec56ebe8`.
Its application/profile source is added after shared/extension sources with
higher precedence. The fixed UAA's actual startup log records active profiles
`sys,nacos,api,dev,local`; local is last in that chain and is added first by the
sealed locator. An environment override for `SPRING_REDIS_HOST` would stop this
plan; none was observed.

## 当前版本验收证据

Exact target:

| Input | Bound Value |
| --- | --- |
| UAA container | `1e62ca52d8872ca0c849d28cf7882ebba9ce65a5af8544e381c88e7af47e03b9` |
| UAA image | `sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c` |
| Redis container | `4dec8c5b3381aa146df8984bec05a44d5b325990be667ad52ecd2d8c09aca9df` |
| Redis image | `sha256:59c08762bdbcf53fa132aa0bae464a57a1309dc3fff8a034bb3e16d7a0b30ec5` |
| Compose project/service | `compose` / `ibizlab-uaa-api` |
| Compose working directory | `/home/my/workspace/ainfra/aibiz/plm/deploy/compose` |
| Compose config-hash label | `860e9b297091cffd65a4b59749695a1988d5878c589360ebcde49f155c505e6c` |
| Config hash | `95ab49ae1df25254513bdf35522910da71be77f552634b4558a41c0b6cebbf06` |
| Environment hash | `8a8f0f414e080cbcea5de0defe7b460cff1d0efc32591423778fe275eb76686e` |
| HostConfig hash | `b8ef1c6619d71f904d47d1f06ee0ab5ff127f7e95456da6df6c02c4272c1e664` |
| Mount hash | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| Network | `compose_agent_network`, ID `00ac798f29859c104c80f2881ab1dcf9a6c0677705942b77c005ea33fdde3730` |

Hashes use SHA-256 over JSON.stringify of the corresponding inspected field;
credentials/environment values are never printed. Full labels, DNS samples,
configuration input hashes, source payload and expected 404 are bound privately:

- `.artifacts/uaa-redis-reconnect-name-20261128-r1/`
- `.artifacts/uaa-redis-reconnect-recovery-plan-20261128-r2/plan.private.json`,
  SHA-256 `0f5eafced30a75f0ceb8a137bc5b7f50a8a0b16ad1a5e13a1828e1a1e3d555c3`.
- `.artifacts/uaa-redis-reconnect-dns-owner-20261128-r2/report.private.json`,
  SHA-256 `ea4e106c880aa3bcf0511fd5f3f11c94a3cd2d0189ff0a2e9f0c16104e12d379`,
  captures the external container/address/alias/project metadata at
  `2026-11-29T06:06:45.091Z` (November 28 local time).

The original failed DNS precondition and r1 plan remain intact. Three candidate
name contracts and two redaction contracts pass; no configuration is published
and no restart is executed.

## 待决策/阻塞

The following steps are contingent on explicit authorization. They do not
require container recreation, image rebuild/pull or network changes.

1. Recheck the fixed container/image/ownership labels, all hashes, shared network
   identities and current sealed JAR hashes. Use only whitelisted metadata in
   output. Stop on any drift.
2. From the fixed UAA container, repeat the existing unique-name lookup and PING.
   Compare the resolved address to the currently inspected locked Redis endpoint;
   do not put that address into configuration. Stop on an extra address or failure.
3. Through the already authorized Nacos management channel, confirm the exact
   application/profile tuple has no unrelated consumer and the record is still
   404. Publish only the candidate payload; read back and verify its SHA. Stop on
   preexisting content, authorization failure or a mismatch. Do not change
   authentication/exposure settings to make publishing succeed.
4. Include the existing guarded log-directory repair in the approved recovery
   procedure. Current `/opt/uaa/logs` is a tmpfs with no uid/gid mount options;
   its current `65532:65532/0755` ownership does not persist across restart.
   Without that included repair, stop before restarting.
5. After the explicit restart restriction is lifted, execute once:

```sh
docker restart --timeout 30 1e62ca52d8872ca0c849d28cf7882ebba9ce65a5af8544e381c88e7af47e03b9
```

This restarts the same container. It is not create/rebuild/pull. Immediately
use the existing scoped repair if tmpfs ownership reset:

```sh
node scripts/repair-existing-uaa-log-directory.mjs \
  --execute-existing-uaa-log-repair \
  --container-id=1e62ca52d8872ca0c849d28cf7882ebba9ce65a5af8544e381c88e7af47e03b9 \
  --image-id=sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c \
  --output=.artifacts/uaa-log-repair-after-approved-restart-r1/report.private.json
```

The repair is restricted to that exact tmpfs directory's owner/group and keeps
its mode. It does not edit the application, mount configuration, persistent
data or restart another process.

After startup, require the same container/image/env/HostConfig/mount/network
identities, changed StartedAt and a stable lifecycle. Recheck unique-name DNS,
PONG, exact scoped configuration hash and no old-address connection failures.
Native startup includes existing initialization/Liquibase checks; the plan
executes no SQL and does not claim that application-managed initialization has
zero database effects. Stop on a new migration/input mismatch or startup error.

Acceptance then uses normal UI login, configured roles and the previously
blocked business regressions. Do not forge identity headers, bypass login or
count a health/anonymous 200 as authentication recovery.

On failure, stop further changes and retain private diagnostics. Do not repeat
restart, change restart policy, modify the external project/network or mask the
failure. Only a record created by this approved run may be restored/deleted,
after matching its current SHA. Restoring configuration alone cannot restore
the previous JVM's connections; another lifecycle action requires explicit
authorization. A restart cannot restore the old in-memory process state.
