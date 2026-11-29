#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repairExistingUaaLogDirectory } from './repair-existing-uaa-log-directory.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = value => createHash('sha256').update(
  typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export const UAA_RECOVERY = Object.freeze({
  uaaId: '1e62ca52d8872ca0c849d28cf7882ebba9ce65a5af8544e381c88e7af47e03b9',
  uaaImage: 'sha256:8f65be60bd121fbf4c300c66698660621ff1ffdfcb7a506f3b958d80f7934c0c',
  redisId: '4dec8c5b3381aa146df8984bec05a44d5b325990be667ad52ecd2d8c09aca9df',
  redisImage: 'sha256:59c08762bdbcf53fa132aa0bae464a57a1309dc3fff8a034bb3e16d7a0b30ec5',
  network: 'compose_agent_network',
  networkId: '00ac798f29859c104c80f2881ab1dcf9a6c0677705942b77c005ea33fdde3730',
  dnsName: '4dec8c5b3381', dataId: 'uaa-api-local.yaml', group: 'ibiz_config_group',
  content: "spring:\n  redis:\n    host: '4dec8c5b3381'\n",
});
export const UAA_STATIC_HASHES = Object.freeze({
  config: '95ab49ae1df25254513bdf35522910da71be77f552634b4558a41c0b6cebbf06',
  env: '8a8f0f414e080cbcea5de0defe7b460cff1d0efc32591423778fe275eb76686e',
  hostConfig: 'b8ef1c6619d71f904d47d1f06ee0ab5ff127f7e95456da6df6c02c4272c1e664',
  mounts: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
});
const configPath = '/nacos/v1/cs/configs';
const query = new URLSearchParams({ dataId: UAA_RECOVERY.dataId, group: UAA_RECOVERY.group }).toString();
const metadata = container => ({
  id: container.Id, imageId: container.Image, state: container.State.Status,
  startedAt: container.State.StartedAt, restartCount: container.RestartCount,
  hashes: { config: hash(container.Config), env: hash(container.Config.Env),
    hostConfig: hash(container.HostConfig), mounts: hash(container.Mounts) },
  labelsSha256: hash(container.Config.Labels), user: container.Config.User,
  networks: Object.fromEntries(Object.entries(container.NetworkSettings.Networks).map(([name, row]) =>
    [name, { networkId: row.NetworkID, address: row.IPAddress, aliases: row.Aliases, dnsNames: row.DNSNames }])),
});

export function validateUaaRecoveryIdentity(container, expectedHashes = UAA_STATIC_HASHES) {
  assert.equal(container.Id, UAA_RECOVERY.uaaId, 'UAA container identity changed');
  assert.equal(container.Image, UAA_RECOVERY.uaaImage, 'UAA image identity changed');
  assert.equal(container.Name, '/ibizlab-uaa-api');
  assert.equal(container.Config.User, '65532:65532');
  assert.equal(container.Config.WorkingDir, '/opt/uaa');
  assert.equal(container.Config.Labels['com.docker.compose.project'], 'compose');
  assert.equal(container.Config.Labels['com.docker.compose.service'], 'ibizlab-uaa-api');
  assert.ok(Object.keys(container.Config.Labels).some(name => name.startsWith('aibiz.')));
  assert.deepEqual(metadata(container).hashes, expectedHashes, 'UAA configuration/environment/mount drift');
  assert.deepEqual(container.HostConfig.Tmpfs, { '/opt/uaa/logs': 'rw,noexec,nosuid,size=64m' });
  assert.deepEqual(Object.keys(container.NetworkSettings.Networks), [UAA_RECOVERY.network]);
  assert.equal(container.NetworkSettings.Networks[UAA_RECOVERY.network].NetworkID, UAA_RECOVERY.networkId);
  return metadata(container);
}

