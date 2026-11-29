import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createFixture } from '../prepare-run-owned-native-nonadmin-fixture.mjs';
import {
  A01_SOURCE_PATHS, a01InvalidRootRequest, createA01RootPlan, requestOwnedA01, runOwnedA01Checks,
  validateA01Request, verifyA01BackendToken, verifyA01Denial, verifyA01NativeSources, verifyA01PhysicalBaseline,
} from '../owned-a01-root-http.mjs';

const { manifest, credentials } = createFixture({ runId: 'abcdef012345', scenario: 'two-center',
  modelVersion: 816, uaaSchemaMode: 'legacy-views', passwordStorageMode: 'sm3', secret: () => 'a'.repeat(36) });
const clock = 1_800_000_000_000;
const jwt = (time = clock, serial = 1, claims = {}) => `e30.${Buffer.from(JSON.stringify({
  iat: Math.floor(time / 1000), exp: Math.floor(time / 1000) + 20, serial,
  ...claims,
})).toString('base64url')}.c2ln`;
const root = manifest.roots[0];
const applicationContext = { system: 'ibizmodeling', organization: `${root.centerId}_org` };
const plan = createA01RootPlan(manifest);
const whitespace = plan.invalidRootCases.find(row => row.rootKind === 'whitespace' && row.accessAction === 'READ');
const spec = { ...a01InvalidRootRequest(manifest, whitespace), token: jwt(), applicationContext };
const response = (status, data, error = null) => ({ status, data, error, dispatched: true });
const encoded = value => value === null ? null : Buffer.from(String(value)).toString('hex').toUpperCase();
const physical = {
  encoding: 'every-physical-column-null-or-hex-cast-binary-v1', inventory: [],
  tables: manifest.roots.flatMap(root => [
    { database: root.database, table: 't_srfpsmodule', rows: [{
      psmoduleid: encoded(root.sentinelId), pssystemid: encoded(root.logicalSystemId),
      psmodulename: encoded(root.sentinelName), modtag: encoded(root.sentinelTag), untouched: encoded('before'),
    }] },
    { database: root.database, table: 't_srfpssystem', rows: [{
      PSSYSTEMID: encoded(root.logicalSystemId), PSSYSTEMNAME: encoded(root.sentinelSystemName),
      PSDEVSLNSYSID: encoded(root.rootId), PSDEVCENTERID: encoded(root.centerId),
      PSSYSMODELINSTID: encoded(root.modelInstanceId), PSDEVSLNID: encoded(root.schemeId), MODELVER: encoded(824),
    }] },
  ]),
};

test('actual source transport is String pkey to native AppContext and keeps the model authorization check', () => {
  const sources = Object.fromEntries(Object.entries(A01_SOURCE_PATHS).map(([key, path]) =>
    [key, readFileSync(new URL(`../../ibiz-service-hub/${path}`, import.meta.url), 'utf8')]));
  assert.equal(verifyA01NativeSources(sources), true);
  for (const [field, before, after] of [
    ['handler', '@PathVariable(name = "pkey") String pkey', '@RequestBody Object root'],
    ['binding', 'iAppContext.set(iDEServiceAPIRSRuntime.getMajorDEServiceAPIRuntime().getName(), strParentKey)', 'iAppContext.set("PSDEVSLNSYS", "fallback")'],
    ['rootAccess', 'root instanceof String', 'root != null'],
  ]) assert.throws(() => verifyA01NativeSources({ ...sources, [field]: sources[field].replaceAll(before, after) }));
});

test('the runner consumes all original 84 logical cases and blocks 48 nonrepresentable cases without fake HTTP', () => {
  assert.deepEqual(plan.counts, { planned: 84, representable: 36, blocked: 48 });
  assert.equal(plan.invalidRootCases.length, 84);
  assert.equal(plan.invalidRootCases.filter(row => a01InvalidRootRequest(manifest, row)).length, 36);
  for (const row of plan.invalidRootCases.filter(row => !a01InvalidRootRequest(manifest, row))) {
    assert.ok(['absent', 'null', 'empty', 'number-zero'].includes(row.rootKind));
    assert.equal(row.executionStatus, 'blocked-native-transport');
    assert.equal(row.httpBindingVerified, false);
  }
  assert.equal(plan.fullA01Acceptance, false);
  const sameCenter = createFixture({ runId: manifest.runId, scenario: 'same-center',
    modelVersion: 816, uaaSchemaMode: 'legacy-views', passwordStorageMode: 'sm3', secret: () => 'b'.repeat(36) }).manifest;
  assert.deepEqual(createA01RootPlan(sameCenter).counts, plan.counts);
  for (const mutate of [
    row => { row.appContext.PSDEVSLNSYS = 'null'; },
    row => { row.principal.personId = manifest.users[1].personId; },
    row => { row.accessAction = 'DELETE'; },
  ]) {
    const row = structuredClone(whitespace); mutate(row);
    assert.throws(() => a01InvalidRootRequest(manifest, row));
  }
});

