# Owned Scoped Administrator HTTP Rehearsal: 2026-11-29

This rehearsal keeps the existing static and Java candidate evidence separate
from live HTTP acceptance. It now performs a private cloned-schema migration
and starts the retained UAA/MySQL/Redis bytes inside bwrap/systemd-run; no
shared account, role, database, cache, Docker resource, or shared service was
changed.

## 当前版本验收证据

The exclusive rehearsal and focused tests are:

- [`scripts/rehearse-owned-scoped-admin-http.mjs`](/home/my/workspace/ainfra/aibiz/scripts/rehearse-owned-scoped-admin-http.mjs)
- [`scripts/tests/rehearse-owned-scoped-admin-http.test.mjs`](/home/my/workspace/ainfra/aibiz/scripts/tests/rehearse-owned-scoped-admin-http.test.mjs)

The run binds retained inputs by hash:

- current UAA AllInOne JAR: `runtime-jars/ibizlab-uaa-api.jar`;
- MySQL 5.7.41 binary and Redis binary from the retained A01 owned-host
  receipt;
- the retained UAA configuration and schema-only snapshot;
- the sealed OpenJDK from
  `.artifacts/plm-no-install-data-provider-20261129-r2/toolchain/openjdk`.

It verifies bwrap and systemd-run availability, records the current cgroup
limits, and runs with a 2 GiB memory ceiling,
200% CPU ceiling, 2 GiB disk ceiling, no external network, and no Docker
lifecycle calls.

## 当前结果与阻塞

The private clone migration passed. `SYS_ROLE_MEMBER.ENABLED INT(11) NULL`
was added from the authoritative model, metadata was read back, a logical
backup/restore clone was verified, and copied MySQL bytes were cleaned.

The candidate UAA classes compiled and the private Java harness passed before
startup. Redis reached ready state and the UAA Spring process was started with
the retained classpath under the owned namespace. The HTTP probe then returned
either `000` when Spring security startup failed under the retained JDK/JAXB
combination or `401` when the app reached its protected health route; the login
probe returned `000` or `400` because no synthetic bootstrap account was
created.

- The current run still stops before role/account provisioning. The next native
step requires the reviewed bootstrap account path and then real HTTP role
creation/binding, own/foreign/global/forged/disabled/revocation requests, and
physical readback. Owner transfer remains a separate open gate.

## 待执行 HTTP 矩阵

After the schema gate is reviewed, the private stack must use native Spring
security and real resource routes for:

- normal login and selected native organization context;
- direct scoped role/member creation through native APIs;
- own organization create/update/remove/read operations permitted by the
  reviewed scope;
- foreign and global operations denied before persistence;
- malformed identity and forged Person/member/role associations denied;
- attempted SUPER/API role assignment denied;
- disabled binding denied;
- same-token revocation denied on the next request;
- independent physical readback after every denied request;
- exact-row cleanup and process/namespace/mount/cgroup teardown.

The owner-transfer case remains blocked because the current UAA model contains
no authoritative owner field or transfer route. The existing static candidate
matrix and Java class harness are not counted as live HTTP acceptance.
