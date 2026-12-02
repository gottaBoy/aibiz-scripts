#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelBase = 'vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling';
const modeling = 'http://127.0.0.1:32009/api/ibizmodeling__modeldesign';
const central = 'http://127.0.0.1:32008/api/ibizmodeling__central';
const digest = value => createHash('sha256').update(value).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const actorSources = Object.freeze({
  ordinary: ['native-actors-run-20261124-r7', 'ordinary.credentials.private.json'],
  readonly: ['native-actors-run-20261124-r7', 'readonly.credentials.private.json'],
  objectadmin: ['native-product-admin-20261124-r1', 'objectadmin.credentials.private.json'],
  nonmember: ['native-actors-run-20261124-r7', 'nonmember.credentials.private.json'],
  crossorg: ['native-crossorg-20261124-r1', 'crossorg.credentials.private.json'],
});
export const modelingReadDatasets = Object.freeze([
  ['PSSysDBScheme', 'pssysdbschemes', 'FetchCurSys'],
  ['PSSysApp', 'pssysapps', 'FetchCurSys'],
  ['PSSysSFPub', 'pssyssfpubs', 'FetchCurSys2'],
  ['PSSysServiceAPI', 'pssysserviceapis', 'FetchCurSys'],
  ['PSSubSysServiceAPI', 'pssubsysserviceapis', 'FetchCurSys'],
].map(([entity, collection, method]) => Object.freeze({ entity, collection, method })));

function readPrivate(filename) {
  const descriptor = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(descriptor);
    assert.ok(stat.isFile() && stat.uid === process.geteuid() && stat.nlink === 1
      && (stat.mode & 0o077) === 0 && stat.size <= 4 * 1024 * 1024,
    'Expected an owned private regular input');
    return fs.readFileSync(descriptor);
  } finally { fs.closeSync(descriptor); }
}

function writePrivate(filename, value) {
  const descriptor = fs.openSync(filename, fs.constants.O_WRONLY | fs.constants.O_CREAT
    | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(descriptor, Buffer.isBuffer(value) ? value : json(value)); fs.fsyncSync(descriptor); }
  finally { fs.closeSync(descriptor); }
}

export function assertModelingReadonlyRequest(url, method, body) {
  const parsed = new URL(url);
  assert.equal(parsed.username + parsed.password + parsed.hash, '');
  if (url === `${modeling}/v7/login`) {
    assert.equal(method, 'POST');
    assert.deepEqual(Object.keys(body).sort(), ['loginname', 'password']);
    return;
  }
  if (method === 'GET') {
    assert.ok([
      `${modeling}/uaa/getbydcsystem/ibizmodeling`,
      'http://127.0.0.1:30000/appdata/ibizmodeling',
      'http://127.0.0.1:32002/ibizmodeling/appdata',
    ].includes(url) || /^http:\/\/127\.0\.0\.1:32002\/ibizmodeling\/appdata\?psdevslnsys=[A-Za-z0-9_-]{1,128}$/.test(url),
    'Only fixed native organization/appdata reads are allowed');
    assert.equal(body, undefined);
    return;
  }
  assert.equal(method, 'POST', 'The preflight cannot dispatch mutations');
  assert.deepEqual(body, { page: 0, size: 1000 });
  assert.ok([new URL(modeling).origin, new URL(central).origin].includes(parsed.origin),
    'Only fixed local Modeling origins are allowed');
  assert.ok([
    `${central}/psdevcenters/fetchdefault`,
    `${central}/psdevusers/fetchcurdc`,
    `${modeling}/psdevslnsys/fetchcuruser`,
  ].includes(url) || parsed.origin === new URL(modeling).origin && parsed.search === ''
    && modelingReadDatasets.some(spec =>
      new RegExp(`^/api/ibizmodeling__modeldesign/psdevslnsys/[A-Za-z0-9_-]{1,128}/${spec.collection}/${spec.method.toLowerCase()}$`)
        .test(parsed.pathname)), 'Only declared native dataset reads are allowed');
}