test('malformed URL roots are encoded exactly once and only exact owned native READ/UPDATE specs may fetch', () => {
  assert.ok(spec.path.includes(`${root.rootId}%20/psmodules/fetchcursys`));
  assert.equal(spec.method, 'POST');
  assert.equal(validateA01Request(manifest, spec), true);
  for (const mutate of [
    s => { s.path = s.path.replace('%20', ''); },
    s => { s.path = s.path.replace('%20', '%2520'); },
    s => { s.path += '?trymode=true'; },
    s => { s.path = s.path.replace(root.rootId, '../shared'); },
    s => { s.method = 'DELETE'; }, s => { s.peer = 'uaa'; },
    s => { s.data.PSDEVSLNSYS = null; },
    s => { s.headers = { PSDEVSLNSYS: null }; },
    s => { s.applicationContext.root = null; },
    s => { s.applicationContext.organization = 'foreign'; },
    s => { s.token = 'forged'; },
  ]) {
    const changed = structuredClone(spec); mutate(changed);
    assert.throws(() => validateA01Request(manifest, changed));
  }
});

test('parentless absent transport is exact and opt-in without converting the other typed cases', () => {
  const options = { includeParentlessAbsent: true };
  const selected = createA01RootPlan(manifest, options);
  assert.deepEqual(selected.counts, { planned: 84, representable: 48, blocked: 36 });
  assert.equal(selected.invalidRootCases.filter(row => row.httpTransport === 'native-parentless-major-route').length, 12);
  for (const row of selected.invalidRootCases) {
    if (row.rootKind !== 'absent') continue;
    const value = a01InvalidRootRequest(manifest, row, options);
    assert.match(value.path, /^\/api\/ibizmodeling__modeldesign\/psmodules\/(?:fetchcursys|nf_abcdef012345_module)$/);
    const authenticated = { ...value, token: jwt(), applicationContext };
    assert.equal(validateA01Request(manifest, authenticated, options), true);
    assert.throws(() => validateA01Request(manifest, authenticated), /Unreviewed/);
    assert.ok(!Object.hasOwn(value.data, 'PSDEVSLNSYS'));
    assert.ok(!Object.hasOwn(value.data, 'psdevslnsys'));
    assert.throws(() => validateA01Request(manifest, { ...authenticated,
      data: { ...value.data, psdevslnsys: null } }, options));
  }
  assert.ok(selected.invalidRootCases.filter(row => ['null', 'empty', 'number-zero'].includes(row.rootKind))
    .every(row => a01InvalidRootRequest(manifest, row, options) === null));
  assert.throws(() => createA01RootPlan(manifest, { includeParentlessAbsent: 'true' }));
});

test('transport sends actual malformed paths without arbitrary root headers and refuses redirect/invalid JSON', async () => {
  const context = { manifest, guard: () => ({ origins: { backend: 'http://10.91.0.9:30086' } }) };
  let calls = 0;
  const result = await requestOwnedA01(context, spec, {
    now: () => clock, fetchImplementation: async (url, options) => {
      calls++;
      assert.ok(url.includes(`${root.rootId}%20/psmodules/fetchcursys`));
      assert.deepEqual(Object.keys(options.headers).sort(),
        ['accept', 'authorization', 'content-type', 'srforgid', 'srfsystemid']);
      assert.equal(options.redirect, 'manual');
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), spec.data);
      return Response.json({ message: 'Denied' }, { status: 403 });
    },
  });
  assert.equal(calls, 1); assert.equal(result.status, 403); assert.equal(result.dispatched, true);
  for (const reply of [
    new Response(null, { status: 302, headers: { location: 'http://other' } }),
    new Response('html', { headers: { 'content-type': 'text/html' } }),
    new Response('{bad', { headers: { 'content-type': 'application/json' } }),
    new Response('x'.repeat(2 * 1024 * 1024 + 1), { headers: { 'content-type': 'application/json' } }),
  ]) {
    const failed = await requestOwnedA01(context, spec, { now: () => clock, fetchImplementation: async () => reply });
    assert.notEqual(failed.error, null);
  }
  await assert.rejects(requestOwnedA01(context, { ...spec, path: '/admin' }, {
    now: () => clock, fetchImplementation: () => assert.fail('bad route must not fetch'),
  }));
  let issued = 0;
  await assert.rejects(requestOwnedA01({
    ...context, guard: () => { throw new Error('changed peer'); },
  }, spec, { now: () => clock, fetchImplementation: () => { issued++; } }));
  await assert.rejects(requestOwnedA01(context, spec, {
    now: () => clock + 16_000, fetchImplementation: () => { issued++; },
  }));
  assert.equal(issued, 0, 'Peer drift/aged token must stop dispatch, never produce client-side denial evidence');
});

