import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkEscapedIdeaAssigneeTemplates, escapeIdeaAssigneeTemplates, ideaAssigneeTemplateCodes,
  validateRenderedIdeaTemplate } from '../prepare-idea-assignee-template-escaping.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const maintainedSource = fs.readFileSync(path.join(workspace, 'plm/model/PSSYSTEM.json'));
const source = JSON.parse(maintainedSource).getAllPSSysMsgTempls.find(row =>
  row.codeName === 'idea_assignee').content.includes('${(data.title)?html}')
  ? checkEscapedIdeaAssigneeTemplates(maintainedSource).original : maintainedSource;

test('only the three exact authority HTML content fields change and plain message channels and links remain identical', () => {
  const { candidate, changes } = escapeIdeaAssigneeTemplates(source);
  assert.equal(changes.length, 3);
  const old = JSON.parse(source), next = JSON.parse(candidate);
  for (const code of ideaAssigneeTemplateCodes) {
    const before = old.getAllPSSysMsgTempls.find(row => row.codeName === code);
    const after = next.getAllPSSysMsgTempls.find(row => row.codeName === code);
    const { content: oldContent, ...oldOther } = before;
    const { content: newContent, ...newOther } = after;
    assert.deepEqual(newOther, oldOther);
    assert.equal((newContent.match(/\?html}/g) ?? []).length, 7);
    assert.notEqual(newContent, oldContent);
    after.content = before.content;
  }
  assert.deepEqual(next, old);
});

test('unreviewed expression drift, extra interpolation, duplicate template, changed identity and already escaped inputs are refused', () => {
  for (const change of [
    system => { system.getAllPSSysMsgTempls.find(row => row.codeName === 'idea_assignee').content += '${data.unknown}'; },
    system => { system.getAllPSSysMsgTempls.find(row => row.codeName === 'idea_assignee').content =
      system.getAllPSSysMsgTempls.find(row => row.codeName === 'idea_assignee').content.replace('${data.title}', '${data.other}'); },
    system => { system.getAllPSSysMsgTempls.push(system.getAllPSSysMsgTempls.find(row => row.codeName === 'idea_assignee')); },
    system => { system.getAllPSSysMsgTempls.find(row => row.codeName === 'idea_assignee').contentType = 'TEXT'; },
  ]) {
    const system = JSON.parse(source);
    change(system);
    assert.throws(() => escapeIdeaAssigneeTemplates(Buffer.from(JSON.stringify(system))));
  }
  assert.throws(() => escapeIdeaAssigneeTemplates(escapeIdeaAssigneeTemplates(source).candidate));
});

test('render contract detects malformed attributes and dynamic HTML rather than accepting an escaped substring', () => {
  const values = { title: '中文🙂 " \' <script> &', show_identifier: 'ID7',
    update_mantext: 'Actor', product_name: 'Product' };
  assert.throws(() => validateRenderedIdeaTemplate(`<span class="notice-card__object-name" title="${values.title}">${values.title}</span>`, values));
  assert.throws(() => validateRenderedIdeaTemplate('<script>alert(1)</script>', values));
});

test('check mode is idempotent and reconstructs a byte-exact old negative control without changing the maintained source', () => {
  const escaped = escapeIdeaAssigneeTemplates(source).candidate;
  const checked = checkEscapedIdeaAssigneeTemplates(escaped);
  assert.ok(checked.original.equals(source));
  assert.ok(checked.source.equals(escaped));
  assert.ok(checkEscapedIdeaAssigneeTemplates(checked.source).source.equals(escaped));
  assert.throws(() => checkEscapedIdeaAssigneeTemplates(source));
});