export function verifyModelingNativeSelection(choices, selected, credential) {
  assert.ok(Array.isArray(choices));
  const context = selected?.context;
  assert.ok(context && typeof context === 'object' && !Array.isArray(context));
  assert.equal(context.srfsystemid, 'ibizmodeling');
  assert.equal(choices.filter(row => row?.orgid === context.srforgid
    && row.systemid === 'ibizmodeling').length, 1,
  'Selected organization must be returned exactly once by native choices');
  assert.equal(context.srforgid, credential.organizationId);
  assert.equal(context.srfpersonid, credential.personId);
  assert.ok(typeof context.srfuserid === 'string' && context.srfuserid.length > 0);
  if (context.srfloginname) assert.equal(context.srfloginname, credential.username);
  return context;
}

export function modelingReadPrerequisiteVerdict(observation) {
  if (observation.failure) return 'BLOCKED_NATIVE_READ';
  if (!observation.developer?.ownRows) return 'BLOCKED_NO_NATIVE_DEVELOPER_MAPPING';
  if (!observation.roots?.rows) return 'BLOCKED_NO_NATIVE_MODELING_ROOT';
  if (!observation.rootContextVerified) return 'BLOCKED_NATIVE_ROOT_CONTEXT';
  if (!observation.datasets?.some(row => row.rows > 0)) return 'BLOCKED_NO_NONEMPTY_NATIVE_MODEL_DATA';
  return 'OBSERVED_NATIVE_READ_PREREQUISITES';
}