function validateRedis(container) {
  assert.equal(container.Id, UAA_RECOVERY.redisId);
  assert.equal(container.Image, UAA_RECOVERY.redisImage);
  assert.equal(container.Name, '/redis');
  assert.equal(container.State.Status, 'running');
  const network = container.NetworkSettings.Networks[UAA_RECOVERY.network];
  assert.equal(network.NetworkID, UAA_RECOVERY.networkId);
  assert.ok(network.DNSNames.includes(UAA_RECOVERY.dnsName));
  return metadata(container);
}

export function validateUaaConsumers(naming, subscriptions, ownAddress) {
  assert.equal(naming.status, 200);
  const hosts = JSON.parse(naming.body).hosts;
  assert.equal(hosts?.length, 1, 'Another same-application instance is registered');
  assert.equal(hosts[0].ip, 'ibizlab-uaa-api');
  assert.equal(hosts[0].port, 32666);
  assert.equal(hosts[0].healthy, true);
  const consumers = [];
  for (const row of subscriptions) {
    assert.equal(row.status, 200, 'Nacos subscription inventory is unavailable');
    const data = JSON.parse(row.body);
    assert.equal(data.collectStatus, 200);
    assert.ok(data.lisentersGroupkeyStatus && typeof data.lisentersGroupkeyStatus === 'object');
    const keys = Object.keys(data.lisentersGroupkeyStatus)
      .filter(key => /^uaa-api(?:[.+-])/.test(key) && key.endsWith(`+${UAA_RECOVERY.group}`));
    if (keys.length) consumers.push({ address: row.address, keys });
  }
  assert.deepEqual([...new Set(consumers.map(row => row.address))], [ownAddress],
    'Another observed client consumes this application/profile namespace');
  assert.ok(consumers[0].keys.includes(`${UAA_RECOVERY.dataId}+${UAA_RECOVERY.group}`),
    'The target UAA must already subscribe to its missing profile');
  return { namingInstances: 1, consumers,
    scope: 'Nacos naming for the exact application/group and subscriptions of all current shared-network endpoints' };
}

export function validateUaaPublicationContinuation(receipt, expectedHashes = UAA_STATIC_HASHES) {
  assert.equal(receipt.status, 'FAILED_STOPPED_AFTER_AUTHORIZED_MUTATION');
  assert.equal(receipt.configPublished, true, 'Continuation requires a confirmed owned publication');
  assert.equal(receipt.configPostAttempts, 1);
  assert.equal(receipt.restartAttempts, 0, 'An already attempted restart can never be resumed');
  assert.equal(receipt.intent.dataId, UAA_RECOVERY.dataId);
  assert.equal(receipt.intent.group, UAA_RECOVERY.group);
  assert.equal(receipt.intent.contentSha256, hash(UAA_RECOVERY.content));
  assert.deepEqual(receipt.intent.restartCommand,
    ['docker', 'restart', '--timeout', '30', UAA_RECOVERY.uaaId]);
  assert.equal(receipt.before.id, UAA_RECOVERY.uaaId);
  assert.equal(receipt.before.imageId, UAA_RECOVERY.uaaImage);
  assert.deepEqual(receipt.before.hashes, expectedHashes);
}

