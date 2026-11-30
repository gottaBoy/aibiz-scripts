#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(scriptsDir, '..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hashFile = filename => sha256(fs.readFileSync(filename));
const read = filename => fs.readFileSync(filename, 'utf8');

const sourceFiles = [
  'plm/deploy/compose/docker-compose-dev.yml',
  'plm/deploy/compose/docker-compose-modeling-native.yml',
  'plm/deploy/compose/docker-compose-modeling-native-candidate.yml',
  'plm-web/nginx-local.conf',
  'modelingweb/nginx-native.conf',
  'ibiz-app-hub/packages/runtime/src/app-hub.ts',
  'ibiz-app-hub/packages/runtime/src/service/mqtt/mqtt.service.ts',
  'ibiz-app-hub/packages/runtime/src/service/mqtt/collaborate.service.ts',
  'ibiz-app-hub/packages/runtime/src/service/service/auth/v7-auth.service.ts',
  'modelingservice/src/ibizservicerunner-core/cn/ibizlab/runner/servicerunner/appender/LogbackMqttAppender.java',
  'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-core/src/main/java/cn/ibizlab/runner/servicerunner/appender/LogbackMqttAppender.java',
  'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider/src/main/resources/logback-mqtt.xml',
  'ibiz-service-hub/ibiz-service-runner/ibizservicerunner-provider.jar',
  'scripts/mqtt-native-auth-adapter.mjs',
];

const receiptFiles = [
  '.artifacts/mqtt-native-verify-20261124-r9/report.private.json',
  '.artifacts/mqtt-legacy-verify-20261124-r3/report.private.json',
  '.artifacts/mqtt-native-adapter-runtime-20261124-r1/report.private.json',
];

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 8 * 1024 * 1024,
    ...options,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function dockerInspect(name, { includeEnv = false } = {}) {
  const row = JSON.parse(run('docker', ['inspect', name]))[0];
  const config = row.Config ?? {};
  const host = row.HostConfig ?? {};
  const mounts = (row.Mounts ?? []).map(mount => ({
    source: mount.Source,
    destination: mount.Destination,
    mode: mount.Mode,
    rw: mount.RW,
  })).sort((a, b) => a.destination.localeCompare(b.destination));
  const result = {
    id: row.Id,
    name: row.Name,
    image: row.Image,
    status: row.State?.Status,
    startedAt: row.State?.StartedAt,
    restartCount: row.RestartCount,
    configSha256: sha256(Buffer.from(JSON.stringify({
      env: [...(config.Env ?? [])].sort(),
      cmd: config.Cmd,
      entrypoint: config.Entrypoint,
      host: {
        networkMode: host.NetworkMode,
        binds: [...(host.Binds ?? [])].sort(),
        portBindings: host.PortBindings,
      },
      mounts,
    }))),
    mounts,
  };
  if (includeEnv) {
    result.env = Object.fromEntries((config.Env ?? []).map(item => {
      const index = item.indexOf('=');
      return [item.slice(0, index), item.slice(index + 1)];
    }));
  }
  return result;
}

function sourceInventory() {
  return sourceFiles.map(relative => {
    const filename = path.join(workspace, relative);
    const stat = fs.statSync(filename);
    return { path: relative, bytes: stat.size, sha256: hashFile(filename) };
  });
}

function receiptInventory() {
  return receiptFiles.map(relative => {
    const filename = path.join(workspace, relative);
    if (!fs.existsSync(filename)) return { path: relative, present: false };
    const value = JSON.parse(read(filename));
    return {
      path: relative,
      present: true,
      bytes: fs.statSync(filename).size,
      sha256: hashFile(filename),
      contract: value.contract,
      status: value.status,
    };
  });
}

