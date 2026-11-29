import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { migrateOwnedScopedAdminSchema } from '../migrate-owned-scoped-admin-schema.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const artifacts = path.join(root, '.artifacts');

test('private clone migration adds enabled metadata, restores it, and cleans copied binaries', () => {
  const output = path.join(artifacts, `scoped-admin-schema-owned-${randomUUID()}`);
  try {
    const report = migrateOwnedScopedAdminSchema({ output });
    assert.equal(report.status, 'PASS-PRIVATE-SCHEMA-MIGRATION');
    assert.equal(report.productionWrites, false);
    assert.equal(report.sharedWrites, false);
    assert.equal(report.httpExecuted, false);
    assert.equal(report.inner.status, 'PASS-PRIVATE-SCHEMA-MIGRATION');
    assert.equal(report.inner.metadataAfterMigration.column, 'ENABLED');
    assert.equal(report.inner.metadataAfterRestore.column, 'ENABLED');
    assert.equal(report.mysqlCopyCleaned, true);
    assert.equal(fs.existsSync(path.join(output, 'mysql')), false);
    assert.ok(fs.existsSync(path.join(output, 'report.private.json')));
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});