export async function recoverExistingUaaRedis({
  docker, request, repair, wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
  journal, expectedHashes = UAA_STATIC_HASHES, expectedJars, readinessAttempts = 90,
  publicationContinuation,
}) {
  if (publicationContinuation) validateUaaPublicationContinuation(publicationContinuation, expectedHashes);
  const events = [];
  let mutationAttempted = false;
  const report = {
    contract: 'execute-authorized-existing-uaa-redis-recovery-v1',
    startedAt: new Date().toISOString(), status: 'PREFLIGHT',
    authorization: 'User explicitly approved this exact scoped configuration, tmpfs repair and one existing-container restart',
    configPostAttempts: publicationContinuation ? 1 : 0, configPostAttemptsThisInvocation: 0,
    restartAttempts: 0, configPublished: !!publicationContinuation, configVerified: false,
    events, boundaries: { createdContainers: false, pulledImages: false, rebuiltContainers: false,
      networkChanged: false, foreignProjectChanged: false, hostsChanged: false,
      javaInjected: false, directSQLWrites: 0, applicationAcceptance: false },
  };
  const emit = (phase, details = {}) => {
    const event = { phase, at: new Date().toISOString(), ...details };
    events.push(event);
    journal(phase, structuredClone(report));
  };
  const checkedDocker = args => {
    const result = docker(args);
    assert.equal(result.status, 0, `Docker operation failed: ${args[0]}`);
    return result.stdout;
  };
  const inspect = id => {
    const rows = JSON.parse(checkedDocker(['inspect', id]));
    assert.equal(rows.length, 1);
    return rows[0];
  };
  const checkJars = () => {
    assert.ok(expectedJars?.length > 0, 'Reviewed sealed JAR bindings required');
    const lines = checkedDocker(['exec', UAA_RECOVERY.uaaId, 'sha256sum',
      ...expectedJars.map(row => row.remotePath)]).trim().split('\n').map(line => line.split(/\s+/, 2));
    assert.deepEqual(lines, expectedJars.map(row => [row.sha256, row.remotePath]), 'Sealed JAR drift');
    return lines.map(([sha256, remotePath]) => ({ sha256, remotePath }));
  };
  const verifyDnsAndPing = (redis) => {
    const expectedAddress = redis.NetworkSettings.Networks[UAA_RECOVERY.network].IPAddress;
    const samples = [];
    for (let index = 0; index < 3; index++) {
      const bytes = checkedDocker(['exec', UAA_RECOVERY.uaaId, 'timeout', '5', 'getent',
        'ahostsv4', UAA_RECOVERY.dnsName]);
      const addresses = [...new Set(bytes.match(/\d+\.\d+\.\d+\.\d+/g) ?? [])];
      assert.deepEqual(addresses, [expectedAddress], 'Unique Redis name resolves to another endpoint');
      samples.push({ addresses, sha256: hash(bytes) });
    }
    const pong = checkedDocker(['exec', UAA_RECOVERY.uaaId, 'timeout', '5', 'bash', '-c',
      `exec 3<>/dev/tcp/${UAA_RECOVERY.dnsName}/6379; printf 'PING\\r\\n' >&3; head -c 7 <&3`]);
    assert.equal(pong, '+PONG\r\n');
    return { samples, pong: true, pongSha256: hash(pong) };
  };
  const readPublishedProfile = async () => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const response = await request('GET', `${configPath}?${query}`);
      if (response.status === 200) {
        assert.equal(response.body, UAA_RECOVERY.content, 'Profile readback differs; do not restart');
        return { ...response, attempts: attempt + 1 };
      }
      assert.equal(response.status, 404, 'Profile readback rejected');
      if (attempt === 11) throw new Error('Published profile propagation deadline exceeded');
      await wait(500);
    }
  };
  try {
    const before = inspect(UAA_RECOVERY.uaaId);
    report.before = validateUaaRecoveryIdentity(before, expectedHashes);
    assert.equal(before.State.Status, 'running');
    if (publicationContinuation) {
      assert.deepEqual(report.before, publicationContinuation.before,
        'UAA lifecycle changed since the confirmed publication');
      report.continuation = { priorPublicationConfirmed: true, priorRestartAttempts: 0,
        newPostPermitted: false };
    }
    const redis = inspect(UAA_RECOVERY.redisId);
    report.redisBefore = validateRedis(redis);
    report.jarsBefore = checkJars();
    report.dnsBefore = verifyDnsAndPing(redis);
    const network = JSON.parse(checkedDocker(['network', 'inspect', UAA_RECOVERY.network]))[0];
    assert.equal(network.Id, UAA_RECOVERY.networkId);
    const addresses = Object.values(network.Containers ?? {})
      .map(row => row.IPv4Address.split('/')[0]).filter(Boolean).sort();
    const subscriptions = [];
    for (const address of addresses) {
      const response = await request('GET', `/nacos/v1/cs/listener?${
        new URLSearchParams({ ip: address, type: 'ip' })}`);
      subscriptions.push({ address, ...response });
    }
    const naming = await request('GET', `/nacos/v1/ns/instance/list?${
      new URLSearchParams({ serviceName: 'uaa-api', groupName: UAA_RECOVERY.group, healthyOnly: 'false' })}`);
    report.consumers = validateUaaConsumers(naming, subscriptions,
      before.NetworkSettings.Networks[UAA_RECOVERY.network].IPAddress);
    const absent = publicationContinuation ? await readPublishedProfile()
      : await request('GET', `${configPath}?${query}`);
    if (!publicationContinuation) assert.equal(absent.status, 404, 'Do not overwrite an existing UAA profile');
    report.configurationBefore = { status: absent.status, sha256: hash(absent.body) };
    assert.equal(checkedDocker(['exec', UAA_RECOVERY.uaaId, 'stat', '-c', '%u:%g:%a',
      '/opt/uaa/logs']).trim(), '65532:65532:755');
    assert.deepEqual(validateUaaRecoveryIdentity(inspect(UAA_RECOVERY.uaaId), expectedHashes), report.before,
      'UAA changed during preflight');
    emit('before-verified');
    report.intent = {
      namespace: '', dataId: UAA_RECOVERY.dataId, group: UAA_RECOVERY.group,
      contentSha256: hash(UAA_RECOVERY.content), existingDnsName: UAA_RECOVERY.dnsName,
      restartCommand: ['docker', 'restart', '--timeout', '30', UAA_RECOVERY.uaaId],
      count: 1, tmpfsRepair: '/opt/uaa/logs owner/group only',
    };
    emit('intent-before-publication');
    if (!publicationContinuation) {
      const lastAbsence = await request('GET', `${configPath}?${query}`);
      assert.equal(lastAbsence.status, 404, 'Profile appeared before publication; stop');
      report.configPostAttempts++;
      report.configPostAttemptsThisInvocation++;
      mutationAttempted = true;
      emit('configuration-post-dispatch');
      const published = await request('POST', configPath, new URLSearchParams({
        dataId: UAA_RECOVERY.dataId, group: UAA_RECOVERY.group, type: 'yaml', content: UAA_RECOVERY.content,
      }).toString());
      assert.equal(published.status, 200, 'Profile publication rejected');
      assert.equal(published.body.trim(), 'true', 'Nacos did not confirm publication');
      report.configPublished = true;
    } else {
      emit('resume-confirmed-profile-without-another-post');
    }
    const readback = await readPublishedProfile();
    report.configurationAfter = { status: readback.status, sha256: hash(readback.body),
      propagationReadAttempts: readback.attempts };
    report.configVerified = true;
    emit('configuration-published-and-byte-verified');
    assert.deepEqual(validateUaaRecoveryIdentity(inspect(UAA_RECOVERY.uaaId), expectedHashes), report.before);
    assert.deepEqual(validateRedis(inspect(UAA_RECOVERY.redisId)), report.redisBefore);
    report.restartAttempts++;
    assert.equal(report.restartAttempts, 1);
    mutationAttempted = true;
    emit('intent-before-only-restart');
    const restart = docker(['restart', '--timeout', '30', UAA_RECOVERY.uaaId]);
    report.restartResult = { status: restart.status, signal: restart.signal ?? null,
      stdoutSha256: hash(restart.stdout ?? ''), stderrSha256: hash(restart.stderr ?? '') };
    assert.equal(restart.status, 0, 'Only authorized restart failed; never retry it');
    emit('only-restart-returned');
    report.logRepair = await repair(event => {
      journal(`log-repair-${event.status}`, event);
    });
    assert.equal(report.logRepair.status, 'passed-existing-log-directory-owner-repair-only');
    emit('tmpfs-log-directory-verified');
    for (let index = 0; index < readinessAttempts; index++) {
      const after = inspect(UAA_RECOVERY.uaaId);
      report.after = validateUaaRecoveryIdentity(after, expectedHashes);
      assert.deepEqual(report.after.networks, report.before.networks, 'UAA network identity changed');
      assert.notEqual(after.State.StartedAt, before.State.StartedAt, 'UAA did not start a new lifecycle');
      if (after.State.Status !== 'running') throw new Error('UAA failed after its only authorized restart');
      if (report.logRepair.lifecycle) {
        assert.deepEqual({ startedAt: after.State.StartedAt, restartCount: after.RestartCount },
          report.logRepair.lifecycle, 'UAA restarted after guarded tmpfs repair');
      }
      let ready;
      try { ready = await request('GET', '/actuator', undefined, 'uaa'); } catch {}
      if (ready?.status === 401) {
        report.readiness = { status: 401, attempts: index + 1, isAuthenticationAcceptance: false };
        break;
      }
      if (index === readinessAttempts - 1) throw new Error('UAA HTTP readiness deadline exceeded');
      await wait(1000);
    }
    const profile = await request('GET', `${configPath}?${query}`);
    assert.equal(profile.status, 200);
    assert.equal(profile.body, UAA_RECOVERY.content);
    report.dnsAfter = verifyDnsAndPing(inspect(UAA_RECOVERY.redisId));
    report.jarsAfter = checkJars();
    report.redisAfter = validateRedis(inspect(UAA_RECOVERY.redisId));
    assert.deepEqual(report.redisAfter, report.redisBefore, 'Redis was changed during recovery');
    const stableBefore = validateUaaRecoveryIdentity(inspect(UAA_RECOVERY.uaaId), expectedHashes);
    await wait(2000);
    report.after = validateUaaRecoveryIdentity(inspect(UAA_RECOVERY.uaaId), expectedHashes);
    assert.deepEqual(report.after, stableBefore, 'UAA lifecycle is not stable');
    report.status = 'PASS_RESTART_CONFIG_LOG_REPAIR_READINESS_ONLY';
    report.finishedAt = new Date().toISOString();
    emit('after-verified-await-normal-ui-login');
    return report;
  } catch (error) {
    report.status = mutationAttempted ? 'FAILED_STOPPED_AFTER_AUTHORIZED_MUTATION' : 'FAILED_PREFLIGHT_NO_MUTATION';
    report.failure = error.message;
    report.finishedAt = new Date().toISOString();
    try { report.afterFailure = metadata(inspect(UAA_RECOVERY.uaaId)); } catch {}
    report.rollback = { automaticRestart: false, automaticConfigDeletion: false,
      note: 'Stopped; preserve exact owned profile and diagnostics. Removing a record requires current exact-byte/ownership verification; it cannot restore the old JVM state.' };
    emit('failed-stopped-no-retry');
    throw Object.assign(error, { evidence: report });
  }
}

