import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  compileAndExecuteCandidate, allowedActions,
} from '../prepare-native-scoped-admin-source-candidate.mjs';
import { ownedProperties, validateOwnedProperties } from '../rehearse-owned-scoped-admin-http.mjs';

const [directory, workspace] = process.argv.slice(2);
const input = JSON.parse(fs.readFileSync(path.join(directory, 'input.private.json')));
assert.equal(input.directory, directory);
assert.equal(input.workspace, workspace);
const root = '/tmp/scoped-admin';
fs.mkdirSync(root, { mode: 0o700 });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const schema = `scoped_admin_${randomBytes(6).toString('hex')}`;
const restore = `${schema}_restore`;
const children = [];
const report = {
  contract: 'owned-scoped-admin-native-namespace-v2',
  status: 'FAILED-NATIVE-BOOTSTRAP', stage: 'isolation',
  sharedWrites: false, dockerLifecycle: false, httpExecuted: false,
  startupAttempted: false, schema, restore, checks: [], commands: [],
};
let receiptBytes = 0;
function evidence(name, value) {
  assert.match(name, /^[A-Za-z0-9_.-]+$/);
  const bytes = typeof value === 'string' || Buffer.isBuffer(value)
    ? value : Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
  receiptBytes += Buffer.byteLength(bytes);
  assert.ok(receiptBytes <= input.limits.receiptDisk, 'RECEIPT_DISK_BUDGET_EXCEEDED');
  fs.writeFileSync(path.join(directory, name), bytes, { flag: 'wx', mode: 0o600 });
}
function run(executable, args, options = {}) {
  const result = spawnSync(executable, args, {
    cwd: root, encoding: 'utf8', timeout: 60_000, maxBuffer: 8 * 1024 ** 2, ...options,
  });
  if (result.status !== 0) evidence(`command-failure-${report.commands.length}.private.json`, {
    executable, status: result.status, signal: result.signal, error: result.error?.code,
    stdout: result.stdout?.slice(-32000), stderr: result.stderr?.slice(-32000),
  });
  report.commands.push({ executable: path.basename(executable), status: result.status });
  assert.equal(result.status, 0, `${path.basename(executable)} failed (${result.status}); private log retained`);
  return result.stdout;
}
function processStart(label, executable, args) {
  const log = path.join(root, `${label}.log`);
  const descriptor = fs.openSync(log, 'wx', 0o600);
  const child = spawn(executable, args, { cwd: root, stdio: ['ignore', descriptor, descriptor] });
  fs.closeSync(descriptor);
  children.push({ label, child, log });
  return child;
}
function fileBindings(directoryPath) {
  return fs.readdirSync(directoryPath, { withFileTypes: true }).flatMap(item => {
    const file = path.join(directoryPath, item.name);
    return item.isDirectory() ? fileBindings(file)
      : [{ path: path.relative(root, file), sha256: hash(fs.readFileSync(file)) }];
  });
}
const mysql = path.join(workspace, input.retained.mysql);
const loader = '/lib/ld-linux-aarch64.so.1';
const mysqlBase = ['--library-path', `${mysql}/lib`];
const mysqlArgs = ['--no-defaults', '--protocol=SOCKET', '--socket=/tmp/scoped-admin/mysql.sock',
  '-uroot', '--batch', '--raw', '--skip-column-names'];