export async function observeNativeModelingActor({
  key, credential, request = fetch, record = () => {}, recordError = () => {},
}) {
  assert.ok(Object.hasOwn(actorSources, key));
  const observation = {
    actor: key, normalLogin: false, nativeOrganizationVerified: false,
    plmRoleIsNotModelingRole: true, nativeRoleAccepted: false,
    permissionMatrixAccepted: false, rootContextVerified: false, datasets: [],
  };
  let token;
  let organization;
  let phase = 'normal-login';
  const call = async (label, url, method = 'GET', body) => {
    assertModelingReadonlyRequest(url, method, body);
    const response = await request(url, {
      method, headers: {
        accept: 'application/json', 'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(organization ? { srforgid: organization, srfsystemid: 'ibizmodeling' } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length <= 4 * 1024 * 1024);
    let data = null;
    try { data = JSON.parse(bytes); } catch { /* Non-JSON is retained as a failed observation. */ }
    if (response.status >= 400) recordError({ actor: key, label, bytes });
    record({ actor: key, label, path: new URL(url).pathname, method, status: response.status,
      bytes: bytes.length, sha256: digest(bytes), json: data !== null,
      errorCode: response.status >= 400 && Number.isSafeInteger(data?.code) ? data.code : null,
      errorMessageSha256: response.status >= 400 && typeof data?.message === 'string'
        ? digest(data.message) : null,
      errorType: response.status >= 400 && /^[A-Za-z][A-Za-z0-9_.$]{0,160}$/.test(data?.type ?? '')
        ? data.type : null });
    assert.equal(response.status, 200, `${label}: HTTP ${response.status}; this actor stops without fallback`);
    assert.ok(data !== null, `${label}: no JSON result`);
    return data;
  };
  const list = async (label, url) => {
    const rows = await call(label, url, 'POST', { page: 0, size: 1000 });
    assert.ok(Array.isArray(rows), `${label}: native dataset must return an array`);
    assert.ok(rows.every(row => row && typeof row === 'object' && !Array.isArray(row)));
    return rows;
  };
  try {
    const login = await call('normal-login', `${modeling}/v7/login`, 'POST',
      { loginname: credential.username, password: credential.password });
    assert.ok(typeof login?.token === 'string' && login.token.length > 0 && login.token.length < 32768);
    token = login.token;
    observation.normalLogin = true;
    phase = 'native-organization-selection';
    const choices = await call('native-organization-choices', `${modeling}/uaa/getbydcsystem/ibizmodeling`);
    const selected = await call('native-selected-appdata', 'http://127.0.0.1:30000/appdata/ibizmodeling');
    const nativeContext = verifyModelingNativeSelection(choices, selected, credential);
    organization = nativeContext.srforgid;
    observation.nativeOrganizationVerified = true;
    observation.identity = { organizationSha256: digest(organization),
      personSha256: digest(nativeContext.srfpersonid), userSha256: digest(nativeContext.srfuserid) };
    phase = 'native-modeling-appdata';
    const appdata = await call('native-modeling-appdata', 'http://127.0.0.1:32002/ibizmodeling/appdata');
    for (const field of ['srforgid', 'srfsystemid', 'srfpersonid', 'srfuserid']) {
      assert.equal(appdata.context?.[field], nativeContext[field], 'Modeling appdata changed native identity');
    }
    phase = 'native-center-directory';
    const centers = await list('native-center-fetchdefault', `${central}/psdevcenters/fetchdefault`);
    observation.centers = { rows: centers.length,
      nativeIdsSha256: digest(json(centers.map(row => row.psdevcenterid).sort())) };
    phase = 'native-developer-directory';
    const developers = await list('native-developer-fetchcurdc', `${central}/psdevusers/fetchcurdc`);
    const own = developers.filter(row => row.loginname === credential.username);
    assert.ok(own.length <= 1, 'Native developer mapping is ambiguous');
    if (own.length === 1) assert.ok(typeof own[0].psdevuserid === 'string'
      && own[0].psdevuserid.length > 0 && typeof own[0].psdevcenterid === 'string'
      && own[0].psdevcenterid.length > 0, 'Native developer mapping needs actual keys');
    observation.developer = { rows: developers.length, ownRows: own.length,
      centerPresent: own.length === 1 && typeof own[0].psdevcenterid === 'string'
        && own[0].psdevcenterid.length > 0,
      adminMode: own.length === 1 ? own[0].adminmode ?? null : null,
      roleInferredFromPlm: false };
    phase = 'native-accessible-roots';
    const roots = await list('native-root-fetchcuruser', `${modeling}/psdevslnsys/fetchcuruser`);
    observation.roots = { rows: roots.length, source: 'same-session-native-fetchcuruser',
      rowSetSha256: digest(json(roots)), valuesExported: false };
    const root = roots.toSorted((left, right) =>
      String(left.psdevslnsysid).localeCompare(String(right.psdevslnsysid)))[0];
    if (root) {
      assert.match(root.psdevslnsysid ?? '', /^[A-Za-z0-9_-]{1,128}$/);
      assert.ok(own.length === 1 && typeof root.psdevcenterid === 'string'
        && root.psdevcenterid === own[0].psdevcenterid,
      'Root must belong to the actual native developer center');
      phase = 'native-root-appdata';
      const scoped = await call('native-root-appdata',
        `http://127.0.0.1:32002/ibizmodeling/appdata?psdevslnsys=${root.psdevslnsysid}`);
      for (const field of ['srforgid', 'srfsystemid', 'srfpersonid', 'srfuserid']) {
        assert.equal(scoped.context?.[field], nativeContext[field],
          'Scoped Modeling appdata changed native identity');
      }
      assert.equal(scoped.srfmodelcontext?.psdevslnsys, root.psdevslnsysid);
      assert.ok(typeof scoped.srfmodelcontext?.pssystemid === 'string'
        && scoped.srfmodelcontext.pssystemid.length > 0);
      observation.rootContextVerified = true;
      observation.root = { rootSha256: digest(root.psdevslnsysid),
        systemSha256: digest(scoped.srfmodelcontext.pssystemid) };
      for (const spec of modelingReadDatasets) {
        phase = `native-dataset-${spec.entity}`;
        const rows = await list(`native-${spec.entity}`,
          `${modeling}/psdevslnsys/${root.psdevslnsysid}/${spec.collection}/${spec.method.toLowerCase()}`);
        assert.ok(rows.every(row => typeof row[`${spec.entity.toLowerCase()}id`] === 'string'
          && row[`${spec.entity.toLowerCase()}id`].length > 0
          && row.pssystemid === scoped.srfmodelcontext.pssystemid),
        'Nonempty models must carry a native key and the scoped logical system');
        observation.datasets.push({ entity: spec.entity, rows: rows.length,
          rowSetSha256: digest(json(rows)), valuesExported: false });
      }
    }
  } catch (error) {
    observation.failedPhase = phase;
    observation.failure = { type: error.name,
      reason: error.message.includes('HTTP') ? error.message.slice(0, 160) : 'Native context or data contract mismatch' };
  } finally {
    token = undefined;
  }
  observation.status = modelingReadPrerequisiteVerdict(observation);
  return observation;
}

function loadActors() {
  const actors = {};
  const bindings = [];
  for (const [key, [directory, filename]] of Object.entries(actorSources)) {
    const reportPath = `.artifacts/${directory}/report.private.json`;
    const sourcePath = `.artifacts/${directory}/${filename}`;
    const reportBytes = readPrivate(path.join(workspace, reportPath));
    const report = JSON.parse(reportBytes);
    assert.equal(report.retainedForMatrix, true);
    const bytes = readPrivate(path.join(workspace, sourcePath));
    assert.equal(digest(bytes), (report.privateCredentialFiles?.[key] ?? report.credentialFile).sha256);
    const credential = JSON.parse(bytes);
    assert.equal(credential.actorKey, key);
    assert.ok(['username', 'password', 'personId', 'organizationId']
      .every(field => typeof credential[field] === 'string' && credential[field].length > 0));
    actors[key] = credential;
    bindings.push({ actor: key, path: sourcePath, sha256: digest(bytes),
      provisioningReport: reportPath, provisioningReportSha256: digest(reportBytes),
      nativeModelingRoleNotInferredFromPlm: true });
  }
  return { actors, bindings };
}

function readSourceBindings() {
  const specs = [['Central', 'PSDevCenter', 'psdevcenters', 'FetchDefault'],
    ['Central', 'PSDevUser', 'psdevusers', 'FetchCurDC'],
    ['ModelDesign', 'PSDevSlnSys', 'psdevslnsys', 'FetchCurUser'],
    ...modelingReadDatasets.map(spec => ['ModelDesign', spec.entity, spec.collection, spec.method])];
  const paths = [
    'scripts/probe-native-modeling-readonly-preflight.mjs',
    'modelingweb/nginx-local.conf',
    'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/spring/controller/GatewayRestController.java',
    'ibiz-service-hub/libs/ibiz-cloud-core/src/main/java/net/ibizsys/central/cloud/core/security/SystemAccessManagerBase.java',
    'ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
    'modelingservice/src/ibiz-modeling-core/net/ibizsys/modeling/core/security/SystemAccessManagerBase.java',
  ];
  for (const [app, entity, collection, method] of specs) {
    const sourcePath = `${modelBase}/PSSYSAPPS/${app}/PSAPPDATAENTITIES/${entity}.json`;
    const source = JSON.parse(fs.readFileSync(path.join(workspace, sourcePath)));
    assert.equal(source.dEAPICodeName2, collection);
    assert.equal(source.getAllPSAppDEMethods.filter(row =>
      row.codeName === method && row.methodType === 'FETCH').length, 1);
    paths.push(sourcePath);
  }
  return paths.map(sourcePath => ({ path: sourcePath,
    sha256: digest(fs.readFileSync(path.join(workspace, sourcePath))) }));
}

function runtime() {
  const names = ['modelingservice', 'compose-modelingweb-candidate-central-1',
    'compose-modelingweb-candidate-modeldesign-1', 'ibiz-ebsx-allinone', 'ibizlab-uaa-api'];
  const result = spawnSync('docker', ['inspect', ...names],
    { encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
  assert.equal(result.status, 0, 'Read-only aibiz runtime inspection failed');
  return JSON.parse(result.stdout).map(row => {
    assert.equal(row.State.Status, 'running');
    assert.equal(row.Config.Labels?.['com.docker.compose.project.working_dir'],
      path.join(workspace, 'plm/deploy/compose'));
    return { name: row.Name, id: row.Id, imageId: row.Image, startedAt: row.State.StartedAt,
      restartCount: row.RestartCount, configurationSha256: digest(json(row.Config)),
      mountsSha256: digest(json([...row.Mounts].sort((a, b) => a.Destination.localeCompare(b.Destination)))) };
  });
}

export async function runNativeModelingReadonlyPreflight({ output }) {
  output = path.resolve(output);
  assert.equal(path.dirname(output), path.join(workspace, '.artifacts'));
  assert.equal(fs.realpathSync(path.dirname(output)), path.dirname(output));
  assert.match(path.basename(output), /^native-modeling-readonly-preflight-[A-Za-z0-9-]+$/);
  assert.ok(!fs.existsSync(output), 'Output must be new');
  const loaded = loadActors();
  const sourceBindings = readSourceBindings();
  const runtimeBefore = runtime();
  fs.mkdirSync(output, { mode: 0o700 });
  const report = { contract: 'native-modeling-readonly-preflight-v1', status: 'RUNNING',
    startedAt: new Date().toISOString(), sourceBindings, credentialBindings: loaded.bindings,
    runtimeBefore, requests: [], actors: [], nativeRoleMatrixAccepted: false,
    browserAccepted: false, parentClosure: false,
    boundaries: { dockerLifecycleOperations: 0, imagePulls: 0, sharedRestarts: 0,
      businessMutationRequests: 0, sqlOperations: 0, roleAssignments: 0,
      suppliedIdentityHeaders: false, successfulRawResponsesRetained: false,
      errorResponsesRetainedPrivately: true,
      tokenPersisted: false, readSideEffectsNotClaimedAbsent: true } };
  try {
    for (const [key, credential] of Object.entries(loaded.actors)) {
      report.actors.push(await observeNativeModelingActor({
        key, credential, record: request => report.requests.push(request),
        recordError: ({ actor, label, bytes }) =>
          writePrivate(path.join(output, `error-${actor}-${label}.private.json`), bytes),
      }));
    }
    report.status = report.actors.some(actor => actor.status === 'OBSERVED_NATIVE_READ_PREREQUISITES')
      ? 'READ_PREREQUISITES_OBSERVED_ROLE_ACCEPTANCE_OPEN' : 'BLOCKED_NATIVE_MODELING_PREREQUISITES';
  } finally {
    const modelingRuntime = runtimeBefore.find(row => row.name === '/modelingservice');
    const logs = spawnSync('docker', ['logs', '--since', report.startedAt, '--tail', '300', modelingRuntime.id],
      { encoding: null, timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
    for (const stream of ['stdout', 'stderr']) writePrivate(
      path.join(output, `modelingservice-${stream}.private.log`), logs[stream] ?? Buffer.alloc(0));
    const logText = Buffer.concat([logs.stdout ?? Buffer.alloc(0), logs.stderr ?? Buffer.alloc(0)]).toString();
    report.boundedLogObservation = { status: logs.status, since: report.startedAt, tail: 300,
      rawLogsPrivate: true, stdoutSha256: digest(logs.stdout ?? Buffer.alloc(0)),
      stderrSha256: digest(logs.stderr ?? Buffer.alloc(0)),
      bootstrapBindingMessageCount: logText.split('无法获取当前用户绑定开发用户').length - 1,
      nativeFrames: [...new Set([...logText.matchAll(
        /\bat (net\.ibizsys\.(?:modeling|central\.cloud)\.[A-Za-z0-9_.$]+\([^)\r\n]{1,180}\))/g)]
        .map(match => match[1]))] };
    try {
      report.runtimeAfter = runtime();
      report.runtimeUnchanged = json(report.runtimeAfter) === json(runtimeBefore);
      report.sourceStable = sourceBindings.every(binding =>
        digest(fs.readFileSync(path.join(workspace, binding.path))) === binding.sha256);
      report.credentialInputsStable = loaded.bindings.every(binding =>
        digest(readPrivate(path.join(workspace, binding.path))) === binding.sha256
        && digest(readPrivate(path.join(workspace, binding.provisioningReport))) === binding.provisioningReportSha256);
    } catch (error) {
      report.inputVerificationFailure = { type: error.name, reason: 'Final source/runtime/input observation failed' };
    }
    if (!report.runtimeUnchanged || !report.sourceStable || !report.credentialInputsStable) {
      report.status = 'FAILED_INPUT_OR_RUNTIME_DRIFT';
    }
    report.finishedAt = new Date().toISOString();
    writePrivate(path.join(output, 'report.private.json'), report);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } }, strict: true });
    assert.ok(values.output, 'Pass a new private output directory');
    const report = await runNativeModelingReadonlyPreflight({ output: values.output });
    console.log(JSON.stringify({ status: report.status, actors: report.actors.map(actor => ({
      actor: actor.actor, status: actor.status, failedPhase: actor.failedPhase,
      centers: actor.centers?.rows, developers: actor.developer?.ownRows, roots: actor.roots?.rows,
    })), requests: report.requests.length, runtimeUnchanged: report.runtimeUnchanged,
    sourceStable: report.sourceStable, parentClosure: false }));
  } catch (error) {
    console.error(`Native Modeling readonly preflight stopped: ${error.name}`);
    process.exitCode = 1;
  }
}
