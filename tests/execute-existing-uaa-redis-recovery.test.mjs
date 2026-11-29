import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  recoverExistingUaaRedis, UAA_RECOVERY, validateUaaConsumers,
} from '../execute-existing-uaa-redis-recovery.mjs';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hashes = container => ({
  config: hash(container.Config), env: hash(container.Config.Env),
  hostConfig: hash(container.HostConfig), mounts: hash(container.Mounts),
});

function fixture() {
  const uaa = {
    Id: UAA_RECOVERY.uaaId, Image: UAA_RECOVERY.uaaImage, Name: '/ibizlab-uaa-api',
    Config: { User: '65532:65532', WorkingDir: '/opt/uaa', Env: ['OWNED_FIXTURE=true'],
      Labels: { 'com.docker.compose.project': 'compose',
        'com.docker.compose.service': 'ibizlab-uaa-api', 'aibiz.fixture': 'owned' } },
    HostConfig: { Tmpfs: { '/opt/uaa/logs': 'rw,noexec,nosuid,size=64m' } }, Mounts: [],
    State: { Status: 'running', StartedAt: '2026-11-22T08:16:00.153Z' }, RestartCount: 284,
    NetworkSettings: { Networks: { [UAA_RECOVERY.network]: {
      NetworkID: UAA_RECOVERY.networkId, IPAddress: '172.21.0.11',
      Aliases: ['ibizlab-uaa-api'], DNSNames: ['ibizlab-uaa-api', '1e62ca52d887'],
    } } },
  };
  const redis = {
    Id: UAA_RECOVERY.redisId, Image: UAA_RECOVERY.redisImage, Name: '/redis',
    Config: { User: '', Env: [], Labels: {} }, HostConfig: {}, Mounts: [],
    State: { Status: 'running', StartedAt: '2026-11-22T03:37:30.980Z' }, RestartCount: 0,
    NetworkSettings: { Networks: { [UAA_RECOVERY.network]: {
      NetworkID: UAA_RECOVERY.networkId, IPAddress: '172.21.0.12',
      Aliases: ['redis'], DNSNames: ['redis', UAA_RECOVERY.dnsName],
    } } },
  };
  const expectedHashes = hashes(uaa);
  const calls = [];
  const events = [];
  const expectedJars = [{ remotePath: '/opt/uaa/packages/owned.jar', sha256: 'a'.repeat(64) }];
  const state = { uaa, redis, calls, events, content: null, restartCalls: 0, postCalls: 0,
    repairCalls: 0, namingExtra: false, foreignConsumer: false, dnsExtra: false,
    jarMismatch: false, publishFalse: false, readbackMismatch: false,
    restartFailure: false, repairFailure: false, readinessStatus: 401, visibilityMisses: 0 };
  const docker = args => {
    calls.push({ kind: 'docker', args });
    if (args[0] === 'inspect') {
      assert.ok([uaa.Id, redis.Id].includes(args[1]));
      return { status: 0, stdout: JSON.stringify([args[1] === uaa.Id ? uaa : redis]) };
    }
    if (args[0] === 'network') {
      assert.deepEqual(args, ['network', 'inspect', UAA_RECOVERY.network]);
      return { status: 0, stdout: JSON.stringify([{ Id: UAA_RECOVERY.networkId, Containers: {
        ownedUaa: { IPv4Address: '172.21.0.11/16' },
        ownedRedis: { IPv4Address: '172.21.0.12/16' },
      } }]) };
    }
    if (args[0] === 'restart') {
      assert.deepEqual(args, ['restart', '--timeout', '30', uaa.Id]);
      assert.ok(events.some(event => event.phase === 'intent-before-only-restart'));
      state.restartCalls++;
      if (state.restartFailure) return { status: 1, stdout: '', stderr: 'owned restart failure' };
      uaa.State.StartedAt = '2026-11-29T09:00:00.000Z';
      return { status: 0, stdout: `${uaa.Id}\n`, stderr: '' };
    }
    assert.equal(args[0], 'exec');
    assert.equal(args[1], uaa.Id);
    if (args[2] === 'sha256sum') {
      return { status: 0, stdout: expectedJars.map(row =>
        `${state.jarMismatch ? 'b'.repeat(64) : row.sha256}  ${row.remotePath}`).join('\n') + '\n' };
    }
    if (args[2] === 'stat') return { status: 0, stdout: '65532:65532:755\n' };
    if (args.includes('getent')) return { status: 0,
      stdout: `172.21.0.12 STREAM ${UAA_RECOVERY.dnsName}\n${state.dnsExtra ? '172.21.0.18 STREAM wrong\n' : ''}` };
    if (args.includes('bash')) {
      assert.ok(args.at(-1).includes(`/dev/tcp/${UAA_RECOVERY.dnsName}/6379`));
      return { status: 0, stdout: '+PONG\r\n' };
    }
    throw new Error('Unexpected Docker action');
  };
  const request = async (method, route, body, service) => {
    calls.push({ kind: 'http', method, route, body, service });
    if (service === 'uaa') return { status: state.readinessStatus, body: 'readiness only' };
    if (route.startsWith('/nacos/v1/cs/listener?')) {
      const address = new URL(`http://owned${route}`).searchParams.get('ip');
      const own = address === '172.21.0.11' || state.foreignConsumer;
      return { status: 200, body: JSON.stringify({ collectStatus: 200,
        lisentersGroupkeyStatus: own ? { [`${UAA_RECOVERY.dataId}+${UAA_RECOVERY.group}`]: '' } : {} }) };
    }
    if (route.startsWith('/nacos/v1/ns/instance/list?')) return { status: 200, body: JSON.stringify({
      hosts: [{ ip: 'ibizlab-uaa-api', port: 32666, healthy: true },
        ...(state.namingExtra ? [{ ip: 'another-uaa', port: 32666, healthy: true }] : [])],
    }) };
    assert.ok(route.startsWith('/nacos/v1/cs/configs'));
    if (method === 'POST') {
      assert.equal(route, '/nacos/v1/cs/configs');
      assert.ok(events.some(event => event.phase === 'intent-before-publication'));
      state.postCalls++;
      assert.deepEqual(Object.fromEntries(new URLSearchParams(body)), {
        dataId: UAA_RECOVERY.dataId, group: UAA_RECOVERY.group, type: 'yaml',
        content: UAA_RECOVERY.content,
      });
      if (!state.publishFalse) state.content = UAA_RECOVERY.content;
      return { status: 200, body: state.publishFalse ? 'false' : 'true' };
    }
    assert.equal(method, 'GET');
    if (state.content === null) return { status: 404, body: 'config data not exist' };
    if (state.visibilityMisses > 0) {
      state.visibilityMisses--;
      return { status: 404, body: 'config data not exist' };
    }
    return { status: 200, body: state.readbackMismatch ? `${state.content}changed: true\n` : state.content };
  };
  const repair = async logJournal => {
    state.repairCalls++;
    assert.equal(state.restartCalls, 1);
    if (state.repairFailure) throw new Error('owned repair failure');
    const report = { status: 'passed-existing-log-directory-owner-repair-only',
      lifecycle: { startedAt: uaa.State.StartedAt, restartCount: uaa.RestartCount } };
    logJournal(report);
    return report;
  };
  return { state, run: (extra = {}) => recoverExistingUaaRedis({
    docker, request, repair, expectedHashes, expectedJars, readinessAttempts: 3,
    wait: async () => {}, journal: (phase, report) => events.push({ phase, report }),
    ...extra,
  }) };
}