test('denial evidence requires actual HTTP and unchanged full-column data; 404/500/401 never prove invalid-root denial', () => {
  assert.equal(verifyA01PhysicalBaseline(manifest, physical), true);
  for (const status of [400, 403, 422]) {
    const outcome = verifyA01Denial(manifest, response(status, { message: 'Denied' }), physical, physical, { invalidRoot: true });
    assert.equal(outcome, status === 403 ? 'authorization-denied' : 'input-rejected');
  }
  for (const status of [null, 200, 204, 301, 401, 404, 429, 500]) {
    assert.throws(() => verifyA01Denial(manifest, response(status, null), physical, physical, { invalidRoot: true }));
  }
  for (const failed of [
    { ...response(403, null), dispatched: false },
    response(403, { name: manifest.roots[1].sentinelName }),
    response(403, { token: 'not-permitted' }), response(403, null, 'timeout'),
    response(403, { details: { user: { id: manifest.users[0].personId } } }),
  ]) assert.throws(() => verifyA01Denial(manifest, failed, physical, physical, { invalidRoot: true }));
  const changed = structuredClone(physical);
  changed.tables[0].rows[0].untouched = encoded('write');
  assert.throws(() => verifyA01Denial(manifest, response(403, null), physical, changed));
  assert.throws(() => verifyA01Denial(manifest, response(400, null), physical, physical));
  assert.throws(() => verifyA01Denial(manifest, response(403, null), physical, physical, { anonymous: true }));
});

function fixture({ deniedStatus = 403, crossStatus = 403, anonymousStatus = 401, empty = false,
  mutate = false, advanceClock = false, drift = false, snapshotMs = 0,
  authenticateMs = 0, requestMs = 0, backendSubject } = {}) {
  let time = clock;
  let serial = 0;
  let mutationRequested = false;
  let guarded = 0;
  const tokens = new Map();
  const verified = new Map();
  const requests = [];
  const events = [];
  const records = [];
  const context = { manifest, credentials, guard() {
    guarded++;
    if (drift && mutationRequested) throw new Error('source or peer changed');
    return { origins: { backend: 'http://10.91.0.9:30086' } };
  } };
  const identity = user => ({ id: user.personId, dc: user.centerId, organization_id: `${user.centerId}_org`,
    adminmode: 0, grants: [{ system_id: 'ibizmodeling', deploy_system_id: `${user.centerId}_deploy`,
      roles: [{ authority: 'ROLE_NATIVE_FIXTURE', role_id: `${user.centerId}_ordinary_role` }] }] });
  const authenticate = async (_context, spec) => {
    requests.push(spec);
    events.push({ kind: 'authentication', path: spec.path, atMs: time });
    time += authenticateMs;
    if (spec.path.endsWith('/login')) {
      const user = manifest.users.find(user => user.loginname === spec.data.loginname);
      assert.deepEqual(spec.data, { loginname: user.loginname,
        password: credentials.users[user.loginname],
        ...(spec.peer === 'uaa' ? { dc: user.centerId } : { domain: user.centerId }) },
      'Initial, renewal and parentless logins must all retain the actual actor center');
      const token = jwt(time, ++serial, { sub: spec.peer === 'backend'
        ? backendSubject ?? `${user.loginname}|${user.centerId}` : user.loginname });
      tokens.set(token, user);
      verified.set(token, { self: false, appdata: false });
      return response(200, { token, user: identity(user) });
    }
    const user = tokens.get(spec.token); assert.ok(user);
    if (spec.path === '/auths/user-info/self') return response(200, identity(user));
    if (spec.path === '/uaa/oauth/userinfo') {
      verified.get(spec.token).self = true;
      return response(200, { sub: `${user.loginname}|${user.centerId}` });
    }
    assert.equal(spec.path, '/appdata');
    assert.equal(verified.get(spec.token).self, true);
    verified.get(spec.token).appdata = true;
    return response(200, { context: { srfsystemid: 'ibizmodeling', srforgid: `${user.centerId}_org`,
      srfuserid: user.personId, srfpersonid: user.personId, srfdcid: user.centerId } });
  };
  const send = async (_context, spec) => {
    validateA01Request(manifest, spec, { includeParentlessAbsent: _context.includeParentlessAbsent ?? false });
    requests.push(spec);
    events.push({ kind: 'model', path: spec.path, atMs: time,
      ...(spec.token ? { remainingMs: JSON.parse(Buffer.from(spec.token.split('.')[1], 'base64url')
        .toString('utf8')).exp * 1000 - time } : {}) });
    time += requestMs;
    if (!spec.token) return response(anonymousStatus, null);
    const user = tokens.get(spec.token); assert.ok(user);
    assert.deepEqual(verified.get(spec.token), { self: true, appdata: true },
      'Every dispatched backend token must have its own verified self and appdata');
    verifyA01BackendToken(spec.token, time);
    assert.deepEqual(spec.applicationContext,
      { system: 'ibizmodeling', organization: `${user.centerId}_org` });
    const parent = spec.path.includes('/psdevslnsys/')
      ? decodeURIComponent(spec.path.split('/psdevslnsys/')[1].split('/')[0]) : undefined;
    const root = manifest.roots.find(root => root.rootId === parent);
    if (advanceClock) time += 16_000;
    if (!root) {
      mutationRequested = true;
      return response(deniedStatus, null);
    }
    if (root.rootId !== user.rootId || user.role === 'no-access') return response(crossStatus, null);
    return response(200, empty ? null : { psmoduleid: root.sentinelId, pssystemid: root.logicalSystemId,
      psmodulename: root.sentinelName, pssystemname: root.sentinelSystemName });
  };
  const snapshot = async () => {
    const startedAtMs = time;
    time += snapshotMs;
    events.push({ kind: 'snapshot', startedAtMs, atMs: time });
    const value = structuredClone(physical);
    if (mutate && mutationRequested) value.tables[0].rows[0].untouched = encoded('write');
    return value;
  };
  const record = async (name, value) => {
    records.push({ name, value });
    return { path: name };
  };
  return { context, snapshot, send, authenticate, record, now: () => time, requests, events, records,
    advance: ms => { time += ms; }, guarded: () => guarded };
}

