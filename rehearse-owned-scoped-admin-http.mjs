#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { baselineManifest } from './prepare-native-scoped-admin-source-candidate.mjs';
import {
  compileAndExecuteCandidate,
  prepareCandidate,
} from './prepare-native-scoped-admin-source-candidate.mjs';
import { migrateOwnedScopedAdminSchema } from './migrate-owned-scoped-admin-schema.mjs';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const artifacts = path.join(workspace, '.artifacts');
const limits = Object.freeze({
  memory: 2 * 1024 ** 3,
  cpuQuota: 200,
  disk: 2 * 1024 ** 3,
});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fileHash = file => hash(fs.readFileSync(file));
const encode = value => `${JSON.stringify(value, null, 2)}\n`;

const retained = {
  candidate: path.join(artifacts, 'plm-no-install-data-provider-20261129-r2'),
  java8: path.join(artifacts, 'local-java-toolchain-20261122-r1/openjdk/bin/java'),
  uaaJar: path.join(workspace, 'runtime-jars/ibizlab-uaa-api.jar'),
  mysql: path.join(artifacts, 'a01-host-followup-20261125-r1/mysql'),
  redis: path.join(artifacts, 'a01-host-followup-20261125-r1/redis-server'),
  redisLib: path.join(artifacts, 'a01-host-followup-20261125-r1/redis-lib'),
  uaaConfig: path.join(artifacts,
    'native-nonadmin-fixtures/6189aef47735/uaa-runtime-converge-uaa-20261122-r1/config/application.properties'),
  schemaSql: path.join(artifacts,
    'native-nonadmin-fixtures/6189aef47735/00-schema-only.sql'),
  sourceModel: path.join(workspace,
    'standalone-uaa/source/uaa-core/src/main/resources/static/model/cn/ibizlab/PSSYSDBSCHEMES/DEFAULT.json'),
  binaryReceipt: path.join(artifacts,
    'a01-host-followup-20261125-r1/report-r4.private.json'),
};

