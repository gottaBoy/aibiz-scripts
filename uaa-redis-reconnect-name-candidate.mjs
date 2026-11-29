#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uaaId = '1e62ca52d8872ca0c849d28cf7882ebba9ce65a5af8544e381c88e7af47e03b9';
const redisId = '4dec8c5b3381aa146df8984bec05a44d5b325990be667ad52ecd2d8c09aca9df';
const uaaImage = 'sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c';
const hash = data => createHash('sha256').update(
  typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)).digest('hex');

export function selectExistingRedisDnsName(redis, uaa, addresses) {
  assert.equal(redis.Id, redisId);
  assert.equal(redis.Name, '/redis');
  assert.equal(uaa.Id, uaaId);
  assert.equal(uaa.Image, uaaImage);
  const redisNetwork = redis.NetworkSettings.Networks.compose_agent_network;
  const uaaNetwork = uaa.NetworkSettings.Networks.compose_agent_network;
  assert.equal(redisNetwork.NetworkID, uaaNetwork.NetworkID);
  const name = redisId.slice(0, 12);
  assert.ok(redisNetwork.DNSNames?.includes(name),
    'The unique name must already be registered by the current Redis container');
  assert.ok(redisNetwork.IPAddress, 'Current Redis has no assigned network address');
  assert.deepEqual([...new Set(addresses)], [redisNetwork.IPAddress],
    'The existing unique name must resolve only to the locked Redis container');
  return name;
}

const readDocker = args => {
  const result = spawnSync('docker', args, { encoding: 'utf8', timeout: 10000, maxBuffer: 1024 * 1024 });
  assert.equal(result.status, 0, 'Read-only Docker prerequisite failed');
  return result.stdout;
};

export async function prepareExistingUaaRedisNameCandidate({ output }) {
  output = path.resolve(output);
  assert.ok(output.startsWith(path.join(workspace, '.artifacts/uaa-redis-reconnect-name-')));
  assert.equal(fs.existsSync(output), false);
  const [uaa, redis] = [uaaId, redisId].map(id => JSON.parse(readDocker(['inspect', id]))[0]);
  assert.equal(uaa.Name, '/ibizlab-uaa-api');
  assert.equal(uaa.Config.User, '65532:65532');
  assert.equal(uaa.Config.Labels['com.docker.compose.service'], 'ibizlab-uaa-api');
  const env = Object.fromEntries(uaa.Config.Env.map(text => {
    const index = text.indexOf('=');
    return [text.slice(0, index), text.slice(index + 1)];
  }));
  for (const [key, expected] of Object.entries({
    SPRING_APPLICATION_NAME: 'uaa-api', SPRING_PROFILES_ACTIVE: 'local',
    SPRING_CLOUD_NACOS_CONFIG_PREFIX: 'uaa-api', SPRING_CLOUD_NACOS_CONFIG_NAME: 'uaa-api',
    SPRING_CLOUD_NACOS_CONFIG_FILE_EXTENSION: 'yaml', SPRING_CLOUD_NACOS_CONFIG_NAMESPACE: '',
  })) {
    assert.ok(!Object.hasOwn(env, key) || env[key] === expected, `Unexpected scope override: ${key}`);
  }
  assert.equal(Object.hasOwn(env, 'SPRING_REDIS_HOST'), false,
    'An explicit environment host override would prevent the scoped config from taking effect');
  const name = redisId.slice(0, 12);
  const samples = [];
  for (let index = 0; index < 3; index++) {
    const bytes = readDocker(['exec', uaaId, 'timeout', '5', 'getent', 'ahostsv4', name]);
    const addresses = [...new Set(bytes.match(/\d+\.\d+\.\d+\.\d+/g) ?? [])];
    assert.equal(selectExistingRedisDnsName(redis, uaa, addresses), name);
    samples.push({ addresses, sha256: hash(bytes) });
  }
  const pong = readDocker(['exec', uaaId, 'timeout', '5', 'bash', '-c',
    `exec 3<>/dev/tcp/${name}/6379; printf 'PING\\r\\n' >&3; head -c 7 <&3`]);
  assert.equal(pong, '+PONG\r\n');
  const dataId = 'uaa-api-local.yaml';
  const group = env.SPRING_CLOUD_NACOS_CONFIG_GROUP;
  assert.equal(group, 'ibiz_config_group');
  const response = await fetch(`http://127.0.0.1:8848/nacos/v1/cs/configs?${
    new URLSearchParams({ dataId, group })}`, { signal: AbortSignal.timeout(10000) });
  const previous = await response.text();
  assert.equal(response.status, 404, 'Existing scoped configuration must not be overwritten');
  const content = `spring:\n  redis:\n    host: '${name}'\n`;
  const after = JSON.parse(readDocker(['inspect', uaaId]))[0];
  assert.deepEqual([after.Id, after.Image, after.State.StartedAt, after.RestartCount],
    [uaa.Id, uaa.Image, uaa.State.StartedAt, uaa.RestartCount]);
  fs.mkdirSync(output, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(output, dataId), content, { flag: 'wx', mode: 0o600 });
  const report = {
    contract: 'existing-uaa-unique-redis-dns-scoped-config-candidate-v1',
    generatedAt: new Date().toISOString(), status: 'PREPARED_NOT_PUBLISHED_NOT_RESTARTED',
    requiresExplicitAuthorization: true, executed: false,
    target: { containerId: uaa.Id, imageId: uaa.Image, startedAt: uaa.State.StartedAt,
      restartCount: uaa.RestartCount, labelsSha256: hash(uaa.Config.Labels),
      configSha256: hash(uaa.Config), envSha256: hash(uaa.Config.Env),
      hostConfigSha256: hash(uaa.HostConfig), mountsSha256: hash(uaa.Mounts),
      user: uaa.Config.User, tmpfs: uaa.HostConfig.Tmpfs },
    redis: { containerId: redis.Id, imageId: redis.Image, existingDnsName: name,
      network: 'compose_agent_network', networkId: redis.NetworkSettings.Networks.compose_agent_network.NetworkID,
      dnsSamples: samples, ping: { pong: true, sha256: hash(pong) } },
    scopedConfig: { namespace: '', group, dataId, expectedBeforeStatus: 404,
      expectedBeforeSha256: hash(previous), candidateSha256: hash(content),
      payloadPath: path.relative(workspace, path.join(output, dataId)), keys: ['spring.redis.host'] },
    prerequisites: [
      'Normal management authorization for publishing this one application/profile config record',
      'Explicit permission to restart only this fixed UAA container',
      'Include the existing guarded log-tmpfs ownership repair because tmpfs lacks uid/gid options',
      'Reject any Redis container identity/name/DNS/config hash drift before execution',
    ],
    boundaries: { createsContainers: false, rebuilds: false, pulls: false, networkChanges: false,
      foreignProjectChanges: false, hostsChanges: false, SQLWrites: false,
      sharedGatewayConfigChanges: false, publishesConfig: false, restartsUaa: false,
      ipUsedAsApplicationHost: false, automaticExecutionSupported: false,
      runtimeAcceptance: false },
  };
  fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
    { flag: 'wx', mode: 0o600 });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3, 'Pass one new private output directory; no apply mode exists');
  const report = await prepareExistingUaaRedisNameCandidate({ output: process.argv[2] });
  console.log(JSON.stringify({ status: report.status, name: report.redis.existingDnsName,
    requiresExplicitAuthorization: true, executed: false }));
}
