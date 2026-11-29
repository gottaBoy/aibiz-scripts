#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const filename = fileURLToPath(import.meta.url);
const workspace = path.resolve(path.dirname(filename), '..');
const artifacts = path.join(workspace, '.artifacts');
const sourceSchema = path.join(artifacts,
  'native-nonadmin-fixtures/6189aef47735/00-schema-only.sql');
const mysqlSource = path.join(artifacts, 'a01-host-followup-20261125-r1/mysql');
const limits = Object.freeze({ memory: 2 * 1024 ** 3, cpuQuota: 200, disk: 2 * 1024 ** 3 });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fileHash = file => hash(fs.readFileSync(file));

function writePrivate(directory, relative, value) {
  assert.ok(!path.isAbsolute(relative) && !relative.split('/').includes('..'));
  const target = path.join(directory, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const bytes = typeof value === 'string' || Buffer.isBuffer(value)
    ? value : `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 });
  return { path: relative, bytes: Buffer.byteLength(bytes), sha256: hash(bytes) };
}

function run(executable, args, options = {}) {
  return spawnSync(executable, args, {
    encoding: 'utf8',
    input: options.input,
    timeout: options.timeout ?? 120_000,
    maxBuffer: 16 * 1024 ** 2,
  });
}

function replaceSchemas(sql) {
  return sql
    .replaceAll('nf_6189aef47735_uaa', 'scoped_admin_uaa')
    .replaceAll('nf_6189aef47735_meta', 'scoped_admin_meta');
}

function innerRun(directory) {
  const mysql = path.join(directory, 'mysql');
  const runtime = path.join(mysql, 'runtime');
  const loader = path.join(mysql, 'lib/ld-linux-aarch64.so.1');
  const daemon = path.join(mysql, 'bin/mysqld');
  const client = path.join(mysql, 'bin/mysql');
  const dump = path.join(mysql, 'bin/mysqldump');
  const socket = '/tmp/scoped-admin.sock';
  fs.mkdirSync(runtime, { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(runtime, 'data'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(runtime, 'tmp'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(runtime, 'files'), { recursive: true, mode: 0o700 });
  const report = {
    contract: 'owned-scoped-admin-private-schema-migration-v1',
    status: 'FAILED',
    productionWrites: false,
    sharedWrites: false,
    dockerLifecycle: false,
    httpExecuted: false,
    limits,
    commands: [],
    migration: {
      sourceColumn: 'SYS_ROLE_MEMBER.ENABLED',
      default: null,
      type: 'INT',
    },
  };
  let child;
  try {
    const daemonArgs = [
      '--no-defaults', `--basedir=${mysql}`, `--datadir=${runtime}/data`,
      `--socket=${socket}`, '--skip-networking', '--skip-name-resolve', '--skip-log-bin',
      `--pid-file=${runtime}/m.pid`, `--log-error=${runtime}/mysql-error.log`,
      `--tmpdir=${runtime}/tmp`, `--secure-file-priv=${runtime}/files`,
      `--lc-messages-dir=${mysql}/share`, '--performance-schema=OFF',
      '--innodb-buffer-pool-size=16M', '--innodb-log-file-size=8M',
      '--innodb-log-files-in-group=2', '--innodb-data-file-path=ibdata1:12M:autoextend:max:64M',
      '--innodb-temp-data-file-path=ibtmp1:12M:autoextend:max:32M',
      '--innodb-use-native-aio=OFF', '--innodb-flush-method=fsync', '--max-connections=4',
      '--character-set-server=utf8mb4', '--collation-server=utf8mb4_general_ci',
    ];
    const init = run(loader, ['--library-path', path.join(mysql, 'lib'), daemon, ...daemonArgs,
      '--initialize-insecure']);
    report.commands.push({ label: 'mysql-initialize', status: init.status,
      error: init.error?.message ?? init.error ?? null, stderr: init.stderr });
    assert.equal(init.status, 0, init.stderr);
    child = spawn(loader, ['--library-path', path.join(mysql, 'lib'), daemon, ...daemonArgs],
      { stdio: ['ignore', 'ignore', 'ignore'] });
    report.pid = child.pid;
    for (let i = 0; i < 1200 && !fs.existsSync(socket) && child.exitCode === null; i += 1) {
      const wait = run('/bin/sleep', ['0.1']);
      assert.equal(wait.status, 0);
    }
    assert.ok(fs.existsSync(socket), 'Private MySQL socket did not appear');
    const sql = input => run(loader, ['--library-path', path.join(mysql, 'lib'), client,
      '--no-defaults', '--protocol=SOCKET', `--socket=${socket}`, '-uroot',
      '--batch', '--skip-column-names'], { input });
    const schemaSql = fs.readFileSync(path.join(directory, 'schema.sql'), 'utf8');
    const imported = sql(schemaSql);
    report.commands.push({ label: 'schema-import', status: imported.status, stderr: imported.stderr });
    assert.equal(imported.status, 0, imported.stderr);
    const migrate = sql('ALTER TABLE `scoped_admin_uaa`.`SYS_ROLE_MEMBER` ADD COLUMN `ENABLED` INT NULL;\n');
    report.commands.push({ label: 'enabled-migration', status: migrate.status, stderr: migrate.stderr });
    assert.equal(migrate.status, 0, migrate.stderr);
    const metadata = sql(
      "SELECT JSON_OBJECT('table',TABLE_NAME,'column',COLUMN_NAME,'type',COLUMN_TYPE,'nullable',IS_NULLABLE) "
      + "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='scoped_admin_uaa' "
      + "AND TABLE_NAME='SYS_ROLE_MEMBER' AND COLUMN_NAME='ENABLED';\n");
    assert.equal(metadata.status, 0, metadata.stderr);
    const metadataRows = metadata.stdout.trim().split('\n').filter(Boolean).map(row => JSON.parse(row));
    assert.equal(metadataRows.length, 1);
    assert.equal(metadataRows[0].column, 'ENABLED');
    assert.match(metadataRows[0].type.toUpperCase(), /^INT(?:\([0-9]+\))?$/);
    report.metadataAfterMigration = metadataRows[0];
    const beforeDump = run(loader, ['--library-path', path.join(mysql, 'lib'), dump,
      '--no-defaults', '--no-data', '--protocol=SOCKET', `--socket=${socket}`,
      '-uroot', 'scoped_admin_uaa']);
    report.commands.push({ label: 'logical-backup', status: beforeDump.status, stderr: beforeDump.stderr });
    assert.equal(beforeDump.status, 0, beforeDump.stderr);
    writePrivate(directory, 'schema-backup.private.sql', beforeDump.stdout);
    const restoreCreate = sql('CREATE DATABASE scoped_admin_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;\n');
    assert.equal(restoreCreate.status, 0, restoreCreate.stderr);
    const restoredDump = `USE scoped_admin_restore;\n`
      + beforeDump.stdout.replaceAll('`scoped_admin_uaa`', '`scoped_admin_restore`');
    const restore = sql(restoredDump);
    report.commands.push({ label: 'logical-restore', status: restore.status, stderr: restore.stderr });
    assert.equal(restore.status, 0, restore.stderr);
    const restoredMetadata = sql(
      "SELECT JSON_OBJECT('table',TABLE_NAME,'column',COLUMN_NAME,'type',COLUMN_TYPE) "
      + "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='scoped_admin_restore' "
      + "AND TABLE_NAME='SYS_ROLE_MEMBER' AND COLUMN_NAME='ENABLED';\n");
    assert.equal(restoredMetadata.status, 0, restoredMetadata.stderr);
    const restoredRows = restoredMetadata.stdout.trim().split('\n').filter(Boolean).map(row => JSON.parse(row));
    assert.equal(restoredRows.length, 1);
    report.metadataAfterRestore = restoredRows[0];
    report.status = 'PASS-PRIVATE-SCHEMA-MIGRATION';
  } catch (error) {
    report.failure = error.message;
    const mysqlLog = path.join(runtime, 'mysql-error.log');
    if (fs.existsSync(mysqlLog)) report.mysqlError = fs.readFileSync(mysqlLog, 'utf8').slice(-8000);
  } finally {
    if (child?.pid && child.exitCode === null) {
      child.kill('SIGTERM');
      for (let i = 0; i < 100 && child.exitCode === null; i += 1) {
        run('/bin/sleep', ['0.1']);
      }
      if (child.exitCode === null) child.kill('SIGKILL');
    }
    if (child?.pid && child.exitCode === null) {
      try { child.kill('SIGKILL'); } catch {}
    }
    let processState = '';
    try { processState = fs.readFileSync(`/proc/${child.pid}/status`, 'utf8'); } catch {}
    report.processExited = !child?.pid || !fs.existsSync(`/proc/${child.pid}`)
      || /^State:\s+Z/m.test(processState);
    writePrivate(directory, 'inner-report.private.json', report);
  }
  return report;
}

export function migrateOwnedScopedAdminSchema({ output, retainCopy = false } = {}) {
  const directory = path.resolve(output);
  assert.equal(path.dirname(directory), fs.realpathSync(artifacts));
  assert.match(path.basename(directory), /^scoped-admin-schema-owned-[a-z0-9-]+$/);
  assert.equal(fs.existsSync(directory), false);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const report = {
    contract: 'owned-scoped-admin-schema-migration-v1',
    status: 'FAILED',
    productionWrites: false,
    sharedWrites: false,
    dockerLifecycle: false,
    httpExecuted: false,
    limits,
    retainedInputs: {
      mysqlRoot: path.relative(workspace, mysqlSource),
      mysqlMysqldSha256: fileHash(path.join(mysqlSource, 'bin/mysqld')),
      schemaSha256: fileHash(sourceSchema),
    },
    copyBytes: 0,
  };
  try {
    assert.equal(fs.existsSync(sourceSchema), true);
    assert.equal(fs.existsSync(path.join(mysqlSource, 'bin/mysqld')), true);
    fs.mkdirSync(path.join(directory, 'mysql'), { recursive: true, mode: 0o700 });
    const copied = spawnSync('/bin/cp', ['-a', '--no-preserve=ownership',
      `${mysqlSource}/.`, `${directory}/mysql/`], { encoding: 'utf8', timeout: 120_000 });
    assert.equal(copied.status, 0, copied.stderr);
    const mysqlStdoutLink = path.join(directory, 'mysql/logs/mysqld.log');
    let mysqlStdoutStat;
    try { mysqlStdoutStat = fs.lstatSync(mysqlStdoutLink); } catch {}
    if (mysqlStdoutStat) {
      fs.rmSync(mysqlStdoutLink, { force: true });
      fs.writeFileSync(mysqlStdoutLink, '', { mode: 0o600, flag: 'wx' });
    }
    for (const [link, target] of [
      ['mysql/lib/libmysqlclient.so.20', 'libmysqlclient.so.20.3.28'],
      ['mysql/lib/libmysqlclient.so', 'libmysqlclient.so.20'],
    ]) {
      const linkPath = path.join(directory, link);
      let linkStat;
      try { linkStat = fs.lstatSync(linkPath); } catch {}
      if (linkStat?.isSymbolicLink()) {
        fs.rmSync(linkPath, { force: true });
        fs.symlinkSync(target, linkPath);
      }
    }
    const hostLoader = '/lib/ld-linux-aarch64.so.1';
    const privateLoader = path.join(directory, 'mysql/lib/ld-linux-aarch64.so.1');
    const loaderCopy = spawnSync('/bin/cp', ['-L', hostLoader, privateLoader],
      { encoding: 'utf8', timeout: 30_000 });
    assert.equal(loaderCopy.status, 0, loaderCopy.stderr);
    const size = spawnSync('/usr/bin/du', ['-sb', path.join(directory, 'mysql')], { encoding: 'utf8' });
    assert.equal(size.status, 0, size.stderr);
    report.copyBytes = Number(size.stdout.trim().split(/\s/)[0]);
    assert.ok(report.copyBytes < limits.disk);
    writePrivate(directory, 'schema.sql', replaceSchemas(fs.readFileSync(sourceSchema, 'utf8')));
    writePrivate(directory, 'input.private.json', {
      output: directory,
      schemaSource: path.relative(workspace, sourceSchema),
      migration: 'ALTER TABLE `scoped_admin_uaa`.`SYS_ROLE_MEMBER` ADD COLUMN `ENABLED` INT NULL;',
    });
    const command = [
      '--user', `--unit=scoped-admin-schema-${randomUUID().replaceAll('-', '')}`,
      '--wait', '--collect', `--property=MemoryMax=${limits.memory}`,
      '--property=MemorySwapMax=0', `--property=CPUQuota=${limits.cpuQuota}%`,
      `--property=LimitFSIZE=${limits.disk}`,
      '/usr/bin/bwrap', '--unshare-user', '--unshare-net', '--unshare-pid',
      '--unshare-ipc', '--unshare-uts', '--new-session', '--die-with-parent',
      '--ro-bind', '/', '/', '--bind', directory, directory,
      '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
      '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
      process.execPath, filename, '--inner', directory,
    ];
    const execution = spawnSync('/usr/bin/systemd-run', command, {
      encoding: 'utf8', timeout: 180_000, maxBuffer: 16 * 1024 ** 2,
    });
    report.execution = {
      status: execution.status,
      signal: execution.signal,
      stdout: execution.stdout,
      stderr: execution.stderr,
    };
    assert.equal(execution.status, 0, execution.stderr);
    const inner = JSON.parse(fs.readFileSync(path.join(directory, 'inner-report.private.json')));
    report.inner = inner;
    report.status = inner.status;
  } catch (error) {
    report.failure = error.message;
  } finally {
    report.finishedAt = new Date().toISOString();
    writePrivate(directory, 'report.private.json', report);
    const mysqlCopy = path.join(directory, 'mysql');
    if (!retainCopy && fs.existsSync(mysqlCopy)) {
      fs.rmSync(mysqlCopy, { recursive: true, force: true });
    }
    report.mysqlCopyRetained = retainCopy;
    report.mysqlCopyCleaned = !fs.existsSync(mysqlCopy);
    fs.writeFileSync(path.join(directory, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
      { mode: 0o600 });
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({
      options: { output: { type: 'string' }, inner: { type: 'string' } },
    });
    if (values.inner) {
      const inner = innerRun(path.resolve(values.inner));
      process.stdout.write(`${JSON.stringify(inner)}\n`);
    } else {
      assert.ok(values.output, '--output is required');
      const report = migrateOwnedScopedAdminSchema({ output: values.output });
      console.log(JSON.stringify({
        status: report.status,
        migration: report.inner?.status ?? report.failure,
        httpExecuted: report.httpExecuted,
        mysqlCopyCleaned: report.mysqlCopyCleaned,
        report: `${path.resolve(values.output)}/report.private.json`,
      }, null, 2));
    }
  } catch (error) {
    console.error(`Private scoped-admin schema migration failed: ${error.message}`);
    process.exitCode = 1;
  }
}
