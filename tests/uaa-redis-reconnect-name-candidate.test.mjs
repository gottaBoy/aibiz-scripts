import assert from 'node:assert/strict';
import test from 'node:test';
import { selectExistingRedisDnsName } from '../uaa-redis-reconnect-name-candidate.mjs';

const redisId = '4dec8c5b3381aa146df8984bec05a44d5b325990be667ad52ecd2d8c09aca9df';
const uaa = {
  Id: '1e62ca52d8872ca0c849d28cf7882ebba9ce65a5af8544e381c88e7af47e03b9',
  Image: 'sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c',
  NetworkSettings: { Networks: { compose_agent_network: { NetworkID: 'owned-network' } } },
};
const redis = {
  Id: redisId, Name: '/redis', NetworkSettings: { Networks: {
    compose_agent_network: {
      NetworkID: 'owned-network', IPAddress: '172.21.0.12', DNSNames: ['redis', redisId.slice(0, 12)],
    },
  } },
};

test('candidate chooses the already registered unique name instead of an IP or shared alias', () => {
  assert.equal(selectExistingRedisDnsName(redis, uaa, ['172.21.0.12']), '4dec8c5b3381');
});

test('candidate rejects ambiguous DNS even when the correct Redis address is included', () => {
  assert.throws(() => selectExistingRedisDnsName(redis, uaa, ['172.21.0.12', '172.21.0.18']),
    /resolve only/);
});

test('candidate cannot invent a new alias or use a replaced Redis identity', () => {
  const unregistered = structuredClone(redis);
  unregistered.NetworkSettings.Networks.compose_agent_network.DNSNames = ['redis'];
  assert.throws(() => selectExistingRedisDnsName(unregistered, uaa, ['172.21.0.12']),
    /already be registered/);
  assert.throws(() => selectExistingRedisDnsName({ ...redis, Id: '0'.repeat(64) }, uaa, ['172.21.0.12']));
});
