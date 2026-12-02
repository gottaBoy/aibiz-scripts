import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareProjectRemovalCandidate, validateRemovalArchiveAudit,
  validateRemovalClassClosure } from '../prepare-plm-project-removal-candidate.mjs';

const classes = [
  'net/ibizsys/runtime/dataentity/DataEntityRuntimeBase.class',
  'net/ibizsys/runtime/dataentity/DataEntityRuntimeBase$1.class',
  'net/ibizsys/runtime/dataentity/CascadeRemoveContext.class',
  'net/ibizsys/runtime/dataentity/CascadeRemoveContext$Scope.class',
  'net/ibizsys/central/dataentity/security/DataEntityAccessManager.class',
];

test('candidate requires full allowed class closure and rejects unrelated session/auth changes', () => {
  assert.doesNotThrow(() => validateRemovalClassClosure(classes));
  for (const value of [[], classes.slice(1), [...classes, classes[0]],
    [...classes, 'net/ibizsys/runtime/util/ActionSessionManager.class'],
    [...classes, '../foreign.class']]) assert.throws(() => validateRemovalClassClosure(value));
});

test('archive audit permits only the reviewed runtime classes and one nested provider module', () => {
  const runtime = { entries: classes.map(entry => ({ entry, changed: true,
    added: entry.includes('CascadeRemoveContext') })) };
  const provider = { entries: [{ entry: 'BOOT-INF/lib/ibiz-runtime-8.1.0.584.1.jar',
    changed: true, added: false }] };
  assert.doesNotThrow(() => validateRemovalArchiveAudit(runtime, provider, classes));
  assert.throws(() => validateRemovalArchiveAudit({ entries: runtime.entries.slice(1) }, provider, classes));
  assert.throws(() => validateRemovalArchiveAudit(runtime, { entries: [
    ...provider.entries, { entry: 'BOOT-INF/classes/config.yml', changed: true, added: true },
  ] }, classes));
  assert.throws(() => validateRemovalArchiveAudit({ entries: runtime.entries.map(row =>
    ({ ...row, added: true })) }, provider, classes));
});

test('unsafe or nonexclusive output paths are rejected before any Docker inspection', async () => {
  for (const output of ['/tmp/project-removal-candidate', '/home/my/workspace/ainfra/aibiz/plm',
    '/home/my/workspace/ainfra/aibiz/.artifacts/m02-unrelated']) {
    await assert.rejects(prepareProjectRemovalCandidate({ output }));
  }
});