const sql = statement => run(loader, [...mysqlBase, `${mysql}/bin/mysql`, ...mysqlArgs], { input: statement });
function snapshot() {
  const tables = ['SYS_ORGANIZATION', 'SYS_DEPARTMENT', 'SYS_PERSON', 'SYS_ORGANIZATIONAL_ROLE', 'SYS_MEMBER',
    'SYS_ROLE', 'SYS_ROLE_MEMBER', 'SYS_GRANTED_AUTHORITY'];
  return Object.fromEntries(tables.map(table => {
    const columns = sql(`SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='${schema}' AND LOWER(TABLE_NAME)=LOWER('${table}') ORDER BY ORDINAL_POSITION;`)
      .trim().split('\n').map(name => `\`${name}\``);
    const bytes = sql(`SELECT ${columns.join(',')} FROM \`${schema}\`.\`${table}\` ORDER BY ID;`);
    return [table, { sha256: hash(bytes), rows: bytes.trim() ? bytes.trim().split('\n').length : 0 }];
  }));
}
function metadata(name) {
  return sql(`SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,IFNULL(COLUMN_DEFAULT,'<NULL>'),COLUMN_KEY,EXTRA
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='${name}' ORDER BY TABLE_NAME,ORDINAL_POSITION;`);
}
function backupAndRestore(label) {
  const dump = run(loader, [...mysqlBase, `${mysql}/bin/mysqldump`, ...mysqlArgs.filter(item =>
    !['--batch', '--raw', '--skip-column-names'].includes(item)),
  '--single-transaction', '--skip-comments', '--skip-dump-date', schema]);
  evidence(`${label}-backup.private.sql`, dump);
  sql(`DROP DATABASE IF EXISTS \`${restore}\`; CREATE DATABASE \`${restore}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;`);
  sql(`USE \`${restore}\`;\n${dump}`);
  assert.equal(metadata(schema), metadata(restore), 'BACKUP_RESTORE_METADATA_MISMATCH');
  const tables = sql(`SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='${schema}' AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME;`)
    .trim().split('\n').filter(Boolean);
  const parity = tables.map(table => {
    const original = sql(`SELECT * FROM \`${schema}\`.\`${table}\`;`).trim().split('\n').sort().join('\n');
    const restored = sql(`SELECT * FROM \`${restore}\`.\`${table}\`;`).trim().split('\n').sort().join('\n');
    assert.equal(hash(original), hash(restored), 'BACKUP_RESTORE_DATA_MISMATCH');
    return { table, sha256: hash(original) };
  });
  report.checks.push({ name: label, metadataParity: true, dataParity: true, tables: parity.length });
  evidence(`${label}-parity.private.json`, { metadataSha256: hash(metadata(schema)), tables: parity });
  sql(`DROP DATABASE \`${restore}\`;`);
}
let counter = 0;
async function request(label, method, route, token, body, expected = 200, extraHeaders = {}) {
  const before = snapshot();
  const response = await fetch(`http://127.0.0.1:13666${route}`, {
    method, headers: {
      'Content-Type': 'application/json', 'Accept-Language': 'en-US',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  const after = snapshot();
  const number = String(++counter).padStart(3, '0');
  evidence(`${number}-${label}.private.json`, {
    method, route, body, status: response.status, response: parsed ?? text,
    authorizationSha256: token ? hash(token) : null,
    extraHeaders, before, after,
  });
  const pass = expected === 'denied' ? [401, 403].includes(response.status) : response.status === expected;
  const denial = expected === 'denied' || expected === 401 || expected === 403;
  const unchanged = JSON.stringify(before) === JSON.stringify(after);
  report.checks.push({ name: label, status: response.status, expected, pass,
    ...(denial ? { noPersistence: unchanged } : {}) });
  assert.ok(pass, `HTTP_${label.toUpperCase().replaceAll('-', '_')}_${response.status}`);
  if (denial) assert.ok(unchanged, 'DENIED_REQUEST_PERSISTED_DATA');
  return parsed;
}

const administrativeQueryScenarios = [
  { name: 'nav', route: 'fetchnav', selector: null },
  { name: 'roles-user', route: 'fetchrolesbyuserid', selector: 'person' },
  { name: 'users-role', route: 'fetchusersbyroleid', selector: 'role' },
];

function ownQueryRows(rows, organization, role) {
  assert.ok(Array.isArray(rows) && rows.some(row => row.role_id === role),
    'OWNED_QUERY_EXPECTED_ROLE_MISSING');
  assert.ok(rows.every(row => row.organization_id === organization), 'QUERY_RETURNED_FOREIGN_ORGANIZATION');
}

async function administrativeQueries(prefix, token, person, role, organization, expected, personRole = role) {
  for (const scenario of administrativeQueryScenarios) {
    const body = scenario.selector === 'person' ? { n_member_uid_eq: person }
      : scenario.selector === 'role' ? { n_role_id_eq: role } : {};
    const rows = await request(`${prefix}-${scenario.name}`, 'POST',
      `/sys_role_members/${scenario.route}`, token, body, expected);
    if (expected === 200) ownQueryRows(rows, organization, scenario.selector === 'person' ? personRole : role);
  }
}

async function revokeAndRestoreOwnedNav(role, bootstrapToken, scopedToken, organization) {
  const authority = 'uaa-SysRoleMember-FetchNav-orgadmin';
  const retainedAuthority = 'uaa-SysRoleMember-FetchUsersByRoleId-orgadmin';
  assert.match(schema, /^scoped_admin_[a-f0-9]{12}$/);
  assert.match(role.id, /^[A-Za-z0-9_-]{1,100}$/);
  const bind = grant => {
    assert(grant, 'OWNED_NAV_GRANT_MISSING');
    assert.match(grant.id, /^[A-Za-z0-9_-]{1,100}$/);
    assert.equal(grant.role_id, role.id, 'OWNED_NAV_GRANT_ROLE_MISMATCH');
    assert.equal(grant.authority, authority, 'OWNED_NAV_GRANT_AUTHORITY_MISMATCH');
    assert.equal(grant.permission_type, 'API', 'OWNED_NAV_GRANT_TYPE_MISMATCH');
    return Object.freeze({ id: grant.id, role_id: grant.role_id,
      authority: grant.authority, permission_type: grant.permission_type });
  };
  const read = async label => {
    const currentRole = await request(`${label}-role-readback`, 'GET', `/sys_roles/${role.id}`, bootstrapToken);
    assert.equal(currentRole.id, role.id, 'OWNED_NAV_ROLE_ID_MISMATCH');
    assert.equal(currentRole.authority, 'ROLE_UAA_ORGADMIN', 'OWNED_NAV_ROLE_AUTHORITY_MISMATCH');
    assert(Array.isArray(currentRole.granted_authorities), 'OWNED_NAV_ROLE_GRANTS_MISSING');
    const matches = currentRole.granted_authorities.filter(grant => grant.authority === authority);
    assert.equal(matches.length, 1, 'OWNED_NAV_GRANT_NOT_UNIQUE');
    const listed = bind(matches[0]);
    const current = bind(await request(`${label}-grant-readback`, 'GET',
      `/sys_granted_authorities/${listed.id}`, bootstrapToken));
    assert.equal(current.id, listed.id, 'OWNED_NAV_GRANT_ID_MISMATCH');
    return current;
  };
  const physical = (label, grant, expected) => {
    const query = `SELECT COUNT(*) FROM \`${schema}\`.SYS_GRANTED_AUTHORITY WHERE ID='${grant.id}';
      SELECT COUNT(*) FROM \`${schema}\`.SYS_GRANTED_AUTHORITY WHERE ROLE_ID='${role.id}'
        AND AUTHORITY='${authority}' AND PERMISSION_TYPE='API';
      SELECT COUNT(*) FROM \`${schema}\`.SYS_GRANTED_AUTHORITY WHERE ROLE_ID='${role.id}'
        AND AUTHORITY='${retainedAuthority}' AND PERMISSION_TYPE='API';`;
    const result = sql(query), counts = result.trim().split('\n');
    evidence(`${label}-physical.private.json`, { target: grant, schema, retainedAuthority,
      expected, counts, querySha256: hash(query), resultSha256: hash(result) });
    assert.deepEqual(counts, [String(expected), String(expected), '1'], 'OWNED_NAV_PHYSICAL_STATE_MISMATCH');
  };
  const grant = await read('query-revoke-nav');
  physical('query-revoke-nav-before', grant, 1);
  const removed = await request('query-revoke-nav-permission', 'DELETE',
    `/sys_granted_authorities/${grant.id}`, bootstrapToken);
  assert.equal(removed, true, 'OWNED_NAV_DELETE_NOT_ACKNOWLEDGED');
  physical('query-revoke-nav-after', grant, 0);
  await request('query-cached-token-revoked-operation', 'POST', '/sys_role_members/fetchnav',
    scopedToken, {}, 403);
  ownQueryRows(await request('query-other-operation-still-permitted', 'POST', '/sys_role_members/fetchusersbyroleid',
    scopedToken, { n_role_id_eq: role.id }), organization, role.id);
  await request('query-restore-nav-permission', 'POST', `/sys_roles/${role.id}/permissionauth`, bootstrapToken,
    { srfactionparam: [{ srfkey: authority, type: 'API' }] });
  const restored = await read('query-restored-nav');
  physical('query-restored-nav', restored, 1);
  ownQueryRows(await request('query-cached-token-restored-operation', 'POST', '/sys_role_members/fetchnav',
    scopedToken, {}), organization, role.id);
}

try {
  const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf8').match(/^0::(.+)$/m)?.[1];
  assert.ok(cgroup);
  const cgroupRoot = `/sys/fs/cgroup${cgroup}`;
  report.isolation = {
    cgroup,
    memoryMax: fs.readFileSync(`${cgroupRoot}/memory.max`, 'utf8').trim(),
    cpuMax: fs.readFileSync(`${cgroupRoot}/cpu.max`, 'utf8').trim(),
    network: fs.readlinkSync('/proc/self/ns/net'),
    mount: fs.readlinkSync('/proc/self/ns/mnt'),
    pid: fs.readlinkSync('/proc/self/ns/pid'),
    interfaces: fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2)
      .filter(line => line.includes(':')).map(line => line.split(':')[0].trim()),
    runtimeFs: fs.statfsSync('/tmp', { bigint: true }).type.toString(16),
    runtimeCapacity: Number(fs.statfsSync('/tmp', { bigint: true }).blocks * fs.statfsSync('/tmp', { bigint: true }).bsize),
  };
  assert.equal(Number(report.isolation.memoryMax), input.limits.memory);
  const [quota, period] = report.isolation.cpuMax.split(' ').map(Number);
  assert.ok(quota / period <= 2);
  assert.deepEqual(report.isolation.interfaces, ['lo']);
  assert.equal(report.isolation.runtimeFs, '1021994');
  assert.ok(report.isolation.runtimeCapacity <= input.limits.runtimeDisk);
  const candidate = path.join(root, 'candidate');
  fs.mkdirSync(candidate);
  fs.cpSync(path.join(input.candidateDirectory, 'source'), path.join(candidate, 'source'), { recursive: true });
  report.stage = 'candidate-compile';
  const execution = compileAndExecuteCandidate({ output: candidate });
  evidence('candidate-java.private.json', execution);
  assert.equal(execution.status, 'candidate-java-runtime-passed', 'CANDIDATE_JAVA_FAILED');
  const classpath = execution.classpathOrder.filter(item => !item.endsWith('/harness-classes'));
  const resources = path.join(candidate, 'resources');
  fs.mkdirSync(resources);
  const resourcePaths = ['mapper/authorization/SysRoleMember/SysRoleMemberMapper.xml',
    'mapper/ad/SysPerson/SysPersonMapper.xml', 'permission/resource.json'];
  for (const relative of resourcePaths) {
    const destination = path.join(resources, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(candidate, 'source/uaa-core/src/main/resources', relative), destination);
  }
  const coreJar = path.join(root, 'uaa-core-candidate.jar');
  const originalCore = execution.runtime.entries.find(item => item.endsWith('/uaa-core-2.0.0-SNAPSHOT.jar'));
  assert.ok(originalCore);
  fs.copyFileSync(originalCore, coreJar);
  run('/usr/bin/zip', ['-q', coreJar, ...resourcePaths],
  { cwd: resources });
  classpath[classpath.indexOf(originalCore)] = coreJar;
  report.candidateCoreSha256 = hash(fs.readFileSync(coreJar));
  const nativeClasspath = execution.runtime.entries.join(':');
  const java = path.join(workspace, input.retained.java, 'bin/java');
  const guardClasses = path.join(root, 'guard-classes');
  fs.mkdirSync(guardClasses);
  run(path.join(workspace, input.retained.java, 'bin/javac'), [
    '-J-Xmx256m', '-J-XX:ActiveProcessorCount=2', '-proc:none', '-encoding', 'UTF-8',
    '-source', '8', '-target', '8', '-cp', classpath.join(':'), '-d', guardClasses,
    path.join(workspace, 'scripts/fixtures/OwnedScopedAdminApplication.java'),
  ]);
  classpath.unshift(guardClasses);
  evidence('runtime-classes.private.json', {
    classpath,
    candidateClasses: fileBindings(path.join(candidate, 'java-execution/candidate-classes')),
    guardClasses: fileBindings(guardClasses),
    candidateCoreSha256: report.candidateCoreSha256,
  });
  const javaArgs = ['-Xmx512m', '-XX:ActiveProcessorCount=2', '-Djava.io.tmpdir=/tmp',
    '-Dcom.sun.xml.bind.v2.bytecode.ClassTailor.noOptimize=true'];
  const properties = ownedProperties(schema, randomBytes(64).toString('hex'));
  validateOwnedProperties(properties, schema);
  const config = path.join(root, 'application.properties');
  fs.writeFileSync(config, Object.entries(properties).map(([key, value]) => `${key}=${value}`).join('\n'));
  report.datasourceGate = {
    propertiesChecked: true, schema, primary: 'master', strict: true,
    everyConfiguredUrlOwned: true, externalProfilesLoaded: false,
  };
  report.stage = 'mysql-initialize';
  for (const name of ['data', 'files', 'tmp', 'redis']) fs.mkdirSync(path.join(root, name));
  const daemonArgs = [
    '--no-defaults', `--basedir=${mysql}`, `--datadir=${root}/data`,
    `--socket=${root}/mysql.sock`, '--port=13306', '--bind-address=127.0.0.1',
    '--skip-name-resolve', '--skip-log-bin', `--pid-file=${root}/mysql.pid`,
    '--lower-case-table-names=1',
    `--log-error=${root}/mysql-error.log`, `--tmpdir=${root}/tmp`,
    `--secure-file-priv=${root}/files`, `--lc-messages-dir=${mysql}/share`,
    '--performance-schema=OFF', '--innodb-buffer-pool-size=24M',
    '--innodb-log-file-size=8M', '--innodb-use-native-aio=OFF',
    '--innodb-data-file-path=ibdata1:12M:autoextend:max:128M',
    '--innodb-temp-data-file-path=ibtmp1:12M:autoextend:max:32M',
    '--max-connections=16', '--character-set-server=utf8mb4',
    '--collation-server=utf8mb4_general_ci', '--innodb-flush-method=fsync',
  ];
  run(loader, [...mysqlBase, `${mysql}/bin/mysqld`, ...daemonArgs, '--initialize-insecure']);
  const mysqlChild = processStart('mysql', loader, [...mysqlBase, `${mysql}/bin/mysqld`, ...daemonArgs]);
  for (let i = 0; i < 300 && !fs.existsSync(`${root}/mysql.sock`) && mysqlChild.exitCode === null; i++) await delay(100);
  assert.ok(fs.existsSync(`${root}/mysql.sock`), 'PRIVATE_MYSQL_SOCKET_MISSING');
  sql(`CREATE DATABASE \`${schema}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
    CREATE USER 'owned'@'127.0.0.1' IDENTIFIED BY '';
    GRANT ALL PRIVILEGES ON \`${schema}\`.* TO 'owned'@'127.0.0.1';`);
  backupAndRestore('before-native-migration');
  report.stage = 'native-liquibase-bootstrap';
  run(java, [...javaArgs, '-cp', nativeClasspath, 'groovy.ui.GroovyMain',
    path.join(workspace, 'scripts/fixtures/OwnedScopedAdminBootstrap.groovy'), config, root, schema],
  { timeout: 90_000, maxBuffer: 8 * 1024 ** 2,
    stdio: ['ignore', fs.openSync(`${root}/bootstrap.log`, 'w'), fs.openSync(`${root}/bootstrap-error.log`, 'w')] });
  const bootstrapEvidence = JSON.parse(fs.readFileSync(path.join(root, 'bootstrap-evidence.private.json')));
  evidence('bootstrap-evidence.private.json', bootstrapEvidence);
  report.bootstrap = bootstrapEvidence;
  backupAndRestore('before-enabled-migration');
  report.stage = 'enabled-migration';
  const migrateEnabled = () => {
    const query = `SELECT COLUMN_TYPE,IS_NULLABLE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA='${schema}' AND LOWER(TABLE_NAME)='sys_role_member' AND COLUMN_NAME='ENABLED';`;
    const before = sql(query).trim();
    if (!before) sql(`ALTER TABLE \`${schema}\`.SYS_ROLE_MEMBER ADD COLUMN ENABLED INT NULL;`);
    assert.match(sql(query), /^int\(11\)\tYES/i);
    return { changed: !before, metadataSha256: hash(sql(query)) };
  };
  report.enabledMigration = [migrateEnabled(), migrateEnabled()];
  assert.equal(report.enabledMigration[0].changed, true);
  assert.equal(report.enabledMigration[1].changed, false);
  assert.equal(report.enabledMigration[0].metadataSha256, report.enabledMigration[1].metadataSha256);
  backupAndRestore('after-enabled-migration');
  evidence('physical-metadata.private.tsv', metadata(schema));
  const redis = path.join(workspace, input.retained.redis);
  processStart('redis', `${redis}/redis-lib/ld-musl-aarch64.so.1`, ['--library-path',
    `${redis}/redis-lib`, `${redis}/redis-server`, '--port', '16379', '--dir', `${root}/redis`,
    '--save', '', '--appendonly', 'no', '--bind', '127.0.0.1', '--protected-mode', 'yes']);
  report.stage = 'uaa-startup';
  report.startupAttempted = true;
  const uaa = processStart('uaa', java, [...javaArgs, `-Dspring.config.location=file:${config}`,
    '-cp', classpath.join(':'), 'OwnedScopedAdminApplication', schema, `${root}/datasource-proof.tsv`]);
  let ready = false;
  for (let i = 0; i < 180 && uaa.exitCode === null; i++) {
    try {
      const response = await fetch('http://127.0.0.1:13666/actuator/health', { signal: AbortSignal.timeout(1000) });
      if ([200, 401].includes(response.status)) { ready = true; break; }
    } catch {}
    await delay(500);
  }
  assert.ok(ready, 'NATIVE_UAA_STARTUP_FAILED');
  for (let i = 0; i < 50 && !fs.readFileSync(`${root}/datasource-proof.tsv`, 'utf8').includes('ready-'); i++) await delay(100);
  const datasourceProof = fs.readFileSync(`${root}/datasource-proof.tsv`, 'utf8');
  evidence('datasource-proof.private.tsv', datasourceProof);
  assert.ok(datasourceProof.includes('ready-'), 'NATIVE_DATASOURCE_PROOF_MISSING');
  report.stage = 'bootstrap-http-login';
  report.httpExecuted = true;
  const bootstrapCredentials = JSON.parse(fs.readFileSync(path.join(root, 'bootstrap-login.private.json')));
  const bootstrapLogin = await request('native-bootstrap-login', 'POST', '/v7/login', null, bootstrapCredentials);
  const token = bootstrapLogin.token ?? bootstrapLogin.access_token;
  assert.ok(token, 'NATIVE_BOOTSTRAP_TOKEN_MISSING');
  assert.ok(JSON.stringify(bootstrapLogin.user?.grants).includes('ROLE_SUPERADMIN'), 'NATIVE_BOOTSTRAP_AUTHORITY_MISSING');
  report.stage = 'native-http-provisioning';
  const own = await request('create-owned-organization', 'POST', '/sys_organizations', token,
    { organization_name: 'Owned scoped administration', organization_number: `owned-${schema}` });
  const foreign = await request('create-foreign-organization', 'POST', '/sys_organizations', token,
    { organization_name: 'Foreign scoped boundary', organization_number: `foreign-${schema}` });
  const password = randomBytes(18).toString('hex');
  const person = await request('create-restricted-person', 'POST', '/sys_people', token,
    { uid: `owned-${schema}`, display_name: 'Restricted organization administrator',
      organization_id: own.id, user_password: password, status: '1' });
  const foreignPerson = await request('create-foreign-person', 'POST', '/sys_people', token,
    { uid: `foreign-${schema}`, display_name: 'Foreign member',
      organization_id: foreign.id, user_password: randomBytes(18).toString('hex'), status: '1' });
  const role = await request('create-scoped-role', 'POST', '/sys_roles', token,
    { name: `Scoped role ${schema}`, authority: 'ROLE_UAA_ORGADMIN' });
  const apiRole = await request('create-native-api-role-fixture', 'POST', '/sys_roles', token,
    { name: `Owned API role ${schema}`, authority: 'ROLE_APIUSERS' });
  assert.ok(apiRole.id, 'NATIVE_API_ROLE_FIXTURE_MISSING');
  const foreignGroup = await request('create-foreign-group', 'POST', '/sys_organizational_roles', token,
    { name: `Foreign group ${schema}`, organization_id: foreign.id });
  const foreignDepartment = await request('create-foreign-department', 'POST', '/sys_departments', token,
    { department_name: 'Foreign department', department_number: `foreign-${schema}`,
      organization_id: foreign.id });
  await request('grant-scoped-permissions', 'POST', `/sys_roles/${role.id}/permissionauth`, token,
    { srfactionparam: allowedActions.map(action => ({ srfkey: `uaa-${action}-orgadmin`, type: 'API' })) });
  const readerRole = await request('query-create-ordinary-reader-role', 'POST', '/sys_roles', token,
    { name: `Ordinary query reader ${schema}`, authority: 'ROLE_UAA_QUERY_READER' });
  const peerPerson = await request('query-create-owned-peer', 'POST', '/sys_people', token,
    { uid: `peer-${schema}`, display_name: 'Owned query peer', organization_id: own.id,
      employee_number: `peer-${schema}`, user_password: randomBytes(18).toString('hex'), status: '1' });
  await request('query-bind-owned-peer-reader', 'POST', '/sys_role_members', token,
    { role_id: readerRole.id, member_uid: peerPerson.id, member_type: 'inetOrgPerson',
      organization_id: own.id, enabled: 1 });
  await request('query-bind-ordinary-reader', 'POST', '/sys_role_members', token,
    { role_id: readerRole.id, member_uid: person.id, member_type: 'inetOrgPerson',
      organization_id: own.id, enabled: 1 });
  const ordinaryLogin = await request('query-ordinary-login', 'POST', '/v7/login', null,
    { loginname: person.uid, password });
  assert.ok(!JSON.stringify(ordinaryLogin.user.grants).includes('ROLE_UAA_ORGADMIN'),
    'ORDINARY_QUERY_READER_HAS_ADMIN_AUTHORITY');
  const ordinaryToken = ordinaryLogin.token ?? ordinaryLogin.access_token;
  ownQueryRows(await request('query-ordinary-self', 'POST', '/sys_role_members/fetchrolesbyuserid',
    ordinaryToken, { n_member_uid_eq: person.id }), own.id, readerRole.id);
  await request('query-ordinary-foreign-person', 'POST', '/sys_role_members/fetchrolesbyuserid',
    ordinaryToken, { n_member_uid_eq: foreignPerson.id }, 'denied');
  await request('query-ordinary-owned-peer', 'POST', '/sys_role_members/fetchrolesbyuserid',
    ordinaryToken, { n_member_uid_eq: peerPerson.id }, 'denied');
  await request('query-ordinary-admin-nav', 'POST', '/sys_role_members/fetchnav', ordinaryToken, {}, 'denied');
  const binding = await request('bind-restricted-person', 'POST', '/sys_role_members', token,
    { role_id: role.id, member_uid: person.id, member_type: 'inetOrgPerson',
      organization_id: own.id, enabled: 1 });
  const scopedLogin = await request('restricted-login', 'POST', '/v7/login', null,
    { loginname: person.uid, password });
  const scopedToken = scopedLogin.token ?? scopedLogin.access_token;
  assert.ok(scopedToken, 'RESTRICTED_TOKEN_MISSING');
  evidence('provisioned-physical.private.tsv', sql(`SELECT b.ID,b.MEMBER_UID,b.ORGANIZATION_ID,b.ENABLED,r.AUTHORITY
    FROM \`${schema}\`.SYS_ROLE_MEMBER b JOIN \`${schema}\`.SYS_ROLE r ON r.ID=b.ROLE_ID
    WHERE r.AUTHORITY='ROLE_UAA_ORGADMIN';
    SELECT AUTHORITY,PERMISSION_TYPE FROM \`${schema}\`.SYS_GRANTED_AUTHORITY WHERE ROLE_ID='${role.id}' ORDER BY AUTHORITY;`));
  await request('restricted-native-self', 'GET', '/auths/user-info/self', scopedToken);
  await request('restricted-native-appdata', 'GET', '/appdata', scopedToken);
  await administrativeQueries('query-own', scopedToken, peerPerson.id, role.id, own.id, 200, readerRole.id);
  await revokeAndRestoreOwnedNav(role, token, scopedToken, own.id);
  await request('query-foreign-organization', 'POST', '/sys_role_members/fetchnav', scopedToken,
    { n_organization_id_eq: foreign.id }, 'denied');
  await request('query-foreign-person', 'POST', '/sys_role_members/fetchrolesbyuserid', scopedToken,
    { n_member_uid_eq: foreignPerson.id }, 'denied');
  await request('query-foreign-group', 'POST', '/sys_role_members/fetchrolebygroupid', scopedToken,
    { n_member_uid_eq: foreignGroup.id }, 'denied');
  await request('query-foreign-department', 'POST', '/sys_role_members/fetchdefault', scopedToken,
    { n_department_id_eq: foreignDepartment.id }, 'denied');
  report.stage = 'native-http-scope-matrix';
  await request('own-organization-read', 'GET', `/sys_organizations/${own.id}`, scopedToken);
  await request('own-organization-update', 'PUT', `/sys_organizations/${own.id}`, scopedToken,
    { organization_name: 'Owned updated' });
  const readback = await request('own-organization-readback', 'GET', `/sys_organizations/${own.id}`, scopedToken);
  assert.equal(readback.organization_name, 'Owned updated');
  assert.equal(sql(`SELECT ORGANIZATION_NAME FROM \`${schema}\`.SYS_ORGANIZATION WHERE ID='${own.id}';`).trim(), 'Owned updated');
  const ownList = await request('own-organization-list', 'POST', '/sys_organizations/all', scopedToken, { id: own.id });
  assert.ok(Array.isArray(ownList) && ownList.length === 1 && ownList[0].id === own.id, 'OWNED_LIST_SCOPE_MISMATCH');
  const group = await request('own-group-create', 'POST', '/sys_organizational_roles', scopedToken,
    { name: 'Owned group', organization_id: own.id });
  const groupBinding = await request('query-bind-owned-group', 'POST', '/sys_role_members', token,
    { role_id: readerRole.id, member_uid: group.id, member_type: 'organizationalRole',
      organization_id: own.id, enabled: 1 });
  ownQueryRows(await request('query-owned-group-roles', 'POST', '/sys_role_members/fetchrolebygroupid',
    scopedToken, { n_member_uid_eq: group.id }), own.id, readerRole.id);
  ownQueryRows(await request('query-member-by-role', 'POST', `/sys_role_members/${readerRole.id}/member`,
    scopedToken, {}), own.id, readerRole.id);
  ownQueryRows(await request('query-list-by-role-ids', 'POST', '/sys_role_members/listbyroleids',
    scopedToken, { role_id: `${readerRole.id},${role.id}` }), own.id, readerRole.id);
  await request('query-remove-owned-group-binding', 'DELETE', `/sys_role_members/${groupBinding.id}`, token);
  await request('own-group-update', 'PUT', `/sys_organizational_roles/${group.id}`, scopedToken,
    { name: 'Owned group updated' });
  const groupReadback = await request('own-group-readback', 'GET', `/sys_organizational_roles/${group.id}`, scopedToken);
  assert.equal(groupReadback.name, 'Owned group updated');
  const member = await request('own-member-create', 'POST', '/sys_members', scopedToken,
    { person_id: person.id, organizational_role_id: group.id, organization_id: own.id });
  await request('own-member-update', 'PUT', `/sys_members/${member.id}`, scopedToken, { sort: 42 });
  const memberReadback = await request('own-member-readback', 'GET', `/sys_members/${member.id}`, scopedToken);
  assert.equal(String(memberReadback.sort), '42');
  await request('forged-existing-member-person', 'PUT', `/sys_members/${member.id}`, scopedToken,
    { person_id: foreignPerson.id }, 'denied');
  await request('forged-existing-member-group', 'PUT', `/sys_members/${member.id}`, scopedToken,
    { organizational_role_id: foreignGroup.id }, 'denied');
  await request('foreign-group-create', 'POST', '/sys_organizational_roles', scopedToken,
    { name: 'Forbidden foreign group', organization_id: foreign.id }, 'denied');
  await request('forged-group-department', 'POST', '/sys_organizational_roles', scopedToken,
    { name: 'Forbidden foreign department link', organization_id: own.id,
      department_id: foreignDepartment.id }, 'denied');
  await request('forged-new-member-person', 'POST', '/sys_members', scopedToken,
    { person_id: foreignPerson.id, organizational_role_id: group.id, organization_id: own.id }, 'denied');
  await request('forged-new-member-group', 'POST', '/sys_members', scopedToken,
    { person_id: person.id, organizational_role_id: foreignGroup.id, organization_id: own.id }, 'denied');
  await request('own-member-remove', 'DELETE', `/sys_members/${member.id}`, scopedToken);
  await request('own-group-remove', 'DELETE', `/sys_organizational_roles/${group.id}`, scopedToken);
  assert.equal(sql(`SELECT ENABLED FROM \`${schema}\`.SYS_ORGANIZATIONAL_ROLE WHERE ID='${group.id}';`).trim(), '0');
  await request('removed-group-native-readback', 'GET', `/sys_organizational_roles/${group.id}`, token, undefined, 404);
  await request('foreign-organization-read', 'GET', `/sys_organizations/${foreign.id}`, scopedToken, undefined, 'denied');
  await request('foreign-organization-update', 'PUT', `/sys_organizations/${foreign.id}`, scopedToken,
    { organization_name: 'Forbidden update' }, 'denied');
  await request('forged-organization-header', 'PUT', `/sys_organizations/${foreign.id}`, scopedToken,
    { organization_name: 'Forged context forbidden update' }, 'denied', { srforgid: foreign.id });
  await request('global-organization-create', 'POST', '/sys_organizations', scopedToken,
    { organization_name: 'Forbidden global organization', organization_number: `denied-${schema}` }, 'denied');
  await request('global-role-create', 'POST', '/sys_roles', scopedToken,
    { name: `forbidden-${schema}`, authority: `ROLE_FORBIDDEN_${schema}` }, 'denied');
  await request('forged-person-association', 'PUT', `/sys_people/${person.id}`, scopedToken,
    { organization_id: foreign.id }, 'denied');
  await request('forged-nested-person-membership', 'PUT', `/sys_people/${person.id}`, scopedToken,
    { member_of: [{ person_id: person.id, organizational_role_id: foreignGroup.id }] }, 'denied');
  await request('forged-binding-association', 'PUT', `/sys_role_members/${binding.id}`, scopedToken,
    { member_uid: foreignPerson.id, organization_id: own.id }, 'denied');
  await request('forged-new-binding-person', 'POST', '/sys_role_members', scopedToken,
    { role_id: role.id, member_uid: foreignPerson.id, member_type: 'inetOrgPerson',
      organization_id: own.id, enabled: 1 }, 'denied');
  await request('global-permission-escalation', 'POST', `/sys_roles/${role.id}/permissionauth`, scopedToken,
    { srfactionparam: [{ srfkey: 'uaa-SysRole-Create-all', type: 'API' }] }, 'denied');
  const specialRoles = sql(`SELECT ID FROM \`${schema}\`.SYS_ROLE WHERE AUTHORITY IN ('ROLE_SUPERADMIN','ROLE_APIUSERS') ORDER BY AUTHORITY;`).trim().split('\n');
  assert.ok(specialRoles.length >= 2, 'PERSISTED_SUPER_AND_API_ROLE_FIXTURES_MISSING');
  for (let i = 0; i < specialRoles.length; i++) await request(`role-escalation-${i}`, 'POST',
    '/sys_role_members', scopedToken, { role_id: specialRoles[i], member_uid: person.id,
      member_type: 'inetOrgPerson', organization_id: own.id, enabled: 1 }, 'denied');
  await request('disable-binding', 'PUT', `/sys_role_members/${binding.id}`, token, { enabled: 0 });
  await request('same-token-disabled-binding', 'PUT', `/sys_organizations/${own.id}`, scopedToken,
    { organization_name: 'Disabled binding forbidden write' }, 'denied');
  await administrativeQueries('query-disabled-same-token', scopedToken, peerPerson.id, role.id, own.id, 'denied');
  const freshLogin = await request('fresh-disabled-login', 'POST', '/v7/login', null,
    { loginname: person.uid, password });
  assert.ok(!JSON.stringify(freshLogin.user.grants).includes('ROLE_UAA_ORGADMIN'), 'DISABLED_ROLE_STILL_GRANTED_ON_LOGIN');
  ownQueryRows(await request('query-fresh-disabled-self', 'POST', '/sys_role_members/fetchrolesbyuserid',
    freshLogin.token ?? freshLogin.access_token, {}), own.id, readerRole.id);
  await request('query-fresh-disabled-admin-nav', 'POST', '/sys_role_members/fetchnav',
    freshLogin.token ?? freshLogin.access_token, {}, 'denied');
  await request('fresh-disabled-binding', 'PUT', `/sys_organizations/${own.id}`,
    freshLogin.token ?? freshLogin.access_token, { organization_name: 'Fresh disabled forbidden write' }, 'denied');
  await request('enable-binding', 'PUT', `/sys_role_members/${binding.id}`, token, { enabled: 1 });
  const reenabledLogin = await request('reenabled-login', 'POST', '/v7/login', null,
    { loginname: person.uid, password });
  const reenabledToken = reenabledLogin.token ?? reenabledLogin.access_token;
  await request('reenabled-write', 'PUT', `/sys_organizations/${own.id}`, reenabledToken,
    { organization_name: 'Reenabled permitted write' });
  await request('revoke-binding', 'DELETE', `/sys_role_members/${binding.id}`, token);
  await request('same-token-revocation', 'PUT', `/sys_organizations/${own.id}`, reenabledToken,
    { organization_name: 'Revoked forbidden write' }, 'denied');
  await administrativeQueries('query-revoked-same-token', reenabledToken, peerPerson.id, role.id, own.id, 'denied');
  const revokedLogin = await request('fresh-revoked-login-readback', 'POST', '/v7/login', null,
    { loginname: person.uid, password });
  assert.ok(!JSON.stringify(revokedLogin.user.grants).includes('ROLE_UAA_ORGADMIN'), 'REVOKED_ROLE_STILL_GRANTED_ON_LOGIN');
  ownQueryRows(await request('query-fresh-revoked-self', 'POST', '/sys_role_members/fetchrolesbyuserid',
    revokedLogin.token ?? revokedLogin.access_token, {}), own.id, readerRole.id);
  await request('query-fresh-revoked-admin-nav', 'POST', '/sys_role_members/fetchnav',
    revokedLogin.token ?? revokedLogin.access_token, {}, 'denied');
  await request('fresh-revoked-read', 'PUT', `/sys_organizations/${own.id}`,
    revokedLogin.token ?? revokedLogin.access_token, { organization_name: 'Fresh revoked forbidden write' }, 'denied');
  report.stage = 'native-http-fixture-cleanup';
  const personKeys = [person.id, peerPerson.id, foreignPerson.id];
  for (const personKey of personKeys) {
    assert.match(personKey, /^[A-Za-z0-9_-]+$/);
    const bindingKeys = sql(`SELECT ID FROM \`${schema}\`.SYS_ROLE_MEMBER WHERE MEMBER_UID='${personKey}';`)
      .trim().split('\n').filter(Boolean);
    for (const key of bindingKeys) await request('cleanup-person-binding', 'DELETE',
      `/sys_role_members/${key}`, token);
    await request('cleanup-person', 'DELETE', `/sys_people/${personKey}`, token);
  }
  await request('cleanup-foreign-group', 'DELETE', `/sys_organizational_roles/${foreignGroup.id}`, token);
  await request('cleanup-foreign-department', 'DELETE', `/sys_departments/${foreignDepartment.id}`, token);
  await request('cleanup-scoped-role', 'DELETE', `/sys_roles/${role.id}`, token);
  await request('cleanup-api-role', 'DELETE', `/sys_roles/${apiRole.id}`, token);
  await request('query-cleanup-reader-role', 'DELETE', `/sys_roles/${readerRole.id}`, token);
  await request('cleanup-owned-organization', 'DELETE', `/sys_organizations/${own.id}`, token);
  await request('cleanup-foreign-organization', 'DELETE', `/sys_organizations/${foreign.id}`, token);
  const remaining = sql(`SELECT COUNT(*) FROM \`${schema}\`.SYS_PERSON WHERE ENABLED=1 AND ID IN ('${person.id}','${peerPerson.id}','${foreignPerson.id}');
    SELECT COUNT(*) FROM \`${schema}\`.SYS_ROLE_MEMBER WHERE MEMBER_UID IN ('${person.id}','${peerPerson.id}','${foreignPerson.id}');
    SELECT COUNT(*) FROM \`${schema}\`.SYS_ORGANIZATION WHERE ENABLED=1 AND ID IN ('${own.id}','${foreign.id}');
    SELECT COUNT(*) FROM \`${schema}\`.SYS_ROLE WHERE ENABLED=1 AND ID IN ('${role.id}','${apiRole.id}','${readerRole.id}');
    SELECT COUNT(*) FROM \`${schema}\`.SYS_GRANTED_AUTHORITY WHERE ROLE_ID='${role.id}';`).trim().split('\n');
  assert.ok(remaining.every(value => value === '0'), 'HTTP_FIXTURE_CLEANUP_PERSISTED_ROWS');
  report.httpFixtureCleanup = {
    activePhysicalCounts: remaining.map(Number), nativeSoftDeletionPreserved: true, passed: true,
  };
  report.status = 'PASS-NATIVE-SCOPED-ADMIN-HTTP';
} catch (error) {
  report.status = `FAILED-${report.stage.toUpperCase()}`;
  report.failure = {
    code: error.message.split('\n')[0].slice(0, 400),
    stack: error.stack?.split('\n').slice(0, 8).join('\n'),
  };
} finally {
  if (fs.existsSync(`${root}/mysql.sock`)) {
    try {
      sql(`DROP DATABASE IF EXISTS \`${restore}\`; DROP DATABASE IF EXISTS \`${schema}\`;`);
      const remainingSchemas = sql(`SELECT COUNT(*) FROM information_schema.SCHEMATA
        WHERE SCHEMA_NAME IN ('${schema}','${restore}');`).trim();
      assert.equal(remainingSchemas, '0');
      report.dataCleanup = { exactOwnedSchemasDropped: true, remainingSchemas: 0 };
    } catch (error) {
      report.dataCleanup = { exactOwnedSchemasDropped: false, error: error.message };
      report.status = 'FAILED-OWNED-DATA-CLEANUP';
    }
  }
  report.cleanup = [];
  for (const { label, child } of children.toReversed()) {
    if (child.exitCode === null) child.kill('SIGTERM');
    for (let i = 0; i < 100 && child.exitCode === null; i++) await delay(50);
    if (child.exitCode === null) child.kill('SIGKILL');
    for (let i = 0; i < 40 && child.exitCode === null; i++) await delay(50);
    report.cleanup.push({ label, exited: child.exitCode !== null || child.signalCode !== null,
      code: child.exitCode, signal: child.signalCode });
  }
  for (const name of ['uaa.log', 'mysql.log', 'mysql-error.log', 'redis.log', 'bootstrap.log', 'bootstrap-error.log']) {
    const file = path.join(root, name);
    if (fs.existsSync(file)) evidence(`${name}.private.tail`, fs.readFileSync(file).subarray(-64000));
  }
  report.runtimeBytesAtTeardown = Number(fs.statfsSync('/tmp', { bigint: true }).blocks
    - fs.statfsSync('/tmp', { bigint: true }).bfree) * Number(fs.statfsSync('/tmp', { bigint: true }).bsize);
  report.receiptBytes = receiptBytes;
  report.finishedAt = new Date().toISOString();
  evidence('namespace-report.private.json', report);
}
