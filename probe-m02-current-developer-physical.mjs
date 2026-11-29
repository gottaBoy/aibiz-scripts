#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { m02NativeDeveloperLookup } from './m02-current-authority-readonly.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelRoot = 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const read = file => fs.readFileSync(path.join(workspace, file));
const run = (command, args, input) => {
  const result = spawnSync(command, args, { input, encoding: 'utf8', timeout: 20000,
    maxBuffer: 8 * 1024 * 1024 });
  assert.equal(result.status, 0, 'Read-only developer prerequisite observation failed');
  return result.stdout;
};
const literal = value => {
  assert.ok(typeof value === 'string' && value.length > 0 && value.length <= 1000);
  return `CONVERT(0x${Buffer.from(value).toString('hex')} USING utf8mb4)`;
};

export function exactM02DeveloperCountsSQL({ schema, userTable, centerTable, objectTable, centerId, login }) {
  assert.match(schema, /^[A-Za-z][A-Za-z0-9_]{0,63}$/);
  assert.match(userTable, /^t_srfpsdevuser$/i);
  assert.match(centerTable, /^t_srfpsdevcenter$/i);
  assert.match(objectTable, /^t_srfpsdevuserobj$/i);
  return 'START TRANSACTION READ ONLY;\nSELECT JSON_OBJECT('
    + `'centerRows',(SELECT COUNT(*) FROM \`${schema}\`.\`${centerTable}\``
    + ` WHERE \`PSDEVCENTERID\`=${literal(centerId)}),`
    + "'exactDeveloperRows',COUNT(*),'exactDeveloperAdminRows',COUNT(IF(t1.`ADMINMODE`=1,1,NULL)))"
    + ` FROM \`${schema}\`.\`${userTable}\` t1 LEFT JOIN \`${schema}\`.\`${objectTable}\` t11`
    + ' ON t1.`PSDEVUSERID`=t11.`PSDEVUSEROBJID`'
    + ` WHERE t11.\`PSDEVCENTERID\`=${literal(centerId)} AND t1.\`LOGINNAME\`=${literal(login)};\nCOMMIT;\n`;
}

export function classifyM02DeveloperCounts(counts) {
  for (const key of ['centerRows', 'exactDeveloperRows', 'exactDeveloperAdminRows']) {
    assert.ok(Number.isSafeInteger(counts[key]) && counts[key] >= 0);
  }
  assert.ok(counts.exactDeveloperAdminRows <= counts.exactDeveloperRows);
  if (counts.centerRows === 0) return 'BLOCKED_CURRENT_CENTER_PHYSICALLY_ABSENT';
  if (counts.centerRows !== 1) return 'BLOCKED_CURRENT_CENTER_NOT_UNIQUE';
  if (counts.exactDeveloperRows === 0) return 'BLOCKED_EXACT_CURRENT_DEVELOPER_PHYSICALLY_ABSENT';
  if (counts.exactDeveloperRows !== 1) return 'BLOCKED_CURRENT_DEVELOPER_NOT_UNIQUE';
  return counts.exactDeveloperAdminRows === 1
    ? 'EXACT_CURRENT_DEVELOPER_ADMIN_ROW_PRESENT_NATIVE_RESOLUTION_UNPROVEN'
    : 'BLOCKED_EXACT_CURRENT_DEVELOPER_NOT_ADMIN';
}

