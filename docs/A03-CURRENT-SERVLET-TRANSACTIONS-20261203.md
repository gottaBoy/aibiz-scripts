# A03 Current Servlet Transactions

Status: the approved fresh r2 run passed **32 real loopback HTTP requests**
across 16 scenarios, using the seven committed current sources. It completed
at `2026-12-03T06:27:32.133Z`, or `2026-12-03 01:27:32` America/New_York
(EST). The first attempt's pre-JVM inspection failure and cleanup are retained.
The A03 parent remains BLOCKED; controlled authentication decisions and
probe-only endpoints are not real-role or business acceptance.

## 手册要求

Current evidence must bind maintained source, actual loaded classes and
toolchain/dependencies. Real Servlet REQUEST/ASYNC/ERROR dispatch and physical
transaction outcomes require independent evidence. A previous fixture receipt,
logical close or HTTP 200 cannot close the parent.

This task owns only new files. Prior authorization Servlet runner/fixture,
all previous A03 runners/tests/docs/records and all production files remain
unchanged. No accounts/grants, shared service/SQL/HTTP, Docker, cache, reload,
build/download, staging, commit or push operation is authorized.

## 本地实现观察

The existing `rehearse-owned-authorization-servlet.mjs` and
`OwnedAuthorizationServletProbe.java` demonstrate a controlled Servlet boundary,
but use a historical source closure and 1 GiB resource limit. Their bytes and
receipts remain immutable. The new runner compiles exactly these maintained
sources from reviewed `ibiz-service-hub@f4a43f2f52d2cdf1ec534279d3578d2f76aedd3d`:

- `ActionSession`
- `ActionSessionManager`
- `TransactionalUtil`
- `DELogicSession`
- `central.dataentity.DataEntityRuntime`
- `AuthorizationFilter`
- `ServletAppConfig`

Each worktree source must match its committed bytes before the runner freezes
it into new private output. The fixture supplies a fixed JDBC transaction
manager and only bypasses model preparation/naming in its DataEntityRuntime
subclass; its inherited `testExecute` declaration is asserted. The filter
subclass records dispatch entry then calls the actual maintained implementation.
Spring imports the maintained ServletAppConfig. Real embedded Tomcat uses one
worker and binds an ephemeral `127.0.0.1` port.

No genuine identity configuration is available inside this bounded framework.
The IServiceHub/IServiceHubFilter proxy supplies explicit allow, deny and
authentication-error decisions, creates no users/grants and never supplies an
authorization role. The report must keep `realIdentityAuthorization`,
`businessHttpAcceptance` and `parentClosure` false.

## 当前版本验收证据

The fixture executed 16 scenarios, each followed by an independent inspect
HTTP request on the reused worker (32 actual requests):

- Automatic success and filter entry cleanup of intentionally stale logical
  state.
- Controlled denial that cannot enter the Servlet, and authentication failure.
- Manual commit/rollback across an owned logical-session boundary.
- External Spring owner commit/rollback with the bound resource unchanged.
- REQUIRES_NEW inner commit followed by outer rollback and exact callbacks.
- Logic-session inner afterCommit failure followed by close and outer rollback.
- testExecute refused begin preserving the outer owner until its own commit,
  plus successful testExecute rolling back its owned data and future.
- Logical cleanup callback failure, with filter cleanup still clearing state.
- True ASYNC dispatch with separate request/redispatch transactions and cleanup.
- Action failure and post-commit observer failure followed by true ERROR
  dispatch, preserving the exact original cause and physical outcome.

Assertions use independently opened H2 connections within transaction bodies,
callbacks and final readback from the client-driving Java thread. Future commit callbacks must see
durable rows and rollback callbacks must see no durable row. The fixture records
per-dispatch session/response/manual/physical/resource/holder state, worker IDs,
original exceptions, exact callback outcomes, dispatch types and denied-path
nonexecution. Unexpected errors fail the run rather than being treated as
expected HTTP 500. Manual/external transactions always complete within their
own dispatch; this does not certify transaction migration across ASYNC threads.