function preflightFixture(delay, options = {}) {
  const state = fixture(options);
  const send = state.send;
  const preflight = [];
  const fetched = [];
  let attempts = 0;
  state.send = async (context, request, options) => requestOwnedA01({
    ...context, guard: () => {
      if (request.token && delay(request, ++attempts)) state.advance(15_200);
      return context.guard();
    },
  }, request, {
    ...options, now: state.now,
    onPreflight: value => { preflight.push(value); options.onPreflight(value); },
    fetchImplementation: async () => {
      fetched.push(request);
      const result = await send(context, request);
      return Response.json(result.data, { status: result.status });
    },
  });
  return { ...state, preflight, fetched };
}

test('a native source guard crossing the five-second margin cannot fetch or masquerade as an HTTP denial', async () => {
  let time = clock + 14_600;
  let fetched = 0;
  const stages = [];
  verifyA01BackendToken(spec.token, time);
  await assert.rejects(requestOwnedA01({
    manifest, guard() { time += 600; return { origins: { backend: 'http://10.91.0.9:30086' } }; },
  }, spec, {
    now: () => time, onPreflight: stage => stages.push(stage),
    fetchImplementation: async () => { fetched++; assert.fail('Preflight must stop before fetch'); },
  }), error => error.name === 'A01PreDispatchTokenError' && error.remainingMs === 4800);
  assert.equal(fetched, 0);
  assert.deepEqual(stages.at(-1), {
    stage: 'model-pre-dispatch-token-readiness', requestAttempted: false, tokenRemainingMs: 4800,
  });
  assert.ok(!JSON.stringify(stages).includes(spec.token));
});

test('one pre-dispatch normal login recovers the whitespace UPDATE guard race with contiguous complete boundaries', async () => {
  let delayed = false;
  const target = request => request.method === 'PUT' && request.path.includes('%20/');
  const state = preflightFixture(request => {
    if (!target(request) || delayed) return false;
    delayed = true; return true;
  });
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true, includeParentlessAbsent: true });
  assert.equal(report.status, 'passed-bounded-native-string-and-absent-roots-partial-a01');
  assert.equal(report.tokenPreflight.length, 1);
  assert.equal(report.tokenPreflight[0].tokenRemainingMs, 4800);
  assert.equal(report.tokenPreflight[0].requestAttempted, false);
  assert.equal(report.tokenPreflight[0].retryScheduled, true);
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'passed-http').length, 48);
  assert.equal(report.controls.length, 16);
  assert.equal(state.fetched.filter(target).length, 6, 'No malformed UPDATE is dispatched twice');
  assert.equal(state.requests.filter(row => row.path === '/auths/login').length, 6);
  assert.equal(state.requests.filter(row => row.path === '/v7/login').length, 19);
  assert.equal(report.authentication.filter(row => row.id.includes('-renewal-')).length, 3);
  assert.equal(state.records.length, state.fetched.length + report.authentication.length);
  assert.equal(report.snapshotSequence.length, state.records.length + 2);
  let previous;
  for (const [index, { value }] of state.records.entries()) {
    const { before, after } = value.snapshotBoundary;
    if (index > 0) assert.deepEqual(before, previous);
    previous = after;
  }
  assert.equal(report.physicalModelsUnchanged, true);
  assert.equal(report.fullA01Acceptance, false);
  assert.ok(!JSON.stringify(report).includes('e30.'));
});

