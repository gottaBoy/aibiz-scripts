#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const YAML = require(path.join(workspace, 'ibiz-app-hub/node_modules/.pnpm/yaml@2.8.0/node_modules/yaml'));
const hash = data => createHash('sha256').update(data).digest('hex');
const observed = [
  '/opt/uaa/packages/uaa-api-reconstructed.jar',
  '/opt/uaa/packages/uaa-core-reconstructed.jar',
  '/opt/uaa/packages/uaa-user-reconstructed.jar',
  '/opt/uaa/starters/ibizlab-boot-starter-2.6.12.10.jar',
  '/opt/uaa/starters/ibizlab-boot-starter-data-2.6.12.10.jar',
  '/opt/uaa/third-party/spring-boot-autoconfigure-2.6.14.jar',
  '/opt/uaa/third-party/spring-boot-actuator-2.6.14.jar',
  '/opt/uaa/third-party/spring-boot-actuator-autoconfigure-2.6.14.jar',
  '/opt/uaa/third-party/spring-cloud-context-3.1.1.jar',
  '/opt/uaa/third-party/spring-data-redis-2.6.10.jar',
  '/opt/uaa/third-party/lettuce-core-6.1.10.RELEASE.jar',
];
const inspect = name => {
  const result = spawnSync('docker', ['inspect', name], { encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, 0, 'Container inspection failed');
  const value = JSON.parse(result.stdout);
  assert.equal(value.length, 1);
  return value[0];
};
const lifecycle = value => ({ id: value.Id, imageId: value.Image,
  startedAt: value.State.StartedAt, restartCount: value.RestartCount, running: value.State.Running,
  mounts: value.Mounts, networks: Object.fromEntries(Object.entries(value.NetworkSettings.Networks)
    .map(([name, item]) => [name, { ip: item.IPAddress, aliases: item.Aliases }])) });
export const redactUaaReconnectConfig = document => {
  const entries = [];
  const walk = (value, location = '') => {
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) walk(child, location ? `${location}.${key}` : key);
    } else if (/^(spring\.redis\.(host|port)|settings\.sysutil\.cache\.(servicehost|serviceport)|spring\.jmx\.enabled|management\.(server\.port|endpoints\.(web|jmx)\.exposure\.(include|exclude)|endpoint\.refresh\.enabled)|spring\.cloud\.refresh\.(enabled|refreshable|extra-refreshable))(\.\d+)?$/.test(location)) {
      entries.push({ path: location, value });
    }
  };
  walk(document);
  return entries;
};