### Actual Results

All requests received the expected status: 28 HTTP 200, one controlled 403 and
three intentional 500 responses. There were 36 dispatches: 32 REQUEST, one
ASYNC and three ERROR. The maintained filter ran for all 36; controlled
authentication ran only for REQUEST. The deny route never entered the Servlet.
Servlet and inspect requests reused one worker. All 36 entry and 36 exit
observations were clean, and the fixture's unexpected-error list was empty.

There were 28 callback records: 12 physical commit, seven physical rollback
and nine leaked logical-scope rollback callbacks. Physical callbacks checked
independent JDBC visibility against their outcome. The data/source marker
leaks from success, denial, ASYNC, ERROR and the throwing cleanup callback did
not persist into the subsequent inspect request.

| Independent final row readback | Rows |
| --- | ---: |
| Automatic success / manual commit / external commit | 1 each |
| Manual rollback / external rollback | 0 each |
| REQUIRES_NEW inner / outer | 1 / 0 |
| Logic inner afterCommit failure / outer rollback | 1 / 0 |
| testExecute rejected begin outer / owned test rollback | 1 / 0 |
| Action failure / afterCommit observer failure | 0 / 1 |
| ASYNC initiating request / redispatch target | 1 / 0 |

The exact original action/afterCommit/authentication errors reached the ERROR
dispatch through their cause chains. Tomcat logged those three intentional
errors, and the manager logged the intentional leaked-scope rollback failure.
Spring also warned that the resource mapping has no static-resource locations;
resource serving was not a probe endpoint and is not accepted by this run.
Compilation emitted existing deprecation/unchecked notes. These diagnostics
remain private; none was silently omitted as a passing failure.

### Resource and Isolation

The exact successful opt-in command was:

```sh
node --max-old-space-size=128 --max-semi-space-size=8 \
  scripts/rehearse-a03-current-servlet-transactions.mjs \
  --output .artifacts/a03-current-servlet-transactions-20261203-r2
```

That directory already exists; use a fresh output name for a replay. A native
server replay requires the same explicit resource-slot coordination.

The runner creates one fresh `aibiz-a03-current-servlet-<uuid>` user systemd
unit and one bubblewrap user/net/pid/mount/ipc/uts namespace. The host filesystem
is read-only except the new output; runtime data, Tomcat files and class output
use a size-limited 64 MiB private tmpfs. Only the private loopback interface may
exist, with no default route. HTTP client and server run inside that namespace.
No host listener or external/shared network endpoint is used.

| Resource | Bound |
| --- | --- |
| Namespace cgroup | 576 MiB, swap 0 |
| Outer Node RSS | 192 MiB maximum, measured with Linux VmHWM |
| Conservative task aggregate | outer Node peak + whole cgroup peak <= 768 MiB |
| Compile JVM and Servlet JVM | sequential, each measured RSS <= 384 MiB |
| Each Node | old-space 128 MiB, semi-space 8 MiB, effective heap checked |
| Each JVM | heap 192 MiB, metaspace 96 MiB, code cache 32 MiB |
| CPU / tasks / lifetime | 200%, 128 tasks, 150 seconds |

JVMs also use SerialGC, two active processors and 512 KiB stacks. Compilation
targets Java 11 with `-proc:none -implicit:none`. The existing sealed ARM64
Temurin JDK, 688 JARs and explicit older support class directories are read-only
inputs; there is no Maven build/install or network dependency fetch.
`HOME` is never repurposed. Java `user.home` and `java.io.tmpdir` point to the
private runtime. Exact sources, runner/helper, dependencies/support classes,
JDK binaries/modules, compiled class hashes and actual CodeSource/resource
bytes are bound in retained evidence. This remains a partial source
closure, not a clean reactor build.

