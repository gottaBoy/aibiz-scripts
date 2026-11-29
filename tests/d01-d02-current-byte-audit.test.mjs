import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { COMPONENTS, auditCurrentBytes, publicSummary } from '../d01-d02-current-byte-audit.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(join('/tmp', 'aibiz-d01-d02-byte-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(join(root, 'scripts', 'records'), { recursive: true });
  fs.writeFileSync(join(root, 'scripts', 'records', 'aibiz-runtime-images-20261113.compose.json'),
    '{"services":{}}\n');
  fs.writeFileSync(join(root, 'scripts', 'records', 'aibiz-image-retention-20261113.json'),
    '{"images":[]}\n');
  fs.mkdirSync(join(root, 'scripts'), { recursive: true });
  fs.writeFileSync(join(root, 'scripts', 'audit-plm-plugin-served-bytes.mjs'), 'export {};\n');
  const components = COMPONENTS.map(component => ({
    component: component.id,
    source: {
      status: 'observed',
      value: {
        repository: 'fixture',
        sourcePath: component.sourcePath,
        revision: null,
        tree: null,
        dirty: null,
        statusSha256: null,
        inputFingerprint: `fixture-${component.id}`,
        files: 1,
        bytes: 1,
        inventoryComplete: true,
        unreadable: [],
        missingTrackedPaths: [],
      },
    },
    retainedBuildReceipt: { status: 'not-bound' },
  }));
  const report = {
    contract: 'existing-delivery-closure-readonly-audit-v1',
    generatedAt: '2026-11-29T00:00:00.000Z',
    components,
    runtime: { status: 'observed', containers: [], inputs: [] },
  };
  fs.writeFileSync(join(root, 'source-audit.json'), JSON.stringify(report));
  return { root, sourceAuditPath: 'source-audit.json' };
}

test('the audit roster remains exactly twelve components', () => {
  assert.equal(COMPONENTS.length, 12);
  assert.equal(new Set(COMPONENTS.map(row => row.id)).size, 12);
});

test('retained image locks cannot become a current release claim', t => {
  const f = fixture(t);
  const report = auditCurrentBytes({ workspace: f.root, sourceAuditPath: f.sourceAuditPath });
  assert.equal(report.acceptedRelease, false);
  assert.equal(report.oldImageLockIsNewRelease, false);
  assert.equal(report.gates.D01.status, 'blocked');
  assert.equal(report.gates.D02.status, 'blocked');
  assert.ok(report.components.every(row => row.currentReleaseAccepted === false));
});

test('source audit rows are summarized without private inventories', t => {
  const f = fixture(t);
  const report = auditCurrentBytes({ workspace: f.root, sourceAuditPath: f.sourceAuditPath });
  const summary = publicSummary(report);
  assert.equal(summary.components.length, 12);
  assert.equal(JSON.stringify(summary).includes('"entries"'), false);
  assert.equal(JSON.stringify(summary).includes('fixture-uaa-standalone'), true);
  assert.equal(summary.runtime.status, 'not-requested');
});

test('read-only runtime comparison reports drift without mutating the source receipt', t => {
  const f = fixture(t);
  const report = auditCurrentBytes({
    workspace: f.root,
    sourceAuditPath: f.sourceAuditPath,
    liveDocker: true,
    dockerInventory: { running: [] },
  });
  assert.equal(report.runtime.status, 'proved');
  assert.equal(report.runtime.expectedCount, 0);
  assert.equal(report.runtime.actualCount, 0);
});