test('a second pre-dispatch stale token stops after one renewal with no invented HTTP or final persistence claim', async () => {
  const state = preflightFixture(request => request.method === 'PUT' && request.path.includes('%20/'));
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true, includeParentlessAbsent: true });
  assert.equal(report.status, 'failed-owned-a01-http');
  assert.equal(report.failedStage.stage, 'model-pre-dispatch-token-readiness');
  assert.equal(report.failedStage.requestAttempted, false);
  assert.equal(report.failedStage.tokenRemainingMs, 4600, 'Native iat/exp retain whole-second rounding');
  assert.deepEqual(report.tokenPreflight.map(row => row.retryScheduled), [true, false]);
  assert.equal(state.fetched.filter(row => row.method === 'PUT' && row.path.includes('%20/')).length, 0);
  assert.equal(report.authentication.filter(row => row.id.includes('-renewal-')).length, 3);
  assert.equal(report.physicalModelsUnchanged, false);
  assert.equal(report.boundedRepresentableRootAcceptance, false);
  const stopped = report.invalidRootCases.find(row => row.id === report.failedStage.operationId);
  assert.equal(stopped.executionStatus, 'blocked-before-http');
  assert.equal(stopped.evidence, undefined);
});

test('pre-dispatch renewal keeps parentless probes on fresh unused verified native sessions', async () => {
  let delayed = false;
  const state = preflightFixture(request => {
    if (delayed || !request.path.startsWith('/api/ibizmodeling__modeldesign/psmodules/')) return false;
    delayed = true; return true;
  });
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true, includeParentlessAbsent: true });
  assert.equal(report.boundedParentlessAbsentAcceptance, true);
  assert.equal(report.tokenPreflight.length, 1);
  const probes = state.fetched.filter(row => row.path.startsWith('/api/ibizmodeling__modeldesign/psmodules/'));
  assert.equal(probes.length, 12);
  assert.equal(new Set(probes.map(row => row.token)).size, 12);
  for (const request of probes) {
    const index = state.requests.indexOf(request);
    assert.deepEqual(state.requests.slice(index - 3, index).map(row => row.path),
      ['/v7/login', '/uaa/oauth/userinfo', '/appdata']);
  }
});

test('the native preflight distinguishes input and source drift from token aging and never retries actual HTTP 401', async () => {
  const native = preflightFixture(() => false);
  const send = native.send;
  native.send = (context, request, options) => send(context,
    request.token ? { ...request, path: '/unreviewed' } : request, options);
  const invalid = await runOwnedA01Checks({ ...native, allowDeniedUpdates: true });
  assert.equal(invalid.failedStage.stage, 'model-route-validation');
  assert.equal(invalid.failedStage.requestAttempted, false);
  assert.equal(invalid.tokenPreflight.length, 0);
  const changed = preflightFixture(() => false);
  const guarded = changed.context.guard;
  changed.context.guard = () => {
    if (changed.fetched.length >= 2) throw new Error('Changed source');
    return guarded();
  };
  const drift = await runOwnedA01Checks({ ...changed, allowDeniedUpdates: true });
  assert.equal(drift.status, 'failed-owned-a01-http');
  assert.equal(drift.tokenPreflight.length, 0);
  const unauthorized = fixture({ deniedStatus: 401 });
  const denied = await runOwnedA01Checks({ ...unauthorized, allowDeniedUpdates: true });
  assert.equal(denied.failedStage.httpStatus, 401);
  assert.equal(denied.tokenPreflight.length, 0);
});

test('an actual native-transport 401 after preflight renewal is recorded once and still fails authorization acceptance', async () => {
  let delayed = false;
  const target = request => request.method === 'POST' && request.path.includes('%20/');
  const state = preflightFixture(request => {
    if (!target(request) || delayed) return false;
    delayed = true; return true;
  }, { deniedStatus: 401 });
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true });
  assert.equal(report.status, 'failed-owned-a01-http');
  assert.equal(report.failedStage.stage, 'model-response-verification');
  assert.equal(report.failedStage.httpStatus, 401);
  assert.equal(report.tokenPreflight.length, 1);
  assert.equal(state.fetched.filter(target).length, 1);
  assert.equal(report.authentication.filter(row => row.id.includes('-renewal-')).length, 3);
  assert.equal(report.physicalModelsUnchanged, false);
  assert.equal(state.records.at(-1).value.response.status, 401);
  assert.ok(!report.invalidRootCases.some(row => row.outcome === 'authorization-denied'));
});

