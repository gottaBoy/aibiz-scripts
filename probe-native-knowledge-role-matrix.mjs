#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { assertNativeOrdinaryActor } from './native-actor-authority.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const api = 'http://127.0.0.1:30250/api/ibizplm__plmweb';
const digest = value => createHash('sha256').update(value).digest('hex');
const encode = value => `${JSON.stringify(value, null, 2)}\n`;
export const knowledgeRoles = Object.freeze({
  ordinary: 'user', readonly: 'reader', objectadmin: 'admin', nonmember: null, crossorg: null,
});
const actorSources = {
  ordinary: ['native-actors-run-20261124-r7', 'ordinary.credentials.private.json'],
  readonly: ['native-actors-run-20261124-r7', 'readonly.credentials.private.json'],
  nonmember: ['native-actors-run-20261124-r7', 'nonmember.credentials.private.json'],
  objectadmin: ['native-product-admin-20261124-r1', 'objectadmin.credentials.private.json'],
  crossorg: ['native-crossorg-20261124-r1', 'crossorg.credentials.private.json'],
};

export function knowledgeNativeId(value) {
  assert.match(value, /^[A-Za-z0-9_-]{1,128}$/, 'Only native bounded resource IDs are accepted');
  return value;
}

export function knowledgeStablePage(value) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, structuredClone(value[key])]));
}

export function knowledgePagePath(spaceId, pageId) {
  return `/spaces/${knowledgeNativeId(spaceId)}/article_pages/${knowledgeNativeId(pageId)}`;
}

export function knowledgeSpacePayload({ nonce, ownerId }) {
  assert.match(nonce, /^[a-f0-9]{16}$/);
  knowledgeNativeId(ownerId);
  return {
    name: `Native knowledge ${nonce}`,
    identifier: `NKR${nonce.slice(0, 12).toUpperCase()}`,
    visibility: 'private',
    scope_type: 'user',
    scope_id: ownerId,
    description: `Own role matrix ${nonce}`,
  };
}

export function assertKnowledgeDenial(status, beforePage, afterPage, beforeEffects, afterEffects) {
  assert.equal(status, 403, 'Unauthorized operation must return an actual HTTP 403');
  assert.deepEqual(knowledgeStablePage(afterPage), knowledgeStablePage(beforePage),
    'Rejected operation changed the persisted page');
  assert.deepEqual(afterEffects, beforeEffects, 'Rejected operation changed owned physical effects');
}

export function knowledgeOwnedCountSQL(spaceId, pageIds = []) {
  knowledgeNativeId(spaceId);
  const value = `CONVERT(0x${Buffer.from(spaceId).toString('hex')} USING utf8mb4)`;
  const knownIds = [...new Set([spaceId, ...pageIds])].map(knowledgeNativeId)
    .map(id => `CONVERT(0x${Buffer.from(id).toString('hex')} USING utf8mb4)`);
  const ids = `(${knownIds.join(',')})`;
  return `START TRANSACTION READ ONLY;\nSELECT JSON_OBJECT(`
    + `'space',(SELECT COUNT(*) FROM plm.SPACE WHERE ID=${value}),`
    + `'pages',(SELECT COUNT(*) FROM plm.PAGE WHERE SPACE_ID=${value}),`
    + `'members',(SELECT COUNT(*) FROM plm.SPACE_MEMBER WHERE SPACE_ID=${value}),`
    + `'guidelines',(SELECT COUNT(*) FROM plm.GUIDELINE WHERE SCOPE_ID=${value}),`
    + `'versions',(SELECT COUNT(*) FROM plm.VERSION WHERE OWNER_ID IN ${ids}),`
    + `'relations',(SELECT COUNT(*) FROM plm.RELATION WHERE PRINCIPAL_ID IN ${ids} OR TARGET_ID IN ${ids}),`
    + `'recents',(SELECT COUNT(*) FROM plm.RECENT WHERE RECENT_PARENT=${value}),`
    + `'messages',(SELECT COUNT(*) FROM a_lab01_3f9ebc219.INTERNAL_MESSAGE WHERE OWNER_ID IN ${ids})`
    + `);\nCOMMIT;\n`;
}

