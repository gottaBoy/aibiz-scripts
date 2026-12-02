import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertKnowledgeDenial,
  knowledgeNativeId,
  knowledgeOwnedCountSQL,
  knowledgePagePath,
  knowledgeRoles,
  knowledgeStablePage,
  knowledgeSpacePayload,
} from '../probe-native-knowledge-role-matrix.mjs';

test('knowledge role matrix keeps five actor roles independent from product membership', () => {
  assert.deepEqual(knowledgeRoles, {
    ordinary: 'user',
    readonly: 'reader',
    objectadmin: 'admin',
    nonmember: null,
    crossorg: null,
  });
});

test('nested article page route is required and IDs are bounded', () => {
  assert.equal(knowledgePagePath('space_1', 'page_1'), '/spaces/space_1/article_pages/page_1');
  assert.throws(() => knowledgePagePath('space/1', 'page_1'));
  assert.throws(() => knowledgeNativeId('../space'));
});

test('personal space payload retains the native owner branch and 15-character identifier contract', () => {
  const body = knowledgeSpacePayload({ nonce: 'aabbccddeeff0011', ownerId: 'actor_1' });
  assert.equal(body.identifier.length, 15);
  assert.equal(body.scope_type, 'user');
  assert.equal(body.scope_id, 'actor_1');
  assert.equal(body.visibility, 'private');
  assert.equal(Object.hasOwn(body, 'create_man'), false);
  assert.throws(() => knowledgeSpacePayload({ nonce: 'short', ownerId: 'actor_1' }));
});

test('physical snapshot SQL is read-only and scoped to the owned space', () => {
  const sql = knowledgeOwnedCountSQL('space_1', ['page_1']);
  assert.match(sql, /^START TRANSACTION READ ONLY;/);
  assert.match(sql, /FROM plm\.SPACE WHERE ID=/);
  assert.match(sql, /FROM plm\.PAGE WHERE SPACE_ID=/);
  assert.match(sql, /FROM plm\.SPACE_MEMBER WHERE SPACE_ID=/);
  assert.match(sql, /FROM plm\.GUIDELINE WHERE SCOPE_ID=/);
  assert.match(sql, /FROM plm\.RELATION WHERE/);
  assert.match(sql, /COMMIT;\n$/);
  assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i);
  assert.match(sql, /706167655f31/, 'Issued page IDs remain countable after page deletion');
  assert.throws(() => knowledgeOwnedCountSQL('space_1', ['other/page']));
});

test('rejected knowledge writes require 403 and unchanged page/effect snapshots', () => {
  const before = {
    id: 'page_1', space_id: 'space_1', name: 'title', content: 'body',
    update_time: 'same',
  };
  const after = { ...before };
  const effects = { space: 1, pages: 2, members: 3 };
  assert.doesNotThrow(() => assertKnowledgeDenial(403, before, after, effects, { ...effects }));
  assert.throws(() => assertKnowledgeDenial(200, before, after, effects, effects));
  assert.throws(() => assertKnowledgeDenial(403, before, { ...after, content: 'changed' },
    effects, effects));
});

test('complete page projection compares all native response fields without mutating the response', () => {
  const row = knowledgeStablePage({
    id: 'page_1', space_id: 'space_1', content: 'body', opaque: { state: 1 },
  });
  assert.equal(row.id, 'page_1');
  assert.equal(row.content, 'body');
  assert.deepEqual(row.opaque, { state: 1 });
  assert.throws(() => assertKnowledgeDenial(403, row,
    { ...row, opaque: { state: 2 } }, {}, {}));
});