export async function probeM02CurrentDeveloperPhysical({ output, authorityReport }) {
  output = path.resolve(output);
  assert.equal(path.dirname(output), path.join(workspace, '.artifacts'));
  assert.match(path.basename(output), /^m02-current-developer-physical-[A-Za-z0-9-]+$/);
  assert.equal(fs.existsSync(output), false);
  authorityReport = path.resolve(authorityReport);
  assert.ok(authorityReport.startsWith(path.join(workspace, '.artifacts/m02-current-authority-')));
  const authorityBytes = fs.readFileSync(authorityReport);
  const authority = JSON.parse(authorityBytes);
  assert.equal(authority.runtimeUnchanged, true);
  assert.equal(authority.nativeSelf?.nativeSuperUserFlag, true);
  assert.equal(authority.nativeSelf?.usernameMatchesLogin, true);
  assert.equal(authority.loadedRuntimeMetadata?.privilegedRouteReachedByNormalAuthentication, true);
  const credentialsBytes = read('.artifacts/current-business-actors-20261122-r1/credentials.private.json');
  assert.equal(hash(credentialsBytes), authority.credentialSha256);
  const credentials = JSON.parse(credentialsBytes);
  assert.equal(authority.developerLookup.tenantSource, 'native Modeling appdata.context.srfdcid');
  const { centerId, login } = m02NativeDeveloperLookup({
    username: credentials.username, nativeTenantId: authority.developerLookup.nativeTenantId });
  assert.equal(centerId, authority.developerLookup.trustedCenterId);
  assert.equal(hash(login), authority.developerLookup.exactLookupLoginSha256);
  const sealedPath = '.artifacts/m02-center-access-20261128-r5/sealed-dependencies/ibiz-modeling-core-8.1.0.584.1.jar';
  assert.equal(hash(read(sealedPath)), 'a92ca5b0aaed4670c1ee85bf3cfae2c12aea6dd94cb8e0712fd6ea98995998af');
  assert.equal(hash(read(authority.provider.path)), authority.provider.sha256);
  const cloudJar = '.artifacts/m02-center-access-20261128-r5/sealed-dependencies/ibiz-cloud-core-8.1.0.584.1.jar';
  for (const file of [sealedPath, cloudJar]) {
    const embedded = spawnSync('unzip', ['-p', path.join(workspace, authority.provider.path),
      `BOOT-INF/lib/${path.basename(file)}`], { timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
    assert.equal(embedded.status, 0);
    assert.equal(hash(embedded.stdout), hash(read(file)));
  }
  const javap = '.artifacts/local-java-toolchain-20261122-r1/openjdk/bin/javap';
  const employeeBytecode = run(path.join(workspace, javap), ['-p', '-c', '-classpath',
    path.join(workspace, cloudJar), 'net.ibizsys.central.cloud.core.security.EmployeeContext']);
  assert.ok(employeeBytecode.includes('Employee.getSrfdcid:'));
  assert.ok(employeeBytecode.includes('Method setTenant:'));
  const bytecode = run(path.join(workspace, javap), ['-p', '-c', '-classpath',
    path.join(workspace, sealedPath), 'net.ibizsys.modeling.core.security.SystemAccessManagerBase']);
  const centerMethod = bytecode.split('public java.lang.String getDefaultDCId();')[1]?.split('\n  public ')[0];
  const developerMethod = bytecode.split('protected net.ibizsys.modeling.core.security.IPSDevUser getPSDevUser(')[1]?.split('\n  public ')[0];
  assert.ok(centerMethod && developerMethod);
  for (const text of ['String aibizhi', 'String demo', 'IEmployeeContext.getTenant']) assert.ok(centerMethod.includes(text));
  for (const text of ['String aibizhi', 'String demo_admin', 'String psdevcenterid', 'String loginname',
    'getDefaultDCId', 'IAuthenticationUser.getLoginname', 'IEmployeeContext.getTenant']) {
    assert.ok(developerMethod.includes(text), `Sealed developer mapping missing ${text}`);
  }
  const inspect = () => JSON.parse(run('docker', ['inspect', 'modelingservice', 'mysql', 'nacos']));
  const projection = rows => rows.map(row => {
    assert.equal(row.State.Running, true);
    return { name: row.Name, id: row.Id, imageId: row.Image, startedAt: row.State.StartedAt,
      restartCount: row.RestartCount, configSha256: hash(json(row.Config)),
      hostConfigSha256: hash(json(row.HostConfig)),
      mountsSha256: hash(json([...row.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)))),
      networkSha256: hash(json(row.NetworkSettings.Networks)) };
  });
  const containers = inspect();
  const before = projection(containers);
  const modeling = containers.find(row => row.Name === '/modelingservice');
  const mysql = containers.find(row => row.Name === '/mysql');
  assert.equal(modeling.Mounts.find(row => row.Destination === '/app/model')?.Source,
    path.join(workspace, modelRoot));
  assert.equal(modeling.Config.Labels?.['com.docker.compose.project.working_dir'],
    path.join(workspace, 'plm/deploy/compose'));
  assert.equal(mysql.Mounts.find(row => row.Destination === '/var/lib/mysql')?.Name, 'compose_mysql_data');
  assert.equal(modeling.NetworkSettings.Networks.compose_agent_network?.NetworkID,
    mysql.NetworkSettings.Networks.compose_agent_network?.NetworkID);
  const env = Object.fromEntries(modeling.Config.Env.map(text => {
    const at = text.indexOf('=');
    return [text.slice(0, at), text.slice(at + 1)];
  }));
  const models = ['PSDevUser', 'PSDevCenter', 'PSDevUserObj'].map(name => {
    const file = `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/${name}.json`;
    const bytes = read(file);
    const model = JSON.parse(bytes);
    assert.equal(model.dSLink, 'DEFAULT');
    assert.equal(model.tableName.toLowerCase(), `t_srf${name.toLowerCase()}`);
    return { name, path: file, sha256: hash(bytes), table: model.tableName };
  });
  const defaultQueryPath = `${modelRoot}/PSMODULES/DevCenter/PSDATAENTITIES/PSDevUser/PSDEDATAQUERIES/Default/PSDEDQCODES/MYSQL5.json`;
  const defaultQueryBytes = read(defaultQueryPath);
  const defaultQuery = JSON.parse(defaultQueryBytes).queryCode;
  for (const fragment of ['FROM `T_SRFPSDEVUSER` t1', 'LEFT JOIN `T_SRFPSDEVUSEROBJ` t11 ON t1.`PSDEVUSERID` = t11.`PSDEVUSEROBJID`',
    't11.`PSDEVCENTERID`', 't1.`LOGINNAME`', 't1.`ADMINMODE`']) assert.ok(defaultQuery.includes(fragment));
  const dataId = `servicehub-${env.IBIZ_SERVICEHUB_ID}`;
  const group = env.SPRING_CLOUD_NACOS_CONFIG_GROUP;
  assert.match(dataId, /^servicehub-[A-Za-z0-9_-]{1,100}$/);
  assert.match(group, /^[A-Za-z0-9_-]{1,100}$/);
  const url = `http://127.0.0.1:8848/nacos/v1/cs/configs?${new URLSearchParams({ dataId, group })}`;
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200);
  const configBytes = Buffer.from(await response.arrayBuffer());
  const parser = 'import sys,json,yaml,re\nx=yaml.safe_load(sys.stdin.read());out=[]\n'
    + 'for k,v in x.get("datasources",{}).items():\n'
    + ' m=re.fullmatch(r"jdbc:mysql://([^/:?]+)(?::([0-9]+))?/([^?;]+)(?:[?].*)?",v.get("url","") if isinstance(v,dict) else "")\n'
    + ' if m: out.append({"name":k,"host":m.group(1),"schema":m.group(3)})\n'
    + 'print(json.dumps(out))';
  const links = JSON.parse(run('python3', ['-c', parser], configBytes))
    .filter(row => ['DEFAULT', 'ibizmodeling__default'].includes(row.name));
  assert.equal(links.length, 2);
  assert.ok(links.every(row => row.host === 'mysql' && row.schema === env.SPRING_DATASOURCE_DEFAULTSCHEMA));
  const schema = links[0].schema;
  const sql = statement => JSON.parse(run('docker', ['exec', '-i', mysql.Id, 'sh', '-c',
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uroot'
    + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'], statement).trim());
  const observedTables = [];
  for (const model of models) {
    const metadata = sql('START TRANSACTION READ ONLY;\nSELECT JSON_OBJECT('
      + "'tables',COUNT(*),'table',MIN(`TABLE_NAME`)) FROM information_schema.TABLES"
      + ` WHERE \`TABLE_SCHEMA\`=${literal(schema)} AND LOWER(\`TABLE_NAME\`)=${literal(model.table.toLowerCase())};\nCOMMIT;\n`);
    assert.equal(metadata.tables, 1);
    assert.equal(metadata.table.toLowerCase(), model.table.toLowerCase());
    const requiredColumns = model.name === 'PSDevUser' ? ['PSDEVUSERID', 'LOGINNAME', 'ADMINMODE']
      : model.name === 'PSDevUserObj' ? ['PSDEVUSEROBJID', 'PSDEVCENTERID'] : ['PSDEVCENTERID'];
    const columns = sql('START TRANSACTION READ ONLY;\nSELECT JSON_OBJECT(\'columns\',COUNT(*)) FROM information_schema.COLUMNS'
      + ` WHERE \`TABLE_SCHEMA\`=${literal(schema)} AND \`TABLE_NAME\`=${literal(metadata.table)}`
      + ` AND UPPER(\`COLUMN_NAME\`) IN (${requiredColumns.map(literal).join(',')});\nCOMMIT;\n`);
    assert.equal(columns.columns, requiredColumns.length);
    observedTables.push(metadata.table);
  }
  const statement = exactM02DeveloperCountsSQL({ schema, userTable: observedTables[0],
    centerTable: observedTables[1], objectTable: observedTables[2], centerId, login });
  const first = sql(statement);
  const second = sql(statement);
  assert.deepEqual(first, second);
  const after = projection(inspect());
  assert.deepEqual(after, before);
  const recheck = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  assert.equal(recheck.status, 200);
  assert.equal(hash(Buffer.from(await recheck.arrayBuffer())), hash(configBytes));
  assert.equal(hash(fs.readFileSync(authorityReport)), hash(authorityBytes));
  const report = {
    contract: 'm02-current-native-self-exact-physical-prerequisites-v1',
    status: classifyM02DeveloperCounts(first), generatedAt: new Date().toISOString(),
    generator: { path: 'scripts/probe-m02-current-developer-physical.mjs',
      sha256: hash(fs.readFileSync(fileURLToPath(import.meta.url))) },
    authority: { path: path.relative(workspace, authorityReport), sha256: hash(authorityBytes) },
    sealedMapping: { jar: sealedPath, sha256: hash(read(sealedPath)), bytecodeSha256: hash(bytecode),
      javapSha256: hash(read(javap)), centerMappingVerified: true, loginMappingVerified: true,
      nativeEmployeeTenant: { jar: cloudJar, sha256: hash(read(cloudJar)),
        bytecodeSha256: hash(employeeBytecode), source: 'Employee.getSrfdcid -> EmployeeContext.setTenant' },
      jarsReadBackFromCurrentProvider: true },
    models, nativeDefaultQuery: { path: defaultQueryPath, sha256: hash(defaultQueryBytes),
      physicalDeveloperCenterAssociationJoinVerified: true },
    datasource: { dataId, group, sha256: hash(configBytes), links, schema,
      tables: observedTables, independentTableAndColumnMetadataVerified: true },
    querySha256: hash(statement), centerIdSha256: hash(centerId), loginSha256: hash(login),
    firstCounts: first, secondCounts: second, runtimeBefore: before, runtimeAfter: after,
    runtimeUnchanged: true, boundaries: { sqlWrites: 0, businessRowsReturned: false, readOnlyTransactions: true,
      newAuthentication: false, nativeDeveloperResolutionProven: false, grantsPerformed: false, reload: false },
  };
  fs.mkdirSync(output, { mode: 0o700 });
  fs.writeFileSync(path.join(output, 'sealed-mapping.javap.private.txt'), bytecode, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(path.join(output, 'sealed-employee-tenant.javap.private.txt'), employeeBytecode, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(path.join(output, 'report.private.json'), json(report), { flag: 'wx', mode: 0o600 });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 4);
  const report = await probeM02CurrentDeveloperPhysical({ output: process.argv[2], authorityReport: process.argv[3] });
  console.log(JSON.stringify({ status: report.status, counts: report.firstCounts, runtimeUnchanged: report.runtimeUnchanged }));
}