The unit uses control-group cleanup. JVM exits/signals/RSS, cgroup peak/events,
empty runtime, closed Spring context, closed exact listener and H2 shutdown
must pass; outer cleanup verifies unit PID 0/inactive and disappearance of its
owned cgroup. Failures preserve private logs/reports and never reuse output.

The successful unit was
`aibiz-a03-current-servlet-7cd323b15a0046da9de8dbbf81ff294c`.
Net/mount/PID namespace identities differed from the host; namespace-local
`/proc/self/net/dev` contained only `lo`, no default route existed, and the host
root mount was read-only. Compilation and Servlet JVMs exited 0 with null
signals and ran sequentially. No forced stop or timeout was needed.

| Actual memory | Value |
| --- | ---: |
| Compile JVM RSS | 308164 KiB |
| Servlet/H2 JVM RSS | 202588 KiB |
| Whole namespace cgroup peak | 307773440 bytes |
| Outer Node VmHWM | 134456 KiB |
| Conservative outer + cgroup aggregate | 435016 KiB |

All reviewed limits passed; cgroup memory/pid events contained no OOM,
limit hit or process-limit event. Spring context closed, the exact private
listener refused a subsequent connection, H2 executed shutdown, runtime tmpfs
was emptied, and the collected unit reported PID 0/inactive/not-found.
The exact cgroup was absent and targeted process inspection found zero owned
processes. The native slot was released immediately
(`msg_8e8931bcffe9`), before documentation and light checks.

### Source and Class Bindings

All seven maintained sources matched the reviewed commit before being frozen
to private output; compilation used those frozen bytes. The seven classes plus
the fixture loaded from the private `runtime/classes` directory, with actual
resource bytes compared to compiled files. The 40 compiled class hashes were
recorded before that tmpfs was emptied; the class files are intentionally no
longer present.

| Maintained source | Source SHA-256 | Loaded class SHA-256 |
| --- | --- | --- |
| `ActionSession` | `85a2fb4742cfd210bf37324f222b269cb0ac81a7cdbe33e5d740f9800cb13322` | `f11e37f952fc744cd81d1b64fe07cb0db8c68c429494cedb0b3539293b1a7f34` |
| `ActionSessionManager` | `8dad9f357c6863a09fdc45093edc12db4a9ca30301703eacbc54fba6d0f5f323` | `43467d61e4419623301b0aba59207144aade6f2fca2c1f20a8f400ec450db996` |
| `TransactionalUtil` | `d0efccf73bdd7aac0a8cec2a6cb210be1220d6a0fd4923b2a8dba00ffaf55023` | `414a4db926d7b318ccf93f3cceb850c6046f86ec7a1fca5769d56537fc84c827` |
| `DELogicSession` | `92d6eeaf06fc81f33a3cd4cfd83451f831e362fde63bdf8c80cf680722d8abbb` | `cf8d0679e71d15163a2bfef128c7a5dbf9017bca42509af702d92699e8f1c0bd` |
| `DataEntityRuntime` | `a849511a4b42b94240c4d1900694ed37e3b516987d459225c1b0a58e1e292e03` | `b9dc079b0123297f017dc43892b075ea8afc18b94dfaa976a7b3c7ac67f33800` |
| `AuthorizationFilter` | `3788e9826ecdf5887310e9aadec2f70483502b630b9def41b681aeb1ff5cddd0` | `123655cfb732fa50ae5143165f9121429723be288b24d86bb8b457baa6ab7934` |
| `ServletAppConfig` | `7e8a76d401ba8bcefc3c2c1481e144f30111f4c284282e2b4c0b351d475774ee` | `0b59764c87d9a38658d5265d874b3dc934f57bb6e9caa66cdfcad29c51cfe82d` |

