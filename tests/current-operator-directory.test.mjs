import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  inspectOperatorDirectoryActors, operatorDirectoryUrl, validateCurrentOperatorDirectory,
} from '../inspect-current-operator-directory.mjs';

function observation(role, tenant, organization, user) {
  return { role, identity: { srfdcid: tenant, srforgid: organization,
    srfuserid: user, srfpersonid: user, srfusername: `Name ${user} 中文🙂` },
  items: [{ value: user, text: `Name ${user} 中文🙂` }] };
}

test('the native operator response retains exact identity/name values and rejects errors or duplicate identities', () => {
  const items = [{ value: 'synthetic-person', text: '中文🙂 e\u0301', id: 'synthetic-person',
    label: '中文🙂 e\u0301', iconclass: null }];
  assert.deepEqual(validateCurrentOperatorDirectory({ code: 'SysOperator', items }), items);
  for (const value of [[], { code: 'Other', items }, { code: 'SysOperator', items: [items[0], items[0]] },
    { code: 'SysOperator', items: [{ value: 'synthetic-person', text: 'Name', token: 'synthetic' }] },
    { code: 'SysOperator', items: [{ value: 'synthetic-person', text: 'Name', id: 'different' }] }]) {
    assert.throws(() => validateCurrentOperatorDirectory(value));
  }
});

test('same tenant and different organization remain isolated and empty HTTP 200 cannot pass the actor gate', () => {
  const rows = [observation('first', 'tenant-a', 'org-a', 'user-a'),
    observation('second', 'tenant-a', 'org-b', 'user-b'),
    observation('third', 'tenant-b', 'org-a', 'user-c')];
  assert.ok(inspectOperatorDirectoryActors(rows).every(row =>
    row.currentPersonMatches === 1 && row.currentPersonDisplayMatches && row.foreignConfiguredActorsPresent === 0));
  rows[0].items.push({ value: 'user-b', text: 'Name user-b 中文🙂' });
  assert.equal(inspectOperatorDirectoryActors(rows)[0].foreignConfiguredActorsPresent, 1);
  rows[0].items = [];
  assert.equal(inspectOperatorDirectoryActors(rows)[0].currentPersonMatches, 0);
});

test('native scope/identity and exact display text cannot be replaced by employee codes or guessed labels', () => {
  const row = observation('member', 'native-tenant', 'selected-org', 'person-id');
  row.items[0].text = 'different person';
  assert.equal(inspectOperatorDirectoryActors([row])[0].currentPersonDisplayMatches, false);
  row.identity.srfpersonid = 'employee-code';
  assert.throws(() => inspectOperatorDirectoryActors([row]));
  row.identity.srfuserid = 'employee-code';
  row.identity.srfdcid = '';
  assert.throws(() => inspectOperatorDirectoryActors([row]));
});

test('the read-only observer uses normal UI headers and no identity or controller injection', () => {
  assert.equal(operatorDirectoryUrl, 'http://127.0.0.1:30000/dictionaries/codelist/SysOperator');
  const source = fs.readFileSync(new URL('../inspect-current-operator-directory.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes('tools.loginProductSession(browser'));
  assert.ok(source.includes('headers: await session.headers()'));
  assert.ok(source.includes("session.request('GET', '/appdata')"));
  assert.ok(source.includes('Object.entries(projection)'));
  assert.ok(source.includes('tools.validateProductIdentity(identity'));
  assert.ok(source.includes("waitForLoadState('networkidle')"));
  assert.ok(source.includes('await session.quiet()'));
  assert.equal(/\.evaluate\s*\(|localStorage\.setItem|setExtraHTTPHeaders|addCookies/.test(source), false);
  assert.equal(/request\.(?:post|put|delete)|['"](?:POST|PUT|DELETE)['"]/.test(source), false);
});