test('authorized recovery publishes exact profile, journals intent and restarts only the fixed container once', async () => {
  const f = fixture();
  const report = await f.run();
  assert.equal(report.status, 'PASS_RESTART_CONFIG_LOG_REPAIR_READINESS_ONLY');
  assert.equal(report.configVerified, true);
  assert.equal(report.restartAttempts, 1);
  assert.equal(f.state.restartCalls, 1);
  assert.equal(f.state.postCalls, 1);
  assert.equal(f.state.repairCalls, 1);
  assert.equal(report.boundaries.applicationAcceptance, false);
  assert.equal(report.readiness.isAuthenticationAcceptance, false);
  assert.deepEqual(report.before.hashes, report.after.hashes);
  assert.deepEqual(report.redisBefore, report.redisAfter);
  assert.ok(!f.state.calls.some(row => row.kind === 'http' && row.method === 'DELETE'));
});

test('Nacos propagation delay uses bounded reads and never republishes the profile', async () => {
  const f = fixture();
  f.state.visibilityMisses = 3;
  const report = await f.run();
  assert.equal(report.configurationAfter.propagationReadAttempts, 4);
  assert.equal(f.state.postCalls, 1);
  assert.equal(f.state.restartCalls, 1);
});

test('exact confirmed publication can continue without POST while preserving the original failed receipt', async () => {
  const f = fixture();
  f.state.readbackMismatch = true;
  await assert.rejects(f.run(), /readback differs/);
  const prior = structuredClone(f.state.events.at(-1).report);
  const original = structuredClone(prior);
  f.state.readbackMismatch = false;
  const report = await f.run({ publicationContinuation: prior });
  assert.equal(report.configPostAttempts, 1);
  assert.equal(report.configPostAttemptsThisInvocation, 0);
  assert.equal(f.state.postCalls, 1);
  assert.equal(f.state.restartCalls, 1);
  assert.deepEqual(prior, original);
});