export async function auditUaaRedisReconnect({ output, javaHome }) {
  output = path.resolve(output);
  javaHome = path.resolve(javaHome);
  assert.ok(output.startsWith(path.join(workspace, '.artifacts/uaa-redis-reconnect-')));
  assert.equal(fs.existsSync(output), false);
  const before = inspect('ibizlab-uaa-api');
  const redis = inspect('redis');
  assert.equal(before.Name, '/ibizlab-uaa-api');
  assert.equal(redis.Name, '/redis');
  assert.equal(before.State.Running, true);
  assert.equal(before.Config.WorkingDir, '/opt/uaa');
  fs.mkdirSync(path.join(output, 'sealed'), { recursive: true, mode: 0o700 });
  const run = (name, executable, args, options = {}) => {
    const result = spawnSync(executable, args, { cwd: workspace, encoding: 'utf8',
      timeout: 120000, maxBuffer: 32 * 1024 * 1024, ...options });
    fs.writeFileSync(path.join(output, `${name}.private.log`),
      `${result.stdout ?? ''}${result.stderr ?? ''}`, { mode: 0o600 });
    return result;
  };
  const jars = [];
  for (const remotePath of observed) {
    const result = spawnSync('docker', ['exec', before.Id, 'cat', remotePath], {
      timeout: 30000, maxBuffer: 32 * 1024 * 1024,
    });
    assert.equal(result.status, 0, 'Read-only JAR capture failed');
    const target = path.join(output, 'sealed', path.basename(remotePath));
    fs.writeFileSync(target, result.stdout, { flag: 'wx', mode: 0o600 });
    jars.push({ remotePath, path: path.relative(workspace, target), sha256: hash(result.stdout) });
  }
  const digests = run('sealed-readback', 'docker',
    ['exec', before.Id, 'sha256sum', ...observed]);
  assert.equal(digests.status, 0);
  assert.deepEqual(digests.stdout.trim().split('\n').map(line => line.split(/\s+/, 2)),
    jars.map(row => [row.sha256, row.remotePath]));
  const cachedRoot = path.join(workspace, 'runtime-analysis/extracted/ibizlab-uaa-api');
  const names = new Set(jars.map(row => path.basename(row.path)));
  const dependencies = fs.readdirSync(cachedRoot).filter(name => name.endsWith('.jar') && !names.has(name))
    .sort().map(name => path.join(cachedRoot, name));
  const classpath = [...jars.map(row => path.join(workspace, row.path)), ...dependencies]
    .join(path.delimiter);
  const classes = path.join(output, 'probe-classes');
  fs.mkdirSync(classes, { mode: 0o700 });
  const fixture = path.join(workspace, 'scripts/uaa-redis-reconnect-probe.java');
  const compile = run('compile-probe', path.join(javaHome, 'bin/javac'), [
    '--release', '11', '-encoding', 'UTF-8', '-proc:none', '-cp', classpath, '-d', classes, fixture,
  ]);
  const probe = compile.status === 0 ? run('execute-probe', path.join(javaHome, 'bin/java'), [
    '-Xmx512m', '-XX:ActiveProcessorCount=2', '-cp', [classes, classpath].join(path.delimiter),
    'UaaRedisReconnectProbe',
  ]) : null;
  const probeLines = probe?.stdout.split('\n').filter(line => line.startsWith('UAA_REDIS_PROBE_JSON=')) ?? [];
  const probeReport = probeLines.length === 1
    ? JSON.parse(probeLines[0].slice('UAA_REDIS_PROBE_JSON='.length)) : null;
  const cmdline = run('command-line', 'docker', ['exec', before.Id, 'cat', '/proc/1/cmdline']);
  assert.equal(cmdline.status, 0);
  const args = cmdline.stdout.split('\0').filter(Boolean);
  const managementFlags = args.filter(argument => /^-D(?:com\.sun\.management|spring\.jmx|management)\./.test(argument));
  const endpoints = [];
  for (const route of ['/actuator', '/actuator/health', '/actuator/refresh', '/actuator/env',
    '/actuator/beans', '/actuator/jolokia']) {
    const response = await fetch(`http://127.0.0.1:32666${route}`, { signal: AbortSignal.timeout(10000) });
    const bytes = Buffer.from(await response.arrayBuffer());
    endpoints.push({ method: 'GET', route, status: response.status, bytes: bytes.length,
      sha256: hash(bytes), authenticated: false, provesEndpointRegistration: false });
  }
  const api = jars.find(row => row.remotePath.endsWith('/uaa-api-reconstructed.jar'));
  const bootstrap = run('sealed-bootstrap', 'unzip', [
    '-p', path.join(workspace, api.path), 'bootstrap-local.properties',
  ]);
  const sourceIds = [...bootstrap.stdout.matchAll(/^spring\.cloud\.nacos\.config\.extension-configs\[\d+\]\.data-id=(.+)$/gm)]
    .map(match => match[1].trim());
  const configuration = [];
  for (const dataId of [...new Set([...sourceIds, 'uaa-api', 'uaa-api.yaml', 'uaa-api-local.yaml'])]) {
    const response = await fetch(`http://127.0.0.1:8848/nacos/v1/cs/configs?${
      new URLSearchParams({ dataId, group: 'ibiz_config_group' })}`, { signal: AbortSignal.timeout(10000) });
    const text = await response.text();
    const parsed = response.status === 200 ? YAML.parse(text, { uniqueKeys: true }) : null;
    configuration.push({ dataId, status: response.status, sha256: hash(text),
      relevantSettings: parsed ? redactUaaReconnectConfig(parsed) : [], rawContentsStored: false });
  }
  const after = inspect(before.Id);
  const redisAfter = inspect(redis.Id);
  assert.deepEqual(lifecycle(after), lifecycle(before));
  assert.deepEqual(lifecycle(redisAfter), lifecycle(redis));
  const report = {
    contract: 'uaa-redis-supported-reconnect-readonly-audit-v1',
    generatedAt: new Date().toISOString(),
    status: probe?.status !== 0 ? 'PROBE_FAILED'
      : managementFlags.length || configuration.some(row => row.relevantSettings.some(setting =>
        /^spring\.cloud\.refresh\.(refreshable|extra-refreshable)/.test(setting.path)))
        ? 'REVIEW_REQUIRED_RUNTIME_OVERRIDE' : 'NO_ALLOWED_RECONNECT_ENTRY_ESTABLISHED',
    runtime: lifecycle(before), redis: lifecycle(redis), jars, managementFlags, endpoints, configuration,
    bootstrap: { status: bootstrap.status, sourceIds, jarSha256: api.sha256 },
    probe: { compileStatus: compile.status, executionStatus: probe?.status, report: probeReport },
    boundaries: { rawConfigStored: false, SQLWriteCount: 0, postRequests: 0,
      codeInjected: false, networkChanged: false, configurationChanged: false,
      runtimeRestarted: false, sharedRuntimeChanged: false, authenticatedEndpointInventory: false,
      probeScope: 'Private Spring context; exact captured framework/config JARs; other support JARs from existing local cache.' },
  };
  fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
    { flag: 'wx', mode: 0o600 });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 4, 'Pass fresh private output and existing javaHome');
  const report = await auditUaaRedisReconnect({ output: process.argv[2], javaHome: process.argv[3] });
  console.log(JSON.stringify({ status: report.status, probePassed: report.probe.report?.passed,
    managementFlags: report.managementFlags.length, postRequests: 0 }));
  process.exitCode = report.status === 'PROBE_FAILED' ? 1 : 0;
}