function sourceObservations() {
  const compose = read(path.join(workspace, sourceFiles[0]));
  const nativeCompose = read(path.join(workspace, sourceFiles[1]));
  const candidateCompose = read(path.join(workspace, sourceFiles[2]));
  const plmNginx = read(path.join(workspace, sourceFiles[3]));
  const nativeNginx = read(path.join(workspace, sourceFiles[4]));
  const appHub = read(path.join(workspace, sourceFiles[5]));
  const mqttService = read(path.join(workspace, sourceFiles[6]));
  const collaborateService = read(path.join(workspace, sourceFiles[7]));
  const refresh = read(path.join(workspace, sourceFiles[8]));
  const decompiledAppender = read(path.join(workspace, sourceFiles[9]));
  const providerAppender = read(path.join(workspace, sourceFiles[10]));
  const logback = read(path.join(workspace, sourceFiles[11]));
  const adapter = read(path.join(workspace, sourceFiles[13]));
  return {
    deployment: {
      devAllowAnonymous: /EMQX_ALLOW_ANONYMOUS=true/.test(compose),
      devTcpBind: compose.match(/EMQX_LISTENERS__TCP__DEFAULT__BIND=([^\s]+)/)?.[1] ?? null,
      devWsBind: compose.match(/EMQX_LISTENERS__WS__DEFAULT__BIND=([^\s]+)/)?.[1] ?? null,
      devAllInOneWaitsFor: compose.match(/command:\s*\["mysql:3306",\s*"nacos:8848",\s*"emqx:8083"\]/)?.[0] ?? null,
      nativeEnableMqtt: [...nativeCompose.matchAll(/ENABLEMQTT:\s*"([^"]+)"/g)].map(match => match[1]),
      candidateEnableMqtt: [...candidateCompose.matchAll(/ENABLEMQTT:\s*"([^"]+)"/g)].map(match => match[1]),
      nativeNginxHasMqttRoute: /portal\/mqtt|mqtt_path|proxy_pass[^;\n]*mqtt/i.test(nativeNginx),
      plmNginxHasExactMqttRoute: /location = \/api\/ibizplm__plmweb\/portal\/mqtt\/mqtt/.test(plmNginx)
        && /proxy_pass http:\/\/emqx:8085\/mqtt/.test(plmNginx),
      plmNginxForwardsUpgrade: /proxy_set_header Upgrade \$http_upgrade/.test(plmNginx)
        && /proxy_set_header Connection "upgrade"/.test(plmNginx),
    },
    browser: {
      gatedByEnableMqtt: /ibiz\.env\.enableMqtt/.test(appHub)
        && /ibiz\.appData\.mqtttopic/.test(appHub)
        && /ibiz\.auth\.isAnonymous/.test(appHub),
      usernameIsMqttTopic: /this\.options\.username = mqttTopic/.test(mqttService),
      passwordIsToken: /this\.options\.password = token/.test(mqttService),
      urlUsesPageOriginAndProxyPath: /location\.protocol.*location\.host.*baseUrl.*appId.*mqttUrl/s.test(mqttService),
      subscribesOwnAndAll: /this\.mqttAllTopic/.test(mqttService)
        && /topics: string\[\] = \[this\.mqttAllTopic, this\.mqttTopic\]/.test(mqttService),
      reconnectPeriodExplicitlyConfigured: /reconnectPeriod\s*:/.test(mqttService),
      reconnectEventObserved: /client\.on\('reconnect'/.test(mqttService),
      tokenRefreshReinitializesMqtt: /initMqtt\(\)/.test(refresh),
      collaborateBypassesEnableMqttGate: /new CollaborateService/.test(collaborateService)
        && !/enableMqtt/.test(collaborateService),
    },
    serverPublisher: {
      decompiledNoCredentials: !/setUserName|setPassword|username|password/i.test(decompiledAppender),
      decompiledCleanSession: /setCleanSession\(true\)/.test(decompiledAppender),
      decompiledPublishes: /mqttClient\.publish\(this\.topic/.test(decompiledAppender),
      providerNoCredentials: !/setUserName|setPassword|username|password/i.test(providerAppender),
      providerCleanSession: /setCleanSession\(true\)/.test(providerAppender),
      providerPublishesDynamicTopic: /mqttClient\.publish\(getDynaTopic\(\)/.test(providerAppender),
      providerAutomaticReconnectConfigured: /setAutomaticReconnect|setConnectionOptions/.test(providerAppender),
      defaultBrokerUrl: logback.match(/defaultValue="([^"]*mqtt[^"]*)"/i)?.[1] ?? null,
      defaultTopic: logback.match(/LOG_MQTT_TOPIC[^]*?defaultValue="([^"]+)"/)?.[1] ?? null,
    },
    authAdapter: {
      validatesJwtShape: /password\.split\('\.'\)\.length !== 3/.test(adapter),
      bindsIdentityToNativeUserinfo: /\/uaa\/oauth\/userinfo/.test(adapter)
        && /self\.data\?\.sub !== claims\.sub/.test(adapter),
      bindsIdentityToAppdataTopic: /data\.mqtttopic !== username/.test(adapter),
      limitsToOwnAndAllSubscriptions: /const topics = new Set\(\[username, allTopic\]\)/.test(adapter),
      deniesPublish: /permission: 'deny', action: 'all', topic: '#'/ .test(adapter),
      expiresWithToken: /expire_at: claims\.exp/.test(adapter),
    },
  };
}

function summarizeAcl(sources) {
  const source = sources?.sources?.find(item => item.type === 'file') ?? sources?.sources?.[0];
  const rules = source?.rules ?? '';
  return {
    type: source?.type ?? null,
    enabled: source?.enable ?? null,
    rulesSha256: sha256(Buffer.from(rules)),
    hasIpBoundPlmPublishAllow: /\{allow,\s*\{ipaddr,/.test(rules) && /publish/.test(rules),
    hasPlmNamespaceDeny: /\{deny,\s*all,\s*all,\s*\["\/s[a-f0-9]{32}\/#"\]\}/.test(rules),
    hasDefaultAllowAll: /\{allow,\s*all\}\./.test(rules),
    noMatch: null,
  };
}

async function apiRead(pathname, token) {
  const response = await fetch(`http://127.0.0.1:18083/api/v5${pathname}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!response.ok) throw new Error(`EMQX GET ${pathname} returned ${response.status}`);
  return bytes.length ? JSON.parse(bytes) : null;
}

async function readEmqx() {
  const container = dockerInspect('emqx', { includeEnv: true });
  const username = container.env.EMQX_DASHBOARD__DEFAULT_USERNAME;
  const password = container.env.EMQX_DASHBOARD__DEFAULT_PASSWORD;
  assert.ok(username && password, 'EMQX dashboard credentials are not present in current inspect');
  const login = await fetch('http://127.0.0.1:18083/api/v5/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(10000),
  });
  if (!login.ok) throw new Error(`EMQX dashboard login returned ${login.status}`);
  const loginBody = await login.json();
  assert.equal(typeof loginBody.token, 'string');
  const token = loginBody.token;
  const [listeners, authentication, authorization, settings, clients] = await Promise.all([
    apiRead('/listeners', token),
    apiRead('/authentication', token),
    apiRead('/authorization/sources', token),
    apiRead('/authorization/settings', token),
    apiRead('/clients?page=1&limit=1000', token),
  ]);
  const listenerDetails = {};
  for (const listener of listeners) listenerDetails[listener.id] = await apiRead(
    `/listeners/${encodeURIComponent(listener.id)}`, token,
  );
  return {
    runtime: {
      id: container.id,
      image: container.image,
      status: container.status,
      startedAt: container.startedAt,
      restartCount: container.restartCount,
      configSha256: container.configSha256,
    },
    listeners: listenerDetails,
    authenticationCount: Array.isArray(authentication) ? authentication.length : null,
    authorization: {
      settings,
      source: summarizeAcl(authorization),
    },
    clients: {
      count: clients?.meta?.count ?? null,
      listeners: [...new Set((clients?.data ?? []).map(client => client.listener))].sort(),
      usernames: [...new Set((clients?.data ?? []).map(client => client.username))].sort(),
    },
  };
}

async function probeHttp(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return { url, status: response.status, server: response.headers.get('server') };
  } catch (error) {
    return { url, error: error.message };
  }
}

async function liveRead() {
  const result = {
    emqx: null,
    containers: {},
    modelingEndpoints: [],
    errors: [],
  };
  for (const name of ['modelingweb', 'compose-modelingweb-candidate-central-1',
    'compose-modelingweb-candidate-modeldesign-1', 'modelingservice']) {
    try { result.containers[name] = dockerInspect(name); } catch (error) {
      result.errors.push(`docker inspect ${name}: ${error.message}`);
    }
  }
  try { result.emqx = await readEmqx(); } catch (error) {
    result.errors.push(`EMQX read-only API: ${error.message}`);
  }
  result.modelingEndpoints = await Promise.all([
    probeHttp('http://127.0.0.1:32003/api/ibizmodeling__modeldesign/portal/mqtt/mqtt'),
    probeHttp('http://127.0.0.1:32008/api/ibizmodeling__modeldesign/portal/mqtt/mqtt'),
    probeHttp('http://127.0.0.1:32009/api/ibizmodeling__modeldesign/portal/mqtt/mqtt'),
  ]);
  return result;
}

export async function auditB04({ live = false } = {}) {
  const observations = sourceObservations();
  const runtimeRead = live ? await liveRead() : { skipped: true };
  const currentBroker = runtimeRead.emqx;
  const blockers = [
    'No self-owned isolated broker/client fixture is available for this run.',
    'Shared EMQX publish is prohibited by task scope, so publish/readback cannot be rerun.',
    'Modeling native candidate deployment sets ENABLEMQTT=false and its native Nginx source has no MQTT proxy route.',
    'Broker authentication, ACL, WebSocket proxy and native Modeling delivery still require an isolated current run.',
  ];
  return {
    contract: 'b04-mqtt-current-source-runtime-audit-v2',
    generatedAt: new Date().toISOString(),
    status: 'SOURCE-BOUND-BLOCKED',
    mutationPolicy: {
      dockerCreateRecreatePullStartRestart: false,
      sharedBrokerWrites: false,
      sharedBusinessPublishes: false,
      sharedAccountsTopicsAcls: false,
    },
    sourceInventory: sourceInventory(),
    observations,
    live: runtimeRead,
    historicalReceipts: receiptInventory(),
    acceptance: {
      protocol: observations.deployment.plmNginxHasExactMqttRoute
        && observations.deployment.plmNginxForwardsUpgrade,
      plmProxyAndNativeAuthSource: Boolean(currentBroker?.listeners?.['ws:aibiz_plm'])
        && currentBroker.authenticationCount === 0
        && observations.authAdapter.bindsIdentityToNativeUserinfo,
      subscriptionAclSource: observations.authAdapter.limitsToOwnAndAllSubscriptions
        && observations.authAdapter.deniesPublish
        && Boolean(currentBroker?.authorization?.source),
      sharedCurrentPublishReadback: false,
      sharedCurrentReconnectReadback: false,
      modelingNativeMqtt: false,
      businessLogDelivery: false,
    },
    blockers,
    missingInputs: [
      'An isolated broker with a private topic/ACL fixture and a private client pair.',
      'A current Modeling runtime token/appdata pair exposing mqtttopic for ibizmodeling.',
      'An authenticated publisher configuration for modelingservice (broker URL, username/token, topic ACL).',
      'A published Modeling WebSocket proxy route or a documented direct endpoint with upgrade headers.',
    ],
  };
}

export function writePrivateAuditReport(output, report) {
  const absolute = path.resolve(output);
  const artifactsRoot = path.resolve(workspace, '.artifacts');
  const relative = path.relative(artifactsRoot, absolute);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`)
    || path.isAbsolute(relative)) {
    throw new Error('B04 audit output must be inside .artifacts');
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true, mode: 0o700 });
  const fd = fs.openSync(absolute,
    fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW,
    0o600);
  try {
    fs.writeFileSync(fd, `${JSON.stringify(report, null, 2)}\n`);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  return absolute;
}

export async function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      output: { type: 'string' },
      live: { type: 'boolean', default: false },
      'no-live': { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (values.live && values['no-live']) throw new Error('Select --live or --no-live');
  const report = await auditB04({ live: values.live });
  const output = values.output
    ? path.resolve(values.output)
    : path.join(workspace, '.artifacts',
      `b04-mqtt-audit-${new Date().toISOString().replaceAll(':', '')}-${randomUUID()}`,
      'report.json');
  writePrivateAuditReport(output, report);
  console.log(JSON.stringify({
    status: report.status,
    output,
    reportSha256: hashFile(output),
    sourceCount: report.sourceInventory.length,
    blockerCount: report.blockers.length,
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