function privateWrite(directory, relative, value) {
  assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
  const target = path.join(directory, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const bytes = typeof value === 'string' || Buffer.isBuffer(value) ? value : encode(value);
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  return { path: relative, bytes: Buffer.byteLength(bytes), sha256: hash(bytes) };
}

function command(executable, args) {
  const result = spawnSync(executable, args, {
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 4 * 1024 ** 2,
  });
  return {
    executable,
    args,
    status: result.status,
    signal: result.signal,
    error: result.error?.message ?? null,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function schemaEvidence() {
  const model = JSON.parse(fs.readFileSync(retained.sourceModel));
  const table = model.getAllPSSysDBTables.find(item => item.name === 'SYS_ROLE_MEMBER');
  assert.ok(table, 'Authoritative SYS_ROLE_MEMBER model is missing');
  const modelColumns = table.getAllPSSysDBColumns.map(item => item.name);
  const sql = fs.readFileSync(retained.schemaSql, 'utf8');
  const match = sql.match(/CREATE TABLE[^;]*?SYS_ROLE_MEMBER[^;]*?\(([^;]+)\)\s*ENGINE/is);
  assert.ok(match, 'Retained physical schema snapshot lacks SYS_ROLE_MEMBER DDL');
  const physicalColumns = [...match[1].matchAll(/[`"]([A-Z0-9_]+)[`"]\s+/gi)]
    .map(item => item[1].toUpperCase());
  return {
    authoritativeModel: {
      path: path.relative(workspace, retained.sourceModel),
      sha256: fileHash(retained.sourceModel),
      columns: modelColumns,
      hasEnabled: modelColumns.includes('ENABLED'),
    },
    retainedPhysicalSnapshot: {
      path: path.relative(workspace, retained.schemaSql),
      sha256: fileHash(retained.schemaSql),
      columns: physicalColumns,
      hasEnabled: physicalColumns.includes('ENABLED'),
    },
    mismatch: modelColumns.includes('ENABLED') && !physicalColumns.includes('ENABLED'),
    migrationRequired: modelColumns.includes('ENABLED') && !physicalColumns.includes('ENABLED'),
  };
}

function retainedBinaryEvidence() {
  assert.ok(fs.existsSync(retained.uaaJar), 'Current UAA service JAR is missing');
  assert.ok(fs.existsSync(path.join(retained.mysql, 'bin/mysqld')),
    'Retained MySQL binary is missing');
  assert.ok(fs.existsSync(retained.redis), 'Retained Redis binary is missing');
  assert.ok(fs.existsSync(retained.uaaConfig), 'Retained UAA configuration is missing');
  const receipt = JSON.parse(fs.readFileSync(retained.binaryReceipt));
  const expectedMysql = receipt.mysql.inputs.find(item => item.path.endsWith('/mysql/bin/mysqld'));
  const expectedRedis = receipt.redis.inputs.find(item => item.path.endsWith('/redis-server'));
  assert.ok(expectedMysql && expectedRedis, 'Retained binary receipt lacks hashes');
  return {
    uaaJar: {
      path: path.relative(workspace, retained.uaaJar),
      sha256: fileHash(retained.uaaJar),
    },
    mysql: {
      path: path.relative(workspace, path.join(retained.mysql, 'bin/mysqld')),
      sha256: fileHash(path.join(retained.mysql, 'bin/mysqld')),
      retainedReceiptSha256: expectedMysql.sha256,
      receiptMatches: fileHash(path.join(retained.mysql, 'bin/mysqld')) === expectedMysql.sha256,
    },
    redis: {
      path: path.relative(workspace, retained.redis),
      sha256: fileHash(retained.redis),
      retainedReceiptSha256: expectedRedis.sha256,
      receiptMatches: fileHash(retained.redis) === expectedRedis.sha256,
    },
    uaaConfig: {
      path: path.relative(workspace, retained.uaaConfig),
      sha256: fileHash(retained.uaaConfig),
      secretsPrinted: false,
    },
  };
}

function isolationPreflight() {
  const bwrap = command('/usr/bin/bwrap', ['--version']);
  const systemd = command('/usr/bin/systemd-run', ['--user', '--version']);
  const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf8').trim();
  const cgroupPath = cgroup.match(/^0::(.+)$/)?.[1] ?? null;
  const cgroupRoot = cgroupPath ? `/sys/fs/cgroup${cgroupPath}` : null;
  const memoryMax = cgroupRoot && fs.existsSync(`${cgroupRoot}/memory.max`)
    ? fs.readFileSync(`${cgroupRoot}/memory.max`, 'utf8').trim() : null;
  const cpuMax = cgroupRoot && fs.existsSync(`${cgroupRoot}/cpu.max`)
    ? fs.readFileSync(`${cgroupRoot}/cpu.max`, 'utf8').trim() : null;
  return {
    bwrap: { status: bwrap.status, version: bwrap.stdout.trim() },
    systemdRun: { status: systemd.status, version: systemd.stdout.trim() },
    currentCgroup: { path: cgroupPath, memoryMax, cpuMax },
    requested: limits,
    processStarted: false,
    networkNamespaceCreated: false,
    mountNamespaceCreated: false,
  };
}

function nextExecutionPlan() {
  return [
    'clone retained UAA schema into a fresh private MySQL datadir and add SYS_ROLE_MEMBER.ENABLED from the authoritative model',
    'read information_schema metadata from the clone and verify MySQL/mapper column parity before starting UAA',
    'package the reviewed candidate UAA source against the retained current UAA dependency order and sealed JDK',
    'start private MySQL and Redis, then candidate UAA under bwrap/systemd-run with 2 GiB memory, 200% CPU, and 2 GiB disk limits',
    'bootstrap synthetic owner/person/organization rows through the native initialization path, then login over the real native HTTP route',
    'create the direct scoped role/member binding through native APIs and execute own/foreign/global/forged/disabled/revocation checks',
    'independently read physical rows after every denied request and remove only exact owned rows before teardown',
  ];
}

function runOwnedUaaStack({ directory, migrationDirectory, candidateDirectory, javaExecution }) {
  const redisRoot = path.join(directory, 'redis');
  const redisSource = path.join(artifacts, 'a01-host-followup-20261125-r1');
  fs.mkdirSync(redisRoot, { recursive: true, mode: 0o700 });
  const copied = spawnSync('/bin/cp', ['-a', '--no-preserve=ownership',
    path.join(redisSource, 'redis-server'), path.join(redisRoot, 'redis-server')], {
    encoding: 'utf8', timeout: 30_000,
  });
  assert.equal(copied.status, 0, copied.stderr);
  const redisLib = path.join(redisRoot, 'redis-lib');
  const copiedLib = spawnSync('/bin/cp', ['-a', '--no-preserve=ownership',
    path.join(redisSource, 'redis-lib'), redisLib], {
    encoding: 'utf8', timeout: 30_000,
  });
  assert.equal(copiedLib.status, 0, copiedLib.stderr);
  const configPath = path.join(directory, 'uaa.properties');
  const config = [
    'eureka.client.enabled=false',
    'ibiz.auth.imageCaptcha.enable=false',
    'ibiz.auth.passwordEncryptMode=none',
    'ibiz.auth.passwordStorageMode=none',
    'ibiz.auth.security=oauth2',
    'ibiz.cacheLevel=L2',
    'ibiz.enablePermissionValid=true',
    'ibiz.jwt.expiration=120000',
    'ibiz.jwt.secret=scoped-admin-private-jwt-secret',
    'ibiz.jwt.signature=MAC',
    'ibiz.systemid=uaa',
    'jobs.enabled=false',
    'server.address=127.0.0.1',
    'server.port=13666',
    'server.uaa.port=13666',
    'spring.cloud.bootstrap.enabled=false',
    'spring.cloud.discovery.enabled=false',
    'spring.cloud.nacos.config.enabled=false',
    'spring.cloud.nacos.discovery.enabled=false',
    'spring.datasource.driver-class-name=com.mysql.jdbc.Driver',
    'spring.datasource.url=jdbc:mysql://127.0.0.1:13306/scoped_admin_uaa?useUnicode=true&characterEncoding=UTF-8&useSSL=false',
    'spring.datasource.username=root',
    'spring.datasource.password=',
    'spring.datasource.isSyncDBSchema=false',
    'spring.datasource.dynamic.datasource.master.isSyncDBSchema=false',
    'spring.datasource.dynamic.primary=master',
    'spring.datasource.dynamic.strict=false',
    'spring.datasource.dynamic.datasource.master.driver-class-name=com.mysql.jdbc.Driver',
    'spring.datasource.dynamic.datasource.master.url=jdbc:mysql://127.0.0.1:13306/scoped_admin_uaa?useUnicode=true&characterEncoding=UTF-8&useSSL=false',
    'spring.datasource.dynamic.datasource.master.username=root',
    'spring.datasource.dynamic.datasource.master.password=',
    'spring.liquibase.enabled=false',
    'spring.main.allow-bean-definition-overriding=true',
    'spring.main.allow-circular-references=true',
    'spring.profiles.active=isolated-native',
    'spring.profiles.include=sys,api,dev',
    'spring.redis.database=0',
    'spring.redis.host=127.0.0.1',
    'spring.redis.port=16379',
    'spring.servlet.multipart.max-file-size=10MB',
    'spring.servlet.multipart.max-request-size=20MB',
  ].join('\n') + '\n';
  fs.writeFileSync(configPath, config, { flag: 'wx', mode: 0o600 });
  const classpath = javaExecution.classpathOrder
    .filter(item => !item.endsWith('/harness-classes'))
    .join(':');
  const scriptPath = path.join(directory, 'run-stack.sh');
  const script = `#!/bin/sh
set -eu
ROOT="$1"
MYSQL="$2"
JAVA="$3"
CP="$4"
CONFIG="$5"
exec >"$ROOT/stack-run.log" 2>&1
mkdir -p "$ROOT/logs"
MYSQL_LOADER="$MYSQL/lib/ld-linux-aarch64.so.1"
MYSQL_SOCKET=/tmp/scoped-http.sock
MYSQL_PID=""
REDIS_PID=""
UAA_PID=""
cleanup() {
  test -z "$UAA_PID" || kill "$UAA_PID" 2>/dev/null || true
  test -z "$REDIS_PID" || kill "$REDIS_PID" 2>/dev/null || true
  test -z "$MYSQL_PID" || kill "$MYSQL_PID" 2>/dev/null || true
  wait "$UAA_PID" 2>/dev/null || true
  wait "$REDIS_PID" 2>/dev/null || true
  wait "$MYSQL_PID" 2>/dev/null || true
}
trap cleanup EXIT
"$MYSQL_LOADER" --library-path "$MYSQL/lib" "$MYSQL/bin/mysqld" --no-defaults \\
  --basedir="$MYSQL" --datadir="$MYSQL/runtime/data" --socket="$MYSQL_SOCKET" \\
  --port=13306 --bind-address=127.0.0.1 --skip-name-resolve --skip-log-bin \\
  --pid-file="$MYSQL/runtime/http-mysql.pid" --log-error="$MYSQL/runtime/http-mysql.log" \\
  --tmpdir="$MYSQL/runtime/tmp" --secure-file-priv="$MYSQL/runtime/files" \\
  --performance-schema=OFF --innodb-buffer-pool-size=16M --max-connections=4 \\
  --character-set-server=utf8mb4 --collation-server=utf8mb4_general_ci &
MYSQL_PID=$!
for i in $(seq 1 300); do test -S "$MYSQL_SOCKET" && break; sleep 0.1; done
test -S "$MYSQL_SOCKET"
"$MYSQL_LOADER" --library-path "$MYSQL/lib" "$MYSQL/bin/mysql" --no-defaults \
  --protocol=SOCKET --socket="$MYSQL_SOCKET" -uroot -e \
  "CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED BY ''; GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION; FLUSH PRIVILEGES;" >/dev/null
for i in $(seq 1 300); do
  "$MYSQL_LOADER" --library-path "$MYSQL/lib" "$MYSQL/bin/mysql" --no-defaults \
    --protocol=TCP -h127.0.0.1 -P13306 -uroot -e 'SELECT 1' >/dev/null 2>&1 && break
  sleep 0.1
done
"$MYSQL_LOADER" --library-path "$MYSQL/lib" "$MYSQL/bin/mysql" --no-defaults \
  --protocol=TCP -h127.0.0.1 -P13306 -uroot -e 'SELECT 1' >/dev/null
"$ROOT/redis/redis-lib/ld-musl-aarch64.so.1" --library-path "$ROOT/redis/redis-lib" \\
  "$ROOT/redis/redis-server" --port 16379 --dir "$ROOT/redis-data" \\
  --save "" --appendonly no --protected-mode no --bind 127.0.0.1 &
REDIS_PID=$!
for i in $(seq 1 100); do "$ROOT/redis/redis-server" --version >/dev/null 2>&1 && break; sleep 0.1; done
"$JAVA" -Xmx512m -XX:ActiveProcessorCount=2 -Djava.io.tmpdir=/tmp -Dcom.sun.xml.bind.v2.bytecode.ClassTailor.noOptimize=true \\
  -Dspring.config.location=file:"$CONFIG" -cp "$CP" cn.ibizlab.BootApplication \\
  >"$ROOT/uaa.log" 2>&1 &
UAA_PID=$!
health="000"
for i in $(seq 1 180); do
  health=$(curl -sS -o "$ROOT/health.body" -w "%{http_code}" http://127.0.0.1:13666/actuator/health || true)
  test "$health" = "200" && break
  kill -0 "$UAA_PID" 2>/dev/null || break
  sleep 0.5
done
login=$(curl -sS -o "$ROOT/login.body" -w "%{http_code}" -X POST \\
  -H "Content-Type: application/json" --data '{"loginname":"synthetic-user","password":"synthetic-password"}' \\
  http://127.0.0.1:13666/v7/login || true)
printf '{"healthStatus":"%s","loginStatus":"%s","uaaAlive":%s}\\n' "$health" "$login" "$(kill -0 "$UAA_PID" 2>/dev/null && echo true || echo false)" >"$ROOT/stack-result.private.json"
`;
  fs.writeFileSync(scriptPath, script, { flag: 'wx', mode: 0o700 });
  fs.mkdirSync(path.join(directory, 'redis-data'), { recursive: true, mode: 0o700 });
  const unit = `scoped-admin-http-${randomUUID().replaceAll('-', '')}`;
  const command = [
    '--user', `--unit=${unit}`, '--wait', '--collect',
    `--property=MemoryMax=${limits.memory}`, '--property=MemorySwapMax=0',
    `--property=CPUQuota=${limits.cpuQuota}%`, `--property=LimitFSIZE=${limits.disk}`,
    '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid',
    '--unshare-ipc', '--unshare-uts', '--new-session', '--die-with-parent',
    '--ro-bind', '/', '/', '--bind', directory, directory,
    '--bind', migrationDirectory, migrationDirectory,
    '--bind', candidateDirectory, candidateDirectory,
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--chdir', directory,
    '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
    '/bin/sh', scriptPath, directory, path.join(migrationDirectory, 'mysql'),
    retained.java8, classpath, configPath,
  ];
  const execution = spawnSync('/usr/bin/systemd-run', command, {
    encoding: 'utf8', timeout: 180_000, maxBuffer: 8 * 1024 ** 2,
  });
  let result = null;
  const resultPath = path.join(directory, 'stack-result.private.json');
  if (fs.existsSync(resultPath)) result = JSON.parse(fs.readFileSync(resultPath));
  return {
    status: execution.status === 0 && result?.healthStatus === '200'
      ? 'uaa-health-passed-login-blocked'
      : 'uaa-startup-or-health-failed',
    execution: { status: execution.status, stderr: execution.stderr, stdout: execution.stdout },
    result,
    uaaLog: fs.existsSync(path.join(directory, 'uaa.log'))
      ? fs.readFileSync(path.join(directory, 'uaa.log'), 'utf8').slice(-16000) : null,
    loginBody: fs.existsSync(path.join(directory, 'login.body'))
      ? fs.readFileSync(path.join(directory, 'login.body'), 'utf8').slice(-4000) : null,
    stackRunLog: fs.existsSync(path.join(directory, 'stack-run.log'))
      ? fs.readFileSync(path.join(directory, 'stack-run.log'), 'utf8').slice(-16000) : null,
    configPath: path.relative(workspace, configPath),
    candidateClasspathEntries: javaExecution.classpathOrder.length,
    processStarted: true,
  };
}

export function preflightOwnedScopedAdminHttp({ output } = {}) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^scoped-admin-http-owned-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const report = {
    contract: 'owned-scoped-admin-http-preflight-v1',
    status: 'FAILED-OWNED-UAA-HTTP',
    startedAt: new Date().toISOString(),
    staticCandidateMatrix: 'separate-existing-candidate-receipt',
    httpExecuted: false,
    startupAttempted: false,
    sharedWrites: false,
    dockerLifecycle: false,
    networkExternal: false,
    limits,
    commands: [],
    nextExecutionPlan: nextExecutionPlan(),
  };
  try {
    report.provenance = baselineManifest(workspace).provenance;
    report.schema = schemaEvidence();
    report.priorPreflight = {
      status: 'FAILED-PREFLIGHT-SCHEMA-MISMATCH',
      evidence: report.schema,
    };
    report.binaries = retainedBinaryEvidence();
    report.isolation = isolationPreflight();
    report.commands.push(
      { label: 'bwrap-version', ...command('/usr/bin/bwrap', ['--version']) },
      { label: 'systemd-run-version', ...command('/usr/bin/systemd-run', ['--user', '--version']) },
      { label: 'sealed-java-version', ...command(
        path.join(retained.candidate, 'toolchain/openjdk/bin/java'), ['-version']) },
    );
    assert.equal(report.binaries.mysql.receiptMatches, true);
    assert.equal(report.binaries.redis.receiptMatches, true);
    assert.equal(report.isolation.bwrap.status, 0);
    assert.equal(report.isolation.systemdRun.status, 0);
    const migrationDirectory = path.join(artifacts, `scoped-admin-schema-owned-${randomUUID()}`);
    const candidateDirectory = path.join(artifacts, `scoped-admin-candidate-http-${randomUUID()}`);
    let candidate = null;
    try {
      report.migration = migrateOwnedScopedAdminSchema({
        output: migrationDirectory,
        retainCopy: true,
      });
      if (report.migration.status !== 'PASS-PRIVATE-SCHEMA-MIGRATION') {
        report.status = 'FAILED-PRIVATE-SCHEMA-MIGRATION';
        report.blocker = {
          code: 'PRIVATE_SCHEMA_MIGRATION_FAILED',
          reason: report.migration.failure ?? report.migration.inner?.failure,
        };
      } else {
        candidate = prepareCandidate({ output: candidateDirectory });
        report.candidateJava = compileAndExecuteCandidate({
          output: candidateDirectory,
        });
        if (report.candidateJava.status !== 'candidate-java-runtime-passed') {
          report.status = 'FAILED-CANDIDATE-JAVA';
          report.blocker = {
            code: 'CANDIDATE_JAVA_EXECUTION_FAILED',
            reason: report.candidateJava.compile?.stderr
              ?? report.candidateJava.harnessCompile?.stderr
              ?? report.candidateJava.execution?.stderr,
          };
        } else {
          report.startupAttempted = true;
          report.http = runOwnedUaaStack({
            directory,
            migrationDirectory,
            candidateDirectory,
            javaExecution: report.candidateJava,
          });
          report.httpExecuted = true;
          report.status = report.http.status;
          if (report.http.status !== 'uaa-health-passed-login-blocked') {
            report.blocker = {
              code: 'UAA_HEALTH_OR_STARTUP_FAILED',
              reason: 'Inspect private UAA log and stack result; no role/account writes were attempted.',
            };
          } else {
            report.blocker = {
              code: 'NATIVE_BOOTSTRAP_ACCOUNT_REQUIRED',
              reason: 'UAA health passed, but no synthetic authenticated owner/bootstrap account was created; login was probed only and role provisioning was not attempted.',
            };
          }
        }
      }
      report.candidatePreparation = candidateDirectory
        ? { status: 'private-only', writes: candidate?.writes ?? null } : null;
    } finally {
      if (fs.existsSync(candidateDirectory)) fs.rmSync(candidateDirectory, { recursive: true, force: true });
      if (fs.existsSync(migrationDirectory)) fs.rmSync(migrationDirectory, { recursive: true, force: true });
      report.privateCandidateCleaned = !fs.existsSync(candidateDirectory);
      report.privateMigrationCleaned = !fs.existsSync(migrationDirectory);
    }
  } catch (error) {
    report.status = 'FAILED-PREFLIGHT-DEPENDENCY';
    report.failure = error.message;
  } finally {
    report.finishedAt = new Date().toISOString();
    privateWrite(directory, 'report.private.json', report);
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } } });
    assert.ok(values.output, '--output is required');
    const report = preflightOwnedScopedAdminHttp({ output: values.output });
    console.log(JSON.stringify({
      status: report.status,
      httpExecuted: report.httpExecuted,
      startupAttempted: report.startupAttempted,
      blocker: report.blocker?.code ?? report.failure,
      report: `${path.resolve(values.output)}/report.private.json`,
    }, null, 2));
  } catch (error) {
    console.error(`Owned scoped-admin HTTP preflight failed: ${error.message}`);
    process.exitCode = 1;
  }
}