Fixture source SHA-256 is
`dadb3fb3b5b9877307344ce0afef9f31b0bd636b52b82a62567856e82752de9f`;
its loaded class is
`85ac22f8a472bf26d6fc0671eb96fec6c4fc83300af070b8f926a119e0cf3eea`.
Current runner SHA-256 is
`ca31b3193211c0469895bb922a7352fa730ab932705d6d4e3c6e2f0cc243100a`,
and Node contract is
`dda8aef973197bc6e82f05ac080e3623e711739904d68d7586ff45fa554e7770`.

The 1,934 sealed inputs include 688 JARs, 1,242 supporting class files, JDK
binaries/modules and the seal. Input inventory SHA-256, using serialized JSON,
is `dcd7dfe08e57948bc10ba102351a4676608452ae597aaa4859eaa30d6dc7e6ca`;
it is identical in r1 and r2. The compiled-class inventory SHA-256 is
`274d82821a3777c86ce6216dc8e1d47530a7635b0d34dfb608958f1d4b73b7c1`.
The sealed JDK is Temurin `17.0.20+8`, Linux ARM64. Actual Tomcat `9.0.39`,
H2 `1.4.200` and Spring JDBC/TX `5.3.1` dependency class origins and hashes
are retained, along with all JAR/JDK byte hashes. Source/input stability passed.

| Successful private receipt | SHA-256 |
| --- | --- |
| `.artifacts/a03-current-servlet-transactions-20261203-r2/report.private.json` | `92a1771fcbc814bd64772453e90bbfb821101a3f65fab4030288f02614fbe61c` |
| `.artifacts/a03-current-servlet-transactions-20261203-r2/native-result.private.json` | `a5dbe4118dca01591f7df39491f5719dfe64578f8a2b333a07872624a235611f` |

### Light Checks

```sh
node --max-old-space-size=128 --max-semi-space-size=8 --test \
  scripts/tests/rehearse-a03-current-servlet-transactions.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

The new contracts passed 5/5 and manual reference 10/10; runner syntax and
repository diff checks passed. Ordinary discovery/import does not run a
private JVM, server, namespace, cgroup or dependency inventory verification.
These are light contract results, not native Servlet acceptance.

### Retained First Attempt

The reviewed `r1` command created its one owned namespace, then stopped before
compilation because `/sys/class/net` was inherited through the host's read-only
sysfs mount. That filesystem view listed host interfaces even though the net,
mount and PID namespace identities had changed. No Java compiler, Servlet,
HTTP request or H2 database started. This was an inspection defect, not a
production transaction result or proof of missing namespace isolation.

Receipt `.artifacts/a03-current-servlet-transactions-20261203-r1/report.private.json`
SHA-256 is
`c9d231fb1ba5309ff69fbc388ec38e17300b506cfa0f7299c7ee2f95b870e8c5`.
The unit exited with status 2, no signal, PID 0/inactive/not-found, owned cgroup
absent and runtime empty. Sources and input inventories remained stable. Raw
host-interface metadata is private.

The runner now reads network-namespace-aware `/proc/self/net/dev`, retains
strict loopback-only/no-default-route assertions and unchanged resource/host
write boundaries. A pure Node parser contract was added, taking light checks
to 15/15. The coordinator approved exactly one fresh r2 retry with that
correction; it passed as recorded above. The failed r1 output is immutable.

## 待决策/阻塞

- Authentication is controlled; no genuine identity/role/business acceptance
  or deployed/shared runtime acceptance is claimed.
- The filter clears logical request state; it does not own or automatically
  complete an abandoned manual/external JDBC transaction. Every physical
  transaction in this run has an explicit owner that completes it within its
  dispatch, including throwing paths.
- The fixture tests Servlet async redispatch, not Spring MVC DeferredResult or
  arbitrary cross-thread transaction migration. Resource serving, real models,
  real users, provider packaging and a clean Maven reactor are outside scope.
- No arbitrary transaction manager, savepoint, thread migration, durable
  reconciliation, abandoned owner or distributed transaction support is added.
- Any confirmed production defect must be reported before source-boundary
  expansion; this task may edit only new files.
