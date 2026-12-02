import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareCleanHeadDenial } from '../run-modeling-bootstrap-denial-native.mjs';

const oldLine = '        throw new Exception(String.format("\\u65e0\\u6cd5\\u83b7\\u53d6\\u5f53\\u524d\\u7528\\u6237\\u7ed1\\u5b9a\\u5f00\\u53d1\\u7528\\u6237", new Object[0]));';
const newLine = '        throw new SystemRuntimeException(this.getSystemRuntime(), "zh".equals(org.springframework.context.i18n.LocaleContextHolder.getLocale().getLanguage()) ? "Binding required" : "Binding required", Errors.ACCESSDENY);';

test('clean HEAD replay changes exactly the denial statement without importing worktree cache edits', () => {
  const head = `unchanged header\n${oldLine}\nunchanged cache code\n`;
  const patch = prepareCleanHeadDenial(head, newLine);
  assert.equal(patch.source, `unchanged header\n${newLine}\nunchanged cache code\n`);
  assert.equal(patch.changedLines, 1);
  assert.equal(patch.alreadyCommitted, false);
});

test('already committed typed denial can be replayed without patching HEAD again', () => {
  const head = `header\n${newLine}\nfooter\n`;
  const patch = prepareCleanHeadDenial(head, newLine);
  assert.equal(patch.source, head);
  assert.equal(patch.changedLines, 0);
  assert.equal(patch.alreadyCommitted, true);
});

test('missing, ambiguous, multiline or untyped substitutions are refused', () => {
  assert.throws(() => prepareCleanHeadDenial('unrelated source', newLine));
  assert.throws(() => prepareCleanHeadDenial(`${oldLine}\n${oldLine}`, newLine));
  assert.throws(() => prepareCleanHeadDenial(`${newLine}\n${newLine}`, newLine));
  assert.throws(() => prepareCleanHeadDenial(oldLine, `${newLine}\nother code`));
  assert.throws(() => prepareCleanHeadDenial(oldLine, 'throw new Exception("access denied");'));
});
