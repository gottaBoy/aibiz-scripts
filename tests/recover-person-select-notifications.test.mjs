import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  buildNotificationRecoveryScope, validateLegacyRecoveryMessage, validateNotificationRecoveryReceipt,
} from '../recover-person-select-notifications.mjs';
import { documentationNotificationSnapshot } from '../../plm-e2e/tests/current-api-documentation-notifications.mjs';

const scope = Object.freeze({ marker: 'PS-00000000-0000-4000-8000-000000000000',
  actor: 'synthetic-actor', receiver: 'synthetic-receiver', ideaId: 'synthetic-idea',
  productId: 'synthetic-product', ids: Object.freeze(['synthetic-message-cancel', 'synthetic-message-assign']) });

function fixture() {
  const template = { codeName: 'idea_assignee', taskUrl: 'view://idea_main_view?idea=${data.id}&product=${data.product_id}',
    mobTaskUrl: 'view://idea_mob_edit_view?idea=${data.id}&product=${data.product_id}' };
  const row = { id: scope.ids[1], receiver: scope.receiver, owner_id: scope.receiver, owner_type: 'PERSONAL',
    system_tag: 'ibizplm', content_type: 'HTML', status: 'RECEIVED', content: '<div>exact old rendering</div>',
    message_type: 'idea_assignee', create_time: '2026-11-29 15:48:28', timestamp: '2026-11-29 15:48:28',
    url: `view://idea_main_view?idea=${scope.ideaId}&product=${scope.productId}`,
    mobile_url: `view://idea_mob_edit_view?idea=${scope.ideaId}&product=${scope.productId}`,
    create_man: 'service-user', update_man: 'service-user', update_time: '2026-11-29 15:48:28' };
  return { scope, row, archivedRow: structuredClone(row), snapshot: documentationNotificationSnapshot([row])[0],
    expectedHtml: row.content, template, identity: { srfuserid: scope.receiver, srfdcsystemid: 'ibizplm' },
    idea: { id: scope.ideaId, product_id: scope.productId, create_man: scope.actor, update_man: scope.actor,
      title: `${scope.marker} 需求🙂 e\u0301 ' " \\`, update_time: row.create_time } };
}

test('legacy cleanup requires an immutable failure receipt and cannot accept a repaired receipt', () => {
  assert.throws(() => validateNotificationRecoveryReceipt(Buffer.from('{"status":"PASS"}')),
    /original failure receipt must remain immutable/);
});

test('scope derives only from the hash-bound failed receipt with nonself actor and baseline-excluded two keys', () => {
  const evidence = { contract: 'current-native-person-select-v1', status: 'FAILED', marker: scope.marker,
    productId: scope.productId, cleanup: { ideaId: scope.ideaId, exactKeyed404: true, normalArchivedDeletedMarkerRows: 0 },
    stages: { create: { source: 'normal-native-ui', ideaId: scope.ideaId },
      notificationTarget: { targetUserId: scope.receiver, selfAssignment: false,
        actingUserIds: [scope.actor, scope.actor] } },
    roleAccounts: { ordinary: { nativeIdentity: { srfuserid: scope.actor } },
      readonly: { nativeIdentity: { srfuserid: scope.receiver }, normalUiLogin: true, tokenInjected: false } },
    notificationSnapshots: [{ role: 'readonly', round: 0, before: [] },
      { role: 'readonly', round: 2, retainedUnverified: scope.ids.map(id => ({ id })) }] };
  assert.deepEqual(buildNotificationRecoveryScope(evidence), { ...scope, ids: [...scope.ids].sort() });
  const prior = structuredClone(evidence);
  prior.notificationSnapshots[0].before.push({ id: scope.ids[0] });
  assert.throws(() => buildNotificationRecoveryScope(prior));
  const same = structuredClone(evidence);
  same.roleAccounts.ordinary.nativeIdentity.srfuserid = scope.receiver;
  assert.throws(() => buildNotificationRecoveryScope(same));
  const unknown = structuredClone(evidence);
  unknown.notificationSnapshots[1].retainedUnverified.push({ id: 'third-row' });
  assert.throws(() => buildNotificationRecoveryScope(unknown));
});

test('the recovery contract permits only exact archived rows, native rendered bytes, and original actor/object context', () => {
  const value = fixture();
  assert.equal(validateLegacyRecoveryMessage(value), value.row);
  for (const field of ['id', 'receiver', 'owner_id', 'owner_type', 'system_tag', 'content_type',
    'status', 'content', 'message_type', 'create_time', 'timestamp', 'url', 'mobile_url',
    'create_man', 'update_man', 'update_time']) {
    const changed = fixture();
    changed.row[field] += '-changed';
    assert.throws(() => validateLegacyRecoveryMessage(changed), undefined, field);
  }
  const extraField = fixture();
  extraField.row.unreviewed = true;
  assert.throws(() => validateLegacyRecoveryMessage(extraField));
  const omittedField = fixture();
  delete omittedField.row.create_man;
  assert.throws(() => validateLegacyRecoveryMessage(omittedField));
});

test('response hashes alone cannot authorize deletion when source rendering, identity, links or idea context drift', () => {
  for (const mutate of [
    value => { value.expectedHtml += ' '; },
    value => { value.snapshot.content.sha256 = '0'.repeat(64); },
    value => { value.identity.srfuserid = scope.actor; },
    value => { value.identity.srfdcsystemid = 'other-system'; },
    value => { value.template.codeName = 'idea_assignee_onchange'; },
    value => { value.template.taskUrl += '&other=1'; },
    value => { value.template.mobTaskUrl += '&other=1'; },
    value => { value.idea.id += 'x'; },
    value => { value.idea.product_id += 'x'; },
    value => { value.idea.create_man = scope.receiver; },
    value => { value.idea.update_man = scope.receiver; },
    value => { value.idea.title = scope.marker; },
    value => { value.idea.update_time = '2026-11-29 15:48:29'; },
  ]) {
    const value = fixture();
    mutate(value);
    assert.throws(() => validateLegacyRecoveryMessage(value));
  }
});

test('the runner uses normal UI headers, exact native DELETE/readback and separately preserves failed feature acceptance', () => {
  const source = fs.readFileSync(new URL('../recover-person-select-notifications.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes('helper.loginProductSession(browser, credentials'));
  assert.ok(source.includes('headers: await session.headers()'));
  assert.ok(source.includes("request('DELETE', `/extension/internal_messages/${id}`)"));
  assert.ok(source.includes("request('GET', `/extension/internal_messages/${id}`)).status, 404"));
  assert.ok(source.includes('before.filter(row => !scope.ids.includes(row.id))'));
  assert.ok(source.includes('refreshed), documentationStableValue(before)'));
  assert.ok(source.includes('CLEANED-EXACT-TWO-LEGACY-ROWS-FEATURE-ACCEPTANCE-STILL-FAILED'));
  assert.ok(source.includes("originalCleanupPassScope: 'idea-cleanup-only-two-notifications-retained'"));
  assert.equal(/\b(?:page|session)\.evaluate\s*\(/.test(source), false);
  assert.equal(/\b(?:localStorage\.setItem|addCookies|setExtraHTTPHeaders)\s*\(/.test(source), false);
  assert.equal(/\b(?:RELOADSYSTEM|restart|docker pull|docker create)\b/.test(source), false);
});
