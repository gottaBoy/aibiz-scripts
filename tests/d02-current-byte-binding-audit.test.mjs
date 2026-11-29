import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { auditCurrentBinding, publicSummary } from '../d02-current-byte-binding-audit.mjs';

const image = `sha256:${'b'.repeat(64)}`;
const responseHash = 'a'.repeat(64);

function fixture(t, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'd02-byte-binding-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts', 'records'), { recursive: true });
  mkdirSync(join(root, 'component'), { recursive: true });
  writeFileSync(join(root, 'component', 'source.js'), 'current source\n');
  const component = {
    id: 'fixture',
    sourcePath: 'component',
    services: ['fixture-service'],
    buildEvidence: 'build.json',
    kind: 'fixture',
  };
  const current = overrides.current ?? false;
  writeFileSync(join(root, 'build.json'), JSON.stringify({
    contract: 'fixture-build-v1',
    currentSourceBuild: current,
    sourceCommit: overrides.receiptCommit ?? 'rev',
    sourceFingerprint: 'source-fp',
    imageId: image,
    outputFingerprint: 'build-fp',
  }));
  writeFileSync(join(root, 'lock.json'), JSON.stringify({
    services: { 'fixture-service': { image } },
  }));
  writeFileSync(join(root, 'retention.json'), JSON.stringify({
    contract: 'aibiz-reviewed-image-retention-v1',
    images: [{ imageId: image, role: 'fixture' }],
  }));
  writeFileSync(join(root, 'http.json'), JSON.stringify({
    contract: 'current-native-api-documentation-v1',
    status: 'PASS-CURRENT-NATIVE-CELL',
    resourceBindings: 1,
    responseBytes: 4,
    responseSha256: responseHash,
    currentByteBinding: overrides.httpCurrent ?? current,
    secret: 'must-not-be-published',
  }));
  const sourceAudit = {
    contract: 'existing-delivery-closure-readonly-audit-v1',
    generatedAt: '2026-11-30T00:00:00.000Z',
    components: [{
      component: 'fixture',
      source: {
        status: 'observed',
        value: {
          sourcePath: 'component',
          repository: 'fixture-repository',
          revision: 'rev',
          tree: 'tree',
          dirty: false,
          statusSha256: 'status',
          inputFingerprint: 'source-fp',
          files: 1,
          bytes: 14,
          inventoryComplete: true,
        },
      },
      retainedBuildReceipt: { status: 'observed' },
    }],
    runtime: {
      status: 'observed',
      containers: [{
        name: 'fixture-service',
        service: 'fixture-service',
        imageId: image,
        imageLockMatches: true,
        retainedImage: true,
        configurationSha256: 'config',
      }],
      inputs: [{
        container: 'fixture-service',
        destination: '/component',
        source: join(root, 'component'),
        writable: false,
        currentSourceBinding: overrides.mountCurrent ?? current,
        measurement: {
          status: 'observed',
          value: { files: 1, bytes: 14, fingerprint: 'mount-fp' },
        },
      }],
    },
  };
  writeFileSync(join(root, 'source-audit.json'), JSON.stringify(sourceAudit));
  return {
    root,
    component,
    options: {
      sourceAuditPath: 'source-audit.json',
      imageLockPath: 'lock.json',
      retentionPath: 'retention.json',
      httpEvidence: { fixture: ['http.json'] },
      components: [component],
    },
  };
}

test('retained image IDs and historical receipts never close a current D02 chain', t => {
  const f = fixture(t);
  const report = auditCurrentBinding({ workspace: f.root, ...f.options });
  assert.equal(report.gates.D02.status, 'blocked');
  assert.equal(report.components[0].stages.build.status, 'missing');
  assert.equal(report.components[0].stages.image.status, 'missing');
  assert.equal(report.oldImageLockIsNewRelease, false);
  assert.equal(report.historicalReceiptsAcceptedAsCurrent, false);
});

test('source, explicit current build, image, mount and nonempty HTTP hashes can close one chain', t => {
  const f = fixture(t, { current: true });
  const report = auditCurrentBinding({ workspace: f.root, ...f.options });
  assert.equal(report.gates.D02.status, 'proved');
  assert.equal(report.components[0].status, 'proved');
  assert.equal(report.components[0].stages.http.status, 'proved');
  assert.equal(report.acceptedRelease, false);
  assert.equal(report.currentByteBinding, false);
});

test('commit drift is contradictory and empty HTTP is missing', t => {
  const drift = fixture(t, { receiptCommit: 'other' });
  const driftReport = auditCurrentBinding({ workspace: drift.root, ...drift.options });
  assert.equal(driftReport.components[0].stages.build.status, 'contradictory');
  const empty = fixture(t, { current: true });
  writeFileSync(join(empty.root, 'http.json'), JSON.stringify({
    contract: 'current-native-api-documentation-v1',
    status: 'PASS-CURRENT-NATIVE-CELL',
    resourceBindings: 0,
    responseBytes: 0,
    currentByteBinding: true,
  }));
  const emptyReport = auditCurrentBinding({ workspace: empty.root, ...empty.options });
  assert.equal(emptyReport.components[0].stages.http.status, 'missing');
  assert.match(emptyReport.components[0].stages.http.reason, /empty-http/);
});

test('public projection keeps hashes and classification without private values or absolute paths', t => {
  const f = fixture(t);
  const summary = publicSummary(auditCurrentBinding({ workspace: f.root, ...f.options }));
  const text = JSON.stringify(summary);
  assert.doesNotMatch(text, /must-not-be-published/);
  assert.doesNotMatch(text, new RegExp(f.root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(summary.components[0].currentByteBinding, false);
  assert.equal(summary.authorities.imageLock.sha256.length, 64);
});