test('six actors really dispatch 36 logical invalidRootCases and 16 anonymous/own/foreign controls, never blocked typed cases', async () => {
  const state = fixture();
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true });
  assert.equal(report.status, 'passed-bounded-native-string-roots-partial-a01');
  assert.equal(report.boundedRepresentableRootAcceptance, true);
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'passed-http').length, 36);
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'blocked-native-transport').length, 48);
  assert.equal(report.controls.length, 16);
  assert.equal(report.controls.filter(row => row.outcome === 'allowed-source-sentinel').length, 4);
  assert.equal(report.controls.filter(row => row.outcome === 'authorization-denied').length, 8);
  assert.equal(report.controls.filter(row => row.outcome === 'authentication-denied').length, 4);
  assert.equal(state.requests.filter(request => request.method === 'PUT').length, 18);
  assert.equal(report.authentication.length, 30);
  assert.ok(report.authentication.every(row => row.status === 'passed'));
  assert.equal(report.fullA01Acceptance, false); assert.equal(report.typedRootHTTPAcceptance, false);
  assert.equal(report.nativeAcceptance, false); assert.equal(report.permissionAcceptance, false);
  assert.ok(report.invalidRootCases.filter(row => row.httpStatus).every(row => row.dispatched));
  assert.ok(!JSON.stringify(report).includes(credentials.users[manifest.users[0].loginname]));
  assert.ok(!JSON.stringify(report).includes('e30.'));
});

test('opt-in lane dispatches all twelve absent-root cases with fresh verified sessions and complete snapshots', async () => {
  const state = fixture();
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true, includeParentlessAbsent: true });
  assert.equal(report.status, 'passed-bounded-native-string-and-absent-roots-partial-a01');
  assert.equal(report.boundedParentlessAbsentAcceptance, true);
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'passed-http').length, 48);
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'blocked-native-transport').length, 36);
  assert.equal(report.invalidRootCases.filter(row => row.rootKind === 'absent'
    && row.executionStatus === 'passed-http').length, 12);
  assert.equal(report.controls.length, 16);
  assert.equal(report.fullA01Acceptance, false);
  const parentless = state.requests.filter(row => row.path.startsWith('/api/ibizmodeling__modeldesign/psmodules/'));
  assert.equal(parentless.length, 12);
  assert.equal(new Set(parentless.map(row => row.token)).size, 12);
  for (const request of parentless) {
    const index = state.requests.indexOf(request);
    assert.equal(state.requests[index - 3].path, '/v7/login');
    assert.equal(state.requests[index - 2].path, '/uaa/oauth/userinfo');
    assert.equal(state.requests[index - 1].path, '/appdata');
  }
  assert.equal(report.snapshotSequence.length, state.requests.length + 2);
  assert.ok(state.records.every(row => row.value.snapshotBoundary));
});

test('a wrong native token domain is refused before any authenticated model request', async () => {
  const state = fixture({ backendSubject: 'unexpected-person|foreign-domain' });
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true, includeParentlessAbsent: true });
  assert.equal(report.status, 'failed-owned-a01-http');
  assert.equal(report.boundedRepresentableRootAcceptance, false);
  assert.equal(state.requests.filter(row => row.token && row.path.startsWith('/api/')).length, 0);
});

test('parentless transport still refuses an unselected route before actual fetch', async () => {
  const options = { includeParentlessAbsent: true };
  const absent = createA01RootPlan(manifest, options).invalidRootCases.find(row => row.rootKind === 'absent');
  const request = { ...a01InvalidRootRequest(manifest, absent, options), token: jwt(), applicationContext };
  const context = { manifest, guard: () => ({ origins: { backend: 'http://10.91.0.9:30086' } }) };
  await assert.rejects(requestOwnedA01(context, request, {
    now: () => clock, fetchImplementation: () => assert.fail('Default transport must remain closed'),
  }));
  let dispatched = 0;
  const result = await requestOwnedA01({ ...context, includeParentlessAbsent: true }, request, {
    now: () => clock, fetchImplementation: async (_url, init) => {
      dispatched++;
      assert.ok(!Object.keys(init.headers).some(key => /psdev|root/i.test(key)));
      return Response.json({ message: 'Denied' }, { status: 403 });
    },
  });
  assert.equal(dispatched, 1);
  assert.equal(result.dispatched, true);
  assert.equal(result.status, 403);
});

