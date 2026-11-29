import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { inspectOperatorScope } from '../inspect-operator-scope-runtime.mjs';

const artifacts = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.artifacts');
let evidence;
function run() {
  if (evidence) return evidence;
  const output = fs.mkdtempSync(path.join(artifacts, 'operator-scope-runtime-test-'));
  fs.rmdirSync(output);
  evidence = inspectOperatorScope({ output });
  return evidence;
}

test('old native shared operator cache exposes stale organization and tenant entries as negative controls', t => {
  const report = run();
  t.diagnostic(JSON.stringify({ report: path.join(report.output, 'report.private.json'),
    exactProvider: report.dependencyBasis.provider.sha256 }));
  for (const id of ['same-tenant-org-switch', 'foreign-item-try', 'org-list', 'tenant-switch',
    'absent-context', 'empty-tenant', 'null-tenant', 'empty-org', 'null-org', 'interleaved-thread-b']) {
    const row = report.old.rows.find(row => row.id === id);
    assert.ok(row, id);
    assert.notDeepEqual(row.actual, row.expected, id);
  }
});

test('current actual cache validates tenant and organization for list, lookup, try mode and thread switches', () => {
  const report = run();
  assert.equal(report.status, 'PASS-SOURCE-CACHE-SCOPE-NOT-REAL-DIRECTORY-ACCEPTANCE');
  assert.equal(report.current.rows.length, 16);
  for (const row of report.current.rows) assert.deepEqual(row.actual, row.expected, row.id);
  assert.equal(report.current.actualFrameworkCache, true);
  assert.equal(report.dependencyBasis.provider.dependencySource, 'exact-provider-classpath-index');
  assert.equal(report.toolchain.length, 6);
});

test('native refresh, explicit reset and upstream failures retain their original semantics', () => {
  const report = run();
  for (const id of ['new-person-refresh', 'single-refresh', 'explicit-reset', 'upstream-error-preserved']) {
    const old = report.old.rows.find(row => row.id === id);
    const current = report.current.rows.find(row => row.id === id);
    assert.deepEqual(current, old, id);
  }
  assert.equal(report.current.HTTPExecuted, false);
  assert.equal(report.current.databaseExecuted, false);
  assert.equal(report.sharedRuntimeModified, false);
  assert.equal(report.businessAcceptance, false);
  assert.equal(report.current.baseOrigin, report.old.baseOrigin);
});
