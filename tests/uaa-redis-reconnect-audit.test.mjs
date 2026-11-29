import assert from 'node:assert/strict';
import test from 'node:test';
import { redactUaaReconnectConfig } from '../uaa-redis-reconnect-audit.mjs';

test('read-only reconnect summaries retain relevant settings and discard credentials', () => {
  const result = redactUaaReconnectConfig({
    spring: {
      redis: { host: 'redis', port: 6379, password: 'must-remain-private', username: 'private' },
      cloud: { refresh: { 'extra-refreshable': ['RedisFactory'] } },
      datasource: { username: 'private', password: 'must-remain-private' },
    },
    settings: { sysutil: { cache: { servicehost: 'redis', serviceport: '6379',
      password: 'must-remain-private' } } },
    management: { endpoints: { web: { exposure: { include: ['health', 'refresh'] } } } },
  });
  assert.deepEqual(result, [
    { path: 'spring.redis.host', value: 'redis' },
    { path: 'spring.redis.port', value: 6379 },
    { path: 'spring.cloud.refresh.extra-refreshable.0', value: 'RedisFactory' },
    { path: 'settings.sysutil.cache.servicehost', value: 'redis' },
    { path: 'settings.sysutil.cache.serviceport', value: '6379' },
    { path: 'management.endpoints.web.exposure.include.0', value: 'health' },
    { path: 'management.endpoints.web.exposure.include.1', value: 'refresh' },
  ]);
  assert.equal(JSON.stringify(result).includes('must-remain-private'), false);
});

test('unrelated scalar settings and raw token fields never become reconnect inputs', () => {
  assert.deepEqual(redactUaaReconnectConfig({ token: 'private', 'spring.redis.password': 'private',
    redis: { host: 'unrelated' }, management: { server: { address: 'private' } } }), []);
});