export async function main(args = process.argv.slice(2)) {
  assert.ok(args.length === 2 || args.length === 3,
    'Only authorization flag, output and the one known-publication continuation flag are accepted');
  assert.equal(args[0], '--execute-authorized-existing-uaa-redis-recovery');
  if (args.length === 3) assert.equal(args[2], '--resume-confirmed-profile-without-post');
  const output = path.resolve(args[1]);
  assert.ok(output.startsWith(path.join(workspace, '.artifacts/uaa-redis-recovery-execution-')));
  assert.equal(fs.existsSync(output), false, 'Preserve prior execution journals');
  const bindings = [
    ['.artifacts/uaa-redis-reconnect-20261128-r2/report.private.json',
      'bf676b5c019a97d882a0cb41a518e589d115c45d878c5edca85bb018606c82b7'],
    ['.artifacts/uaa-redis-reconnect-name-20261128-r1/report.private.json',
      'ac93ba655ec1e16cfef9d476704f717345db38b07abed29be1ecbf5e21e0044b'],
    ['.artifacts/uaa-redis-reconnect-recovery-plan-20261128-r2/plan.private.json',
      '0f5eafced30a75f0ceb8a137bc5b7f50a8a0b16ad1a5e13a1828e1a1e3d555c3'],
  ].map(([file, sha256]) => {
    const bytes = fs.readFileSync(path.join(workspace, file));
    assert.equal(hash(bytes), sha256, 'Reviewed input receipt changed');
    return { path: file, sha256, value: JSON.parse(bytes) };
  });
  let publicationContinuation;
  if (args.length === 3) {
    const file = '.artifacts/uaa-redis-recovery-execution-20261128-r1/report.private.json';
    const bytes = fs.readFileSync(path.join(workspace, file));
    assert.equal(hash(bytes), '5f4c69c9beb6958285598b4cd0972f674f6d9c7b7b734768497ad790793464b2');
    publicationContinuation = JSON.parse(bytes);
    const originalGenerator = fs.readFileSync(path.join(workspace,
      '.artifacts/uaa-redis-recovery-execution-20261128-r1/generator.before-propagation-fix.mjs'));
    assert.equal(hash(originalGenerator), publicationContinuation.generator.sha256);
    validateUaaPublicationContinuation(publicationContinuation);
    bindings.push({ path: file, sha256: hash(bytes), value: publicationContinuation });
  }
  const jars = bindings[0].value.jars.map(row => ({ remotePath: row.remotePath, sha256: row.sha256 }));
  jars.push({ remotePath: '/opt/uaa/third-party/spring-cloud-starter-alibaba-nacos-config-2021.1.jar',
    sha256: '10e24eb3dc1d306935c147107a2c539cbb93c0164709c316316d9818ec56ebe8' });
  fs.mkdirSync(output, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(output, 'profile-payload.private.yaml'), UAA_RECOVERY.content,
    { flag: 'wx', mode: 0o600 });
  let sequence = 0;
  const journal = (phase, value) => {
    fs.writeFileSync(path.join(output, `event-${String(++sequence).padStart(4, '0')}-${phase}.private.json`),
      `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  };
  const docker = argv => spawnSync('docker', argv, { encoding: 'utf8',
    timeout: argv[0] === 'restart' ? 45000 : 10000, maxBuffer: 8 * 1024 * 1024 });
  const request = async (method, route, body, service = 'nacos') => {
    const base = service === 'uaa' ? 'http://127.0.0.1:32666' : 'http://127.0.0.1:8848';
    const response = await fetch(`${base}${route}`, { method, body, redirect: 'error',
      headers: body ? { 'content-type': 'application/x-www-form-urlencoded' } : {},
      signal: AbortSignal.timeout(15000) });
    return { status: response.status, body: await response.text() };
  };
  let report;
  try {
    report = await recoverExistingUaaRedis({ docker, request, journal, expectedJars: jars,
      publicationContinuation,
      repair: logJournal => repairExistingUaaLogDirectory({
        containerId: UAA_RECOVERY.uaaId, imageId: UAA_RECOVERY.uaaImage,
        execute: docker, journal: logJournal,
      }) });
  } catch (error) {
    report = error.evidence ?? { status: 'FAILED_BEFORE_REPORT', failure: error.message };
    process.exitCode = 1;
  }
  report.inputs = bindings.map(({ path, sha256 }) => ({ path, sha256 }));
  report.generator = { path: path.relative(workspace, fileURLToPath(import.meta.url)),
    sha256: hash(fs.readFileSync(fileURLToPath(import.meta.url))) };
  fs.writeFileSync(path.join(output, 'report.private.json'), `${JSON.stringify(report, null, 2)}\n`,
    { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ status: report.status, restartAttempts: report.restartAttempts,
    configVerified: report.configVerified, output }));
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
