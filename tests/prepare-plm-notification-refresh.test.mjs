import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  assertNotificationIdeaAuthorityDelta, assertNotificationRefreshDelta, modelChecksumList,
} from '../prepare-plm-notification-refresh.mjs';

test('the startup checksum list preserves the observed container order, exact paths and newline bytes', () => {
  const rows = [{ path: 'B.json', bytes: 2, sha256: 'b'.repeat(64) },
    { path: 'a.json', bytes: 3, sha256: 'a'.repeat(64) }];
  assert.equal(modelChecksumList(rows, ['/app/model/a.json', '/app/model/B.json']).toString(),
    `${'a'.repeat(64)}  /app/model/a.json\n${'b'.repeat(64)}  /app/model/B.json\n`);
  for (const paths of [['/app/model/a.json'], ['/app/model/a.json', '/app/model/a.json'],
    ['/app/model/a.json', '/app/model/unreviewed.json']]) {
    assert.throws(() => modelChecksumList(rows, paths));
  }
});

test('the reload candidate must preserve the complete file set and declare exactly both reviewed deltas', () => {
  const baseline = ['PSSYSTEM.json', 'PSSYSAPPS/plmweb/PSAPPDATAENTITIES/idea.json', 'unchanged.json']
    .map((name, index) => ({ path: name, bytes: 10, sha256: String(index).repeat(64) }));
  const candidate = structuredClone(baseline);
  candidate[0].sha256 = 'a'.repeat(64);
  candidate[1].sha256 = 'b'.repeat(64);
  assert.equal(assertNotificationRefreshDelta(baseline, candidate).length, 2);
  for (const mutate of [
    value => value.pop(),
    value => value.push({ path: 'new.json', bytes: 10, sha256: 'c'.repeat(64) }),
    value => { value[1].sha256 = baseline[1].sha256; },
    value => { value[2].sha256 = 'c'.repeat(64); },
    value => { value[2].path = 'new.json'; },
    value => { value[2].path = value[1].path; },
  ]) {
    const value = structuredClone(candidate);
    mutate(value);
    assert.throws(() => assertNotificationRefreshDelta(baseline, value));
  }
});

test('the retained idea authority change removes only the unused form parameter', () => {
  const original = { getAllPSAppDEUILogics: [{ codeName: 'create_and_relation_customer',
    getPSDEUILogicParams: ['idea', 'view', 'dto', 'form', 'Default'].map(codeName => ({ codeName })),
    getPSDEUILogicNodes: [{ code: 'uiLogic.idea' }] }], other: 'preserved' };
  const candidate = structuredClone(original);
  candidate.getAllPSAppDEUILogics[0].getPSDEUILogicParams.splice(3, 1);
  assert.doesNotThrow(() => assertNotificationIdeaAuthorityDelta(original, candidate));
  const unrelated = structuredClone(candidate);
  unrelated.other = 'changed';
  assert.throws(() => assertNotificationIdeaAuthorityDelta(original, unrelated));
  const referenced = structuredClone(original);
  referenced.getAllPSAppDEUILogics[0].getPSDEUILogicNodes[0].code = 'uiLogic.form';
  assert.throws(() => assertNotificationIdeaAuthorityDelta(referenced, candidate));
});

test('the preparer has no reload action, persists full immutable baseline and blocks default installData', () => {
  const source = fs.readFileSync(new URL('../prepare-plm-notification-refresh.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes('write(`baseline/${row.path}`, bytes)'));
  assert.ok(source.includes('sha(checksums), plan.wikiInputs.modelInventorySha256'));
  assert.ok(source.includes('readNormalUiSystemInfo(directory, report.configuration.systemId'));
  assert.ok(source.includes("await session.page.waitForLoadState('networkidle');\n    await session.quiet();"));
  assert.ok(source.includes("write('browser/evidence.private.json', json(evidence))"));
  assert.ok(source.includes('PREPARED-BLOCKED-DEFAULT-INSTALLDATA-SIDE-EFFECTS'));
  assert.ok(source.includes('PREPARED-BLOCKED-NORMAL-UI-DEVOPS-AUTHORIZATION'));
  assert.equal(/\.post\([^;]*RELOADSYSTEM/s.test(source), false);
  assert.equal(/writeFileSync\([^;]*modelRoot/s.test(source), false);
});
