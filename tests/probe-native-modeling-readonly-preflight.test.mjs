import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertModelingReadonlyRequest,
  modelingReadDatasets,
  modelingReadPrerequisiteVerdict,
  observeNativeModelingActor,
  verifyModelingNativeSelection,
} from '../probe-native-modeling-readonly-preflight.mjs';

const origin = 'http://127.0.0.1:32009/api/ibizmodeling__modeldesign';
const credential = { username: 'native_user', password: 'private-test-value',
  personId: 'native_person', organizationId: 'native_org' };
const context = { srforgid: 'native_org', srfsystemid: 'ibizmodeling',
  srfuserid: 'native_modeling_user', srfpersonid: 'native_person' };
const choices = [{ orgid: 'native_org', systemid: 'ibizmodeling' }];
const selected = { context };
const response = (data, status = 200) => new Response(JSON.stringify(data), { status });

function transport(payloads) {
  const calls = [];
  return {
    calls,
    request: async (url, init) => {
      calls.push({ url, ...init, body: init.body ? JSON.parse(init.body) : undefined });
      const value = payloads.shift();
      assert.ok(value, 'No unplanned native request is allowed');
      return value();
    },
  };
}

test('readonly transport rejects write paths, arbitrary origins, identity and body overrides', () => {
  assert.doesNotThrow(() => assertModelingReadonlyRequest(`${origin}/psdevslnsys/fetchcuruser`,
    'POST', { page: 0, size: 1000 }));
  assert.doesNotThrow(() => assertModelingReadonlyRequest(`${origin}/psdevslnsys/root_1/pssysapps/fetchcursys`,
    'POST', { page: 0, size: 1000 }));
  for (const [url, method, body] of [
    [`${origin}/psdevslnsys`, 'POST', {}],
    [`${origin}/psdevslnsys/root_1`, 'DELETE', undefined],
    [`${origin}/psdevslnsys/root_1/pssysapps/importmodelv2`, 'POST', { page: 0, size: 1000 }],
    ['http://example.test/appdata', 'GET', undefined],
    ['http://127x0x0x1:32009/api/ibizmodeling__modeldesign/psdevslnsys/root_1/pssysapps/fetchcursys',
      'POST', { page: 0, size: 1000 }],
    [`${origin}/psdevslnsys/fetchcuruser`, 'POST', { page: 0, size: 1000, srfuserid: 'injected' }],
  ]) assert.throws(() => assertModelingReadonlyRequest(url, method, body));
});

test('native organization selection binds actual person and app-specific Modeling identity', () => {
  assert.equal(verifyModelingNativeSelection(choices, selected, credential), context);
  assert.throws(() => verifyModelingNativeSelection([], selected, credential));
  assert.throws(() => verifyModelingNativeSelection([...choices, ...choices], selected, credential));
  assert.throws(() => verifyModelingNativeSelection(choices,
    { context: { ...context, srfpersonid: 'other_person' } }, credential));
  assert.throws(() => verifyModelingNativeSelection(choices,
    { context: { ...context, srforgid: 'other_org' } }, credential));
});

test('empty 200 directories remain a blocked prerequisite with no inferred viewer role', async () => {
  const io = transport([
    () => response({ token: 'normal-login-token' }), () => response(choices),
    () => response(selected), () => response(selected),
    () => response([]), () => response([]), () => response([]),
  ]);
  const report = await observeNativeModelingActor({ key: 'readonly', credential, request: io.request });
  assert.equal(report.status, 'BLOCKED_NO_NATIVE_DEVELOPER_MAPPING');
  assert.equal(report.roots.rows, 0);
  assert.equal(report.nativeRoleAccepted, false);
  assert.equal(report.permissionMatrixAccepted, false);
  assert.equal(io.calls.length, 7);
  assert.ok(io.calls.every(call => !Object.hasOwn(call.headers, 'srfuserid')
    && !Object.hasOwn(call.headers, 'srfpersonid')));
  assert.equal(io.calls[3].headers.srforgid, context.srforgid);
});

test('403 stops this same actor without a fallback identity or later root request', async () => {
  const io = transport([
    () => response({ token: 'normal-login-token' }), () => response(choices),
    () => response(selected), () => response(selected),
    () => response({ type: 'ACCESSDENY' }, 403),
  ]);
  const report = await observeNativeModelingActor({ key: 'ordinary', credential, request: io.request });
  assert.equal(report.status, 'BLOCKED_NATIVE_READ');
  assert.equal(report.failedPhase, 'native-center-directory');
  assert.equal(io.calls.length, 5);
  assert.equal(io.calls.filter(call => call.url.endsWith('/v7/login')).length, 1);
  assert.equal(report.roots, undefined);
  assert.doesNotMatch(JSON.stringify(report), /normal-login-token|private-test-value/);
});

test('nonempty native root must bind the actual center and scoped appdata before reading models', async () => {
  const io = transport([
    () => response({ token: 'normal-login-token' }), () => response(choices),
    () => response(selected), () => response(selected),
    () => response([{ psdevcenterid: 'center_1' }]),
    () => response([{ loginname: credential.username, psdevuserid: 'developer_1',
      psdevcenterid: 'center_1', adminmode: 0 }]),
    () => response([{ psdevslnsysid: 'root_1', psdevcenterid: 'center_1' }]),
    () => response({ ...selected, srfmodelcontext: { psdevslnsys: 'root_1', pssystemid: 'system_1' } }),
    ...modelingReadDatasets.map(spec => () => response([{
      [`${spec.entity.toLowerCase()}id`]: 'native_model', pssystemid: 'system_1',
    }])),
  ]);
  const report = await observeNativeModelingActor({ key: 'readonly', credential, request: io.request });
  assert.equal(report.status, 'OBSERVED_NATIVE_READ_PREREQUISITES');
  assert.equal(report.rootContextVerified, true);
  assert.equal(report.datasets.length, 5);
  assert.equal(report.nativeRoleAccepted, false);
  assert.equal(report.permissionMatrixAccepted, false);
  assert.equal(io.calls.length, 13);
});

test('mismatched root appdata prevents all nested model fetches', async () => {
  const io = transport([
    () => response({ token: 'normal-login-token' }), () => response(choices),
    () => response(selected), () => response(selected),
    () => response([{ psdevcenterid: 'center_1' }]),
    () => response([{ loginname: credential.username, psdevuserid: 'developer_1', psdevcenterid: 'center_1' }]),
    () => response([{ psdevslnsysid: 'root_1', psdevcenterid: 'center_1' }]),
    () => response({ srfmodelcontext: { psdevslnsys: 'other_root', pssystemid: 'system_1' } }),
  ]);
  const report = await observeNativeModelingActor({ key: 'ordinary', credential, request: io.request });
  assert.equal(report.status, 'BLOCKED_NATIVE_READ');
  assert.equal(report.failedPhase, 'native-root-appdata');
  assert.equal(report.datasets.length, 0);
  assert.equal(io.calls.length, 8);
});

test('native read prerequisite verdict cannot close a role matrix with empty model rows', () => {
  const base = { developer: { ownRows: 1 }, roots: { rows: 1 }, rootContextVerified: true };
  assert.equal(modelingReadPrerequisiteVerdict({ ...base, datasets: [{ rows: 0 }] }),
    'BLOCKED_NO_NONEMPTY_NATIVE_MODEL_DATA');
  assert.equal(modelingReadPrerequisiteVerdict({ ...base, datasets: [{ rows: 1 }] }),
    'OBSERVED_NATIVE_READ_PREREQUISITES');
});