test('parentless UPDATE cannot reuse the earlier rooted token after an intervening fresh READ token', async () => {
  const state = fixture();
  const login = state.authenticate;
  const firstResponses = new Map();
  const issuances = new Map();
  state.authenticate = async (context, request) => {
    const result = await login(context, request);
    if (request.path !== '/v7/login') return result;
    const name = request.data.loginname;
    const count = (issuances.get(name) ?? 0) + 1;
    issuances.set(name, count);
    if (count === 1) firstResponses.set(name, result);
    return count === 3 ? firstResponses.get(name) : result;
  };
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true, includeParentlessAbsent: true });
  assert.equal(report.status, 'failed-owned-a01-http');
  assert.equal(report.boundedParentlessAbsentAcceptance, false);
  const probes = state.requests.filter(row => row.path.startsWith('/api/ibizmodeling__modeldesign/psmodules/'));
  assert.equal(probes.length, 1, 'The recycled token must fail before the second parentless dispatch');
  assert.equal(probes[0].method, 'POST');
});

test('input rejection is distinct from permission proof and normal login renews unchanged twenty-second tokens', async () => {
  const state = fixture({ deniedStatus: 400, advanceClock: true });
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true });
  assert.equal(report.boundedRepresentableRootAcceptance, true);
  assert.equal(report.invalidRootCases.filter(row => row.outcome === 'input-rejected').length, 36);
  assert.ok(report.authentication.some(row => row.id.includes('renewal')));
  assert.ok(state.requests.every(request => !request.path.includes('refresh_token')));
  const long = `e30.${Buffer.from(JSON.stringify({ iat: clock / 1000, exp: clock / 1000 + 3600 })).toString('base64url')}.c2ln`;
  assert.throws(() => verifyA01BackendToken(long, clock));
  assert.throws(() => verifyA01BackendToken(jwt(), clock + 16_000));
});

test('slow complete snapshots retain contiguous before/after coverage and renew a verified native token close to dispatch', async () => {
  const state = fixture({ snapshotMs: 3000, authenticateMs: 100, requestMs: 100 });
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true });
  assert.equal(report.status, 'passed-bounded-native-string-roots-partial-a01');
  assert.equal(report.boundedRepresentableRootAcceptance, true);
  assert.equal(report.snapshotStrategy, 'contiguous-full-after-to-next-before-v1');
  assert.ok(report.authentication.some(row => row.id.includes('renewal')));
  assert.equal(state.requests.filter(row => row.path === '/auths/login').length, 6);
  assert.equal(state.requests.filter(row => row.path === '/auths/user-info/self').length, 6);
  const renewals = report.authentication.filter(row => row.id.includes('-renewal-'));
  assert.ok(renewals.every(row => /-(?:backend-login|backend-self|appdata)$/.test(row.id)));
  assert.equal(renewals.filter(row => row.id.endsWith('-backend-login')).length,
    renewals.filter(row => row.id.endsWith('-backend-self')).length);
  assert.equal(renewals.filter(row => row.id.endsWith('-backend-login')).length,
    renewals.filter(row => row.id.endsWith('-appdata')).length);
  assert.ok(state.events.filter(row => row.kind === 'model' && row.remainingMs !== undefined)
    .every(row => row.remainingMs > 5000), 'The unchanged pre-dispatch freshness guard must hold');
  assert.equal(report.snapshotSequence.length, state.requests.length + 2,
    'One initial, one fresh full after per HTTP and a separate final full snapshot');
  assert.equal(state.records.length, state.requests.length);
  let previous;
  for (const [index, entry] of state.records.entries()) {
    const { before, after, contiguousBeforeReuse } = entry.value.snapshotBoundary;
    assert.deepEqual(entry.value.before, physical);
    assert.deepEqual(entry.value.after, physical);
    assert.equal(after.source.kind, 'http-after');
    assert.equal(after.capturedAtMs - after.startedAtMs, 3000);
    assert.ok(after.startedAtMs >= before.capturedAtMs);
    if (index === 0) {
      assert.equal(before.source.kind, 'initial');
      assert.equal(contiguousBeforeReuse, false);
    } else {
      assert.deepEqual(before, previous);
      assert.equal(contiguousBeforeReuse, true);
    }
    previous = after;
  }
  for (const [index, event] of state.events.entries()) {
    if (event.kind === 'snapshot') continue;
    assert.equal(state.events[index - 1].kind, 'snapshot', 'No intervening HTTP may reuse the same before');
    assert.equal(state.events[index + 1].kind, 'snapshot', 'Every response receives a fresh complete after');
  }
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'passed-http').length, 36);
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'blocked-native-transport').length, 48);
  assert.equal(report.controls.length, 16);
});