function privateRead(filename) {
  const descriptor = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(descriptor);
    assert.ok(stat.isFile() && stat.uid === process.geteuid() && stat.nlink === 1
      && (stat.mode & 0o077) === 0 && stat.size < 4 * 1024 * 1024);
    return fs.readFileSync(descriptor);
  } finally { fs.closeSync(descriptor); }
}

function writePrivate(filename, value) {
  const descriptor = fs.openSync(filename, fs.constants.O_WRONLY | fs.constants.O_CREAT
    | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(descriptor, encode(value)); fs.fsyncSync(descriptor); }
  finally { fs.closeSync(descriptor); }
}

function runtime() {
  const names = ['plmweb', 'plmservice', 'ibizlab-uaa-api', 'ibiz-ebsx-allinone', 'mysql'];
  const execution = spawnSync('docker', ['inspect', ...names],
    { encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
  assert.equal(execution.status, 0, 'Read-only runtime inspection failed');
  return JSON.parse(execution.stdout).map(row => {
    assert.equal(row.State.Status, 'running');
    return { name: row.Name, id: row.Id, imageId: row.Image, startedAt: row.State.StartedAt,
      restartCount: row.RestartCount, configurationSha256: digest(encode(row.Config)),
      mountsSha256: digest(encode([...row.Mounts].sort((a, b) =>
        a.Destination.localeCompare(b.Destination)))) };
  });
}

function loadActors() {
  const fixtureBytes = privateRead(path.join(workspace,
    '.artifacts/native-actors-run-20261124-r7/report.private.json'));
  const fixture = JSON.parse(fixtureBytes);
  assert.equal(fixture.status, 'CREATED_READ_BACK_AND_MEMBER_ASSIGNED');
  assert.equal(fixture.retainedForMatrix, true);
  const actors = {};
  const bindings = [];
  for (const [key, [directory, filename]] of Object.entries(actorSources)) {
    const reportBytes = privateRead(path.join(workspace, '.artifacts', directory, 'report.private.json'));
    const report = JSON.parse(reportBytes);
    assert.equal(report.retainedForMatrix, true);
    const bytes = privateRead(path.join(workspace, '.artifacts', directory, filename));
    const credential = JSON.parse(bytes);
    assert.equal(digest(bytes), (report.privateCredentialFiles?.[key] ?? report.credentialFile).sha256);
    assert.equal(credential.actorKey, key);
    assert.equal(credential.personId, credential.userId);
    assert.equal(credential.productRole, knowledgeRoles[key]);
    assert.equal(credential.productId, fixture.product.id);
    if (key === 'crossorg') assert.notEqual(credential.organizationId, fixture.bindings.organizationId);
    else assert.equal(credential.organizationId, fixture.bindings.organizationId);
    actors[key] = credential;
    bindings.push({ actor: key, path: `.artifacts/${directory}/${filename}`, sha256: digest(bytes),
      provisioningReportSha256: digest(reportBytes), currentNativeSpaceRoleNotInferredFromProduct: true });
  }
  const cleanupBytes = privateRead(path.join(workspace,
    '.artifacts/current-business-actors-20261122-r1/credentials.private.json'));
  actors.cleanup = { ...JSON.parse(cleanupBytes), organizationId: fixture.bindings.organizationId };
  bindings.push({ actor: 'cleanup-only', path: '.artifacts/current-business-actors-20261122-r1/credentials.private.json',
    sha256: digest(cleanupBytes), roleMatrixActor: false });
  return { actors, bindings, fixture };
}

export async function runNativeKnowledgeRoleMatrix({ output }) {
  output = path.resolve(output);
  assert.equal(path.dirname(output), path.join(workspace, '.artifacts'));
  assert.match(path.basename(output), /^native-knowledge-role-matrix-[A-Za-z0-9-]+$/);
  const loaded = loadActors();
  assert.ok(!fs.existsSync(output));
  fs.mkdirSync(output, { mode: 0o700 });
  const nonce = randomBytes(8).toString('hex');
  const identifier = `NKR${nonce.slice(0, 12).toUpperCase()}`;
  const name = `Native knowledge ${nonce}`;
  const title = `Native page ${nonce}`;
  const content = `Native knowledge ${nonce} 中文🙂 e\u0301 '" \\\nnext`;
  const report = {
    contract: 'native-five-role-knowledge-matrix-v1', status: 'RUNNING',
    startedAt: new Date().toISOString(), credentialBindings: loaded.bindings,
    runtimeBefore: runtime(), requests: [], checks: [], writes: [], cleanup: {},
    sourceBindings: ['scripts/probe-native-knowledge-role-matrix.mjs',
      'scripts/native-actor-authority.mjs',
      'plm/model/PSMODULES/Wiki/PSDATAENTITIES/space.json',
      'plm/model/PSMODULES/Wiki/PSDATAENTITIES/space_member.json',
      'plm/model/PSMODULES/Wiki/PSDATAENTITIES/article_page.json',
      'plm/model/PSMODULES/Base/PSDATAENTITIES/relation.json',
      'plm/model/PSSYSSERVICEAPIS/ServiceAPI.json'].map(filename => ({
        path: filename, sha256: digest(fs.readFileSync(path.join(workspace, filename))),
      })),
    actualFiveRoleHttp: true, roleMatrixAccepted: false, fullKnowledgeAcceptance: false,
    identityHeadersInjected: false, directSQLWrites: 0,
    brokerPublishes: 0, dockerLifecycleOperations: 0,
  };
  const sessions = {};
  const owned = { spaceId: undefined, pageId: undefined, memberIds: [], relationIds: [] };
  let requests = 0;
  const intent = (actor, method, suffix, data) => {
    const row = { actor, method, path: suffix, body: data, recordedBeforeDispatch: true };
    writePrivate(path.join(output, `intent-${String(requests).padStart(3, '0')}.private.json`), row);
    report.writes.push({ actor, method, path: suffix });
  };
  const call = async (actor, label, method, suffix, body, origin = api) => {
    const session = sessions[actor];
    assert.ok(session || label.startsWith('login-'));
    const mutates = ['PUT', 'DELETE'].includes(method)
      || method === 'POST' && !/\/fetch_[a-z_]+$/.test(suffix) && !label.startsWith('login-');
    if (mutates) intent(actor, method, suffix, body);
    requests++;
    const response = await fetch(`${origin}${suffix}`, { method, headers: {
      accept: 'application/json', 'content-type': 'application/json',
      ...(session?.token ? { authorization: `Bearer ${session.token}` } : {}),
      ...(session?.organizationId ? { srforgid: session.organizationId } : {}),
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000), redirect: 'error' });
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length <= 4 * 1024 * 1024);
    let data = null;
    try { data = JSON.parse(bytes); } catch { /* Empty and non-JSON responses remain observations. */ }
    report.requests.push({ actor, label, path: suffix, method, status: response.status,
      bytes: bytes.length, sha256: digest(bytes), json: data !== null,
      errorType: response.status >= 400 && typeof data?.type === 'string' ? data.type : null });
    return { status: response.status, data };
  };
  const must = (response, label) => {
    assert.equal(response.status, 200, `${label}: HTTP ${response.status}`);
    assert.ok(response.data !== null, `${label}: empty body is not a resource result`);
    return response.data;
  };
  const check = (label, pass, details = {}) => {
    report.checks.push({ label, pass, ...details });
    assert.equal(pass, true, label);
  };
  const login = async key => {
    const actor = loaded.actors[key];
    const result = must(await call(key, `login-${key}`, 'POST', '/v7/login',
      { loginname: actor.username, password: actor.password }), 'normal login');
    assert.ok(typeof result.token === 'string' && result.token.length < 32768);
    sessions[key] = { token: result.token };
    const choices = must(await call(key, `organization-options-${key}`, 'GET',
      '/uaa/getbydcsystem/ibizplm'), 'native organization choices');
    check(`native-selectable-organization-${key}`, choices.filter(value =>
      value.orgid === actor.organizationId && value.systemid === 'ibizplm').length === 1);
    const selected = must(await call(key, `organization-selection-${key}`, 'GET',
      '/appdata/ibizplm', undefined, 'http://127.0.0.1:30000'), 'native selected appdata');
    check(`native-selected-context-${key}`, selected.context?.srforgid === actor.organizationId);
    sessions[key].organizationId = selected.context.srforgid;
    const appdata = must(await call(key, `appdata-${key}`, 'GET', '/appdata'), 'native PLM appdata');
    if (key !== 'cleanup') check(`normal-person-user-${key}`, appdata.context?.srfpersonid === actor.personId
      && appdata.context?.srfuserid === actor.userId);
    if (key !== 'cleanup') {
      const self = must(await call(key, `native-self-${key}`, 'GET', '/auths/user-info/self',
        undefined, 'http://127.0.0.1:32666'), 'current native self');
      report.nativeActorAuthorities ??= {};
      report.nativeActorAuthorities[key] = assertNativeOrdinaryActor(self, actor.personId);
    }
  };
  const page = async (key, label) => {
    const row = must(await call(key, label, 'GET',
      knowledgePagePath(owned.spaceId, owned.pageId)), label);
    assert.equal(row.id, owned.pageId);
    assert.equal(row.space_id, owned.spaceId);
    return row;
  };
  const effect = () => {
    const mysql = report.runtimeBefore.find(row => row.name === '/mysql');
    const execution = spawnSync('docker', ['exec', '-i', mysql.id, 'sh', '-c',
      'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uroot'
      + ' --default-character-set=utf8mb4 --batch --raw --skip-column-names'],
    { input: knowledgeOwnedCountSQL(owned.spaceId, owned.pageId ? [owned.pageId] : []), encoding: 'utf8',
      timeout: 15000, maxBuffer: 1024 * 1024 });
    assert.equal(execution.status, 0, 'Read-only owned knowledge physical snapshot failed');
    return JSON.parse(execution.stdout.trim());
  };
  const list = async (actor, suffix, body) => {
    const data = must(await call(actor, `dataset-${suffix}`, 'POST', suffix,
      { page: 0, size: 1000, ...body }), suffix);
    assert.ok(Array.isArray(data));
    return data;
  };
  try {
    for (const key of Object.keys(knowledgeRoles)) await login(key);
    await login('cleanup');
    const existing = await list('objectadmin', '/spaces/fetch_default', { n_identifier_eq: identifier });
    assert.equal(existing.filter(row => row.identifier === identifier).length, 0);
    const created = must(await call('objectadmin', 'create-own-private-space', 'POST', '/spaces',
      knowledgeSpacePayload({ nonce, ownerId: loaded.actors.objectadmin.userId })),
    'native own space create');
    owned.spaceId = knowledgeNativeId(created.id);
    writePrivate(path.join(output, 'issued-space.private.json'), { ...owned, identifier, name });
    check('private-space-native-create', created.name === name
      && created.identifier === identifier && created.visibility === 'private');
    const space = must(await call('objectadmin', 'own-space-readback', 'GET',
      `/spaces/${owned.spaceId}`), 'own space readback');
    check('space-independent-readback', space.identifier === identifier && space.name === name);
    const home = must(await call('objectadmin', 'auto-home-page', 'GET',
      knowledgePagePath(owned.spaceId, owned.spaceId)), 'native auto home');
    check('native-auto-home-nonempty', home.id === owned.spaceId
      && home.space_id === owned.spaceId && typeof home.content === 'string' && home.content.length > 0);
    for (const [key, role] of [['ordinary', 'user'], ['readonly', 'reader']]) {
      const member = must(await call('objectadmin', `add-own-space-${key}`, 'POST',
        `/spaces/${owned.spaceId}/space_members`, {
          user_id: loaded.actors[key].userId, role_id: role, name: key, space_id: owned.spaceId,
        }), 'native space membership create');
      owned.memberIds.push(knowledgeNativeId(member.id));
    }
    const members = await list('objectadmin', `/spaces/${owned.spaceId}/space_members/fetch_default`);
    for (const [key, role] of Object.entries(knowledgeRoles)) {
      const rows = members.filter(row => row.user_id === loaded.actors[key].userId);
      check(`actual-space-role-${key}`, role === null ? rows.length === 0
        : rows.length === 1 && rows[0].role_id === role);
    }
    for (const key of ['ordinary', 'readonly', 'objectadmin']) await login(key);
    const createdPage = must(await call('ordinary', 'ordinary-create-page', 'POST',
      `/spaces/${owned.spaceId}/article_pages`, { name: title, space_id: owned.spaceId,
        parent_id: owned.spaceId, format_type: 'MD', type: '1', content }), 'native page create');
    owned.pageId = knowledgeNativeId(createdPage.id);
    writePrivate(path.join(output, 'issued-page.private.json'), { ...owned, title, contentSha256: digest(content) });
    check('ordinary-created-nonempty-page', createdPage.name === title
      && createdPage.space_id === owned.spaceId);
    const original = await page('objectadmin', 'owner-created-page-readback');
    check('unicode-content-readback', original.content === content);
    for (const key of ['ordinary', 'readonly', 'objectadmin']) {
      const readback = await page(key, `nonempty-page-read-${key}`);
      check(`nonempty-reader-${key}`, readback.content === content && readback.name === title);
    }
    const updatedContent = `${content}\nordinary update`;
    const update = await call('ordinary', 'ordinary-update-page', 'PUT',
      knowledgePagePath(owned.spaceId, owned.pageId), { id: owned.pageId,
        space_id: owned.spaceId, name: title, content: updatedContent });
    check('ordinary-body-update', update.status === 200);
    check('ordinary-persisted-update', (await page('objectadmin', 'ordinary-update-readback')).content === updatedContent);
    for (const key of ['readonly', 'nonmember', 'crossorg']) {
      if (key !== 'readonly') {
        const readResponse = await call(key, `denied-private-page-read-${key}`, 'GET',
          knowledgePagePath(owned.spaceId, owned.pageId));
        check(`private-page-read-denied-${key}`, readResponse.status === 403);
      }
      const beforePage = await page('objectadmin', `before-denied-write-${key}`);
      const beforeEffects = effect();
      const rejected = await call(key, `denied-page-body-write-${key}`, 'PUT',
        knowledgePagePath(owned.spaceId, owned.pageId), { id: owned.pageId,
          space_id: owned.spaceId, name: `${title} forbidden`, content: `${nonce} forbidden ${key}` });
      const afterPage = await page('objectadmin', `after-denied-write-${key}`);
      const afterEffects = effect();
      assertKnowledgeDenial(rejected.status, beforePage, afterPage, beforeEffects, afterEffects);
      check(`body-write-denied-with-no-effects-${key}`, true, { physicalCountsCompared: true });
    }
    const relation = await call('readonly', 'readonly-page-product-association', 'POST',
      `${knowledgePagePath(owned.spaceId, owned.pageId)}/relations`, {
        principal_id: owned.pageId, principal_type: 'page', target_id: loaded.fixture.product.id,
        target_type: 'product', owner_type: 'page',
      });
    check('readonly-association-allowed', relation.status === 200);
    if (relation.status === 200 && relation.data?.id) owned.relationIds.push(knowledgeNativeId(relation.data.id));
    const relationRows = await list('objectadmin', '/relations/fetch_default',
      { n_principal_id_eq: owned.pageId, n_target_id_eq: loaded.fixture.product.id });
    check('readonly-association-persisted', relationRows.some(row =>
      row.principal_id === owned.pageId && row.target_id === loaded.fixture.product.id));
    for (const row of relationRows) owned.relationIds.push(knowledgeNativeId(row.id));
    await login('readonly');
    check('fresh-reader-content-readback', (await page('readonly', 'fresh-reader-page')).content === updatedContent);
    const ordinaryMemberships = members.filter(row => row.user_id === loaded.actors.ordinary.userId);
    assert.equal(ordinaryMemberships.length, 1);
    const ordinaryMember = ordinaryMemberships[0];
    const memberReadback = must(await call('objectadmin', 'revoke-exact-ordinary-membership-proof', 'GET',
      `/spaces/${owned.spaceId}/space_members/${knowledgeNativeId(ordinaryMember.id)}`),
    'exact ordinary space membership');
    assert.equal(memberReadback.user_id, loaded.actors.ordinary.userId);
    assert.equal(memberReadback.space_id, owned.spaceId);
    const originalToken = sessions.ordinary.token;
    const revoke = await call('objectadmin', 'revoke-own-space-ordinary-membership', 'DELETE',
      `/spaces/${owned.spaceId}/space_members/${ordinaryMember.id}`);
    check('native-space-membership-revoke', revoke.status === 200);
    const membersAfterRevoke = await list('objectadmin', `/spaces/${owned.spaceId}/space_members/fetch_default`);
    check('membership-revoke-independent-readback', !membersAfterRevoke.some(row =>
      row.user_id === loaded.actors.ordinary.userId));
    for (const phase of ['original-token', 'fresh-login']) {
      if (phase === 'fresh-login') await login('ordinary');
      else assert.equal(sessions.ordinary.token, originalToken);
      const beforePage = await page('objectadmin', `before-revoked-${phase}`);
      const beforeEffects = effect();
      const deniedWrite = await call('ordinary', `revoked-${phase}-body-write`, 'PUT',
        knowledgePagePath(owned.spaceId, owned.pageId), { id: owned.pageId, space_id: owned.spaceId,
          name: `${title} revoked`, content: `${nonce} revoked ${phase}` });
      const deniedRead = await call('ordinary', `revoked-${phase}-private-read`, 'GET',
        knowledgePagePath(owned.spaceId, owned.pageId));
      const afterPage = await page('objectadmin', `after-revoked-${phase}`);
      const afterEffects = effect();
      assertKnowledgeDenial(deniedWrite.status, beforePage, afterPage, beforeEffects, afterEffects);
      check(`revoked-${phase}-read-denied`, deniedRead.status === 403);
      check(`revoked-${phase}-write-denied-no-effects`, true,
        { pageProjectionCompared: true, physicalCountsCompared: true });
    }
    report.revocation = { nativeMembershipRemoved: true, originalTokenRetainedDuringProbe: true,
      originalTokenWriteDenied: true, originalTokenReadDenied: true,
      freshLoginWriteDenied: true, freshLoginReadDenied: true,
      newLoginIssuedDistinctToken: sessions.ordinary.token !== originalToken,
      physicalSideEffectsUnchanged: true };
    const closed = await call('objectadmin', 'close-owned-page-sharing', 'POST',
      `${knowledgePagePath(owned.spaceId, owned.pageId)}/closed_shared`, {});
    check('close-sharing-native-action', closed.status === 200);
    check('closed-sharing-readback', Number((await page('objectadmin', 'closed-sharing-readback')).is_shared) === 0);
    report.roleMatrixAccepted = true;
    report.status = 'PASS_BOUNDED_FIVE_ROLE_KNOWLEDGE_HTTP';
  } catch (error) {
    report.status = 'FAILED_CURRENT_NATIVE_KNOWLEDGE_ROLE_MATRIX';
    report.failure = { name: error.name, message: String(error.message).slice(0, 300) };
  } finally {
    try {
      if (!owned.spaceId && sessions.objectadmin?.organizationId) {
        const candidates = await list('cleanup', '/spaces/fetch_default', { n_identifier_eq: identifier });
        const exact = candidates.filter(row => row.identifier === identifier && row.name === name);
        assert.ok(exact.length <= 1, 'Own space recovery was ambiguous');
        if (exact.length) owned.spaceId = knowledgeNativeId(exact[0].id);
      }
      if (!owned.spaceId) {
        report.cleanup = { status: 'NO_ISSUED_SPACE_ID', mutationsAttempted: report.writes.length > 0 };
      } else {
        const space = must(await call('cleanup', 'cleanup-own-space-proof', 'GET',
          `/spaces/${owned.spaceId}`), 'cleanup own space proof');
        assert.equal(space.name, name);
        assert.equal(space.identifier, identifier);
        const allPages = new Map();
        for (const dataset of ['default', 'draft_page', 'is_deleted']) {
          for (const row of await list('cleanup',
            `/spaces/${owned.spaceId}/article_pages/fetch_${dataset}`)) {
            assert.equal(row.space_id, owned.spaceId);
            assert.ok(row.id === owned.spaceId || row.id === owned.pageId || row.name === title);
            allPages.set(row.id, row);
          }
        }
        for (const id of [...new Set(owned.relationIds)]) {
          const row = must(await call('cleanup', 'cleanup-own-relation-proof', 'GET',
            `/relations/${id}`), 'own relation');
          assert.equal(row.principal_id, owned.pageId);
          assert.equal(row.target_id, loaded.fixture.product.id);
          assert.equal((await call('cleanup', 'cleanup-own-relation', 'DELETE', `/relations/${id}`)).status, 200);
        }
        for (const [id, row] of allPages) {
          if (Number(row.is_shared) === 1) assert.equal((await call('cleanup', 'cleanup-close-sharing',
            'POST', `${knowledgePagePath(owned.spaceId, id)}/closed_shared`, {})).status, 200);
          assert.equal((await call('cleanup', 'cleanup-own-page', 'DELETE',
            knowledgePagePath(owned.spaceId, id))).status, 200);
        }
        const beforeSpaceDelete = effect();
        assert.equal((await call('cleanup', 'cleanup-own-space', 'DELETE', `/spaces/${owned.spaceId}`)).status, 200);
        const resources = [
          ['space_members', 'space_id', row => row.space_id === owned.spaceId
            && Object.values(loaded.actors).some(actor => actor.userId === row.user_id)],
          ['recents', 'recent_parent', row => row.recent_parent === owned.spaceId
            && new Set([owned.spaceId, owned.pageId]).has(row.owner_id)],
          ['guidelines', 'scope_id', row => row.scope_id === owned.spaceId],
        ];
        const cleanupCounts = {};
        for (const [route, field, guard] of resources) {
          const rows = await list('cleanup', `/${route}/fetch_default`, { [`n_${field}_eq`]: owned.spaceId });
          const filtered = rows.filter(row => row[field] === owned.spaceId);
          cleanupCounts[route] = filtered.length;
          for (const row of filtered) {
            assert.ok(guard(row), `Unowned cleanup row in ${route}`);
            knowledgeNativeId(row.id);
            assert.equal((await call('cleanup', `cleanup-${route}`, 'DELETE', `/${route}/${row.id}`)).status, 200);
          }
        }
        for (const pageId of [...new Set([owned.spaceId, owned.pageId].filter(Boolean))]) {
          const versions = await list('cleanup', '/versions/fetch_default', { n_owner_id_eq: pageId });
          for (const version of versions.filter(row => row.owner_id === pageId)) {
            assert.equal(version.owner_type, 'PAGE');
            knowledgeNativeId(version.id);
            const current = must(await call('cleanup', 'cleanup-own-version-proof', 'GET',
              `/versions/${version.id}`), 'own page version');
            assert.equal(current.owner_id, pageId);
            assert.equal(current.owner_type, 'PAGE');
            assert.equal((await call('cleanup', 'cleanup-own-page-version', 'DELETE',
              `/versions/${version.id}`)).status, 200);
          }
        }
        const after = effect();
        const remaining = await list('cleanup', '/spaces/fetch_default', { n_identifier_eq: identifier });
        const zero = remaining.filter(row => row.id === owned.spaceId || row.identifier === identifier).length === 0
          && Object.values(after).every(value => value === 0);
        report.cleanup = { status: zero ? 'PASS' : 'REMAINING_ASSOCIATIONS',
          beforeSpaceDelete, after, cleanupCounts, nativeReadback: true, physicalReadOnlyCounts: true };
        if (!zero) report.roleMatrixAccepted = false;
      }
    } catch (error) {
      report.cleanup = { status: 'FAILED', owned,
        message: String(error.message).slice(0, 300) };
      report.roleMatrixAccepted = false;
    }
    if (report.cleanup.status !== 'PASS' && report.status.startsWith('PASS_')) {
      report.status = 'FAILED_CLEANUP_CURRENT_NATIVE_KNOWLEDGE_ROLE_MATRIX';
    }
    report.runtimeAfter = runtime();
    report.runtimeUnchanged = JSON.stringify(report.runtimeAfter) === JSON.stringify(report.runtimeBefore);
    if (!report.runtimeUnchanged) report.roleMatrixAccepted = false;
    for (const source of report.sourceBindings) {
      assert.equal(digest(fs.readFileSync(path.join(workspace, source.path))), source.sha256);
    }
    report.finishedAt = new Date().toISOString();
    report.tokenPersisted = false;
    report.cleanupOfProvisionedFiveActorsRequested = false;
    writePrivate(path.join(output, 'report.private.json'), report);
    sessions.ordinary = sessions.readonly = sessions.objectadmin = sessions.nonmember = sessions.crossorg = sessions.cleanup = undefined;
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    output: { type: 'string' }, 'execute-owned': { type: 'boolean' },
  }, strict: true });
  assert.equal(values['execute-owned'], true, 'Explicit owned knowledge execution is required');
  const report = await runNativeKnowledgeRoleMatrix({ output: values.output });
  console.log(JSON.stringify({ status: report.status, checks: report.checks.length,
    pass: report.checks.filter(row => row.pass).length, cleanup: report.cleanup,
    roleMatrixAccepted: report.roleMatrixAccepted, runtimeUnchanged: report.runtimeUnchanged,
    failure: report.failure }));
}