test('a continuation never grants another restart after one was already attempted', async () => {
  const f = fixture();
  f.state.restartFailure = true;
  await assert.rejects(f.run(), /never retry/);
  const prior = structuredClone(f.state.events.at(-1).report);
  await assert.rejects(f.run({ publicationContinuation: prior }), /can never be resumed/);
  assert.equal(f.state.restartCalls, 1);
});

for (const [name, mutate, expected] of [
  ['configuration drift', state => state.uaa.Config.Env.push('CHANGED=true'), /drift/],
  ['sealed JAR drift', state => { state.jarMismatch = true; }, /JAR drift/],
  ['ambiguous unique-name DNS', state => { state.dnsExtra = true; }, /another endpoint/],
  ['another application instance', state => { state.namingExtra = true; }, /Another same-application/],
  ['another observed config consumer', state => { state.foreignConsumer = true; }, /Another observed client/],
  ['preexisting application profile', state => { state.content = 'unrelated: true\n'; }, /Do not overwrite/],
]) {
  test(`preflight refuses ${name} before every mutation`, async () => {
    const f = fixture();
    mutate(f.state);
    await assert.rejects(f.run(), expected);
    assert.equal(f.state.postCalls, 0);
    assert.equal(f.state.restartCalls, 0);
    assert.equal(f.state.events.at(-1).report.status, 'FAILED_PREFLIGHT_NO_MUTATION');
  });
}

for (const [name, setting, expected] of [
  ['unconfirmed publication', 'publishFalse', /did not confirm/],
  ['changed profile readback', 'readbackMismatch', /readback differs/],
]) {
  test(`${name} stops before restart and never deletes unverified content`, async () => {
    const f = fixture();
    f.state[setting] = true;
    await assert.rejects(f.run(), expected);
    assert.equal(f.state.postCalls, 1);
    assert.equal(f.state.restartCalls, 0);
    assert.ok(!f.state.calls.some(row => row.kind === 'http' && row.method === 'DELETE'));
  });
}

for (const [name, setting, expected] of [
  ['restart failure', 'restartFailure', /never retry/],
  ['tmpfs repair failure', 'repairFailure', /repair failure/],
]) {
  test(`${name} preserves diagnostics and never dispatches a second restart`, async () => {
    const f = fixture();
    f.state[setting] = true;
    await assert.rejects(f.run(), expected);
    assert.equal(f.state.restartCalls, 1);
    assert.equal(f.state.postCalls, 1);
    const failed = f.state.events.at(-1).report;
    assert.equal(failed.status, 'FAILED_STOPPED_AFTER_AUTHORIZED_MUTATION');
    assert.equal(failed.rollback.automaticRestart, false);
    assert.equal(failed.rollback.automaticConfigDeletion, false);
  });
}

test('HTTP readiness failure cannot turn into a login success or repeated lifecycle action', async () => {
  const f = fixture();
  f.state.readinessStatus = 500;
  await assert.rejects(f.run(), /readiness deadline/);
  assert.equal(f.state.restartCalls, 1);
  assert.equal(f.state.events.at(-1).report.boundaries.applicationAcceptance, false);
});

test('missing current target subscription fails rather than inferring configuration ownership', () => {
  const naming = { status: 200, body: JSON.stringify({
    hosts: [{ ip: 'ibizlab-uaa-api', port: 32666, healthy: true }],
  }) };
  assert.throws(() => validateUaaConsumers(naming, [{ address: '172.21.0.11', status: 200,
    body: JSON.stringify({ collectStatus: 200, lisentersGroupkeyStatus: {} }) }], '172.21.0.11'));
});