test('an insufficient native token window fails once with structured snapshot/timing diagnostics, never an auth-denial pass', async () => {
  const state = fixture({ snapshotMs: 6000, authenticateMs: 100, requestMs: 100 });
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true });
  assert.equal(report.status, 'failed-owned-a01-http');
  assert.equal(report.boundedRepresentableRootAcceptance, false);
  assert.equal(report.failedStage.stage, 'backend-token-readiness');
  assert.equal(report.failedStage.errorKind, 'assertion-failed');
  assert.equal(report.failedStage.requestAttempted, false);
  assert.ok(report.failedStage.tokenRemainingMs <= 5000);
  assert.ok(report.snapshotSequence.some(row => row.id === report.failedStage.afterSnapshotId));
  assert.equal(state.requests.filter(row => row.path === '/v7/login').length, 1,
    'An unusable verified token must not cause an unbounded renewal loop');
  assert.equal(state.events.filter(row => row.kind === 'model' && row.remainingMs !== undefined).length, 0);
  assert.equal(report.controls.filter(row => row.outcome === 'authentication-denied').length, 2,
    'Only the actual initial anonymous responses may count as authentication denials');
  assert.equal(report.invalidRootCases.filter(row => row.executionStatus === 'passed-http').length, 0);
});

test('failed-stage diagnostics expose only bounded stage metadata, never thrown token or credential text', async () => {
  const state = fixture();
  const normalSend = state.send;
  state.send = async (context, spec) => {
    if (spec.token) throw new Error(`private ${spec.token} ${credentials.users[manifest.users[0].loginname]}`);
    return normalSend(context, spec);
  };
  const report = await runOwnedA01Checks({ ...state, allowDeniedUpdates: true });
  assert.equal(report.status, 'failed-owned-a01-http');
  assert.deepEqual(Object.keys(report.failedStage).sort(),
    ['beforeSnapshotId', 'errorKind', 'method', 'operationId', 'path', 'peer', 'requestAttempted', 'stage']);
  assert.equal(report.failedStage.stage, 'model-dispatch');
  assert.equal(report.failedStage.errorKind, 'operation-failed');
  assert.equal(report.failedStage.requestAttempted, true);
  assert.ok(!JSON.stringify(report).includes('e30.'));
  assert.ok(!JSON.stringify(report).includes(credentials.users[manifest.users[0].loginname]));
  assert.ok(!report.controls.some(row => row.outcome === 'authorization-denied'));
});

test('a changed full after-snapshot is persisted before rejection and an actual 401 never becomes authorization denial', async () => {
  const changed = fixture({ mutate: true });
  const mutationReport = await runOwnedA01Checks({ ...changed, allowDeniedUpdates: true });
  assert.equal(mutationReport.status, 'failed-owned-a01-http');
  assert.equal(mutationReport.failedStage.stage, 'complete-physical-snapshot-verification');
  const evidence = changed.records.at(-1).value;
  assert.deepEqual(evidence.before, physical);
  assert.equal(evidence.after.tables[0].rows[0].untouched, encoded('write'));
  assert.equal(evidence.snapshotBoundary.after.id, mutationReport.failedStage.afterSnapshotId);
  const unauthorized = fixture({ deniedStatus: 401 });
  const deniedReport = await runOwnedA01Checks({ ...unauthorized, allowDeniedUpdates: true });
  assert.equal(deniedReport.status, 'failed-owned-a01-http');
  assert.equal(deniedReport.failedStage.stage, 'model-response-verification');
  assert.equal(deniedReport.failedStage.httpStatus, 401);
  assert.equal(deniedReport.failedStage.requestAttempted, true);
  assert.ok(!deniedReport.invalidRootCases.some(row => row.outcome === 'authorization-denied'));
});

test('wrong statuses, empty control, mutations and source drift cannot pass; UPDATE attempts need explicit opt-in', async () => {
  for (const options of [{ deniedStatus: 401 }, { deniedStatus: 404 }, { deniedStatus: 500 }, { crossStatus: 400 },
    { anonymousStatus: 403 }, { empty: true }, { mutate: true }, { drift: true }]) {
    const report = await runOwnedA01Checks({ ...fixture(options), allowDeniedUpdates: true });
    assert.equal(report.status, 'failed-owned-a01-http');
    assert.equal(report.boundedRepresentableRootAcceptance, false);
    assert.equal(typeof report.failedStage.stage, 'string');
    assert.equal(typeof report.failedStage.errorKind, 'string');
  }
  const state = fixture();
  await assert.rejects(runOwnedA01Checks(state));
  assert.equal(state.requests.length, 0);
});
